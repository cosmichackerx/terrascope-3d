import { proceduralElevationAt } from './geodesy';

export type LandmarkPartKind = 'box' | 'cylinder';

export interface LandmarkPartDef {
  idSuffix: string;
  kind: LandmarkPartKind;
  /** Offset from structure anchor in local East (m) and North (m) */
  eastM: number;
  northM: number;
  /** Base offset above terrain surface (m) before height/2 center placement */
  baseOffsetM: number;
  widthM: number;
  depthM: number;
  heightM: number;
  /** For tapered cylinders/cones (e.g. spires, mosque roof, pyramids) */
  topRadiusM?: number;
  bottomRadiusM?: number;
  headingDeg?: number;
  colorHex: string;
  outlineHex?: string;
  /** Emissive intensity at dusk/night (0..1) */
  nightBeacon?: boolean;
}

export interface LandmarkStructureDef {
  id: string;
  name: string;
  regionId: string;
  lat: number;
  lng: number;
  /** Hero structures stay visible even on low-end Software WebGL */
  hero: boolean;
  maxDistanceM: number;
  parts: LandmarkPartDef[];
}

export interface WorldLandmarkPart {
  entityId: string;
  structureId: string;
  structureName: string;
  regionId: string;
  kind: LandmarkPartKind;
  lat: number;
  lng: number;
  centerAltM: number;
  widthM: number;
  depthM: number;
  heightM: number;
  topRadiusM: number;
  bottomRadiusM: number;
  headingDeg: number;
  colorHex: string;
  outlineHex: string;
  nightBeacon: boolean;
  maxDistanceM: number;
}

const METERS_PER_DEG_LAT = 111_320;

/**
 * Architectural 3D landmarks and procedural skyline clusters across TerraScope's
 * 6 signature regions. Pure descriptor definitions make heights, exaggeration
 * updates, and hardware-tier LOD deterministic and testable.
 */
export const LANDMARK_STRUCTURES: LandmarkStructureDef[] = [
  // ── 1. ISLAMABAD & MARGALLA HILLS ──────────────────────────────────────────
  {
    id: 'struct-faisal-mosque',
    name: 'Faisal Mosque',
    regionId: 'islamabad',
    lat: 33.7295,
    lng: 73.0372,
    hero: true,
    maxDistanceM: 42_000,
    parts: [
      {
        idSuffix: 'plaza',
        kind: 'box',
        eastM: 0,
        northM: 0,
        baseOffsetM: 0,
        widthM: 120,
        depthM: 120,
        heightM: 10,
        headingDeg: 45,
        colorHex: '#e2e8f0',
        outlineHex: '#94a3b8',
      },
      {
        idSuffix: 'tent-roof',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 10,
        widthM: 92,
        depthM: 92,
        heightM: 48,
        topRadiusM: 4,
        bottomRadiusM: 52,
        colorHex: '#f8fafc',
        outlineHex: '#cbd5e1',
        nightBeacon: true,
      },
      {
        idSuffix: 'minaret-ne',
        kind: 'cylinder',
        eastM: 54,
        northM: 54,
        baseOffsetM: 6,
        widthM: 8,
        depthM: 8,
        heightM: 88,
        topRadiusM: 2.2,
        bottomRadiusM: 4.0,
        colorHex: '#f1f5f9',
        outlineHex: '#cbd5e1',
        nightBeacon: true,
      },
      {
        idSuffix: 'minaret-nw',
        kind: 'cylinder',
        eastM: -54,
        northM: 54,
        baseOffsetM: 6,
        widthM: 8,
        depthM: 8,
        heightM: 88,
        topRadiusM: 2.2,
        bottomRadiusM: 4.0,
        colorHex: '#f1f5f9',
        outlineHex: '#cbd5e1',
        nightBeacon: true,
      },
      {
        idSuffix: 'minaret-se',
        kind: 'cylinder',
        eastM: 54,
        northM: -54,
        baseOffsetM: 6,
        widthM: 8,
        depthM: 8,
        heightM: 88,
        topRadiusM: 2.2,
        bottomRadiusM: 4.0,
        colorHex: '#f1f5f9',
        outlineHex: '#cbd5e1',
        nightBeacon: true,
      },
      {
        idSuffix: 'minaret-sw',
        kind: 'cylinder',
        eastM: -54,
        northM: -54,
        baseOffsetM: 6,
        widthM: 8,
        depthM: 8,
        heightM: 88,
        topRadiusM: 2.2,
        bottomRadiusM: 4.0,
        colorHex: '#f1f5f9',
        outlineHex: '#cbd5e1',
        nightBeacon: true,
      },
    ],
  },
  {
    id: 'struct-isb-centaurus',
    name: 'Centaurus Blue Area Skyline',
    regionId: 'islamabad',
    lat: 33.7077,
    lng: 73.0499,
    hero: true,
    maxDistanceM: 38_000,
    parts: [
      {
        idSuffix: 'podium',
        kind: 'box',
        eastM: 0,
        northM: 0,
        baseOffsetM: 0,
        widthM: 145,
        depthM: 76,
        heightM: 34,
        headingDeg: 18,
        colorHex: '#64748b',
        outlineHex: '#334155',
      },
      {
        idSuffix: 'tower-center',
        kind: 'box',
        eastM: 0,
        northM: 0,
        baseOffsetM: 34,
        widthM: 34,
        depthM: 32,
        heightM: 112,
        headingDeg: 18,
        colorHex: '#93c5fd',
        outlineHex: '#38bdf8',
        nightBeacon: true,
      },
      {
        idSuffix: 'tower-west',
        kind: 'box',
        eastM: -44,
        northM: -10,
        baseOffsetM: 34,
        widthM: 28,
        depthM: 28,
        heightM: 92,
        headingDeg: 18,
        colorHex: '#7dd3fc',
        outlineHex: '#0284c7',
      },
      {
        idSuffix: 'tower-east',
        kind: 'box',
        eastM: 44,
        northM: 10,
        baseOffsetM: 34,
        widthM: 28,
        depthM: 28,
        heightM: 92,
        headingDeg: 18,
        colorHex: '#7dd3fc',
        outlineHex: '#0284c7',
      },
    ],
  },
  {
    id: 'struct-pakistan-monument',
    name: 'Pakistan Monument & Daman-e-Koh Beacon',
    regionId: 'islamabad',
    lat: 33.6931,
    lng: 73.0686,
    hero: false,
    maxDistanceM: 30_000,
    parts: [
      {
        idSuffix: 'petals',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 0,
        widthM: 64,
        depthM: 64,
        heightM: 38,
        topRadiusM: 12,
        bottomRadiusM: 32,
        colorHex: '#e5e7eb',
        outlineHex: '#94a3b8',
        nightBeacon: true,
      },
    ],
  },

  // ── 2. SAN FRANCISCO BAY ───────────────────────────────────────────────────
  {
    id: 'struct-golden-gate',
    name: 'Golden Gate Bridge',
    regionId: 'san-francisco',
    lat: 37.8199,
    lng: -122.4783,
    hero: true,
    maxDistanceM: 52_000,
    parts: [
      {
        idSuffix: 'deck',
        kind: 'box',
        eastM: 0,
        northM: 0,
        baseOffsetM: 64,
        widthM: 32,
        depthM: 1620,
        heightM: 10,
        headingDeg: 170,
        colorHex: '#c2410c',
        outlineHex: '#7c2d12',
      },
      {
        idSuffix: 'north-tower',
        kind: 'box',
        eastM: -88,
        northM: 520,
        baseOffsetM: 0,
        widthM: 36,
        depthM: 22,
        heightM: 228,
        headingDeg: 170,
        colorHex: '#ea580c',
        outlineHex: '#9a3412',
        nightBeacon: true,
      },
      {
        idSuffix: 'south-tower',
        kind: 'box',
        eastM: 88,
        northM: -520,
        baseOffsetM: 0,
        widthM: 36,
        depthM: 22,
        heightM: 228,
        headingDeg: 170,
        colorHex: '#ea580c',
        outlineHex: '#9a3412',
        nightBeacon: true,
      },
    ],
  },
  {
    id: 'struct-sf-skyline',
    name: 'San Francisco Financial Skyline',
    regionId: 'san-francisco',
    lat: 37.7918,
    lng: -122.3988,
    hero: true,
    maxDistanceM: 46_000,
    parts: [
      {
        idSuffix: 'salesforce',
        kind: 'cylinder',
        eastM: 210,
        northM: -190,
        baseOffsetM: 0,
        widthM: 62,
        depthM: 62,
        heightM: 326,
        topRadiusM: 19,
        bottomRadiusM: 31,
        colorHex: '#bae6fd',
        outlineHex: '#38bdf8',
        nightBeacon: true,
      },
      {
        idSuffix: 'transamerica',
        kind: 'cylinder',
        eastM: -320,
        northM: 380,
        baseOffsetM: 0,
        widthM: 56,
        depthM: 56,
        heightM: 260,
        topRadiusM: 3,
        bottomRadiusM: 28,
        colorHex: '#e2e8f0',
        outlineHex: '#94a3b8',
        nightBeacon: true,
      },
      {
        idSuffix: 'embarcadero-1',
        kind: 'box',
        eastM: 40,
        northM: 140,
        baseOffsetM: 0,
        widthM: 76,
        depthM: 48,
        heightM: 175,
        headingDeg: 15,
        colorHex: '#94a3b8',
        outlineHex: '#475569',
      },
      {
        idSuffix: 'embarcadero-2',
        kind: 'box',
        eastM: -140,
        northM: -40,
        baseOffsetM: 0,
        widthM: 58,
        depthM: 58,
        heightM: 210,
        headingDeg: 15,
        colorHex: '#64748b',
        outlineHex: '#334155',
      },
    ],
  },
  {
    id: 'struct-alcatraz',
    name: 'Alcatraz Lighthouse & Cellhouse',
    regionId: 'san-francisco',
    lat: 37.8267,
    lng: -122.423,
    hero: false,
    maxDistanceM: 34_000,
    parts: [
      {
        idSuffix: 'cellhouse',
        kind: 'box',
        eastM: 0,
        northM: 0,
        baseOffsetM: 0,
        widthM: 130,
        depthM: 52,
        heightM: 28,
        headingDeg: 35,
        colorHex: '#cbd5e1',
        outlineHex: '#64748b',
      },
      {
        idSuffix: 'lighthouse',
        kind: 'cylinder',
        eastM: 24,
        northM: -18,
        baseOffsetM: 28,
        widthM: 12,
        depthM: 12,
        heightM: 34,
        topRadiusM: 4,
        bottomRadiusM: 6,
        colorHex: '#fef3c7',
        outlineHex: '#f59e0b',
        nightBeacon: true,
      },
    ],
  },

  // ── 3. SWISS ALPS — MATTERHORN ─────────────────────────────────────────────
  {
    id: 'struct-gornergrat',
    name: 'Gornergrat Alpine Observatory',
    regionId: 'swiss-alps',
    lat: 45.9835,
    lng: 7.7848,
    hero: true,
    maxDistanceM: 42_000,
    parts: [
      {
        idSuffix: 'kulm-base',
        kind: 'box',
        eastM: 0,
        northM: 0,
        baseOffsetM: 0,
        widthM: 86,
        depthM: 46,
        heightM: 32,
        headingDeg: 62,
        colorHex: '#d6d3d1',
        outlineHex: '#78716c',
      },
      {
        idSuffix: 'dome-east',
        kind: 'cylinder',
        eastM: 24,
        northM: 10,
        baseOffsetM: 32,
        widthM: 26,
        depthM: 26,
        heightM: 22,
        topRadiusM: 9,
        bottomRadiusM: 13,
        colorHex: '#e2e8f0',
        outlineHex: '#64748b',
        nightBeacon: true,
      },
      {
        idSuffix: 'dome-west',
        kind: 'cylinder',
        eastM: -24,
        northM: -10,
        baseOffsetM: 32,
        widthM: 22,
        depthM: 22,
        heightM: 18,
        topRadiusM: 8,
        bottomRadiusM: 11,
        colorHex: '#f1f5f9',
        outlineHex: '#64748b',
      },
    ],
  },
  {
    id: 'struct-hornlihutte',
    name: 'Hörnlihutte Refuge & Summit Beacon',
    regionId: 'swiss-alps',
    lat: 45.9822,
    lng: 7.6768,
    hero: true,
    maxDistanceM: 36_000,
    parts: [
      {
        idSuffix: 'hut',
        kind: 'box',
        eastM: 0,
        northM: 0,
        baseOffsetM: 0,
        widthM: 58,
        depthM: 34,
        heightM: 24,
        headingDeg: 38,
        colorHex: '#fca5a5',
        outlineHex: '#dc2626',
        nightBeacon: true,
      },
    ],
  },

  // ── 4. TOKYO BAY ───────────────────────────────────────────────────────────
  {
    id: 'struct-tokyo-tower',
    name: 'Tokyo Tower & Roppongi Spire',
    regionId: 'tokyo-bay',
    lat: 35.6586,
    lng: 139.7454,
    hero: true,
    maxDistanceM: 50_000,
    parts: [
      {
        idSuffix: 'base-frame',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 0,
        widthM: 88,
        depthM: 88,
        heightM: 155,
        topRadiusM: 16,
        bottomRadiusM: 44,
        colorHex: '#f97316',
        outlineHex: '#ea580c',
        nightBeacon: true,
      },
      {
        idSuffix: 'upper-mast',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 155,
        widthM: 32,
        depthM: 32,
        heightM: 178,
        topRadiusM: 3,
        bottomRadiusM: 16,
        colorHex: '#f8fafc',
        outlineHex: '#f97316',
        nightBeacon: true,
      },
    ],
  },
  {
    id: 'struct-tokyo-skytree',
    name: 'Tokyo Skytree',
    regionId: 'tokyo-bay',
    lat: 35.7101,
    lng: 139.8107,
    hero: true,
    maxDistanceM: 58_000,
    parts: [
      {
        idSuffix: 'shaft',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 0,
        widthM: 68,
        depthM: 68,
        heightM: 460,
        topRadiusM: 14,
        bottomRadiusM: 34,
        colorHex: '#e0f2fe',
        outlineHex: '#38bdf8',
        nightBeacon: true,
      },
      {
        idSuffix: 'deck',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 340,
        widthM: 48,
        depthM: 48,
        heightM: 32,
        topRadiusM: 22,
        bottomRadiusM: 24,
        colorHex: '#bae6fd',
        outlineHex: '#0ea5e9',
        nightBeacon: true,
      },
      {
        idSuffix: 'antenna',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 460,
        widthM: 18,
        depthM: 18,
        heightM: 174,
        topRadiusM: 2,
        bottomRadiusM: 9,
        colorHex: '#f8fafc',
        outlineHex: '#38bdf8',
        nightBeacon: true,
      },
    ],
  },
  {
    id: 'struct-rainbow-bridge',
    name: 'Rainbow Bridge & Odaiba Skyline',
    regionId: 'tokyo-bay',
    lat: 35.6366,
    lng: 139.7632,
    hero: false,
    maxDistanceM: 38_000,
    parts: [
      {
        idSuffix: 'deck',
        kind: 'box',
        eastM: 0,
        northM: 0,
        baseOffsetM: 52,
        widthM: 30,
        depthM: 820,
        heightM: 8,
        headingDeg: 112,
        colorHex: '#e2e8f0',
        outlineHex: '#94a3b8',
      },
      {
        idSuffix: 'pylon-w',
        kind: 'box',
        eastM: -265,
        northM: 108,
        baseOffsetM: 0,
        widthM: 32,
        depthM: 18,
        heightM: 126,
        headingDeg: 112,
        colorHex: '#f8fafc',
        outlineHex: '#cbd5e1',
        nightBeacon: true,
      },
      {
        idSuffix: 'pylon-e',
        kind: 'box',
        eastM: 265,
        northM: -108,
        baseOffsetM: 0,
        widthM: 32,
        depthM: 18,
        heightM: 126,
        headingDeg: 112,
        colorHex: '#f8fafc',
        outlineHex: '#cbd5e1',
        nightBeacon: true,
      },
    ],
  },

  // ── 5. DUBAI COAST ─────────────────────────────────────────────────────────
  {
    id: 'struct-burj-khalifa',
    name: 'Burj Khalifa & Downtown Skyline',
    regionId: 'dubai-coast',
    lat: 25.1972,
    lng: 55.2744,
    hero: true,
    maxDistanceM: 68_000,
    parts: [
      {
        idSuffix: 'tier-1',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 0,
        widthM: 124,
        depthM: 124,
        heightM: 260,
        topRadiusM: 42,
        bottomRadiusM: 62,
        colorHex: '#cbd5e1',
        outlineHex: '#64748b',
      },
      {
        idSuffix: 'tier-2',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 260,
        widthM: 84,
        depthM: 84,
        heightM: 280,
        topRadiusM: 22,
        bottomRadiusM: 42,
        colorHex: '#e2e8f0',
        outlineHex: '#94a3b8',
      },
      {
        idSuffix: 'spire',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 540,
        widthM: 44,
        depthM: 44,
        heightM: 288,
        topRadiusM: 2.5,
        bottomRadiusM: 22,
        colorHex: '#f8fafc',
        outlineHex: '#38bdf8',
        nightBeacon: true,
      },
      {
        idSuffix: 'downtown-a',
        kind: 'box',
        eastM: 220,
        northM: -140,
        baseOffsetM: 0,
        widthM: 58,
        depthM: 58,
        heightM: 290,
        headingDeg: 25,
        colorHex: '#93c5fd',
        outlineHex: '#38bdf8',
      },
      {
        idSuffix: 'downtown-b',
        kind: 'box',
        eastM: -210,
        northM: 180,
        baseOffsetM: 0,
        widthM: 52,
        depthM: 52,
        heightM: 245,
        headingDeg: 10,
        colorHex: '#bae6fd',
        outlineHex: '#0ea5e9',
      },
    ],
  },
  {
    id: 'struct-burj-al-arab',
    name: 'Burj Al Arab & Marina Skyline',
    regionId: 'dubai-coast',
    lat: 25.1412,
    lng: 55.1853,
    hero: true,
    maxDistanceM: 48_000,
    parts: [
      {
        idSuffix: 'sail',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 0,
        widthM: 92,
        depthM: 92,
        heightM: 321,
        topRadiusM: 12,
        bottomRadiusM: 46,
        colorHex: '#f8fafc',
        outlineHex: '#38bdf8',
        nightBeacon: true,
      },
      {
        idSuffix: 'marina-1',
        kind: 'box',
        eastM: -3400,
        northM: -4600,
        baseOffsetM: 0,
        widthM: 64,
        depthM: 64,
        heightM: 340,
        headingDeg: 40,
        colorHex: '#cbd5e1',
        outlineHex: '#38bdf8',
        nightBeacon: true,
      },
      {
        idSuffix: 'marina-2',
        kind: 'box',
        eastM: -3540,
        northM: -4420,
        baseOffsetM: 0,
        widthM: 56,
        depthM: 56,
        heightM: 295,
        headingDeg: 40,
        colorHex: '#93c5fd',
        outlineHex: '#0284c7',
      },
    ],
  },

  // ── 6. GRAND CANYON ────────────────────────────────────────────────────────
  {
    id: 'struct-desert-view',
    name: 'Desert View Watchtower',
    regionId: 'grand-canyon',
    lat: 36.0442,
    lng: -111.8261,
    hero: true,
    maxDistanceM: 42_000,
    parts: [
      {
        idSuffix: 'kiva-base',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 0,
        widthM: 38,
        depthM: 38,
        heightM: 16,
        topRadiusM: 18,
        bottomRadiusM: 20,
        colorHex: '#b45309',
        outlineHex: '#78350f',
      },
      {
        idSuffix: 'stone-tower',
        kind: 'cylinder',
        eastM: 0,
        northM: 0,
        baseOffsetM: 16,
        widthM: 22,
        depthM: 22,
        heightM: 42,
        topRadiusM: 8,
        bottomRadiusM: 11,
        colorHex: '#d97706',
        outlineHex: '#92400e',
        nightBeacon: true,
      },
    ],
  },
  {
    id: 'struct-mather-overlook',
    name: 'Mather Point Rim Observatory',
    regionId: 'grand-canyon',
    lat: 36.0619,
    lng: -112.1078,
    hero: false,
    maxDistanceM: 32_000,
    parts: [
      {
        idSuffix: 'visitor-pavilion',
        kind: 'box',
        eastM: 0,
        northM: 0,
        baseOffsetM: 0,
        widthM: 72,
        depthM: 36,
        heightM: 18,
        headingDeg: 18,
        colorHex: '#d6d3d1',
        outlineHex: '#78716c',
        nightBeacon: true,
      },
    ],
  },
];

/**
 * Resolves procedural 3D landmark primitives to exact world lat/lng/altitudes
 * grounded cleanly onto TerraScope's procedural terrain (respecting terrain exaggeration
 * and software-WebGL hardware budgets).
 */
export function computeLandmarkWorldParts(
  structures: LandmarkStructureDef[],
  exaggerationFactor: number,
  heroOnly: boolean,
  terrainSampler: (lat: number, lng: number) => number = proceduralElevationAt,
): WorldLandmarkPart[] {
  const exag = Math.max(0.01, exaggerationFactor);
  const out: WorldLandmarkPart[] = [];

  for (const s of structures) {
    if (heroOnly && !s.hero) continue;
    const cosLat = Math.max(0.2, Math.cos((s.lat * Math.PI) / 180));
    const anchorGroundM = terrainSampler(s.lat, s.lng) * exag;

    for (const part of s.parts) {
      const partLat = s.lat + part.northM / METERS_PER_DEG_LAT;
      const partLng = s.lng + part.eastM / (METERS_PER_DEG_LAT * cosLat);
      // Sample part ground directly when part spans far (>400m from anchor, e.g. bridges/skyline)
      const distFromAnchor = Math.hypot(part.eastM, part.northM);
      const baseGroundM =
        distFromAnchor > 400 ? terrainSampler(partLat, partLng) * exag : anchorGroundM;

      out.push({
        entityId: `landmark-struct-${s.id}-${part.idSuffix}`,
        structureId: s.id,
        structureName: s.name,
        regionId: s.regionId,
        kind: part.kind,
        lat: partLat,
        lng: partLng,
        centerAltM: baseGroundM + part.baseOffsetM + part.heightM * 0.5,
        widthM: part.widthM,
        depthM: part.depthM,
        heightM: part.heightM,
        topRadiusM: part.topRadiusM ?? Math.max(4, Math.min(part.widthM, part.depthM) * 0.5),
        bottomRadiusM: part.bottomRadiusM ?? Math.max(4, Math.min(part.widthM, part.depthM) * 0.5),
        headingDeg: part.headingDeg ?? 0,
        colorHex: part.colorHex,
        outlineHex: part.outlineHex ?? '#475569',
        nightBeacon: Boolean(part.nightBeacon),
        maxDistanceM: heroOnly ? Math.min(s.maxDistanceM, 34_000) : s.maxDistanceM,
      });
    }
  }

  return out;
}
