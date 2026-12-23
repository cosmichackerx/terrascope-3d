import { destinationPoint, haversineMeters, normalizeAngleDeg } from './geodesy';
import { getRunwayEndLabels, resolveAirportRunwayEnd, type RunwayEnd } from './airports';
import type { AirportRunway, EnvironmentState, TrackedVehicle, WeatherMode } from './types';

export type TouchdownGrade = 'BUTTER' | 'S' | 'A' | 'B' | 'C' | 'HARD';
export type TouchdownSurfaceKind = 'runway' | 'overrun' | 'off-airport';

export type ApproachWeatherPresetId =
  | 'calm-vfr'
  | 'gusty-crosswind'
  | 'low-vis-fog'
  | 'storm-shear';

export interface ApproachWeatherPreset {
  id: ApproachWeatherPresetId;
  label: string;
  shortLabel: string;
  description: string;
  weather: WeatherMode;
  hazeDensity: number;
  windSpeedKnots: number;
  crosswindOffsetDeg: number; // relative to runway heading (e.g., 90 = direct crosswind)
  turbulence: number; // 0..1
  timeOfDayHours?: number;
  xpMultiplier: number;
  accentColor: string;
}

export const APPROACH_WEATHER_PRESETS: ApproachWeatherPreset[] = [
  {
    id: 'calm-vfr',
    label: 'Calm VFR',
    shortLabel: 'Calm VFR',
    description: 'Clear sky, light headwind, crisp visibility',
    weather: 'clear',
    hazeDensity: 0.14,
    windSpeedKnots: 6,
    crosswindOffsetDeg: 10,
    turbulence: 0.08,
    timeOfDayHours: 11.5,
    xpMultiplier: 1.0,
    accentColor: 'emerald',
  },
  {
    id: 'gusty-crosswind',
    label: 'Gusty Crosswind',
    shortLabel: 'Gusty X-Wind',
    description: '26 kt direct crosswind, lively crab & flare',
    weather: 'clouds',
    hazeDensity: 0.28,
    windSpeedKnots: 26,
    crosswindOffsetDeg: 85,
    turbulence: 0.45,
    timeOfDayHours: 16.0,
    xpMultiplier: 1.3,
    accentColor: 'amber',
  },
  {
    id: 'low-vis-fog',
    label: 'Low-Vis Fog',
    shortLabel: 'Low-Vis Fog',
    description: 'Heavy mist & dusk lighting — trust the hoops',
    weather: 'clouds',
    hazeDensity: 0.88,
    windSpeedKnots: 10,
    crosswindOffsetDeg: 25,
    turbulence: 0.2,
    timeOfDayHours: 18.8,
    xpMultiplier: 1.4,
    accentColor: 'cyan',
  },
  {
    id: 'storm-shear',
    label: 'Storm Shear',
    shortLabel: 'Storm Shear',
    description: 'Heavy rain, 34 kt gusts & wind shear bumps',
    weather: 'storm',
    hazeDensity: 0.72,
    windSpeedKnots: 34,
    crosswindOffsetDeg: 65,
    turbulence: 0.78,
    timeOfDayHours: 19.3,
    xpMultiplier: 1.75,
    accentColor: 'rose',
  },
];

export function getApproachWeatherPreset(id?: ApproachWeatherPresetId | null): ApproachWeatherPreset {
  return (
    APPROACH_WEATHER_PRESETS.find((p) => p.id === id) ?? APPROACH_WEATHER_PRESETS[0]
  );
}

/**
 * Translates an approach weather preset + runway heading into an EnvironmentState patch.
 */
export function buildApproachWeatherPatch(
  presetId: ApproachWeatherPresetId,
  runwayHeadingDeg: number,
): Partial<EnvironmentState> {
  const preset = getApproachWeatherPreset(presetId);
  return {
    weather: preset.weather,
    hazeDensity: preset.hazeDensity,
    windSpeedOverrideKnots: preset.windSpeedKnots,
    windDirectionOverrideDeg: Math.round(
      normalizeAngleDeg(runwayHeadingDeg + preset.crosswindOffsetDeg),
    ),
    turbulenceOverride: preset.turbulence,
    ...(preset.timeOfDayHours != null ? { timeOfDayHours: preset.timeOfDayHours } : {}),
  };
}

export interface ApproachTraceSample {
  distToThresholdM: number; // positive prior to threshold, negative past threshold
  altAglM: number; // height above runway elevation
  idealAltAglM: number; // height along target glide slope above runway elevation
  crossTrackM: number; // signed lateral offset (negative = left, positive = right)
  speedKnots: number;
}

export interface TouchdownScorecard {
  id: string;
  timestampIso: string;
  airportIcao: string | null;
  airportName: string;
  surface: TouchdownSurfaceKind;
  grade: TouchdownGrade;
  score: number; // 0..100
  bonusXp: number;
  verticalSpeedFpm: number;
  speedKnots: number;
  rollDeg: number;
  centerlineErrorM: number;
  headingErrorDeg: number;
  touchdownZoneM: number; // distance past approach threshold
  gearDown: boolean;
  summary: string;
  vehicleCallsign: string;
  vehicleType: TrackedVehicle['type'];
  runwayEnd?: RunwayEnd;
  runwayLabel?: string;
  crossOffsetM?: number; // signed lateral offset (- left, + right)
  runwayLengthM?: number;
  runwayWidthM?: number;
  glideSlopeDeg?: number;
  weatherPresetId?: ApproachWeatherPresetId;
  approachTrace?: ApproachTraceSample[];
}

export interface LandingApproachPreset {
  airport: AirportRunway;
  runwayEnd: RunwayEnd;
  runwayLabel: string;
  lat: number;
  lng: number;
  altitudeM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  speedKnots: number;
  throttlePct: number;
  distanceFromThresholdM: number;
  glideSlopeDeg: number;
}

export const LANDING_LOG_STORAGE_KEY = 'terrascope_landing_log_v1';

function signedAngleDiffDeg(aDeg: number, bDeg: number): number {
  let d = normalizeAngleDeg(aDeg) - normalizeAngleDeg(bDeg);
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/**
 * Projects a vehicle position into local runway coordinates relative to the requested runway end.
 */
export function computeRunwayLocalCoords(
  lat: number,
  lng: number,
  airport: AirportRunway,
  end: RunwayEnd = 'primary',
): { alongFromCenterM: number; distPastThresholdM: number; distToThresholdM: number; crossM: number } {
  const oriented = resolveAirportRunwayEnd(airport, end);
  const cosLat = Math.max(0.1, Math.cos((oriented.lat * Math.PI) / 180));
  const eastM = (lng - oriented.lng) * 111_320 * cosLat;
  const northM = (lat - oriented.lat) * 111_320;
  const hdgRad = (oriented.headingDeg * Math.PI) / 180;
  const fwdE = Math.sin(hdgRad);
  const fwdN = Math.cos(hdgRad);
  const alongFromCenterM = eastM * fwdE + northM * fwdN;
  const crossM = eastM * fwdN - northM * fwdE;
  const halfLen = oriented.lengthM * 0.5;
  const distPastThresholdM = alongFromCenterM + halfLen;
  const distToThresholdM = -distPastThresholdM;
  return { alongFromCenterM, distPastThresholdM, distToThresholdM, crossM };
}

/**
 * Samples a single approach trace point for the Glide-Slope Profile Graph.
 */
export function sampleApproachTracePoint(
  vehicle: Pick<TrackedVehicle, 'lat' | 'lng' | 'altitudeM' | 'speedKnots'>,
  airport: AirportRunway,
  end: RunwayEnd = 'primary',
): ApproachTraceSample {
  const coords = computeRunwayLocalCoords(vehicle.lat, vehicle.lng, airport, end);
  const gsDeg = airport.glideSlopeDeg ?? 3.0;
  const clampedDistM = Math.max(0, coords.distToThresholdM);
  const idealAltAglM = Math.tan((gsDeg * Math.PI) / 180) * clampedDistM + 12;
  const altAglM = Math.max(0, vehicle.altitudeM - airport.elevationM);
  return {
    distToThresholdM: Math.round(coords.distToThresholdM),
    altAglM: Math.round(altAglM * 10) / 10,
    idealAltAglM: Math.round(idealAltAglM * 10) / 10,
    crossTrackM: Math.round(coords.crossM * 10) / 10,
    speedKnots: Math.round(vehicle.speedKnots),
  };
}

/**
 * Evaluates a touchdown against the closest AirportRunway, computing exact
 * along-track touchdown zone distance, signed lateral centerline offset, heading alignment,
 * landing gear safety, flare vertical speed, and overall grade + XP reward.
 */
export function evaluateRunwayTouchdown(
  vehicle: Pick<
    TrackedVehicle,
    | 'lat'
    | 'lng'
    | 'headingDeg'
    | 'verticalSpeedFpm'
    | 'speedKnots'
    | 'rollDeg'
    | 'landingGearState'
    | 'callsign'
    | 'type'
  >,
  airports: AirportRunway[],
  touchdownFpmOverride?: number,
  options?: {
    weatherPresetId?: ApproachWeatherPresetId;
    approachTrace?: ApproachTraceSample[];
  },
): TouchdownScorecard {
  const vsFpm = Math.round(touchdownFpmOverride ?? vehicle.verticalSpeedFpm);
  const absVs = Math.abs(vsFpm);
  const absRoll = Math.abs(vehicle.rollDeg);
  const gearDown =
    vehicle.type === 'helicopter' || vehicle.type === 'balloon'
      ? true
      : vehicle.landingGearState === 'down';

  let bestAirport: AirportRunway | null = null;
  let bestDistM = Infinity;
  let bestAlongM = 0;
  let bestCrossM = 0;
  let bestHdgErrDeg = 0;
  let bestEnd: RunwayEnd = 'primary';

  for (const ap of airports) {
    const d = haversineMeters(vehicle.lat, vehicle.lng, ap.lat, ap.lng);
    if (d < bestDistM) {
      bestDistM = d;
      bestAirport = ap;
      const errPrimary = Math.abs(signedAngleDiffDeg(vehicle.headingDeg, ap.headingDeg));
      const errRecip = Math.abs(
        signedAngleDiffDeg(vehicle.headingDeg, normalizeAngleDeg(ap.headingDeg + 180)),
      );
      bestEnd = errRecip < errPrimary ? 'reciprocal' : 'primary';
      bestHdgErrDeg = Math.min(errPrimary, errRecip);
      const local = computeRunwayLocalCoords(vehicle.lat, vehicle.lng, ap, bestEnd);
      bestAlongM = local.alongFromCenterM;
      bestCrossM = local.crossM;
    }
  }

  let surface: TouchdownSurfaceKind = 'off-airport';
  let touchdownZoneM = 0;
  let centerlineErrorM = Math.round(bestDistM);
  let headingErrorDeg = Number(bestHdgErrDeg.toFixed(1));
  let airportIcao: string | null = null;
  let airportName = 'Unimproved Field';
  let runwayLabel: string | undefined;

  if (bestAirport) {
    const halfLen = bestAirport.lengthM * 0.5;
    const halfWid = bestAirport.widthM * 0.5;
    const labels = getRunwayEndLabels(bestAirport);
    runwayLabel = bestEnd === 'reciprocal' ? labels.reciprocal : labels.primary;
    touchdownZoneM = Math.round(bestAlongM + halfLen);

    const withinWidth = Math.abs(bestCrossM) <= halfWid + 18;
    const withinLength = Math.abs(bestAlongM) <= halfLen + 60;
    const withinOverrun = Math.abs(bestAlongM) <= halfLen + 420 && Math.abs(bestCrossM) <= halfWid + 55;

    if (withinWidth && withinLength) {
      surface = 'runway';
      centerlineErrorM = Math.round(Math.abs(bestCrossM));
      airportIcao = bestAirport.icao;
      airportName = bestAirport.name;
    } else if (withinOverrun) {
      surface = 'overrun';
      centerlineErrorM = Math.round(Math.abs(bestCrossM));
      airportIcao = bestAirport.icao;
      airportName = bestAirport.name;
    } else {
      surface = 'off-airport';
      centerlineErrorM = Math.round(Math.abs(bestCrossM));
      airportIcao = bestDistM < 6000 ? bestAirport.icao : null;
      airportName = bestDistM < 6000 ? `Near ${bestAirport.icao} (Off-Strip)` : 'Off-Airport Terrain';
    }
  }

  // Score breakdown (0..100):
  let flarePts = 45;
  if (absVs > 90) {
    flarePts = Math.max(0, 45 - ((absVs - 90) / 620) * 45);
  }
  let centerPts = 0;
  if (surface === 'runway') {
    centerPts = Math.max(4, 25 - (centerlineErrorM / 36) * 21);
  } else if (surface === 'overrun') {
    centerPts = Math.max(0, 12 - (centerlineErrorM / 45) * 10);
  } else {
    centerPts = 6;
  }
  const rollPts = Math.max(0, 10 - (absRoll / 18) * 10);
  const alignPts =
    surface === 'off-airport'
      ? Math.max(0, 8 - (absRoll / 20) * 6)
      : Math.max(0, 10 - (headingErrorDeg / 22) * 10);

  let zonePts = gearDown ? 5 : 0;
  const idealZoneMax = bestAirport && bestAirport.lengthM < 1000 ? Math.max(240, bestAirport.lengthM * 0.45) : 900;
  if (surface === 'runway' && touchdownZoneM >= 40 && touchdownZoneM <= idealZoneMax) {
    zonePts += 5;
  } else if (surface === 'runway' && touchdownZoneM >= 0 && touchdownZoneM <= Math.max(idealZoneMax * 1.4, 1500)) {
    zonePts += 3;
  } else if (surface === 'off-airport') {
    zonePts += 1;
  }

  let rawScore = Math.round(flarePts + centerPts + rollPts + alignPts + zonePts);
  if (!gearDown) {
    rawScore = Math.min(rawScore, 48);
  }
  const score = Math.max(0, Math.min(100, rawScore));

  let grade: TouchdownGrade = 'C';
  if (!gearDown || absVs >= 680) {
    grade = 'HARD';
  } else if (surface === 'runway' && absVs <= 125 && score >= 92) {
    grade = 'BUTTER';
  } else if (score >= 86) {
    grade = 'S';
  } else if (score >= 74) {
    grade = 'A';
  } else if (score >= 60) {
    grade = 'B';
  } else if (score >= 42) {
    grade = 'C';
  } else {
    grade = 'HARD';
  }

  const baseXp =
    grade === 'BUTTER'
      ? 120
      : grade === 'S'
        ? 85
        : grade === 'A'
          ? 60
          : grade === 'B'
            ? 40
            : grade === 'C'
              ? 20
              : 10;

  const weatherPreset = options?.weatherPresetId
    ? getApproachWeatherPreset(options.weatherPresetId)
    : null;
  const bonusXp = weatherPreset
    ? Math.round(baseXp * weatherPreset.xpMultiplier)
    : baseXp;

  const summary = !gearDown
    ? `Gear-up belly contact at ${vsFpm} FPM — retract check required.`
    : surface === 'runway'
      ? `${grade === 'BUTTER' ? 'Silky butter touchdown' : 'Runway arrival'} on ${airportIcao}${runwayLabel ? ` RWY ${runwayLabel}` : ''} · ${vsFpm} FPM · ${centerlineErrorM}m off centerline.`
      : surface === 'overrun'
        ? `Threshold/overrun contact at ${airportIcao}${runwayLabel ? ` RWY ${runwayLabel}` : ''} · ${vsFpm} FPM.`
        : `Off-airport landing at ${vsFpm} FPM (${Math.round(vehicle.speedKnots)} KT).`;

  return {
    id: `td-${Date.now()}-${Math.round(Math.random() * 999)}`,
    timestampIso: new Date().toISOString(),
    airportIcao,
    airportName,
    surface,
    grade,
    score,
    bonusXp,
    verticalSpeedFpm: vsFpm,
    speedKnots: Math.round(vehicle.speedKnots),
    rollDeg: Number(vehicle.rollDeg.toFixed(1)),
    centerlineErrorM,
    headingErrorDeg,
    touchdownZoneM,
    gearDown,
    summary,
    vehicleCallsign: vehicle.callsign,
    vehicleType: vehicle.type,
    runwayEnd: bestEnd,
    runwayLabel,
    crossOffsetM: Math.round(bestCrossM * 10) / 10,
    runwayLengthM: bestAirport?.lengthM,
    runwayWidthM: bestAirport?.widthM,
    glideSlopeDeg: bestAirport?.glideSlopeDeg ?? 3.0,
    weatherPresetId: options?.weatherPresetId,
    approachTrace: options?.approachTrace?.slice(-48),
  };
}

/**
 * Generates a stabilized ILS final approach pose along the airport's glide slope
 * for either the primary or reciprocal runway end.
 */
export function computeApproachFinalPreset(
  airport: AirportRunway,
  distanceFromThresholdM = 4200,
  runwayEnd: RunwayEnd = 'primary',
): LandingApproachPreset {
  const oriented = resolveAirportRunwayEnd(airport, runwayEnd);
  const labels = getRunwayEndLabels(airport);
  const runwayLabel = runwayEnd === 'reciprocal' ? labels.reciprocal : labels.primary;
  const glideSlopeDeg = oriented.glideSlopeDeg ?? 3.0;
  const oppHeading = normalizeAngleDeg(oriented.headingDeg + 180);
  const halfLen = oriented.lengthM * 0.5;
  const threshold = destinationPoint(oriented.lat, oriented.lng, oppHeading, halfLen);
  const spawn = destinationPoint(threshold.lat, threshold.lng, oppHeading, distanceFromThresholdM);
  const glideSlopeHeightM = Math.tan((glideSlopeDeg * Math.PI) / 180) * distanceFromThresholdM;
  const altitudeM = Math.round(oriented.elevationM + glideSlopeHeightM + 12);

  return {
    airport: oriented,
    runwayEnd,
    runwayLabel,
    lat: spawn.lat,
    lng: spawn.lng,
    altitudeM,
    headingDeg: oriented.headingDeg,
    pitchDeg: -Math.min(5.2, Math.max(2.6, glideSlopeDeg - 0.2)),
    rollDeg: 0,
    speedKnots: oriented.lengthM < 1000 ? 96 : 122,
    throttlePct: 48,
    distanceFromThresholdM,
    glideSlopeDeg,
  };
}

export function loadLandingLog(): TouchdownScorecard[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(LANDING_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function saveLandingToLog(card: TouchdownScorecard): TouchdownScorecard[] {
  const existing = loadLandingLog();
  const next = [card, ...existing.filter((item) => item.id !== card.id)].slice(0, 12);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANDING_LOG_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function clearLandingLog(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LANDING_LOG_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Returns the highest-scoring landing scorecard per airport ICAO so the Runway Picker
 * can surface personal best grades on each airport card.
 */
export function getBestLandingByAirport(
  log: readonly TouchdownScorecard[],
): Record<string, TouchdownScorecard> {
  const best: Record<string, TouchdownScorecard> = {};
  for (const entry of log) {
    if (!entry.airportIcao) continue;
    const prev = best[entry.airportIcao];
    if (!prev || entry.score > prev.score) {
      best[entry.airportIcao] = entry;
    }
  }
  return best;
}

export interface StabilizedApproachStatus {
  active: boolean;
  airport: AirportRunway | null;
  runwayEnd: RunwayEnd;
  distanceToThresholdM: number;
  headingErrorDeg: number;
}

export interface ApproachCorridorHoop {
  index: number;
  distanceM: number;
  lat: number;
  lng: number;
  altM: number;
  headingDeg: number; // runway inbound heading (hoop plane is perpendicular)
  radiusM: number;
}

/**
 * Determines whether an aircraft is on a stabilized ILS approach along either runway end
 * (gear down, aligned within +/-30 deg of runway centerline, within range, controlled descent rate)
 * so terrain radar can enter LANDING MODE and approach hoops render on the active end.
 */
export function isStabilizedIlsApproach(
  vehicle: Pick<
    TrackedVehicle,
    'type' | 'lat' | 'lng' | 'altitudeM' | 'aglM' | 'headingDeg' | 'verticalSpeedFpm' | 'landingGearState'
  >,
  airports: readonly AirportRunway[],
  maxDistanceM = 14_000,
): StabilizedApproachStatus {
  const isAir = vehicle.type === 'aeroplane' || vehicle.type === 'fighter' || vehicle.type === 'helicopter';
  if (!isAir || vehicle.landingGearState !== 'down' || vehicle.aglM > 1300) {
    return {
      active: false,
      airport: null,
      runwayEnd: 'primary',
      distanceToThresholdM: Infinity,
      headingErrorDeg: 180,
    };
  }
  if (vehicle.verticalSpeedFpm < -1600 || vehicle.verticalSpeedFpm > 250) {
    return {
      active: false,
      airport: null,
      runwayEnd: 'primary',
      distanceToThresholdM: Infinity,
      headingErrorDeg: 180,
    };
  }

  let bestAirport: AirportRunway | null = null;
  let bestEnd: RunwayEnd = 'primary';
  let bestDist = Infinity;
  let bestHdgErr = 180;

  for (const ap of airports) {
    for (const end of ['primary', 'reciprocal'] as const) {
      const oriented = resolveAirportRunwayEnd(ap, end);
      const oppHdg = normalizeAngleDeg(oriented.headingDeg + 180);
      const thresh = destinationPoint(oriented.lat, oriented.lng, oppHdg, oriented.lengthM * 0.5);
      const dist = haversineMeters(vehicle.lat, vehicle.lng, thresh.lat, thresh.lng);
      if (dist > maxDistanceM) continue;
      const hdgErr = Math.abs(signedAngleDiffDeg(vehicle.headingDeg, oriented.headingDeg));
      if (hdgErr <= 30 && dist < bestDist) {
        bestDist = dist;
        bestAirport = oriented;
        bestEnd = end;
        bestHdgErr = hdgErr;
      }
    }
  }

  return {
    active: bestAirport !== null,
    airport: bestAirport,
    runwayEnd: bestEnd,
    distanceToThresholdM: bestDist,
    headingErrorDeg: bestHdgErr,
  };
}

/**
 * Generates ordered 3D approach corridor hoops along an airport's extended glideslope
 * from far final down toward the runway threshold piano keys.
 */
export function computeApproachCorridorHoops(
  airport: AirportRunway,
  count = 5,
  spacingM = 750,
  glideSlopeDeg?: number,
): ApproachCorridorHoop[] {
  const hoops: ApproachCorridorHoop[] = [];
  const gsDeg = glideSlopeDeg ?? airport.glideSlopeDeg ?? 3;
  const oppHdg = normalizeAngleDeg(airport.headingDeg + 180);
  const thresh = destinationPoint(airport.lat, airport.lng, oppHdg, airport.lengthM * 0.5);
  const slopeTan = Math.tan((gsDeg * Math.PI) / 180);
  const safeCount = Math.max(2, Math.min(8, Math.round(count)));

  for (let i = 0; i < safeCount; i++) {
    const distanceM = (safeCount - i) * spacingM;
    const pt = destinationPoint(thresh.lat, thresh.lng, oppHdg, distanceM);
    const altM = airport.elevationM + slopeTan * distanceM + 12;
    const t = i / Math.max(1, safeCount - 1); // 0 = far, 1 = near threshold
    const radiusM = Math.round(96 - t * 48); // tapers cleanly 96m -> 48m
    hoops.push({
      index: i,
      distanceM,
      lat: pt.lat,
      lng: pt.lng,
      altM,
      headingDeg: airport.headingDeg,
      radiusM,
    });
  }

  return hoops;
}

export interface HoopPulseState {
  alpha: number;
  glowPower: number;
  widthPx: number;
  wave: number; // 0..1
}

/**
 * Computes a phase-staggered pulsating glow state for floating 3D ILS approach corridor hoops.
 * Boosts brightness, glow halo, and width during low-visibility weather/night/IFR conditions.
 */
export function computeHoopPulseGlow(
  timeSec: number,
  hoopIndex: number,
  isNext: boolean,
  isPassed: boolean,
  isLowVisibility: boolean,
): HoopPulseState {
  // Forward-running wave traveling down the glidepath toward the runway threshold
  const phase = timeSec * (isLowVisibility ? 3.4 : 2.5) - hoopIndex * 0.72;
  const wave = 0.5 + 0.5 * Math.sin(phase);

  if (isPassed) {
    return {
      alpha: isLowVisibility ? 0.16 : 0.12,
      glowPower: 0.08,
      widthPx: 1.2,
      wave,
    };
  }

  if (isNext) {
    return {
      alpha: isLowVisibility ? 0.72 + wave * 0.26 : 0.62 + wave * 0.28,
      glowPower: isLowVisibility ? 0.28 + wave * 0.3 : 0.18 + wave * 0.2,
      widthPx: isLowVisibility ? 3.8 + wave * 1.6 : 3.0 + wave * 1.1,
      wave,
    };
  }

  return {
    alpha: isLowVisibility ? 0.42 + wave * 0.3 : 0.34 + wave * 0.22,
    glowPower: isLowVisibility ? 0.18 + wave * 0.2 : 0.12 + wave * 0.12,
    widthPx: isLowVisibility ? 2.2 + wave * 0.9 : 1.7 + wave * 0.6,
    wave,
  };
}

export interface TouchdownMapCoords {
  xPct: number; // 0..1 along runway (threshold -> rollout end)
  yPct: number; // 0..1 across runway (left edge -> right edge, 0.5 = centerline)
  aimStartPct: number;
  aimEndPct: number;
  clampedOutside: boolean;
  runwayLengthM: number;
  runwayWidthM: number;
  crossOffsetM: number;
  alongM: number;
}

/**
 * Normalizes a TouchdownScorecard's landing coordinates onto a top-down runway diagram.
 */
export function computeTouchdownMapCoords(
  card: Pick<
    TouchdownScorecard,
    'touchdownZoneM' | 'centerlineErrorM' | 'crossOffsetM' | 'runwayLengthM' | 'runwayWidthM'
  >,
): TouchdownMapCoords {
  const runwayLengthM = Math.max(400, card.runwayLengthM ?? 3000);
  const runwayWidthM = Math.max(18, card.runwayWidthM ?? 45);
  const crossOffsetM =
    typeof card.crossOffsetM === 'number' && Number.isFinite(card.crossOffsetM)
      ? card.crossOffsetM
      : card.centerlineErrorM;
  const rawX = card.touchdownZoneM / runwayLengthM;
  // Span Y comfortably wider than runway edges so off-center touches stay readable
  const displayHalfWid = runwayWidthM * 0.72;
  const rawY = 0.5 + crossOffsetM / (displayHalfWid * 2);
  const clampedOutside =
    rawX < 0 || rawX > 1 || Math.abs(crossOffsetM) > runwayWidthM * 0.5;
  const xPct = Math.max(0.03, Math.min(0.97, rawX));
  const yPct = Math.max(0.08, Math.min(0.92, rawY));
  const aimStartPct = Math.min(0.45, Math.max(0.06, (runwayLengthM < 1000 ? 45 : 150) / runwayLengthM));
  const aimEndPct = Math.min(0.75, Math.max(aimStartPct + 0.14, (runwayLengthM < 1000 ? 240 : 900) / runwayLengthM));

  return {
    xPct,
    yPct,
    aimStartPct,
    aimEndPct,
    clampedOutside,
    runwayLengthM,
    runwayWidthM,
    crossOffsetM,
    alongM: card.touchdownZoneM,
  };
}

export interface GlideSlopeChartMetrics {
  maxDistM: number;
  maxAltM: number;
  avgDeviationM: number;
  maxDeviationM: number;
  glideSlopeDeg: number;
  points: Array<ApproachTraceSample & { deviationM: number; xPct: number; yPct: number; idealYPct: number }>;
}

/**
 * Projects captured approach trace points into normalized Glide-Slope Profile Graph coordinates.
 */
export function computeGlideSlopeChartMetrics(
  trace: readonly ApproachTraceSample[],
  glideSlopeDeg = 3.0,
): GlideSlopeChartMetrics {
  const safeGs = Math.max(2.0, Math.min(7.5, glideSlopeDeg));
  const sorted = [...trace]
    .filter((p) => Number.isFinite(p.distToThresholdM) && Number.isFinite(p.altAglM))
    .sort((a, b) => b.distToThresholdM - a.distToThresholdM);

  const maxDistM = Math.max(
    1800,
    sorted.length > 0 ? Math.max(...sorted.map((p) => Math.max(0, p.distToThresholdM))) : 4200,
  );
  const idealTopM = Math.tan((safeGs * Math.PI) / 180) * maxDistM + 12;
  const maxActualM = sorted.length > 0 ? Math.max(...sorted.map((p) => p.altAglM)) : idealTopM;
  const maxAltM = Math.max(180, Math.ceil(Math.max(idealTopM, maxActualM) * 1.15));

  let sumAbsDev = 0;
  let maxDeviationM = 0;
  const points = sorted.map((p) => {
    const clampedDist = Math.max(0, p.distToThresholdM);
    const ideal = Math.tan((safeGs * Math.PI) / 180) * clampedDist + 12;
    const deviationM = Math.round((p.altAglM - ideal) * 10) / 10;
    sumAbsDev += Math.abs(deviationM);
    if (Math.abs(deviationM) > maxDeviationM) {
      maxDeviationM = Math.abs(deviationM);
    }
    return {
      ...p,
      idealAltAglM: Math.round(ideal * 10) / 10,
      deviationM,
      xPct: Math.max(0, Math.min(1, 1 - clampedDist / maxDistM)),
      yPct: Math.max(0, Math.min(1, p.altAglM / maxAltM)),
      idealYPct: Math.max(0, Math.min(1, ideal / maxAltM)),
    };
  });

  return {
    maxDistM,
    maxAltM,
    avgDeviationM: points.length > 0 ? Math.round((sumAbsDev / points.length) * 10) / 10 : 0,
    maxDeviationM: Math.round(maxDeviationM * 10) / 10,
    glideSlopeDeg: safeGs,
    points,
  };
}

