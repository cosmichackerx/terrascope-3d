import { haversineMeters } from './geodesy';
import type { ActiveMissionState, MissionDefinition, TrackedVehicle } from './types';

export const MISSION_BEST_TIMES_KEY = 'terrascope_mission_best_times_v1';

export const MISSION_CATALOG: MissionDefinition[] = [
  {
    id: 'isl-slalom',
    title: 'Margalla Canyon Slalom',
    category: 'slalom-race',
    regionId: 'islamabad',
    vehicleType: 'aeroplane',
    difficulty: 'Cadet',
    briefing: 'Thread 4 canyon aerial gates along the Margalla ridgeline above Islamabad at speed.',
    weatherOverride: 'clear',
    rewardXp: 280,
    parTimeSec: 95,
    checkpoints: [
      { id: 'isl-g1', index: 1, label: 'Gate 1 · Faisal Approach', lat: 33.729, lng: 73.038, targetAltM: 1450, radiusM: 420, kind: 'gate' },
      { id: 'isl-g2', index: 2, label: 'Gate 2 · Daman-e-Koh Saddle', lat: 33.742, lng: 73.058, targetAltM: 1620, radiusM: 420, kind: 'gate' },
      { id: 'isl-g3', index: 3, label: 'Gate 3 · Pir Sohawa Crest', lat: 33.765, lng: 73.095, targetAltM: 1850, radiusM: 440, kind: 'gate' },
      { id: 'isl-g4', index: 4, label: 'Finish · Rawal Lake Gate', lat: 33.715, lng: 73.128, targetAltM: 1320, radiusM: 460, kind: 'gate' },
    ],
  },
  {
    id: 'isl-medevac',
    title: 'Pir Sohawa Medevac Extract',
    category: 'rescue-medevac',
    regionId: 'islamabad',
    vehicleType: 'helicopter',
    difficulty: 'Tactical',
    briefing: 'Fly low-level medevac pickup to Pir Sohawa ridge LZ, drop emergency kit, and extract.',
    weatherOverride: 'clouds',
    rewardXp: 360,
    parTimeSec: 120,
    checkpoints: [
      { id: 'med-1', index: 1, label: 'Ridge Staging', lat: 33.744, lng: 73.065, targetAltM: 1480, radiusM: 380, kind: 'gate' },
      { id: 'med-2', index: 2, label: 'Emergency Supply Drop', lat: 33.776, lng: 73.104, targetAltM: 1380, radiusM: 320, kind: 'cargo-drop' },
      { id: 'med-3', index: 3, label: 'Hospital Pad LZ', lat: 33.709, lng: 73.062, targetAltM: 760, radiusM: 350, kind: 'landing-zone' },
    ],
  },
  {
    id: 'alps-ils',
    title: 'Matterhorn Zero-Vis ILS',
    category: 'ils-training',
    regionId: 'alps',
    vehicleType: 'aeroplane',
    difficulty: 'Ace',
    briefing: 'Fly alpine valley descent in storm conditions using Artificial Horizon, EGPWS & ILS guidance.',
    weatherOverride: 'storm',
    timeOverrideHours: 19.2,
    rewardXp: 450,
    parTimeSec: 135,
    checkpoints: [
      { id: 'alps-1', index: 1, label: 'IF Fix · Glacier Entry', lat: 46.012, lng: 7.721, targetAltM: 3750, radiusM: 450, kind: 'gate' },
      { id: 'alps-2', index: 2, label: 'FAF · Zermatt Valley', lat: 46.028, lng: 7.748, targetAltM: 2850, radiusM: 420, kind: 'gate' },
      { id: 'alps-3', index: 3, label: 'Runway Threshold LZ', lat: 46.046, lng: 7.772, targetAltM: 2150, radiusM: 420, kind: 'landing-zone' },
    ],
  },
  {
    id: 'tokyo-intercept',
    title: 'Tokyo Bay Coast Guard Intercept',
    category: 'maritime-intercept',
    regionId: 'tokyo',
    vehicleType: 'boat',
    difficulty: 'Tactical',
    briefing: 'Navigate patrol hydrofoil through Tokyo Bay shipping lanes and intercept target buoys.',
    weatherOverride: 'rain',
    rewardXp: 310,
    parTimeSec: 110,
    checkpoints: [
      { id: 'tok-1', index: 1, label: 'Channel Buoy A1', lat: 35.612, lng: 139.795, targetAltM: 12, radiusM: 360, kind: 'intercept' },
      { id: 'tok-2', index: 2, label: 'Rainbow Bridge Pass', lat: 35.636, lng: 139.765, targetAltM: 12, radiusM: 360, kind: 'intercept' },
      { id: 'tok-3', index: 3, label: 'Haneda Perimeter Buoy', lat: 35.575, lng: 139.812, targetAltM: 12, radiusM: 400, kind: 'intercept' },
    ],
  },
  {
    id: 'canyon-trial',
    title: 'Grand Canyon Rim Run',
    category: 'slalom-race',
    regionId: 'canyon',
    vehicleType: 'aeroplane',
    difficulty: 'Tactical',
    briefing: 'Thread supersonic canyon gates below the Colorado rim while managing G-load and downdrafts.',
    weatherOverride: 'clear',
    rewardXp: 420,
    parTimeSec: 105,
    checkpoints: [
      { id: 'can-1', index: 1, label: 'South Rim Drop', lat: 36.078, lng: -112.118, targetAltM: 1650, radiusM: 460, kind: 'gate' },
      { id: 'can-2', index: 2, label: 'Colorado Bend', lat: 36.102, lng: -112.085, targetAltM: 1380, radiusM: 460, kind: 'gate' },
      { id: 'can-3', index: 3, label: 'Plateau Exit', lat: 36.128, lng: -112.045, targetAltM: 1920, radiusM: 480, kind: 'gate' },
    ],
  },
  {
    id: 'isl-rally',
    title: 'Islamabad Ridge Rally Trial',
    category: 'rally-trial',
    regionId: 'islamabad',
    vehicleType: 'car',
    difficulty: 'Cadet',
    briefing: 'Push rally traction up Margalla Avenue checkpoints under tight cornering and grade climbs.',
    weatherOverride: 'clear',
    rewardXp: 250,
    parTimeSec: 90,
    checkpoints: [
      { id: 'ral-1', index: 1, label: 'Sector 1 · Expressway', lat: 33.719, lng: 73.048, targetAltM: 580, radiusM: 320, kind: 'gate' },
      { id: 'ral-2', index: 2, label: 'Sector 2 · Hill Climb', lat: 33.732, lng: 73.069, targetAltM: 640, radiusM: 320, kind: 'gate' },
      { id: 'ral-3', index: 3, label: 'Finish · Overlook', lat: 33.738, lng: 73.082, targetAltM: 710, radiusM: 340, kind: 'gate' },
    ],
  },
];

export function loadMissionBestTimes(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(MISSION_BEST_TIMES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function saveMissionBestTime(missionId: string, elapsedSec: number): Record<string, number> {
  const existing = loadMissionBestTimes();
  const prev = existing[missionId];
  if (typeof prev !== 'number' || elapsedSec < prev) {
    existing[missionId] = Number(elapsedSec.toFixed(1));
    try {
      window.localStorage.setItem(MISSION_BEST_TIMES_KEY, JSON.stringify(existing));
    } catch {
      // Ignore storage errors
    }
  }
  return existing;
}

export function startMissionState(
  mission: MissionDefinition,
  nowMs = Date.now(),
): ActiveMissionState {
  return {
    mission,
    currentIndex: 0,
    startedAtMs: nowMs,
    elapsedSec: 0,
    splitTimesSec: [],
    completed: false,
    bestTimesSec: loadMissionBestTimes(),
    lastDropAccuracyPct: null,
    cargoDropped: false,
  };
}

export function evaluateMissionProgress(
  state: ActiveMissionState,
  vehicle: TrackedVehicle,
  nowMs = Date.now(),
): {
  nextState: ActiveMissionState;
  checkpointCleared: boolean;
  missionJustCompleted: boolean;
  distanceToActiveM: number;
} {
  if (state.completed || state.mission.checkpoints.length === 0) {
    return {
      nextState: state,
      checkpointCleared: false,
      missionJustCompleted: false,
      distanceToActiveM: 0,
    };
  }

  const elapsedSec = Math.max(0, Number(((nowMs - state.startedAtMs) / 1000).toFixed(1)));
  const target = state.mission.checkpoints[state.currentIndex];
  const horizDistM = haversineMeters(vehicle.lat, vehicle.lng, target.lat, target.lng);
  const altDiffM =
    vehicle.type === 'boat' || vehicle.type === 'car' || vehicle.type === 'bike'
      ? 0
      : Math.abs(vehicle.altitudeM - target.targetAltM);
  const effectiveDistM = Math.sqrt(horizDistM * horizDistM + (altDiffM * 0.45) ** 2);

  // Cargo drop requires manual drop trigger or ultra-low slow pass; gate/intercept clears on proximity
  const needsManualDrop = target.kind === 'cargo-drop' && !state.cargoDropped;
  const landingRequirementMet =
    target.kind !== 'landing-zone' ||
    vehicle.aglM < 120 ||
    vehicle.speedKnots < 95 ||
    vehicle.type === 'helicopter';

  if (!needsManualDrop && landingRequirementMet && effectiveDistM <= target.radiusM) {
    const nextSplits = [...state.splitTimesSec, elapsedSec];
    const nextIdx = state.currentIndex + 1;
    if (nextIdx >= state.mission.checkpoints.length) {
      const bestTimesSec = saveMissionBestTime(state.mission.id, elapsedSec);
      return {
        nextState: {
          ...state,
          elapsedSec,
          splitTimesSec: nextSplits,
          completed: true,
          bestTimesSec,
        },
        checkpointCleared: true,
        missionJustCompleted: true,
        distanceToActiveM: 0,
      };
    }

    return {
      nextState: {
        ...state,
        currentIndex: nextIdx,
        elapsedSec,
        splitTimesSec: nextSplits,
        cargoDropped: false,
      },
      checkpointCleared: true,
      missionJustCompleted: false,
      distanceToActiveM: Math.round(
        haversineMeters(
          vehicle.lat,
          vehicle.lng,
          state.mission.checkpoints[nextIdx].lat,
          state.mission.checkpoints[nextIdx].lng,
        ),
      ),
    };
  }

  return {
    nextState: { ...state, elapsedSec },
    checkpointCleared: false,
    missionJustCompleted: false,
    distanceToActiveM: Math.round(effectiveDistM),
  };
}

export function triggerMissionCargoDrop(
  state: ActiveMissionState,
  vehicle: TrackedVehicle,
): ActiveMissionState {
  const target = state.mission.checkpoints[state.currentIndex];
  if (!target) return state;
  const distM = haversineMeters(vehicle.lat, vehicle.lng, target.lat, target.lng);
  const accuracyPct = Math.round(Math.max(0, Math.min(100, 100 - (distM / Math.max(80, target.radiusM)) * 65)));
  return {
    ...state,
    cargoDropped: true,
    lastDropAccuracyPct: accuracyPct,
  };
}
