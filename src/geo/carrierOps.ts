import { clamp, destinationPoint, haversineMeters } from './geodesy';
import type { TrackedVehicle } from './types';

export type CarrierWireResult =
  | 'wire-1'
  | 'wire-2'
  | 'wire-3'
  | 'wire-4'
  | 'bolter'
  | 'off-deck';

export interface CarrierDeckConfig {
  id: string;
  name: string;
  icao: string;
  lat: number;
  lng: number;
  /** Carrier travel & runway centerline heading (degrees true) */
  headingDeg: number;
  /** Flight deck height above MSL (meters) */
  deckElevationM: number;
  /** Total flight deck length (meters) */
  deckLengthM: number;
  /** Flight deck beam width (meters) */
  deckWidthM: number;
  /** Arresting wire offsets along deck axis (meters from center, aft is negative) */
  arrestingWireOffsetsM: readonly [number, number, number, number];
  /** Catapult start & launch release offsets along deck axis (meters) */
  catapultStartOffsetM: number;
  catapultReleaseOffsetM: number;
}

/**
 * USS Horizon (CVN-78) positioned in deep open ocean off San Francisco Bay.
 */
export const CARRIER_CVN_78: CarrierDeckConfig = {
  id: 'cvn-78',
  name: 'USS Horizon (CVN-78)',
  icao: 'CV78',
  lat: 37.62,
  lng: -122.78,
  headingDeg: 282,
  deckElevationM: 22,
  deckLengthM: 333,
  deckWidthM: 78,
  arrestingWireOffsetsM: [-122, -109, -96, -83],
  catapultStartOffsetM: -10,
  catapultReleaseOffsetM: 146,
};

export interface CarrierLocalCoords {
  /** Signed meters forward (+bow) / aft (-stern) from deck center */
  alongM: number;
  /** Signed meters starboard (+) / port (-) from centerline */
  acrossM: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function worldOffsetToDeckLocal(
  lat: number,
  lng: number,
  deck: CarrierDeckConfig = CARRIER_CVN_78,
): CarrierLocalCoords {
  const dLatM = (lat - deck.lat) * 111_320;
  const dLngM = (lng - deck.lng) * 111_320 * Math.cos(deck.lat * DEG_TO_RAD);
  const hRad = deck.headingDeg * DEG_TO_RAD;
  const sinH = Math.sin(hRad);
  const cosH = Math.cos(hRad);
  // Forward unit vector: (east=sinH, north=cosH)
  // Right/starboard unit vector: (east=cosH, north=-sinH)
  const alongM = dLngM * sinH + dLatM * cosH;
  const acrossM = dLngM * cosH - dLatM * sinH;
  return {
    alongM: Number(alongM.toFixed(2)),
    acrossM: Number(acrossM.toFixed(2)),
  };
}

export function deckLocalToWorld(
  alongM: number,
  acrossM: number,
  deck: CarrierDeckConfig = CARRIER_CVN_78,
): { lat: number; lng: number } {
  const hRad = deck.headingDeg * DEG_TO_RAD;
  const eastM = alongM * Math.sin(hRad) + acrossM * Math.cos(hRad);
  const northM = alongM * Math.cos(hRad) - acrossM * Math.sin(hRad);
  return {
    lat: deck.lat + northM / 111_320,
    lng: deck.lng + eastM / (111_320 * Math.cos(deck.lat * DEG_TO_RAD)),
  };
}

export interface CarrierTouchdownEvaluation {
  result: CarrierWireResult;
  onDeck: boolean;
  wireNumber: 1 | 2 | 3 | 4 | null;
  grade: 'OK' | 'FAIR' | 'NO GRADE' | 'BOLTER' | null;
  label: string;
  local: CarrierLocalCoords;
}

/**
 * Evaluates whether an aircraft position lies on the carrier deck and which
 * arresting wire (1–4) caught the tailhook or if the landing is a bolter.
 */
export function evaluateCarrierDeckTouchdown(
  lat: number,
  lng: number,
  altitudeM: number,
  deck: CarrierDeckConfig = CARRIER_CVN_78,
): CarrierTouchdownEvaluation {
  const local = worldOffsetToDeckLocal(lat, lng, deck);
  const halfLen = deck.deckLengthM * 0.5;
  const halfWid = deck.deckWidthM * 0.5;
  const altErr = altitudeM - deck.deckElevationM;

  const onDeck =
    Math.abs(local.alongM) <= halfLen &&
    Math.abs(local.acrossM) <= halfWid &&
    altErr >= -4.5 &&
    altErr <= 7.5;

  if (!onDeck) {
    return {
      result: 'off-deck',
      onDeck: false,
      wireNumber: null,
      grade: null,
      label: 'Off Deck',
      local,
    };
  }

  // Check arresting wire capture bands (±7m around each wire)
  for (let i = 0; i < deck.arrestingWireOffsetsM.length; i++) {
    const wirePos = deck.arrestingWireOffsetsM[i];
    if (Math.abs(local.alongM - wirePos) <= 7.0) {
      const wireNum = (i + 1) as 1 | 2 | 3 | 4;
      const grade: 'OK' | 'FAIR' | 'NO GRADE' =
        wireNum === 3 ? 'OK' : wireNum === 2 || wireNum === 4 ? 'FAIR' : 'NO GRADE';
      return {
        result: `wire-${wireNum}` as CarrierWireResult,
        onDeck: true,
        wireNumber: wireNum,
        grade,
        label: `WIRE ${wireNum} · ${grade}`,
        local,
      };
    }
  }

  // Ahead of wire 4 -> bolter (wave off / go around at full power)
  if (local.alongM > deck.arrestingWireOffsetsM[3] + 7.0) {
    return {
      result: 'bolter',
      onDeck: true,
      wireNumber: null,
      grade: 'BOLTER',
      label: 'BOLTER · GO AROUND',
      local,
    };
  }

  return {
    result: 'wire-1',
    onDeck: true,
    wireNumber: 1,
    grade: 'NO GRADE',
    label: 'WIRE 1 · EARLY TRAP',
    local,
  };
}

export interface CarrierSpawnPose {
  lat: number;
  lng: number;
  altitudeM: number;
  headingDeg: number;
  speedKnots: number;
  pitchDeg: number;
}

/**
 * Places an aircraft on a stabilized 3.5° carrier final approach astern of the boat.
 */
export function computeCarrierApproachSpawn(
  deck: CarrierDeckConfig = CARRIER_CVN_78,
  distanceM = 2900,
): CarrierSpawnPose {
  const reciprocalDeg = (deck.headingDeg + 180) % 360;
  const pt = destinationPoint(deck.lat, deck.lng, reciprocalDeg, distanceM);
  const glideSlopeM = Math.tan(3.5 * DEG_TO_RAD) * distanceM;
  return {
    lat: pt.lat,
    lng: pt.lng,
    altitudeM: Math.round(deck.deckElevationM + glideSlopeM),
    headingDeg: deck.headingDeg,
    speedKnots: 138,
    pitchDeg: -2.0,
  };
}

/**
 * Positions an aircraft locked on the bow steam catapult shuttle ready to launch.
 */
export function computeCatapultSpawn(
  deck: CarrierDeckConfig = CARRIER_CVN_78,
): CarrierSpawnPose {
  const pt = deckLocalToWorld(deck.catapultStartOffsetM, 0, deck);
  return {
    lat: pt.lat,
    lng: pt.lng,
    altitudeM: deck.deckElevationM + 2.2,
    headingDeg: deck.headingDeg,
    speedKnots: 0,
    pitchDeg: 0,
  };
}

export interface CatapultStepOutput {
  vehicle: TrackedVehicle;
  complete: boolean;
  progress01: number;
}

/**
 * Advances a steam catapult stroke accelerating an aircraft from 0 to 158 kt in ~2.4s.
 */
export function stepCatapultLaunch(
  v: TrackedVehicle,
  elapsedSec: number,
  dtSec: number,
  deck: CarrierDeckConfig = CARRIER_CVN_78,
): CatapultStepOutput {
  const strokeDurationSec = 2.4;
  const progress01 = clamp(elapsedSec / strokeDurationSec, 0, 1);
  const speedKnots = Number((158 * Math.pow(progress01, 0.78)).toFixed(1));
  const alongM =
    deck.catapultStartOffsetM +
    (deck.catapultReleaseOffsetM - deck.catapultStartOffsetM) * progress01;
  const pos = deckLocalToWorld(alongM, 0, deck);
  const releaseLift = progress01 > 0.9 ? (progress01 - 0.9) * 18 : 0;

  return {
    complete: progress01 >= 1,
    progress01,
    vehicle: {
      ...v,
      lat: pos.lat,
      lng: pos.lng,
      headingDeg: deck.headingDeg,
      altitudeM: deck.deckElevationM + 2.2 + releaseLift,
      aglM: 2.2 + releaseLift,
      speedKnots,
      speedKmh: Number((speedKnots * 1.852).toFixed(1)),
      throttle: 100,
      pitchDeg: progress01 > 0.85 ? 8.5 : 0.8,
      rollDeg: 0,
      gForce: Number((1.0 + Math.sin(progress01 * Math.PI) * 2.4).toFixed(2)),
      verticalSpeedFpm: progress01 > 0.9 ? 650 : 0,
      crashed: false,
      status: progress01 >= 1 ? 'AIRBORNE · CATAPULT AWAY' : `CATAPULT STROKE ${Math.round(progress01 * 100)}%`,
    },
  };
}

export function isNearCarrierDeck(
  lat: number,
  lng: number,
  radiusM = 12_000,
  deck: CarrierDeckConfig = CARRIER_CVN_78,
): boolean {
  return haversineMeters(lat, lng, deck.lat, deck.lng) <= radiusM;
}

export function bearingDiffDeg(a: number, b: number): number {
  let d = ((b - a + 540) % 360) - 180;
  if (d < -180) d += 360;
  return d * RAD_TO_DEG / RAD_TO_DEG;
}

export interface MovingCarrierDeckPose extends CarrierDeckConfig {
  deckPitchDeg: number;
  deckRollDeg: number;
  deckHeaveM: number;
}

/**
 * Computes live wave-heaving, pitching, and slowly steaming deck pose for CVN-78.
 */
export function computeMovingCarrierDeckPose(
  simTimeSec: number,
  weather: 'clear' | 'clouds' | 'rain' | 'snow' | 'storm' | 'fog' = 'clear',
  baseDeck: CarrierDeckConfig = CARRIER_CVN_78,
): MovingCarrierDeckPose {
  const seaFactor =
    weather === 'storm' ? 2.1 : weather === 'rain' ? 1.25 : weather === 'clouds' ? 0.75 : 0.45;
  const deckHeaveM = Number((Math.sin(simTimeSec * 0.85) * 0.9 * seaFactor).toFixed(2));
  const deckPitchDeg = Number((Math.sin(simTimeSec * 0.72 + 0.6) * 0.85 * seaFactor).toFixed(2));
  const deckRollDeg = Number((Math.cos(simTimeSec * 0.61) * 1.15 * seaFactor).toFixed(2));
  // Subtle looping steam-ahead station drift (±120m along heading)
  const driftM = Math.sin(simTimeSec * 0.04) * 120;
  const moved = deckLocalToWorld(driftM, 0, baseDeck);

  return {
    ...baseDeck,
    lat: moved.lat,
    lng: moved.lng,
    deckElevationM: Number((baseDeck.deckElevationM + deckHeaveM).toFixed(2)),
    deckPitchDeg,
    deckRollDeg,
    deckHeaveM,
  };
}

export interface MeatballGlideInfo {
  active: boolean;
  distM: number;
  glideSlopeDeg: number;
  /** -1 (danger low) .. 0 (centered on green datum) .. +1 (too high) */
  ballOffsetNorm: number;
  /** Signed lateral deviation from centerline in meters (+ right) */
  lineupOffsetM: number;
  status: 'ON GLIDE' | 'HIGH' | 'LOW' | 'DANGER LOW' | 'TOO HIGH';
}

/**
 * Optical Landing System (IFLOLS "Meatball") glide-slope & lineup calculator.
 */
export function computeMeatballGlideSlope(
  lat: number,
  lng: number,
  altitudeM: number,
  deck: CarrierDeckConfig = CARRIER_CVN_78,
  targetSlopeDeg = 3.5,
): MeatballGlideInfo {
  const local = worldOffsetToDeckLocal(lat, lng, deck);
  const aftDistM = Math.max(0, -local.alongM);
  const distM = Math.round(haversineMeters(lat, lng, deck.lat, deck.lng));
  const active = local.alongM < 60 && distM <= 5500;
  if (!active || aftDistM < 25) {
    return {
      active: false,
      distM,
      glideSlopeDeg: targetSlopeDeg,
      ballOffsetNorm: 0,
      lineupOffsetM: local.acrossM,
      status: 'ON GLIDE',
    };
  }

  const heightAboveDeckM = altitudeM - deck.deckElevationM;
  const slopeDeg = Math.atan2(heightAboveDeckM, aftDistM) * RAD_TO_DEG;
  const errDeg = slopeDeg - targetSlopeDeg;
  const ballOffsetNorm = Number(clamp(errDeg / 1.8, -1, 1).toFixed(3));
  const status: MeatballGlideInfo['status'] =
    errDeg <= -1.1
      ? 'DANGER LOW'
      : errDeg < -0.35
        ? 'LOW'
        : errDeg >= 1.15
          ? 'TOO HIGH'
          : errDeg > 0.35
            ? 'HIGH'
            : 'ON GLIDE';

  return {
    active: true,
    distM,
    glideSlopeDeg: Number(slopeDeg.toFixed(2)),
    ballOffsetNorm,
    lineupOffsetM: Number(local.acrossM.toFixed(1)),
    status,
  };
}
