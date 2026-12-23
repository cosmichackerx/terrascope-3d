import { getRunwayEndLabels, WORLD_AIRPORTS } from './airports';
import type { TouchdownScorecard } from './runwayLanding';

export type CareerRankId =
  | 'student'
  | 'private'
  | 'commercial'
  | 'alpine'
  | 'test-pilot'
  | 'ace';

export interface CareerRankTier {
  id: CareerRankId;
  title: string;
  minXp: number;
  minLandings: number;
  accentHex: string;
}

export const CAREER_RANKS: readonly CareerRankTier[] = [
  { id: 'student', title: 'Student Pilot', minXp: 0, minLandings: 0, accentHex: '#94a3b8' },
  { id: 'private', title: 'Private Aviator', minXp: 400, minLandings: 1, accentHex: '#38bdf8' },
  { id: 'commercial', title: 'Commercial Captain', minXp: 1200, minLandings: 3, accentHex: '#34d399' },
  { id: 'alpine', title: 'Alpine Specialist', minXp: 2400, minLandings: 6, accentHex: '#22d3ee' },
  { id: 'test-pilot', title: 'Chief Test Pilot', minXp: 4000, minLandings: 10, accentHex: '#fbbf24' },
  { id: 'ace', title: 'Ace Commander', minXp: 6500, minLandings: 16, accentHex: '#f59e0b' },
];

export interface ChallengeMedal {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  tone: 'emerald' | 'sky' | 'amber' | 'cyan' | 'rose';
}

export interface CareerSummary {
  rank: CareerRankTier;
  nextRank: CareerRankTier | null;
  progressPct: number;
  totalXp: number;
  totalLandings: number;
  avgScore: number;
  butterCount: number;
  airportsLanded: number;
  totalAirports: number;
  medals: ChallengeMedal[];
  unlockedMedalsCount: number;
}

/**
 * Pure deterministic pilot career rank and challenge medal evaluator computed directly
 * from the saved Landing Logbook entries.
 */
export function computeCareerSummary(
  log: readonly TouchdownScorecard[],
): CareerSummary {
  const totalLandings = log.length;
  const totalXp = log.reduce((sum, entry) => sum + (entry.bonusXp || 0), 0);
  const avgScore =
    totalLandings > 0
      ? Math.round(log.reduce((sum, entry) => sum + (entry.score || 0), 0) / totalLandings)
      : 0;
  const butterCount = log.filter((entry) => entry.grade === 'BUTTER').length;

  const landedAirports = new Set<string>();
  const endsByAirport = new Map<string, Set<string>>();
  for (const entry of log) {
    if (entry.airportIcao && entry.surface !== 'off-airport') {
      landedAirports.add(entry.airportIcao);
      const ends = endsByAirport.get(entry.airportIcao) ?? new Set<string>();
      const endKey =
        entry.runwayEnd ??
        (entry.runwayLabel
          ? WORLD_AIRPORTS.find((a) => a.icao === entry.airportIcao && getRunwayEndLabels(a).reciprocal === entry.runwayLabel)
            ? 'reciprocal'
            : 'primary'
          : 'primary');
      ends.add(endKey);
      endsByAirport.set(entry.airportIcao, ends);
    }
  }

  let rankIdx = 0;
  for (let i = 0; i < CAREER_RANKS.length; i++) {
    const tier = CAREER_RANKS[i];
    if (totalXp >= tier.minXp && totalLandings >= tier.minLandings) {
      rankIdx = i;
    }
  }
  const rank = CAREER_RANKS[rankIdx];
  const nextRank = rankIdx < CAREER_RANKS.length - 1 ? CAREER_RANKS[rankIdx + 1] : null;
  let progressPct = 100;
  if (nextRank) {
    const xpSpan = Math.max(1, nextRank.minXp - rank.minXp);
    const xpRatio = Math.max(0, Math.min(1, (totalXp - rank.minXp) / xpSpan));
    const landingSpan = Math.max(1, nextRank.minLandings - rank.minLandings);
    const landingRatio = Math.max(
      0,
      Math.min(1, (totalLandings - rank.minLandings) / landingSpan),
    );
    progressPct = Math.round(Math.min(xpRatio, landingRatio) * 100);
  }

  const hasBothEnds = Array.from(endsByAirport.values()).some((set) => set.size >= 2);
  const hasStormOrFog = log.some(
    (entry) =>
      entry.surface === 'runway' &&
      (entry.weatherPresetId === 'storm-shear' || entry.weatherPresetId === 'low-vis-fog'),
  );
  const hasReciprocalAce = log.some(
    (entry) =>
      entry.surface === 'runway' &&
      entry.runwayEnd === 'reciprocal' &&
      (entry.grade === 'S' || entry.grade === 'BUTTER'),
  );

  const medals: ChallengeMedal[] = [
    {
      id: 'first-touchdown',
      title: 'First Touchdown',
      description: 'Log any arrival',
      unlocked: totalLandings >= 1,
      tone: 'sky',
    },
    {
      id: 'butter-hands',
      title: 'Butter Hands',
      description: 'Earn a BUTTER grade',
      unlocked: butterCount >= 1,
      tone: 'emerald',
    },
    {
      id: 'storm-chaser',
      title: 'IFR Storm Chaser',
      description: 'Land in fog or storm shear',
      unlocked: hasStormOrFog,
      tone: 'amber',
    },
    {
      id: 'lukla-survivor',
      title: 'Lukla Survivor',
      description: 'Land at VNLK (527m)',
      unlocked: landedAirports.has('VNLK'),
      tone: 'rose',
    },
    {
      id: 'innsbruck-alpine',
      title: 'Alpine Valley',
      description: 'Land at LOWI Innsbruck',
      unlocked: landedAirports.has('LOWI'),
      tone: 'cyan',
    },
    {
      id: 'st-barts-stol',
      title: 'St. Barts STOL',
      description: 'Land at TFFJ (646m)',
      unlocked: landedAirports.has('TFFJ'),
      tone: 'amber',
    },
    {
      id: 'madeira-crosswind',
      title: 'Madeira Gusts',
      description: 'Land at LPMA Madeira',
      unlocked: landedAirports.has('LPMA'),
      tone: 'sky',
    },
    {
      id: 'both-ends',
      title: 'Both Ends Master',
      description: 'Land primary & reciprocal',
      unlocked: hasBothEnds,
      tone: 'cyan',
    },
    {
      id: 'world-tour',
      title: 'World Tour',
      description: 'Land at 5+ airports',
      unlocked: landedAirports.size >= 5,
      tone: 'emerald',
    },
    {
      id: 'reciprocal-ace',
      title: 'Reciprocal Ace',
      description: 'S/BUTTER on opposite end',
      unlocked: hasReciprocalAce,
      tone: 'emerald',
    },
  ];

  return {
    rank,
    nextRank,
    progressPct,
    totalXp,
    totalLandings,
    avgScore,
    butterCount,
    airportsLanded: landedAirports.size,
    totalAirports: WORLD_AIRPORTS.length,
    medals,
    unlockedMedalsCount: medals.filter((m) => m.unlocked).length,
  };
}
