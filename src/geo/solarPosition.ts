import { clamp } from './geodesy';

export interface RealTimeSolarPosition {
  /** UTC timestamp ISO string used for calculation */
  utcIso: string;
  /** Formatted HH:MM UTC string */
  utcTimeLabel: string;
  /** Fractional UTC hours [0..24) */
  utcHours: number;
  /** True local solar time at observer longitude [0..24) */
  localSolarHours: number;
  /** Solar elevation angle above horizon in degrees [-90..+90] */
  elevationDeg: number;
  /** Solar compass azimuth clockwise from North in degrees [0..360) */
  azimuthDeg: number;
  /** Solar declination in degrees [-23.44..+23.44] */
  declinationDeg: number;
  /** Subsolar point coordinates on Earth where sun is directly overhead */
  subsolarLat: number;
  subsolarLng: number;
  /** Day-night phase label derived from solar elevation & morning/evening side */
  phaseLabel: 'Night' | 'Dawn' | 'Morning' | 'Midday' | 'Golden Hour' | 'Sunset' | 'Dusk';
  isDaylight: boolean;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Computes day-of-year (1..366) in UTC.
 */
function getUtcDayOfYear(date: Date): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  const current = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor((current - start) / 86_400_000) + 1;
}

/**
 * Pure astronomical real-time sun position calculator (NOAA / Spencer equation of time).
 * Given global UTC time and observer (lat, lng), computes solar declination,
 * true local solar time, solar elevation angle, solar azimuth, and subsolar coordinates.
 */
export function computeRealTimeSolarPosition(
  date: Date,
  observerLatDeg: number,
  observerLngDeg: number,
): RealTimeSolarPosition {
  const lat = clamp(observerLatDeg, -89.9, 89.9);
  const lng = ((((observerLngDeg + 180) % 360) + 360) % 360) - 180;

  const utcHours =
    date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const dayOfYear = getUtcDayOfYear(date);

  // Fractional year gamma in radians
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (utcHours - 12) / 24);

  // Equation of time in minutes
  const eqTimeMin =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination angle in radians
  const declRad =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  // True solar time in minutes at observer longitude
  const trueSolarTimeMin =
    (((utcHours * 60 + eqTimeMin + 4 * lng) % 1440) + 1440) % 1440;
  const localSolarHours = trueSolarTimeMin / 60;

  // Solar hour angle in degrees [-180..+180] (negative in morning, 0 at solar noon, positive afternoon)
  const hourAngleDeg = trueSolarTimeMin / 4 - 180;
  const hourAngleRad = hourAngleDeg * DEG_TO_RAD;
  const latRad = lat * DEG_TO_RAD;

  // Solar zenith & elevation
  const cosZenith = clamp(
    Math.sin(latRad) * Math.sin(declRad) +
      Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngleRad),
    -1,
    1,
  );
  const elevationDeg = 90 - Math.acos(cosZenith) * RAD_TO_DEG;

  // Solar azimuth clockwise from North [0..360)
  const azY = -Math.cos(declRad) * Math.sin(hourAngleRad);
  const azX =
    Math.cos(latRad) * Math.sin(declRad) -
    Math.sin(latRad) * Math.cos(declRad) * Math.cos(hourAngleRad);
  const azimuthDeg = ((Math.atan2(azY, azX) * RAD_TO_DEG) % 360 + 360) % 360;

  // Subsolar coordinates (where the sun is at zenith right now)
  const subsolarLat = declRad * RAD_TO_DEG;
  const subsolarLng =
    ((((12 - utcHours - eqTimeMin / 60) * 15 + 180) % 360) + 360) % 360 - 180;

  // Phase classification from solar elevation & morning/afternoon hemisphere
  const isMorning = hourAngleDeg <= 0;
  let phaseLabel: RealTimeSolarPosition['phaseLabel'];
  if (elevationDeg < -12) {
    phaseLabel = 'Night';
  } else if (elevationDeg < -2) {
    phaseLabel = isMorning ? 'Dawn' : 'Dusk';
  } else if (elevationDeg < 10) {
    phaseLabel = isMorning ? 'Dawn' : 'Sunset';
  } else if (elevationDeg < 22) {
    phaseLabel = isMorning ? 'Morning' : 'Golden Hour';
  } else if (elevationDeg < 42) {
    phaseLabel = isMorning ? 'Morning' : 'Golden Hour';
  } else {
    phaseLabel = 'Midday';
  }

  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');

  return {
    utcIso: date.toISOString(),
    utcTimeLabel: `${hh}:${mm} UTC`,
    utcHours: Number(utcHours.toFixed(4)),
    localSolarHours: Number(localSolarHours.toFixed(4)),
    elevationDeg: Number(elevationDeg.toFixed(2)),
    azimuthDeg: Number(azimuthDeg.toFixed(1)),
    declinationDeg: Number((declRad * RAD_TO_DEG).toFixed(2)),
    subsolarLat: Number(subsolarLat.toFixed(2)),
    subsolarLng: Number(subsolarLng.toFixed(2)),
    phaseLabel,
    isDaylight: elevationDeg > -0.833,
  };
}

/**
 * Advances local timeOfDayHours through a continuous 24-hour sun cycle timelapse.
 * Base rate at 1x speed is 2.0 simulated hours per real second (full 24h cycle in 12s).
 */
export function stepTimelapseHours(
  currentHours: number,
  deltaSec: number,
  speedMultiplier = 1,
): number {
  const safeDelta = Math.max(0, Math.min(1, deltaSec));
  const safeSpeed = Math.max(0.25, Math.min(8, speedMultiplier));
  const next = (currentHours + safeDelta * 2.0 * safeSpeed) % 24;
  return Number((((next % 24) + 24) % 24).toFixed(3));
}

