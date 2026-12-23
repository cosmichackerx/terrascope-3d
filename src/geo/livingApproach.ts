import { getRunwayEndLabels } from './airports';
import { destinationPoint, normalizeAngleDeg } from './geodesy';
import type { AirportRunway, AtcMessage } from './types';

export type ApproachRunwayEnd = 'primary' | 'reciprocal';

export const ALSF_RABBIT_STROBE_COUNT = 8;

export interface RabbitStrobePoint {
  index: number; // 0 = closest to threshold, N-1 = farthest outer approach light
  distanceM: number;
  lat: number;
  lng: number;
  elevM: number;
}

export interface RabbitStrobePulse {
  alpha: number;
  pixelSize: number;
  isPeak: boolean;
}

/**
 * Generates ALSF-2 sequenced flashing "rabbit" approach strobe positions leading
 * inward from outer final to the active runway threshold.
 */
export function computeRabbitStrobeLights(
  airport: AirportRunway,
  runwayEnd: ApproachRunwayEnd = 'primary',
  count = ALSF_RABBIT_STROBE_COUNT,
  spacingM?: number,
): RabbitStrobePoint[] {
  const end: ApproachRunwayEnd = runwayEnd === 'reciprocal' ? 'reciprocal' : 'primary';
  const effectiveHdg =
    end === 'reciprocal'
      ? normalizeAngleDeg(airport.headingDeg + 180)
      : normalizeAngleDeg(airport.headingDeg);
  const oppHdg = normalizeAngleDeg(effectiveHdg + 180);
  const halfLen = airport.lengthM * 0.5;
  const threshold = destinationPoint(airport.lat, airport.lng, oppHdg, halfLen);
  const stepM = spacingM ?? (airport.lengthM < 1000 ? 110 : 175);
  const pts: RabbitStrobePoint[] = [];

  for (let i = 0; i < count; i++) {
    const distanceM = (i + 1) * stepM;
    const p = destinationPoint(threshold.lat, threshold.lng, oppHdg, distanceM);
    pts.push({
      index: i,
      distanceM,
      lat: p.lat,
      lng: p.lng,
      elevM: airport.elevationM + 3.2,
    });
  }
  return pts;
}

/**
 * Computes instantaneous flash intensity for a single sequenced approach strobe.
 * The traveling flash wave moves strictly inward (outermost index -> threshold index 0)
 * roughly once every 0.9 seconds.
 */
export function computeRabbitStrobeBrightness(
  index: number,
  count: number,
  timeSec: number,
  lowVisOrNight: boolean,
): RabbitStrobePulse {
  const safeCount = Math.max(1, count);
  const cycleHz = lowVisOrNight ? 1.25 : 1.05;
  const phase = ((timeSec * cycleHz) % 1 + 1) % 1; // 0..1
  // Travel position moves from safeCount-1 (outer) down to 0 (threshold)
  const wavePos = (1 - phase) * (safeCount - 1);
  const dist = Math.abs(index - wavePos);
  const isPeak = dist < 0.55;
  const trail =
    index >= wavePos
      ? Math.exp(-Math.pow((index - wavePos) / 1.05, 2))
      : Math.exp(-Math.pow((wavePos - index) / 0.38, 2));

  const baseAlpha = lowVisOrNight ? 0.36 : 0.22;
  const alpha = Math.max(0, Math.min(1, baseAlpha + trail * (lowVisOrNight ? 0.64 : 0.72)));
  const pixelSize = Math.round(
    (lowVisOrNight ? 8 : 6) + trail * (lowVisOrNight ? 9 : 7),
  );
  return { alpha: Number(alpha.toFixed(3)), pixelSize, isPeak };
}

export type ApproachAtcMilestoneId =
  | 'established'
  | 'cleared'
  | 'short-final'
  | 'touchdown';

export interface ApproachAtcCue {
  key: string;
  milestone: ApproachAtcMilestoneId;
  badge: string;
  message: AtcMessage;
}

export interface EvaluateApproachAtcParams {
  airport: AirportRunway;
  runwayEnd: ApproachRunwayEnd;
  callsign: string;
  distanceToThresholdM: number;
  aglM: number;
  windCrosswindKt: number;
  gearDown: boolean;
  flapsDeg: number;
  isLowVisOrNight: boolean;
  justTouchedDown: boolean;
  firedKeys: ReadonlySet<string>;
}

/**
 * Pure deterministic Tower/Approach ATC milestone evaluator that emits realistic
 * radio clearance and short-final callouts exactly once per approach leg.
 */
export function evaluateApproachAtcMilestone(
  params: EvaluateApproachAtcParams,
): ApproachAtcCue | null {
  const {
    airport,
    runwayEnd,
    callsign,
    distanceToThresholdM,
    aglM,
    windCrosswindKt,
    gearDown,
    flapsDeg,
    isLowVisOrNight,
    justTouchedDown,
    firedKeys,
  } = params;

  const labels = getRunwayEndLabels(airport);
  const rwyLabel = runwayEnd === 'reciprocal' ? labels.reciprocal : labels.primary;
  const rawFreq = airport.ilsFreqMhz ?? '118.10';
  const freqDisplay = /mhz/i.test(rawFreq) ? rawFreq : `${rawFreq} MHz`;
  const windKt = Math.abs(Math.round(windCrosswindKt));
  const keyPrefix = `${airport.icao}:${runwayEnd}`;

  const makeMsg = (facility: string, text: string, idSuffix: string): AtcMessage => ({
    id: `atc-app-${airport.icao}-${idSuffix}-${Date.now()}`,
    icao: airport.icao,
    facility: `${airport.icao} ${facility}`,
    frequencyMhz: freqDisplay,
    text,
    timestamp: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
  });

  if (justTouchedDown) {
    const key = `${keyPrefix}:touchdown`;
    if (firedKeys.has(key)) return null;
    return {
      key,
      milestone: 'touchdown',
      badge: `RWY ${rwyLabel} ROLLOUT`,
      message: makeMsg(
        'Tower',
        `${callsign}, welcome to ${airport.icao}, spoilers and reverse thrust available, vacate next taxiway when clear.`,
        'td',
      ),
    };
  }

  // Only emit airborne approach milestones when actually flying
  if (aglM < 12) return null;

  if (distanceToThresholdM <= 1350 && distanceToThresholdM >= 220) {
    const key = `${keyPrefix}:short-final`;
    if (firedKeys.has(key)) return null;
    const gearNote = gearDown ? 'gear verified down' : 'check gear down';
    const flapNote = flapsDeg >= 25 ? `flaps ${flapsDeg}` : 'check landing flaps';
    return {
      key,
      milestone: 'short-final',
      badge: 'SHORT FINAL',
      message: makeMsg(
        'Tower',
        `${callsign}, short final runway ${rwyLabel}, ${gearNote}, ${flapNote}, wind ${windKt} kt.`,
        'sf',
      ),
    };
  }

  if (distanceToThresholdM <= 4200 && distanceToThresholdM > 1400) {
    const key = `${keyPrefix}:cleared`;
    if (firedKeys.has(key)) return null;
    const lightsNote = isLowVisOrNight ? ' sequenced approach strobes bright,' : '';
    return {
      key,
      milestone: 'cleared',
      badge: `CLR RWY ${rwyLabel}`,
      message: makeMsg(
        'Tower',
        `${callsign}, cleared to land runway ${rwyLabel},${lightsNote} crosswind ${windKt} kt, altimeter 29.92.`,
        'clr',
      ),
    };
  }

  if (distanceToThresholdM <= 7800 && distanceToThresholdM > 4300) {
    const key = `${keyPrefix}:established`;
    if (firedKeys.has(key)) return null;
    return {
      key,
      milestone: 'established',
      badge: `APP RWY ${rwyLabel}`,
      message: makeMsg(
        'Approach',
        `${callsign}, radar contact established final runway ${rwyLabel}, ${Math.round(
          distanceToThresholdM / 1000,
        )} km out, contact tower on ${freqDisplay}.`,
        'est',
      ),
    };
  }

  return null;
}

export interface LandingBeamStyle {
  alpha: number;
  reachM: number;
  spreadM: number;
  colorHex: string;
}

/**
 * Computes ground-projected landing light beam intensity and footprint, amplifying
 * visibility during night/dusk/low-visibility approaches and tinting warm amber when
 * reverse-thrust rollout wash is active on the runway.
 */
export function computeLandingBeamStyle(params: {
  isGroundVehicle: boolean;
  isNight: boolean;
  phaseLabel: string;
  ifrRestricted: boolean;
  aglM: number;
  reverserActive: boolean;
}): LandingBeamStyle {
  const { isGroundVehicle, isNight, phaseLabel, ifrRestricted, aglM, reverserActive } = params;
  const lowVis =
    isNight || phaseLabel === 'Dusk' || ifrRestricted;
  const twilight = phaseLabel === 'Sunset' || phaseLabel === 'Dawn';

  const alpha = reverserActive && aglM <= 5
    ? 0.44
    : lowVis
      ? 0.48
      : twilight
        ? 0.30
        : 0.18;

  const reachM = isGroundVehicle
    ? 92
    : lowVis
      ? Math.max(150, Math.min(460, aglM * 1.2 + 125))
      : Math.max(105, Math.min(340, aglM * 0.95 + 80));

  const spreadM = isGroundVehicle
    ? 14
    : lowVis
      ? Math.max(26, Math.min(82, aglM * 0.18 + 24))
      : Math.max(20, Math.min(64, aglM * 0.14 + 16));

  const colorHex = reverserActive && aglM <= 5 ? '#fbbf24' : lowVis ? '#fef9c3' : '#fef08a';
  return { alpha, reachM, spreadM, colorHex };
}
