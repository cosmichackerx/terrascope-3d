import { destinationPoint, haversineMeters, proceduralElevationAt } from './geodesy';
import { REGION_PRESETS } from './regions';
import type {
  MissionCheckpoint,
  MissionDefinition,
  VehicleType,
  WeatherMode,
} from './types';

export const CUSTOM_MISSIONS_STORAGE_KEY = 'terrascope_custom_missions_v1';

export interface CustomMissionDraft {
  id?: string;
  title: string;
  category: MissionDefinition['category'];
  regionId: string;
  vehicleType: VehicleType;
  difficulty: MissionDefinition['difficulty'];
  briefing: string;
  weatherOverride: WeatherMode;
  parTimeSec?: number;
  checkpoints: MissionCheckpoint[];
}

export function loadCustomMissions(): MissionDefinition[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_MISSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m): m is MissionDefinition =>
        Boolean(m && typeof m.id === 'string' && typeof m.title === 'string' && Array.isArray(m.checkpoints) && m.checkpoints.length >= 2),
    ).map((m) => ({ ...m, isCustom: true }));
  } catch {
    return [];
  }
}

export function persistCustomMissions(missions: MissionDefinition[]): void {
  try {
    window.localStorage.setItem(
      CUSTOM_MISSIONS_STORAGE_KEY,
      JSON.stringify(missions.map((m) => ({ ...m, isCustom: true }))),
    );
  } catch {
    // Ignore storage write errors
  }
}

export function upsertCustomMission(
  existing: MissionDefinition[],
  mission: MissionDefinition,
): MissionDefinition[] {
  const stamped: MissionDefinition = { ...mission, isCustom: true };
  const idx = existing.findIndex((m) => m.id === stamped.id);
  const next =
    idx >= 0
      ? existing.map((m, i) => (i === idx ? stamped : m))
      : [stamped, ...existing];
  persistCustomMissions(next);
  return next;
}

export function removeCustomMission(
  existing: MissionDefinition[],
  missionId: string,
): MissionDefinition[] {
  const next = existing.filter((m) => m.id !== missionId);
  persistCustomMissions(next);
  return next;
}

export function computeSafeCheckpointAltitudeM(
  lat: number,
  lng: number,
  vehicleType: VehicleType,
  kind: MissionCheckpoint['kind'],
  terrainSampler: (lat: number, lng: number) => number = proceduralElevationAt,
): number {
  const groundM = Math.max(0, terrainSampler(lat, lng));
  if (vehicleType === 'boat') return 12;
  if (vehicleType === 'car' || vehicleType === 'bike') {
    return Math.round(groundM + 8);
  }
  if (kind === 'landing-zone') {
    return Math.round(groundM + 75);
  }
  if (kind === 'cargo-drop') {
    return Math.round(groundM + 260);
  }
  return Math.round(groundM + (vehicleType === 'helicopter' ? 320 : 580));
}

export function createDefaultCustomMissionDraft(
  regionId: string,
  category: MissionDefinition['category'] = 'slalom-race',
  vehicleType: VehicleType = category === 'rescue-medevac'
    ? 'helicopter'
    : category === 'maritime-intercept'
      ? 'boat'
      : category === 'rally-trial'
        ? 'car'
        : 'aeroplane',
  terrainSampler: (lat: number, lng: number) => number = proceduralElevationAt,
): CustomMissionDraft {
  const region = REGION_PRESETS.find((r) => r.id === regionId) ?? REGION_PRESETS[0];
  const headingBase = Number.isFinite(region.heading) ? region.heading : 45;
  const legDistM =
    vehicleType === 'car' || vehicleType === 'bike'
      ? 1100
      : vehicleType === 'boat'
        ? 1800
        : 2400;

  const p1 = destinationPoint(region.lat, region.lng, (headingBase + 180) % 360, legDistM * 0.45);
  const p2 = destinationPoint(region.lat, region.lng, headingBase, legDistM * 0.55);
  const p3 = destinationPoint(p2.lat, p2.lng, (headingBase + 28) % 360, legDistM * 0.9);

  const kind1: MissionCheckpoint['kind'] =
    category === 'maritime-intercept' ? 'intercept' : 'gate';
  const kind2: MissionCheckpoint['kind'] =
    category === 'rescue-medevac'
      ? 'cargo-drop'
      : category === 'maritime-intercept'
        ? 'intercept'
        : 'gate';
  const kind3: MissionCheckpoint['kind'] =
    category === 'rescue-medevac' || category === 'ils-training'
      ? 'landing-zone'
      : category === 'maritime-intercept'
        ? 'intercept'
        : 'gate';

  const defaultRadius =
    vehicleType === 'car' || vehicleType === 'bike' ? 320 : 420;

  const checkpoints: MissionCheckpoint[] = [
    {
      id: `cg-${Date.now()}-1`,
      index: 1,
      label: category === 'rescue-medevac' ? 'Staging Gate' : 'Gate 1 · Entry',
      lat: Number(p1.lat.toFixed(4)),
      lng: Number(p1.lng.toFixed(4)),
      targetAltM: computeSafeCheckpointAltitudeM(p1.lat, p1.lng, vehicleType, kind1, terrainSampler),
      radiusM: defaultRadius,
      kind: kind1,
    },
    {
      id: `cg-${Date.now()}-2`,
      index: 2,
      label: category === 'rescue-medevac' ? 'Supply Drop Zone' : 'Gate 2 · Turnpoint',
      lat: Number(p2.lat.toFixed(4)),
      lng: Number(p2.lng.toFixed(4)),
      targetAltM: computeSafeCheckpointAltitudeM(p2.lat, p2.lng, vehicleType, kind2, terrainSampler),
      radiusM: defaultRadius,
      kind: kind2,
    },
    {
      id: `cg-${Date.now()}-3`,
      index: 3,
      label: category === 'rescue-medevac' ? 'Extraction LZ' : 'Finish Gate',
      lat: Number(p3.lat.toFixed(4)),
      lng: Number(p3.lng.toFixed(4)),
      targetAltM: computeSafeCheckpointAltitudeM(p3.lat, p3.lng, vehicleType, kind3, terrainSampler),
      radiusM: defaultRadius + 30,
      kind: kind3,
    },
  ];

  const titlePrefix =
    category === 'rescue-medevac'
      ? 'Custom Medevac'
      : category === 'rally-trial'
        ? 'Custom Rally'
        : category === 'maritime-intercept'
          ? 'Custom Intercept'
          : 'Custom Slalom';

  return {
    title: `${titlePrefix} · ${region.name.split(' ')[0]}`,
    category,
    regionId: region.id,
    vehicleType,
    difficulty: 'Tactical',
    briefing:
      category === 'rescue-medevac'
        ? 'Custom search-and-rescue corridor with precision supply drop and ridge extraction LZ.'
        : 'Custom pilot-designed aerial gate circuit saved locally for timed runs and debrief scoring.',
    weatherOverride: 'clear',
    checkpoints,
  };
}

export function appendCameraGateToDraft(
  draft: CustomMissionDraft,
  lat: number,
  lng: number,
  cameraOrGroundAltM: number,
  terrainSampler: (lat: number, lng: number) => number = proceduralElevationAt,
): CustomMissionDraft {
  const nextIndex = draft.checkpoints.length + 1;
  const kind: MissionCheckpoint['kind'] =
    draft.category === 'maritime-intercept'
      ? 'intercept'
      : draft.category === 'rescue-medevac' && nextIndex === 2
        ? 'cargo-drop'
        : draft.category === 'rescue-medevac'
          ? 'landing-zone'
          : 'gate';
  const safeMinAlt = computeSafeCheckpointAltitudeM(
    lat,
    lng,
    draft.vehicleType,
    kind,
    terrainSampler,
  );
  const targetAltM =
    draft.vehicleType === 'boat' || draft.vehicleType === 'car' || draft.vehicleType === 'bike'
      ? safeMinAlt
      : Math.max(safeMinAlt, Math.round(cameraOrGroundAltM * 0.45));

  const newGate: MissionCheckpoint = {
    id: `cg-${Date.now()}-${nextIndex}`,
    index: nextIndex,
    label:
      kind === 'cargo-drop'
        ? `Drop Zone ${nextIndex}`
        : kind === 'landing-zone'
          ? `Extraction LZ ${nextIndex}`
          : `Gate ${nextIndex}`,
    lat: Number(lat.toFixed(4)),
    lng: Number(lng.toFixed(4)),
    targetAltM,
    radiusM: draft.vehicleType === 'car' || draft.vehicleType === 'bike' ? 320 : 420,
    kind,
  };

  return {
    ...draft,
    checkpoints: [...draft.checkpoints, newGate],
  };
}

export function estimateMissionParTimeSec(
  checkpoints: MissionCheckpoint[],
  vehicleType: VehicleType,
): number {
  if (checkpoints.length < 2) return 45;
  let totalDistM = 0;
  for (let i = 1; i < checkpoints.length; i++) {
    totalDistM += haversineMeters(
      checkpoints[i - 1].lat,
      checkpoints[i - 1].lng,
      checkpoints[i].lat,
      checkpoints[i].lng,
    );
  }
  const cruiseMps =
    vehicleType === 'fighter'
      ? 185
      : vehicleType === 'aeroplane'
        ? 95
        : vehicleType === 'helicopter'
          ? 58
          : vehicleType === 'boat'
            ? 26
            : vehicleType === 'balloon'
              ? 18
              : 32;
  const rawSec = 20 + totalDistM / cruiseMps + checkpoints.length * 4;
  return Math.max(35, Math.min(600, Math.round(rawSec / 5) * 5));
}

export function validateAndBuildCustomMission(draft: CustomMissionDraft): {
  mission: MissionDefinition | null;
  error: string | null;
} {
  const title = draft.title.trim();
  if (title.length < 3) {
    return { mission: null, error: 'Mission title must be at least 3 characters.' };
  }
  if (!Array.isArray(draft.checkpoints) || draft.checkpoints.length < 2) {
    return { mission: null, error: 'Add at least 2 gates or checkpoints.' };
  }
  for (let i = 0; i < draft.checkpoints.length; i++) {
    const cp = draft.checkpoints[i];
    if (!Number.isFinite(cp.lat) || cp.lat < -85 || cp.lat > 85) {
      return { mission: null, error: `Gate ${i + 1} latitude must be between -85 and 85.` };
    }
    if (!Number.isFinite(cp.lng) || cp.lng < -180 || cp.lng > 180) {
      return { mission: null, error: `Gate ${i + 1} longitude must be between -180 and 180.` };
    }
  }

  const normalizedCheckpoints: MissionCheckpoint[] = draft.checkpoints.map((cp, idx) => ({
    ...cp,
    id: cp.id || `cg-${idx + 1}`,
    index: idx + 1,
    label: cp.label.trim() || `Gate ${idx + 1}`,
    lat: Number(cp.lat.toFixed(5)),
    lng: Number(cp.lng.toFixed(5)),
    targetAltM: Math.max(0, Math.round(cp.targetAltM)),
    radiusM: Math.max(150, Math.min(1200, Math.round(cp.radiusM || 420))),
  }));

  const parTimeSec =
    typeof draft.parTimeSec === 'number' && draft.parTimeSec >= 25
      ? Math.round(draft.parTimeSec)
      : estimateMissionParTimeSec(normalizedCheckpoints, draft.vehicleType);

  const rewardXp =
    (draft.difficulty === 'Ace' ? 380 : draft.difficulty === 'Tactical' ? 300 : 220) +
    Math.min(180, normalizedCheckpoints.length * 25);

  const id = draft.id || `custom-${Date.now().toString(36)}`;
  return {
    mission: {
      id,
      title,
      category: draft.category,
      regionId: draft.regionId,
      vehicleType: draft.vehicleType,
      difficulty: draft.difficulty,
      briefing: draft.briefing.trim() || 'Custom pilot-created route and checkpoint circuit.',
      weatherOverride: draft.weatherOverride,
      rewardXp,
      parTimeSec,
      checkpoints: normalizedCheckpoints,
      isCustom: true,
    },
    error: null,
  };
}
