import { clamp } from './geodesy';

export interface VrTerrainLodProfile {
  maximumScreenSpaceError: number;
  tileCacheSize: number;
  resolutionScale: number;
  shadowsEnabled: boolean;
}

export interface HeadTrackingAngles {
  yawOffsetDeg: number;
  pitchOffsetDeg: number;
  rollOffsetDeg: number;
}

/**
 * Checks whether the browser exposes the WebXR Device API with immersive-vr support.
 */
export async function detectWebXrAvailability(): Promise<{
  supported: boolean;
  reason: string;
}> {
  if (typeof navigator === 'undefined') {
    return { supported: false, reason: 'Navigator unavailable' };
  }
  const nav = navigator as Navigator & {
    xr?: { isSessionSupported?: (mode: string) => Promise<boolean> };
  };
  if (!nav.xr || typeof nav.xr.isSessionSupported !== 'function') {
    return { supported: false, reason: 'WebXR API unavailable on this browser' };
  }
  try {
    const ok = await nav.xr.isSessionSupported('immersive-vr');
    return {
      supported: ok,
      reason: ok ? 'WebXR immersive-vr ready' : 'No immersive-vr headset detected',
    };
  } catch {
    return { supported: false, reason: 'WebXR availability probe blocked' };
  }
}

/**
 * Reduces external terrain Level-of-Detail when Immersive VR is active so dual-eye
 * stereoscopic rendering maintains high, stable frame rates.
 */
export function computeVrTerrainLodProfile(
  vrActive: boolean,
  isSoftwareGl: boolean,
  devicePixelRatio = 1,
): VrTerrainLodProfile {
  if (vrActive) {
    return {
      maximumScreenSpaceError: isSoftwareGl ? 10.5 : 6.5,
      tileCacheSize: isSoftwareGl ? 36 : 48,
      resolutionScale: isSoftwareGl ? 0.5 : Math.min(1.0, Math.max(0.75, devicePixelRatio * 0.75)),
      shadowsEnabled: false,
    };
  }
  if (isSoftwareGl) {
    return {
      maximumScreenSpaceError: 3.5,
      tileCacheSize: 96,
      resolutionScale: 0.65,
      shadowsEnabled: false,
    };
  }
  return {
    maximumScreenSpaceError: 2.2,
    tileCacheSize: 220,
    resolutionScale: Math.min(devicePixelRatio || 1, 1.35),
    shadowsEnabled: true,
  };
}

/**
 * Converts a WebXR pose orientation quaternion (x, y, z, w) into cockpit head-tracking
 * yaw, pitch, and roll offsets in degrees.
 */
export function extractHeadTrackingAngles(quat: {
  x: number;
  y: number;
  z: number;
  w: number;
}): HeadTrackingAngles {
  const { x, y, z, w } = quat;
  // Standard Y-up WebXR local frame: yaw around Y, pitch around X, roll around Z
  const sinyCosp = 2 * (w * y - z * x);
  const cosyCosp = 1 - 2 * (x * x + y * y);
  const yawRad = Math.atan2(sinyCosp, cosyCosp);

  const sinp = clamp(2 * (w * x + y * z), -1, 1);
  const pitchRad = Math.asin(sinp);

  const sinrCosp = 2 * (w * z + x * y);
  const cosrCosp = 1 - 2 * (y * y + z * z);
  const rollRad = Math.atan2(sinrCosp, cosrCosp);

  const toDeg = 180 / Math.PI;
  return {
    yawOffsetDeg: Number(clamp(-yawRad * toDeg, -110, 110).toFixed(2)),
    pitchOffsetDeg: Number(clamp(pitchRad * toDeg, -65, 65).toFixed(2)),
    rollOffsetDeg: Number(clamp(-rollRad * toDeg, -35, 35).toFixed(2)),
  };
}

/**
 * Computes lateral stereo interpupillary eye offset in geographic degrees for dual-eye parallax.
 */
export function computeStereoEyeOffset(
  eye: 'left' | 'right',
  lat: number,
  headingDeg: number,
  ipdMeters = 0.064,
): { dLat: number; dLng: number } {
  const halfIpd = (ipdMeters * 0.5) * (eye === 'left' ? -1 : 1);
  const rightBearingRad = ((headingDeg + 90) * Math.PI) / 180;
  const metersPerDegLat = 111_320;
  const metersPerDegLng = Math.max(1e-5, 111_320 * Math.cos((lat * Math.PI) / 180));
  return {
    dLat: (Math.cos(rightBearingRad) * halfIpd) / metersPerDegLat,
    dLng: (Math.sin(rightBearingRad) * halfIpd) / metersPerDegLng,
  };
}
