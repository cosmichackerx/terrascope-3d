import type { PilotProficiencyState, SkillId, WeatherMode } from './types';

const STORAGE_KEY = 'terrascope_pilot_proficiency_v1';

export interface AchievementBadgeDef {
  id: string;
  title: string;
  subtitle: string;
}

export const ACHIEVEMENT_BADGES: AchievementBadgeDef[] = [
  { id: 'First Flight', title: 'First Flight', subtitle: 'Completed maiden simulator sortie' },
  { id: 'Precision Ace', title: 'Precision Ace', subtitle: '90%+ touchdown precision rating' },
  { id: '100 km Voyager', title: '100 km Voyager', subtitle: 'Logged 100+ km total distance' },
  { id: 'Night Aviator', title: 'Night Aviator', subtitle: 'Piloted active craft after nightfall' },
  { id: 'Storm Survivor', title: 'Storm Survivor', subtitle: 'Braved severe storm turbulence' },
];

export const DEFAULT_PROFICIENCY_STATE: PilotProficiencyState = {
  xp: 120,
  flightHours: 0.4,
  totalDistanceKm: 24.5,
  landingsCount: 1,
  avgLandingPrecisionPct: 84,
  lastLandingScorePct: null,
  rank: 'Cadet',
  skills: {
    advancedStability: 0,
    fuelEfficiency: 0,
    enhancedHud: 0,
  },
  achievements: ['First Flight'],
};

export interface SkillDefinition {
  id: SkillId;
  name: string;
  description: string;
  maxLevel: number;
  baseCostXp: number;
  effectPerLevel: string;
}

export const PILOT_SKILL_TREE: SkillDefinition[] = [
  {
    id: 'advancedStability',
    name: 'Advanced Stability',
    description: 'Auto-trim curve smoothing & active turbulence gust damping.',
    maxLevel: 3,
    baseCostXp: 80,
    effectPerLevel: '-18% turbulence & smoother bank',
  },
  {
    id: 'fuelEfficiency',
    name: 'Fuel Efficiency',
    description: 'Leaner propulsion mapping and improved engine thermal cooling.',
    maxLevel: 3,
    baseCostXp: 80,
    effectPerLevel: '-15% fuel burn & cooler temps',
  },
  {
    id: 'enhancedHud',
    name: 'Enhanced HUD',
    description: 'Flight-path glide markers, higher thermal margin & threat callouts.',
    maxLevel: 3,
    baseCostXp: 90,
    effectPerLevel: '+2°C overheat margin & precision cues',
  },
];

export function computePilotScore(
  flightHours: number,
  landingsCount: number,
  xp: number,
): number {
  return flightHours * 40 + landingsCount * 35 + xp * 0.25;
}

export function computePilotRank(
  flightHours: number,
  landingsCount: number,
  xp: number,
): PilotProficiencyState['rank'] {
  const score = computePilotScore(flightHours, landingsCount, xp);
  if (score >= 520) return 'Ace';
  if (score >= 280) return 'Captain';
  if (score >= 120) return 'Navigator';
  return 'Cadet';
}

export function computeRankProgress(state: PilotProficiencyState): {
  rank: PilotProficiencyState['rank'];
  nextRank: string;
  progressPct: number;
} {
  const score = computePilotScore(state.flightHours, state.landingsCount, state.xp);
  if (score >= 520) {
    return { rank: 'Ace', nextRank: 'MAX', progressPct: 100 };
  }
  if (score >= 280) {
    return {
      rank: 'Captain',
      nextRank: 'Ace',
      progressPct: Math.min(99, Math.round(((score - 280) / (520 - 280)) * 100)),
    };
  }
  if (score >= 120) {
    return {
      rank: 'Navigator',
      nextRank: 'Captain',
      progressPct: Math.min(99, Math.round(((score - 120) / (280 - 120)) * 100)),
    };
  }
  return {
    rank: 'Cadet',
    nextRank: 'Navigator',
    progressPct: Math.max(5, Math.min(99, Math.round((score / 120) * 100))),
  };
}

function mergeAchievements(existing: string[], candidates: string[]): string[] {
  const set = new Set(existing);
  for (const c of candidates) {
    set.add(c);
  }
  return Array.from(set);
}

export function loadPilotProficiency(): PilotProficiencyState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return {
        ...DEFAULT_PROFICIENCY_STATE,
        skills: { ...DEFAULT_PROFICIENCY_STATE.skills },
        achievements: [...DEFAULT_PROFICIENCY_STATE.achievements],
      };
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_PROFICIENCY_STATE,
        skills: { ...DEFAULT_PROFICIENCY_STATE.skills },
        achievements: [...DEFAULT_PROFICIENCY_STATE.achievements],
      };
    }
    const parsed = JSON.parse(raw) as Partial<PilotProficiencyState>;
    return {
      xp: typeof parsed.xp === 'number' ? parsed.xp : DEFAULT_PROFICIENCY_STATE.xp,
      flightHours:
        typeof parsed.flightHours === 'number'
          ? parsed.flightHours
          : DEFAULT_PROFICIENCY_STATE.flightHours,
      totalDistanceKm:
        typeof parsed.totalDistanceKm === 'number'
          ? parsed.totalDistanceKm
          : DEFAULT_PROFICIENCY_STATE.totalDistanceKm,
      landingsCount:
        typeof parsed.landingsCount === 'number'
          ? parsed.landingsCount
          : DEFAULT_PROFICIENCY_STATE.landingsCount,
      avgLandingPrecisionPct:
        typeof parsed.avgLandingPrecisionPct === 'number'
          ? parsed.avgLandingPrecisionPct
          : DEFAULT_PROFICIENCY_STATE.avgLandingPrecisionPct,
      lastLandingScorePct:
        typeof parsed.lastLandingScorePct === 'number' ? parsed.lastLandingScorePct : null,
      rank: parsed.rank ?? DEFAULT_PROFICIENCY_STATE.rank,
      skills: {
        advancedStability: parsed.skills?.advancedStability ?? 0,
        fuelEfficiency: parsed.skills?.fuelEfficiency ?? 0,
        enhancedHud: parsed.skills?.enhancedHud ?? 0,
      },
      achievements:
        Array.isArray(parsed.achievements) && parsed.achievements.length > 0
          ? parsed.achievements
          : [...DEFAULT_PROFICIENCY_STATE.achievements],
    };
  } catch {
    return {
      ...DEFAULT_PROFICIENCY_STATE,
      skills: { ...DEFAULT_PROFICIENCY_STATE.skills },
      achievements: [...DEFAULT_PROFICIENCY_STATE.achievements],
    };
  }
}

export function savePilotProficiency(state: PilotProficiencyState): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getSkillUpgradeCost(skillId: SkillId, currentLevel: number): number {
  const def = PILOT_SKILL_TREE.find((s) => s.id === skillId);
  const base = def?.baseCostXp ?? 80;
  return base * (currentLevel + 1);
}

export function upgradePilotSkill(
  state: PilotProficiencyState,
  skillId: SkillId,
): PilotProficiencyState {
  const def = PILOT_SKILL_TREE.find((s) => s.id === skillId);
  if (!def) return state;
  const currentLvl = state.skills[skillId];
  if (currentLvl >= def.maxLevel) return state;
  const cost = getSkillUpgradeCost(skillId, currentLvl);
  if (state.xp < cost) return state;

  const nextSkills = {
    ...state.skills,
    [skillId]: currentLvl + 1,
  };
  const nextXp = state.xp - cost;
  return {
    ...state,
    xp: nextXp,
    skills: nextSkills,
    rank: computePilotRank(state.flightHours, state.landingsCount, nextXp),
  };
}

/**
 * Evaluates touchdown landing precision [0..100] from vertical sink rate, roll bank, and pitch.
 */
export function computeLandingPrecisionScore(
  verticalSpeedFpm: number,
  rollDeg: number,
  speedKnots: number,
): number {
  const sinkPenalty = Math.max(0, (Math.abs(verticalSpeedFpm) - 180) * 0.065);
  const bankPenalty = Math.abs(rollDeg) * 1.4;
  const overspeedPenalty = Math.max(0, (speedKnots - 140) * 0.35);
  return Math.max(10, Math.min(100, Math.round(100 - sinkPenalty - bankPenalty - overspeedPenalty)));
}

export function recordLandingEvent(
  state: PilotProficiencyState,
  precisionPct: number,
): PilotProficiencyState {
  const nextCount = state.landingsCount + 1;
  const nextAvg = Math.round(
    (state.avgLandingPrecisionPct * state.landingsCount + precisionPct) / nextCount,
  );
  const xpAward = Math.round(25 + precisionPct * 0.5);
  const nextXp = state.xp + xpAward;
  const unlocked = precisionPct >= 90 ? ['Precision Ace'] : [];
  return {
    ...state,
    xp: nextXp,
    landingsCount: nextCount,
    avgLandingPrecisionPct: nextAvg,
    lastLandingScorePct: precisionPct,
    rank: computePilotRank(state.flightHours, nextCount, nextXp),
    achievements: mergeAchievements(state.achievements, unlocked),
  };
}

export function awardFlightProgress(
  state: PilotProficiencyState,
  elapsedSec: number,
  distanceKmDelta = 0,
  weather: WeatherMode = 'clear',
  isNight = false,
): PilotProficiencyState {
  const addHours = elapsedSec / 3600;
  const flightHours = Number((state.flightHours + addHours).toFixed(4));
  const totalDistanceKm = Number((state.totalDistanceKm + Math.max(0, distanceKmDelta)).toFixed(2));
  const xpGain = Math.max(1, Math.round(elapsedSec * 0.5 + distanceKmDelta * 2));
  const xp = state.xp + xpGain;

  const unlocked: string[] = [];
  if (totalDistanceKm >= 100) unlocked.push('100 km Voyager');
  if (isNight) unlocked.push('Night Aviator');
  if (weather === 'storm') unlocked.push('Storm Survivor');

  return {
    ...state,
    flightHours,
    totalDistanceKm,
    xp,
    rank: computePilotRank(flightHours, state.landingsCount, xp),
    achievements: mergeAchievements(state.achievements, unlocked),
  };
}
