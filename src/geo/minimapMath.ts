import { computeBearingDeg, haversineMeters } from './geodesy';

export interface RelativeRadarPoint {
  /** Local SVG X coordinate relative to center (0,0), positive = right */
  x: number;
  /** Local SVG Y coordinate relative to center (0,0), positive = down */
  y: number;
  /** True great-circle distance in meters */
  distanceM: number;
  /** True bearing in degrees from origin to target */
  bearingDeg: number;
  /** True when target lies outside rangeMeters and was clamped to the radar rim */
  clamped: boolean;
}

/**
 * Projects a geographic target (nearby vehicle, peak, landmark, or waypoint)
 * into circular local radar coordinates relative to the currently selected vehicle.
 * Supports both North-Up (`northUp = true`) and Heading-Up (`northUp = false`) modes.
 */
export function projectRelativeToVehicle(
  originLat: number,
  originLng: number,
  targetLat: number,
  targetLng: number,
  rangeMeters: number,
  radiusPx: number,
  northUp = true,
  vehicleHeadingDeg = 0,
): RelativeRadarPoint {
  const safeRange = Math.max(250, rangeMeters);
  const distanceM = haversineMeters(originLat, originLng, targetLat, targetLng);
  const bearingDeg = computeBearingDeg(originLat, originLng, targetLat, targetLng);

  const relBearingDeg = northUp ? bearingDeg : bearingDeg - vehicleHeadingDeg;
  const relRad = (relBearingDeg * Math.PI) / 180;

  const clamped = distanceM > safeRange;
  const normDist = Math.min(1, distanceM / safeRange);
  const r = normDist * radiusPx;

  return {
    x: Number((Math.sin(relRad) * r).toFixed(2)),
    y: Number((-Math.cos(relRad) * r).toFixed(2)),
    distanceM,
    bearingDeg,
    clamped,
  };
}

import type {
  LandingZoneCandidate,
  RemotePlayerState,
  RestrictedZone,
  TacticalAnalysisResult,
  TerrainWaypoint,
  TrackedVehicle,
} from './types';
import { TERRAIN_FEATURES } from './terrainFeatures';
import { RESTRICTED_ZONES } from './restrictedZones';

export interface PilotRadarVehicleBlip {
  vehicle: TrackedVehicle;
  pt: RelativeRadarPoint;
  altDiffM: number;
}

export interface PilotRadarHazardBlip {
  id: string;
  kind: 'restricted-zone' | 'steep-ridge' | 'terrain-peak';
  label: string;
  severity: 'prohibited' | 'restricted' | 'warning';
  x: number;
  y: number;
  radiusPx: number;
  distanceM: number;
  bearingDeg: number;
  inside: boolean;
}

export interface PilotTacticalRadarSnapshot {
  vehicles: PilotRadarVehicleBlip[];
  remotePlayers: Array<{ player: RemotePlayerState; pt: RelativeRadarPoint }>;
  waypoints: Array<{ wp: TerrainWaypoint; pt: RelativeRadarPoint }>;
  waypointPolyline: string;
  trailPolyline: string;
  landingZones: Array<{ lz: LandingZoneCandidate; pt: RelativeRadarPoint }>;
  hazards: PilotRadarHazardBlip[];
  nearestVehicle: PilotRadarVehicleBlip | null;
  nearestHazard: PilotRadarHazardBlip | null;
}

export function computePilotTacticalRadarEntities(params: {
  originVehicle: TrackedVehicle;
  vehicles: TrackedVehicle[];
  remotePlayers?: RemotePlayerState[];
  waypoints?: TerrainWaypoint[];
  tacticalAnalysis?: TacticalAnalysisResult | null;
  restrictedZones?: RestrictedZone[];
  rangeMeters: number;
  radiusPx: number;
  centerPx: number;
  northUp: boolean;
}): PilotTacticalRadarSnapshot {
  const {
    originVehicle,
    vehicles,
    remotePlayers = [],
    waypoints = [],
    tacticalAnalysis = null,
    restrictedZones = RESTRICTED_ZONES,
    rangeMeters,
    radiusPx,
    centerPx,
    northUp,
  } = params;

  const safeRange = Math.max(250, rangeMeters);
  const { lat: oLat, lng: oLng, headingDeg: oHdg, altitudeM: oAlt } = originVehicle;

  const projectedVehicles: PilotRadarVehicleBlip[] = vehicles
    .filter((v) => v.id !== originVehicle.id)
    .map((v) => ({
      vehicle: v,
      pt: projectRelativeToVehicle(oLat, oLng, v.lat, v.lng, safeRange, radiusPx, northUp, oHdg),
      altDiffM: Math.round(v.altitudeM - oAlt),
    }))
    .filter((item) => item.pt.distanceM <= safeRange * 1.4)
    .sort((a, b) => a.pt.distanceM - b.pt.distanceM);

  const projectedRemote = remotePlayers
    .map((player) => ({
      player,
      pt: projectRelativeToVehicle(
        oLat,
        oLng,
        player.lat,
        player.lng,
        safeRange,
        radiusPx,
        northUp,
        oHdg,
      ),
    }))
    .sort((a, b) => a.pt.distanceM - b.pt.distanceM);

  const projectedWaypoints = waypoints.map((wp) => ({
    wp,
    pt: projectRelativeToVehicle(oLat, oLng, wp.lat, wp.lng, safeRange, radiusPx, northUp, oHdg),
  }));

  const waypointPolyline =
    projectedWaypoints.length > 0
      ? [
          `${centerPx},${centerPx}`,
          ...projectedWaypoints.map(
            ({ pt }) => `${(centerPx + pt.x).toFixed(1)},${(centerPx + pt.y).toFixed(1)}`,
          ),
        ].join(' ')
      : '';

  const trailPolyline =
    originVehicle.trail.length >= 2
      ? [
          ...originVehicle.trail.slice(-14).map(([lng, lat]) => {
            const p = projectRelativeToVehicle(
              oLat,
              oLng,
              lat,
              lng,
              safeRange,
              radiusPx,
              northUp,
              oHdg,
            );
            return `${(centerPx + p.x).toFixed(1)},${(centerPx + p.y).toFixed(1)}`;
          }),
          `${centerPx},${centerPx}`,
        ].join(' ')
      : '';

  const landingZones = (tacticalAnalysis?.landingZones ?? [])
    .map((lz) => ({
      lz,
      pt: projectRelativeToVehicle(oLat, oLng, lz.lat, lz.lng, safeRange, radiusPx, northUp, oHdg),
    }))
    .filter((item) => item.pt.distanceM <= safeRange * 1.1);

  const hazards: PilotRadarHazardBlip[] = [];

  for (const zone of restrictedZones) {
    const pt = projectRelativeToVehicle(
      oLat,
      oLng,
      zone.lat,
      zone.lng,
      safeRange,
      radiusPx,
      northUp,
      oHdg,
    );
    if (pt.distanceM <= safeRange + zone.radiusM) {
      hazards.push({
        id: `rz-${zone.id}`,
        kind: 'restricted-zone',
        label: zone.name,
        severity: zone.severity,
        x: pt.x,
        y: pt.y,
        radiusPx: Math.max(5, Number(((zone.radiusM / safeRange) * radiusPx).toFixed(1))),
        distanceM: pt.distanceM,
        bearingDeg: pt.bearingDeg,
        inside: pt.distanceM <= zone.radiusM && oAlt <= zone.maxAltM,
      });
    }
  }

  for (const feature of TERRAIN_FEATURES) {
    if (feature.category !== 'peak') continue;
    const pt = projectRelativeToVehicle(
      oLat,
      oLng,
      feature.lat,
      feature.lng,
      safeRange,
      radiusPx,
      northUp,
      oHdg,
    );
    if (!pt.clamped) {
      hazards.push({
        id: `pk-${feature.id}`,
        kind: 'terrain-peak',
        label: feature.name,
        severity: 'warning',
        x: pt.x,
        y: pt.y,
        radiusPx: 4,
        distanceM: pt.distanceM,
        bearingDeg: pt.bearingDeg,
        inside: false,
      });
    }
  }

  if (tacticalAnalysis) {
    const steepSamples = tacticalAnalysis.gridCells
      .filter((c) => c.category === 'steep' && c.slopeDeg >= 16)
      .slice(0, 6);
    for (let idx = 0; idx < steepSamples.length; idx++) {
      const cell = steepSamples[idx];
      const pt = projectRelativeToVehicle(
        oLat,
        oLng,
        cell.lat,
        cell.lng,
        safeRange,
        radiusPx,
        northUp,
        oHdg,
      );
      if (!pt.clamped) {
        hazards.push({
          id: `st-${idx}-${Math.round(cell.lat * 10000)}`,
          kind: 'steep-ridge',
          label: `Steep Ridge ${cell.slopeDeg.toFixed(0)}°`,
          severity: 'warning',
          x: pt.x,
          y: pt.y,
          radiusPx: 4,
          distanceM: pt.distanceM,
          bearingDeg: pt.bearingDeg,
          inside: pt.distanceM < 320 && oAlt - cell.elevM < 120,
        });
      }
    }
  }

  hazards.sort((a, b) => a.distanceM - b.distanceM);

  return {
    vehicles: projectedVehicles,
    remotePlayers: projectedRemote,
    waypoints: projectedWaypoints,
    waypointPolyline,
    trailPolyline,
    landingZones,
    hazards,
    nearestVehicle: projectedVehicles[0] ?? null,
    nearestHazard: hazards[0] ?? null,
  };
}

