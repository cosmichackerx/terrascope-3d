import { clamp } from './geodesy';
import type { AdaptiveQualityProfile, AppMode } from './types';

export interface RenderEngineDirectives {
  terrainSse: number;
  resolutionScale: number;
  tileCacheSize: number;
  particleDensity: number;
  windIntervalMs: number;
  pilotRenderIntervalMs: number;
  postProcessEnabled: boolean;
  fxaaEnabled: boolean;
  shadowsEnabled: boolean;
  weatherDensityScale: number;
  maxWeatherStreaks: number;
  fogSseFactor: number;
  frustumFarToNearRatio: number;
  frustumNearBaseM: number;
  tileLoadCooldownMs: number;
  gpuParticleBudgetScale: number;
  cullPrimitives: boolean;
}

export function createInitialQualityProfile(isSoftwareGl: boolean): AdaptiveQualityProfile {
  return {
    enabled: true,
    targetFps: isSoftwareGl ? 30 : 60,
    currentFps: isSoftwareGl ? 30 : 60,
    terrainSse: isSoftwareGl ? 10.5 : 3.2,
    particleDensity: isSoftwareGl ? 0.45 : 1.0,
    tierLabel: isSoftwareGl ? 'Performance' : 'Balanced',
  };
}

/**
 * Adjusts Cesium maximumScreenSpaceError and 3D particle density dynamically
 * from observed frame rate using proportional step convergence and hysteresis.
 */
export function stepAdaptiveQuality(
  profile: AdaptiveQualityProfile,
  observedFps: number,
  isSoftwareGl: boolean,
): AdaptiveQualityProfile {
  const safeFps = clamp(Math.round(observedFps), 8, 120);
  if (!profile.enabled) {
    return { ...profile, currentFps: safeFps };
  }

  const baseFloor = isSoftwareGl ? 8.0 : 2.2;
  const maxCeiling = isSoftwareGl ? 16 : 9.5;
  let nextSse = profile.terrainSse;
  let nextDensity = profile.particleDensity;

  const deficit = profile.targetFps - safeFps;
  if (deficit > 5) {
    const sseStep = clamp(deficit * 0.18, 0.55, 3.6);
    const densityStep = deficit >= 16 ? 0.22 : 0.1;
    nextSse = clamp(profile.terrainSse + sseStep, baseFloor, maxCeiling);
    nextDensity = clamp(profile.particleDensity - densityStep, 0.35, 1.0);
  } else if (safeFps >= profile.targetFps - 1) {
    nextSse = clamp(profile.terrainSse - 0.25, baseFloor, maxCeiling);
    nextDensity = clamp(profile.particleDensity + 0.05, 0.35, 1.0);
  }

  const tierLabel: AdaptiveQualityProfile['tierLabel'] =
    nextSse <= 3.4 && nextDensity >= 0.85
      ? 'Ultra'
      : nextSse <= 7.2
        ? 'Balanced'
        : 'Performance';

  const formattedSse = Number(nextSse.toFixed(2));
  const formattedDensity = Number(nextDensity.toFixed(2));

  if (
    safeFps === profile.currentFps &&
    formattedSse === profile.terrainSse &&
    formattedDensity === profile.particleDensity &&
    tierLabel === profile.tierLabel
  ) {
    return profile;
  }

  return {
    ...profile,
    currentFps: safeFps,
    terrainSse: formattedSse,
    particleDensity: formattedDensity,
    tierLabel,
  };
}

/**
 * Single authoritative set of rendering directives consumed by CesiumGlobeViewer
 * across mount, Pilot Mode, VR, and adaptive quality ticks so SSE, frustum culling,
 * and requestRenderMode stay tuned for low-end hardware and high-end GPUs alike.
 */
export function computeRenderEngineDirectives(
  profile: AdaptiveQualityProfile | undefined,
  isSoftwareGl: boolean,
  appMode: AppMode,
  vrActive: boolean,
  devicePixelRatio = 1,
): RenderEngineDirectives {
  const safeDpr = clamp(devicePixelRatio || 1, 1, 2);
  const sse = profile?.terrainSse ?? (isSoftwareGl ? 10.5 : 3.2);
  const density = profile?.particleDensity ?? (isSoftwareGl ? 0.45 : 1.0);
  const tier = profile?.tierLabel ?? (isSoftwareGl ? 'Performance' : 'Balanced');
  const currentFps = profile?.currentFps ?? (isSoftwareGl ? 30 : 60);

  if (vrActive) {
    return {
      terrainSse: isSoftwareGl ? Math.max(12, sse + 2.5) : Math.max(4.5, sse + 1.2),
      resolutionScale: isSoftwareGl ? 0.5 : Math.min(safeDpr, 1.0),
      tileCacheSize: isSoftwareGl ? 72 : 160,
      particleDensity: Math.min(density, isSoftwareGl ? 0.35 : 0.65),
      windIntervalMs: isSoftwareGl ? 110 : 28,
      pilotRenderIntervalMs: isSoftwareGl ? 75 : 14,
      postProcessEnabled: false,
      fxaaEnabled: false,
      shadowsEnabled: false,
      weatherDensityScale: 0.5,
      maxWeatherStreaks: isSoftwareGl ? 80 : 220,
      fogSseFactor: isSoftwareGl ? 3.4 : 2.6,
      frustumFarToNearRatio: isSoftwareGl ? 2200 : 1500,
      frustumNearBaseM: 1.5,
      tileLoadCooldownMs: isSoftwareGl ? 240 : 120,
      gpuParticleBudgetScale: isSoftwareGl ? 0.4 : 0.65,
      cullPrimitives: true,
    };
  }

  if (isSoftwareGl) {
    return {
      terrainSse: clamp(appMode === 'pilot' ? Math.max(10.5, sse) : sse, 8.0, 16),
      resolutionScale: 0.54,
      tileCacheSize: 112,
      particleDensity: clamp(density, 0.35, 0.65),
      windIntervalMs: appMode === 'pilot' ? 180 : 195,
      pilotRenderIntervalMs: 140,
      postProcessEnabled: false,
      fxaaEnabled: false,
      shadowsEnabled: false,
      weatherDensityScale: 0.45,
      maxWeatherStreaks: 108,
      fogSseFactor: 3.2,
      frustumFarToNearRatio: 2400,
      frustumNearBaseM: 1.8,
      tileLoadCooldownMs: 320,
      gpuParticleBudgetScale: 0.45,
      cullPrimitives: true,
    };
  }

  const pilotBias = appMode === 'pilot' && tier === 'Ultra' ? -0.3 : 0;
  const exploreBias = appMode === 'explore' ? 0.9 : 0;
  const resolutionScale =
    tier === 'Performance'
      ? Math.min(safeDpr, 0.8)
      : tier === 'Balanced'
        ? Math.min(safeDpr, currentFps < 48 ? 0.88 : 1.0)
        : Math.min(safeDpr, 1.25);

  return {
    terrainSse: Number(clamp(sse + pilotBias + exploreBias, 2.0, 9.5).toFixed(2)),
    resolutionScale,
    tileCacheSize: tier === 'Performance' ? 224 : tier === 'Balanced' ? 384 : 512,
    particleDensity: density,
    windIntervalMs:
      appMode === 'pilot'
        ? 16
        : tier === 'Performance'
          ? 105
          : tier === 'Balanced'
            ? 68
            : 36,
    pilotRenderIntervalMs: tier === 'Performance' ? 22 : 16,
    postProcessEnabled:
      tier !== 'Performance' && (appMode === 'pilot' || tier === 'Ultra' || currentFps >= 50),
    fxaaEnabled: tier === 'Ultra' && safeDpr <= 1.25,
    shadowsEnabled: appMode === 'pilot' ? tier !== 'Performance' : tier === 'Ultra',
    weatherDensityScale: tier === 'Performance' ? 0.6 : tier === 'Balanced' ? 0.85 : 1.0,
    maxWeatherStreaks: tier === 'Performance' ? 320 : tier === 'Balanced' ? 560 : 800,
    fogSseFactor: tier === 'Performance' ? 2.8 : tier === 'Balanced' ? 2.2 : 1.85,
    frustumFarToNearRatio: tier === 'Performance' ? 2000 : tier === 'Balanced' ? 1400 : 1000,
    frustumNearBaseM: tier === 'Performance' ? 1.35 : 1.0,
    tileLoadCooldownMs: tier === 'Performance' ? 160 : 90,
    gpuParticleBudgetScale: tier === 'Performance' ? 0.62 : tier === 'Balanced' ? 0.85 : 1.0,
    cullPrimitives: true,
  };
}

export interface AtmosphereStageGateParams {
  postProcessEnabled: boolean;
  isSoftwareGl: boolean;
  imageryMode: string;
  tierLabel: AdaptiveQualityProfile['tierLabel'];
  appMode: AppMode;
  cameraPitchDeg: number;
  hazeDensity: number;
  timeOfDayHours: number;
  frameTimeMs?: number;
}

/**
 * Decides whether the full-screen Rayleigh/Mie PostProcessStage shader adds visual sky/haze value
 * or can be skipped with zero quality loss (e.g. overhead daytime terrain view or tight GPU frame budget).
 */
export function shouldUseFullAtmosphereStage(params: AtmosphereStageGateParams): boolean {
  if (
    !params.postProcessEnabled ||
    params.isSoftwareGl ||
    params.imageryMode === 'night' ||
    params.tierLabel === 'Performance'
  ) {
    return false;
  }
  if ((params.frameTimeMs ?? 0) > 16.5) {
    return false;
  }
  if (
    params.appMode === 'explore' &&
    params.cameraPitchDeg < -26 &&
    params.hazeDensity <= 0.35 &&
    params.timeOfDayHours >= 8.5 &&
    params.timeOfDayHours <= 16.5
  ) {
    return false;
  }
  return true;
}

/**
 * Computes optimal perspective frustum near plane distance based on camera mode and AGL height
 * so distant terrain frustums retain crisp depth precision while cutting overdraw on low-end GPUs.
 */
export function computeDynamicFrustumNearM(
  appMode: AppMode,
  camView: string,
  aglM: number,
  nearBaseM: number,
): number {
  if (appMode === 'pilot') {
    if (camView === 'road') return 0.42;
    if (camView === 'cockpit') return Math.max(0.85, nearBaseM * 0.8);
    return Math.max(1.0, nearBaseM);
  }
  if (aglM > 15_000) {
    return clamp(aglM * 0.004, 12, 95);
  }
  if (aglM > 2_500) {
    return clamp(aglM * 0.0025, nearBaseM, 12);
  }
  return Math.max(1.0, nearBaseM);
}

/**
 * Computes Cesium requestRenderMode and tile cooldown tuning from runtime activity and hardware tier.
 */
export function computeRequestRenderSettings(
  paused: boolean,
  isLowEnd: boolean,
  hasActiveMotion: boolean,
): {
  requestRenderMode: boolean;
  maximumRenderTimeChange: number;
  tileCooldownMs: number;
} {
  return {
    requestRenderMode: true,
    maximumRenderTimeChange: paused || !hasActiveMotion ? Infinity : isLowEnd ? Infinity : 0.25,
    tileCooldownMs: isLowEnd ? 220 : 90,
  };
}

/**
 * Asymmetric ground-clearance smoother for chase/road cameras:
 * climbs fast when terrain rises ahead (never clips ridges) and settles smoothly across valleys.
 */
export function stepSmoothedTerrainClearance(
  prevFloorM: number | null,
  rawGroundM: number,
  dtSec: number,
): number {
  if (prevFloorM === null || !Number.isFinite(prevFloorM)) {
    return rawGroundM;
  }
  if (Math.abs(rawGroundM - prevFloorM) > 360) {
    return rawGroundM;
  }
  const dt = clamp(dtSec, 0.002, 0.12);
  const rate = rawGroundM >= prevFloorM ? 16 : 3.6;
  const alpha = 1 - Math.exp(-rate * dt);
  return prevFloorM + (rawGroundM - prevFloorM) * alpha;
}

export interface FlightAdaptiveSseParams {
  speedKnots: number;
  aglM: number;
  verticalSpeedFpm: number;
  appMode: AppMode;
  isSoftwareGl: boolean;
  vrActive: boolean;
}

export interface FlightAdaptiveSseResult {
  terrainSse: number;
  imagerySse: number;
  loadingDescendantLimit: number;
  maxImageryLevel: number;
}

/**
 * Computes velocity- and altitude-aware Terrain & Imagery SSE directives:
 * - Relaxes SSE & descendant fan-out smoothly during rapid high-speed / low-AGL flight over dense mountains
 * - Tightens SSE sharply during low-speed approaches, helicopter hovers, and landings for crisp runway/LZ detail
 */
export function computeFlightAdaptiveSse(
  baseDirectives: RenderEngineDirectives,
  params: FlightAdaptiveSseParams,
): FlightAdaptiveSseResult {
  const speed = Math.max(0, params.speedKnots);
  const agl = Math.max(0, params.aglM);
  const vsAbs = Math.abs(params.verticalSpeedFpm);

  const speedFactor = clamp((speed - 175) / 315, 0, 1);
  const lowAltDenseFactor = agl < 950 ? clamp((950 - agl) / 950, 0, 1) : 0;
  const vertFactor = clamp(vsAbs / 2800, 0, 0.45);
  const approachSharpnessBias =
    params.appMode === 'pilot' && speed < 95 && !params.vrActive
      ? -clamp((95 - speed) / 95, 0, 1) * (params.isSoftwareGl ? 1.1 : 0.45)
      : 0;

  const terrainDelta =
    speedFactor * 3.2 +
    speedFactor * lowAltDenseFactor * 3.6 +
    vertFactor * 1.15 +
    approachSharpnessBias;
  const imageryDelta =
    speedFactor * 2.6 +
    speedFactor * lowAltDenseFactor * 3.0 +
    vertFactor * 0.9 +
    approachSharpnessBias * 1.1;

  const terrainMin = params.isSoftwareGl ? 6.8 : 1.8;
  const terrainMax = params.isSoftwareGl
    ? (params.appMode === 'explore' ? 12.0 : 14.2)
    : 13.5;
  const imageryMin = params.isSoftwareGl ? 6.0 : 1.6;
  const imageryMax = params.isSoftwareGl
    ? (params.appMode === 'explore' ? 11.0 : 12.8)
    : 12.5;

  const terrainSse = Number(
    clamp(baseDirectives.terrainSse + terrainDelta, terrainMin, terrainMax).toFixed(2),
  );
  const imageryBase = baseDirectives.terrainSse * (params.isSoftwareGl ? 0.9 : 0.86);
  const imagerySse = Number(
    clamp(imageryBase + imageryDelta, imageryMin, imageryMax).toFixed(2),
  );

  // Trim speculative descendant fetches & ultra-high zoom imagery requests during Mach sprints and Explore pans
  const sprintIntensity = clamp(speedFactor * (0.6 + lowAltDenseFactor * 0.65), 0, 1);
  const baseLimit = params.isSoftwareGl
    ? params.appMode === 'explore'
      ? 14
      : 11
    : params.appMode === 'explore'
      ? 12
      : 16;
  const loadingDescendantLimit = Math.max(
    params.isSoftwareGl ? 7 : 8,
    Math.round(baseLimit - sprintIntensity * (params.isSoftwareGl ? 4 : 8)),
  );
  const maxImageryLevel =
    sprintIntensity > 0.72
      ? 14
      : sprintIntensity > 0.38 || params.appMode === 'explore' || agl > 1800
        ? 15
        : params.isSoftwareGl
          ? 16
          : 17;

  return {
    terrainSse,
    imagerySse,
    loadingDescendantLimit,
    maxImageryLevel,
  };
}

/**
 * Quantizes lat/lng onto an ~25m integer spatial cache key for fast elevation lookup deduplication.
 */
export function quantizeTerrainCacheKey(lat: number, lng: number): number {
  const qLat = Math.round((lat + 90) * 4000);
  const qLng = Math.round((lng + 180) * 4000);
  return qLat * 1_600_000 + qLng;
}

/**
 * Bounded O(1) LRU spatial cache for terrain height lookups so elevation sampling
 * never suffers periodic cache-flush spikes during continuous 60fps flight.
 */
export class ElevationLruCache {
  private readonly maxEntries: number;
  private readonly map = new Map<number, number>();

  constructor(maxEntries = 1024) {
    this.maxEntries = Math.max(64, maxEntries);
  }

  public get size(): number {
    return this.map.size;
  }

  public get(key: number): number | undefined {
    const val = this.map.get(key);
    if (val === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  public set(key: number, value: number): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) {
        this.map.delete(oldest);
      }
    }
    this.map.set(key, value);
  }

  public clear(): void {
    this.map.clear();
  }
}

export interface TerrainLodParams extends FlightAdaptiveSseParams {
  tierLabel: AdaptiveQualityProfile['tierLabel'];
  frameTimeMs?: number;
  isCameraMoving?: boolean;
}

export interface TerrainLodSettings extends FlightAdaptiveSseResult {
  fogSseFactor: number;
  maxDemZoom: number;
  tileCacheSize: number;
  preloadAncestors: boolean;
  preloadSiblings: boolean;
  stutterReliefActive: boolean;
}

/**
 * Computes hardware-tier, altitude-, motion-, and frame-time-aware Cesium Globe LOD
 * parameters so lower-end hardware avoids quadtree cascade stutters while foreground terrain
 * stays crisp.
 */
export function computeTerrainLodSettings(
  baseDirectives: RenderEngineDirectives,
  params: TerrainLodParams,
): TerrainLodSettings {
  const flightSse = computeFlightAdaptiveSse(baseDirectives, params);
  const agl = Math.max(0, params.aglM);
  const frameTime = Math.max(0, params.frameTimeMs ?? 0);
  const isPerfTier = params.tierLabel === 'Performance';
  const isLowEnd = params.isSoftwareGl || isPerfTier;

  // High-altitude orbital/cruise views sub-sample distant terrain noise cleanly
  const highAltFactor = agl > 6000 ? clamp((agl - 6000) / 18000, 0, 1) : 0;
  const highAltDelta = highAltFactor * (isLowEnd ? 2.4 : 1.25);

  // During active camera drags/pans on low-end GPUs, temporarily relax LOD & fan-out to stay fluid
  const panDelta = params.isCameraMoving ? (params.isSoftwareGl ? 1.8 : isPerfTier ? 1.2 : 0.35) : 0;

  // Frame-time stutter relief: if GPU render time exceeds budget, smoothly step SSE up
  const budgetMs = params.isSoftwareGl ? 36 : isPerfTier ? 18.5 : 22;
  const stutterExcessMs = frameTime > budgetMs ? frameTime - budgetMs : 0;
  const stutterReliefActive = stutterExcessMs > 0 || (params.isCameraMoving ?? false);
  const stutterDelta = stutterExcessMs > 0 ? clamp(stutterExcessMs * 0.14, 0.5, 2.8) : 0;

  // Close-range terrain/runway crispness boost when skimming ridges or lining up on final
  const closeDetailBias =
    agl < 1600 && params.speedKnots < 210 && !params.vrActive
      ? -clamp((1600 - agl) / 1600, 0, 1) * (params.isSoftwareGl ? 0.85 : 0.65)
      : 0;

  const terrainMin = params.isSoftwareGl ? 6.4 : 1.5;
  const terrainMax = params.isSoftwareGl ? 16.0 : isPerfTier ? 14.5 : 13.5;
  const terrainSse = Number(
    clamp(
      flightSse.terrainSse + highAltDelta + panDelta + stutterDelta + closeDetailBias,
      terrainMin,
      terrainMax,
    ).toFixed(2),
  );
  const imageryBaseFloor = params.isSoftwareGl ? 5.2 : 1.25;
  const imagerySse = Number(
    clamp(
      Math.min(
        terrainSse * (params.isSoftwareGl ? 0.86 : 0.8),
        flightSse.imagerySse + highAltDelta * 0.72 + panDelta * 0.7 + stutterDelta * 0.75 + closeDetailBias * 1.15,
      ),
      imageryBaseFloor,
      13.5,
    ).toFixed(2),
  );

  // Cap descendant tile fan-out aggressively on Performance / SoftwareGL so quadtree traversal won't stall
  const tierMaxDesc = params.isSoftwareGl
    ? 7
    : isPerfTier
      ? 8
      : params.tierLabel === 'Balanced'
        ? 13
        : 18;
  const tierMinDesc = isLowEnd ? 4 : 6;
  const panOrStutterTrim = (params.isCameraMoving && isLowEnd ? 1 : 0) + (stutterExcessMs > 2 ? 2 : 0);
  const loadingDescendantLimit = clamp(
    flightSse.loadingDescendantLimit - panOrStutterTrim,
    tierMinDesc,
    tierMaxDesc,
  );

  const fogSseFactor = Number(
    clamp(
      (params.isSoftwareGl ? 4.8 : isPerfTier ? 4.0 : params.tierLabel === 'Balanced' ? 2.6 : 1.95) +
        (stutterExcessMs > 0 ? 0.6 : 0),
      1.8,
      5.5,
    ).toFixed(2),
  );

  const maxDemZoom = params.isSoftwareGl
    ? 11
    : isPerfTier
      ? params.speedKnots > 180 || agl > 4500
        ? 11
        : 12
      : params.tierLabel === 'Balanced'
        ? agl > 14000
          ? 12
          : 13
        : 13;

  const maxImageryLevel = isLowEnd
    ? Math.min(flightSse.maxImageryLevel, params.isSoftwareGl ? 15 : 16)
    : flightSse.maxImageryLevel;

  // Preload adjacent siblings only on capable GPUs during steady frames to prevent low-end tile bursts
  const preloadSiblings =
    !isLowEnd &&
    !params.isCameraMoving &&
    stutterExcessMs === 0;

  return {
    terrainSse,
    imagerySse,
    loadingDescendantLimit,
    maxImageryLevel,
    maxDemZoom,
    fogSseFactor,
    tileCacheSize: baseDirectives.tileCacheSize,
    preloadAncestors: true,
    preloadSiblings,
    stutterReliefActive,
  };
}

export interface PerfTelemetrySample {
  fps: number;
  renderRateHz: number;
  frameTimeMs: number;
  maxFrameTimeMs: number;
  terrainSse: number;
  fogSseFactor: number;
  loadingDescendantLimit: number;
  maxDemZoom: number;
  resolutionScale: number;
  queuedTiles: number;
  idleRenderMode: boolean;
  tierLabel: AdaptiveQualityProfile['tierLabel'];
  isSoftwareGl: boolean;
  stutterReliefActive: boolean;
  timestampMs: number;
}

export type PerfHealthStatus = 'SMOOTH' | 'MODERATE' | 'STUTTER';

export function classifyPerfStatus(sample: PerfTelemetrySample): {
  status: PerfHealthStatus;
  bottleneck: string;
} {
  const fpsStutter = sample.isSoftwareGl ? 18 : 30;
  const fpsMod = sample.isSoftwareGl ? 25 : 48;

  if (
    sample.frameTimeMs >= 28 ||
    sample.maxFrameTimeMs >= 45 ||
    (!sample.idleRenderMode && sample.fps < fpsStutter)
  ) {
    return {
      status: 'STUTTER',
      bottleneck:
        sample.queuedTiles > 8
          ? 'Terrain tile queue & subdivision spike'
          : sample.isSoftwareGl
            ? 'CPU Software WebGL bound'
            : 'High GPU frame cost (> 28 ms)',
    };
  }

  if (
    sample.frameTimeMs >= 16.7 ||
    sample.maxFrameTimeMs >= 26 ||
    (!sample.idleRenderMode && sample.fps < fpsMod)
  ) {
    return {
      status: 'MODERATE',
      bottleneck:
        sample.queuedTiles > 4
          ? 'Streaming & decoding terrain tiles'
          : 'Approaching 16.7 ms frame budget',
    };
  }

  return {
    status: 'SMOOTH',
    bottleneck: sample.idleRenderMode
      ? 'On-demand idle · 0 GPU spin'
      : sample.stutterReliefActive
        ? 'Dynamic LOD active · Frame pacing stable'
        : 'Within 16.7 ms 60 FPS frame budget',
  };
}



