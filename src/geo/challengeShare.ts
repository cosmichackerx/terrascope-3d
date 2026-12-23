import { WORLD_AIRPORTS, type RunwayEnd } from './airports';
import { DEFAULT_PILOT_INPUT } from './fleet';
import { clamp } from './geodesy';
import type { ApproachWeatherPresetId } from './runwayLanding';
import type { BlackboxSample } from './types';

export interface CompactGhostPoint {
  lat: number;
  lng: number;
  altM: number;
  hdg: number;
}

export interface SharedApproachChallenge {
  v: 1;
  icao: string;
  runwayEnd: RunwayEnd;
  weatherPresetId: ApproachWeatherPresetId;
  timeOfDayHours: number;
  creatorCallsign: string;
  grade: string;
  score: number;
  touchdownFpm: number;
  ghost: CompactGhostPoint[];
}

export type DecodeChallengeResult =
  | { ok: true; challenge: SharedApproachChallenge }
  | { ok: false; error: string };

const SHARE_PREFIX = 'TS3D-';
const VALID_WEATHER_IDS: readonly ApproachWeatherPresetId[] = [
  'calm-vfr',
  'gusty-crosswind',
  'low-vis-fog',
  'storm-shear',
];

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64u: string): string {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const b64 = padded + '='.repeat(padLen);
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(b64, 'base64').toString('utf8');
}

/**
 * Downsamples a recorded approach replay into a tiny URL-safe ghost track (<= 24 points)
 * so challenge share links stay concise while preserving the 3D descent curve.
 */
export function compactGhostForShare(
  samples: readonly BlackboxSample[] | undefined,
  maxPoints = 20,
): CompactGhostPoint[] {
  if (!samples || samples.length < 2) return [];
  const target = clamp(Math.round(maxPoints), 2, 32);
  const out: CompactGhostPoint[] = [];
  const lastIdx = samples.length - 1;
  const count = Math.min(target, samples.length);
  for (let i = 0; i < count; i++) {
    const idx = count === 1 ? 0 : Math.round((i / (count - 1)) * lastIdx);
    const s = samples[idx];
    out.push({
      lat: Number(s.lat.toFixed(5)),
      lng: Number(s.lng.toFixed(5)),
      altM: Math.round(s.altitudeM),
      hdg: Math.round(s.headingDeg),
    });
  }
  return out;
}

/**
 * Encodes a SharedApproachChallenge into a compact copyable TS3D-... token.
 */
export function encodeChallengeCode(challenge: SharedApproachChallenge): string {
  const wire = [
    1,
    challenge.icao.toUpperCase(),
    challenge.runwayEnd === 'reciprocal' ? 'R' : 'P',
    challenge.weatherPresetId,
    Number(clamp(challenge.timeOfDayHours, 0, 23.9).toFixed(1)),
    (challenge.creatorCallsign || 'PILOT').slice(0, 16),
    (challenge.grade || 'A').slice(0, 6),
    Math.round(clamp(challenge.score, 0, 100)),
    Math.round(clamp(challenge.touchdownFpm, -3000, 300)),
    challenge.ghost.slice(0, 24).map((p) => [p.lat, p.lng, p.altM, p.hdg]),
  ];
  return `${SHARE_PREFIX}${toBase64Url(JSON.stringify(wire))}`;
}

/**
 * Decodes either a raw TS3D-... token or a full URL containing ?challenge=...
 * into a validated SharedApproachChallenge payload.
 */
export function decodeChallengeCode(rawInput: string): DecodeChallengeResult {
  const trimmed = rawInput.trim();
  if (!trimmed) return { ok: false, error: 'Paste a TS3D challenge code or link.' };

  let token = trimmed;
  if (trimmed.includes('challenge=')) {
    try {
      const url = trimmed.startsWith('http')
        ? new URL(trimmed)
        : new URL(trimmed, 'https://terrascope.local');
      token = url.searchParams.get('challenge') ?? '';
    } catch {
      const match = trimmed.match(/challenge=([A-Za-z0-9\-_]+)/);
      token = match?.[1] ?? '';
    }
  }
  if (token.startsWith(SHARE_PREFIX)) {
    token = token.slice(SHARE_PREFIX.length);
  }
  if (!/^[A-Za-z0-9\-_]{8,}$/.test(token)) {
    return { ok: false, error: 'Invalid challenge code format.' };
  }

  try {
    const parsed = JSON.parse(fromBase64Url(token)) as unknown;
    if (!Array.isArray(parsed) || parsed[0] !== 1 || parsed.length < 9) {
      return { ok: false, error: 'Unsupported challenge version.' };
    }
    const icao = String(parsed[1] ?? '').toUpperCase();
    const airportExists = WORLD_AIRPORTS.some((a) => a.icao === icao);
    if (!airportExists) {
      return { ok: false, error: `Unknown airport ICAO: ${icao || 'N/A'}.` };
    }
    const runwayEnd: RunwayEnd = parsed[2] === 'R' ? 'reciprocal' : 'primary';
    const rawWeather = String(parsed[3] ?? 'calm-vfr') as ApproachWeatherPresetId;
    const weatherPresetId: ApproachWeatherPresetId = VALID_WEATHER_IDS.includes(rawWeather)
      ? rawWeather
      : 'calm-vfr';
    const timeOfDayHours = Number.isFinite(Number(parsed[4]))
      ? clamp(Number(parsed[4]), 0, 23.9)
      : 12.5;
    const creatorCallsign = String(parsed[5] ?? 'PILOT').trim().slice(0, 16) || 'PILOT';
    const grade = String(parsed[6] ?? 'A').trim().slice(0, 6) || 'A';
    const score = Number.isFinite(Number(parsed[7])) ? Math.round(clamp(Number(parsed[7]), 0, 100)) : 80;
    const touchdownFpm = Number.isFinite(Number(parsed[8]))
      ? Math.round(clamp(Number(parsed[8]), -3000, 300))
      : -180;

    const ghost: CompactGhostPoint[] = [];
    if (Array.isArray(parsed[9])) {
      for (const row of parsed[9].slice(0, 32)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        const lat = Number(row[0]);
        const lng = Number(row[1]);
        const altM = Number(row[2]);
        const hdg = Number(row[3] ?? 0);
        if (
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          Number.isFinite(altM) &&
          Math.abs(lat) <= 90 &&
          Math.abs(lng) <= 180
        ) {
          ghost.push({
            lat: Number(lat.toFixed(5)),
            lng: Number(lng.toFixed(5)),
            altM: Math.round(clamp(altM, -500, 25000)),
            hdg: Number.isFinite(hdg) ? ((Math.round(hdg) % 360) + 360) % 360 : 0,
          });
        }
      }
    }

    return {
      ok: true,
      challenge: {
        v: 1,
        icao,
        runwayEnd,
        weatherPresetId,
        timeOfDayHours,
        creatorCallsign,
        grade,
        score,
        touchdownFpm,
        ghost,
      },
    };
  } catch {
    return { ok: false, error: 'Challenge code could not be decoded.' };
  }
}

/**
 * Builds a shareable URL referencing the encoded challenge token.
 */
export function buildChallengeShareUrl(
  challenge: SharedApproachChallenge,
  baseUrl?: string,
): string {
  const code = encodeChallengeCode(challenge);
  const origin =
    baseUrl ??
    (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : 'https://terrascope.app/');
  const sep = origin.includes('?') ? '&' : '?';
  return `${origin}${sep}challenge=${encodeURIComponent(code)}`;
}

/**
 * Extracts and validates a shared challenge from a URL search string (e.g. window.location.search).
 */
export function parseChallengeFromSearch(search: string): SharedApproachChallenge | null {
  if (!search || !search.includes('challenge=')) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw = params.get('challenge');
  if (!raw) return null;
  const res = decodeChallengeCode(raw);
  return res.ok ? res.challenge : null;
}

/**
 * Expands compact shared ghost points back into BlackboxSample entries for 3D ghost overlay rendering.
 */
export function expandSharedGhostToSamples(
  challenge: SharedApproachChallenge,
): BlackboxSample[] {
  return challenge.ghost.map((pt, i) => ({
    tSec: i * 1.5,
    lat: pt.lat,
    lng: pt.lng,
    altitudeM: pt.altM,
    aglM: Math.max(0, pt.altM),
    speedKnots: 128,
    speedKmh: 237,
    headingDeg: pt.hdg,
    pitchDeg: -2.5,
    rollDeg: 0,
    throttle: 42,
    gForce: 1.0,
    engineTempC: 68,
    fuelPct: 80,
    verticalSpeedFpm: challenge.touchdownFpm,
    input: { ...DEFAULT_PILOT_INPUT },
  }));
}
