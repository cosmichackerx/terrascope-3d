import { destinationPoint, normalizeAngleDeg, shortestAngleDeltaDeg } from './geodesy';
import type { BlackboxSample } from './types';

export type ReplayCameraMode = 'chase' | 'tower' | 'side';

export interface ReplayCameraPose {
  lat: number;
  lng: number;
  altitudeM: number;
  headingDeg: number;
  pitchDeg: number;
}

const REPLAY_STORAGE_KEY = 'terrascope_approach_replays_v1';
const MAX_SAVED_REPLAYS = 5;
const MAX_SAMPLES_PER_REPLAY = 80;

/**
 * Downsamples a blackbox approach recording to a compact bounded timeline suitable
 * for smooth scrubbing and lightweight localStorage persistence.
 */
export function compactApproachReplaySamples(
  samples: readonly BlackboxSample[],
  maxFrames = MAX_SAMPLES_PER_REPLAY,
): BlackboxSample[] {
  if (samples.length <= maxFrames) return [...samples];
  const step = (samples.length - 1) / (maxFrames - 1);
  const out: BlackboxSample[] = [];
  for (let i = 0; i < maxFrames; i++) {
    out.push(samples[Math.round(i * step)]);
  }
  return out;
}

/**
 * Linearly interpolates between adjacent BlackboxSamples using shortest-arc heading wrap
 * so scrubbing and slow-motion playback look silky smooth instead of jumping frames.
 */
export function interpolateReplaySample(
  samples: readonly BlackboxSample[],
  floatIndex: number,
): BlackboxSample | null {
  if (samples.length === 0) return null;
  if (samples.length === 1) return samples[0];
  const clamped = Math.max(0, Math.min(samples.length - 1, floatIndex));
  const i0 = Math.floor(clamped);
  const i1 = Math.min(samples.length - 1, i0 + 1);
  const t = clamped - i0;
  if (t <= 1e-4 || i0 === i1) return samples[i0];
  const a = samples[i0];
  const b = samples[i1];
  const lerp = (x: number, y: number) => x + (y - x) * t;
  return {
    ...a,
    tSec: lerp(a.tSec, b.tSec),
    lat: lerp(a.lat, b.lat),
    lng: lerp(a.lng, b.lng),
    altitudeM: lerp(a.altitudeM, b.altitudeM),
    aglM: lerp(a.aglM, b.aglM),
    speedKnots: lerp(a.speedKnots, b.speedKnots),
    speedKmh: lerp(a.speedKmh, b.speedKmh),
    headingDeg: normalizeAngleDeg(
      a.headingDeg + shortestAngleDeltaDeg(a.headingDeg, b.headingDeg) * t,
    ),
    pitchDeg: lerp(a.pitchDeg, b.pitchDeg),
    rollDeg: lerp(a.rollDeg, b.rollDeg),
    throttle: lerp(a.throttle, b.throttle),
    gForce: lerp(a.gForce, b.gForce),
    engineTempC: lerp(a.engineTempC, b.engineTempC),
    fuelPct: lerp(a.fuelPct, b.fuelPct),
    verticalSpeedFpm: lerp(a.verticalSpeedFpm, b.verticalSpeedFpm),
  };
}

/**
 * Computes camera position and orientation for Chase, Tower, or Side replay angles.
 */
export function computeReplayCameraPose(
  sample: BlackboxSample,
  anchorSample: BlackboxSample,
  mode: ReplayCameraMode,
  groundAltM: number,
): ReplayCameraPose {
  if (mode === 'tower') {
    const towerPt = destinationPoint(
      anchorSample.lat,
      anchorSample.lng,
      normalizeAngleDeg(anchorSample.headingDeg + 95),
      260,
    );
    const towerAlt = Math.max(groundAltM + 48, anchorSample.altitudeM + 42);
    const dy = (sample.lat - towerPt.lat) * 111_320;
    const dx =
      (sample.lng - towerPt.lng) *
      111_320 *
      Math.max(0.2, Math.cos((towerPt.lat * Math.PI) / 180));
    const horizDist = Math.max(10, Math.hypot(dx, dy));
    const headingDeg = normalizeAngleDeg((Math.atan2(dx, dy) * 180) / Math.PI);
    const pitchDeg = Math.max(
      -55,
      Math.min(35, (Math.atan2(sample.altitudeM - towerAlt, horizDist) * 180) / Math.PI),
    );
    return {
      lat: towerPt.lat,
      lng: towerPt.lng,
      altitudeM: towerAlt,
      headingDeg,
      pitchDeg,
    };
  }

  if (mode === 'side') {
    const sidePt = destinationPoint(
      sample.lat,
      sample.lng,
      normalizeAngleDeg(sample.headingDeg - 90),
      105,
    );
    return {
      lat: sidePt.lat,
      lng: sidePt.lng,
      altitudeM: Math.max(sample.altitudeM + 10, groundAltM + 10),
      headingDeg: normalizeAngleDeg(sample.headingDeg + 90),
      pitchDeg: -5,
    };
  }

  // Default: trailing chase camera
  const chasePt = destinationPoint(
    sample.lat,
    sample.lng,
    normalizeAngleDeg(sample.headingDeg + 180),
    115,
  );
  return {
    lat: chasePt.lat,
    lng: chasePt.lng,
    altitudeM: Math.max(sample.altitudeM + 24, groundAltM + 12),
    headingDeg: normalizeAngleDeg(sample.headingDeg),
    pitchDeg: -10,
  };
}

type StoredReplayMap = Record<string, BlackboxSample[]>;

function readReplayMap(): StoredReplayMap {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(REPLAY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StoredReplayMap) : {};
  } catch {
    return {};
  }
}

export function saveApproachReplay(landingId: string, samples: readonly BlackboxSample[]): void {
  if (!landingId || samples.length < 2) return;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const map = readReplayMap();
    const compacted = compactApproachReplaySamples(samples);
    const next: StoredReplayMap = { [landingId]: compacted };
    for (const [k, v] of Object.entries(map)) {
      if (k === landingId) continue;
      if (Object.keys(next).length >= MAX_SAVED_REPLAYS) break;
      next[k] = v;
    }
    window.localStorage.setItem(REPLAY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadApproachReplay(landingId: string): BlackboxSample[] | null {
  if (!landingId) return null;
  const map = readReplayMap();
  const hit = map[landingId];
  return Array.isArray(hit) && hit.length >= 2 ? hit : null;
}

export function getSavedReplayIds(): Set<string> {
  const map = readReplayMap();
  return new Set(Object.keys(map).filter((k) => Array.isArray(map[k]) && map[k].length >= 2));
}

export interface ApproachGhostRecord {
  landingId: string;
  airportIcao: string;
  runwayEnd: 'primary' | 'reciprocal';
  runwayLabel: string;
  score: number;
  grade: string;
  savedAtIso: string;
  samples: BlackboxSample[];
}

const BEST_GHOST_STORAGE_KEY = 'terrascope_best_approach_ghosts_v1';
const MAX_BEST_GHOSTS = 12;

export function getApproachGhostKey(
  airportIcao: string,
  runwayEnd: 'primary' | 'reciprocal' = 'primary',
): string {
  return `${airportIcao.toUpperCase()}:${runwayEnd}`;
}

type StoredGhostMap = Record<string, ApproachGhostRecord>;

function readBestGhostMap(): StoredGhostMap {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(BEST_GHOST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StoredGhostMap) : {};
  } catch {
    return {};
  }
}

/**
 * Persists a touchdown approach path as the personal-best 3D ghost for that airport
 * and runway end whenever it beats or matches the previous best score.
 */
export function saveBestApproachGhost(
  record: Omit<ApproachGhostRecord, 'samples' | 'savedAtIso'> & {
    samples: readonly BlackboxSample[];
    savedAtIso?: string;
  },
): boolean {
  if (!record.airportIcao || record.samples.length < 2) return false;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const map = readBestGhostMap();
    const key = getApproachGhostKey(record.airportIcao, record.runwayEnd);
    const existing = map[key];
    if (existing && existing.score > record.score) {
      return false;
    }
    const stored: ApproachGhostRecord = {
      landingId: record.landingId,
      airportIcao: record.airportIcao.toUpperCase(),
      runwayEnd: record.runwayEnd,
      runwayLabel: record.runwayLabel,
      score: record.score,
      grade: record.grade,
      savedAtIso: record.savedAtIso ?? new Date().toISOString(),
      samples: compactApproachReplaySamples(record.samples),
    };
    const next: StoredGhostMap = { [key]: stored };
    for (const [k, v] of Object.entries(map)) {
      if (k === key) continue;
      if (Object.keys(next).length >= MAX_BEST_GHOSTS) break;
      next[k] = v;
    }
    window.localStorage.setItem(BEST_GHOST_STORAGE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function getBestApproachGhost(
  airportIcao: string,
  runwayEnd: 'primary' | 'reciprocal' = 'primary',
): ApproachGhostRecord | null {
  if (!airportIcao) return null;
  const map = readBestGhostMap();
  const hit = map[getApproachGhostKey(airportIcao, runwayEnd)];
  return hit && Array.isArray(hit.samples) && hit.samples.length >= 2 ? hit : null;
}

export function getAllBestApproachGhosts(): ApproachGhostRecord[] {
  const map = readBestGhostMap();
  return Object.values(map).filter((g) => g && Array.isArray(g.samples) && g.samples.length >= 2);
}

/**
 * Interpolates a best-approach ghost sample synchronized to normalized timeline progress (0..1).
 */
export function sampleGhostAtProgress(
  samples: readonly BlackboxSample[],
  progress01: number,
): BlackboxSample | null {
  if (samples.length === 0) return null;
  if (samples.length === 1) return samples[0];
  const clamped = Math.max(0, Math.min(1, progress01));
  return interpolateReplaySample(samples, clamped * (samples.length - 1));
}

export interface GhostApproachDelta {
  progress01: number;
  /** Negative means ahead/faster than the saved ghost; positive means behind/slower */
  timeDeltaSec: number;
  /** Positive means above the ghost glideslope; negative means below */
  altDeltaM: number;
  /** Positive means faster than ghost; negative means slower */
  speedDeltaKt: number;
  ghostAltM: number;
  ghostSpeedKt: number;
  distanceToGhostM: number;
}

/**
 * Matches a live piloted approach pose to the nearest recorded point along a
 * saved best ghost path and computes live time, altitude, and speed deltas.
 */
export function computeGhostApproachDelta(
  vehicle: {
    lat: number;
    lng: number;
    altitudeM: number;
    speedKnots: number;
  },
  ghostSamples: readonly BlackboxSample[],
  currentElapsedSec: number,
): GhostApproachDelta | null {
  if (!ghostSamples || ghostSamples.length < 2) return null;

  let bestIdx = 0;
  let bestDistSq = Infinity;
  const cosLat = Math.max(0.2, Math.cos((vehicle.lat * Math.PI) / 180));
  for (let i = 0; i < ghostSamples.length; i++) {
    const s = ghostSamples[i];
    const dy = (s.lat - vehicle.lat) * 111_320;
    const dx = (s.lng - vehicle.lng) * 111_320 * cosLat;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }

  const distM = Math.sqrt(bestDistSq);
  // Only show live delta when reasonably close to the saved approach corridor (< 4.5 km)
  if (distM > 4500) return null;

  const ghost = ghostSamples[bestIdx];
  const ghostStart = ghostSamples[0].tSec;
  const ghostElapsed = Math.max(0, ghost.tSec - ghostStart);
  const progress01 = bestIdx / (ghostSamples.length - 1);

  return {
    progress01,
    timeDeltaSec: Number((currentElapsedSec - ghostElapsed).toFixed(2)),
    altDeltaM: Math.round(vehicle.altitudeM - ghost.altitudeM),
    speedDeltaKt: Math.round(vehicle.speedKnots - ghost.speedKnots),
    ghostAltM: Math.round(ghost.altitudeM),
    ghostSpeedKt: Math.round(ghost.speedKnots),
    distanceToGhostM: Math.round(distM),
  };
}


