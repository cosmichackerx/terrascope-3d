import { clamp } from './geodesy';
import type { PilotInput, TrackedVehicle } from './types';

export type EmergencyFailureType =
  | 'engine-out'
  | 'hydraulic-loss'
  | 'gear-jam'
  | 'bird-strike';

export interface ActiveEmergencyState {
  type: EmergencyFailureType;
  label: string;
  shortCode: string;
  checklistHint: string;
  triggeredAtSec: number;
  severity: 'caution' | 'warning';
}

export interface EmergencyScenarioMeta {
  type: EmergencyFailureType;
  label: string;
  shortCode: string;
  checklistHint: string;
  severity: 'caution' | 'warning';
}

export const EMERGENCY_SCENARIOS: readonly EmergencyScenarioMeta[] = [
  {
    type: 'engine-out',
    label: 'Engine Failure',
    shortCode: 'ENG OUT',
    checklistHint: 'Pitch for best glide (65–85 kt), locate flat terrain or runway, keep wings level.',
    severity: 'warning',
  },
  {
    type: 'hydraulic-loss',
    label: 'Hydraulic Loss',
    shortCode: 'HYD LO',
    checklistHint: 'Reduced control authority & lag. Use gentle banks and trim/throttle for pitch.',
    severity: 'warning',
  },
  {
    type: 'gear-jam',
    label: 'Landing Gear Jam',
    shortCode: 'GEAR JAM',
    checklistHint: 'Gear actuator locked. Prepare shallow belly landing (< 400 FPM) or ditch on water.',
    severity: 'caution',
  },
  {
    type: 'bird-strike',
    label: 'Bird Strike',
    shortCode: 'BIRD HIT',
    checklistHint: 'Thrust limited to 42%. Declare emergency and return immediately to nearest runway.',
    severity: 'warning',
  },
];

export function createEmergencyState(
  type: EmergencyFailureType,
  simTimeSec: number,
): ActiveEmergencyState {
  const meta = EMERGENCY_SCENARIOS.find((s) => s.type === type) ?? EMERGENCY_SCENARIOS[0];
  return {
    type: meta.type,
    label: meta.label,
    shortCode: meta.shortCode,
    checklistHint: meta.checklistHint,
    triggeredAtSec: simTimeSec,
    severity: meta.severity,
  };
}

/**
 * Shapes pilot control inputs when hydraulic failure or gear jam is active.
 */
export function filterInputForEmergency(
  input: PilotInput,
  emergency: ActiveEmergencyState | null,
  simTimeSec: number,
): PilotInput {
  if (!emergency) return input;

  if (emergency.type === 'gear-jam') {
    return { ...input, gearToggle: false };
  }
  if (emergency.type === 'hydraulic-loss') {
    // Pulsed lag + damped roll/pitch authority mimicking manual backup cables
    const damp = 0.42 + Math.sin(simTimeSec * 1.9) * 0.06;
    return {
      ...input,
      analogRoll:
        input.analogRoll !== undefined
          ? clamp(input.analogRoll * damp, -0.52, 0.52)
          : input.turnRight
            ? 0.46
            : input.turnLeft
              ? -0.46
              : 0,
      analogPitch:
        input.analogPitch !== undefined
          ? clamp(input.analogPitch * damp, -0.48, 0.48)
          : input.pitchUp
            ? 0.42
            : input.pitchDown
              ? -0.42
              : 0,
    };
  }
  return input;
}

/**
 * Applies emergency failure physics constraints (flameout, thrust derate, gear lock,
 * and bird-strike airframe vibration) onto the stepped vehicle telemetry.
 */
export function applyEmergencyToVehicle(
  v: TrackedVehicle,
  emergency: ActiveEmergencyState | null,
  dtSec: number,
): TrackedVehicle {
  if (!emergency || v.crashed) return v;
  const dt = clamp(dtSec, 0.005, 0.25);

  if (emergency.type === 'engine-out') {
    return {
      ...v,
      throttle: 0,
      engineFailed: true,
      engineFlameout: true,
      engineTempC: Math.max(48, v.engineTempC - 12 * dt),
      status: 'EMERGENCY · ENG OUT GLIDE',
    };
  }
  if (emergency.type === 'bird-strike') {
    return {
      ...v,
      throttle: Math.min(v.throttle, 42),
      engineTempC: Math.min(126, v.engineTempC + 8 * dt),
      airframeDamagePct: Math.min(100, (v.airframeDamagePct ?? 0) + 1.5 * dt),
      status: 'EMERGENCY · BIRD STRIKE',
    };
  }
  if (emergency.type === 'gear-jam') {
    return {
      ...v,
      gearDamaged: true,
      landingGearTarget: v.landingGearState === 'down' ? 'down' : 'up',
      status: 'CAUTION · GEAR ACTUATOR JAM',
    };
  }
  if (emergency.type === 'hydraulic-loss') {
    return {
      ...v,
      status: 'EMERGENCY · HYDRAULICS LO',
    };
  }
  return v;
}
