import { clamp, formatDMS, normalizeAngleDeg } from './geodesy';
import type { CameraTelemetry, GlobeBookmark, TrackedVehicle } from './types';

export const BOOKMARKS_STORAGE_KEY = 'terrascope_bookmarks_v1';

export const DEFAULT_BOOKMARKS: GlobeBookmark[] = [
  {
    id: 'bm-margalla-ridge',
    name: 'Margalla Ridge View',
    lat: 33.744,
    lng: 73.048,
    altitudeM: 2850,
    headingDeg: 28,
    pitchDeg: -22,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bm-golden-gate-deck',
    name: 'Golden Gate Low Pass',
    lat: 37.812,
    lng: -122.478,
    altitudeM: 920,
    headingDeg: 356,
    pitchDeg: -16,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bm-zermatt-northface',
    name: 'Matterhorn North Wall',
    lat: 45.995,
    lng: 7.665,
    altitudeM: 5400,
    headingDeg: 192,
    pitchDeg: -20,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

function sanitizeBookmark(raw: unknown): GlobeBookmark | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const lat = Number(obj.lat);
  const lng = Number(obj.lng);
  const altitudeM = Number(obj.altitudeM);
  const headingDeg = Number(obj.headingDeg);
  const pitchDeg = Number(obj.pitchDeg);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    !Number.isFinite(altitudeM) ||
    !Number.isFinite(headingDeg) ||
    !Number.isFinite(pitchDeg)
  ) {
    return null;
  }

  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim().slice(0, 64)
      : `bm-${Date.now().toString(36)}`;
  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 48)
      : `${formatDMS(lat, true)} ${formatDMS(lng, false)}`;

  return {
    id,
    name,
    lat: clamp(Number(lat.toFixed(6)), -85, 85),
    lng: clamp(Number(lng.toFixed(6)), -180, 180),
    altitudeM: Math.round(clamp(altitudeM, 15, 250_000)),
    headingDeg: Math.round(normalizeAngleDeg(headingDeg)),
    pitchDeg: Math.round(clamp(pitchDeg, -89, 25)),
    createdAt:
      typeof obj.createdAt === 'string' && obj.createdAt.length > 0
        ? obj.createdAt
        : new Date().toISOString(),
  };
}

export function loadBookmarks(storage?: Pick<Storage, 'getItem'>): GlobeBookmark[] {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return DEFAULT_BOOKMARKS;
  try {
    const raw = store.getItem(BOOKMARKS_STORAGE_KEY);
    if (raw === null) return DEFAULT_BOOKMARKS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_BOOKMARKS;
    return parsed.map(sanitizeBookmark).filter((item): item is GlobeBookmark => item !== null);
  } catch {
    return DEFAULT_BOOKMARKS;
  }
}

export function saveBookmarks(
  bookmarks: GlobeBookmark[],
  storage?: Pick<Storage, 'setItem'>,
): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks.slice(0, 24)));
  } catch {
    // Ignore storage quota errors
  }
}

export function createBookmarkFromCamera(
  telemetry: Pick<CameraTelemetry, 'lat' | 'lng' | 'cameraAltitudeM' | 'headingDeg' | 'pitchDeg'>,
  name?: string,
): GlobeBookmark {
  const trimmed = name?.trim() ?? '';
  const fallbackName = `${formatDMS(telemetry.lat, true)} · ${Math.round(telemetry.cameraAltitudeM)}m`;
  return {
    id: `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: (trimmed || fallbackName).slice(0, 48),
    lat: Number(clamp(telemetry.lat, -85, 85).toFixed(5)),
    lng: Number(clamp(telemetry.lng, -180, 180).toFixed(5)),
    altitudeM: Math.round(clamp(telemetry.cameraAltitudeM, 25, 250_000)),
    headingDeg: Math.round(normalizeAngleDeg(telemetry.headingDeg)),
    pitchDeg: Math.round(clamp(telemetry.pitchDeg, -89, 20)),
    createdAt: new Date().toISOString(),
  };
}

export function createBookmarkFromVehicle(
  vehicle: Pick<
    TrackedVehicle,
    'callsign' | 'lat' | 'lng' | 'altitudeM' | 'headingDeg' | 'pitchDeg'
  >,
  name?: string,
): GlobeBookmark {
  const trimmed = name?.trim() ?? '';
  const fallbackName = `${vehicle.callsign} · ${Math.round(vehicle.altitudeM)}m`;
  return {
    id: `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: (trimmed || fallbackName).slice(0, 48),
    lat: Number(clamp(vehicle.lat, -85, 85).toFixed(5)),
    lng: Number(clamp(vehicle.lng, -180, 180).toFixed(5)),
    altitudeM: Math.round(clamp(vehicle.altitudeM, 15, 250_000)),
    headingDeg: Math.round(normalizeAngleDeg(vehicle.headingDeg)),
    pitchDeg: Math.round(clamp(vehicle.pitchDeg - 10, -85, 15)),
    createdAt: new Date().toISOString(),
  };
}

export function upsertBookmark(
  list: GlobeBookmark[],
  bookmark: GlobeBookmark,
  maxItems = 24,
): GlobeBookmark[] {
  const filtered = list.filter((b) => b.id !== bookmark.id);
  return [bookmark, ...filtered].slice(0, maxItems);
}

export function removeBookmark(list: GlobeBookmark[], id: string): GlobeBookmark[] {
  return list.filter((b) => b.id !== id);
}
