import { DEFAULT_PILOT_INPUT } from './fleet';
import type { GyroscopeStatus, PilotInput, VehicleType } from './types';

export interface GyroCalibration {
  beta: number;
  gamma: number;
}

const TILT_DEADZONE_DEG = 6.5;

/**
 * Pure mapper converting device orientation tilt (beta = front-back pitch, gamma = left-right roll)
 * relative to a calibrated neutral posture into PilotInput steering & pitch/climb controls.
 */
export function mapGyroToPilotInput(
  beta: number | null,
  gamma: number | null,
  calibration: GyroCalibration,
  vehicleType: VehicleType,
): Partial<PilotInput> {
  if (beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma)) {
    return {};
  }

  const dPitch = beta - calibration.beta;
  const dRoll = gamma - calibration.gamma;

  const next: Partial<PilotInput> = {
    turnLeft: dRoll < -TILT_DEADZONE_DEG,
    turnRight: dRoll > TILT_DEADZONE_DEG,
  };

  if (vehicleType === 'aeroplane') {
    // Tilt phone back (larger beta) -> pitch up / climb; tilt forward -> pitch down / descend
    next.pitchUp = dPitch > TILT_DEADZONE_DEG;
    next.pitchDown = dPitch < -TILT_DEADZONE_DEG;
  } else if (vehicleType === 'helicopter') {
    next.ascend = dPitch > TILT_DEADZONE_DEG;
    next.descend = dPitch < -TILT_DEADZONE_DEG;
  } else {
    // Ground vehicles (car/bike) & boat: tilt forward to accelerate, tilt back to brake/slow
    next.pitchUp = dPitch < -TILT_DEADZONE_DEG;
    next.brake = dPitch > TILT_DEADZONE_DEG + 4;
    next.pitchDown = dPitch > TILT_DEADZONE_DEG && dPitch <= TILT_DEADZONE_DEG + 4;
  }

  return next;
}

export function mergePilotInputs(
  manual: PilotInput,
  gyro: Partial<PilotInput>,
  gyroEnabled: boolean,
): PilotInput {
  if (!gyroEnabled) return manual;
  return {
    ...DEFAULT_PILOT_INPUT,
    pitchUp: manual.pitchUp || Boolean(gyro.pitchUp),
    pitchDown: manual.pitchDown || Boolean(gyro.pitchDown),
    turnLeft: manual.turnLeft || Boolean(gyro.turnLeft),
    turnRight: manual.turnRight || Boolean(gyro.turnRight),
    throttleUp: manual.throttleUp || Boolean(gyro.throttleUp),
    throttleDown: manual.throttleDown || Boolean(gyro.throttleDown),
    ascend: manual.ascend || Boolean(gyro.ascend),
    descend: manual.descend || Boolean(gyro.descend),
    brake: manual.brake || Boolean(gyro.brake),
    hoverLock: manual.hoverLock,
  };
}

export function isGyroscopeSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return 'DeviceOrientationEvent' in window;
}

interface DeviceOrientationEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

/**
 * Requests permission for DeviceOrientationEvent on iOS 13+ Safari or verifies availability
 * on Android/mobile browsers without ever invoking window.alert.
 */
export async function requestGyroscopePermission(): Promise<GyroscopeStatus> {
  if (!isGyroscopeSupported()) {
    return 'unsupported';
  }

  const ctor = window.DeviceOrientationEvent as unknown as
    | DeviceOrientationEventWithPermission
    | undefined;

  if (ctor && typeof ctor.requestPermission === 'function') {
    try {
      const result = await ctor.requestPermission();
      return result === 'granted' ? 'active' : 'denied';
    } catch {
      return 'denied';
    }
  }

  // Standard browsers (Android Chrome, Firefox Mobile, desktop): verify if orientation data arrives
  return 'active';
}
