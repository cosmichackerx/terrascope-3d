import { clamp } from './geodesy';
import type { TrackedVehicle, VehicleType } from './types';

export type GForceSeverity = 'nominal' | 'maneuver' | 'high' | 'critical';

export interface GForceReading {
  verticalG: number;
  lateralG: number;
  totalG: number;
  maxScaleG: number;
  severity: GForceSeverity;
  statusLabel: 'NOMINAL' | 'MANEUVER' | 'HIGH G' | 'OVER-G';
}

const KNOTS_TO_MPS = 0.514444;
const KMH_TO_MPS = 1 / 3.6;
const GRAVITY_MPS2 = 9.80665;

export function getGForceScaleLimit(type: VehicleType): number {
  if (type === 'fighter') return 9;
  if (type === 'aeroplane') return 6;
  if (type === 'helicopter' || type === 'balloon') return 4;
  return 3;
}

export function classifyGForceState(
  verticalG: number,
  lateralG: number,
  totalG: number,
  type: VehicleType,
): { severity: GForceSeverity; statusLabel: GForceReading['statusLabel'] } {
  const isFighter = type === 'fighter';
  const isSurface = type === 'car' || type === 'bike' || type === 'boat';

  if (isSurface) {
    if (Math.abs(lateralG) >= 1.15 || totalG >= 1.95) {
      return { severity: 'critical', statusLabel: 'OVER-G' };
    }
    if (Math.abs(lateralG) >= 0.68 || totalG >= 1.45) {
      return { severity: 'high', statusLabel: 'HIGH G' };
    }
    if (Math.abs(lateralG) >= 0.28 || totalG >= 1.15) {
      return { severity: 'maneuver', statusLabel: 'MANEUVER' };
    }
    return { severity: 'nominal', statusLabel: 'NOMINAL' };
  }

  const criticalPos = isFighter ? 8.2 : type === 'aeroplane' ? 4.8 : 3.2;
  const criticalNeg = isFighter ? -2.0 : -0.8;
  const highPos = isFighter ? 5.2 : type === 'aeroplane' ? 3.2 : 2.3;
  const highNeg = isFighter ? -0.8 : 0.1;

  if (
    verticalG >= criticalPos ||
    verticalG <= criticalNeg ||
    Math.abs(lateralG) >= (isFighter ? 1.8 : 1.35)
  ) {
    return { severity: 'critical', statusLabel: 'OVER-G' };
  }
  if (
    verticalG >= highPos ||
    verticalG <= highNeg ||
    Math.abs(lateralG) >= 0.85 ||
    totalG >= highPos
  ) {
    return { severity: 'high', statusLabel: 'HIGH G' };
  }
  if (
    verticalG >= 1.55 ||
    verticalG <= 0.65 ||
    Math.abs(lateralG) >= 0.3 ||
    totalG >= 1.55
  ) {
    return { severity: 'maneuver', statusLabel: 'MANEUVER' };
  }
  return { severity: 'nominal', statusLabel: 'NOMINAL' };
}

/**
 * Computes signed vertical (Nz) and lateral (Ny) centrifugal G-forces from
 * instantaneous kinematics (speed, turn rate, bank angle, pitch rate, turbulence).
 */
export function computeGForceComponents(
  vehicle: Pick<
    TrackedVehicle,
    | 'type'
    | 'speedKnots'
    | 'speedKmh'
    | 'rollDeg'
    | 'pitchDeg'
    | 'leanDeg'
    | 'verticalSpeedFpm'
    | 'gForce'
    | 'turbulenceIntensity'
    | 'gustCrosswindKnots'
    | 'verticalG'
    | 'lateralG'
  >,
  turnRateDegPerSec = 0,
  pitchRateDegPerSec = 0,
  dt = 0.05,
): { verticalG: number; lateralG: number; totalG: number } {
  const isSurface =
    vehicle.type === 'car' || vehicle.type === 'bike' || vehicle.type === 'boat';
  const speedMps = isSurface
    ? Math.max(0, vehicle.speedKmh * KMH_TO_MPS)
    : Math.max(0, vehicle.speedKnots * KNOTS_TO_MPS);
  const omegaRad = (turnRateDegPerSec * Math.PI) / 180;
  const pitchRateRad = (pitchRateDegPerSec * Math.PI) / 180;
  const bankRad = (clamp(vehicle.rollDeg, -82, 82) * Math.PI) / 180;
  const pitchRad = (clamp(vehicle.pitchDeg, -75, 75) * Math.PI) / 180;

  let targetVerticalG = 1.0;
  let targetLateralG = 0.0;

  if (isSurface) {
    // Surface cornering centripetal lateral G + crest/compression vertical load
    const corneringLat = (speedMps * omegaRad) / GRAVITY_MPS2;
    const bodyLeanComp = Math.sin(((vehicle.leanDeg || vehicle.rollDeg) * Math.PI) / 180) * 0.22;
    targetLateralG = clamp(corneringLat - bodyLeanComp, -1.85, 1.85);
    const pitchVerticalBump = (speedMps * pitchRateRad) / GRAVITY_MPS2;
    targetVerticalG = clamp(1.0 + Math.abs(corneringLat) * 0.08 + pitchVerticalBump, 0.55, 2.2);
  } else if (vehicle.type === 'balloon') {
    const turb = clamp(vehicle.turbulenceIntensity || 0, 0, 1);
    const climbAccelG = clamp((vehicle.verticalSpeedFpm || 0) / 3600, -0.25, 0.35);
    targetVerticalG = clamp(1.0 + climbAccelG * 0.45 + Math.abs(Math.sin(bankRad)) * 0.12, 0.65, 1.65);
    targetLateralG = clamp(
      (speedMps * omegaRad) / GRAVITY_MPS2 + Math.sin(bankRad) * 0.25 + turb * 0.08,
      -0.65,
      0.65,
    );
  } else {
    // Aircraft & Rotorcraft: coordinated bank lift load + pitch pull/pushover centripetal acceleration
    const maxPosG = vehicle.type === 'fighter' ? 9.5 : vehicle.type === 'aeroplane' ? 5.8 : 3.8;
    const minNegG = vehicle.type === 'fighter' ? -2.8 : vehicle.type === 'aeroplane' ? -1.4 : 0.2;

    const absBankRad = Math.min(1.36, Math.abs(bankRad));
    const bankLoadG = 1 / Math.max(0.32, Math.cos(absBankRad));
    const turnCentripetal = (speedMps * Math.abs(omegaRad)) / GRAVITY_MPS2;
    const pitchPullG = (speedMps * pitchRateRad) / GRAVITY_MPS2;

    // Sustained nose-up/down pitch attitude & climb rate add mild aerodynamic load factor
    const pitchBias = Math.sin(pitchRad) * (vehicle.type === 'fighter' ? 0.55 : 0.32);
    const vsClimbBias = clamp((vehicle.verticalSpeedFpm || 0) / 8500, -0.45, 0.75);

    const aeroVerticalRaw =
      Math.max(bankLoadG, 1 + turnCentripetal * 0.62) + pitchPullG + pitchBias + vsClimbBias * 0.35;
    targetVerticalG = clamp(aeroVerticalRaw, minNegG, maxPosG);

    // Uncoordinated lateral centrifugal/sideslip load Ny during snap rolls, hard yaw, and crosswind gusts
    const rollInducedSlip = Math.sin(bankRad) * (vehicle.type === 'helicopter' ? 0.48 : 0.32);
    const yawCentrifugal = clamp((speedMps * omegaRad) / GRAVITY_MPS2, -1.6, 1.6) * 0.42;
    const turbGust =
      clamp((vehicle.gustCrosswindKnots || 0) / 48, 0, 0.35) *
      (vehicle.turbulenceIntensity || 0) *
      (rollInducedSlip >= 0 ? 1 : -1);

    targetLateralG = clamp(yawCentrifugal + rollInducedSlip * 0.55 + turbGust, -2.4, 2.4);
  }

  const blend = clamp(dt * 7.5, 0.12, 1);
  const prevVert =
    typeof vehicle.verticalG === 'number' && Number.isFinite(vehicle.verticalG)
      ? vehicle.verticalG
      : vehicle.gForce || 1.0;
  const prevLat =
    typeof vehicle.lateralG === 'number' && Number.isFinite(vehicle.lateralG)
      ? vehicle.lateralG
      : 0;

  const verticalG = Number((prevVert + (targetVerticalG - prevVert) * blend).toFixed(2));
  const lateralG = Number((prevLat + (targetLateralG - prevLat) * blend).toFixed(2));
  const totalG = Number(Math.hypot(verticalG, lateralG).toFixed(2));

  return { verticalG, lateralG, totalG };
}

/**
 * Resolves live GForceReading directly from TrackedVehicle telemetry (falling back cleanly
 * to kinematic synthesis if lateralG/verticalG aren't populated yet).
 */
export function resolveVehicleGForceReading(vehicle: TrackedVehicle): GForceReading {
  const maxScaleG = getGForceScaleLimit(vehicle.type);
  const verticalG =
    typeof vehicle.verticalG === 'number' && Number.isFinite(vehicle.verticalG)
      ? vehicle.verticalG
      : Number(clamp(vehicle.gForce || 1.0, -3, maxScaleG).toFixed(2));
  const lateralG =
    typeof vehicle.lateralG === 'number' && Number.isFinite(vehicle.lateralG)
      ? vehicle.lateralG
      : Number(
          clamp(
            Math.sin((clamp(vehicle.rollDeg, -75, 75) * Math.PI) / 180) * 0.45,
            -2.4,
            2.4,
          ).toFixed(2),
        );
  const totalG = Number(
    Math.max(Math.abs(vehicle.gForce || 0), Math.hypot(verticalG, lateralG)).toFixed(2),
  );
  const { severity, statusLabel } = classifyGForceState(
    verticalG,
    lateralG,
    totalG,
    vehicle.type,
  );

  return {
    verticalG,
    lateralG,
    totalG,
    maxScaleG,
    severity,
    statusLabel,
  };
}
