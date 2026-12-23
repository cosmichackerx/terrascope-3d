import { clamp, haversineMeters, proceduralElevationAt } from './geodesy';
import type {
  BlackboxSample,
  MissionCheckpoint,
  MissionDefinition,
  TrackedVehicle,
  VehicleType,
} from './types';

export type MissionGrade = 'S' | 'A' | 'B' | 'C' | 'D';

export interface MissionGateSplit {
  index: number;
  label: string;
  kind: MissionCheckpoint['kind'];
  elapsedSec: number;
  legDurationSec: number;
  parTargetSec: number;
  deltaSec: number;
}

export interface MissionScoreBreakdown {
  speedScore: number; // max 450
  safetyScore: number; // max 300
  precisionScore: number; // max 250
}

export interface MissionDebriefMetrics {
  maxSpeedKnots: number;
  maxSpeedKmh: number;
  maxAltitudeM: number;
  minAglM: number;
  maxGForce: number;
  airframeDamagePct: number;
  dropAccuracyPct: number | null;
}

export interface MissionDebriefRecord {
  id: string;
  missionId: string;
  missionTitle: string;
  vehicleType: VehicleType;
  vehicleCallsign: string;
  completedAt: string;
  elapsedSec: number;
  parTimeSec: number;
  totalScore: number;
  grade: MissionGrade;
  isNewBestTime: boolean;
  isNewBestScore: boolean;
  rewardXp: number;
  bonusXp: number;
  breakdown: MissionScoreBreakdown;
  metrics: MissionDebriefMetrics;
  gateSplits: MissionGateSplit[];
  samples: BlackboxSample[];
}

export interface MissionPersonalBest {
  bestTimeSec: number;
  bestScore: number;
  bestGrade: MissionGrade;
}

export interface MissionElevationProfilePoint {
  distKm: number;
  terrainElevM: number;
  targetAltM: number;
  checkpointIndex?: number;
  label?: string;
  kind?: MissionCheckpoint['kind'];
}

export interface MissionElevationProfile {
  totalDistanceKm: number;
  minElevM: number;
  maxElevM: number;
  points: MissionElevationProfilePoint[];
  gateNodes: MissionElevationProfilePoint[];
}

const MISSION_RECORDS_KEY = 'terrascope_mission_records_v1';
const MISSION_DEBRIEFS_KEY = 'terrascope_mission_debriefs_v1';
const MAX_STORED_DEBRIEFS = 8;
const MAX_DEBRIEF_SAMPLES = 220;

const GRADE_RANK: Record<MissionGrade, number> = {
  S: 5,
  A: 4,
  B: 3,
  C: 2,
  D: 1,
};

export function downsampleDebriefSamples(
  samples: BlackboxSample[],
  maxCount = MAX_DEBRIEF_SAMPLES,
): BlackboxSample[] {
  if (samples.length <= maxCount) {
    return samples.slice();
  }
  const out: BlackboxSample[] = [];
  const step = (samples.length - 1) / Math.max(1, maxCount - 1);
  for (let i = 0; i < maxCount; i++) {
    const idx = Math.min(samples.length - 1, Math.round(i * step));
    out.push(samples[idx]);
  }
  return out;
}

export function buildMissionElevationProfile(
  mission: MissionDefinition,
  terrainSampler: (lat: number, lng: number) => number = proceduralElevationAt,
): MissionElevationProfile {
  const cps = mission.checkpoints;
  if (cps.length === 0) {
    return {
      totalDistanceKm: 0,
      minElevM: 0,
      maxElevM: 1000,
      points: [],
      gateNodes: [],
    };
  }

  const points: MissionElevationProfilePoint[] = [];
  const gateNodes: MissionElevationProfilePoint[] = [];
  let cumDistKm = 0;
  let minElevM = Infinity;
  let maxElevM = -Infinity;

  for (let i = 0; i < cps.length; i++) {
    const curr = cps[i];
    if (i > 0) {
      const prev = cps[i - 1];
      const legM = haversineMeters(prev.lat, prev.lng, curr.lat, curr.lng);
      const steps = 6;
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const lat = prev.lat + (curr.lat - prev.lat) * t;
        const lng = prev.lng + (curr.lng - prev.lng) * t;
        const terrainElevM = Math.round(terrainSampler(lat, lng));
        const targetAltM = Math.round(prev.targetAltM + (curr.targetAltM - prev.targetAltM) * t);
        const distKm = Number((cumDistKm + (legM * t) / 1000).toFixed(2));
        minElevM = Math.min(minElevM, terrainElevM, targetAltM);
        maxElevM = Math.max(maxElevM, terrainElevM, targetAltM);
        points.push({ distKm, terrainElevM, targetAltM });
      }
      cumDistKm += legM / 1000;
    }

    const gateTerrainM = Math.round(terrainSampler(curr.lat, curr.lng));
    const gateNode: MissionElevationProfilePoint = {
      distKm: Number(cumDistKm.toFixed(2)),
      terrainElevM: gateTerrainM,
      targetAltM: Math.round(curr.targetAltM),
      checkpointIndex: curr.index,
      label: curr.label,
      kind: curr.kind,
    };
    minElevM = Math.min(minElevM, gateTerrainM, curr.targetAltM);
    maxElevM = Math.max(maxElevM, gateTerrainM, curr.targetAltM);
    points.push(gateNode);
    gateNodes.push(gateNode);
  }

  if (!Number.isFinite(minElevM) || !Number.isFinite(maxElevM)) {
    minElevM = 0;
    maxElevM = 1000;
  }

  return {
    totalDistanceKm: Number(cumDistKm.toFixed(2)),
    minElevM: Math.max(0, minElevM - 120),
    maxElevM: maxElevM + 220,
    points,
    gateNodes,
  };
}

export function classifyMissionGrade(
  totalScore: number,
  elapsedSec: number,
  parTimeSec: number,
): MissionGrade {
  if (totalScore >= 880 && elapsedSec <= parTimeSec * 1.02) return 'S';
  if (totalScore >= 740) return 'A';
  if (totalScore >= 580) return 'B';
  if (totalScore >= 400) return 'C';
  return 'D';
}

export function scoreMissionRun(input: {
  mission: MissionDefinition;
  elapsedSec: number;
  splitTimesSec: number[];
  vehicle: TrackedVehicle;
  samples: BlackboxSample[];
  dropAccuracyPct: number | null;
  previousBest?: MissionPersonalBest | null;
  completedAt?: string;
}): MissionDebriefRecord {
  const safeElapsed = Math.max(0.5, Number(input.elapsedSec.toFixed(1)));
  const parTime = Math.max(10, input.mission.parTimeSec);

  // 1. Speed score (up to 450 pts): hitting par time awards 380, beating par scales up to 450
  const paceRatio = parTime / safeElapsed;
  const speedScore = Math.round(
    paceRatio >= 1
      ? clamp(380 + (paceRatio - 1) * 280, 380, 450)
      : clamp(380 * Math.pow(paceRatio, 1.35), 40, 380),
  );

  // Metrics from captured flight telemetry samples
  let maxSpeedKnots = input.vehicle.speedKnots;
  let maxSpeedKmh = input.vehicle.speedKmh;
  let maxAltitudeM = input.vehicle.altitudeM;
  let minAglM = input.vehicle.aglM;
  let maxGForce = 1;
  let highGCount = 0;

  for (const s of input.samples) {
    if (s.speedKnots > maxSpeedKnots) maxSpeedKnots = s.speedKnots;
    if (s.speedKmh > maxSpeedKmh) maxSpeedKmh = s.speedKmh;
    if (s.altitudeM > maxAltitudeM) maxAltitudeM = s.altitudeM;
    if (s.aglM < minAglM) minAglM = s.aglM;
    const absG = Math.abs(s.gForce);
    if (absG > maxGForce) maxGForce = absG;
    if (absG > 4.5) highGCount += 1;
  }

  const damagePct = clamp(Math.round(input.vehicle.airframeDamagePct ?? 0), 0, 100);
  const gPenalty = Math.min(75, highGCount * 8);
  const safetyScore = Math.round(clamp(300 - damagePct * 2.5 - gPenalty, 40, 300));

  // 3. Precision score (up to 250 pts)
  let precisionScore = 215;
  if (typeof input.dropAccuracyPct === 'number') {
    precisionScore = Math.round(clamp(90 + input.dropAccuracyPct * 1.6, 90, 250));
  } else {
    const smoothVsPenalty =
      input.vehicle.type === 'aeroplane' || input.vehicle.type === 'helicopter'
        ? Math.max(0, (Math.abs(input.vehicle.verticalSpeedFpm) - 1800) * 0.025)
        : 0;
    precisionScore = Math.round(clamp(240 - smoothVsPenalty - damagePct * 0.6, 100, 250));
  }

  const totalScore = speedScore + safetyScore + precisionScore;
  const grade = classifyMissionGrade(totalScore, safeElapsed, parTime);

  // Gate-by-gate splits compared against uniform par pacing
  const gateCount = Math.max(1, input.mission.checkpoints.length);
  const gateSplits: MissionGateSplit[] = input.mission.checkpoints.map((cp, idx) => {
    const rawCum = input.splitTimesSec[idx] ?? safeElapsed;
    const prevCum = idx > 0 ? (input.splitTimesSec[idx - 1] ?? 0) : 0;
    const legDurationSec = Math.max(0.1, Number((rawCum - prevCum).toFixed(1)));
    const parTargetSec = Number(((parTime * (idx + 1)) / gateCount).toFixed(1));
    const deltaSec = Number((rawCum - parTargetSec).toFixed(1));
    return {
      index: cp.index,
      label: cp.label,
      kind: cp.kind,
      elapsedSec: Number(rawCum.toFixed(1)),
      legDurationSec,
      parTargetSec,
      deltaSec,
    };
  });

  const prevBest = input.previousBest ?? null;
  const isNewBestTime = !prevBest || safeElapsed < prevBest.bestTimeSec;
  const isNewBestScore = !prevBest || totalScore > prevBest.bestScore;
  const bonusXp = grade === 'S' ? 120 : grade === 'A' ? 75 : grade === 'B' ? 35 : 0;

  return {
    id: `debrief-${input.mission.id}-${Date.now()}`,
    missionId: input.mission.id,
    missionTitle: input.mission.title,
    vehicleType: input.vehicle.type,
    vehicleCallsign: input.vehicle.callsign,
    completedAt: input.completedAt ?? new Date().toLocaleTimeString([], { hour12: false }),
    elapsedSec: safeElapsed,
    parTimeSec: parTime,
    totalScore,
    grade,
    isNewBestTime,
    isNewBestScore,
    rewardXp: input.mission.rewardXp,
    bonusXp,
    breakdown: {
      speedScore,
      safetyScore,
      precisionScore,
    },
    metrics: {
      maxSpeedKnots: Math.round(maxSpeedKnots),
      maxSpeedKmh: Math.round(maxSpeedKmh),
      maxAltitudeM: Math.round(maxAltitudeM),
      minAglM: Math.max(0, Math.round(minAglM)),
      maxGForce: Number(maxGForce.toFixed(2)),
      airframeDamagePct: damagePct,
      dropAccuracyPct: input.dropAccuracyPct,
    },
    gateSplits,
    samples: downsampleDebriefSamples(input.samples),
  };
}

export function loadMissionRecords(): Record<string, MissionPersonalBest> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(MISSION_RECORDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, MissionPersonalBest>) : {};
  } catch {
    return {};
  }
}

export function saveMissionRecord(debrief: MissionDebriefRecord): Record<string, MissionPersonalBest> {
  const existing = loadMissionRecords();
  const prev = existing[debrief.missionId];
  const nextBestTime = prev ? Math.min(prev.bestTimeSec, debrief.elapsedSec) : debrief.elapsedSec;
  const nextBestScore = prev ? Math.max(prev.bestScore, debrief.totalScore) : debrief.totalScore;
  const nextBestGrade =
    prev && GRADE_RANK[prev.bestGrade] > GRADE_RANK[debrief.grade]
      ? prev.bestGrade
      : debrief.grade;

  existing[debrief.missionId] = {
    bestTimeSec: Number(nextBestTime.toFixed(1)),
    bestScore: nextBestScore,
    bestGrade: nextBestGrade,
  };

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MISSION_RECORDS_KEY, JSON.stringify(existing));
    }
  } catch {
    // Ignore storage quota errors
  }
  return existing;
}

export function loadRecentMissionDebriefs(): MissionDebriefRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(MISSION_DEBRIEFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MissionDebriefRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveMissionDebrief(debrief: MissionDebriefRecord): MissionDebriefRecord[] {
  const prev = loadRecentMissionDebriefs().filter((d) => d.missionId !== debrief.missionId);
  const next = [debrief, ...prev].slice(0, MAX_STORED_DEBRIEFS);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MISSION_DEBRIEFS_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage quota errors
  }
  return next;
}
