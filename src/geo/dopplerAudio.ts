import { clamp } from './geodesy';

export interface DopplerShiftResult {
  /** Perceived frequency ratio (>1 approaching, <1 receding) */
  pitchRatio: number;
  /** Normalized amplitude 0..1 */
  gain: number;
  /** Current Mach number */
  mach: number;
  /** True when at or above Mach 1.0 */
  isSupersonic: boolean;
}

const DEFAULT_SPEED_OF_SOUND_MPS = 340.3;

/**
 * Pure relativistic-safe acoustic Doppler calculation for fast aircraft flybys
 * and supersonic shockwave detection.
 */
export function computeDopplerShift(params: {
  speedMps: number;
  /** Positive when source moves toward listener, negative when receding */
  approachSpeedMps: number;
  distanceM?: number;
  speedOfSoundMps?: number;
}): DopplerShiftResult {
  const c = params.speedOfSoundMps ?? DEFAULT_SPEED_OF_SOUND_MPS;
  const vSrc = clamp(params.approachSpeedMps, -c * 0.72, c * 0.72);
  const rawRatio = c / (c - vSrc);
  const pitchRatio = Number(clamp(rawRatio, 0.55, 1.85).toFixed(3));
  const mach = Number((Math.max(0, params.speedMps) / c).toFixed(3));
  const dist = Math.max(15, params.distanceM ?? 120);
  const gain = Number(clamp(120 / (dist + 60), 0.08, 1).toFixed(3));
  return { pitchRatio, gain, mach, isSupersonic: mach >= 1.0 };
}

/**
 * Returns true on the exact tick a craft accelerates across the sound barrier.
 */
export function detectSonicBoomCrossing(prevMach: number, nextMach: number): boolean {
  return prevMach < 0.995 && nextMach >= 1.0;
}

let dopplerCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!dopplerCtx) dopplerCtx = new AudioCtx();
  if (dopplerCtx.state === 'suspended') {
    void dopplerCtx.resume().catch(() => {});
  }
  return dopplerCtx;
}

/**
 * Plays a realistic double-crack N-wave sonic boom shockwave via Web Audio API.
 */
export function playSonicBoomCrack(muted = false): void {
  if (muted) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 1.15;
    const count = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, count, ctx.sampleRate);
    const ch = buf.getChannelData(0);

    for (let i = 0; i < count; i++) {
      const t = i / ctx.sampleRate;
      const crack1 = Math.exp(-t * 28) * 1.0;
      const crack2 = t > 0.095 ? Math.exp(-(t - 0.095) * 20) * 0.85 : 0;
      const tail = Math.exp(-t * 3.8) * 0.35;
      ch[i] = (Math.random() * 2 - 1) * (crack1 + crack2 + tail);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1900, now);
    lp.frequency.exponentialRampToValueAtTime(75, now + dur * 0.9);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.55, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur);
  } catch {
    // Ignore autoplay restrictions
  }
}

/**
 * Plays a spatial Doppler jet flyby whoosh sweeping high-to-low pitch.
 */
export function playDopplerFlyby(params: {
  speedMps?: number;
  closestDistM?: number;
  muted?: boolean;
} = {}): void {
  if (params.muted) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 1.6;
    const count = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, count, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const bell = Math.sin(t * Math.PI);
      ch[i] = (Math.random() * 2 - 1) * bell * bell;
    }

    const shift = computeDopplerShift({
      speedMps: params.speedMps ?? 210,
      approachSpeedMps: (params.speedMps ?? 210) * 0.55,
      distanceM: params.closestDistM ?? 85,
    });

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(1.8, now);
    bp.frequency.setValueAtTime(780 * shift.pitchRatio, now);
    bp.frequency.exponentialRampToValueAtTime(240 / Math.max(0.8, shift.pitchRatio * 0.8), now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28 * shift.gain, now + dur * 0.45);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur);
  } catch {
    // Ignore autoplay restrictions
  }
}
