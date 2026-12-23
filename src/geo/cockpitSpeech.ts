import type { AtcMessage } from './types';

export type CockpitVoiceChannel = 'atc' | 'copilot';
export type SpeechPriority = 'atc' | 'advisory' | 'emergency';

export interface CockpitSpeechSnapshot {
  supported: boolean;
  speaking: boolean;
  channel: CockpitVoiceChannel | null;
  priority: SpeechPriority | null;
  text: string | null;
  spokenCount: number;
}

export interface SpeechVoiceLike {
  name: string;
  lang: string;
  default?: boolean;
}

const PRIORITY_RANK: Record<SpeechPriority, number> = {
  atc: 1,
  advisory: 2,
  emergency: 3,
};

/**
 * Formats an ATC transmission for clear, realistic Web Speech API pronunciation.
 */
export function formatAtcSpeechText(msg: AtcMessage): string {
  let body = msg.text
    .replace(/(\d+)\.(\d+)/g, '$1 point $2')
    .replace(/\bft\b/gi, 'feet')
    .replace(/\bkt\b/gi, 'knots')
    .replace(/\bkm\b/gi, 'kilometers')
    .replace(/(\d+)\s*°/g, '$1 degrees')
    .replace(/\bm\b(?=\.)/gi, ' meters');

  const facilityTrimmed = msg.facility.trim();
  const hasFacilityPrefix = body.toLowerCase().includes(facilityTrimmed.toLowerCase());
  return hasFacilityPrefix ? body : `${facilityTrimmed}. ${body}`;
}

/**
 * Selects distinct English voices (when available) so ATC radio transmissions
 * and co-pilot cockpit warnings sound perceptibly distinct.
 */
export function selectCockpitVoice<T extends SpeechVoiceLike>(
  voices: ReadonlyArray<T>,
  channel: CockpitVoiceChannel,
): T | null {
  if (!voices || voices.length === 0) return null;
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = english.length > 0 ? english : voices;
  if (pool.length === 1) return pool[0];

  if (channel === 'atc') {
    const radioVoice =
      pool.find((v) => /uk|british|daniel|arthur|george|male/i.test(v.name)) ?? pool[0];
    return radioVoice;
  }

  const atcPick =
    pool.find((v) => /uk|british|daniel|arthur|george|male/i.test(v.name)) ?? pool[0];
  const copilotVoice =
    pool.find((v) => v !== atcPick && /us|female|samantha|ava|zira|aria|google/i.test(v.name)) ??
    pool.find((v) => v !== atcPick) ??
    pool[1] ??
    pool[0];
  return copilotVoice;
}

/**
 * Arbitrates between an active utterance and an incoming speech request so
 * routine ATC transmissions never interrupt emergency co-pilot warnings, while
 * critical warnings preempt routine radio chatter.
 */
export function shouldPreemptOrDeferSpeech(
  currentPriority: SpeechPriority | null,
  currentActive: boolean,
  incomingPriority: SpeechPriority,
  nowMs: number,
  currentStartedAtMs: number,
): 'speak' | 'preempt' | 'skip' {
  if (!currentActive || !currentPriority) return 'speak';

  const curRank = PRIORITY_RANK[currentPriority];
  const nextRank = PRIORITY_RANK[incomingPriority];
  const elapsedMs = Math.max(0, nowMs - currentStartedAtMs);

  if (nextRank > curRank) {
    return 'preempt';
  }
  if (nextRank < curRank) {
    return 'skip';
  }
  if (incomingPriority === 'emergency') {
    return elapsedMs >= 1900 ? 'preempt' : 'skip';
  }
  return elapsedMs >= 3800 ? 'preempt' : 'skip';
}

let activeSnapshot: CockpitSpeechSnapshot = {
  supported: typeof window !== 'undefined' && 'speechSynthesis' in window,
  speaking: false,
  channel: null,
  priority: null,
  text: null,
  spokenCount: 0,
};
let startedAtMs = 0;
let endFallbackTimer: number | null = null;
const listeners = new Set<(snap: CockpitSpeechSnapshot) => void>();

function notifyListeners(): void {
  const snap = getSpeechStateSnapshot();
  listeners.forEach((cb) => cb(snap));
}

function clearFallbackTimer(): void {
  if (endFallbackTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(endFallbackTimer);
    endFallbackTimer = null;
  }
}

export function getSpeechStateSnapshot(): CockpitSpeechSnapshot {
  return { ...activeSnapshot };
}

export function subscribeSpeechState(
  listener: (snap: CockpitSpeechSnapshot) => void,
): () => void {
  listeners.add(listener);
  listener(getSpeechStateSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function unlockCockpitSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
    window.speechSynthesis.getVoices();
  } catch {
    // Ignore browser speech initialization errors cleanly
  }
}

export function cancelCockpitSpeech(): void {
  clearFallbackTimer();
  activeSnapshot = {
    ...activeSnapshot,
    speaking: false,
    channel: null,
    priority: null,
  };
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancellation issues
    }
  }
  notifyListeners();
}

export function speakCockpitUtterance(params: {
  channel: CockpitVoiceChannel;
  priority: SpeechPriority;
  text: string;
  muted?: boolean;
  ttsEnabled?: boolean;
}): boolean {
  const { channel, priority, text, muted = false, ttsEnabled = true } = params;
  if (muted || !ttsEnabled || !text.trim()) return false;

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const decision = shouldPreemptOrDeferSpeech(
    activeSnapshot.priority,
    activeSnapshot.speaking,
    priority,
    nowMs,
    startedAtMs,
  );
  if (decision === 'skip') return false;

  const hasBrowserSpeech =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  if (decision === 'preempt' && hasBrowserSpeech) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancel errors
    }
  }

  clearFallbackTimer();
  startedAtMs = nowMs;
  const utteranceToken = activeSnapshot.spokenCount + 1;
  activeSnapshot = {
    supported: hasBrowserSpeech,
    speaking: true,
    channel,
    priority,
    text,
    spokenCount: utteranceToken,
  };
  notifyListeners();

  const estimatedDurationMs = Math.max(1800, Math.min(8200, text.length * 64));

  const finishUtterance = () => {
    if (activeSnapshot.spokenCount !== utteranceToken) return;
    clearFallbackTimer();
    activeSnapshot = {
      ...activeSnapshot,
      speaking: false,
      channel: null,
      priority: null,
    };
    notifyListeners();
  };

  if (typeof window !== 'undefined') {
    endFallbackTimer = window.setTimeout(finishUtterance, estimatedDurationMs);
  }

  if (!hasBrowserSpeech) {
    return true;
  }

  try {
    const synth = window.speechSynthesis;
    if (synth.paused) synth.resume();

    const utter = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices?.() ?? [];
    const chosen = selectCockpitVoice(voices, channel);
    if (chosen) {
      utter.voice = chosen;
    }

    if (channel === 'atc') {
      utter.rate = 1.08;
      utter.pitch = 0.92;
      utter.volume = 0.72;
    } else {
      utter.rate = priority === 'emergency' ? 1.06 : 1.02;
      utter.pitch = priority === 'emergency' ? 1.06 : 1.0;
      utter.volume = priority === 'emergency' ? 0.88 : 0.78;
    }

    utter.onend = finishUtterance;
    utter.onerror = finishUtterance;
    synth.speak(utter);
  } catch {
    // Graceful fallback in environments blocking speech synthesis
  }

  return true;
}
