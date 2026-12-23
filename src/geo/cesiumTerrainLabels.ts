import * as Cesium from 'cesium';
import { proceduralElevationAt } from './geodesy';
import {
  computeFeatureLabelVisibility,
  formatTerrainFeatureLabel,
  TERRAIN_FEATURES,
  type TerrainFeature,
} from './terrainFeatures';

interface ManagedTerrainLabel {
  feature: TerrainFeature;
  label: Cesium.Label;
  point: Cesium.PointPrimitive;
  baseFillColor: Cesium.Color;
  basePointColor: Cesium.Color;
  scratchFillColor: Cesium.Color;
  scratchPointColor: Cesium.Color;
  lastAlpha: number;
}

/**
 * Dynamically renders city, peak, and landmark names onto the 3D terrain surface
 * using a dedicated Cesium.LabelCollection + Cesium.PointPrimitiveCollection
 * whose visibility, opacity, scale, and elevation adapt to camera altitude.
 */
export class TerrainLabelCollectionManager {
  private readonly viewer: Cesium.Viewer;
  private readonly labels: Cesium.LabelCollection;
  private readonly points: Cesium.PointPrimitiveCollection;
  private readonly entries: ManagedTerrainLabel[] = [];
  private lastCameraAltM = -1;
  private lastCamLat = Number.NaN;
  private lastCamLng = Number.NaN;
  private lastShowLabels = true;
  private lastExaggeration = 1.5;

  constructor(viewer: Cesium.Viewer, showLabels = true, verticalExaggeration = 1.5) {
    this.viewer = viewer;
    this.lastShowLabels = showLabels;
    this.lastExaggeration = verticalExaggeration;

    this.labels = new Cesium.LabelCollection({
      scene: viewer.scene,
    });
    this.points = new Cesium.PointPrimitiveCollection();

    viewer.scene.primitives.add(this.points);
    viewer.scene.primitives.add(this.labels);

    this.buildFeatures();
  }

  private readonly scratchCarto = new Cesium.Cartographic();
  private readonly scratchPos = new Cesium.Cartesian3();

  private sampleSurfaceHeight(feature: TerrainFeature): number {
    Cesium.Cartographic.fromDegrees(feature.lng, feature.lat, 0, this.scratchCarto);
    const globeH = !this.viewer.isDestroyed()
      ? this.viewer.scene.globe.getHeight(this.scratchCarto)
      : undefined;
    const baseElev =
      typeof globeH === 'number' && Number.isFinite(globeH) && globeH > -400
        ? globeH
        : (feature.elevationM ?? proceduralElevationAt(feature.lat, feature.lng));

    const exag = Math.max(0.01, this.lastExaggeration);
    const clearance =
      feature.category === 'city' ? 140 : feature.category === 'peak' ? 115 : 65;
    return baseElev * exag + clearance;
  }

  private buildFeatures(): void {
    for (const feature of TERRAIN_FEATURES) {
      const surfaceHeight = this.sampleSurfaceHeight(feature);
      const position = Cesium.Cartesian3.fromDegrees(feature.lng, feature.lat, surfaceHeight);

      const isCity = feature.category === 'city';
      const isPeak = feature.category === 'peak';

      const baseFillColor = isCity
        ? Cesium.Color.fromCssColorString('#ffffff')
        : isPeak
          ? Cesium.Color.fromCssColorString('#fde68a')
          : Cesium.Color.fromCssColorString('#bae6fd');

      const basePointColor = isCity
        ? Cesium.Color.fromCssColorString('#38bdf8')
        : isPeak
          ? Cesium.Color.fromCssColorString('#f59e0b')
          : Cesium.Color.fromCssColorString('#e2e8f0');

      const font = isCity
        ? feature.priority === 1
          ? '700 13px "Plus Jakarta Sans", sans-serif'
          : '600 12px "Plus Jakarta Sans", sans-serif'
        : isPeak
          ? '600 11.5px "JetBrains Mono", monospace'
          : '600 11.5px "Plus Jakarta Sans", sans-serif';

      const point = this.points.add({
        position,
        pixelSize: isCity ? 7 : isPeak ? 6 : 5,
        color: basePointColor,
        outlineColor: Cesium.Color.fromCssColorString('#060a12'),
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        show: this.lastShowLabels,
      });

      const label = this.labels.add({
        position,
        text: formatTerrainFeatureLabel(feature),
        font,
        fillColor: baseFillColor,
        outlineColor: Cesium.Color.fromCssColorString('#060911'),
        outlineWidth: isCity ? 4 : 3,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        pixelOffset: new Cesium.Cartesian2(0, isCity ? -13 : -11),
        scaleByDistance: isCity
          ? new Cesium.NearFarScalar(2500, 1.08, 4_500_000, 0.72)
          : isPeak
            ? new Cesium.NearFarScalar(1500, 1.04, 180_000, 0.78)
            : new Cesium.NearFarScalar(800, 1.02, 48_000, 0.78),
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(
          0,
          Math.max(feature.maxCameraAltM * 1.45, 50_000),
        ),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        show: this.lastShowLabels,
      });

      this.entries.push({
        feature,
        label,
        point,
        baseFillColor,
        basePointColor,
        scratchFillColor: Cesium.Color.clone(baseFillColor),
        scratchPointColor: Cesium.Color.clone(basePointColor),
        lastAlpha: 1,
      });
    }
  }

  /**
   * Adjusts visibility, opacity, horizon culling, and terrain clamping for every city, peak,
   * and landmark based on the current camera position, altitude, and label toggle state.
   */
  public updateForCameraAltitude(
    cameraAltitudeM: number,
    showLabels: boolean,
    verticalExaggeration = this.lastExaggeration,
    force = false,
    cameraPos?: { lat: number; lng: number },
  ): void {
    if (this.viewer.isDestroyed() || this.labels.isDestroyed() || this.points.isDestroyed()) {
      return;
    }

    const altDeltaRatio =
      this.lastCameraAltM > 0
        ? Math.abs(cameraAltitudeM - this.lastCameraAltM) / Math.max(100, this.lastCameraAltM)
        : 1;

    const movedHoriz =
      cameraPos &&
      (Number.isNaN(this.lastCamLat) ||
        Math.abs(cameraPos.lat - this.lastCamLat) > 0.15 ||
        Math.abs(cameraPos.lng - this.lastCamLng) > 0.15);

    if (
      !force &&
      !movedHoriz &&
      showLabels === this.lastShowLabels &&
      verticalExaggeration === this.lastExaggeration &&
      altDeltaRatio < 0.04
    ) {
      return;
    }

    const needHeightRefresh =
      force || verticalExaggeration !== this.lastExaggeration || altDeltaRatio > 0.25;

    this.lastCameraAltM = cameraAltitudeM;
    this.lastShowLabels = showLabels;
    this.lastExaggeration = verticalExaggeration;
    if (cameraPos) {
      this.lastCamLat = cameraPos.lat;
      this.lastCamLng = cameraPos.lng;
    }

    for (const entry of this.entries) {
      const vis = computeFeatureLabelVisibility(
        entry.feature,
        cameraAltitudeM,
        showLabels,
        cameraPos,
      );
      entry.label.show = vis.visible;
      entry.point.show = vis.visible;

      if (vis.visible) {
        entry.label.scale = vis.scale;
        if (Math.abs(vis.alpha - entry.lastAlpha) > 0.03) {
          entry.lastAlpha = vis.alpha;
          entry.label.fillColor = entry.baseFillColor.withAlpha(vis.alpha, entry.scratchFillColor);
          entry.point.color = entry.basePointColor.withAlpha(vis.alpha, entry.scratchPointColor);
        }

        if (needHeightRefresh) {
          const surfaceH = this.sampleSurfaceHeight(entry.feature);
          const pos = Cesium.Cartesian3.fromDegrees(
            entry.feature.lng,
            entry.feature.lat,
            surfaceH,
            undefined,
            this.scratchPos,
          );
          entry.label.position = pos;
          entry.point.position = pos;
        }
      }
    }
  }

  public destroy(): void {
    if (this.viewer.isDestroyed()) return;
    if (!this.labels.isDestroyed()) {
      this.viewer.scene.primitives.remove(this.labels);
    }
    if (!this.points.isDestroyed()) {
      this.viewer.scene.primitives.remove(this.points);
    }
    this.entries.length = 0;
  }
}
