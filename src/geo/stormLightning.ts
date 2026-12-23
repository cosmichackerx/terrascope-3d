import { clamp } from './geodesy';
import type { WeatherMode } from './types';

export interface StormLightningState {
  /** Normalized illumination flash intensity 0..1 */
  flashIntensity: number;
  /** Horizontal bolt anchor X in normalized screen coordinates (0.12..0.88) */
  boltX: number;
  /** Active SVG polyline points for jagged lightning bolt */
  boltPath: string;
  /** Estimated distance of strike in km (governs thunder delay & loudness) */
  strikeDistKm: number;
  /** Remaining countdown until rolling thunder audio hits (sec) */
  thunderDelaySec: number | null;
  /** True on the exact tick thunder should trigger */
  shouldPlayThunder: boolean;
  /** Cooldown until next storm flash can fire (sec) */
  cooldownSec: number;
}

export const INITIAL_LIGHTNING_STATE: StormLightningState = {
  flashIntensity: 0,
  boltX: 0.5,
  boltPath: '',
  strikeDistKm: 4,
  thunderDelaySec: null,
  shouldPlayThunder: false,
  cooldownSec: 2.2,
};

function buildJaggedBoltPath(seed: number, startX01: number): string {
  const pts: string[] = [];
  let x = startX01 * 100;
  let y = 0;
  pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  const segments = 8;
  for (let i = 1; i <= segments; i++) {
    const jitter = Math.sin(seed * (i + 1) * 3.17) * 5.2;
    x = clamp(x + jitter, 6, 94);
    y = (i / segments) * 62;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

/**
 * Pure simulation step for volumetric storm lightning flashes and delayed
 * speed-of-sound thunder crack cues.
 */
export function stepStormLightningState(
  prev: StormLightningState,
  weather: WeatherMode,
  dtSec: number,
  simTimeSec: number,
  random01 = Math.random(),
): StormLightningState {
  const dt = clamp(dtSec, 0.005, 0.25);
  let flashIntensity = Math.max(0, prev.flashIntensity - dt * 3.4);
  let boltX = prev.boltX;
  let boltPath = flashIntensity > 0.08 ? prev.boltPath : '';
  let strikeDistKm = prev.strikeDistKm;
  let thunderDelaySec = prev.thunderDelaySec;
  let shouldPlayThunder = false;
  let cooldownSec = Math.max(0, prev.cooldownSec - dt);

  if (thunderDelaySec !== null) {
    thunderDelaySec -= dt;
    if (thunderDelaySec <= 0) {
      shouldPlayThunder = true;
      thunderDelaySec = null;
    }
  }

  if (weather === 'storm' && cooldownSec <= 0 && random01 < dt * 0.48) {
    flashIntensity = 0.85 + Math.min(0.15, random01 * 1.2);
    boltX = 0.14 + (((simTimeSec * 0.73 + random01) % 1) * 0.72);
    boltPath = buildJaggedBoltPath(simTimeSec + random01 * 19, boltX);
    strikeDistKm = Number((0.8 + ((simTimeSec * 1.37 + random01) % 1) * 3.8).toFixed(1));
    thunderDelaySec = Number(clamp(strikeDistKm * 0.45, 0.25, 1.9).toFixed(2));
    cooldownSec = 3.8 + (random01 * 4.5);
  }

  return {
    flashIntensity: Number(flashIntensity.toFixed(3)),
    boltX,
    boltPath,
    strikeDistKm,
    thunderDelaySec,
    shouldPlayThunder,
    cooldownSec,
  };
}

let sharedAudioCtx: AudioContext | null = null;

/**
 * Plays a synthesized rolling thunder crack + sub-bass boom via Web Audio API.
 * Safe in browsers and no-ops cleanly in headless/Node environments.
 */
export function playThunderAudio(strikeDistKm = 2.0, muted = false): void {
  if (muted || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const distGain = clamp(1 - strikeDistKm / 7.5, 0.28, 0.92);
    const dur = 2.4 + Math.min(1.6, strikeDistKm * 0.25);

    const sampleCount = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const t = i / sampleCount;
      // Sharp crack envelope decaying into rolling low rumble
      const env = Math.pow(1 - t, 1.9) * (0.65 + 0.35 * Math.sin(t * 28));
      ch[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400 * distGain + 320, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + dur * 0.85);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32 * distGain, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur);
  } catch {
    // Ignore autoplay-policy blocks silently
  }
}

export interface CockpitHeadMotion {
  /** Vertical G-load head sag / compression (px) */
  offsetY: number;
  /** Lateral lean from bank / turn G (px) */
  offsetX: number;
  /** High-frequency shake from stall, touchdown, turbulence, or bird strike (px) */
  shakeX: number;
  shakeY: number;
  /** Subtle blackout tunnel opacity for heavy positive G (>= 3.8G) */
  blackoutOpacity: number;
  /** Subtle redout tint opacity for negative G (<= -0.35G) */
  redoutOpacity: number;
}

/**
 * Pure cockpit head-bob, G-force sag, shake vibration, and blackout/redout
 * vignette math driven by live telemetry and active emergencies.
 */
export function computeCockpitHeadMotion(params: {
  gForce: number;
  verticalG?: number;
  rollDeg: number;
  speedKnots: number;
  isStalling: boolean;
  turbulence: number;
  grounded: boolean;
  emergencyActive?: boolean;
  simTimeSec: number;
}): CockpitHeadMotion {
  const {
    gForce,
    verticalG = gForce,
    rollDeg,
    speedKnots,
    isStalling,
    turbulence,
    grounded,
    emergencyActive = false,
    simTimeSec,
  } = params;

  const offsetY = Number(clamp((gForce - 1.0) * 6.5, -10, 22).toFixed(2));
  const offsetX = Number(clamp(-rollDeg * 0.28, -14, 14).toFixed(2));

  const stallVib = isStalling ? 4.8 : 0;
  const rollVib = grounded && speedKnots > 25 ? clamp(speedKnots / 120, 0, 1.8) : 0;
  const turbVib = clamp(turbulence * 2.4, 0, 2.6);
  const emgVib = emergencyActive ? 1.8 : 0;
  const amp = stallVib + rollVib + turbVib + emgVib;

  const shakeX = Number((Math.sin(simTimeSec * 41.3) * amp * 0.65).toFixed(2));
  const shakeY = Number((Math.cos(simTimeSec * 53.7) * amp).toFixed(2));

  const blackoutOpacity =
    verticalG >= 3.8 ? Number(clamp((verticalG - 3.8) / 4.2, 0, 0.72).toFixed(3)) : 0;
  const redoutOpacity =
    verticalG <= -0.35 ? Number(clamp((-verticalG - 0.35) / 2.2, 0, 0.45).toFixed(3)) : 0;

  return { offsetX, offsetY, shakeX, shakeY, blackoutOpacity, redoutOpacity };
}
