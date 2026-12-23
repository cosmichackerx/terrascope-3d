import { TERRAIN_FEATURES } from './terrainFeatures';
import type { Landmark, RegionPreset } from './types';

export interface LocationSearchResult {
  id: string;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
  cameraAlt: number;
  pitch: number;
  heading: number;
  regionId: string;
  source?: 'local' | 'global';
}

export const REGION_PRESETS: RegionPreset[] = [
  {
    id: 'islamabad',
    name: 'Islamabad & Margalla Hills',
    subtitle: 'Daman-e-Koh, Rawal Lake & Tarbela Corridor',
    country: 'Pakistan',
    lat: 33.712,
    lng: 73.052,
    cameraAlt: 5800,
    pitch: -34,
    heading: 352,
    baseElevationM: 580,
  },
  {
    id: 'san-francisco',
    name: 'San Francisco Bay',
    subtitle: 'Golden Gate, Marin Headlands & Alcatraz',
    country: 'United States',
    lat: 37.8199,
    lng: -122.4783,
    cameraAlt: 5400,
    pitch: -34,
    heading: 52,
    baseElevationM: 12,
  },
  {
    id: 'swiss-alps',
    name: 'Swiss Alps — Matterhorn',
    subtitle: 'Zermatt Valley & Pennine Ridge',
    country: 'Switzerland',
    lat: 45.9763,
    lng: 7.6586,
    cameraAlt: 6800,
    pitch: -32,
    heading: 215,
    baseElevationM: 2850,
  },
  {
    id: 'tokyo-bay',
    name: 'Tokyo Bay',
    subtitle: 'Odaiba, Rainbow Bridge & Haneda Approach',
    country: 'Japan',
    lat: 35.6295,
    lng: 139.7753,
    cameraAlt: 5800,
    pitch: -36,
    heading: 318,
    baseElevationM: 8,
  },
  {
    id: 'dubai-coast',
    name: 'Dubai Coast',
    subtitle: 'Palm Jumeirah, Marina & Persian Gulf',
    country: 'UAE',
    lat: 25.1124,
    lng: 55.139,
    cameraAlt: 6200,
    pitch: -36,
    heading: 44,
    baseElevationM: 5,
  },
  {
    id: 'grand-canyon',
    name: 'Grand Canyon',
    subtitle: 'South Rim & Colorado River Gorge',
    country: 'United States',
    lat: 36.0998,
    lng: -112.1125,
    cameraAlt: 6500,
    pitch: -33,
    heading: 18,
    baseElevationM: 1850,
  },
];

export const LANDMARKS: Landmark[] = [
  {
    id: 'daman-e-koh',
    name: 'Daman-e-Koh Overlook',
    regionId: 'islamabad',
    category: 'peak',
    lat: 33.7393,
    lng: 73.0554,
    cameraAlt: 3600,
    pitch: -34,
    heading: 165,
  },
  {
    id: 'faisal-mosque',
    name: 'Faisal Mosque & Sector E-7',
    regionId: 'islamabad',
    category: 'monument',
    lat: 33.7295,
    lng: 73.0372,
    cameraAlt: 2900,
    pitch: -36,
    heading: 335,
  },
  {
    id: 'rawal-lake',
    name: 'Rawal Lake Reservoir',
    regionId: 'islamabad',
    category: 'water',
    lat: 33.7025,
    lng: 73.128,
    cameraAlt: 4200,
    pitch: -38,
    heading: 310,
  },
  {
    id: 'tarbela-dam',
    name: 'Tarbela Dam & Indus Valley',
    regionId: 'islamabad',
    category: 'water',
    lat: 34.0889,
    lng: 72.6978,
    cameraAlt: 7200,
    pitch: -35,
    heading: 28,
  },
  {
    id: 'golden-gate',
    name: 'Golden Gate Bridge',
    regionId: 'san-francisco',
    category: 'monument',
    lat: 37.8199,
    lng: -122.4783,
    cameraAlt: 3400,
    pitch: -32,
    heading: 42,
  },
  {
    id: 'matterhorn-peak',
    name: 'Matterhorn Summit',
    regionId: 'swiss-alps',
    category: 'peak',
    lat: 45.9763,
    lng: 7.6586,
    cameraAlt: 5800,
    pitch: -28,
    heading: 225,
  },
  {
    id: 'haneda-approach',
    name: 'Tokyo Bay & Haneda Runway',
    regionId: 'tokyo-bay',
    category: 'airport',
    lat: 35.5494,
    lng: 139.7798,
    cameraAlt: 4600,
    pitch: -34,
    heading: 15,
  },
  {
    id: 'palm-jumeirah',
    name: 'Palm Jumeirah Crescent',
    regionId: 'dubai-coast',
    category: 'water',
    lat: 25.118,
    lng: 55.134,
    cameraAlt: 4800,
    pitch: -36,
    heading: 35,
  },
  {
    id: 'mather-point',
    name: 'Grand Canyon Mather Point',
    regionId: 'grand-canyon',
    category: 'peak',
    lat: 36.0619,
    lng: -112.1078,
    cameraAlt: 4600,
    pitch: -30,
    heading: 8,
  },
];

export function searchLocations(query: string): LocationSearchResult[] {
  const q = query.trim().toLowerCase();
  const regionMatches: LocationSearchResult[] = REGION_PRESETS.filter(
    (r) =>
      !q ||
      r.name.toLowerCase().includes(q) ||
      r.subtitle.toLowerCase().includes(q) ||
      r.country.toLowerCase().includes(q),
  ).map((r) => ({
    id: `region-${r.id}`,
    title: r.name,
    subtitle: `${r.subtitle} · ${r.country}`,
    lat: r.lat,
    lng: r.lng,
    cameraAlt: r.cameraAlt,
    pitch: r.pitch,
    heading: r.heading,
    regionId: r.id,
    source: 'local',
  }));

  const landmarkMatches: LocationSearchResult[] = LANDMARKS.filter(
    (l) => !q || l.name.toLowerCase().includes(q) || l.category.toLowerCase().includes(q),
  ).map((l) => {
    const parent = REGION_PRESETS.find((r) => r.id === l.regionId);
    return {
      id: `lm-${l.id}`,
      title: l.name,
      subtitle: `${parent?.name ?? l.regionId}`,
      lat: l.lat,
      lng: l.lng,
      cameraAlt: l.cameraAlt,
      pitch: l.pitch,
      heading: l.heading,
      regionId: l.regionId,
      source: 'local',
    };
  });

  const seenNames = new Set(
    [...regionMatches, ...landmarkMatches].map((m) => m.title.toLowerCase()),
  );

  const featureMatches: LocationSearchResult[] = TERRAIN_FEATURES.filter((f) => {
    const lower = f.name.toLowerCase();
    if (seenNames.has(lower)) return false;
    if (!q) return f.priority === 1 && f.category !== 'city';
    const parent = REGION_PRESETS.find((r) => r.id === f.regionId);
    return (
      lower.includes(q) ||
      f.category.toLowerCase().includes(q) ||
      (parent?.name.toLowerCase().includes(q) ?? false) ||
      (parent?.country.toLowerCase().includes(q) ?? false)
    );
  }).map((f) => {
    const parent = REGION_PRESETS.find((r) => r.id === f.regionId);
    const elevStr = f.elevationM ? ` · ${f.elevationM.toLocaleString('en-US')} m` : '';
    const catLabel = f.category === 'peak' ? 'Peak' : f.category === 'city' ? 'City' : 'Landmark';
    return {
      id: `feat-${f.id}`,
      title: f.category === 'city' ? f.name.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase()) : f.name,
      subtitle: `${catLabel}${elevStr} · ${parent?.name ?? f.regionId}`,
      lat: f.lat,
      lng: f.lng,
      cameraAlt: f.category === 'city' ? 6800 : f.category === 'peak' ? 4800 : 3200,
      pitch: -34,
      heading: 352,
      regionId: f.regionId,
      source: 'local',
    };
  });

  return [...regionMatches, ...landmarkMatches, ...featureMatches].slice(0, 10);
}

interface NominatimItem {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
  class?: string;
}

/**
 * Zero-API-key global place geocoding fallback via OpenStreetMap Nominatim.
 */
export async function geocodePlaceOnline(
  query: string,
  signal?: AbortSignal,
): Promise<LocationSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=0&q=${encodeURIComponent(
      trimmed,
    )}`;
    const res = await fetch(url, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as NominatimItem[];
    if (!Array.isArray(data)) return [];
    return data
      .map((item): LocationSearchResult | null => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const parts = item.display_name.split(',').map((s) => s.trim());
        const title = parts[0] || trimmed;
        const subtitle = parts.slice(1, 3).join(', ') || 'Global Search';
        const isCityOrAdmin =
          item.type === 'city' || item.type === 'administrative' || item.class === 'boundary';
        return {
          id: `osm-${item.place_id}`,
          title,
          subtitle,
          lat,
          lng,
          cameraAlt: isCityOrAdmin ? 9500 : 3400,
          pitch: -34,
          heading: 352,
          regionId: 'global',
          source: 'global',
        };
      })
      .filter((x): x is LocationSearchResult => x !== null);
  } catch {
    return [];
  }
}
