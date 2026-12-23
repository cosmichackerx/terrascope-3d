import {
  clamp,
  computeBearingDeg,
  destinationPoint,
  haversineMeters,
  normalizeAngleDeg,
  proceduralElevationAt,
  shortestAngleDeltaDeg,
} from './geodesy';
import type {
  InterceptorMissileState,
  RestrictedZone,
  TrackedVehicle,
  VehicleType,
} from './types';

/**
 * Curated database of simulated restricted/sensitive zones and real-world aviation control zones.
 * Clearly tagged via `classification` so simulator advisories never masquerade as certified charts.
 */
export const RESTRICTED_ZONES: RestrictedZone[] = [
  {
    id: 'oprn-diplomatic-r1',
    name: 'Islamabad Diplomatic / Military Restricted P-01',
    regionId: 'islamabad',
    lat: 33.7295,
    lng: 73.093,
    radiusM: 2200,
    maxAltM: 3200,
    severity: 'prohibited',
    classification: 'simulation-zone',
  },
  {
    id: 'oprn-military-r2',
    name: 'Rawalpindi Airbase Defense Perimeter R-04',
    regionId: 'islamabad',
    lat: 33.606,
    lng: 73.118,
    radiusM: 1900,
    maxAltM: 2600,
    severity: 'restricted',
    classification: 'simulation-zone',
  },
  {
    id: 'ksfo-class-b',
    name: 'San Francisco Class B Core Airspace',
    regionId: 'san-francisco',
    lat: 37.621,
    lng: -122.379,
    radiusM: 2600,
    maxAltM: 3400,
    severity: 'restricted',
    classification: 'verified-airspace',
  },
  {
    id: 'lszh-alpine-sanctuary',
    name: 'Matterhorn Alpine Wildlife Reserve R-12',
    regionId: 'swiss-alps',
    lat: 45.976,
    lng: 7.658,
    radiusM: 2400,
    maxAltM: 4900,
    severity: 'restricted',
    classification: 'simulation-zone',
  },
  {
    id: 'rjtt-haneda-core',
    name: 'Tokyo Haneda Terminal Control Zone',
    regionId: 'tokyo-bay',
    lat: 35.553,
    lng: 139.781,
    radiusM: 2500,
    maxAltM: 2800,
    severity: 'restricted',
    classification: 'verified-airspace',
  },
  {
    id: 'omdb-palace-p2',
    name: 'Dubai Coastal Security Corridor P-02',
    regionId: 'dubai-coast',
    lat: 25.197,
    lng: 55.274,
    radiusM: 2000,
    maxAltM: 2400,
    severity: 'prohibited',
    classification: 'simulation-zone',
  },
  {
    id: 'kgcn-sfra',
    name: 'Grand Canyon National Park SFRA Flight-Free Zone',
    regionId: 'grand-canyon',
    lat: 36.107,
    lng: -112.113,
    radiusM: 2800,
    maxAltM: 4400,
    severity: 'prohibited',
    classification: 'verified-airspace',
  },
];

export interface AirspaceSafetyEvaluation {
  terrainPullUp: boolean;
  geofenceBreach: boolean;
  geofenceZoneId: string | null;
  geofenceZoneName: string | null;
  geofenceProximity: number; // 0 (safe/far) .. 1 (inside center)
  geofenceClassification: RestrictedZone['classification'] | null;
  approachingWarning: boolean;
}

/**
 * Evaluates terrain proximity ('PULL UP' caution for steep ridge/low clearance)
 * and cross-references coordinates against RESTRICTED_ZONES geofences.
 */
export function evaluateAirspaceSafety(
  vehicleType: VehicleType,
  lat: number,
  lng: number,
  altitudeM: number,
  aglM: number,
  verticalSpeedFpm: number,
  groundElevationM: number,
): AirspaceSafetyEvaluation {
  const isAir =
    vehicleType === 'aeroplane' ||
    vehicleType === 'fighter' ||
    vehicleType === 'helicopter' ||
    vehicleType === 'balloon';

  // Forward terrain ridge look-ahead check (~600m slope check)
  let terrainPullUp = false;
  if (isAir) {
    const aheadNorth = proceduralElevationAt(lat + 0.0055, lng);
    const aheadEast = proceduralElevationAt(lat, lng + 0.0055);
    const aheadSouth = proceduralElevationAt(lat - 0.0055, lng);
    const aheadWest = proceduralElevationAt(lat, lng - 0.0055);
    const maxNearbyGround = Math.max(
      groundElevationM,
      aheadNorth,
      aheadEast,
      aheadSouth,
      aheadWest,
    );
    const dynamicClearance = altitudeM - maxNearbyGround;
    const minSafetyFloor =
      vehicleType === 'fighter'
        ? 145
        : vehicleType === 'aeroplane'
          ? 115
          : vehicleType === 'balloon'
            ? 32
            : 48;
    if (
      aglM < minSafetyFloor ||
      (dynamicClearance < minSafetyFloor * 1.1 && verticalSpeedFpm < -220) ||
      (aglM < 190 && verticalSpeedFpm < -900)
    ) {
      terrainPullUp = true;
    }
  }

  // Restricted zone geofence intersection & proximity escalation (0..1)
  let geofenceBreach = false;
  let geofenceZoneId: string | null = null;
  let geofenceZoneName: string | null = null;
  let geofenceProximity = 0;
  let geofenceClassification: RestrictedZone['classification'] | null = null;
  let approachingWarning = false;

  for (const zone of RESTRICTED_ZONES) {
    if (altitudeM > zone.maxAltM) continue;
    const dist = haversineMeters(lat, lng, zone.lat, zone.lng);
    const warnDist = zone.radiusM + 1400;
    if (dist <= warnDist) {
      const prox = clamp(1 - dist / warnDist, 0.05, 1);
      if (prox > geofenceProximity) {
        geofenceProximity = Number(prox.toFixed(2));
        geofenceZoneId = zone.id;
        geofenceZoneName = zone.name;
        geofenceClassification = zone.classification;
      }
      if (dist <= zone.radiusM) {
        geofenceBreach = true;
      } else {
        approachingWarning = true;
      }
    }
  }

  return {
    terrainPullUp,
    geofenceBreach,
    geofenceZoneId,
    geofenceZoneName,
    geofenceProximity,
    geofenceClassification,
    approachingWarning,
  };
}

export interface InterceptorStepResult {
  missiles: InterceptorMissileState[];
  rwrLockPct: number;
  launchedNew: boolean;
  impactOccurred: boolean;
  evadedOccurred: boolean;
}

/**
 * Steps surface-to-air air-defense interceptor missiles launched from breached RESTRICTED_ZONES.
 * Supports RWR lock-on progression, proportional-navigation pursuit, high-G / flare evasion, and impact damage.
 */
export function stepRestrictedZoneInterceptors(
  currentMissiles: InterceptorMissileState[],
  target: TrackedVehicle,
  dtSec: number,
  simTimeSec: number,
  prevRwrLockPct = 0,
): InterceptorStepResult {
  const dt = clamp(dtSec, 0.01, 0.5);
  const isAirborneTarget =
    (target.type === 'aeroplane' ||
      target.type === 'fighter' ||
      target.type === 'helicopter' ||
      target.type === 'balloon') &&
    !target.crashed &&
    target.aglM > 14;

  // Find breached restricted zone (prefers prohibited/closest zone)
  let breachedZone: RestrictedZone | null = null;
  if (isAirborneTarget) {
    for (const z of RESTRICTED_ZONES) {
      if (target.altitudeM > z.maxAltM + 600) continue;
      const dist = haversineMeters(target.lat, target.lng, z.lat, z.lng);
      if (dist <= z.radiusM) {
        breachedZone = z;
        break;
      }
    }
  }

  // Ramp RWR lock buildup when inside restricted zone perimeter; decay rapidly when clear
  let rwrLockPct = breachedZone
    ? clamp(prevRwrLockPct + dt * 0.48, 0, 1)
    : clamp(prevRwrLockPct - dt * 0.65, 0, 1);

  const nextMissiles: InterceptorMissileState[] = [];
  let launchedNew = false;
  let impactOccurred = false;
  let evadedOccurred = false;

  const activeTrackingForTarget = currentMissiles.filter(
    (m) => m.status === 'tracking' && m.targetVehicleId === target.id,
  );

  // Launch up to 2 interceptor missiles when lock reaches 100% with launch stagger
  const breachedZoneId = breachedZone?.id ?? null;
  if (
    breachedZone &&
    breachedZoneId &&
    rwrLockPct >= 0.99 &&
    activeTrackingForTarget.length < 2 &&
    !currentMissiles.some(
      (m) => m.zoneId === breachedZoneId && simTimeSec - m.launchedAtSec < 3.4,
    )
  ) {
    const launchOffsetDeg = (activeTrackingForTarget.length * 145 + 35) % 360;
    const batteryPos = destinationPoint(
      breachedZone.lat,
      breachedZone.lng,
      launchOffsetDeg,
      Math.min(550, breachedZone.radiusM * 0.28),
    );
    const launchElev = Math.max(0, proceduralElevationAt(batteryPos.lat, batteryPos.lng)) + 28;
    const initBearing = computeBearingDeg(
      batteryPos.lat,
      batteryPos.lng,
      target.lat,
      target.lng,
    );
    nextMissiles.push({
      id: `sam-${breachedZone.id}-${Math.round(simTimeSec * 100)}`,
      zoneId: breachedZone.id,
      zoneName: breachedZone.name,
      lat: batteryPos.lat,
      lng: batteryPos.lng,
      altitudeM: launchElev,
      headingDeg: initBearing,
      pitchDeg: 28,
      speedKnots: 640,
      targetVehicleId: target.id,
      fuelSec: 22,
      status: 'tracking',
      trail: [[batteryPos.lng, batteryPos.lat, launchElev]],
      launchedAtSec: simTimeSec,
    });
    launchedNew = true;
    rwrLockPct = 0.25; // Reset partial lock for next salvo stagger
  }

  for (const m of currentMissiles) {
    // Keep recently finished missiles briefly for HUD fade, discard after fuel < -2.2
    if (m.status !== 'tracking') {
      if (m.fuelSec > -1.8) {
        nextMissiles.push({ ...m, fuelSec: m.fuelSec - dt });
      }
      continue;
    }

    const distHorizontalM = haversineMeters(m.lat, m.lng, target.lat, target.lng);
    const altDiffM = target.altitudeM - m.altitudeM;
    const slantRangeM = Math.hypot(distHorizontalM, altDiffM);

    // Direct intercept check
    if (distHorizontalM < 55 && Math.abs(altDiffM) < 42 && isAirborneTarget) {
      impactOccurred = true;
      nextMissiles.push({
        ...m,
        status: 'impact',
        fuelSec: 0,
      });
      continue;
    }

    // Check high-G break evasion or range/ceiling break or fuel burnout
    const highGEvade =
      target.gForce >= 3.8 &&
      slantRangeM < 750 &&
      Math.abs(shortestAngleDeltaDeg(m.headingDeg, target.headingDeg)) > 52;
    const escapedZoneCeiling = !breachedZone && slantRangeM > 7200;
    const nextFuel = m.fuelSec - dt;

    if (nextFuel <= 0 || highGEvade || escapedZoneCeiling || !isAirborneTarget) {
      evadedOccurred = true;
      nextMissiles.push({
        ...m,
        status: 'evaded',
        fuelSec: -0.1,
      });
      continue;
    }

    // Proportional-navigation steering toward lead point
    const targetSpeedMps = Math.max(0, target.speedKnots * 0.514444);
    const missileSpeedKnots = clamp(m.speedKnots + 165 * dt, 580, 920);
    const missileSpeedMps = missileSpeedKnots * 0.514444;
    const timeToGoSec = clamp(slantRangeM / Math.max(120, missileSpeedMps), 0.1, 3.0);
    const leadPos =
      targetSpeedMps > 4
        ? destinationPoint(target.lat, target.lng, target.headingDeg, targetSpeedMps * timeToGoSec * 0.65)
        : { lat: target.lat, lng: target.lng };
    const leadAltM = target.altitudeM + (target.verticalSpeedFpm / (3.28084 * 60)) * timeToGoSec * 0.5;

    const desiredHdg = computeBearingDeg(m.lat, m.lng, leadPos.lat, leadPos.lng);
    const hdgErr = shortestAngleDeltaDeg(m.headingDeg, desiredHdg);
    const maxTurnDeg = 58 * dt;
    const headingDeg = normalizeAngleDeg(m.headingDeg + clamp(hdgErr, -maxTurnDeg, maxTurnDeg));

    const desiredPitch = clamp(
      (Math.atan2(leadAltM - m.altitudeM, Math.max(40, distHorizontalM)) * 180) / Math.PI,
      -55,
      65,
    );
    const pitchDeg = m.pitchDeg + clamp(desiredPitch - m.pitchDeg, -62 * dt, 62 * dt);

    const pitchRad = (pitchDeg * Math.PI) / 180;
    const horizDist = missileSpeedMps * Math.cos(pitchRad) * dt;
    const nextPos = destinationPoint(m.lat, m.lng, headingDeg, horizDist);
    const terrainFloor = Math.max(0, proceduralElevationAt(nextPos.lat, nextPos.lng)) + 14;
    const nextAltM = Math.max(terrainFloor, m.altitudeM + missileSpeedMps * Math.sin(pitchRad) * dt);

    const lastTrail = m.trail[m.trail.length - 1];
    const trail =
      !lastTrail || haversineMeters(lastTrail[1], lastTrail[0], nextPos.lat, nextPos.lng) >= 35
        ? [...m.trail.slice(-26), [nextPos.lng, nextPos.lat, nextAltM] as [number, number, number]]
        : m.trail;

    nextMissiles.push({
      ...m,
      lat: nextPos.lat,
      lng: nextPos.lng,
      altitudeM: nextAltM,
      headingDeg,
      pitchDeg,
      speedKnots: missileSpeedKnots,
      fuelSec: nextFuel,
      trail,
    });
  }

  return {
    missiles: nextMissiles,
    rwrLockPct: Number(rwrLockPct.toFixed(2)),
    launchedNew,
    impactOccurred,
    evadedOccurred,
  };
}

/**
 * Releases thermal decoy flares to seduce tracking SAM interceptor missiles within 5.5 km.
 */
export function deployCountermeasureFlares(
  missiles: InterceptorMissileState[],
  vehicle: TrackedVehicle,
): {
  missiles: InterceptorMissileState[];
  decoyedCount: number;
} {
  let decoyedCount = 0;
  const updated = missiles.map((m) => {
    if (m.status !== 'tracking' || m.targetVehicleId !== vehicle.id) return m;
    const d = haversineMeters(m.lat, m.lng, vehicle.lat, vehicle.lng);
    if (d <= 5500) {
      decoyedCount += 1;
      return {
        ...m,
        status: 'evaded' as const,
        fuelSec: -0.1,
      };
    }
    return m;
  });
  return { missiles: updated, decoyedCount };
}
