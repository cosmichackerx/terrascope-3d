import {
  getRunwayEndLabels,
  WORLD_AIRPORTS,
  type RunwayEnd,
} from './airports';
import type {
  ApproachWeatherPresetId,
  TouchdownGrade,
  TouchdownScorecard,
} from './runwayLanding';

export interface DailyApproachChallenge {
  dateKey: string; // YYYY-MM-DD (UTC)
  title: string;
  airportIcao: string;
  airportName: string;
  runwayEnd: RunwayEnd;
  runwayLabel: string;
  weatherPresetId: ApproachWeatherPresetId;
  timeOfDayHours: number;
  timeLabel: string;
  targetScore: number;
  targetGrade: TouchdownGrade;
  bonusXp: number;
}

export interface DailyChallengeProgress {
  completedDates: string[];
  bestTodayScore: number | null;
  bestTodayGrade: TouchdownGrade | null;
  streakDays: number;
}

const DAILY_STORAGE_KEY = 'terrascope_daily_challenge_v1';

const CHALLENGE_POOL_ICAOS = [
  'VNLK',
  'LOWI',
  'TFFJ',
  'LPMA',
  'KSFO',
  'KJFK',
  'EGLC',
  'LSZH',
  'RJTT',
  'OMDB',
  'OPIS',
];

const WEATHER_SLOTS: readonly ApproachWeatherPresetId[] = [
  'calm-vfr',
  'gusty-crosswind',
  'low-vis-fog',
  'storm-shear',
];

const TIME_SLOTS: readonly { hours: number; label: string }[] = [
  { hours: 6.2, label: 'Dawn' },
  { hours: 18.4, label: 'Golden Dusk' },
  { hours: 21.5, label: 'Night' },
  { hours: 12.5, label: 'Midday' },
];

export function formatDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hashDateKey(dateKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

/**
 * Generates a deterministic featured daily approach challenge keyed strictly
 * by UTC date so every pilot gets the exact same airport, end, weather, and hour.
 */
export function getDailyApproachChallenge(date: Date = new Date()): DailyApproachChallenge {
  const dateKey = formatDateKey(date);
  const seed = hashDateKey(dateKey);

  const icaoPick = CHALLENGE_POOL_ICAOS[seed % CHALLENGE_POOL_ICAOS.length];
  const airport =
    WORLD_AIRPORTS.find((a) => a.icao === icaoPick) ?? WORLD_AIRPORTS[0];
  const runwayEnd: RunwayEnd = ((seed >> 4) & 1) === 1 ? 'reciprocal' : 'primary';
  const labels = getRunwayEndLabels(airport);
  const runwayLabel = runwayEnd === 'reciprocal' ? labels.reciprocal : labels.primary;
  const weatherPresetId = WEATHER_SLOTS[(seed >> 6) % WEATHER_SLOTS.length];
  const timeSlot = TIME_SLOTS[(seed >> 9) % TIME_SLOTS.length];

  const isHardWx = weatherPresetId === 'storm-shear' || weatherPresetId === 'low-vis-fog';
  const targetScore = isHardWx ? 78 : 85;
  const targetGrade: TouchdownGrade = isHardWx ? 'A' : 'S';
  const bonusXp = isHardWx ? 850 : airport.lengthM < 1000 ? 800 : 600;

  return {
    dateKey,
    title: `${airport.icao} RWY ${runwayLabel} · ${timeSlot.label}`,
    airportIcao: airport.icao,
    airportName: airport.name,
    runwayEnd,
    runwayLabel,
    weatherPresetId,
    timeOfDayHours: timeSlot.hours,
    timeLabel: timeSlot.label,
    targetScore,
    targetGrade,
    bonusXp,
  };
}

interface StoredDailyState {
  completedDates: string[];
  bestByDate: Record<string, { score: number; grade: TouchdownGrade }>;
}

function readDailyState(): StoredDailyState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { completedDates: [], bestByDate: {} };
    }
    const raw = window.localStorage.getItem(DAILY_STORAGE_KEY);
    if (!raw) return { completedDates: [], bestByDate: {} };
    const parsed = JSON.parse(raw);
    return {
      completedDates: Array.isArray(parsed?.completedDates) ? parsed.completedDates : [],
      bestByDate:
        parsed?.bestByDate && typeof parsed.bestByDate === 'object'
          ? parsed.bestByDate
          : {},
    };
  } catch {
    return { completedDates: [], bestByDate: {} };
  }
}

export function computeDailyStreak(
  completedDates: readonly string[],
  todayKey: string = formatDateKey(),
): number {
  const set = new Set(completedDates);
  const start = new Date(`${todayKey}T00:00:00Z`);
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const d = new Date(start.getTime() - i * 86_400_000);
    const key = formatDateKey(d);
    if (set.has(key)) {
      streak++;
    } else if (i === 0) {
      // Allow active streak to carry over from yesterday before today is flown
      continue;
    } else {
      break;
    }
  }
  return streak;
}

export function loadDailyChallengeProgress(date: Date = new Date()): DailyChallengeProgress {
  const todayKey = formatDateKey(date);
  const state = readDailyState();
  const todayBest = state.bestByDate[todayKey] ?? null;
  return {
    completedDates: state.completedDates,
    bestTodayScore: todayBest ? todayBest.score : null,
    bestTodayGrade: todayBest ? todayBest.grade : null,
    streakDays: computeDailyStreak(state.completedDates, todayKey),
  };
}

/**
 * Evaluates a touchdown scorecard against today's featured challenge and saves
 * completion & streak state when the target score and matching airport/end are met.
 */
export function recordDailyChallengeAttempt(
  scorecard: TouchdownScorecard,
  date: Date = new Date(),
): { matched: boolean; completedNow: boolean; challenge: DailyApproachChallenge } {
  const challenge = getDailyApproachChallenge(date);
  const sameRunway =
    scorecard.surface === 'runway' &&
    scorecard.airportIcao === challenge.airportIcao &&
    (scorecard.runwayEnd ?? 'primary') === challenge.runwayEnd;

  if (!sameRunway) {
    return { matched: false, completedNow: false, challenge };
  }

  const state = readDailyState();
  const prevBest = state.bestByDate[challenge.dateKey];
  if (!prevBest || scorecard.score >= prevBest.score) {
    state.bestByDate[challenge.dateKey] = {
      score: scorecard.score,
      grade: scorecard.grade,
    };
  }

  const alreadyDone = state.completedDates.includes(challenge.dateKey);
  let completedNow = false;
  if (scorecard.score >= challenge.targetScore && !alreadyDone) {
    state.completedDates = [challenge.dateKey, ...state.completedDates].slice(0, 90);
    completedNow = true;
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota errors
  }

  return { matched: true, completedNow, challenge };
}
