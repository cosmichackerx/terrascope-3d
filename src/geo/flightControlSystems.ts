import { clamp, computeBearingDeg, destinationPoint, haversineMeters, normalizeAngleDeg } from './geodesy';
import type {
  AirportRunway,
  AutopilotState,
  FlapSetting,
  PilotInput,
  TerrainWaypoint,
  TrackedVehicle,
} from './types';

export const FLAP_NOTCHES: FlapSetting[] = [0, 10, 25, 40];

export function cycleFlapSetting(current: FlapSetting = 0, dir: 1 | -1 = 1): FlapSetting {
  const idx = FLAP_NOTCHES.indexOf(current);
  const safeIdx = idx === -1 ? 0 : idx;
  const next = clamp(safeIdx + dir, 0, FLAP_NOTCHES.length - 1);
  return FLAP_NOTCHES[next];
}

/**
 * Toggles thrust reverser rollout deceleration cleanly: can be engaged on ground
 * rollout (or disarmed anytime), refusing unsafe mid-air deployment.
 */
export function toggleThrustReverser(
  current: boolean | undefined,
  aglM: number,
  speedKnots: number,
): boolean {
  if (current) return false;
  return aglM <= 4.5 && speedKnots >= 8;
}

/**
 * Returns ground rollout deceleration rate (per-second exponential blend factor)
 * factoring wheel brakes, spoilers, low throttle, and reverse thrust.
 */
export function computeRolloutDecelRate(params: {
  brakeActive: boolean;
  throttle: number;
  airbrakeActive: boolean;
  reverserActive: boolean;
  autoRolloutBrake: boolean;
}): number {
  const { brakeActive, throttle, airbrakeActive, reverserActive, autoRolloutBrake } = params;
  if (!brakeActive && throttle >= 28 && !autoRolloutBrake && !reverserActive) {
    return 1.15;
  }
  let rate = brakeActive || throttle < 28 ? 2.35 : 1.35;
  if (airbrakeActive) rate += 0.55;
  if (reverserActive) rate += 1.45;
  return Number(rate.toFixed(2));
}

export function createDefaultAutopilot(vehicle?: TrackedVehicle): AutopilotState {
  return {
    enabled: false,
    hdgHoldDeg: vehicle ? Math.round(vehicle.headingDeg) : 0,
    altHoldFt: vehicle ? Math.round(vehicle.altitudeM * 3.28084) : 8500,
    vsHoldFpm: 0,
    navMode: false,
    approachMode: false,
  };
}

/**
 * Pure ILS Localizer + 3° Glide-Slope auto-capture controller.
 * Commands smooth roll intercept to nullify localizer dot deviation and pitch
 * trim to hold ideal glide-slope angle until flare/touchdown (<4m AGL).
 */
export function computeIlsCaptureCommands(
  vehicle: TrackedVehicle,
  runways: AirportRunway[],
): {
  captured: boolean;
  turnCommand: number;
  pitchCommand: number;
  targetHeadingDeg: number | null;
  targetLabel: string | null;
} {
  if (vehicle.aglM <= 4.0 || vehicle.crashed) {
    return {
      captured: false,
      turnCommand: 0,
      pitchCommand: 0,
      targetHeadingDeg: null,
      targetLabel: null,
    };
  }
  const ils = computeIlsGuidance(vehicle, runways, 32_000);
  if (!ils) {
    return {
      captured: false,
      turnCommand: 0,
      pitchCommand: 0,
      targetHeadingDeg: null,
      targetLabel: null,
    };
  }

  // Intercept angle proportional to localizer dots (capped at ±24°)
  const interceptOffsetDeg = clamp(ils.localizerDots * 10, -24, 24);
  const desiredHeadingDeg = normalizeAngleDeg(ils.runwayHeadingDeg + interceptOffsetDeg);
  const rawDiff = normalizeAngleDeg(desiredHeadingDeg) - normalizeAngleDeg(vehicle.headingDeg);
  const hdgError = rawDiff > 180 ? rawDiff - 360 : rawDiff < -180 ? rawDiff + 360 : rawDiff;
  const turnCommand = Math.abs(hdgError) < 0.8 ? 0 : clamp(hdgError / 24, -0.85, 0.85);

  // Target pitch tracks nominal -3° glide path corrected gently by vertical dot deviation
  const desiredPitchDeg = clamp(-2.8 - ils.glideSlopeDots * 1.5, -7, 4.5);
  const pitchCommand = clamp((desiredPitchDeg - vehicle.pitchDeg) / 9.5, -0.5, 0.5);

  return {
    captured: true,
    turnCommand,
    pitchCommand,
    targetHeadingDeg: Math.round(desiredHeadingDeg),
    targetLabel: `ILS ${ils.runwayIcao}`,
  };
}

/**
 * Computes automated roll/pitch commands for Autopilot HDG/ALT/VS/NAV/APPR Hold.
 * Manual pitch or turn input cleanly yields control to the pilot without fighting stick feel.
 */
export function computeAutopilotCommands(
  vehicle: TrackedVehicle,
  input: PilotInput,
  waypoints: TerrainWaypoint[],
  runways: AirportRunway[] = [],
): {
  active: boolean;
  targetHeadingDeg: number | null;
  turnCommand: number; // -1..1
  pitchCommand: number; // -1..1
  navTargetLabel: string | null;
} {
  const ap = vehicle.autopilot;
  if (!ap?.enabled || vehicle.crashed) {
    return {
      active: false,
      targetHeadingDeg: null,
      turnCommand: 0,
      pitchCommand: 0,
      navTargetLabel: null,
    };
  }

  const manualSteer =
    input.turnLeft ||
    input.turnRight ||
    input.pitchUp ||
    input.pitchDown ||
    Math.abs(input.analogRoll ?? 0) > 0.15 ||
    Math.abs(input.analogPitch ?? 0) > 0.15;

  if (manualSteer) {
    return {
      active: false,
      targetHeadingDeg: ap.hdgHoldDeg,
      turnCommand: 0,
      pitchCommand: 0,
      navTargetLabel: null,
    };
  }

  let targetHeadingDeg = ap.hdgHoldDeg ?? vehicle.headingDeg;
  let targetAltM = ap.altHoldFt != null ? ap.altHoldFt / 3.28084 : vehicle.altitudeM;
  let navTargetLabel: string | null = null;

  if (ap.approachMode && runways.length > 0) {
    const ilsCmd = computeIlsCaptureCommands(vehicle, runways);
    if (ilsCmd.captured) {
      return {
        active: true,
        targetHeadingDeg: ilsCmd.targetHeadingDeg,
        turnCommand: ilsCmd.turnCommand,
        pitchCommand: ilsCmd.pitchCommand,
        navTargetLabel: ilsCmd.targetLabel,
      };
    }
  }

  if (ap.navMode && waypoints.length > 0) {
    const activeWp = waypoints[0];
    targetHeadingDeg = computeBearingDeg(vehicle.lat, vehicle.lng, activeWp.lat, activeWp.lng);
    targetAltM = activeWp.targetAltM;
    navTargetLabel = activeWp.label;
  } else if (ap.navMode && vehicle.route.length > 0) {
    const wp = vehicle.route[vehicle.routeIndex % vehicle.route.length];
    targetHeadingDeg = computeBearingDeg(vehicle.lat, vehicle.lng, wp.lat, wp.lng);
    targetAltM = wp.altM;
    navTargetLabel = `LEG ${vehicle.routeIndex + 1}`;
  }

  // Signed heading delta [-180..180]
  const rawDiff = normalizeAngleDeg(targetHeadingDeg) - normalizeAngleDeg(vehicle.headingDeg);
  const hdgError = rawDiff > 180 ? rawDiff - 360 : rawDiff < -180 ? rawDiff + 360 : rawDiff;
  const turnCommand = Math.abs(hdgError) < 1.2 ? 0 : clamp(hdgError / 22, -0.75, 0.75);

  let pitchCommand = 0;
  if (ap.vsHoldFpm != null && Math.abs(ap.vsHoldFpm) > 40) {
    const vsError = ap.vsHoldFpm - vehicle.verticalSpeedFpm;
    pitchCommand = clamp(vsError / 900, -0.65, 0.65);
  } else {
    const altErrorM = targetAltM - vehicle.altitudeM;
    const desiredPitch = clamp(altErrorM / 35, -10, 12);
    pitchCommand = clamp((desiredPitch - vehicle.pitchDeg) / 10, -0.6, 0.6);
  }

  return {
    active: true,
    targetHeadingDeg: Math.round(normalizeAngleDeg(targetHeadingDeg)),
    turnCommand,
    pitchCommand,
    navTargetLabel,
  };
}

export interface IlsGuidance {
  runwayIcao: string;
  runwayName: string;
  distanceKm: number;
  bearingToRunwayDeg: number;
  runwayHeadingDeg: number;
  /** Lateral deviation in ILS dots (-2.5 full left .. +2.5 full right) */
  localizerDots: number;
  /** Vertical deviation in ILS dots (-2.5 too low .. +2.5 too high) */
  glideSlopeDots: number;
  /** 4-light Precision Approach Path Indicator ('white' = high, 'red' = low) */
  papiLights: ['white' | 'red', 'white' | 'red', 'white' | 'red', 'white' | 'red'];
  onGlidePath: boolean;
}

/**
 * Evaluates precision ILS localizer, 3-degree glide slope, and 4-light PAPI guidance
 * when an aircraft is within 28 km of an airport runway.
 */
export function computeIlsGuidance(
  vehicle: TrackedVehicle,
  runways: AirportRunway[],
  maxRangeM = 28_000,
): IlsGuidance | null {
  if (vehicle.type !== 'aeroplane' && vehicle.type !== 'helicopter' && vehicle.type !== 'fighter') return null;
  if (runways.length === 0) return null;

  let nearest: AirportRunway | null = null;
  let minDist = Infinity;
  for (const r of runways) {
    const d = haversineMeters(vehicle.lat, vehicle.lng, r.lat, r.lng);
    if (d < minDist) {
      minDist = d;
      nearest = r;
    }
  }
  if (!nearest || minDist > maxRangeM) return null;

  // Anchor glide slope & range to the approach threshold (half runway length before midpoint)
  const threshold = destinationPoint(
    nearest.lat,
    nearest.lng,
    normalizeAngleDeg(nearest.headingDeg + 180),
    nearest.lengthM * 0.5,
  );
  const thresholdDistM = haversineMeters(vehicle.lat, vehicle.lng, threshold.lat, threshold.lng);
  const bearingToRunwayDeg = computeBearingDeg(vehicle.lat, vehicle.lng, nearest.lat, nearest.lng);
  const rawDiff = normalizeAngleDeg(bearingToRunwayDeg) - normalizeAngleDeg(nearest.headingDeg);
  const signedLocDeg = rawDiff > 180 ? rawDiff - 360 : rawDiff < -180 ? rawDiff + 360 : rawDiff;
  // Localizer full-scale deflection at ±5°
  const localizerDots = Number(clamp(signedLocDeg / 2.2, -2.5, 2.5).toFixed(2));

  // Ideal 3° glide path above threshold elevation + 12m crossing height
  const targetGlideAltM = nearest.elevationM + 12 + thresholdDistM * Math.tan((3 * Math.PI) / 180);
  const altDiffM = vehicle.altitudeM - targetGlideAltM;
  const angularErrDeg = (Math.atan2(altDiffM, Math.max(250, thresholdDistM)) * 180) / Math.PI;
  // Glide slope full-scale at ±1.0°
  const glideSlopeDots = Number(clamp(angularErrDeg / 0.42, -2.5, 2.5).toFixed(2));

  // 4-light PAPI angles (2.5°, 2.83°, 3.17°, 3.5°)
  const glideAngleDeg = 3.0 + angularErrDeg;
  const papiLights: ['white' | 'red', 'white' | 'red', 'white' | 'red', 'white' | 'red'] = [
    glideAngleDeg >= 2.5 ? 'white' : 'red',
    glideAngleDeg >= 2.83 ? 'white' : 'red',
    glideAngleDeg >= 3.17 ? 'white' : 'red',
    glideAngleDeg >= 3.5 ? 'white' : 'red',
  ];

  const onGlidePath = Math.abs(localizerDots) <= 1.0 && Math.abs(glideSlopeDots) <= 1.0;

  return {
    runwayIcao: nearest.icao,
    runwayName: nearest.name,
    distanceKm: Number((thresholdDistM / 1000).toFixed(1)),
    bearingToRunwayDeg: Math.round(bearingToRunwayDeg),
    runwayHeadingDeg: nearest.headingDeg,
    localizerDots,
    glideSlopeDots,
    papiLights,
    onGlidePath,
  };
}

/**
 * Evaluates structural airframe stress, gear overload, and engine flameout conditions.
 */
export function evaluateVehicleDamage(
  vehicle: TrackedVehicle,
  dtSec: number,
  touchdownFpm?: number,
): {
  airframeDamagePct: number;
  gearDamaged: boolean;
  engineFlameout: boolean;
} {
  let damage = vehicle.airframeDamagePct ?? 0;
  let gearDamaged = Boolean(vehicle.gearDamaged);
  let engineFlameout = Boolean(vehicle.engineFlameout);

  // Over-G structural stress above 4.5G (fighters withstand up to 8.5G)
  const gLimit = vehicle.type === 'fighter' ? 8.5 : 4.5;
  if (vehicle.gForce > gLimit) {
    damage = clamp(damage + (vehicle.gForce - (gLimit - 0.1)) * 5.5 * dtSec, 0, 100);
  }

  // Hard landing impact stress without fatal crash
  if (typeof touchdownFpm === 'number' && touchdownFpm < -680 && touchdownFpm >= -1150) {
    const impactSeverity = Math.abs(touchdownFpm + 680) / 470;
    damage = clamp(damage + 12 + impactSeverity * 22, 0, 100);
    if (impactSeverity > 0.55) {
      gearDamaged = true;
    }
  }

  // Severe thermal overload or high icing + over-throttle can trigger flameout
  if (vehicle.engineTempC >= 124 || (vehicle.icingLevel > 0.88 && vehicle.throttle > 92)) {
    engineFlameout = true;
  }

  return {
    airframeDamagePct: Number(damage.toFixed(1)),
    gearDamaged,
    engineFlameout,
  };
}

export interface ApproachProfileGuidance {
  mode: 'high-alt-ils' | 'low-alt-tactical';
  targetLabel: string;
  targetKind: 'runway' | 'landing-zone' | 'waypoint';
  distanceKm: number;
  bearingDeg: number;
  alignedHeadingDeg: number;
  glideAngleDeg: number;
  localizerDots: number;
  glideSlopeDots: number;
  papiLights: ['white' | 'red', 'white' | 'red', 'white' | 'red', 'white' | 'red'];
  onGlidePath: boolean;
  /** Recommended Top-of-Descent distance (km) for high-altitude 3:1 rule */
  todDistanceKm: number;
  /** Target vertical speed (FPM) to hold ideal approach slope */
  targetVerticalSpeedFpm: number;
  /** Recommended target airspeed (knots) for current approach distance */
  targetApproachSpeedKt: number;
  /** Short pilot cue: 'CRUISE · TOD 18km', 'ON GLIDE', 'FLARE <50FT', 'IGE CUSHION', 'HOVER DECEL' */
  phaseCue: string;
}

/**
 * Unified Dual-Altitude Approach & Descent Director:
 * - 'high-alt-ils': Top-of-Descent (3:1 rule) + 3.0deg Precision ILS Runway / Waypoint approach up to 65 km
 * - 'low-alt-tactical': Steep 6.0deg obstacle-clearing tactical/rotary approach to nearest flat/moderate LZ or strip up to 18 km
 */
export function computeApproachGuidance(
  vehicle: TrackedVehicle,
  runways: AirportRunway[],
  landingZones: Array<{ id: string; label: string; lat: number; lng: number; elevM: number; status: string }> = [],
  waypoints: TerrainWaypoint[] = [],
  modeOverride?: 'high-alt-ils' | 'low-alt-tactical',
): ApproachProfileGuidance | null {
  if (vehicle.type !== 'aeroplane' && vehicle.type !== 'helicopter' && vehicle.type !== 'fighter') return null;

  const mode: 'high-alt-ils' | 'low-alt-tactical' =
    modeOverride ?? (vehicle.type === 'helicopter' || vehicle.aglM < 650 ? 'low-alt-tactical' : 'high-alt-ils');

  const glideAngleDeg = mode === 'low-alt-tactical' ? 6.0 : 3.0;
  const maxRangeM = mode === 'low-alt-tactical' ? 22_000 : 65_000;

  let targetLabel = '';
  let targetKind: 'runway' | 'landing-zone' | 'waypoint' = 'runway';
  let targetLat = 0;
  let targetLng = 0;
  let targetElevM = 0;
  let alignedHeadingDeg = vehicle.headingDeg;
  let minDist = Infinity;

  if (mode === 'low-alt-tactical') {
    for (const lz of landingZones) {
      if (lz.status === 'HAZARD') continue;
      const d = haversineMeters(vehicle.lat, vehicle.lng, lz.lat, lz.lng);
      if (d < minDist) {
        minDist = d;
        targetLabel = lz.label;
        targetKind = 'landing-zone';
        targetLat = lz.lat;
        targetLng = lz.lng;
        targetElevM = lz.elevM;
        alignedHeadingDeg = computeBearingDeg(vehicle.lat, vehicle.lng, lz.lat, lz.lng);
      }
    }
  }

  for (const r of runways) {
    const threshold = destinationPoint(
      r.lat,
      r.lng,
      normalizeAngleDeg(r.headingDeg + 180),
      r.lengthM * 0.5,
    );
    const d = haversineMeters(vehicle.lat, vehicle.lng, threshold.lat, threshold.lng);
    if (d < minDist) {
      minDist = d;
      targetLabel = `${r.icao} RWY ${String(Math.round(r.headingDeg / 10)).padStart(2, '0')}`;
      targetKind = 'runway';
      targetLat = threshold.lat;
      targetLng = threshold.lng;
      targetElevM = r.elevationM;
      alignedHeadingDeg = r.headingDeg;
    }
  }

  if (!Number.isFinite(minDist) && waypoints.length > 0) {
    const wp = waypoints[0];
    minDist = haversineMeters(vehicle.lat, vehicle.lng, wp.lat, wp.lng);
    targetLabel = wp.label;
    targetKind = 'waypoint';
    targetLat = wp.lat;
    targetLng = wp.lng;
    targetElevM = wp.elevationM;
    alignedHeadingDeg = computeBearingDeg(vehicle.lat, vehicle.lng, wp.lat, wp.lng);
  }

  if (!Number.isFinite(minDist) || minDist > maxRangeM) return null;

  const bearingDeg = computeBearingDeg(vehicle.lat, vehicle.lng, targetLat, targetLng);
  const rawDiff = normalizeAngleDeg(bearingDeg) - normalizeAngleDeg(alignedHeadingDeg);
  const signedLocDeg = rawDiff > 180 ? rawDiff - 360 : rawDiff < -180 ? rawDiff + 360 : rawDiff;
  const locScale = mode === 'low-alt-tactical' ? 4.5 : 2.2;
  const localizerDots = Number(clamp(signedLocDeg / locScale, -2.5, 2.5).toFixed(2));

  const crossingM = mode === 'low-alt-tactical' ? 8 : 12;
  const targetGlideAltM = targetElevM + crossingM + minDist * Math.tan((glideAngleDeg * Math.PI) / 180);
  const altDiffM = vehicle.altitudeM - targetGlideAltM;
  const angularErrDeg = (Math.atan2(altDiffM, Math.max(180, minDist)) * 180) / Math.PI;
  const gsScale = mode === 'low-alt-tactical' ? 0.85 : 0.42;
  const glideSlopeDots = Number(clamp(angularErrDeg / gsScale, -2.5, 2.5).toFixed(2));

  const actualAngleDeg = glideAngleDeg + angularErrDeg;
  const stepDeg = mode === 'low-alt-tactical' ? 0.65 : 0.33;
  const papiLights: ['white' | 'red', 'white' | 'red', 'white' | 'red', 'white' | 'red'] = [
    actualAngleDeg >= glideAngleDeg - stepDeg * 1.5 ? 'white' : 'red',
    actualAngleDeg >= glideAngleDeg - stepDeg * 0.5 ? 'white' : 'red',
    actualAngleDeg >= glideAngleDeg + stepDeg * 0.5 ? 'white' : 'red',
    actualAngleDeg >= glideAngleDeg + stepDeg * 1.5 ? 'white' : 'red',
  ];

  // Top-of-Descent distance rule: ~3 NM per 1000 ft for 3deg, ~1.5 NM per 1000 ft for 6deg
  const altAboveTargetFt = Math.max(0, (vehicle.altitudeM - targetElevM) * 3.28084);
  const nmPer1000Ft = mode === 'low-alt-tactical' ? 1.5 : 3.0;
  const todDistanceKm = Number(((altAboveTargetFt / 1000) * nmPer1000Ft * 1.852).toFixed(1));

  // Ideal vertical speed = groundSpeed(kt) * 101.27 * tan(glideAngle)
  const targetVerticalSpeedFpm = Math.round(
    -Math.max(40, vehicle.speedKnots) * 101.27 * Math.tan((glideAngleDeg * Math.PI) / 180),
  );

  const distKm = Number((minDist / 1000).toFixed(1));
  const targetApproachSpeedKt =
    vehicle.type === 'helicopter'
      ? Math.round(clamp(distKm * 22, 0, 88))
      : Math.round(clamp(78 + distKm * 7.5, 76, 175));

  const aglFt = vehicle.aglM * 3.28084;
  const onGlidePath = Math.abs(localizerDots) <= 1.0 && Math.abs(glideSlopeDots) <= 1.0;

  let phaseCue = 'ALIGN COURSE';
  if (vehicle.type === 'helicopter' && vehicle.aglM <= 15 && minDist < 600) {
    phaseCue = 'IGE CUSHION · SET DOWN';
  } else if (aglFt < 55 && minDist < 1200) {
    phaseCue = vehicle.type === 'helicopter' ? 'HOVER FLARE' : 'FLARE <50FT';
  } else if (distKm > todDistanceKm + 2.5 && vehicle.aglM > 1400) {
    phaseCue = `CRUISE · TOD ${(distKm - todDistanceKm).toFixed(1)}KM`;
  } else if (vehicle.type === 'helicopter' && distKm < 1.8 && vehicle.speedKnots > 42) {
    phaseCue = 'DECEL TO ETL / HOVER';
  } else if (onGlidePath) {
    phaseCue = `${glideAngleDeg.toFixed(0)}° ON GLIDE`;
  } else if (glideSlopeDots > 0.8) {
    phaseCue = `HIGH · PITCH ${targetVerticalSpeedFpm} FPM`;
  } else if (glideSlopeDots < -0.8) {
    phaseCue = 'LOW · ARREST SINK';
  }

  return {
    mode,
    targetLabel,
    targetKind,
    distanceKm: distKm,
    bearingDeg: Math.round(bearingDeg),
    alignedHeadingDeg: Math.round(alignedHeadingDeg),
    glideAngleDeg,
    localizerDots,
    glideSlopeDots,
    papiLights,
    onGlidePath,
    todDistanceKm,
    targetVerticalSpeedFpm,
    targetApproachSpeedKt,
    phaseCue,
  };
}

