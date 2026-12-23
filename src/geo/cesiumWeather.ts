import * as Cesium from 'cesium';
import { PrecipitationGpuPrimitive } from './precipitationGpu';
import type { WeatherMode } from './types';

function createCloudTextureCanvas(variant: 'light' | 'rain' | 'storm'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const baseColor =
    variant === 'storm'
      ? 'rgba(71, 85, 105,'
      : variant === 'rain'
        ? 'rgba(148, 163, 184,'
        : 'rgba(241, 245, 249,';

  const puffs: Array<[number, number, number, number]> = [
    [52, 54, 34, 0.42],
    [80, 42, 42, 0.56],
    [110, 54, 34, 0.42],
    [68, 56, 30, 0.48],
    [94, 56, 28, 0.45],
  ];

  for (const [cx, cy, r, alpha] of puffs) {
    const grad = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
    grad.addColorStop(0, `${baseColor} ${alpha})`);
    grad.addColorStop(0.6, `${baseColor} ${alpha * 0.55})`);
    grad.addColorStop(1, `${baseColor} 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas;
}

const cloudDataUrlCache: Partial<Record<'light' | 'rain' | 'storm', string>> = {};

function getCloudImageUrl(variant: 'light' | 'rain' | 'storm'): string {
  if (!cloudDataUrlCache[variant]) {
    cloudDataUrlCache[variant] = createCloudTextureCanvas(variant).toDataURL('image/png');
  }
  return cloudDataUrlCache[variant]!;
}

/**
 * Deterministic pseudo-random generator so weather primitives stay crisp and reproducible.
 */
function seededNoise(i: number, salt: number): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Manages simulated 3D cloud layers and GPU-accelerated vertex shader precipitation over a Cesium Viewer.
 */
export class WeatherPrimitiveManager {
  private readonly viewer: Cesium.Viewer;
  private readonly rootCollection: Cesium.PrimitiveCollection;
  private readonly clouds: Cesium.BillboardCollection;
  private readonly lightningBolt: Cesium.PolylineCollection;
  private readonly precipGpu: PrecipitationGpuPrimitive;

  private activeWeather: WeatherMode = 'clear';
  private activeIsNight = false;
  private activeCloudsEnabled = true;
  private activeCloudCount = 0;
  private activeHasLightning = false;
  private anchorLat = 33.712;
  private anchorLng = 73.052;
  private anchorElevM = 600;
  private driftPhase = 0;

  private readonly cloudScaleByDistance = new Cesium.NearFarScalar(1500, 1.9, 36000, 0.52);
  private readonly cloudTranslucencyByDistance = new Cesium.NearFarScalar(1000, 0.92, 48000, 0.22);
  private readonly scratchPos = new Cesium.Cartesian3();

  constructor(viewer: Cesium.Viewer) {
    this.viewer = viewer;
    this.rootCollection = new Cesium.PrimitiveCollection();
    this.clouds = new Cesium.BillboardCollection({ scene: viewer.scene });
    this.lightningBolt = new Cesium.PolylineCollection();
    this.precipGpu = new PrecipitationGpuPrimitive();
    this.rootCollection.add(this.clouds);
    this.rootCollection.add(this.lightningBolt);
    this.rootCollection.add(this.precipGpu);
    this.viewer.scene.primitives.add(this.rootCollection);
  }

  public advancePrecipitationShader(simTimeSec: number): boolean {
    if (!this.precipGpu.show || this.precipGpu.isDestroyed()) return false;
    this.precipGpu.advanceShaderTime(simTimeSec);
    return true;
  }

  public isPrecipitationActive(): boolean {
    return this.precipGpu.show;
  }

  public update(
    weather: WeatherMode,
    centerLat: number,
    centerLng: number,
    baseElevM: number,
    isNight: boolean,
    isSoftwareGl: boolean,
    forceRebuild = false,
    volumetricCloudsEnabled = true,
    densityScale = 1.0,
    maxStreaksOverride?: number,
    windDirectionDeg = 235,
    windSpeedKnots = 22,
    simTimeSec = typeof performance !== 'undefined' ? performance.now() / 1000 : 0,
    cullPrimitives = true,
    focusAltM?: number,
  ): void {
    if (this.viewer.isDestroyed() || this.rootCollection.isDestroyed()) {
      return;
    }

    const movedFar =
      Math.abs(centerLat - this.anchorLat) > 0.032 ||
      Math.abs(centerLng - this.anchorLng) > 0.032;

    if (
      !forceRebuild &&
      weather === this.activeWeather &&
      isNight === this.activeIsNight &&
      volumetricCloudsEnabled === this.activeCloudsEnabled &&
      !movedFar
    ) {
      return;
    }

    const safeDensity = Math.max(0.35, Math.min(1.0, densityScale));
    const baseCloudCount = isSoftwareGl
      ? weather === 'clear'
        ? 8
        : weather === 'clouds'
          ? 14
          : 16
      : weather === 'clear'
        ? 16
        : weather === 'clouds'
          ? 38
          : 48;
    const cloudCount = volumetricCloudsEnabled
      ? Math.max(6, Math.round(baseCloudCount * safeDensity))
      : 0;

    const hasPrecip = weather === 'rain' || weather === 'storm' || weather === 'snow';
    const rawStreaks = isSoftwareGl
      ? weather === 'storm'
        ? 240
        : 160
      : weather === 'storm'
        ? 780
        : weather === 'snow'
          ? 520
          : 560;
    const streakCount = hasPrecip
      ? Math.max(
          48,
          Math.min(maxStreaksOverride ?? rawStreaks, Math.round(rawStreaks * safeDensity)),
        )
      : 0;

    const sameStructure =
      !forceRebuild &&
      weather === this.activeWeather &&
      isNight === this.activeIsNight &&
      volumetricCloudsEnabled === this.activeCloudsEnabled &&
      cloudCount === this.activeCloudCount &&
      (weather === 'storm') === this.activeHasLightning;

    this.activeWeather = weather;
    this.activeIsNight = isNight;
    this.activeCloudsEnabled = volumetricCloudsEnabled;
    this.anchorLat = centerLat;
    this.anchorLng = centerLng;
    this.anchorElevM = Math.max(0, baseElevM);

    const precipBaseElevM =
      typeof focusAltM === 'number' && Number.isFinite(focusAltM)
        ? Math.max(0, focusAltM - 550)
        : this.anchorElevM;

    // Update direct GPU precipitation vertex shader uniforms (zero CPU allocations or buffer rebuilds)
    this.precipGpu.configure(
      weather,
      centerLat,
      centerLng,
      precipBaseElevM,
      windDirectionDeg,
      windSpeedKnots,
      streakCount,
      simTimeSec,
      cullPrimitives,
    );

    if (weather === 'clear' && !volumetricCloudsEnabled) {
      this.clouds.removeAll();
      this.lightningBolt.removeAll();
      this.activeCloudCount = 0;
      this.activeHasLightning = false;
      this.rootCollection.show = false;
      return;
    }

    this.rootCollection.show = true;
    this.driftPhase = (this.driftPhase + 0.0008) % 0.04;

    if (sameStructure) {
      const spreadDeg = 0.16;
      for (let i = 0; i < cloudCount; i++) {
        const bb = this.clouds.get(i);
        const isUpperDeck = i % 3 === 0;
        const rx = (seededNoise(i, 1) - 0.5) * spreadDeg * 2;
        const ry = (seededNoise(i, 2) - 0.5) * spreadDeg * 1.8;
        const altOffset = isUpperDeck
          ? 2400 + seededNoise(i, 3) * 1400
          : 1150 + seededNoise(i, 3) * 1100;
        const lng = centerLng + rx + this.driftPhase * (isUpperDeck ? 1.4 : 0.9);
        const lat = centerLat + ry;
        bb.position = Cesium.Cartesian3.fromDegrees(
          lng,
          lat,
          this.anchorElevM + altOffset,
          undefined,
          this.scratchPos,
        );
      }

      if (weather === 'storm' && this.lightningBolt.length > 0) {
        const bolt = this.lightningBolt.get(0);
        const boltLng = centerLng + 0.022;
        const boltLat = centerLat + 0.032;
        bolt.positions = Cesium.Cartesian3.fromDegreesArrayHeights([
          boltLng,
          boltLat,
          this.anchorElevM + 2100,
          boltLng + 0.003,
          boltLat - 0.002,
          this.anchorElevM + 1450,
          boltLng - 0.001,
          boltLat - 0.001,
          this.anchorElevM + 950,
          boltLng + 0.004,
          boltLat - 0.003,
          this.anchorElevM + 220,
        ]);
      }
      return;
    }

    this.clouds.removeAll();
    this.lightningBolt.removeAll();
    this.activeCloudCount = cloudCount;
    this.activeHasLightning = weather === 'storm';

    if (volumetricCloudsEnabled) {
      const cloudVariant =
        weather === 'storm' ? 'storm' : weather === 'rain' ? 'rain' : 'light';
      const cloudImage = getCloudImageUrl(cloudVariant);
      const baseAlpha = weather === 'clear' ? 0.56 : weather === 'clouds' ? 0.8 : 0.88;
      const cloudTint = isNight
        ? Cesium.Color.fromCssColorString('#64748b').withAlpha(baseAlpha * 0.8)
        : weather === 'storm'
          ? Cesium.Color.fromCssColorString('#94a3b8').withAlpha(baseAlpha)
          : Cesium.Color.WHITE.withAlpha(baseAlpha);

      const spreadDeg = 0.16;
      for (let i = 0; i < cloudCount; i++) {
        const isUpperDeck = i % 3 === 0;
        const rx = (seededNoise(i, 1) - 0.5) * spreadDeg * 2;
        const ry = (seededNoise(i, 2) - 0.5) * spreadDeg * 1.8;
        const altOffset = isUpperDeck
          ? 2400 + seededNoise(i, 3) * 1400
          : 1150 + seededNoise(i, 3) * 1100;
        const scale = (isUpperDeck ? 1.55 : 1.15) + seededNoise(i, 4) * 1.35;
        const lng = centerLng + rx + this.driftPhase * (isUpperDeck ? 1.4 : 0.9);
        const lat = centerLat + ry;

        this.clouds.add({
          position: Cesium.Cartesian3.fromDegrees(lng, lat, this.anchorElevM + altOffset),
          image: cloudImage,
          scale,
          color: cloudTint,
          scaleByDistance: this.cloudScaleByDistance,
          translucencyByDistance: this.cloudTranslucencyByDistance,
        });
      }
    }

    if (weather === 'storm') {
      const boltLng = centerLng + 0.022;
      const boltLat = centerLat + 0.032;
      const boltMaterial = Cesium.Material.fromType('Color', {
        color: Cesium.Color.fromCssColorString('#e0f2fe').withAlpha(0.88),
      });
      this.lightningBolt.add({
        positions: Cesium.Cartesian3.fromDegreesArrayHeights([
          boltLng,
          boltLat,
          this.anchorElevM + 2100,
          boltLng + 0.003,
          boltLat - 0.002,
          this.anchorElevM + 1450,
          boltLng - 0.001,
          boltLat - 0.001,
          this.anchorElevM + 950,
          boltLng + 0.004,
          boltLat - 0.003,
          this.anchorElevM + 220,
        ]),
        width: 2.5,
        material: boltMaterial,
      });
    }
  }

  public destroy(): void {
    this.precipGpu.destroy();
    if (!this.viewer.isDestroyed() && !this.rootCollection.isDestroyed()) {
      this.viewer.scene.primitives.remove(this.rootCollection);
    }
  }
}
