import { clamp } from './geodesy';

export interface InstrumentSpringState {
  value: number;
  velocity: number;
}

export interface InstrumentSpringOptions {
  /** Angular natural frequency squared (rad^2 / s^2). Higher = snappier response. */
  stiffness?: number;
  /** Damping ratio (< 1 underdamped mechanical bounce, 1 critically damped). */
  dampingRatio?: number;
  /** Optional velocity clamp in units/sec to prevent wild excursions on vehicle teleports. */
  maxVelocity?: number;
  /** Threshold distance beyond which the spring snaps cleanly instead of winding up. */
  snapDistance?: number;
}

/**
 * Second-order damped spring-mass integrator with fixed internal sub-stepping
 * for unconditionally smooth, framerate-independent cockpit instrument motion.
 */
export function stepInstrumentSpring(
  state: InstrumentSpringState,
  target: number,
  dtSec: number,
  options: InstrumentSpringOptions = {},
): InstrumentSpringState {
  if (!Number.isFinite(target)) {
    return state;
  }
  if (!Number.isFinite(state.value) || !Number.isFinite(state.velocity)) {
    return { value: target, velocity: 0 };
  }

  const snapDist = options.snapDistance ?? Infinity;
  if (Math.abs(target - state.value) > snapDist) {
    return { value: target, velocity: 0 };
  }

  const dtTotal = clamp(dtSec, 0.0005, 0.1);
  const stiffness = clamp(options.stiffness ?? 78, 12, 320);
  const omega = Math.sqrt(stiffness);
  const zeta = clamp(options.dampingRatio ?? 0.72, 0.25, 1.5);
  const dampingCoeff = 2 * zeta * omega;
  const maxVel = options.maxVelocity ?? Infinity;

  const steps = dtTotal > 0.012 ? Math.ceil(dtTotal / 0.008) : 1;
  const subDt = dtTotal / steps;

  let x = state.value;
  let v = state.velocity;

  for (let i = 0; i < steps; i++) {
    const accel = stiffness * (target - x) - dampingCoeff * v;
    v = clamp(v + accel * subDt, -maxVel, maxVel);
    x += v * subDt;
  }

  if (Math.abs(target - x) < 1e-4 && Math.abs(v) < 1e-4) {
    return { value: target, velocity: 0 };
  }

  return { value: x, velocity: v };
}

export interface MechanicalShutterInput {
  instrument: 'airspeed' | 'altimeter';
  sensorEffectiveness: number;
  crashed: boolean;
  /** 0 at vehicle init / mode switch -> 1 when calibration aperture finishes opening */
  bootProgress: number;
  altitudeFt: number;
  speedKnots: number;
  stallWarning: boolean;
  /** Current spring rate of change (kts/s or ft/s) */
  springVelocity: number;
}

export interface MechanicalShutterState {
  /** 0 = completely open aperture, 1 = completely closed split shutter blades */
  bladeClosure: number;
  /** Upper mechanical shutter blade translateY % (-100 open .. 0 closed at center) */
  upperBladeY: number;
  /** Lower mechanical shutter blade translateY % (+100 open .. 0 closed at center) */
  lowerBladeY: number;
  /** Diagonal hazard/INOP flag slide-in ratio [0..1] */
  warningFlagRatio: number;
  /** Altimeter 10,000 ft hatched barber-pole shutter visibility [0..1] */
  tenThousandHatchedRatio: number;
  /** Mechanical bezel micro-tilt in degrees induced by spring acceleration */
  pointerTiltDeg: number;
  /** Vertical predictor trend bar height in SVG px (-44..+44) */
  trendBarPx: number;
  /** Compact mechanical status stencil printed on shutter flag if visible */
  shutterFlagText: 'INOP' | 'PITOT' | 'STALL' | 'CAL' | null;
}

/**
 * Computes physical split-blade shutter positions, 10,000ft barber-pole flag reveal,
 * pointer spring tilt, and trend vector geometry for flight HUD instruments.
 */
export function computeMechanicalShutterState(
  input: MechanicalShutterInput,
): MechanicalShutterState {
  const boot = clamp(input.bootProgress, 0, 1);
  // Smooth ease-out mechanical aperture iris opening over first 0.5s
  const bootClosure = boot < 1 ? Math.pow(1 - boot, 2.2) : 0;

  const sensorFail = clamp((0.84 - input.sensorEffectiveness) / 0.45, 0, 1);
  const crashedClosure = input.crashed ? 0.92 : 0;
  const bladeClosure = Number(
    clamp(Math.max(bootClosure, crashedClosure, sensorFail * 0.48), 0, 1).toFixed(4),
  );
  const apertureOpen = 1 - bladeClosure;

  const warningFlagRatio = Number(
    clamp(
      input.crashed ? 1 : Math.max(sensorFail, input.stallWarning && input.instrument === 'airspeed' ? 0.55 : 0),
      0,
      1,
    ).toFixed(4),
  );

  // Classic EFIS / mechanical altimeter 10,000-ft hatched green-amber barber pole shutter
  const tenThousandHatchedRatio =
    input.instrument === 'altimeter'
      ? Number(clamp(1 - (input.altitudeFt - 9400) / 700, 0, 1).toFixed(4))
      : 0;

  const maxTrendRate = input.instrument === 'airspeed' ? 35 : 90;
  const trendBarPx = Number(
    clamp((input.springVelocity / maxTrendRate) * 44, -44, 44).toFixed(2),
  );

  const tiltGain = input.instrument === 'airspeed' ? 0.14 : 0.045;
  const pointerTiltDeg = Number(
    clamp(-input.springVelocity * tiltGain, -5.5, 5.5).toFixed(3),
  );

  let shutterFlagText: MechanicalShutterState['shutterFlagText'] = null;
  if (input.crashed) {
    shutterFlagText = 'INOP';
  } else if (boot < 0.45) {
    shutterFlagText = 'CAL';
  } else if (input.sensorEffectiveness < 0.82) {
    shutterFlagText = 'PITOT';
  } else if (input.instrument === 'airspeed' && input.stallWarning) {
    shutterFlagText = 'STALL';
  }

  return {
    bladeClosure,
    upperBladeY: Number((-100 * apertureOpen).toFixed(2)),
    lowerBladeY: Number((100 * apertureOpen).toFixed(2)),
    warningFlagRatio,
    tenThousandHatchedRatio,
    pointerTiltDeg,
    trendBarPx,
    shutterFlagText,
  };
}

export interface WindFieldVisualPreset {
  effectiveSpeedKnots: number;
  effectiveTurbulence: number;
  tailRgba: readonly [number, number, number, number];
  headRgba: readonly [number, number, number, number];
  streakLengthMultiplier: number;
  ribbonThicknessMultiplier: number;
  verticalTiltRatio: number;
}

/**
 * Derives expressive, weather-reactive volumetric 3D wind stream dynamics and colors
 * consistently for both Pilot Mode and Explorer Mode across all weather conditions.
 */
export function computeWeatherWindVisuals(
  weather: 'clear' | 'clouds' | 'rain' | 'storm' | 'snow',
  baseSpeedKnots: number,
  baseTurbulence: number,
): WindFieldVisualPreset {
  const safeSpeed = Math.max(6, baseSpeedKnots);
  const safeTurb = clamp(baseTurbulence, 0.05, 1);

  switch (weather) {
    case 'storm':
      return {
        effectiveSpeedKnots: Math.max(safeSpeed, 46),
        effectiveTurbulence: Math.max(safeTurb, 0.78),
        tailRgba: [0.35, 0.78, 0.98, 0.18],
        headRgba: [0.98, 0.78, 0.34, 0.9],
        streakLengthMultiplier: 1.48,
        ribbonThicknessMultiplier: 1.32,
        verticalTiltRatio: -0.14,
      };
    case 'rain':
      return {
        effectiveSpeedKnots: Math.max(safeSpeed, 30),
        effectiveTurbulence: Math.max(safeTurb, 0.48),
        tailRgba: [0.24, 0.62, 0.96, 0.16],
        headRgba: [0.58, 0.86, 1.0, 0.82],
        streakLengthMultiplier: 1.24,
        ribbonThicknessMultiplier: 1.12,
        verticalTiltRatio: -0.09,
      };
    case 'snow':
      return {
        effectiveSpeedKnots: Math.max(safeSpeed * 0.85, 16),
        effectiveTurbulence: Math.max(safeTurb, 0.42),
        tailRgba: [0.68, 0.84, 0.98, 0.14],
        headRgba: [0.94, 0.98, 1.0, 0.8],
        streakLengthMultiplier: 0.95,
        ribbonThicknessMultiplier: 1.22,
        verticalTiltRatio: -0.06,
      };
    case 'clouds':
      return {
        effectiveSpeedKnots: Math.max(safeSpeed, 22),
        effectiveTurbulence: Math.max(safeTurb, 0.3),
        tailRgba: [0.22, 0.72, 0.96, 0.14],
        headRgba: [0.72, 0.92, 1.0, 0.76],
        streakLengthMultiplier: 1.08,
        ribbonThicknessMultiplier: 1.05,
        verticalTiltRatio: 0.02,
      };
    case 'clear':
    default:
      return {
        effectiveSpeedKnots: safeSpeed,
        effectiveTurbulence: safeTurb,
        tailRgba: [0.16, 0.68, 0.96, 0.12],
        headRgba: [0.46, 0.88, 1.0, 0.72],
        streakLengthMultiplier: 1.0,
        ribbonThicknessMultiplier: 1.0,
        verticalTiltRatio: 0.0,
      };
  }
}

/**
 * Unwraps cyclic 0..360 degree headings so CSS spring compass transitions take the
 * shortest angular delta across 359° <-> 001° without snapping backwards across the ribbon.
 */
export function unwrapCompassHeadingDeg(
  previousUnwrappedDeg: number | null,
  nextHeadingDeg: number,
): number {
  const safeNext = Number.isFinite(nextHeadingDeg) ? ((nextHeadingDeg % 360) + 360) % 360 : 0;
  if (previousUnwrappedDeg === null || !Number.isFinite(previousUnwrappedDeg)) {
    return safeNext;
  }
  const prevMod = ((previousUnwrappedDeg % 360) + 360) % 360;
  let delta = safeNext - prevMod;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return previousUnwrappedDeg + delta;
}

export type InstrumentNeonTone =
  | 'nominal'
  | 'locked'
  | 'climbing'
  | 'descending'
  | 'warning'
  | 'critical';

export interface InstrumentNeonStatus {
  tone: InstrumentNeonTone;
  label: string;
  accentHex: string;
  glowRgba: string;
  pulsing: boolean;
}

export interface InstrumentNeonInput {
  instrument: 'compass' | 'altimeter';
  crashed: boolean;
  sensorDegraded: boolean;
  autopilotEnabled?: boolean;
  autopilotNavMode?: boolean;
  gyroActive?: boolean;
  verticalSpeedFpm?: number;
  hudAccentHex?: string;
}

/**
 * Resolves the active glowing neon status badge (color, glow shadow, pulse state, and
 * non-hue-only explicit label) for the HUD compass tape and altimeter tape.
 */
export function computeInstrumentNeonStatus(
  input: InstrumentNeonInput,
): InstrumentNeonStatus {
  if (input.crashed) {
    return {
      tone: 'critical',
      label: 'INOP',
      accentHex: '#fb7185',
      glowRgba: 'rgba(251, 113, 133, 0.85)',
      pulsing: true,
    };
  }

  if (input.sensorDegraded) {
    return {
      tone: 'warning',
      label: input.instrument === 'altimeter' ? 'PITOT ICE' : 'SNS DEG',
      accentHex: '#22d3ee',
      glowRgba: 'rgba(34, 211, 238, 0.82)',
      pulsing: true,
    };
  }

  if (input.instrument === 'compass') {
    if (input.autopilotNavMode) {
      return {
        tone: 'locked',
        label: 'NAV TRK',
        accentHex: '#38bdf8',
        glowRgba: 'rgba(56, 189, 248, 0.88)',
        pulsing: false,
      };
    }
    if (input.autopilotEnabled) {
      return {
        tone: 'locked',
        label: 'HDG LOCK',
        accentHex: '#34d399',
        glowRgba: 'rgba(52, 211, 153, 0.88)',
        pulsing: false,
      };
    }
    if (input.gyroActive) {
      return {
        tone: 'locked',
        label: 'GYRO SYNC',
        accentHex: '#34d399',
        glowRgba: 'rgba(52, 211, 153, 0.8)',
        pulsing: false,
      };
    }
    const accent = input.hudAccentHex || '#34d399';
    return {
      tone: 'nominal',
      label: 'HDG LIVE',
      accentHex: accent,
      glowRgba: 'rgba(52, 211, 153, 0.72)',
      pulsing: false,
    };
  }

  // Altimeter status
  if (input.autopilotEnabled) {
    return {
      tone: 'locked',
      label: 'ALT HOLD',
      accentHex: '#34d399',
      glowRgba: 'rgba(52, 211, 153, 0.88)',
      pulsing: false,
    };
  }

  const vsi = input.verticalSpeedFpm ?? 0;
  if (vsi >= 240) {
    return {
      tone: 'climbing',
      label: 'CLIMB',
      accentHex: '#38bdf8',
      glowRgba: 'rgba(56, 189, 248, 0.82)',
      pulsing: false,
    };
  }
  if (vsi <= -240) {
    return {
      tone: 'descending',
      label: 'DESCENT',
      accentHex: '#fbbf24',
      glowRgba: 'rgba(251, 191, 36, 0.82)',
      pulsing: false,
    };
  }

  const accent = input.hudAccentHex || '#34d399';
  return {
    tone: 'nominal',
    label: 'ALT LIVE',
    accentHex: accent,
    glowRgba: 'rgba(52, 211, 153, 0.72)',
    pulsing: false,
  };
}
