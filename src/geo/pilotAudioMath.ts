import { clamp } from './geodesy';
import type { TrackedVehicle, VehicleType, WeatherMode } from './types';

export interface PilotAudioDynamics {
  /** Rate of change of speed in km/h per second (+ accelerating, - braking/decelerating) */
  accelKmhPerSec?: number;
  /** Whether pilot brake/deceleration input is actively pressed */
  braking?: boolean;
  /** Current local solar hour (0..24) used for ambient soundtrack mood */
  timeOfDayHours?: number;
  /** Whether speedbrake / spoilers are deployed (increases airflow rush) */
  airbrakeActive?: boolean;
  /** Whether reverse thrust is engaged during runway rollout */
  reverserActive?: boolean;
}

export interface TouchdownChirpParams {
  freqStartHz: number;
  freqEndHz: number;
  chirpGain: number;
  thumpGain: number;
  durationSec: number;
}

/**
 * Pure acoustic mapping for runway touchdown tire chirp + oleo strut thump,
 * scaling intensity naturally with sink rate and groundspeed.
 */
export function computeTouchdownChirpParams(
  verticalSpeedFpm: number,
  speedKnots: number,
): TouchdownChirpParams {
  const sinkNorm = clamp(Math.abs(verticalSpeedFpm) / 680, 0.2, 1.0);
  const spdNorm = clamp(speedKnots / 150, 0.25, 1.0);
  return {
    freqStartHz: Math.round(1450 + spdNorm * 680),
    freqEndHz: Math.round(720 + spdNorm * 220),
    chirpGain: Number((0.06 + spdNorm * 0.08 + sinkNorm * 0.04).toFixed(3)),
    thumpGain: Number((0.08 + sinkNorm * 0.14).toFixed(3)),
    durationSec: Number((0.16 + sinkNorm * 0.12).toFixed(3)),
  };
}

export interface VehicleGearRpmProfile {
  gear: number;
  rpmRatio: number; // 0..1
  decelFactor: number; // 0..1
}

export interface AmbientSoundtrackParams {
  subFreqHz: number;
  rootFreqHz: number;
  fifthFreqHz: number;
  ninthFreqHz: number;
  filterHz: number;
  padGain: number;
  shimmerHz: number;
  mood: 'dawn' | 'day' | 'dusk' | 'night';
}

export interface PilotWindAudioParams {
  /** Center frequency (Hz) of the aerodynamic wind bandpass filter */
  windFreqHz: number;
  /** Secondary high-shelf/lowpass cutoff (Hz) for air-rush brightness */
  windLowpassHz: number;
  /** Bandpass Q factor (higher = more whistling jet/slipstream tone at speed) */
  windQ: number;
  /** Wind gain (0.0 - 0.42) */
  windGain: number;
  /** Primary propulsion/exhaust fundamental frequency (Hz) */
  engineFreqHz: number;
  /** Harmonic overtone frequency (Hz) for multi-cylinder / turbine shimmer */
  engineHarmonicHz: number;
  /** Sub-octave rumble frequency (Hz) */
  engineSubHz: number;
  /** Engine lowpass cutoff (Hz) opening up during racing acceleration */
  engineFilterHz: number;
  /** Primary oscillator waveform */
  engineWaveform: OscillatorType;
  /** Primary propulsion/rotor gain (0.0 - 0.16) */
  engineGain: number;
  /** Secondary harmonic gain */
  engineHarmonicGain: number;
  /** Sub-bass rumble gain */
  engineSubGain: number;
  /** Tire road-roar / water hull splash / slipstream wake noise gain */
  wakeNoiseGain: number;
  /** Center frequency for road/water wake filter */
  wakeFilterHz: number;
  /** Simulated transmission gear (1..6 for car/bike, 0 otherwise) */
  gear: number;
  /** Deceleration exhaust overrun / engine-braking pulse intensity (0..1) */
  overrunIntensity: number;
  /** Helicopter rotor blade-slap LFO rate (Hz), 0 for non-rotary */
  rotorPulseHz: number;
}

const CAR_GEAR_BANDS = [0, 38, 74, 114, 154, 194, 245];
const BIKE_GEAR_BANDS = [0, 52, 96, 140, 182, 224, 280];

/**
 * Models discrete multi-speed gearbox shifting and deceleration overrun
 * so cars and sportbikes climb, shift, and downshift audibly as speed changes.
 */
export function computeVehicleGearRpm(
  type: VehicleType,
  speedKmh: number,
  throttle: number,
  accelKmhPerSec = 0,
): VehicleGearRpmProfile {
  const safeSpeed = Math.max(0, speedKmh);
  const throttleNorm = clamp(throttle / 100, 0, 1);
  const decelFactor = clamp((-accelKmhPerSec - 1.5) / 28, 0, 1);

  if (type === 'car' || type === 'bike') {
    const bands = type === 'bike' ? BIKE_GEAR_BANDS : CAR_GEAR_BANDS;
    let gear = 1;
    for (let g = 1; g < bands.length - 1; g++) {
      if (safeSpeed >= bands[g]) {
        gear = g + 1;
      }
    }
    const low = bands[gear - 1];
    const high = bands[gear];
    const inGearSpan = Math.max(12, high - low);
    const gearProgress = clamp((safeSpeed - low) / inGearSpan, 0, 1);
    const accelLoad = clamp(accelKmhPerSec / 35, -0.14, 0.22);
    const rpmRatio = clamp(
      0.2 + gearProgress * 0.64 + throttleNorm * 0.16 + accelLoad,
      0.12,
      1,
    );
    return { gear, rpmRatio: Number(rpmRatio.toFixed(3)), decelFactor: Number(decelFactor.toFixed(3)) };
  }

  const maxSpeed =
    type === 'fighter'
      ? 1650
      : type === 'aeroplane'
        ? 560
        : type === 'helicopter'
          ? 280
          : type === 'balloon'
            ? 65
            : 95;
  const speedRatio = clamp(safeSpeed / maxSpeed, 0, 1);
  const surge = clamp(accelKmhPerSec / 45, -0.12, 0.18);
  const rpmRatio = clamp(0.18 + throttleNorm * 0.56 + speedRatio * 0.26 + surge, 0.12, 1);
  return { gear: 0, rpmRatio: Number(rpmRatio.toFixed(3)), decelFactor: Number(decelFactor.toFixed(3)) };
}

/**
 * Maps altitude, weather, and local solar time into atmospheric ambient synth
 * chord voicings that complement wind and ATC radio without masking speech.
 */
export function computeAmbientSoundtrackParams(
  altitudeM: number,
  weather: WeatherMode = 'clear',
  timeOfDayHours = 12.5,
): AmbientSoundtrackParams {
  const hour = ((timeOfDayHours % 24) + 24) % 24;
  const mood: AmbientSoundtrackParams['mood'] =
    hour >= 5.2 && hour < 8.5
      ? 'dawn'
      : hour >= 8.5 && hour < 17.5
        ? 'day'
        : hour >= 17.5 && hour < 20.5
          ? 'dusk'
          : 'night';

  // Dsus2 (night/storm), Fmaj9 (dawn/dusk), Cmaj9 (day)
  let subFreqHz = 65.41; // C2
  let rootFreqHz = 130.81; // C3
  let fifthFreqHz = 196.0; // G3
  let ninthFreqHz = 293.66; // D4
  let baseCutoff = 680;

  if (mood === 'night' || weather === 'storm') {
    subFreqHz = 55.0; // A1
    rootFreqHz = 110.0; // A2
    fifthFreqHz = 164.81; // E3
    ninthFreqHz = 246.94; // B3
    baseCutoff = 470;
  } else if (mood === 'dawn' || mood === 'dusk') {
    subFreqHz = 58.27; // Bb1 / warm twilight
    rootFreqHz = 116.54; // Bb2
    fifthFreqHz = 174.61; // F3
    ninthFreqHz = 261.63; // C4
    baseCutoff = 590;
  }

  const altOpen = clamp(altitudeM / 6000, 0, 1) * 180;
  const weatherDarken = weather === 'rain' || weather === 'clouds' ? -80 : 0;

  return {
    subFreqHz,
    rootFreqHz,
    fifthFreqHz,
    ninthFreqHz,
    filterHz: Math.round(clamp(baseCutoff + altOpen + weatherDarken, 340, 1100)),
    padGain: weather === 'storm' ? 0.048 : 0.056,
    shimmerHz: mood === 'night' ? 0.08 : 0.13,
    mood,
  };
}

/**
 * Pure acoustic mapping from vehicle velocity, throttle, acceleration/braking,
 * type, and weather to multi-harmonic Web Audio engine + aerodynamic parameters.
 */
export function computePilotWindAudioParams(
  vehicle: Pick<
    TrackedVehicle,
    'type' | 'speedKnots' | 'speedKmh' | 'throttle' | 'rotorRpm' | 'engineRpm' | 'altitudeM'
  >,
  weather: WeatherMode = 'clear',
  dynamics: PilotAudioDynamics = {},
): PilotWindAudioParams {
  const throttleNorm = clamp(vehicle.throttle / 100, 0, 1);
  const accel = dynamics.accelKmhPerSec ?? 0;
  const braking = Boolean(dynamics.braking);
  const accelSurge = clamp(accel / 26, -0.45, 0.65);
  const gearProfile = computeVehicleGearRpm(vehicle.type, vehicle.speedKmh, vehicle.throttle, accel);

  const weatherGainBoost =
    weather === 'storm'
      ? 1.38
      : weather === 'rain'
        ? 1.18
        : weather === 'snow'
          ? 1.12
          : weather === 'clouds'
            ? 1.06
            : 1.0;

  const weatherFreqBoost = weather === 'storm' ? 1.16 : weather === 'rain' ? 1.06 : 1.0;

  let speedNorm = 0;
  let baseWindFreq = 260;
  let maxWindFreq = 1650;
  let engineFreqHz = 85;
  let engineHarmonicHz = 170;
  let engineSubHz = 42.5;
  let engineFilterHz = 360;
  let engineWaveform: OscillatorType = 'sawtooth';
  let engineGain = 0.03;
  let engineHarmonicGain = 0.015;
  let engineSubGain = 0.018;
  let wakeNoiseGain = 0.01;
  let wakeFilterHz = 340;
  let rotorPulseHz = 0;

  const decelFactor = clamp(gearProfile.decelFactor + (braking && vehicle.speedKmh > 12 ? 0.35 : 0), 0, 1);
  const accelOpenFactor = clamp(Math.max(0, accelSurge) + throttleNorm * 0.45, 0, 1.2);

  switch (vehicle.type) {
    case 'car': {
      speedNorm = clamp(vehicle.speedKmh / 215, 0, 1);
      baseWindFreq = 175;
      maxWindFreq = 1340;
      const telemetryRpm = clamp(((vehicle.engineRpm || 1200) - 850) / 6000, 0, 1);
      const effectiveRpm = clamp(gearProfile.rpmRatio * 0.65 + telemetryRpm * 0.35, 0.08, 1.05);
      // GT V6/I6 exhaust growl: 52 Hz idle -> 215 Hz redline
      engineFreqHz = 52 + effectiveRpm * 165;
      engineHarmonicHz = engineFreqHz * 1.5; // fifth harmonic growl
      engineSubHz = engineFreqHz * 0.5;
      engineWaveform = 'sawtooth';
      engineFilterHz = 280 + effectiveRpm * 760 + accelOpenFactor * 420 - decelFactor * 160;
      engineGain = 0.028 + throttleNorm * 0.045 + accelOpenFactor * 0.024 + decelFactor * 0.012;
      engineHarmonicGain = 0.012 + effectiveRpm * 0.026;
      engineSubGain = 0.024 + throttleNorm * 0.028;
      wakeNoiseGain = 0.01 + speedNorm * 0.055 + (braking && vehicle.speedKmh > 25 ? 0.028 : 0);
      wakeFilterHz = braking && vehicle.speedKmh > 25 ? 1450 : 280 + speedNorm * 460;
      break;
    }
    case 'bike': {
      speedNorm = clamp(vehicle.speedKmh / 255, 0, 1);
      baseWindFreq = 240;
      maxWindFreq = 1920;
      const telemetryRpm = clamp(((vehicle.engineRpm || 2000) - 1200) / 10300, 0, 1);
      const effectiveRpm = clamp(gearProfile.rpmRatio * 0.65 + telemetryRpm * 0.35, 0.1, 1.08);
      // High-revving inline-4 sportbike wail: 84 Hz idle -> 390 Hz screaming redline
      engineFreqHz = 84 + effectiveRpm * 305;
      engineHarmonicHz = engineFreqHz * 2.0; // crisp octave scream
      engineSubHz = engineFreqHz * 0.5;
      engineWaveform = 'sawtooth';
      engineFilterHz = 420 + effectiveRpm * 1350 + accelOpenFactor * 520 - decelFactor * 220;
      engineGain = 0.03 + throttleNorm * 0.048 + accelOpenFactor * 0.026 + decelFactor * 0.014;
      engineHarmonicGain = 0.018 + effectiveRpm * 0.032;
      engineSubGain = 0.016 + effectiveRpm * 0.018;
      wakeNoiseGain = 0.012 + speedNorm * 0.068 + (braking && vehicle.speedKmh > 30 ? 0.022 : 0);
      wakeFilterHz = braking && vehicle.speedKmh > 30 ? 1680 : 360 + speedNorm * 620;
      break;
    }
    case 'fighter': {
      speedNorm = clamp((vehicle.speedKnots - 95) / 760, 0, 1);
      const afterburnerBoost = throttleNorm >= 0.88 ? 1 : 0;
      baseWindFreq = 380;
      maxWindFreq = 2500;
      engineFreqHz = 115 + throttleNorm * 195 + speedNorm * 90 + afterburnerBoost * 36;
      engineHarmonicHz = engineFreqHz * 3.0; // screaming turbofan whine
      engineSubHz = 56 + throttleNorm * 34 + afterburnerBoost * 18; // afterburner rumble
      engineWaveform = 'sawtooth';
      engineFilterHz = 520 + throttleNorm * 1180 + afterburnerBoost * 460;
      engineGain = 0.036 + throttleNorm * 0.068 + afterburnerBoost * 0.026;
      engineHarmonicGain = 0.018 + throttleNorm * 0.036;
      engineSubGain = 0.028 + throttleNorm * 0.032 + afterburnerBoost * 0.02;
      wakeNoiseGain = 0.022 + speedNorm * 0.068 + afterburnerBoost * 0.042;
      wakeFilterHz = 720 + speedNorm * 1150 + afterburnerBoost * 240;
      break;
    }
    case 'aeroplane': {
      speedNorm = clamp((vehicle.speedKnots - 45) / 280, 0, 1);
      baseWindFreq = 320;
      maxWindFreq = 2200;
      engineFreqHz = 74 + throttleNorm * 116 + speedNorm * 38 + Math.max(0, accelSurge) * 18;
      engineHarmonicHz = engineFreqHz * 2.5; // turbine / prop overtone
      engineSubHz = engineFreqHz * 0.5;
      engineWaveform = 'sawtooth';
      engineFilterHz = 320 + throttleNorm * 540 + speedNorm * 220;
      engineGain = 0.026 + throttleNorm * 0.055;
      engineHarmonicGain = 0.012 + throttleNorm * 0.022;
      engineSubGain = 0.02 + speedNorm * 0.02;
      wakeNoiseGain = 0.015 + speedNorm * 0.04;
      wakeFilterHz = 520 + speedNorm * 700;
      break;
    }
    case 'helicopter': {
      speedNorm = clamp(vehicle.speedKnots / 155, 0, 1);
      baseWindFreq = 240;
      maxWindFreq = 1480;
      const rpmNorm = clamp((vehicle.rotorRpm || 96) / 105, 0.5, 1.12);
      engineFreqHz = 52 + throttleNorm * 46 * rpmNorm;
      engineHarmonicHz = 240 + throttleNorm * 180; // turboshaft whine
      engineSubHz = 27 + throttleNorm * 12; // rotor thump
      engineWaveform = 'sawtooth';
      engineFilterHz = 260 + throttleNorm * 380;
      engineGain = 0.044 + throttleNorm * 0.05;
      engineHarmonicGain = 0.01 + throttleNorm * 0.018;
      engineSubGain = 0.032 + throttleNorm * 0.024;
      rotorPulseHz = 6.2 + throttleNorm * 4.0;
      wakeNoiseGain = 0.018 + speedNorm * 0.03;
      wakeFilterHz = 300 + speedNorm * 420;
      break;
    }
    case 'balloon': {
      speedNorm = clamp(vehicle.speedKnots / 32, 0, 1);
      const burnerRoar = throttleNorm > 0.65 ? clamp((throttleNorm - 0.65) / 0.35, 0, 1) : 0;
      baseWindFreq = 155;
      maxWindFreq = 640;
      engineFreqHz = 62 + burnerRoar * 48;
      engineHarmonicHz = 140 + burnerRoar * 110;
      engineSubHz = 36 + burnerRoar * 18;
      engineWaveform = 'triangle';
      engineFilterHz = 190 + burnerRoar * 420;
      engineGain = 0.005 + burnerRoar * 0.044;
      engineHarmonicGain = 0.003 + burnerRoar * 0.016;
      engineSubGain = 0.004 + burnerRoar * 0.024;
      wakeNoiseGain = 0.008 + burnerRoar * 0.075;
      wakeFilterHz = 260 + burnerRoar * 620;
      break;
    }
    case 'boat': {
      speedNorm = clamp(vehicle.speedKnots / 52, 0, 1);
      baseWindFreq = 185;
      maxWindFreq = 1120;
      engineFreqHz = 48 + throttleNorm * 76 + speedNorm * 26 + accelSurge * 12;
      engineHarmonicHz = engineFreqHz * 2.0;
      engineSubHz = engineFreqHz * 0.5;
      engineWaveform = 'triangle';
      engineFilterHz = 240 + throttleNorm * 420 + speedNorm * 180;
      engineGain = 0.026 + throttleNorm * 0.046;
      engineHarmonicGain = 0.01 + throttleNorm * 0.016;
      engineSubGain = 0.028 + throttleNorm * 0.024;
      // Planing hull water wake hiss
      wakeNoiseGain = 0.015 + speedNorm * 0.085;
      wakeFilterHz = 680 + speedNorm * 880;
      break;
    }
  }

  // Combined aerodynamic energy factor (velocity dominates, throttle & spoilers add airflow rush)
  const spoilerRush = dynamics.airbrakeActive ? 0.22 : 0;
  const reverserRush = dynamics.reverserActive ? 0.28 : 0;
  const energy = clamp(speedNorm * 0.72 + throttleNorm * 0.28 + spoilerRush * 0.55, 0, 1);
  const windFreqHz = Math.round(
    clamp(
      (baseWindFreq + (maxWindFreq - baseWindFreq) * Math.pow(energy, 1.15)) *
        weatherFreqBoost *
        (dynamics.airbrakeActive ? 1.14 : 1),
      140,
      2800,
    ),
  );
  const windLowpassHz = Math.round(clamp(windFreqHz * 2.4 + 420, 600, 6400));
  const windQ = Number(clamp(0.75 + energy * 1.85, 0.75, 2.8).toFixed(2));
  const windGain = Number(
    clamp((0.035 + energy * 0.24 + spoilerRush * 0.14 + reverserRush * 0.18) * weatherGainBoost, 0.02, 0.44).toFixed(4),
  );

  const overrunIntensity =
    (vehicle.type === 'car' || vehicle.type === 'bike') && vehicle.speedKmh > 18
      ? Number(clamp(decelFactor, 0, 1).toFixed(3))
      : 0;

  return {
    windFreqHz,
    windLowpassHz,
    windQ,
    windGain,
    engineFreqHz: Math.round(engineFreqHz),
    engineHarmonicHz: Math.round(engineHarmonicHz),
    engineSubHz: Math.round(engineSubHz),
    engineFilterHz: Math.round(clamp(engineFilterHz, 160, 2600)),
    engineWaveform,
    engineGain: Number(clamp(engineGain, 0, 0.15).toFixed(4)),
    engineHarmonicGain: Number(clamp(engineHarmonicGain, 0, 0.08).toFixed(4)),
    engineSubGain: Number(clamp(engineSubGain, 0, 0.08).toFixed(4)),
    wakeNoiseGain: Number(clamp(wakeNoiseGain, 0, 0.14).toFixed(4)),
    wakeFilterHz: Math.round(clamp(wakeFilterHz, 180, 2200)),
    gear: gearProfile.gear,
    overrunIntensity,
    rotorPulseHz: Number(rotorPulseHz.toFixed(2)),
  };
}
