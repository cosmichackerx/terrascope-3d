import type { ImageryMode } from './types';

export interface MiniMapPoint {
  x: number;
  y: number;
  inside: boolean;
}

/**
 * Computes the top-down latitude span (degrees) shown on the 2D canvas MiniMap
 * from the main camera's altitude above sea level.
 */
export function computeMiniMapSpanDeg(cameraAltitudeM: number): number {
  const safeAlt = Math.max(250, Math.min(8_000_000, cameraAltitudeM));
  // Smoothly grows from ~0.06 deg (low neighborhood level) to ~14 deg (continental view)
  const rawDeg = (safeAlt / 111_000) * 2.2;
  return Math.max(0.06, Math.min(14, rawDeg));
}

/**
 * Picks a clean rounded degree interval for the MiniMap lat/lng coordinate gridlines.
 */
export function chooseGraticuleStepDeg(spanDeg: number): number {
  if (spanDeg <= 0.14) return 0.02;
  if (spanDeg <= 0.35) return 0.05;
  if (spanDeg <= 0.8) return 0.1;
  if (spanDeg <= 2.2) return 0.25;
  if (spanDeg <= 5.0) return 0.5;
  if (spanDeg <= 10.0) return 1.0;
  return 2.0;
}

/**
 * Projects a WGS84 (lat, lng) coordinate into 2D canvas pixels centered at
 * (centerLat, centerLng) with equirectangular cosine correction at centerLat.
 */
export function projectLatLngToMiniMap(
  lat: number,
  lng: number,
  centerLat: number,
  centerLng: number,
  spanLatDeg: number,
  width: number,
  height: number,
): MiniMapPoint {
  const cosLat = Math.max(0.25, Math.cos((centerLat * Math.PI) / 180));
  const spanLngDeg = (spanLatDeg * (width / Math.max(1, height))) / cosLat;

  const dLat = lat - centerLat;
  const dLng = ((((lng - centerLng) % 360) + 540) % 360) - 180;

  const x = (0.5 + dLng / spanLngDeg) * width;
  const y = (0.5 - dLat / spanLatDeg) * height;
  const inside = x >= -4 && x <= width + 4 && y >= -4 && y <= height + 4;
  return { x, y, inside };
}

/**
 * Converts a 2D MiniMap canvas click (x, y) back into WGS84 (lat, lng).
 */
export function unprojectMiniMapToLatLng(
  x: number,
  y: number,
  centerLat: number,
  centerLng: number,
  spanLatDeg: number,
  width: number,
  height: number,
): { lat: number; lng: number } {
  const cosLat = Math.max(0.25, Math.cos((centerLat * Math.PI) / 180));
  const spanLngDeg = (spanLatDeg * (width / Math.max(1, height))) / cosLat;

  const lat = Math.max(-85, Math.min(85, centerLat + (0.5 - y / Math.max(1, height)) * spanLatDeg));
  let lng = centerLng + (x / Math.max(1, width) - 0.5) * spanLngDeg;
  lng = ((((lng + 180) % 360) + 360) % 360) - 180;
  return { lat, lng };
}

/**
 * Maps ground elevation (meters) and active imagery mode to subtle hypsometric RGB
 * shading for the top-down 2D canvas terrain backdrop.
 */
export function elevationToHypsometricRgb(
  elevM: number,
  imageryMode: ImageryMode,
): [number, number, number] {
  const e = Math.max(-50, Math.min(6000, elevM));

  if (imageryMode === 'night') {
    if (e <= 12) return [8, 18, 36];
    const t = Math.min(1, e / 3200);
    return [
      Math.round(11 + t * 24),
      Math.round(20 + t * 34),
      Math.round(38 + t * 42),
    ];
  }

  if (imageryMode === 'topo' || imageryMode === 'default') {
    if (e <= 10) return [18, 48, 78];
    if (e < 650) {
      const t = e / 650;
      return [Math.round(28 + t * 32), Math.round(62 + t * 34), Math.round(48 + t * 22)];
    }
    if (e < 2200) {
      const t = (e - 650) / 1550;
      return [Math.round(60 + t * 56), Math.round(96 + t * 18), Math.round(70 + t * 14)];
    }
    const t = Math.min(1, (e - 2200) / 2800);
    return [Math.round(116 + t * 88), Math.round(114 + t * 84), Math.round(84 + t * 116)];
  }

  // Default satellite relief aesthetic
  if (e <= 10) return [12, 36, 62];
  if (e < 700) {
    const t = e / 700;
    return [Math.round(22 + t * 22), Math.round(52 + t * 26), Math.round(42 + t * 14)];
  }
  if (e < 2000) {
    const t = (e - 700) / 1300;
    return [Math.round(44 + t * 44), Math.round(78 + t * 14), Math.round(56 + t * 18)];
  }
  const t = Math.min(1, (e - 2000) / 3000);
  return [Math.round(88 + t * 92), Math.round(92 + t * 88), Math.round(74 + t * 102)];
}
