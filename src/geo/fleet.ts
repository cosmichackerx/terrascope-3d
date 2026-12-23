import {
  clamp,
  computeBearingDeg,
  destinationPoint,
  haversineMeters,
  normalizeAngleDeg,
  shortestAngleDeltaDeg,
} from './geodesy';
import type {
  InterpolatedVehiclePose,
  PilotInput,
  PilotSkills,
  RouteWaypoint,
  TerrainWaypoint,
  TrackedVehicle,
  VehicleType,
  WeatherMode,
} from './types';
import {
  clampToWaterBody,
  computeWaveHydrodynamics,
  ROAD_CORRIDORS,
  snapToNearestRoad,
  WATER_POLYGONS,
} from './waterAndRoads';
import { evaluateAirspaceSafety } from './restrictedZones';
import { evaluateWeatherHazards, stepVehicleSystems } from './weatherHazards';
import { evaluateAircraftStall, stepLandingGear, toggleLandingGear } from './aircraftSystems';
import {
  computeAutopilotCommands,
  computeRolloutDecelRate,
  evaluateVehicleDamage,
} from './flightControlSystems';
import { getVariantSpec } from './vehicleVariants';
import { WORLD_AIRPORTS } from './airports';
import { isStabilizedIlsApproach } from './runwayLanding';

export { toggleLandingGear };

const KNOTS_TO_MPS = 0.514444;
const KMH_TO_MPS = 1 / 3.6;
const MPS_TO_KNOTS = 1 / KNOTS_TO_MPS;
const MPS_TO_KMH = 3.6;
const M_TO_FT = 3.28084;

export const VEHICLE_COLORS: Record<VehicleType, string> = {
  aeroplane: '#34d399',
  fighter: '#e2e8f0',
  balloon: '#fb923c',
  helicopter: '#38bdf8',
  boat: '#60a5fa',
  car: '#f59e0b',
  bike: '#fb7185',
};

export const VEHICLE_LABELS: Record<VehicleType, string> = {
  aeroplane: 'Aeroplane',
  fighter: 'Fighter Jet',
  balloon: 'Hot Air Balloon',
  helicopter: 'Helicopter',
  boat: 'Boat',
  car: 'Car',
  bike: 'Bike',
};

export const DEFAULT_PILOT_INPUT: PilotInput = {
  pitchUp: false,
  pitchDown: false,
  turnLeft: false,
  turnRight: false,
  throttleUp: false,
  throttleDown: false,
  ascend: false,
  descend: false,
  brake: false,
  hoverLock: false,
  gearToggle: false,
};

function roadToWaypoints(roadId: string, defaultAltM: number): RouteWaypoint[] {
  const road = ROAD_CORRIDORS.find((r) => r.id === roadId);
  if (!road) return [{ lng: 73.04, lat: 33.715, altM: defaultAltM }];
  return road.points.map(([lng, lat]) => ({ lng, lat, altM: defaultAltM }));
}

function makeVehicle(
  id: string,
  callsign: string,
  name: string,
  type: VehicleType,
  regionId: string,
  speedKnots: number,
  route: RouteWaypoint[],
  status: string,
  extra?: Partial<TrackedVehicle>,
): TrackedVehicle {
  const start = route[0];
  const next = route[1] ?? start;
  const headingDeg = computeBearingDeg(start.lat, start.lng, next.lat, next.lng);
  const speedKmh = speedKnots * 1.852;
  const throttle =
    type === 'fighter'
      ? 80
      : type === 'aeroplane'
        ? 74
        : type === 'helicopter'
          ? 62
          : type === 'balloon'
            ? 50
            : type === 'boat'
              ? 56
              : type === 'bike'
                ? 52
                : 48;

  const waterMatch =
    type === 'boat' ? WATER_POLYGONS.find((w) => w.regionId === regionId) : undefined;
  const roadMatch =
    type === 'car' || type === 'bike'
      ? ROAD_CORRIDORS.find((r) => r.regionId === regionId)
      : undefined;

  return {
    id,
    callsign,
    name,
    type,
    regionId,
    lat: start.lat,
    lng: start.lng,
    altitudeM: waterMatch ? waterMatch.surfaceElevM + 1.5 : start.altM,
    aglM: type === 'car' || type === 'bike' || type === 'boat' ? 0 : Math.max(120, start.altM - 550),
    speedKnots,
    speedKmh,
    headingDeg,
    pitchDeg: 0,
    rollDeg: 0,
    throttle,
    verticalSpeedFpm: 0,
    rudderDeg: 0,
    rotorRpm: type === 'helicopter' ? 100 : 0,
    engineRpm: type === 'bike' ? 5400 : type === 'car' ? 2800 : 0,
    leanDeg: 0,
    gradePct: 0,
    gearLabel:
      type === 'car'
        ? 'D4'
        : type === 'bike'
          ? '3'
          : type === 'fighter'
            ? 'MIL'
            : type === 'aeroplane'
              ? 'CRZ'
              : type === 'helicopter' || type === 'balloon'
                ? 'FLT'
                : 'FWD',
    landingGearState: type === 'car' || type === 'bike' || type === 'boat' || type === 'balloon' ? 'down' : 'up',
    landingGearTarget: type === 'car' || type === 'bike' || type === 'boat' || type === 'balloon' ? 'down' : 'up',
    landingGearProgress: type === 'car' || type === 'bike' || type === 'boat' || type === 'balloon' ? 1 : 0,
    aoaDeg: type === 'aeroplane' || type === 'fighter' ? 2.8 : 0,
    stallSpeedKnots: type === 'fighter' ? 115 : type === 'aeroplane' ? 78 : 0,
    stallWarning: false,
    isStalling: false,
    waveHeightM: type === 'boat' ? 0.4 : 0,
    waterDepthM: waterMatch ? waterMatch.avgDepthM : 0,
    waterBodyName: waterMatch ? waterMatch.name : null,
    shorelineWarning: false,
    roadName: roadMatch ? roadMatch.name : null,
    laneOffsetM: type === 'bike' ? 2.2 : type === 'car' ? -2.2 : 0,
    onRoadLocked: type === 'car' || type === 'bike',
    fuelPct: 92,
    engineTempC: 72,
    engineFailed: false,
    gForce: 1.0,
    turbulenceIntensity: 0,
    gustCrosswindKnots: 0,
    windDirectionDeg: 245,
    windSpeedKnots: 8,
    downdraftFpm: 0,
    windshearAlert: 'none',
    microburstActive: false,
    burnerTempC: type === 'balloon' ? 88 : 0,
    afterburnerActive: false,
    flaresRemaining: type === 'fighter' ? 12 : type === 'aeroplane' || type === 'helicopter' ? 8 : type === 'balloon' ? 4 : 0,
    rwrLockPct: 0,
    ifrRestricted: false,
    icingLevel: 0,
    outsideAirTempC: Math.round(15 - start.altM * 0.0065),
    sensorEffectiveness: 1,
    terrainPullUp: false,
    geofenceBreach: false,
    geofenceZoneName: null,
    geofenceProximity: 0,
    geofenceClassification: null,
    crashed: false,
    crashReason: null,
    route,
    routeIndex: 0,
    routeProgress: 0,
    trail: [[start.lng, start.lat, waterMatch ? waterMatch.surfaceElevM + 1.5 : start.altM]],
    color: VEHICLE_COLORS[type],
    status,
    ...extra,
  };
}

export function createInitialFleet(): TrackedVehicle[] {
  return [
    // Islamabad & Margalla Hills (all 5 vehicle types active right at start!)
    makeVehicle(
      'pk-air-01',
      'AP-MAR',
      'Margalla Survey Beechcraft',
      'aeroplane',
      'islamabad',
      172,
      [
        { lng: 73.012, lat: 33.688, altM: 2850 },
        { lng: 73.058, lat: 33.748, altM: 3120 },
        { lng: 73.124, lat: 33.782, altM: 3250 },
        { lng: 73.152, lat: 33.715, altM: 2950 },
        { lng: 73.085, lat: 33.662, altM: 2780 },
      ],
      'Airborne Patrol',
    ),
    makeVehicle(
      'pk-heli-02',
      'H-KOH2',
      'Daman-e-Koh Rescue AW139',
      'helicopter',
      'islamabad',
      84,
      [
        { lng: 73.046, lat: 33.739, altM: 1480 },
        { lng: 73.084, lat: 33.761, altM: 1640 },
        { lng: 73.112, lat: 33.736, altM: 1420 },
        { lng: 73.068, lat: 33.716, altM: 1360 },
      ],
      'Ridge Recon',
    ),
    makeVehicle(
      'pk-boat-03',
      'RL-07',
      'Rawal Lake Hydro Cruiser',
      'boat',
      'islamabad',
      22,
      [
        { lng: 73.1195, lat: 33.6995, altM: 534 },
        { lng: 73.1315, lat: 33.7015, altM: 534 },
        { lng: 73.1342, lat: 33.7095, altM: 534 },
        { lng: 73.1225, lat: 33.7088, altM: 534 },
      ],
      'Reservoir Loop',
    ),
    makeVehicle(
      'pk-car-04',
      'ISB-409',
      'Margalla GT Overland Sedan',
      'car',
      'islamabad',
      41, // ~76 km/h
      roadToWaypoints('isb-jinnah-margalla', 585),
      'On-Road Cruise',
      { roadName: 'Jinnah Ave & Margalla Rd Loop' },
    ),
    makeVehicle(
      'pk-bike-05',
      'PK-R1M',
      'Daman-e-Koh Sport Moto',
      'bike',
      'islamabad',
      46, // ~85 km/h
      roadToWaypoints('isb-daman-switchback', 680),
      'Mountain Road',
      { roadName: 'Daman-e-Koh Mountain Road' },
    ),

    // San Francisco Bay
    makeVehicle(
      'sf-air-06',
      'N415SF',
      'Pacific Coastal Cessna 208',
      'aeroplane',
      'san-francisco',
      158,
      [
        { lng: -122.515, lat: 37.795, altM: 1650 },
        { lng: -122.475, lat: 37.826, altM: 1750 },
        { lng: -122.405, lat: 37.835, altM: 1680 },
        { lng: -122.392, lat: 37.785, altM: 1580 },
      ],
      'Bay Corridor',
    ),
    makeVehicle(
      'sf-boat-07',
      'GG-BAY1',
      'Golden Gate Fast Ferry',
      'boat',
      'san-francisco',
      28,
      [
        { lng: -122.482, lat: 37.812, altM: 2 },
        { lng: -122.442, lat: 37.822, altM: 2 },
        { lng: -122.412, lat: 37.828, altM: 2 },
        { lng: -122.452, lat: 37.814, altM: 2 },
      ],
      'Channel Crossing',
    ),
    makeVehicle(
      'sf-car-08',
      'CA-101',
      'Marin Headlands GT Coupe',
      'car',
      'san-francisco',
      44,
      roadToWaypoints('sf-golden-gate-101', 68),
      'Bridge On-Road',
      { roadName: 'US-101 Golden Gate & Marin Loop' },
    ),
    makeVehicle(
      'sf-bike-09',
      'SF-998',
      'Golden Gate Streetfighter',
      'bike',
      'san-francisco',
      50,
      roadToWaypoints('sf-golden-gate-101', 68).slice().reverse(),
      'Coastal Ride',
      { roadName: 'US-101 Golden Gate & Marin Loop' },
    ),

    // Swiss Alps
    makeVehicle(
      'ch-heli-10',
      'HB-ZRM',
      'Air Zermatt Alpine H145',
      'helicopter',
      'swiss-alps',
      92,
      [
        { lng: 7.748, lat: 46.021, altM: 3450 },
        { lng: 7.682, lat: 45.989, altM: 4180 },
        { lng: 7.641, lat: 45.965, altM: 4320 },
        { lng: 7.705, lat: 45.972, altM: 3820 },
      ],
      'Alpine Rescue',
    ),

    // Tokyo Bay
    makeVehicle(
      'jp-boat-11',
      'TK-MAR4',
      'Odaiba Harbour Interceptor',
      'boat',
      'tokyo-bay',
      31,
      [
        { lng: 139.768, lat: 35.625, altM: 2 },
        { lng: 139.796, lat: 35.612, altM: 2 },
        { lng: 139.812, lat: 35.588, altM: 2 },
        { lng: 139.776, lat: 35.605, altM: 2 },
      ],
      'Harbour Patrol',
    ),
    makeVehicle(
      'jp-bike-12',
      'TK-H2R',
      'Shuto Expressway Superbike',
      'bike',
      'tokyo-bay',
      52,
      roadToWaypoints('tokyo-rainbow-expressway', 18),
      'Expressway On-Road',
      { roadName: 'Shuto Route 11 & Odaiba Loop' },
    ),

    // Dubai Coast
    makeVehicle(
      'ae-boat-13',
      'DXB-88',
      'Palm Crescent Sport Yacht',
      'boat',
      'dubai-coast',
      34,
      [
        { lng: 55.118, lat: 25.118, altM: 2 },
        { lng: 55.141, lat: 25.142, altM: 2 },
        { lng: 55.164, lat: 25.124, altM: 2 },
        { lng: 55.138, lat: 25.106, altM: 2 },
      ],
      'Gulf Cruise',
    ),

    // Grand Canyon
    makeVehicle(
      'us-heli-14',
      'N702GC',
      'Colorado Gorge Tour EC130',
      'helicopter',
      'grand-canyon',
      88,
      [
        { lng: -112.142, lat: 36.068, altM: 2380 },
        { lng: -112.114, lat: 36.105, altM: 2240 },
        { lng: -112.084, lat: 36.092, altM: 2320 },
        { lng: -112.116, lat: 36.058, altM: 2420 },
      ],
      'Canyon Tour',
    ),

    // Supersonic Jet Fighter CAP (Islamabad & Alps patrol)
    makeVehicle(
      'pk-jet-15',
      'VIPER-1',
      'F-16C Falcon Interceptor',
      'fighter',
      'islamabad',
      440,
      [
        { lng: 72.975, lat: 33.685, altM: 3250 },
        { lng: 73.035, lat: 33.765, altM: 3750 },
        { lng: 73.145, lat: 33.792, altM: 4100 },
        { lng: 73.168, lat: 33.695, altM: 3450 },
        { lng: 73.062, lat: 33.645, altM: 3150 },
      ],
      'Supersonic CAP',
      { variantId: 'supersonic-jet' },
    ),

    // Scenic Hot Air Balloons (Islamabad Valley & Grand Canyon Rim)
    makeVehicle(
      'pk-bal-16',
      'HAB-01',
      'Margalla Sunrise Montgolfier',
      'balloon',
      'islamabad',
      13,
      [
        { lng: 73.042, lat: 33.714, altM: 1180 },
        { lng: 73.068, lat: 33.726, altM: 1290 },
        { lng: 73.095, lat: 33.711, altM: 1240 },
        { lng: 73.062, lat: 33.698, altM: 1150 },
      ],
      'Thermal Drift',
      { variantId: 'scenic-montgolfier' },
    ),
    makeVehicle(
      'us-bal-17',
      'GCN-88',
      'Grand Canyon Rim Explorer',
      'balloon',
      'grand-canyon',
      12,
      [
        { lng: -112.126, lat: 36.074, altM: 2420 },
        { lng: -112.104, lat: 36.094, altM: 2540 },
        { lng: -112.086, lat: 36.082, altM: 2490 },
        { lng: -112.112, lat: 36.066, altM: 2380 },
      ],
      'Canyon Float',
      { variantId: 'alpine-explorer' },
    ),
  ];
}

export function stepAutonomousVehicle(
  v: TrackedVehicle,
  dtSec: number,
  groundElevationM?: number,
  weather: WeatherMode = 'clear',
  simTimeSec = 0,
): TrackedVehicle {
  if (v.route.length < 2 || dtSec <= 0) return v;

  const from = v.route[v.routeIndex % v.route.length];
  const to = v.route[(v.routeIndex + 1) % v.route.length];
  const segDist = Math.max(10, haversineMeters(from.lat, from.lng, to.lat, to.lng));
  const speedMps = Math.max(4, v.speedKnots * KNOTS_TO_MPS);
  const deltaProgress = (speedMps * dtSec) / segDist;

  let nextIndex = v.routeIndex;
  let nextProgress = v.routeProgress + deltaProgress;
  while (nextProgress >= 1) {
    nextProgress -= 1;
    nextIndex = (nextIndex + 1) % v.route.length;
  }

  const segStart = v.route[nextIndex];
  const segEnd = v.route[(nextIndex + 1) % v.route.length];
  let lat = segStart.lat + (segEnd.lat - segStart.lat) * nextProgress;
  let lng = segStart.lng + (segEnd.lng - segStart.lng) * nextProgress;
  const routeAlt = segStart.altM + (segEnd.altM - segStart.altM) * nextProgress;

  const targetHeading = computeBearingDeg(segStart.lat, segStart.lng, segEnd.lat, segEnd.lng);
  const turnDelta = shortestAngleDeltaDeg(v.headingDeg, targetHeading);
  const headingDeg = normalizeAngleDeg(v.headingDeg + turnDelta * Math.min(1, dtSec * 3.5));

  let altitudeM = routeAlt;
  let pitchDeg = 0;
  let rollDeg = 0;
  let leanDeg = 0;
  let waveHeightM = v.waveHeightM;
  let waterDepthM = v.waterDepthM;
  let waterBodyName = v.waterBodyName;
  let shorelineWarning = false;

  if (v.type === 'boat') {
    const waterCheck = clampToWaterBody(lat, lng, v.regionId);
    lat = waterCheck.lat;
    lng = waterCheck.lng;
    waterBodyName = waterCheck.water.name;
    waterDepthM = waterCheck.depthM;
    shorelineWarning = waterCheck.hitShoreline;
    const hydro = computeWaveHydrodynamics(weather, simTimeSec, v.speedKnots, headingDeg);
    waveHeightM = hydro.waveHeightM;
    altitudeM = waterCheck.water.surfaceElevM + 1.5 + hydro.heaveM;
    pitchDeg = hydro.wavePitchDeg;
    rollDeg = hydro.waveRollDeg;
  } else if (v.type === 'car' || v.type === 'bike') {
    altitudeM = (groundElevationM ?? routeAlt) + (v.type === 'bike' ? 1.5 : 2);
    leanDeg = v.type === 'bike' ? clamp(turnDelta * 0.85, -34, 34) : 0;
    rollDeg = v.type === 'bike' ? leanDeg : 0;
  } else if (v.type === 'balloon') {
    rollDeg = Number((Math.sin(simTimeSec * 0.7) * 2.4).toFixed(2));
    pitchDeg = Number((Math.cos(simTimeSec * 0.55) * 1.9).toFixed(2));
  } else {
    rollDeg = clamp(turnDelta * (v.type === 'fighter' ? 1.1 : 0.75), v.type === 'fighter' ? -52 : -28, v.type === 'fighter' ? 52 : 28);
    const altDiff = segEnd.altM - segStart.altM;
    pitchDeg =
      v.type === 'aeroplane' || v.type === 'fighter'
        ? clamp((altDiff / segDist) * 140, -18, 18)
        : -4;
  }

  const lastTrail = v.trail[v.trail.length - 1];
  const jumpedAcrossRoute =
    haversineMeters(v.lat, v.lng, lat, lng) > 350;
  const shouldAppendTrail =
    !lastTrail || haversineMeters(lastTrail[1], lastTrail[0], lat, lng) > 45;
  const trail = jumpedAcrossRoute
    ? [[lng, lat, altitudeM] as [number, number, number]]
    : shouldAppendTrail
      ? [...v.trail.slice(-28), [lng, lat, altitudeM] as [number, number, number]]
      : v.trail;

  const aglM = Math.max(0, altitudeM - (groundElevationM ?? 500));

  return {
    ...v,
    lat,
    lng,
    altitudeM,
    aglM,
    headingDeg,
    pitchDeg,
    rollDeg,
    leanDeg,
    waveHeightM,
    waterDepthM,
    waterBodyName,
    shorelineWarning,
    routeIndex: nextIndex,
    routeProgress: nextProgress,
    trail,
  };
}

export interface PilotPhysicsOptions {
  weather?: WeatherMode;
  onRoadMode?: boolean;
  simTimeSec?: number;
  hazeDensity?: number;
  skills?: PilotSkills;
  waypoints?: TerrainWaypoint[];
  windOverride?: { directionDeg: number; speedKnots: number } | null;
}

export function refuelAndCoolVehicle(v: TrackedVehicle): TrackedVehicle {
  return {
    ...v,
    fuelPct: 100,
    engineTempC: 68,
    engineFailed: false,
    engineFlameout: false,
    airframeDamagePct: 0,
    gearDamaged: false,
    crashed: false,
    crashReason: null,
    status: 'Refueled · Ready',
  };
}

export function recoverCrashedVehicle(
  v: TrackedVehicle,
  groundElevationM: number,
): TrackedVehicle {
  const isHeli = v.type === 'helicopter';
  const isFighter = v.type === 'fighter';
  const isBalloon = v.type === 'balloon';
  const isFixedWing = v.type === 'aeroplane' || isFighter;
  const safeAlt =
    isFixedWing
      ? Math.max(groundElevationM + (isFighter ? 620 : 420), v.altitudeM + 360)
      : isHeli || isBalloon
        ? Math.max(groundElevationM + 220, v.altitudeM + 140)
        : groundElevationM + 2;
  const cruiseKnots = isFighter ? 420 : v.type === 'aeroplane' ? 165 : isHeli ? 82 : isBalloon ? 12 : v.speedKnots;
  return {
    ...v,
    altitudeM: safeAlt,
    aglM: Math.max(0, safeAlt - groundElevationM),
    speedKnots: cruiseKnots,
    speedKmh: cruiseKnots * 1.852,
    pitchDeg: 0,
    rollDeg: 0,
    leanDeg: 0,
    throttle: isFighter ? 78 : v.type === 'aeroplane' ? 74 : isHeli ? 62 : isBalloon ? 50 : 45,
    verticalSpeedFpm: 0,
    rotorRpm: isHeli ? 100 : v.rotorRpm,
    burnerTempC: isBalloon ? 88 : 0,
    afterburnerActive: false,
    rwrLockPct: 0,
    windshearAlert: 'none',
    microburstActive: false,
    flaresRemaining: isFighter ? 12 : isFixedWing || isHeli ? 8 : isBalloon ? 4 : 0,
    gearLabel: isFighter ? 'MIL' : v.type === 'aeroplane' ? 'CRZ' : isHeli || isBalloon ? 'FLT' : v.gearLabel,
    landingGearState: isFixedWing || isHeli ? 'up' : v.landingGearState,
    landingGearTarget: isFixedWing || isHeli ? 'up' : v.landingGearTarget,
    landingGearProgress: isFixedWing || isHeli ? 0 : v.landingGearProgress,
    aoaDeg: isFixedWing ? 2.8 : 0,
    stallWarning: false,
    isStalling: false,
    terrainPullUp: false,
    icingLevel: 0,
    sensorEffectiveness: 1,
    fuelPct: Math.max(48, v.fuelPct),
    engineTempC: 68,
    engineFailed: false,
    engineFlameout: false,
    airframeDamagePct: 0,
    gearDamaged: false,
    gForce: 1.0,
    crashed: false,
    crashReason: null,
    status: 'Recovered · Safe Flight',
  };
}

/**
 * Pure 60fps pose interpolation + bounded dead-reckoning helper so the 3D vehicle
 * entity and camera track at the exact same refresh cadence with zero tick-rate jitter.
 */
export function stepInterpolatedVehiclePose(
  current: InterpolatedVehiclePose | null,
  target: TrackedVehicle,
  dtRenderSec: number,
  elapsedSinceSnapshotSec: number,
): InterpolatedVehiclePose {
  const dt = clamp(dtRenderSec, 0.001, 0.25);
  const leadSec = target.crashed ? 0 : clamp(elapsedSinceSnapshotSec, 0, 0.22);
  const speedMps = target.crashed ? 0 : Math.max(0, target.speedKnots * KNOTS_TO_MPS);

  let predictedLat = target.lat;
  let predictedLng = target.lng;
  let predictedAlt = target.altitudeM;

  if (leadSec > 0 && speedMps > 0.4) {
    const horizDist = speedMps * Math.cos((target.pitchDeg * Math.PI) / 180) * leadSec;
    if (horizDist > 0.01) {
      const p = destinationPoint(target.lat, target.lng, target.headingDeg, horizDist);
      predictedLat = p.lat;
      predictedLng = p.lng;
    }
    const vertMps = target.verticalSpeedFpm / (M_TO_FT * 60);
    predictedAlt = target.altitudeM + vertMps * leadSec;
  }

  if (!current) {
    return {
      lat: predictedLat,
      lng: predictedLng,
      altitudeM: predictedAlt,
      headingDeg: target.headingDeg,
      pitchDeg: target.pitchDeg,
      rollDeg: target.rollDeg,
      leanDeg: target.leanDeg,
      speedKnots: target.speedKnots,
      speedKmh: target.speedKmh,
    };
  }

  // If teleported/recovered across large distance, snap cleanly instead of flying across globe
  const jumpDist = haversineMeters(current.lat, current.lng, predictedLat, predictedLng);
  if (jumpDist > 260 || Math.abs(current.altitudeM - predictedAlt) > 160) {
    return {
      lat: predictedLat,
      lng: predictedLng,
      altitudeM: predictedAlt,
      headingDeg: target.headingDeg,
      pitchDeg: target.pitchDeg,
      rollDeg: target.rollDeg,
      leanDeg: target.leanDeg,
      speedKnots: target.speedKnots,
      speedKmh: target.speedKmh,
    };
  }

  const posBlend = 1 - Math.exp(-dt * 22);
  const attBlend = 1 - Math.exp(-dt * 15);
  const headingDelta = shortestAngleDeltaDeg(current.headingDeg, target.headingDeg);

  return {
    lat: current.lat + (predictedLat - current.lat) * posBlend,
    lng: current.lng + (predictedLng - current.lng) * posBlend,
    altitudeM: current.altitudeM + (predictedAlt - current.altitudeM) * posBlend,
    headingDeg: normalizeAngleDeg(current.headingDeg + headingDelta * attBlend),
    pitchDeg: current.pitchDeg + (target.pitchDeg - current.pitchDeg) * attBlend,
    rollDeg: current.rollDeg + (target.rollDeg - current.rollDeg) * attBlend,
    leanDeg: current.leanDeg + (target.leanDeg - current.leanDeg) * attBlend,
    speedKnots: current.speedKnots + (target.speedKnots - current.speedKnots) * attBlend,
    speedKmh: current.speedKmh + (target.speedKmh - current.speedKmh) * attBlend,
  };
}

export function stepPilotedVehicle(
  v: TrackedVehicle,
  input: PilotInput,
  dtSec: number,
  groundElevationM: number,
  options: PilotPhysicsOptions = {},
): TrackedVehicle {
  const dt = clamp(dtSec, 0.005, 0.65);
  const weather = options.weather ?? 'clear';
  const onRoadMode = options.onRoadMode ?? true;
  const simTimeSec = options.simTimeSec ?? 0;
  const hazeDensity = options.hazeDensity ?? 0.25;
  const stabilityLvl = options.skills?.advancedStability ?? 0;
  const efficiencyLvl = options.skills?.fuelEfficiency ?? 0;
  const hudLvl = options.skills?.enhancedHud ?? 0;
  const variant = getVariantSpec(v.variantId);
  const waypoints = options.waypoints ?? [];

  const rawHazards = evaluateWeatherHazards(
    v.lat,
    v.lng,
    v.altitudeM,
    Math.max(0, v.altitudeM - groundElevationM),
    weather,
    hazeDensity,
    simTimeSec,
    stabilityLvl,
    v.icingLevel,
    dt,
  );
  const hazards = options.windOverride
    ? {
        ...rawHazards,
        windDirectionDeg: options.windOverride.directionDeg,
        windSpeedKnots: options.windOverride.speedKnots,
      }
    : rawHazards;

  if (v.type === 'aeroplane' || v.type === 'fighter') {
    const isFighter = v.type === 'fighter';
    if (v.crashed) {
      return {
        ...v,
        speedKnots: 0,
        speedKmh: 0,
        throttle: 0,
        verticalSpeedFpm: 0,
        engineFailed: true,
        afterburnerActive: false,
        stallWarning: false,
        isStalling: false,
        terrainPullUp: false,
        gearLabel: 'CRASH',
        status: 'CRASHED · Terrain Impact',
      };
    }

    const gearBase = input.gearToggle ? toggleLandingGear(v) : v;
    const gear = stepLandingGear(gearBase.landingGearProgress, gearBase.landingGearTarget, dt);
    const flapsDeg = v.flapsDeg ?? 0;
    const airbrakeActive = Boolean(v.airbrakeActive);
    const reverserActive = Boolean(v.reverserActive);
    const trimDeg = clamp(v.trimDeg ?? 0, -8, 8);
    const apCmd = computeAutopilotCommands(v, input, waypoints, WORLD_AIRPORTS);

    let throttle = typeof input.analogThrottle === 'number' ? input.analogThrottle : v.throttle;
    if (input.throttleUp) throttle += (isFighter ? 46 : 35) * dt;
    if (input.throttleDown) throttle -= (isFighter ? 46 : 35) * dt;
    throttle = clamp(throttle, 10, 100);
    const effectiveThrottle = v.engineFailed || v.engineFlameout ? 6 : throttle;
    const afterburnerActive = isFighter && effectiveThrottle >= 88 && !v.engineFailed && !v.engineFlameout;

    const wasOnGround = v.aglM <= 2.35;

    let pitchDeg = v.pitchDeg;
    const pitchAuth = isFighter ? 48 : 32;
    if (input.pitchUp) pitchDeg += pitchAuth * dt;
    if (input.pitchDown) pitchDeg -= pitchAuth * dt;
    if (typeof input.analogPitch === 'number' && Math.abs(input.analogPitch) > 0.05) {
      pitchDeg += input.analogPitch * (isFighter ? 44 : 28) * dt;
    }
    if (apCmd.active) {
      const maxApPitchRate = isFighter ? 6 : 2.8;
      pitchDeg += clamp(apCmd.pitchCommand * maxApPitchRate, -maxApPitchRate, maxApPitchRate) * dt;
    } else if (
      !input.pitchUp &&
      !input.pitchDown &&
      Math.abs(input.analogPitch ?? 0) <= 0.05
    ) {
      // Auto-trim stabilizes toward trimDeg bias
      pitchDeg += (trimDeg - pitchDeg) * Math.min(1, (1.2 + stabilityLvl * 0.45) * dt);
    }
    if ((v.engineFailed || v.engineFlameout) && !input.pitchUp) {
      pitchDeg -= 3.2 * dt; // Gentle nose-down glide on engine loss
    }
    pitchDeg = clamp(pitchDeg, isFighter ? -58 : -34, isFighter ? 62 : 32);

    let rollDeg = v.rollDeg;
    const bankResponse = (isFighter ? 92 : 48) + stabilityLvl * 5;
    if (input.turnLeft) rollDeg -= bankResponse * dt;
    if (input.turnRight) rollDeg += bankResponse * dt;
    if (typeof input.analogRoll === 'number' && Math.abs(input.analogRoll) > 0.05) {
      rollDeg += input.analogRoll * bankResponse * dt;
    }
    if (apCmd.active) {
      // Scale autopilot bank cap with airspeed (~0.75G lateral turn load ≈ standard-rate 3°/s)
      const apSpeedMps = Math.max(45, v.speedKnots * KNOTS_TO_MPS);
      const maxTurnDegPerSec = isFighter
        ? 14
        : clamp(((0.75 * 9.81) / apSpeedMps) * (180 / Math.PI), 3.2, 8.0);
      const maxApBankDeg = clamp(
        maxTurnDegPerSec / (isFighter ? 1.05 : 0.72),
        5,
        isFighter ? 26 : 16,
      );
      const targetBankDeg = clamp(apCmd.turnCommand, -1, 1) * maxApBankDeg;
      rollDeg += (targetBankDeg - rollDeg) * Math.min(1, 2.8 * dt);
    } else if (
      !input.turnLeft &&
      !input.turnRight &&
      Math.abs(input.analogRoll ?? 0) <= 0.05
    ) {
      rollDeg *= Math.max(0, 1 - (2.6 + stabilityLvl * 0.65) * dt);
    }
    const maxBankDeg = isFighter ? 78 : 48;
    rollDeg = clamp(rollDeg + hazards.rollBumpDeg * dt * 2.2, -maxBankDeg, maxBankDeg);

    const icingDragMult = 1 - hazards.icingLevel * 0.2;
    const gearDragMult = 1 - gear.landingGearProgress * 0.12;
    const flapDragMult = 1 - (flapsDeg / 40) * 0.16;
    const brakeDragMult = airbrakeActive ? (isFighter ? 0.65 : 0.72) : 1.0;
    const maxVariantKnots = Math.round((isFighter ? 840 : 340) * variant.maxSpeedMult);

    const autoRolloutBrake =
      wasOnGround &&
      gear.landingGearState === 'down' &&
      throttle <= 48 &&
      !input.throttleUp &&
      !apCmd.active;
    const effectiveReverser = wasOnGround && reverserActive && v.speedKnots > 6;
    const rolloutBraking =
      wasOnGround && (input.brake || throttle < 28 || autoRolloutBrake || effectiveReverser);
    const baseTargetKnots = isFighter
      ? 110 + (effectiveThrottle / 100) * 690 * variant.maxSpeedMult * (afterburnerActive ? 1.18 : 1.0) - pitchDeg * 3.1
      : 52 + (effectiveThrottle / 100) * 265 * variant.maxSpeedMult - pitchDeg * 2.0;
    const targetKnots =
      rolloutBraking
        ? 0
        : baseTargetKnots * icingDragMult * gearDragMult * flapDragMult * brakeDragMult;
    const speedRate = wasOnGround
      ? computeRolloutDecelRate({
          brakeActive: input.brake,
          throttle,
          airbrakeActive,
          reverserActive: effectiveReverser,
          autoRolloutBrake,
        })
      : isFighter
        ? 1.85
        : 1.45;
    const speedKnots = clamp(
      v.speedKnots + (targetKnots - v.speedKnots) * Math.min(1, dt * speedRate),
      wasOnGround ? 0 : isFighter ? 95 : 48,
      maxVariantKnots,
    );
    const speedMps = speedKnots * KNOTS_TO_MPS;

    const pitchRateDegPerSec = (pitchDeg - v.pitchDeg) / Math.max(0.016, dt);
    const sys = stepVehicleSystems(
      { ...v, pitchDeg, rollDeg, speedKnots, afterburnerActive },
      dt,
      rollDeg * (isFighter ? 1.05 : 0.72) + hazards.yawBumpDeg,
      efficiencyLvl,
      hudLvl,
      pitchRateDegPerSec,
    );
    const stall = wasOnGround
      ? { aoaDeg: 0, stallSpeedKnots: isFighter ? 105 : 68, stallWarning: false, isStalling: false }
      : evaluateAircraftStall({
          speedKnots,
          pitchDeg,
          gForce: sys.gForce,
          icingLevel: hazards.icingLevel,
          landingGearProgress: gear.landingGearProgress,
          flapsDeg,
          stallSpeedOffsetKt: variant.stallSpeedOffsetKt + (isFighter ? 32 : 0),
          pitchUpActive: input.pitchUp,
        });

    // Aerodynamic stall break: nose drops & wing-rock buffet sets in when past critical AoA / Vs
    if (stall.isStalling) {
      pitchDeg = clamp(pitchDeg - 14 * dt, -28, 28);
      rollDeg = clamp(rollDeg + Math.sin(simTimeSec * 9.5) * 28 * dt, -maxBankDeg, maxBankDeg);
    }

    const turnRateDegPerSec = (wasOnGround ? rollDeg * 0.35 : rollDeg * (isFighter ? 1.08 : 0.72)) + hazards.yawBumpDeg;
    const headingDeg = normalizeAngleDeg(v.headingDeg + turnRateDegPerSec * dt);

    // Ground effect cushion below ~12m AGL + flap lift assist
    const groundEffectActive = !wasOnGround && v.aglM > 0.2 && v.aglM < 12 && speedKnots > 55;
    const groundEffectLiftMps = groundEffectActive ? (12 - v.aglM) * 0.22 : 0;
    const flapLiftBonus = 1 + (flapsDeg / 40) * 0.14;

    const downdraftMps = hazards.downdraftFpm / (M_TO_FT * 60);
    const stallSinkMps = stall.isStalling ? -8.5 : 0;
    const airbrakeSinkMps = airbrakeActive ? -2.8 : 0;
    const icingClimbMult = pitchDeg > 0 ? (1 - hazards.icingLevel * 0.14) * variant.climbMult : 1;
    const verticalMps =
      speedMps *
        Math.sin(((pitchDeg + hazards.rollBumpDeg * 0.12) * Math.PI) / 180) *
        icingClimbMult *
        flapLiftBonus +
      downdraftMps +
      stallSinkMps +
      airbrakeSinkMps +
      groundEffectLiftMps;
    const horizontalDist = speedMps * Math.cos((pitchDeg * Math.PI) / 180) * dt;
    let pos = destinationPoint(v.lat, v.lng, headingDeg, horizontalDist);

    // Subtle crosswind crab drift when airborne
    if (!wasOnGround && hazards.windSpeedKnots > 4) {
      const driftHeading = normalizeAngleDeg(hazards.windDirectionDeg + 180);
      const driftM = hazards.windSpeedKnots * KNOTS_TO_MPS * (isFighter ? 0.16 : 0.28) * dt;
      pos = destinationPoint(pos.lat, pos.lng, driftHeading, driftM);
    }

    const groundContactAlt = groundElevationM + 2.2;
    const rawAltitudeM = Math.min(isFighter ? 21500 : 18500, v.altitudeM + verticalMps * dt);
    const hitGround = rawAltitudeM <= groundContactAlt;
    const altitudeM = hitGround ? groundContactAlt : rawAltitudeM;
    const aglM = Math.max(0, altitudeM - groundElevationM);
    let verticalSpeedFpm = Math.round(verticalMps * M_TO_FT * 60);

    let crashed = false;
    let crashReason: string | null = null;
    let finalSpeedKnots = speedKnots;
    let finalThrottle = throttle;
    let finalPitchDeg = pitchDeg;
    let finalRollDeg = rollDeg;
    let finalEngineFailed = sys.engineFailed;
    let touchdownFpm: number | undefined;

    if (hitGround && !wasOnGround && verticalMps < -0.25) {
      touchdownFpm = verticalSpeedFpm;
      const gearUpFast = gear.landingGearState !== 'down' && speedKnots > 62;
      const hardSink = verticalSpeedFpm < (isFighter ? -1050 : -850);
      const steepDive = pitchDeg < -12;
      const wingStrike = Math.abs(rollDeg) > 26;

      if (gearUpFast || hardSink || steepDive || wingStrike) {
        crashed = true;
        crashReason = gearUpFast
          ? 'Gear-Up Belly Terrain Impact'
          : hardSink
            ? `Hard Sink-Rate Impact (${Math.abs(verticalSpeedFpm)} FPM)`
            : steepDive
              ? `Steep Nose-Down Terrain Impact (${pitchDeg.toFixed(0)}°)`
              : `Wing-Strike Bank Impact (${Math.abs(rollDeg).toFixed(0)}°)`;
        finalSpeedKnots = 0;
        finalThrottle = 0;
        finalPitchDeg = clamp(pitchDeg, -6, 6);
        finalRollDeg = clamp(rollDeg, -14, 14);
        finalEngineFailed = true;
        verticalSpeedFpm = 0;
      } else {
        // Safe flared gear-down touchdown rollout
        finalPitchDeg = Math.max(0, pitchDeg * 0.5);
        finalRollDeg = rollDeg * 0.4;
        verticalSpeedFpm = 0;
      }
    } else if (hitGround) {
      finalPitchDeg = Math.max(0, pitchDeg);
      finalRollDeg = clamp(rollDeg * 0.65, -8, 8);
      verticalSpeedFpm = Math.max(0, verticalSpeedFpm);
    }

    const damage = evaluateVehicleDamage(
      { ...v, gForce: sys.gForce, engineTempC: sys.engineTempC, icingLevel: hazards.icingLevel, throttle },
      dt,
      touchdownFpm,
    );

    const trail = appendTrailPoint(v.trail, pos.lng, pos.lat, altitudeM, isFighter ? 95 : 60);
    const safety = evaluateAirspaceSafety(
      v.type,
      pos.lat,
      pos.lng,
      altitudeM,
      aglM,
      verticalSpeedFpm,
      groundElevationM,
    );

    const status = crashed
      ? 'CRASHED · Terrain Impact'
      : stall.isStalling
        ? 'STALL · Nose Down!'
        : damage.engineFlameout || finalEngineFailed
          ? 'Engine Out · Glide'
          : afterburnerActive
            ? 'AFTERBURNER · SUPERSONIC CAP'
            : apCmd.active
              ? apCmd.navTargetLabel
                ? `AP NAV · ${apCmd.navTargetLabel}`
                : 'Autopilot Active'
              : hitGround
                ? effectiveReverser
                  ? 'REVERSE THRUST · Rollout'
                  : 'Runway Rollout'
                : isFighter
                  ? 'Tactical Jet Flight'
                  : 'Manual Flight';

    const nextReverserActive = hitGround && finalSpeedKnots > 6 && effectiveReverser;

    return {
      ...v,
      lat: pos.lat,
      lng: pos.lng,
      altitudeM,
      aglM,
      speedKnots: finalSpeedKnots,
      speedKmh: finalSpeedKnots * 1.852,
      headingDeg,
      pitchDeg: finalPitchDeg,
      rollDeg: finalRollDeg,
      throttle: finalThrottle,
      verticalSpeedFpm,
      gearLabel: crashed
        ? 'CRASH'
        : nextReverserActive
          ? 'REV'
          : gear.landingGearState === 'transitioning'
            ? 'GEAR TR'
            : gear.landingGearState === 'down'
              ? 'GEAR DN'
              : afterburnerActive
                ? 'A/B MAX'
                : aglM < 180
                  ? 'APP'
                  : isFighter
                    ? 'MIL'
                    : 'CRZ',
      landingGearState: gear.landingGearState,
      landingGearTarget: gearBase.landingGearTarget,
      landingGearProgress: gear.landingGearProgress,
      flapsDeg,
      airbrakeActive,
      reverserActive: nextReverserActive,
      autopilot:
        hitGround && v.autopilot?.approachMode
          ? { ...v.autopilot, approachMode: false, enabled: false }
          : v.autopilot,
      afterburnerActive,
      flaresRemaining: v.flaresRemaining ?? (isFighter ? 12 : 8),
      trimDeg,
      aoaDeg: stall.aoaDeg,
      stallSpeedKnots: stall.stallSpeedKnots,
      stallWarning: crashed ? false : stall.stallWarning,
      isStalling: crashed ? false : stall.isStalling,
      groundEffectActive,
      airframeDamagePct: damage.airframeDamagePct,
      gearDamaged: damage.gearDamaged,
      engineFlameout: damage.engineFlameout,
      fuelPct: sys.fuelPct,
      engineTempC: sys.engineTempC,
      engineFailed: finalEngineFailed || damage.engineFlameout,
      gForce: crashed ? 4.8 : sys.gForce,
      verticalG: crashed ? 4.8 : sys.verticalG,
      lateralG: crashed ? 0 : sys.lateralG,
      turbulenceIntensity: hazards.turbulenceIntensity,
      gustCrosswindKnots: hazards.gustCrosswindKnots,
      windDirectionDeg: hazards.windDirectionDeg,
      windSpeedKnots: hazards.windSpeedKnots,
      downdraftFpm: hazards.downdraftFpm,
      windshearAlert: hazards.windshearAlert,
      microburstActive: hazards.microburstActive,
      ifrRestricted: hazards.ifrRestricted,
      icingLevel: hazards.icingLevel,
      outsideAirTempC: hazards.outsideAirTempC,
      sensorEffectiveness: hazards.sensorEffectiveness,
      terrainPullUp:
        crashed || hitGround
          ? false
          : safety.terrainPullUp &&
            !isStabilizedIlsApproach(
              {
                type: v.type,
                lat: pos.lat,
                lng: pos.lng,
                altitudeM,
                aglM,
                headingDeg,
                verticalSpeedFpm,
                landingGearState: gear.landingGearState,
              },
              WORLD_AIRPORTS,
              14_000,
            ).active,
      geofenceBreach: safety.geofenceBreach,
      geofenceZoneName: safety.geofenceZoneName,
      geofenceProximity: safety.geofenceProximity,
      geofenceClassification: safety.geofenceClassification,
      crashed,
      crashReason,
      trail,
      status,
    };
  }

  if (v.type === 'balloon') {
    if (v.crashed) {
      return {
        ...v,
        speedKnots: 0,
        speedKmh: 0,
        throttle: 0,
        verticalSpeedFpm: 0,
        burnerTempC: 35,
        terrainPullUp: false,
        gearLabel: 'LAND',
        status: 'Grounded · Envelope Deflated',
      };
    }

    let throttle = typeof input.analogThrottle === 'number' ? input.analogThrottle : v.throttle;
    if (input.throttleUp || input.ascend) throttle += 42 * dt;
    if (input.throttleDown || input.descend) throttle -= 42 * dt;
    if (input.brake) throttle += (48 - throttle) * Math.min(1, dt * 4);
    throttle = clamp(throttle, 0, 100);

    const burnerActive =
      !v.engineFailed &&
      (input.throttleUp || input.pitchUp || input.ascend || throttle >= 62);
    const targetBurnerC = v.engineFailed
      ? 40
      : burnerActive
        ? 98 + (throttle / 100) * 38
        : input.descend || input.pitchDown || throttle < 38
          ? 52 + (throttle / 100) * 28
          : 82 + (throttle / 100) * 12;
    const prevBurnerC = v.burnerTempC ?? 88;
    const burnerTempC = Number(
      clamp(prevBurnerC + (targetBurnerC - prevBurnerC) * Math.min(1, dt * 1.45), 35, 142).toFixed(1),
    );

    let yawRate = hazards.yawBumpDeg * 0.6;
    if (input.turnLeft) yawRate -= 28;
    if (input.turnRight) yawRate += 28;
    if (typeof input.analogRoll === 'number' && Math.abs(input.analogRoll) > 0.06) {
      yawRate += input.analogRoll * 28;
    }
    const headingDeg = normalizeAngleDeg(v.headingDeg + yawRate * dt);

    // Buoyancy vertical velocity + ambient meteorological wind drift + gentle directional steer breeze
    const downdraftMps = hazards.downdraftFpm / (M_TO_FT * 60);
    const buoyancyMps = clamp((burnerTempC - 84) * 0.145 * variant.climbMult, -5.2, 6.8);
    const verticalMps = buoyancyMps + downdraftMps * 0.72;

    const windDriftHeading = normalizeAngleDeg(hazards.windDirectionDeg + 180);
    const windSpeedMps = Math.max(2.5, hazards.windSpeedKnots * KNOTS_TO_MPS * 0.85);
    const pilotSteerMps =
      (input.pitchUp ? 5.5 : input.pitchDown ? -3.5 : 4.2) * variant.maxSpeedMult;
    const windRad = (windDriftHeading * Math.PI) / 180;
    const hdgRad = (headingDeg * Math.PI) / 180;
    const northMps = Math.cos(windRad) * windSpeedMps + Math.cos(hdgRad) * pilotSteerMps;
    const eastMps = Math.sin(windRad) * windSpeedMps + Math.sin(hdgRad) * pilotSteerMps;
    const speedMps = Math.hypot(northMps, eastMps);
    const trackDeg = normalizeAngleDeg((Math.atan2(eastMps, northMps) * 180) / Math.PI);
    const speedKnots = Number((speedMps * MPS_TO_KNOTS).toFixed(1));

    const pos = destinationPoint(v.lat, v.lng, trackDeg, speedMps * dt);
    const groundContactAlt = groundElevationM + 2.0;
    const rawAltitudeM = Math.min(7200, v.altitudeM + verticalMps * dt);
    const hitGround = rawAltitudeM <= groundContactAlt;
    const altitudeM = hitGround ? groundContactAlt : rawAltitudeM;
    const aglM = Math.max(0, altitudeM - groundElevationM);
    const verticalSpeedFpm = hitGround && verticalMps < 0 ? 0 : Math.round(verticalMps * M_TO_FT * 60);

    const pitchDeg = Number(
      clamp(Math.cos(simTimeSec * 0.75) * 1.8 + hazards.rollBumpDeg * 0.18, -7, 7).toFixed(2),
    );
    const rollDeg = Number(
      clamp(Math.sin(simTimeSec * 0.9) * 2.1 + hazards.rollBumpDeg * 0.25, -8, 8).toFixed(2),
    );

    const sys = stepVehicleSystems(v, dt, yawRate, efficiencyLvl, hudLvl);
    const trail = appendTrailPoint(v.trail, pos.lng, pos.lat, altitudeM, 24);
    const safety = evaluateAirspaceSafety(
      v.type,
      pos.lat,
      pos.lng,
      altitudeM,
      aglM,
      verticalSpeedFpm,
      groundElevationM,
    );

    return {
      ...v,
      lat: pos.lat,
      lng: pos.lng,
      altitudeM,
      aglM,
      speedKnots,
      speedKmh: speedKnots * 1.852,
      headingDeg,
      pitchDeg,
      rollDeg,
      throttle,
      verticalSpeedFpm,
      burnerTempC,
      afterburnerActive: false,
      flaresRemaining: v.flaresRemaining ?? 4,
      gearLabel: hitGround ? 'GND' : burnerActive ? 'BURN' : 'FLT',
      stallWarning: false,
      isStalling: false,
      fuelPct: sys.fuelPct,
      engineTempC: sys.engineTempC,
      engineFailed: sys.engineFailed,
      gForce: sys.gForce,
      verticalG: sys.verticalG,
      lateralG: sys.lateralG,
      turbulenceIntensity: hazards.turbulenceIntensity,
      gustCrosswindKnots: hazards.gustCrosswindKnots,
      windDirectionDeg: hazards.windDirectionDeg,
      windSpeedKnots: hazards.windSpeedKnots,
      downdraftFpm: hazards.downdraftFpm,
      windshearAlert: hazards.windshearAlert,
      microburstActive: hazards.microburstActive,
      ifrRestricted: hazards.ifrRestricted,
      icingLevel: hazards.icingLevel,
      outsideAirTempC: hazards.outsideAirTempC,
      sensorEffectiveness: hazards.sensorEffectiveness,
      terrainPullUp: hitGround ? false : safety.terrainPullUp,
      geofenceBreach: safety.geofenceBreach,
      geofenceZoneName: safety.geofenceZoneName,
      geofenceProximity: safety.geofenceProximity,
      geofenceClassification: safety.geofenceClassification,
      crashed: false,
      crashReason: null,
      trail,
      status: hitGround
        ? 'Tethered Touchdown'
        : burnerActive
          ? `Burner Climb · ${Math.round(burnerTempC)}°C`
          : 'Thermal Free Float',
    };
  }

  if (v.type === 'helicopter') {
    if (v.crashed) {
      return {
        ...v,
        speedKnots: 0,
        speedKmh: 0,
        throttle: 0,
        verticalSpeedFpm: 0,
        rotorRpm: 0,
        engineFailed: true,
        terrainPullUp: false,
        gearLabel: 'CRASH',
        status: 'CRASHED · Terrain Impact',
      };
    }

    const gearBase = input.gearToggle ? toggleLandingGear(v) : v;
    const gear = stepLandingGear(gearBase.landingGearProgress, gearBase.landingGearTarget, dt);
    const apCmd = computeAutopilotCommands(v, input, waypoints);

    let throttle = typeof input.analogThrottle === 'number' ? input.analogThrottle : v.throttle;
    if (input.throttleUp) throttle += 42 * dt;
    if (input.throttleDown) throttle -= 44 * dt;
    if (input.brake) throttle -= 56 * dt;
    if (input.hoverLock) throttle = throttle + (46 - throttle) * Math.min(1, dt * 4.5);
    throttle = clamp(throttle, 0, 100);
    const effectiveThrottle = v.engineFailed ? 10 : throttle;

    const wasOnGround = v.aglM <= 1.65;

    let yawRate = hazards.yawBumpDeg * 1.3;
    if (input.turnLeft) yawRate -= 48;
    if (input.turnRight) yawRate += 48;
    if (typeof input.analogRoll === 'number' && Math.abs(input.analogRoll) > 0.05) {
      yawRate += input.analogRoll * 48;
    }
    if (apCmd.active) yawRate += apCmd.turnCommand * 38;
    const headingDeg = normalizeAngleDeg(v.headingDeg + yawRate * dt);

    // Authentic cyclic attitude: accelerating pitches nose down cleanly; flaring/hovering lifts nose up
    const desiredCruisePitch =
      input.hoverLock || input.brake
        ? clamp(v.speedKnots * 0.16, 0, 11)
        : input.throttleUp
          ? -clamp(4 + (throttle / 100) * 8, 4, 13)
          : input.throttleDown
            ? clamp(4.5 + Math.min(6, v.speedKnots * 0.06), 3, 11)
            : -clamp((throttle - 35) * 0.12, -3, 8);

    let pitchDeg = v.pitchDeg;
    if (input.pitchUp) pitchDeg += 22 * dt;
    if (input.pitchDown) pitchDeg -= 22 * dt;
    if (typeof input.analogPitch === 'number' && Math.abs(input.analogPitch) > 0.05) {
      pitchDeg -= input.analogPitch * 22 * dt;
    }
    if (!input.pitchUp && !input.pitchDown && Math.abs(input.analogPitch ?? 0) <= 0.05) {
      pitchDeg += (desiredCruisePitch - pitchDeg) * Math.min(1, (2.6 + stabilityLvl * 0.5) * dt);
    }
    pitchDeg = clamp(pitchDeg, -18, 16);

    const icingDragMult = 1 - hazards.icingLevel * 0.18;
    const maxHeliKnots = Math.round(168 * variant.maxSpeedMult);
    const targetKnots =
      input.hoverLock || input.brake
        ? 0
        : clamp(
            ((effectiveThrottle / 100) * 148 * variant.maxSpeedMult - pitchDeg * 3.1) *
              icingDragMult,
            0,
            maxHeliKnots,
          );
    const speedKnots = clamp(
      v.speedKnots + (targetKnots - v.speedKnots) * Math.min(1, dt * (input.hoverLock || input.brake ? 2.8 : 2.2)),
      0,
      maxHeliKnots,
    );
    const speedMps = speedKnots * KNOTS_TO_MPS;

    // Helicopter aerodynamic regimes:
    // 1. Effective Translational Lift (ETL): 16+ kt clean inflow boosts rotor lift
    // 2. In-Ground Effect (IGE): <= 15m AGL air cushion buoys hover & softens touchdown sink
    // 3. Vortex Ring State (VRS): <22 kt forward + high descent >4.3 m/s (-850 FPM) above IGE causes settling buffet
    const etlActive = !wasOnGround && speedKnots >= 16;
    const etlLiftBonusMps = etlActive ? clamp((speedKnots - 14) / 14, 0, 1) * 1.45 * variant.climbMult : 0;
    const groundEffectActive = !wasOnGround && v.aglM > 0.2 && v.aglM <= 15 && speedKnots < 42;
    const igeCushionMps = groundEffectActive ? ((15 - v.aglM) / 15) * 2.35 : 0;
    const vrsWarning =
      !wasOnGround &&
      v.aglM > 15 &&
      speedKnots < 22 &&
      v.verticalSpeedFpm < -820;

    const vrsBuffetRoll = vrsWarning ? Math.sin(simTimeSec * 15.5) * 2.6 : 0;
    const rollDeg = clamp(yawRate * 0.36 + hazards.rollBumpDeg * 0.45 + vrsBuffetRoll, -20, 20);

    const downdraftMps = hazards.downdraftFpm / (M_TO_FT * 60);
    let verticalMps = downdraftMps * 0.85;
    if (v.engineFailed) {
      // Autorotation glide flares slightly when cyclic pitch/flare is pulled
      verticalMps = speedKnots > 35 && pitchDeg > 4 ? -4.8 : -7.4;
    } else {
      if (input.ascend) verticalMps += (11.8 + etlLiftBonusMps * 0.8) * variant.climbMult;
      if (input.descend) verticalMps -= 11.4 * variant.climbMult;
      if (apCmd.active) verticalMps += apCmd.pitchCommand * 9.5;
      if (input.hoverLock && !input.ascend && !input.descend) verticalMps = downdraftMps * 0.28;
      if (groundEffectActive && !input.descend && verticalMps < 0) {
        verticalMps = verticalMps * 0.62 + igeCushionMps * 0.45;
      } else if (groundEffectActive && input.ascend) {
        verticalMps += igeCushionMps * 0.35;
      }
      if (vrsWarning) {
        verticalMps -= 1.4; // Settling-with-power extra sink until pilot accelerates out
      }
    }

    let pos = destinationPoint(v.lat, v.lng, headingDeg, speedMps * dt);
    if (!wasOnGround && hazards.windSpeedKnots > 4) {
      const driftHeading = normalizeAngleDeg(hazards.windDirectionDeg + 180);
      const driftWeight = input.hoverLock ? 0.05 : 0.22;
      pos = destinationPoint(
        pos.lat,
        pos.lng,
        driftHeading,
        hazards.windSpeedKnots * KNOTS_TO_MPS * driftWeight * dt,
      );
    }

    const groundContactAlt = groundElevationM + 1.5;
    const rawAltitudeM = Math.min(6800, v.altitudeM + verticalMps * dt);
    const hitGround = rawAltitudeM <= groundContactAlt;
    const altitudeM = hitGround ? groundContactAlt : rawAltitudeM;
    const aglM = Math.max(0, altitudeM - groundElevationM);
    let verticalSpeedFpm = Math.round(verticalMps * M_TO_FT * 60);

    let crashed = false;
    let crashReason: string | null = null;
    let finalSpeedKnots = speedKnots;
    let finalThrottle = throttle;
    let finalPitchDeg = pitchDeg;
    let finalRollDeg = rollDeg;
    let finalEngineFailed = false;

    const sys = stepVehicleSystems(v, dt, yawRate, efficiencyLvl, hudLvl);
    finalEngineFailed = sys.engineFailed;

    if (hitGround && !wasOnGround && verticalMps < -0.35) {
      const hardSlam = verticalSpeedFpm < -680;
      const steepTilt = Math.abs(rollDeg) > 17 || Math.abs(pitchDeg) > 16;
      const fastGearUp = gear.landingGearState !== 'down' && speedKnots > 42;

      if (hardSlam || steepTilt || fastGearUp) {
        crashed = true;
        crashReason = fastGearUp
          ? 'High-Speed Rotor Terrain Strike'
          : hardSlam
            ? `Hard Vertical Impact (${Math.abs(verticalSpeedFpm)} FPM)`
            : 'Excessive Tilt Rotor Strike';
        finalSpeedKnots = 0;
        finalThrottle = 0;
        finalPitchDeg = 0;
        finalRollDeg = clamp(rollDeg, -10, 10);
        finalEngineFailed = true;
        verticalSpeedFpm = 0;
      } else {
        // IGE cushioned landing settles skids/wheels smoothly
        finalSpeedKnots = speedKnots * 0.55;
        finalPitchDeg = 0;
        finalRollDeg = 0;
        verticalSpeedFpm = 0;
      }
    } else if (hitGround) {
      finalPitchDeg = 0;
      finalRollDeg = 0;
      verticalSpeedFpm = Math.max(0, verticalSpeedFpm);
    }

    const collectivePct = crashed
      ? 0
      : clamp(
          Math.round(
            48 +
              (verticalMps / 12) * 34 +
              (finalThrottle / 100) * 18 -
              (etlActive ? 6 : 0) -
              (groundEffectActive ? 5 : 0),
          ),
          12,
          100,
        );
    const rotorRpm = crashed
      ? 0
      : finalEngineFailed
        ? 68
        : clamp(96 + finalThrottle * 0.08 + Math.abs(verticalMps) * 0.4, 92, 105);
    const trail = appendTrailPoint(v.trail, pos.lng, pos.lat, altitudeM, 35);
    const safety = evaluateAirspaceSafety(
      v.type,
      pos.lat,
      pos.lng,
      altitudeM,
      aglM,
      verticalSpeedFpm,
      groundElevationM,
    );

    return {
      ...v,
      lat: pos.lat,
      lng: pos.lng,
      altitudeM,
      aglM,
      speedKnots: finalSpeedKnots,
      speedKmh: finalSpeedKnots * 1.852,
      headingDeg,
      pitchDeg: finalPitchDeg,
      rollDeg: finalRollDeg,
      throttle: finalThrottle,
      verticalSpeedFpm,
      rotorRpm,
      collectivePct,
      groundEffectActive,
      etlActive,
      vrsWarning,
      gearLabel: crashed ? 'CRASH' : finalSpeedKnots < 6 ? 'HVR' : etlActive ? 'ETL' : 'FLT',
      landingGearState: gear.landingGearState,
      landingGearTarget: gearBase.landingGearTarget,
      landingGearProgress: gear.landingGearProgress,
      aoaDeg: 0,
      stallSpeedKnots: 0,
      stallWarning: false,
      isStalling: false,
      fuelPct: sys.fuelPct,
      engineTempC: sys.engineTempC,
      engineFailed: finalEngineFailed,
      gForce: crashed ? 4.4 : sys.gForce,
      verticalG: crashed ? 4.4 : sys.verticalG,
      lateralG: crashed ? 0 : sys.lateralG,
      turbulenceIntensity: hazards.turbulenceIntensity,
      gustCrosswindKnots: hazards.gustCrosswindKnots,
      windDirectionDeg: hazards.windDirectionDeg,
      windSpeedKnots: hazards.windSpeedKnots,
      downdraftFpm: hazards.downdraftFpm,
      windshearAlert: hazards.windshearAlert,
      microburstActive: hazards.microburstActive,
      flaresRemaining: v.flaresRemaining ?? 8,
      ifrRestricted: hazards.ifrRestricted,
      icingLevel: hazards.icingLevel,
      outsideAirTempC: hazards.outsideAirTempC,
      sensorEffectiveness: hazards.sensorEffectiveness,
      terrainPullUp:
        crashed || hitGround
          ? false
          : safety.terrainPullUp &&
            !isStabilizedIlsApproach(
              {
                type: v.type,
                lat: pos.lat,
                lng: pos.lng,
                altitudeM,
                aglM,
                headingDeg,
                verticalSpeedFpm,
                landingGearState: gear.landingGearState,
              },
              WORLD_AIRPORTS,
              14_000,
            ).active,
      geofenceBreach: safety.geofenceBreach,
      geofenceZoneName: safety.geofenceZoneName,
      geofenceProximity: safety.geofenceProximity,
      geofenceClassification: safety.geofenceClassification,
      crashed,
      crashReason,
      trail,
      status: crashed
        ? 'CRASHED · Terrain Impact'
        : vrsWarning
          ? 'VRS SINK · Add Fwd Speed'
          : finalEngineFailed
            ? 'Autorotation Descent'
            : groundEffectActive && finalSpeedKnots < 18
              ? 'IGE Cushion Hover'
              : etlActive
                ? 'ETL Cruise'
                : finalSpeedKnots < 6
                  ? 'Hover Hold'
                  : 'Manual Rotary',
    };
  }

  if (v.type === 'boat') {
    // Hydrodynamic boat physics strictly restricted to real water polygons
    let throttle = typeof input.analogThrottle === 'number' ? input.analogThrottle : v.throttle;
    if (input.throttleUp || input.pitchUp) throttle += 34 * dt;
    if (input.throttleDown || input.pitchDown) throttle -= 38 * dt;
    if (input.brake) throttle -= 65 * dt;
    throttle = clamp(throttle, 0, 100);
    const effectiveThrottle = v.engineFailed ? 0 : throttle;

    let rudderDeg = v.rudderDeg;
    if (input.turnLeft) rudderDeg -= 62 * dt;
    if (input.turnRight) rudderDeg += 62 * dt;
    if (typeof input.analogRoll === 'number' && Math.abs(input.analogRoll) > 0.05) {
      rudderDeg += input.analogRoll * 62 * dt;
    }
    if (!input.turnLeft && !input.turnRight && Math.abs(input.analogRoll ?? 0) <= 0.05) {
      rudderDeg *= Math.max(0, 1 - 3.6 * dt);
    }
    rudderDeg = clamp(rudderDeg, -35, 35);

    const waveDragFactor = weather === 'storm' ? 0.84 : weather === 'rain' ? 0.92 : 1.0;
    const maxBoatKnots = Math.round(50 * variant.maxSpeedMult);
    const thrustAccel = (effectiveThrottle / 100) * 14.5 * variant.maxSpeedMult * waveDragFactor;
    const hullDrag = 0.0058 * variant.dragMult * v.speedKnots * v.speedKnots + (input.brake ? 9.5 : 0.45);
    let speedKnots = clamp(v.speedKnots + (thrustAccel - hullDrag) * dt, 0, maxBoatKnots);

    const flowAuthority = 0.28 + (speedKnots / Math.max(30, maxBoatKnots)) * 0.98;
    const turnRate = rudderDeg * flowAuthority;
    let headingDeg = normalizeAngleDeg(v.headingDeg + turnRate * dt);

    const speedMps = speedKnots * KNOTS_TO_MPS;
    const proposed = destinationPoint(v.lat, v.lng, headingDeg, speedMps * dt);

    const clamped = clampToWaterBody(proposed.lat, proposed.lng, v.regionId);
    if (clamped.hitShoreline) {
      speedKnots *= 0.88;
      const toSafeHeading = computeBearingDeg(proposed.lat, proposed.lng, clamped.lat, clamped.lng);
      const deflect = shortestAngleDeltaDeg(headingDeg, toSafeHeading);
      headingDeg = normalizeAngleDeg(headingDeg + deflect * 0.35);
    }

    const hydro = computeWaveHydrodynamics(weather, simTimeSec, speedKnots, headingDeg);
    const planingTrim = speedKnots > 14 ? clamp((speedKnots - 14) * 0.16, 0, 4.8) : 0;
    const chopDamping = speedKnots > 22 ? 0.82 : 1.0;
    const altitudeM = clamped.water.surfaceElevM + 1.5 + hydro.heaveM * chopDamping + (speedKnots > 22 ? 0.35 : 0);
    const targetRoll = clamp(hydro.waveRollDeg * chopDamping - rudderDeg * 0.28, -19, 19);
    const rollDeg = v.rollDeg + (targetRoll - v.rollDeg) * Math.min(1, dt * 6.5);
    const targetPitch = clamp(hydro.wavePitchDeg * chopDamping + planingTrim + (input.throttleUp ? 1.4 : 0), -12, 12);
    const pitchDeg = v.pitchDeg + (targetPitch - v.pitchDeg) * Math.min(1, dt * 6.0);

    const trail = appendTrailPoint(v.trail, clamped.lng, clamped.lat, altitudeM, 18);
    const sys = stepVehicleSystems(v, dt, turnRate, efficiencyLvl, hudLvl);
    const safety = evaluateAirspaceSafety(
      v.type,
      clamped.lat,
      clamped.lng,
      altitudeM,
      0,
      0,
      groundElevationM,
    );

    return {
      ...v,
      lat: clamped.lat,
      lng: clamped.lng,
      altitudeM,
      aglM: 0,
      speedKnots,
      speedKmh: speedKnots * 1.852,
      headingDeg,
      pitchDeg,
      rollDeg,
      throttle,
      rudderDeg,
      waveHeightM: hydro.waveHeightM,
      waterDepthM: clamped.depthM,
      waterBodyName: clamped.water.name,
      shorelineWarning: clamped.hitShoreline,
      verticalSpeedFpm: 0,
      gearLabel: speedKnots < 1.5 ? 'IDL' : speedKnots > 22 ? 'PLN' : 'FWD',
      fuelPct: sys.fuelPct,
      engineTempC: sys.engineTempC,
      engineFailed: sys.engineFailed,
      gForce: sys.gForce,
      verticalG: sys.verticalG,
      lateralG: sys.lateralG,
      turbulenceIntensity: Number((hazards.turbulenceIntensity * 0.5).toFixed(2)),
      gustCrosswindKnots: hazards.gustCrosswindKnots,
      windDirectionDeg: hazards.windDirectionDeg,
      windSpeedKnots: hazards.windSpeedKnots,
      downdraftFpm: 0,
      ifrRestricted: hazards.ifrRestricted,
      icingLevel: 0,
      outsideAirTempC: hazards.outsideAirTempC,
      sensorEffectiveness: 1,
      terrainPullUp: false,
      geofenceBreach: safety.geofenceBreach,
      geofenceZoneName: safety.geofenceZoneName,
      geofenceProximity: safety.geofenceProximity,
      geofenceClassification: safety.geofenceClassification,
      trail,
      status: sys.engineFailed
        ? 'Engine Cut · Adrift'
        : clamped.hitShoreline
          ? 'Shoreline Deflect'
          : 'On Water',
    };
  }

  // Real Car & Bike Physics with On-Road Mode & ABS Braking!
  const isBike = v.type === 'bike';
  let throttle = typeof input.analogThrottle === 'number' ? input.analogThrottle : v.throttle;
  if (input.throttleUp || input.pitchUp) throttle += (isBike ? 58 : 48) * dt;
  if (input.throttleDown || input.pitchDown) throttle -= 46 * dt;
  if (input.brake) throttle -= (isBike ? 115 : 95) * dt;
  throttle = clamp(throttle, 0, 100);
  const effectiveThrottle = v.engineFailed ? 0 : throttle;

  const gripFactor = weather === 'snow' ? 0.82 : weather === 'rain' || weather === 'storm' ? 0.91 : 1.0;
  const maxSpeedKmh = (isBike ? 245 : 195) * variant.maxSpeedMult * gripFactor;
  const accelRate = (isBike ? 3.2 : 2.1) * variant.climbMult;
  const absActive = Boolean(input.brake && v.speedKmh > 18 && gripFactor < 1.0);
  const absPulse = absActive ? 0.84 + 0.16 * Math.sin(simTimeSec * 28) : 1.0;
  const brakeRate = (isBike ? 5.2 : 4.5) * gripFactor * absPulse;

  const targetKmh = input.brake ? 0 : (effectiveThrottle / 100) * maxSpeedKmh;
  const speedKmh = clamp(
    v.speedKmh + (targetKmh - v.speedKmh) * Math.min(1, dt * (input.brake ? brakeRate : accelRate)),
    0,
    maxSpeedKmh,
  );
  const speedMps = speedKmh * KMH_TO_MPS;
  const speedKnots = speedMps * MPS_TO_KNOTS;

  let steer = 0;
  if (input.turnLeft) steer = -1;
  if (input.turnRight) steer = 1;
  if (typeof input.analogRoll === 'number' && Math.abs(input.analogRoll) > 0.08) {
    steer = clamp(input.analogRoll, -1, 1);
  }

  let nextLat = v.lat;
  let nextLng = v.lng;
  let headingDeg = v.headingDeg;
  let laneOffsetM = v.laneOffsetM;
  let roadName = v.roadName;
  let turnRate = 0;

  if (onRoadMode) {
    if (speedKmh > 1.5) {
      laneOffsetM = clamp(laneOffsetM + steer * 5.2 * dt, -5.8, 5.8);
    }
    const forwardPos = destinationPoint(v.lat, v.lng, v.headingDeg, speedMps * dt);
    const snapped = snapToNearestRoad(
      forwardPos.lat,
      forwardPos.lng,
      v.headingDeg,
      laneOffsetM,
      v.regionId,
    );
    nextLat = snapped.lat;
    nextLng = snapped.lng;
    roadName = snapped.roadName;
    const alignDelta = shortestAngleDeltaDeg(v.headingDeg, snapped.roadHeadingDeg);
    turnRate = alignDelta * 4;
    headingDeg = normalizeAngleDeg(v.headingDeg + alignDelta * Math.min(1, dt * 6.5));
  } else {
    turnRate = speedKmh > 2 ? steer * clamp((isBike ? 68 : 56) - speedKmh * 0.13, 22, 68) : 0;
    headingDeg = normalizeAngleDeg(v.headingDeg + turnRate * dt);
    const pos = destinationPoint(v.lat, v.lng, headingDeg, speedMps * dt);
    nextLat = pos.lat;
    nextLng = pos.lng;
    roadName = 'Off-Road Free Roam';
  }

  const targetLean = isBike
    ? clamp(steer * Math.min(38, 12 + speedKmh * 0.16), -38, 38)
    : clamp(-steer * Math.min(5, speedKmh * 0.03), -5, 5);
  const leanDeg = v.leanDeg + (targetLean - v.leanDeg) * Math.min(1, dt * 7.5);

  const prevElev = v.altitudeM - (isBike ? 1.5 : 2);
  const nextElev = groundElevationM;
  const horizStep = Math.max(0.5, speedMps * dt);
  const gradePct = speedKmh > 2 ? clamp(((nextElev - prevElev) / horizStep) * 100, -18, 18) : 0;

  const gearBounds = isBike ? [1, 42, 78, 118, 158, 198] : [1, 24, 48, 78, 112, 148];
  let gearNum = 0;
  if (speedKmh >= gearBounds[0]) {
    gearNum = 1;
    for (let g = 1; g < gearBounds.length; g++) {
      if (speedKmh >= gearBounds[g]) gearNum = g + 1;
    }
  }
  const gearLabel =
    gearNum === 0 ? (isBike ? 'N' : 'P') : isBike ? `${gearNum}` : `D${gearNum}`;
  const gearTop = gearBounds[Math.min(gearNum, gearBounds.length - 1)] || maxSpeedKmh;
  const gearRatio = gearNum === 0 ? 0 : clamp(speedKmh / Math.max(25, gearTop), 0.25, 1.0);
  const engineRpm = Math.round(
    isBike ? 1400 + gearRatio * 9800 + (input.throttleUp ? 600 : 0) : 850 + gearRatio * 5400,
  );

  const targetAccelPitch = input.brake
    ? (isBike ? -5.2 : -2.9)
    : input.throttleUp
      ? (isBike ? 4.2 : 1.9)
      : 0;
  const targetPitch = clamp(gradePct * 0.45 + targetAccelPitch, -14, 14);
  const pitchDeg = v.pitchDeg + (targetPitch - v.pitchDeg) * Math.min(1, dt * 8.5);

  const altM = nextElev + (isBike ? 1.5 : 2);
  const trail = appendTrailPoint(v.trail, nextLng, nextLat, altM, 16);
  const sys = stepVehicleSystems(
    { ...v, speedKmh, leanDeg, rollDeg: isBike ? leanDeg * 0.65 : leanDeg, pitchDeg },
    dt,
    turnRate,
    efficiencyLvl,
    hudLvl,
  );
  const safety = evaluateAirspaceSafety(
    v.type,
    nextLat,
    nextLng,
    altM,
    0,
    0,
    groundElevationM,
  );

  return {
    ...v,
    lat: nextLat,
    lng: nextLng,
    altitudeM: altM,
    aglM: 0,
    speedKnots,
    speedKmh: speedMps * MPS_TO_KMH,
    headingDeg,
    pitchDeg,
    rollDeg: isBike ? leanDeg * 0.65 : leanDeg,
    leanDeg: isBike ? leanDeg : 0,
    throttle,
    engineRpm,
    verticalSpeedFpm: 0,
    gradePct,
    gearLabel,
    roadName,
    laneOffsetM,
    onRoadLocked: onRoadMode,
    fuelPct: sys.fuelPct,
    engineTempC: sys.engineTempC,
    engineFailed: sys.engineFailed,
    absActive,
    gForce: sys.gForce,
    verticalG: sys.verticalG,
    lateralG: sys.lateralG,
    turbulenceIntensity: Number((hazards.turbulenceIntensity * 0.2).toFixed(2)),
    gustCrosswindKnots: hazards.gustCrosswindKnots,
    windDirectionDeg: hazards.windDirectionDeg,
    windSpeedKnots: hazards.windSpeedKnots,
    downdraftFpm: 0,
    ifrRestricted: hazards.ifrRestricted,
    icingLevel: 0,
    outsideAirTempC: hazards.outsideAirTempC,
    sensorEffectiveness: 1,
    terrainPullUp: false,
    geofenceBreach: safety.geofenceBreach,
    geofenceZoneName: safety.geofenceZoneName,
    geofenceProximity: safety.geofenceProximity,
    geofenceClassification: safety.geofenceClassification,
    trail,
    status: sys.engineFailed
      ? isBike
        ? 'Battery / Thermal Cut'
        : 'Engine Overheat Cut'
      : speedKmh < 2
        ? isBike
          ? 'Neutral Idle'
          : 'Parked'
        : onRoadMode
          ? 'On-Road Mode'
          : 'Off-Road',
  };
}

function appendTrailPoint(
  trail: Array<[number, number, number]>,
  lng: number,
  lat: number,
  altM: number,
  minSpacingM: number,
): Array<[number, number, number]> {
  const last = trail[trail.length - 1];
  if (!last || haversineMeters(last[1], last[0], lat, lng) >= minSpacingM) {
    return [...trail.slice(-34), [lng, lat, altM]];
  }
  return trail;
}
