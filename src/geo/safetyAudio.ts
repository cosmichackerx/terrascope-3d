/**
 * Synthesizes escalating proximity warning tones, terrain PULL UP alarms,
 * TCAS radar pings, and cooldown-gated procedural co-pilot speech alerts
 * using Web Audio & Speech APIs.
 */
import { speakCockpitUtterance, type SpeechPriority } from './cockpitSpeech';

let sharedCtx: AudioContext | null = null;
let lastBeepAt = 0;
let lastVoiceAt = 0;
let lastVoiceKey = '';

function getSafetyAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  const Ctor = window.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new Ctor();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

/**
 * Plays a distinct safety tone:
 * - 'pullup': urgent dual-tone descending GPWS alert
 * - 'geofence': escalating radar proximity chirp whose cadence speeds up near zone center
 */
export function triggerSafetyAlarmTone(
  kind: 'pullup' | 'geofence' | 'stall' | 'tcas' | 'windshear' | 'microburst' | 'missile',
  proximityRatio: number,
  muted: boolean,
): void {
  if (muted) return;
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cooldownMs =
    kind === 'stall'
      ? 460
      : kind === 'missile'
        ? 420
        : kind === 'pullup'
          ? 950
          : kind === 'tcas'
            ? (proximityRatio >= 0.85 ? 850 : 1550)
            : kind === 'microburst'
              ? 820
              : kind === 'windshear'
                ? 1100
                : Math.max(240, Math.round(1150 - proximityRatio * 880));

  if (nowMs - lastBeepAt < cooldownMs) return;
  lastBeepAt = nowMs;

  const ctx = getSafetyAudioContext();
  if (!ctx) return;

  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    if (kind === 'stall') {
      // Classic dual-pulse aircraft stall horn / stick-shaker warning
      osc.type = 'square';
      osc.frequency.setValueAtTime(340, t);
      osc.frequency.setValueAtTime(465, t + 0.08);
      osc.frequency.setValueAtTime(340, t + 0.16);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    } else if (kind === 'pullup') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(740, t);
      osc.frequency.linearRampToValueAtTime(980, t + 0.14);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.23);
    } else if (kind === 'tcas') {
      // Twin-pulse TCAS traffic radar chime (urgent high-pitch on RA, single double-tone on TA)
      osc.type = 'sine';
      if (proximityRatio >= 0.85) {
        osc.frequency.setValueAtTime(1040, t);
        osc.frequency.setValueAtTime(1440, t + 0.08);
        osc.frequency.setValueAtTime(1040, t + 0.16);
        gain.gain.setValueAtTime(0.062, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.27);
      } else {
        osc.frequency.setValueAtTime(840, t);
        osc.frequency.setValueAtTime(980, t + 0.07);
        gain.gain.setValueAtTime(0.042, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.19);
      }
    } else if (kind === 'microburst' || kind === 'windshear') {
      // Honeywell/Boeing reactive Windshear dual-sweep whoop siren
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(kind === 'microburst' ? 540 : 620, t);
      osc.frequency.linearRampToValueAtTime(kind === 'microburst' ? 1040 : 860, t + 0.14);
      osc.frequency.setValueAtTime(520, t + 0.16);
      osc.frequency.linearRampToValueAtTime(960, t + 0.30);
      gain.gain.setValueAtTime(kind === 'microburst' ? 0.068 : 0.052, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.33);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.34);
    } else if (kind === 'missile') {
      // High-urgency Radar Warning Receiver (RWR) active SAM launch chirp
      osc.type = 'square';
      osc.frequency.setValueAtTime(1480, t);
      osc.frequency.setValueAtTime(1860, t + 0.05);
      osc.frequency.setValueAtTime(1480, t + 0.10);
      osc.frequency.setValueAtTime(1860, t + 0.15);
      gain.gain.setValueAtTime(0.058, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    } else {
      osc.type = 'triangle';
      const freq = 620 + proximityRatio * 560;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.045, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    }
  } catch {
    // Ignore audio context startup exceptions cleanly
  }
}

/**
 * Plays a short mechanical hydraulic servo tone when toggling landing gear.
 */
export function triggerLandingGearTone(target: 'up' | 'down', muted: boolean): void {
  if (muted) return;
  const ctx = getSafetyAudioContext();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    if (target === 'down') {
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.linearRampToValueAtTime(140, t + 0.24);
    } else {
      osc.frequency.setValueAtTime(150, t);
      osc.frequency.linearRampToValueAtTime(250, t + 0.24);
    }
    gain.gain.setValueAtTime(0.045, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.27);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.28);
  } catch {
    // Ignore audio context startup exceptions cleanly
  }
}

export function triggerCrashImpactTone(muted: boolean): void {
  if (muted) return;
  const ctx = getSafetyAudioContext();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.42);
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.5);
  } catch {
    // Ignore audio context startup failures
  }
}

export type CopilotAlertKey =
  | 'stall'
  | 'pullup'
  | 'geofence'
  | 'tcas_climb'
  | 'tcas_descend'
  | 'tcas_ta'
  | 'windshear'
  | 'microburst'
  | 'missile'
  | 'lowfuel'
  | 'overheat'
  | 'icing'
  | 'crash';

export const COPILOT_SNIPPETS: Record<CopilotAlertKey, string[]> = {
  stall: [
    'Airspeed critical, nose down — stall warning!',
    'High angle of attack, reduce pitch and add power.',
    'Stall buffet detected! Lower the nose immediately.',
  ],
  pullup: [
    'Terrain ahead, pull up!',
    'Minimum clearance warning, climb immediately.',
    'Ground proximity alert — terrain rising ahead, pull up!',
  ],
  geofence: [
    'Caution, entering restricted airspace perimeter.',
    'Restricted zone breach detected, alter heading.',
    'Airspace alert: restricted corridor ahead, turn away.',
  ],
  tcas_climb: [
    'Traffic, climb! Climb now!',
    'Resolution advisory — climb immediately to clear converging traffic.',
  ],
  tcas_descend: [
    'Traffic, descend! Descend now!',
    'Resolution advisory — descend immediately to clear overhead traffic.',
  ],
  tcas_ta: [
    'Traffic advisory — aircraft converging on radar.',
    'Caution traffic — scan horizon and monitor altitude separation.',
  ],
  windshear: [
    'Windshear ahead — strong downdraft detected, add thrust!',
    'Mountain rotor turbulence — maintain airspeed and stabilize climb.',
  ],
  microburst: [
    'Microburst windshear! Maximum power, pitch up and go around!',
    'Severe convective downdraft shaft — apply max thrust immediately!',
    'Windshear warning! Windshear! Arrest sink rate now!',
  ],
  missile: [
    'Missile launch detected! Break hard and deploy flares!',
    'Surface-to-air interceptor inbound — countermeasures now!',
    'RWR lock! Incoming interceptor missile — pop flares and evade!',
  ],
  lowfuel: [
    'Low fuel reserve warning, check gauges.',
    'Energy reserves below ten percent — divert or refuel.',
    'Caution, fuel quantity critical.',
  ],
  overheat: [
    'Engine temperature critical, reduce throttle.',
    'Thermal redline warning — ease power to cool core.',
    'Engine over-temp alert, throttle back.',
  ],
  icing: [
    'Airframe icing detected in freezing cloud layer.',
    'Pitot and wing frost accumulating — descend to warmer air.',
    'Sub-zero cloud moisture: icing degrading sensors and lift.',
  ],
  crash: [
    'Impact detected! Terrain strike — initiate recovery.',
    'Ground collision recorded — press Recover to climb to safe altitude.',
    'Terrain impact! Blackbox log captured — recover aircraft.',
  ],
};

let lastLineByKey: Partial<Record<CopilotAlertKey, string>> = {};

/**
 * Picks a randomized procedural co-pilot callout snippet while avoiding
 * repeating the previous line for the same alert category when alternatives exist.
 */
export function pickCopilotSnippet(
  alertKey: CopilotAlertKey,
  previousLine?: string | null,
  rng: () => number = Math.random,
): string {
  const options = COPILOT_SNIPPETS[alertKey] ?? [];
  if (options.length === 0) return '';
  const candidates =
    previousLine && options.length > 1 ? options.filter((s) => s !== previousLine) : options;
  const idx = Math.floor(Math.max(0, Math.min(0.9999, rng())) * candidates.length);
  return candidates[idx] ?? options[0];
}

function triggerCopilotIntercomChime(muted: boolean): void {
  if (muted) return;
  const ctx = getSafetyAudioContext();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.setValueAtTime(1175, t + 0.06);
    gain.gain.setValueAtTime(0.032, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);
  } catch {
    // Ignore audio startup failures
  }
}

function getCopilotAlertPriority(alertKey: CopilotAlertKey): SpeechPriority {
  switch (alertKey) {
    case 'crash':
    case 'pullup':
    case 'stall':
    case 'microburst':
    case 'missile':
    case 'tcas_climb':
    case 'tcas_descend':
    case 'overheat':
    case 'lowfuel':
      return 'emergency';
    default:
      return 'advisory';
  }
}

/**
 * Triggers a contextual procedural co-pilot voice callout (with per-alert cooldown)
 * alongside intercom chime / radar alarm tones, and returns the spoken line for caption display.
 */
export function maybeAnnounceCopilotWarning(
  alertKey: CopilotAlertKey,
  muted: boolean,
  options?: { ttsEnabled?: boolean },
): string | null {
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (nowMs - lastVoiceAt < (alertKey === lastVoiceKey ? 8500 : 4000)) {
    return null;
  }
  lastVoiceAt = nowMs;
  lastVoiceKey = String(alertKey);

  const line = pickCopilotSnippet(alertKey, lastLineByKey[alertKey] ?? null);
  if (!line) return null;
  lastLineByKey[alertKey] = line;

  triggerCopilotIntercomChime(muted);
  speakCockpitUtterance({
    channel: 'copilot',
    priority: getCopilotAlertPriority(alertKey),
    text: line,
    muted,
    ttsEnabled: options?.ttsEnabled ?? true,
  });

  return line;
}

export function triggerCheckpointCueTone(missionComplete: boolean, muted: boolean): void {
  if (muted) return;
  const ctx = getSafetyAudioContext();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    if (missionComplete) {
      osc.frequency.setValueAtTime(523.25, t);
      osc.frequency.setValueAtTime(659.25, t + 0.08);
      osc.frequency.setValueAtTime(783.99, t + 0.16);
      osc.frequency.setValueAtTime(1046.5, t + 0.24);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.44);
    } else {
      osc.frequency.setValueAtTime(659.25, t);
      osc.frequency.setValueAtTime(987.77, t + 0.06);
      gain.gain.setValueAtTime(0.045, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    }
  } catch {
    // Ignore audio context startup failures
  }
}

