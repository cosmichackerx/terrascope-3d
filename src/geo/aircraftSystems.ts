import { clamp } from './geodesy';
import type { LandingGearState, TrackedVehicle } from './types';

export const GEAR_CYCLE_SEC = 2.2;

export interface StallEvaluation {
  aoaDeg: number;
  criticalAoaDeg: number;
  stallSpeedKnots: number;
  stallRatio: number; // 0..1.35 (>= 0.78 warning, >= 1.0 stalling)
  stallWarning: boolean;
  isStalling: boolean;
}

/**
 * Toggles landing gear target state for aircraft (aeroplane & helicopter),
 * entering the 'transitioning' phase immediately so HUD indicators update live.
 */
export function toggleLandingGear(v: TrackedVehicle): TrackedVehicle {
  if (v.type !== 'aeroplane' && v.type !== 'fighter' && v.type !== 'helicopter') {
    return v;
  }
  const nextTarget: 'up' | 'down' = v.landingGearTarget === 'down' ? 'up' : 'down';
  return {
    ...v,
    landingGearTarget: nextTarget,
    landingGearState: 'transitioning',
  };
}

/**
 * Smoothly advances landing gear actuator progress (0 = up, 1 = down)
 * and resolves locked vs transitioning state.
 */
export function stepLandingGear(
  currentProgress: number,
  target: 'up' | 'down',
  dtSec: number,
): {
  landingGearProgress: number;
  landingGearState: LandingGearState;
} {
  const step = Math.max(0, dtSec) / GEAR_CYCLE_SEC;
  if (target === 'down') {
    const next = clamp(currentProgress + step, 0, 1);
    return {
      landingGearProgress: Number(next.toFixed(3)),
      landingGearState: next >= 0.995 ? 'down' : 'transitioning',
    };
  }
  const next = clamp(currentProgress - step, 0, 1);
  return {
    landingGearProgress: Number(next.toFixed(3)),
    landingGearState: next <= 0.005 ? 'up' : 'transitioning',
  };
}

/**
 * Aircraft aerodynamic stall & Angle-of-Attack (AoA) detection module.
 * Monitors calibrated airspeed versus induced AoA, bank/pull G-load,
 * airframe icing degradation, and landing gear configuration.
 */
export function evaluateAircraftStall(params: {
  speedKnots: number;
  pitchDeg: number;
  gForce: number;
  icingLevel: number;
  landingGearProgress: number;
  flapsDeg?: number;
  stallSpeedOffsetKt?: number;
  pitchUpActive?: boolean;
}): StallEvaluation {
  const loadFactor = Math.max(1.0, params.gForce);
  const icingMult = 1 + clamp(params.icingLevel, 0, 1) * 0.22;
  const gearMarginMult = 1 - clamp(params.landingGearProgress, 0, 1) * 0.06;
  const flapsMarginMult = 1 - clamp((params.flapsDeg ?? 0) / 40, 0, 1) * 0.2;
  const baseVs = Math.max(46, 78 + (params.stallSpeedOffsetKt ?? 0));

  // Clean 1G stall speed ~78 kt, scaled by sqrt(loadFactor), icing, flaps, and gear
  const stallSpeedKnots = Number(
    (baseVs * Math.sqrt(loadFactor) * icingMult * gearMarginMult * flapsMarginMult).toFixed(1),
  );
  const criticalAoaDeg = Number((16.5 - clamp(params.icingLevel, 0, 1) * 2.5 + clamp((params.flapsDeg ?? 0) / 40, 0, 1) * 2.0).toFixed(1));

  // Induced Angle of Attack scales inversely with dynamic pressure plus pitch demand & G-load
  const speedSqFactor = Math.pow(118 / Math.max(40, params.speedKnots), 2);
  const rawAoa =
    speedSqFactor * 5.8 +
    Math.max(-4, params.pitchDeg) * 0.56 +
    (params.pitchUpActive ? 2.6 : 0) +
    (loadFactor - 1.0) * 5.2;
  const aoaDeg = Number(clamp(rawAoa, -4, 26).toFixed(1));

  const aoaRatio = aoaDeg / Math.max(8, criticalAoaDeg);
  const speedMarginKt = params.speedKnots - stallSpeedKnots;
  const speedProximity =
    speedMarginKt <= 0
      ? 1.0 + Math.min(0.35, Math.abs(speedMarginKt) / 20)
      : clamp(1 - (speedMarginKt / 16) * 0.22, 0, 1);

  const stallRatio = Number(clamp(Math.max(aoaRatio, speedProximity), 0, 1.35).toFixed(2));
  const isStalling = stallRatio >= 1.0;
  const stallWarning = stallRatio >= 0.78;

  return {
    aoaDeg,
    criticalAoaDeg,
    stallSpeedKnots,
    stallRatio,
    stallWarning,
    isStalling,
  };
}
