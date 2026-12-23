import { haversineMeters } from './geodesy';

export type TerrainFeatureCategory = 'city' | 'peak' | 'landmark';

export interface TerrainFeature {
  id: string;
  name: string;
  category: TerrainFeatureCategory;
  regionId: string;
  lat: number;
  lng: number;
  /** Optional known summit/surface elevation in meters (used for peak labels & fallback height) */
  elevationM?: number;
  /** Minimum camera altitude (m) where this feature should remain visible */
  minCameraAltM: number;
  /** Maximum camera altitude (m) where this feature remains visible before fading out */
  maxCameraAltM: number;
  /** Priority tier (1 = major continental/regional, 2 = local) */
  priority: 1 | 2;
}

/**
 * Curated global terrain catalog of Cities, Mountain Peaks, and Landmarks
 * rendered via Cesium.LabelCollection with dynamic camera-altitude visibility.
 */
export const TERRAIN_FEATURES: TerrainFeature[] = [
  // --- CITIES (visible from continental/orbital down to local altitude) ---
  {
    id: 'city-islamabad',
    name: 'ISLAMABAD',
    category: 'city',
    regionId: 'islamabad',
    lat: 33.6844,
    lng: 73.0479,
    elevationM: 540,
    minCameraAltM: 900,
    maxCameraAltM: 9_500_000,
    priority: 1,
  },
  {
    id: 'city-rawalpindi',
    name: 'RAWALPINDI',
    category: 'city',
    regionId: 'islamabad',
    lat: 33.5973,
    lng: 73.0479,
    elevationM: 508,
    minCameraAltM: 1200,
    maxCameraAltM: 2_400_000,
    priority: 2,
  },
  {
    id: 'city-murree',
    name: 'MURREE',
    category: 'city',
    regionId: 'islamabad',
    lat: 33.907,
    lng: 73.3943,
    elevationM: 2291,
    minCameraAltM: 1500,
    maxCameraAltM: 1_200_000,
    priority: 2,
  },
  {
    id: 'city-san-francisco',
    name: 'SAN FRANCISCO',
    category: 'city',
    regionId: 'san-francisco',
    lat: 37.7749,
    lng: -122.4194,
    elevationM: 16,
    minCameraAltM: 900,
    maxCameraAltM: 9_500_000,
    priority: 1,
  },
  {
    id: 'city-sausalito',
    name: 'SAUSALITO',
    category: 'city',
    regionId: 'san-francisco',
    lat: 37.8591,
    lng: -122.4853,
    elevationM: 12,
    minCameraAltM: 800,
    maxCameraAltM: 450_000,
    priority: 2,
  },
  {
    id: 'city-zermatt',
    name: 'ZERMATT',
    category: 'city',
    regionId: 'swiss-alps',
    lat: 46.0207,
    lng: 7.7491,
    elevationM: 1620,
    minCameraAltM: 800,
    maxCameraAltM: 2_800_000,
    priority: 1,
  },
  {
    id: 'city-tokyo',
    name: 'TOKYO',
    category: 'city',
    regionId: 'tokyo-bay',
    lat: 35.6762,
    lng: 139.6503,
    elevationM: 40,
    minCameraAltM: 900,
    maxCameraAltM: 9_500_000,
    priority: 1,
  },
  {
    id: 'city-yokohama',
    name: 'YOKOHAMA',
    category: 'city',
    regionId: 'tokyo-bay',
    lat: 35.4437,
    lng: 139.638,
    elevationM: 20,
    minCameraAltM: 1200,
    maxCameraAltM: 2_200_000,
    priority: 2,
  },
  {
    id: 'city-dubai',
    name: 'DUBAI',
    category: 'city',
    regionId: 'dubai-coast',
    lat: 25.2048,
    lng: 55.2708,
    elevationM: 10,
    minCameraAltM: 900,
    maxCameraAltM: 9_500_000,
    priority: 1,
  },
  {
    id: 'city-tusayan',
    name: 'GRAND CANYON VILLAGE',
    category: 'city',
    regionId: 'grand-canyon',
    lat: 36.0544,
    lng: -112.1401,
    elevationM: 2070,
    minCameraAltM: 800,
    maxCameraAltM: 1_800_000,
    priority: 1,
  },

  // --- PEAKS (visible from regional mountain altitude down to close-up) ---
  {
    id: 'peak-tilla-charouni',
    name: 'Tilla Charouni',
    category: 'peak',
    regionId: 'islamabad',
    lat: 33.7652,
    lng: 73.0688,
    elevationM: 1604,
    minCameraAltM: 250,
    maxCameraAltM: 180_000,
    priority: 1,
  },
  {
    id: 'peak-pir-sohawa',
    name: 'Pir Sohawa Ridge',
    category: 'peak',
    regionId: 'islamabad',
    lat: 33.788,
    lng: 73.1095,
    elevationM: 1180,
    minCameraAltM: 250,
    maxCameraAltM: 140_000,
    priority: 1,
  },
  {
    id: 'peak-margalla-crest',
    name: 'Margalla Hills Crest',
    category: 'peak',
    regionId: 'islamabad',
    lat: 33.7545,
    lng: 73.012,
    elevationM: 1320,
    minCameraAltM: 250,
    maxCameraAltM: 120_000,
    priority: 2,
  },
  {
    id: 'peak-mount-tamalpais',
    name: 'Mount Tamalpais',
    category: 'peak',
    regionId: 'san-francisco',
    lat: 37.9235,
    lng: -122.5965,
    elevationM: 784,
    minCameraAltM: 250,
    maxCameraAltM: 180_000,
    priority: 1,
  },
  {
    id: 'peak-hawk-hill',
    name: 'Hawk Hill Headlands',
    category: 'peak',
    regionId: 'san-francisco',
    lat: 37.827,
    lng: -122.4994,
    elevationM: 281,
    minCameraAltM: 150,
    maxCameraAltM: 65_000,
    priority: 2,
  },
  {
    id: 'peak-matterhorn',
    name: 'Matterhorn',
    category: 'peak',
    regionId: 'swiss-alps',
    lat: 45.9763,
    lng: 7.6586,
    elevationM: 4478,
    minCameraAltM: 300,
    maxCameraAltM: 420_000,
    priority: 1,
  },
  {
    id: 'peak-monte-rosa',
    name: 'Dufourspitze (Monte Rosa)',
    category: 'peak',
    regionId: 'swiss-alps',
    lat: 45.9369,
    lng: 7.8668,
    elevationM: 4634,
    minCameraAltM: 300,
    maxCameraAltM: 420_000,
    priority: 1,
  },
  {
    id: 'peak-breithorn',
    name: 'Breithorn Summit',
    category: 'peak',
    regionId: 'swiss-alps',
    lat: 45.9411,
    lng: 7.7475,
    elevationM: 4164,
    minCameraAltM: 300,
    maxCameraAltM: 220_000,
    priority: 2,
  },
  {
    id: 'peak-mount-fuji',
    name: 'Mount Fuji',
    category: 'peak',
    regionId: 'tokyo-bay',
    lat: 35.3606,
    lng: 138.7274,
    elevationM: 3776,
    minCameraAltM: 400,
    maxCameraAltM: 650_000,
    priority: 1,
  },
  {
    id: 'peak-bright-angel',
    name: 'Bright Angel Point',
    category: 'peak',
    regionId: 'grand-canyon',
    lat: 36.1972,
    lng: -112.0522,
    elevationM: 2483,
    minCameraAltM: 250,
    maxCameraAltM: 180_000,
    priority: 1,
  },
  {
    id: 'peak-isis-temple',
    name: 'Isis Temple Butte',
    category: 'peak',
    regionId: 'grand-canyon',
    lat: 36.1438,
    lng: -112.1195,
    elevationM: 2137,
    minCameraAltM: 250,
    maxCameraAltM: 120_000,
    priority: 2,
  },

  // --- LANDMARKS (visible at low-to-medium camera altitude) ---
  {
    id: 'lm-faisal-mosque',
    name: 'Faisal Mosque',
    category: 'landmark',
    regionId: 'islamabad',
    lat: 33.7295,
    lng: 73.0372,
    elevationM: 585,
    minCameraAltM: 0,
    maxCameraAltM: 36_000,
    priority: 1,
  },
  {
    id: 'lm-daman-e-koh',
    name: 'Daman-e-Koh Overlook',
    category: 'landmark',
    regionId: 'islamabad',
    lat: 33.7393,
    lng: 73.0554,
    elevationM: 730,
    minCameraAltM: 0,
    maxCameraAltM: 38_000,
    priority: 1,
  },
  {
    id: 'lm-rawal-lake',
    name: 'Rawal Lake Reservoir',
    category: 'landmark',
    regionId: 'islamabad',
    lat: 33.7025,
    lng: 73.128,
    elevationM: 534,
    minCameraAltM: 0,
    maxCameraAltM: 48_000,
    priority: 1,
  },
  {
    id: 'lm-pakistan-monument',
    name: 'Pakistan Monument & Shakarparian',
    category: 'landmark',
    regionId: 'islamabad',
    lat: 33.6931,
    lng: 73.0689,
    elevationM: 605,
    minCameraAltM: 0,
    maxCameraAltM: 28_000,
    priority: 2,
  },
  {
    id: 'lm-tarbela-dam',
    name: 'Tarbela Dam',
    category: 'landmark',
    regionId: 'islamabad',
    lat: 34.0889,
    lng: 72.6978,
    elevationM: 472,
    minCameraAltM: 0,
    maxCameraAltM: 95_000,
    priority: 1,
  },
  {
    id: 'lm-golden-gate',
    name: 'Golden Gate Bridge',
    category: 'landmark',
    regionId: 'san-francisco',
    lat: 37.8199,
    lng: -122.4783,
    elevationM: 67,
    minCameraAltM: 0,
    maxCameraAltM: 45_000,
    priority: 1,
  },
  {
    id: 'lm-alcatraz',
    name: 'Alcatraz Island',
    category: 'landmark',
    regionId: 'san-francisco',
    lat: 37.827,
    lng: -122.423,
    elevationM: 41,
    minCameraAltM: 0,
    maxCameraAltM: 32_000,
    priority: 2,
  },
  {
    id: 'lm-gornergrat',
    name: 'Gornergrat Observatory',
    category: 'landmark',
    regionId: 'swiss-alps',
    lat: 45.9836,
    lng: 7.7848,
    elevationM: 3089,
    minCameraAltM: 0,
    maxCameraAltM: 48_000,
    priority: 1,
  },
  {
    id: 'lm-rainbow-bridge',
    name: 'Rainbow Bridge & Odaiba',
    category: 'landmark',
    regionId: 'tokyo-bay',
    lat: 35.6366,
    lng: 139.7631,
    elevationM: 52,
    minCameraAltM: 0,
    maxCameraAltM: 36_000,
    priority: 1,
  },
  {
    id: 'lm-haneda-airport',
    name: 'Haneda International Runways',
    category: 'landmark',
    regionId: 'tokyo-bay',
    lat: 35.5494,
    lng: 139.7798,
    elevationM: 12,
    minCameraAltM: 0,
    maxCameraAltM: 42_000,
    priority: 1,
  },
  {
    id: 'lm-palm-jumeirah',
    name: 'Palm Jumeirah Crescent',
    category: 'landmark',
    regionId: 'dubai-coast',
    lat: 25.118,
    lng: 55.134,
    elevationM: 8,
    minCameraAltM: 0,
    maxCameraAltM: 52_000,
    priority: 1,
  },
  {
    id: 'lm-burj-khalifa',
    name: 'Burj Khalifa & Downtown',
    category: 'landmark',
    regionId: 'dubai-coast',
    lat: 25.1972,
    lng: 55.2744,
    elevationM: 828,
    minCameraAltM: 0,
    maxCameraAltM: 65_000,
    priority: 1,
  },
  {
    id: 'lm-mather-point',
    name: 'Mather Point Overlook',
    category: 'landmark',
    regionId: 'grand-canyon',
    lat: 36.0619,
    lng: -112.1078,
    elevationM: 2170,
    minCameraAltM: 0,
    maxCameraAltM: 42_000,
    priority: 1,
  },
];

export interface FeatureVisibilityResult {
  visible: boolean;
  alpha: number;
  scale: number;
}

export interface CameraGeoPos {
  lat: number;
  lng: number;
}

/**
 * Computes altitude-responsive visibility, fade opacity, and scale for a terrain label.
 * Cities dominate at orbital/continental altitudes, peaks emerge at regional altitudes,
 * and landmarks appear crisply at medium-to-close terrain altitudes.
 * Also culls far-side global labels beyond an altitude-scaled horizon radius so distant
 * cities never bleed through the curved Earth when viewing local terrain.
 */
export function computeFeatureLabelVisibility(
  feature: TerrainFeature,
  cameraAltitudeM: number,
  showLabels: boolean,
  cameraPos?: CameraGeoPos,
): FeatureVisibilityResult {
  if (!showLabels) {
    return { visible: false, alpha: 0, scale: 0.8 };
  }

  const alt = Math.max(0, cameraAltitudeM);
  if (alt < feature.minCameraAltM || alt > feature.maxCameraAltM) {
    return { visible: false, alpha: 0, scale: 0.85 };
  }

  // Horizon distance cull: prevents distant global cities (e.g. Dubai when viewing Islamabad)
  // from rendering across the curved Earth due to disabled depth testing.
  if (cameraPos && Number.isFinite(cameraPos.lat) && Number.isFinite(cameraPos.lng)) {
    const distM = haversineMeters(cameraPos.lat, cameraPos.lng, feature.lat, feature.lng);
    const maxHorizonDistM =
      feature.category === 'city'
        ? Math.max(135_000, alt * 14)
        : feature.category === 'peak'
          ? Math.max(95_000, alt * 12)
          : Math.max(55_000, alt * 10);
    if (distM > maxHorizonDistM) {
      return { visible: false, alpha: 0, scale: 0.85 };
    }
  }

  // Smooth fade near upper & lower altitude boundaries so labels don't pop harshly
  const upperFadeStart = feature.maxCameraAltM * 0.72;
  let alpha = 1;
  if (alt > upperFadeStart) {
    alpha = Math.max(
      0.15,
      1 - (alt - upperFadeStart) / Math.max(1, feature.maxCameraAltM - upperFadeStart),
    );
  } else if (feature.minCameraAltM > 0 && alt < feature.minCameraAltM * 1.45) {
    alpha = Math.max(
      0.2,
      (alt - feature.minCameraAltM) / Math.max(1, feature.minCameraAltM * 0.45),
    );
  }

  // Subtle altitude-coupled scale
  const scale =
    feature.category === 'city'
      ? alt > 500_000
        ? 0.92
        : 1.06
      : feature.category === 'peak'
        ? alt > 40_000
          ? 0.88
          : 1.0
        : alt > 15_000
          ? 0.86
          : 0.98;

  return { visible: true, alpha, scale };
}

export function formatTerrainFeatureLabel(feature: TerrainFeature): string {
  if (feature.category === 'peak' && feature.elevationM) {
    return `▲ ${feature.name} · ${feature.elevationM.toLocaleString('en-US')} m`;
  }
  return feature.name;
}

export function countVisibleFeaturesByCategory(
  cameraAltitudeM: number,
  showLabels: boolean,
): Record<TerrainFeatureCategory, number> {
  const counts: Record<TerrainFeatureCategory, number> = {
    city: 0,
    peak: 0,
    landmark: 0,
  };
  for (const f of TERRAIN_FEATURES) {
    if (computeFeatureLabelVisibility(f, cameraAltitudeM, showLabels).visible) {
      counts[f.category] += 1;
    }
  }
  return counts;
}
