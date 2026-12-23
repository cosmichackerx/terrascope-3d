import { clamp, normalizeAngleDeg } from './geodesy';
import { computeWeatherWindVisuals } from './instrumentDynamics';
import type { WeatherMode, WindAltitudeLayer } from './types';
import { wasmEvaluateWindFieldBatch } from './wasmKernels';

export interface WindStreamParticle {
  lat: number;
  lng: number;
  altM: number;
  prevLat: number;
  prevLng: number;
  prevAltM: number;
  ageSec: number;
  maxAgeSec: number;
  phaseOffset: number;
  turbulenceFactor: number;
  stratumFactor: number;
}

export interface WindParticleFieldConfig {
  centerLat: number;
  centerLng: number;
  centerAltM: number;
  windDirectionDeg: number;
  windSpeedKnots: number;
  turbulenceIntensity: number;
  weather: WeatherMode;
  radiusMeters: number;
  boxHeightMeters?: number;
  altitudeLayer?: WindAltitudeLayer;
  count: number;
}

export interface WindAltitudeBandSpec {
  layer: WindAltitudeLayer;
  label: string;
  altitudeBandText: string;
  centerAltM: number;
  boxHeightM: number;
  speedMultiplier: number;
  streakBoost: number;
  stratumColorMix: number; // 0 = low boundary cyan, 0.5 = mid troposphere, 1 = high-alt jet stream
}

/**
 * Resolves 3D volumetric wind bounding altitude, vertical thickness, and jet-stream
 * speed amplification for low boundary layer, mid troposphere, high-altitude jet stream,
 * or full atmospheric column visualization across the globe.
 */
export function resolveWindAltitudeBandSpec(
  layer: WindAltitudeLayer | undefined,
  groundAltM: number,
  vehicleOrCamAltM: number,
  isPilotMode: boolean,
): WindAltitudeBandSpec {
  const mode: WindAltitudeLayer = layer ?? 'all';
  switch (mode) {
    case 'low':
      return {
        layer: 'low',
        label: 'Boundary Layer',
        altitudeBandText: '0.2–2.2 km',
        centerAltM: Math.max(groundAltM + 650, isPilotMode ? vehicleOrCamAltM : groundAltM + 750),
        boxHeightM: 1850,
        speedMultiplier: 1.0,
        streakBoost: 1.0,
        stratumColorMix: 0.0,
      };
    case 'mid':
      return {
        layer: 'mid',
        label: 'Mid Troposphere',
        altitudeBandText: '2.5–6.5 km',
        centerAltM: Math.max(groundAltM + 1400, 4400),
        boxHeightM: 3600,
        speedMultiplier: 1.38,
        streakBoost: 1.24,
        stratumColorMix: 0.48,
      };
    case 'jetstream':
      return {
        layer: 'jetstream',
        label: 'Polar Jet Stream',
        altitudeBandText: '7.5–13.0 km',
        centerAltM: Math.max(groundAltM + 2600, 10200),
        boxHeightM: 5200,
        speedMultiplier: 2.15,
        streakBoost: 1.68,
        stratumColorMix: 1.0,
      };
    case 'all':
    default: {
      const highOrbital = !isPilotMode && vehicleOrCamAltM > 14000;
      return {
        layer: 'all',
        label: 'Full Column',
        altitudeBandText: highOrbital ? '0.5–12.5 km' : '0.3–9.0 km',
        centerAltM: isPilotMode
          ? Math.max(vehicleOrCamAltM, groundAltM + 180)
          : Math.max(groundAltM + 1800, Math.min(6800, vehicleOrCamAltM * 0.36)),
        boxHeightM: isPilotMode ? 2400 : highOrbital ? 11500 : 7200,
        speedMultiplier: highOrbital ? 1.65 : 1.22,
        streakBoost: highOrbital ? 1.42 : 1.15,
        stratumColorMix: highOrbital ? 0.72 : 0.35,
      };
    }
  }
}

const METERS_PER_DEG_LAT = 111_320;

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function createWindParticlePool(
  config: WindParticleFieldConfig,
): WindStreamParticle[] {
  const pool: WindStreamParticle[] = [];
  const degLatSpan = config.radiusMeters / METERS_PER_DEG_LAT;
  const cosLat = Math.max(0.2, Math.cos((config.centerLat * Math.PI) / 180));
  const degLngSpan = degLatSpan / cosLat;

  for (let i = 0; i < config.count; i++) {
    const r1 = seededRand(i * 3 + 1);
    const r2 = seededRand(i * 3 + 2);
    const r3 = seededRand(i * 3 + 3);
    const stratum = (i % 3) / 2; // 0, 0.5, 1.0 altitude strata
    const lat = config.centerLat + (r1 - 0.5) * 2 * degLatSpan;
    const lng = config.centerLng + (r2 - 0.5) * 2 * degLngSpan;
    const altM = Math.max(60, config.centerAltM + (r3 - 0.45) * 1150 + (stratum - 0.5) * 420);
    const maxAgeSec = 1.45 + seededRand(i * 7 + 5) * 1.45;
    pool.push({
      lat,
      lng,
      altM,
      prevLat: lat,
      prevLng: lng,
      prevAltM: altM,
      ageSec: seededRand(i * 11 + 9) * maxAgeSec,
      maxAgeSec,
      phaseOffset: seededRand(i * 13 + 7) * Math.PI * 2,
      turbulenceFactor: 0.45 + seededRand(i * 17 + 3) * 0.95,
      stratumFactor: 0.8 + stratum * 0.42,
    });
  }
  return pool;
}

let windScratchCap = 0;
let windPhasesBuf = new Float32Array(0);
let windTurbBuf = new Float32Array(0);
let windStratumBuf = new Float32Array(0);
let windOutDLat = new Float32Array(0);
let windOutDLng = new Float32Array(0);
let windOutDAlt = new Float32Array(0);

function ensureWindScratch(count: number): void {
  if (count <= windScratchCap) return;
  windScratchCap = Math.max(64, count);
  windPhasesBuf = new Float32Array(windScratchCap);
  windTurbBuf = new Float32Array(windScratchCap);
  windStratumBuf = new Float32Array(windScratchCap);
  windOutDLat = new Float32Array(windScratchCap);
  windOutDLng = new Float32Array(windScratchCap);
  windOutDAlt = new Float32Array(windScratchCap);
}

/**
 * Advances all volumetric 3D wind stream particles in-place around the active focus center.
 * Runs advection and eddy/vertical turbulence waves natively inside WASM linear memory
 * with zero per-frame allocations and an exact JS fallback.
 */
export function stepWindParticlePool(
  pool: WindStreamParticle[],
  config: WindParticleFieldConfig,
  dtSec: number,
  simTimeSec: number,
): void {
  const count = pool.length;
  if (count === 0) return;

  const safeDt = clamp(dtSec, 0.001, 0.05);
  const cosLat = Math.max(0.2, Math.cos((config.centerLat * Math.PI) / 180));
  const degLatSpan = config.radiusMeters / METERS_PER_DEG_LAT;
  const degLngSpan = degLatSpan / cosLat;

  const weatherVisuals = computeWeatherWindVisuals(
    config.weather,
    config.windSpeedKnots,
    config.turbulenceIntensity,
  );

  // Meteorological wind direction is FROM -> flow vector goes TO (+180 deg)
  const flowHeadingRad = (normalizeAngleDeg(config.windDirectionDeg + 180) * Math.PI) / 180;
  // Exaggerate advection visually so volumetric streams clearly communicate speed & direction
  const speedMps =
    Math.max(12, weatherVisuals.effectiveSpeedKnots * 0.514444) *
    5.4 *
    (0.85 + weatherVisuals.streakLengthMultiplier * 0.25);

  const dLatPerSec = (Math.cos(flowHeadingRad) * speedMps) / METERS_PER_DEG_LAT;
  const dLngPerSec = (Math.sin(flowHeadingRad) * speedMps) / (METERS_PER_DEG_LAT * cosLat);
  const crossNorth = -Math.sin(flowHeadingRad);
  const crossEast = Math.cos(flowHeadingRad);
  const turb = weatherVisuals.effectiveTurbulence;
  const baseSlopeVz = speedMps * weatherVisuals.verticalTiltRatio * 0.35;

  ensureWindScratch(count);
  for (let i = 0; i < count; i++) {
    const p = pool[i];
    windPhasesBuf[i] = p.phaseOffset;
    windTurbBuf[i] = p.turbulenceFactor;
    windStratumBuf[i] = p.stratumFactor;
  }

  const usedWasm = wasmEvaluateWindFieldBatch(
    windPhasesBuf,
    windTurbBuf,
    windStratumBuf,
    count,
    {
      simTimeSec,
      baseDLatPerSec: dLatPerSec,
      baseDLngPerSec: dLngPerSec,
      crossNorth,
      crossEast,
      turbulence: turb,
      baseSlopeVz,
      invMetersPerDegLat: 1 / METERS_PER_DEG_LAT,
      invMetersPerDegLng: 1 / (METERS_PER_DEG_LAT * cosLat),
      dtSec: safeDt,
    },
    windOutDLat,
    windOutDLng,
    windOutDAlt,
  );

  for (let i = 0; i < count; i++) {
    const p = pool[i];
    p.ageSec += safeDt;

    const outOfBounds =
      Math.abs(p.lat - config.centerLat) > degLatSpan * 1.18 ||
      Math.abs(p.lng - config.centerLng) > degLngSpan * 1.18 ||
      Math.abs(p.altM - config.centerAltM) > 1650;

    if (p.ageSec >= p.maxAgeSec || outOfBounds) {
      const seed = i * 31 + Math.floor(simTimeSec * 12);
      // Respawn upwind across the volumetric cross-section so streams flow steadily through the camera frustum
      const rCross = seededRand(seed + 1) - 0.5;
      const rUpwind = -0.25 - seededRand(seed + 2) * 0.65;
      const crossHeading = flowHeadingRad + Math.PI / 2;
      const newLat =
        config.centerLat +
        (Math.cos(flowHeadingRad) * rUpwind + Math.cos(crossHeading) * rCross) * degLatSpan * 1.55;
      const newLng =
        config.centerLng +
        (Math.sin(flowHeadingRad) * rUpwind + Math.sin(crossHeading) * rCross) * degLngSpan * 1.55;
      const newAlt = Math.max(
        55,
        config.centerAltM + (seededRand(seed + 3) - 0.45) * 1150 + (p.stratumFactor - 1.0) * 900,
      );

      p.lat = newLat;
      p.lng = newLng;
      p.altM = newAlt;
      p.prevLat = newLat;
      p.prevLng = newLng;
      p.prevAltM = newAlt;
      p.ageSec = 0;
      continue;
    }

    p.prevLat = p.lat;
    p.prevLng = p.lng;
    p.prevAltM = p.altM;

    if (usedWasm) {
      p.lat += windOutDLat[i];
      p.lng += windOutDLng[i];
      p.altM = Math.max(35, p.altM + windOutDAlt[i]);
    } else {
      const eddyWave = Math.sin(simTimeSec * (2.2 + turb * 2.1) + p.phaseOffset + i * 0.17);
      const verticalWave =
        Math.cos(simTimeSec * (2.8 + turb * 2.4) + p.phaseOffset) * turb * 46 * p.turbulenceFactor;
      const crossLateralMps = eddyWave * turb * 24 * p.turbulenceFactor;
      const dLatEddy = (crossNorth * crossLateralMps) / METERS_PER_DEG_LAT;
      const dLngEddy = (crossEast * crossLateralMps) / (METERS_PER_DEG_LAT * cosLat);

      p.lat += (dLatPerSec * p.stratumFactor + dLatEddy) * safeDt;
      p.lng += (dLngPerSec * p.stratumFactor + dLngEddy) * safeDt;
      p.altM = Math.max(35, p.altM + (baseSlopeVz + verticalWave) * safeDt);
    }
  }
}

export function getWindParticleTrailEndpoint(
  p: WindStreamParticle,
  windDirectionDeg: number,
  windSpeedKnots: number,
  latRef: number,
): { tailLat: number; tailLng: number; tailAltM: number } {
  const flowHeadingRad = (normalizeAngleDeg(windDirectionDeg + 180) * Math.PI) / 180;
  const streakLenM = clamp(85 + windSpeedKnots * 4.5, 95, 360);
  const cosLat = Math.max(0.2, Math.cos((latRef * Math.PI) / 180));
  const tailLat = p.lat - (Math.cos(flowHeadingRad) * streakLenM) / METERS_PER_DEG_LAT;
  const tailLng = p.lng - (Math.sin(flowHeadingRad) * streakLenM) / (METERS_PER_DEG_LAT * cosLat);
  const tailAltM = Math.max(30, p.altM - (p.altM - p.prevAltM) * 2.5);
  return { tailLat, tailLng, tailAltM };
}

/**
 * Zero-allocation variant of getWindParticleTrailEndpoint writing into a reusable 3-tuple.
 */
export function writeWindParticleTrailEndpoint(
  p: WindStreamParticle,
  windDirectionDeg: number,
  windSpeedKnots: number,
  latRef: number,
  outTuple: [number, number, number],
): void {
  const flowHeadingRad = (normalizeAngleDeg(windDirectionDeg + 180) * Math.PI) / 180;
  const streakLenM = clamp(85 + windSpeedKnots * 4.5, 95, 360);
  const cosLat = Math.max(0.2, Math.cos((latRef * Math.PI) / 180));
  outTuple[0] = p.lat - (Math.cos(flowHeadingRad) * streakLenM) / METERS_PER_DEG_LAT;
  outTuple[1] = p.lng - (Math.sin(flowHeadingRad) * streakLenM) / (METERS_PER_DEG_LAT * cosLat);
  outTuple[2] = Math.max(30, p.altM - (p.altM - p.prevAltM) * 2.5);
}

// Each volumetric 3D filament uses 2 orthogonal crossed ribbon planes (horizontal + vertical cruciform)
// so airflow streams maintain rich 3D volume from cockpit, chase, oblique, and top-down perspectives.
export const WIND_FLOATS_PER_VERTEX = 4; // [rtcX, rtcY, rtcZ, alpha]
export const WIND_VERTICES_PER_FILAMENT = 8;
export const WIND_FLOATS_PER_FILAMENT = WIND_FLOATS_PER_VERTEX * WIND_VERTICES_PER_FILAMENT; // 32
export const WIND_INDICES_PER_FILAMENT = 12;

export const WIND_VERTICES_PER_QUAD = WIND_VERTICES_PER_FILAMENT;
export const WIND_FLOATS_PER_QUAD = WIND_FLOATS_PER_FILAMENT;
export const WIND_INDICES_PER_QUAD = WIND_INDICES_PER_FILAMENT;

export interface WindStreamBasis {
  centerLat: number;
  centerLng: number;
  centerAltM: number;
  /** Unit East vector in ECEF [x, y, z] */
  eastEcef: readonly [number, number, number];
  /** Unit North vector in ECEF [x, y, z] */
  northEcef: readonly [number, number, number];
  /** Unit Up vector in ECEF [x, y, z] */
  upEcef: readonly [number, number, number];
  windDirectionDeg: number;
  windSpeedKnots: number;
  turbulenceIntensity: number;
  weather: WeatherMode;
  ribbonHalfWidthM?: number;
}

/**
 * Packs volumetric cruciform (horizontal + vertical orthogonal planes) 3D wind stream
 * filaments directly into a pre-allocated Float32Array (Relative-To-Center ECEF + alpha).
 * Zero per-frame heap allocations for stutter-free GPU bufferSubData reuse.
 *
 * Returns the number of active volumetric filaments written.
 */
export function packWindStreamRibbonVertices(
  pool: readonly WindStreamParticle[],
  activeCount: number,
  basis: WindStreamBasis,
  outVertices: Float32Array,
): number {
  const maxByBuffer = Math.floor(outVertices.length / WIND_FLOATS_PER_FILAMENT);
  const count = Math.min(pool.length, Math.max(0, activeCount), maxByBuffer);
  if (count === 0) return 0;

  const weatherVisuals = computeWeatherWindVisuals(
    basis.weather,
    basis.windSpeedKnots,
    basis.turbulenceIntensity,
  );

  const cosLat = Math.max(0.2, Math.cos((basis.centerLat * Math.PI) / 180));
  const metersPerDegLng = METERS_PER_DEG_LAT * cosLat;
  const flowHeadingRad = (normalizeAngleDeg(basis.windDirectionDeg + 180) * Math.PI) / 180;
  const flowNorth = Math.cos(flowHeadingRad);
  const flowEast = Math.sin(flowHeadingRad);

  // Perpendicular lateral ribbon vector across airflow
  const perpNorth = -flowEast;
  const perpEast = flowNorth;

  const streakLenM = clamp(
    (95 + weatherVisuals.effectiveSpeedKnots * 4.8) * weatherVisuals.streakLengthMultiplier,
    105,
    490,
  );
  const headHalfW =
    basis.ribbonHalfWidthM ??
    clamp((6.2 + weatherVisuals.effectiveSpeedKnots * 0.14) * weatherVisuals.ribbonThicknessMultiplier, 6.2, 16.5);
  const tailHalfW = headHalfW * 0.24;
  const headHalfH = headHalfW * 0.88;
  const tailHalfH = tailHalfW * 0.88;
  const turbGain = clamp(0.68 + weatherVisuals.effectiveTurbulence * 0.44, 0.68, 1.12);

  const [ex, ey, ez] = basis.eastEcef;
  const [nx, ny, nz] = basis.northEcef;
  const [ux, uy, uz] = basis.upEcef;
  const inv2R = 1 / (2 * 6_378_137);

  for (let i = 0; i < count; i++) {
    const p = pool[i];
    const ageRatio = clamp(p.ageSec / Math.max(0.2, p.maxAgeSec), 0, 1);
    const lifeEnvelope = Math.sin(ageRatio * Math.PI);
    const headAlpha = clamp((0.34 + lifeEnvelope * 0.56) * turbGain, 0.08, 0.94);
    const tailAlpha = headAlpha * 0.05;

    const headEastM = (p.lng - basis.centerLng) * metersPerDegLng;
    const headNorthM = (p.lat - basis.centerLat) * METERS_PER_DEG_LAT;
    const headUpRaw = p.altM - basis.centerAltM;
    const headUpM = headUpRaw - (headEastM * headEastM + headNorthM * headNorthM) * inv2R;

    const tailEastM = headEastM - flowEast * streakLenM;
    const tailNorthM = headNorthM - flowNorth * streakLenM;
    const vertShift = (p.altM - p.prevAltM) * 2.8 + streakLenM * weatherVisuals.verticalTiltRatio * 0.45;
    const tailUpRaw = Math.max(25, p.altM - vertShift) - basis.centerAltM;
    const tailUpM = tailUpRaw - (tailEastM * tailEastM + tailNorthM * tailNorthM) * inv2R;

    const off = i * WIND_FLOATS_PER_FILAMENT;

    // --- Plane 1: Horizontal Lateral Vane (vertices 0..3) ---
    // 0: Tail Left
    const tlE = tailEastM + perpEast * tailHalfW;
    const tlN = tailNorthM + perpNorth * tailHalfW;
    outVertices[off] = ex * tlE + nx * tlN + ux * tailUpM;
    outVertices[off + 1] = ey * tlE + ny * tlN + uy * tailUpM;
    outVertices[off + 2] = ez * tlE + nz * tlN + uz * tailUpM;
    outVertices[off + 3] = tailAlpha;

    // 1: Tail Right
    const trE = tailEastM - perpEast * tailHalfW;
    const trN = tailNorthM - perpNorth * tailHalfW;
    outVertices[off + 4] = ex * trE + nx * trN + ux * tailUpM;
    outVertices[off + 5] = ey * trE + ny * trN + uy * tailUpM;
    outVertices[off + 6] = ez * trE + nz * trN + uz * tailUpM;
    outVertices[off + 7] = tailAlpha;

    // 2: Nose Right
    const nrE = headEastM - perpEast * headHalfW;
    const nrN = headNorthM - perpNorth * headHalfW;
    outVertices[off + 8] = ex * nrE + nx * nrN + ux * headUpM;
    outVertices[off + 9] = ey * nrE + ny * nrN + uy * headUpM;
    outVertices[off + 10] = ez * nrE + nz * nrN + uz * headUpM;
    outVertices[off + 11] = headAlpha;

    // 3: Nose Left
    const nlE = headEastM + perpEast * headHalfW;
    const nlN = headNorthM + perpNorth * headHalfW;
    outVertices[off + 12] = ex * nlE + nx * nlN + ux * headUpM;
    outVertices[off + 13] = ey * nlE + ny * nlN + uy * headUpM;
    outVertices[off + 14] = ez * nlE + nz * nlN + uz * headUpM;
    outVertices[off + 15] = headAlpha;

    // --- Plane 2: Orthogonal Vertical Vane (vertices 4..7) for 360° volumetric depth ---
    // 4: Tail Bottom
    const tailBotU = tailUpM - tailHalfH;
    outVertices[off + 16] = ex * tailEastM + nx * tailNorthM + ux * tailBotU;
    outVertices[off + 17] = ey * tailEastM + ny * tailNorthM + uy * tailBotU;
    outVertices[off + 18] = ez * tailEastM + nz * tailNorthM + uz * tailBotU;
    outVertices[off + 19] = tailAlpha;

    // 5: Tail Top
    const tailTopU = tailUpM + tailHalfH;
    outVertices[off + 20] = ex * tailEastM + nx * tailNorthM + ux * tailTopU;
    outVertices[off + 21] = ey * tailEastM + ny * tailNorthM + uy * tailTopU;
    outVertices[off + 22] = ez * tailEastM + nz * tailNorthM + uz * tailTopU;
    outVertices[off + 23] = tailAlpha;

    // 6: Nose Top
    const headTopU = headUpM + headHalfH;
    outVertices[off + 24] = ex * headEastM + nx * headNorthM + ux * headTopU;
    outVertices[off + 25] = ey * headEastM + ny * headNorthM + uy * headTopU;
    outVertices[off + 26] = ez * headEastM + nz * headNorthM + uz * headTopU;
    outVertices[off + 27] = headAlpha;

    // 7: Nose Bottom
    const headBotU = headUpM - headHalfH;
    outVertices[off + 28] = ex * headEastM + nx * headNorthM + ux * headBotU;
    outVertices[off + 29] = ey * headEastM + ny * headNorthM + uy * headBotU;
    outVertices[off + 30] = ez * headEastM + nz * headNorthM + uz * headBotU;
    outVertices[off + 31] = headAlpha;
  }

  return count;
}

// Static GPU seed layout for direct vertex-shader wind advection & helical vortex curl:
// [seedU, seedV, seedW, endFlag (0 tail / 1 head), planeSign (-1/+1 horiz, -2/+2 vert), phase, turbScale]
export const WIND_GPU_SEED_FLOATS_PER_VERTEX = 7;
export const WIND_GPU_SEED_FLOATS_PER_FILAMENT =
  WIND_GPU_SEED_FLOATS_PER_VERTEX * WIND_VERTICES_PER_FILAMENT; // 56

/**
 * Packs static pseudo-random 3D seeds & cruciform vane descriptors into a Float32Array once
 * so the GPU vertex shader computes 100% of wind advection, helical vortex curl, and fading.
 */
export function packWindVortexGpuSeedVertices(
  count: number,
  outVertices: Float32Array,
): number {
  const safeCount = Math.min(
    Math.max(0, Math.floor(count)),
    Math.floor(outVertices.length / WIND_GPU_SEED_FLOATS_PER_FILAMENT),
  );

  // 8 vertices matching the existing 12-index cruciform topology:
  // 0..3 horizontal vane (tail +1, tail -1, head -1, head +1)
  // 4..7 vertical vane (tail -2, tail +2, head +2, head -2)
  const vertexSpecs: readonly [number, number][] = [
    [0, 1],
    [0, -1],
    [1, -1],
    [1, 1],
    [0, -2],
    [0, 2],
    [1, 2],
    [1, -2],
  ];

  for (let i = 0; i < safeCount; i++) {
    const su = seededRand(i * 7 + 1);
    const sv = seededRand(i * 7 + 2);
    const sw = seededRand(i * 7 + 3);
    const phase = seededRand(i * 7 + 4) * Math.PI * 2;
    const turbScale = 0.55 + seededRand(i * 7 + 5) * 0.9;

    const base = i * WIND_GPU_SEED_FLOATS_PER_FILAMENT;
    for (let v = 0; v < WIND_VERTICES_PER_FILAMENT; v++) {
      const off = base + v * WIND_GPU_SEED_FLOATS_PER_VERTEX;
      outVertices[off] = su;
      outVertices[off + 1] = sv;
      outVertices[off + 2] = sw;
      outVertices[off + 3] = vertexSpecs[v][0];
      outVertices[off + 4] = vertexSpecs[v][1];
      outVertices[off + 5] = phase;
      outVertices[off + 6] = turbScale;
    }
  }

  return safeCount;
}
