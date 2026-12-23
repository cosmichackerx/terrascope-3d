import { computeBearingDeg, haversineMeters } from './geodesy';
import type { TerrainWaypoint, TrackedVehicle, VehicleType } from './types';

export interface WaypointPathStats {
  totalDistanceM: number;
  legDistancesM: number[];
  nextBearingDeg: number | null;
  etaSec: number | null;
}

/**
 * Computes an appropriate 3D target altitude for a newly placed waypoint
 * based on the currently tracked vehicle's domain (air, rotary, marine, ground).
 */
export function computeWaypointTargetAltM(
  vehicleType: VehicleType,
  groundElevM: number,
  vehicleAltM: number,
): number {
  const safeGround = Number.isFinite(groundElevM) ? groundElevM : 0;
  switch (vehicleType) {
    case 'fighter':
      return Math.round(Math.max(safeGround + 1100, vehicleAltM));
    case 'aeroplane':
      return Math.round(Math.max(safeGround + 650, vehicleAltM));
    case 'helicopter':
      return Math.round(Math.max(safeGround + 260, Math.min(vehicleAltM, safeGround + 900)));
    case 'balloon':
      return Math.round(Math.max(safeGround + 320, Math.min(vehicleAltM, safeGround + 1400)));
    case 'boat':
      return Math.round(safeGround + 2);
    case 'car':
    case 'bike':
      return Math.round(safeGround + 3);
  }
}

/**
 * Computes total path-line distance, leg distances, next bearing, and ETA
 * from the currently tracked vehicle's live position through all temporary waypoints.
 */
export function computeWaypointPathStats(
  vehicle: Pick<TrackedVehicle, 'lat' | 'lng' | 'speedKnots' | 'speedKmh' | 'type'> | null,
  waypoints: TerrainWaypoint[],
): WaypointPathStats {
  if (!vehicle || waypoints.length === 0) {
    return {
      totalDistanceM: 0,
      legDistancesM: [],
      nextBearingDeg: null,
      etaSec: null,
    };
  }

  const legDistancesM: number[] = [];
  let prevLat = vehicle.lat;
  let prevLng = vehicle.lng;
  let totalDistanceM = 0;

  for (const wp of waypoints) {
    const leg = haversineMeters(prevLat, prevLng, wp.lat, wp.lng);
    legDistancesM.push(leg);
    totalDistanceM += leg;
    prevLat = wp.lat;
    prevLng = wp.lng;
  }

  const nextBearingDeg = computeBearingDeg(
    vehicle.lat,
    vehicle.lng,
    waypoints[0].lat,
    waypoints[0].lng,
  );

  const speedMps =
    vehicle.type === 'car' || vehicle.type === 'bike'
      ? Math.max(8, vehicle.speedKmh / 3.6)
      : Math.max(6, vehicle.speedKnots * 0.514444);

  const etaSec = totalDistanceM > 0 ? Math.round(totalDistanceM / speedMps) : 0;

  return {
    totalDistanceM,
    legDistancesM,
    nextBearingDeg,
    etaSec,
  };
}

export function formatEtaSeconds(etaSec: number | null): string {
  if (etaSec === null || !Number.isFinite(etaSec)) return '--';
  if (etaSec < 60) return `${Math.max(1, Math.round(etaSec))}s`;
  const mins = Math.floor(etaSec / 60);
  const secs = Math.round(etaSec % 60);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins}m`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

/**
 * Generates a crisp numbered 3D terrain waypoint pin SVG data URL for Cesium billboards.
 */
export function createWaypointMarkerSvg(index: number, accentColor: string): string {
  const num = String(index);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="42" height="50" viewBox="0 0 42 50">
    <path d="M21 47 L11 30 A15 15 0 1 1 31 30 Z" fill="#09111e" fill-opacity="0.92" stroke="${accentColor}" stroke-width="2.4"/>
    <circle cx="21" cy="19" r="11" fill="${accentColor}" fill-opacity="0.18"/>
    <text x="21" y="23.5" text-anchor="middle" fill="#ffffff" font-family="JetBrains Mono, monospace" font-size="12" font-weight="700">${num}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
