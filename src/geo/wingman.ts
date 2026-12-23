import { clamp, haversineMeters } from './geodesy';
import type { TrackedVehicle } from './types';

export type WingmanFormation = 'echelon-right' | 'echelon-left' | 'trail' | 'finger-four';

export interface WingmanState {
  enabled: boolean;
  formation: WingmanFormation;
  callsign: string;
  lat: number;
  lng: number;
  altitudeM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  speedKnots: number;
  distFromLeaderM: number;
}

const FORMATION_OFFSETS: Record<WingmanFormation, { rightM: number; aftM: number; altM: number }> = {
  'echelon-right': { rightM: 48, aftM: 32, altM: 2 },
  'echelon-left': { rightM: -48, aftM: 32, altM: 2 },
  trail: { rightM: 0, aftM: 76, altM: 5 },
  'finger-four': { rightM: 64, aftM: 22, altM: -2 },
};

const DEG_TO_RAD = Math.PI / 180;

export function getFormationOffset(formation: WingmanFormation) {
  return FORMATION_OFFSETS[formation];
}

function wrapDeltaDeg(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180;
}

export function createWingmanState(
  leader: TrackedVehicle,
  formation: WingmanFormation = 'echelon-right',
  enabled = true,
): WingmanState {
  const off = FORMATION_OFFSETS[formation];
  const hRad = leader.headingDeg * DEG_TO_RAD;
  const eastM = -off.aftM * Math.sin(hRad) + off.rightM * Math.cos(hRad);
  const northM = -off.aftM * Math.cos(hRad) - off.rightM * Math.sin(hRad);
  const lat = leader.lat + northM / 111_320;
  const lng = leader.lng + eastM / (111_320 * Math.cos(leader.lat * DEG_TO_RAD));

  return {
    enabled,
    formation,
    callsign: 'VIPER-2',
    lat,
    lng,
    altitudeM: leader.altitudeM + off.altM,
    headingDeg: leader.headingDeg,
    pitchDeg: leader.pitchDeg,
    rollDeg: leader.rollDeg,
    speedKnots: leader.speedKnots,
    distFromLeaderM: Math.round(Math.hypot(off.rightM, off.aftM, off.altM)),
  };
}

/**
 * Steps the AI wingman smoothly toward its assigned formation slot while
 * mirroring the player's bank, pitch, and heading with natural lag.
 */
export function stepWingmanState(
  prev: WingmanState | null,
  leader: TrackedVehicle,
  dtSec: number,
  simTimeSec: number,
): WingmanState | null {
  if (!prev?.enabled) return prev;
  const dt = clamp(dtSec, 0.005, 0.25);
  const off = FORMATION_OFFSETS[prev.formation];
  const hRad = leader.headingDeg * DEG_TO_RAD;

  // Subtle station-keeping breath so the wingman looks human-piloted
  const swayRight = Math.sin(simTimeSec * 0.9) * 2.4;
  const swayAlt = Math.cos(simTimeSec * 0.65) * 1.2;
  const eastM = -off.aftM * Math.sin(hRad) + (off.rightM + swayRight) * Math.cos(hRad);
  const northM = -off.aftM * Math.cos(hRad) - (off.rightM + swayRight) * Math.sin(hRad);

  const targetLat = leader.lat + northM / 111_320;
  const targetLng = leader.lng + eastM / (111_320 * Math.cos(leader.lat * DEG_TO_RAD));
  const targetAlt = Math.max(leader.altitudeM + off.altM + swayAlt, 12);

  const posAlpha = clamp(dt * 3.8, 0, 1);
  const attAlpha = clamp(dt * 3.1, 0, 1);

  const lat = prev.lat + (targetLat - prev.lat) * posAlpha;
  const lng = prev.lng + (targetLng - prev.lng) * posAlpha;
  const altitudeM = prev.altitudeM + (targetAlt - prev.altitudeM) * posAlpha;
  const headingDeg = (prev.headingDeg + wrapDeltaDeg(prev.headingDeg, leader.headingDeg) * attAlpha + 360) % 360;
  const pitchDeg = prev.pitchDeg + (leader.pitchDeg - prev.pitchDeg) * attAlpha;
  const rollDeg = prev.rollDeg + (leader.rollDeg - prev.rollDeg) * attAlpha;
  const speedKnots = prev.speedKnots + (leader.speedKnots - prev.speedKnots) * attAlpha;
  const distFromLeaderM = Math.round(haversineMeters(lat, lng, leader.lat, leader.lng));

  return {
    ...prev,
    lat,
    lng,
    altitudeM,
    headingDeg,
    pitchDeg,
    rollDeg,
    speedKnots,
    distFromLeaderM,
  };
}
