import { clamp, computeBearingDeg, haversineMeters, normalizeAngleDeg, shortestAngleDeltaDeg } from './geodesy';
import type { RoadCorridor, WaterPolygon, WeatherMode } from './types';

/**
 * Verified navigable water polygons matching real satellite water bodies
 * so boats remain strictly inside real water areas.
 */
export const WATER_POLYGONS: WaterPolygon[] = [
  {
    id: 'rawal-lake',
    name: 'Rawal Lake Reservoir',
    regionId: 'islamabad',
    surfaceElevM: 534,
    avgDepthM: 18,
    polygon: [
      [73.1135, 33.6945],
      [73.1245, 33.6932],
      [73.1355, 33.6982],
      [73.1408, 33.7068],
      [73.1362, 33.7138],
      [73.1252, 33.7135],
      [73.1165, 33.7082],
      [73.1128, 33.7012],
    ],
  },
  {
    id: 'sf-bay',
    name: 'San Francisco Bay & Golden Gate',
    regionId: 'san-francisco',
    surfaceElevM: 0,
    avgDepthM: 42,
    polygon: [
      [-122.518, 37.804],
      [-122.468, 37.802],
      [-122.402, 37.808],
      [-122.375, 37.826],
      [-122.405, 37.852],
      [-122.468, 37.834],
      [-122.522, 37.822],
    ],
  },
  {
    id: 'tokyo-bay',
    name: 'Tokyo Bay Maritime Channel',
    regionId: 'tokyo-bay',
    surfaceElevM: 0,
    avgDepthM: 24,
    polygon: [
      [139.756, 35.636],
      [139.776, 35.639],
      [139.812, 35.616],
      [139.838, 35.575],
      [139.814, 35.554],
      [139.774, 35.578],
      [139.758, 35.612],
    ],
  },
  {
    id: 'dubai-gulf',
    name: 'Persian Gulf — Palm Crescent Waters',
    regionId: 'dubai-coast',
    surfaceElevM: 0,
    avgDepthM: 19,
    polygon: [
      [55.095, 25.105],
      [55.125, 25.092],
      [55.168, 25.112],
      [55.182, 25.146],
      [55.145, 25.162],
      [55.102, 25.144],
    ],
  },
  {
    id: 'lake-geneva',
    name: 'Alpine Glacial Basin',
    regionId: 'swiss-alps',
    surfaceElevM: 1605,
    avgDepthM: 32,
    polygon: [
      [7.725, 46.012],
      [7.752, 46.012],
      [7.758, 46.028],
      [7.732, 46.032],
    ],
  },
  {
    id: 'colorado-gorge',
    name: 'Colorado River Gorge Channel',
    regionId: 'grand-canyon',
    surfaceElevM: 735,
    avgDepthM: 12,
    polygon: [
      [-112.148, 36.092],
      [-112.118, 36.099],
      [-112.084, 36.103],
      [-112.082, 36.112],
      [-112.119, 36.108],
      [-112.152, 36.101],
    ],
  },
];

/**
 * Real-world paved road corridors tracing actual highways and scenic mountain roads
 * for authentic On-Road Mode for Cars and Bikes.
 */
export const ROAD_CORRIDORS: RoadCorridor[] = [
  {
    id: 'isb-jinnah-margalla',
    name: 'Jinnah Ave & Margalla Rd Loop',
    regionId: 'islamabad',
    speedLimitKmh: 90,
    loop: true,
    points: [
      [73.0275, 33.7042], // Sector F-8 / Jinnah Ave West
      [73.0388, 33.7115], // Blue Area West
      [73.0528, 33.7198], // Blue Area Central
      [73.0685, 33.7285], // Jinnah Ave / F-6
      [73.0762, 33.7332], // Margalla Rd East
      [73.0612, 33.7362], // Sector F-6 North
      [73.0468, 33.7294], // Faisal Mosque approach
      [73.0342, 33.7205], // Sector E-7 / F-7
    ],
  },
  {
    id: 'isb-daman-switchback',
    name: 'Daman-e-Koh Mountain Road',
    regionId: 'islamabad',
    speedLimitKmh: 65,
    loop: true,
    points: [
      [73.0525, 33.7298], // Zoo / Trailhead base
      [73.0568, 33.7345], // Hairpin 1
      [73.0545, 33.7388], // Daman-e-Koh Overlook
      [73.0615, 33.7438], // Pir Sohawa ridge
      [73.0692, 33.7405], // East ridge descent
      [73.0642, 33.7335], // Return towards F-6
    ],
  },
  {
    id: 'sf-golden-gate-101',
    name: 'US-101 Golden Gate & Marin Loop',
    regionId: 'san-francisco',
    speedLimitKmh: 85,
    loop: true,
    points: [
      [-122.4775, 37.8068], // South Toll Plaza
      [-122.4784, 37.8199], // Bridge Midspan
      [-122.4792, 37.8325], // Vista Point North
      [-122.4875, 37.8355], // Alexander Ave
      [-122.4955, 37.8295], // Conzelman Rd Overlook
      [-122.4848, 37.8262], // Headlands Return
    ],
  },
  {
    id: 'tokyo-rainbow-expressway',
    name: 'Shuto Route 11 & Odaiba Loop',
    regionId: 'tokyo-bay',
    speedLimitKmh: 80,
    loop: true,
    points: [
      [139.7545, 35.6378], // Shibaura Loop
      [139.7632, 35.6365], // Rainbow Bridge
      [139.7768, 35.6292], // Odaiba Waterfront
      [139.7885, 35.6238], // Ariake Junction
      [139.7792, 35.6185], // Tokyo Big Sight Blvd
      [139.7652, 35.6275], // Daiba Return
    ],
  },
  {
    id: 'dubai-palm-boulevard',
    name: 'Palm Jumeirah Trunk & Crescent Rd',
    regionId: 'dubai-coast',
    speedLimitKmh: 95,
    loop: true,
    points: [
      [55.1495, 25.1025], // Palm Trunk Entrance
      [55.1415, 25.1112], // Golden Mile
      [55.1342, 25.1195], // Nakheel Mall
      [55.1215, 25.1285], // Atlantis Crescent
      [55.1365, 25.1355], // East Crescent
      [55.1525, 25.1215], // East Boardwalk
    ],
  },
  {
    id: 'alps-zermatt-pass',
    name: 'Mattertal Alpine Pass Road',
    regionId: 'swiss-alps',
    speedLimitKmh: 70,
    loop: true,
    points: [
      [7.7475, 46.0205],
      [7.7362, 46.0112],
      [7.7215, 45.9985],
      [7.7352, 45.9955],
      [7.7512, 46.0088],
    ],
  },
  {
    id: 'canyon-rim-drive',
    name: 'Desert View South Rim Drive',
    regionId: 'grand-canyon',
    speedLimitKmh: 75,
    loop: true,
    points: [
      [-112.1402, 36.0545],
      [-112.1245, 36.0595],
      [-112.1078, 36.0619],
      [-112.0942, 36.0558],
      [-112.1185, 36.0495],
    ],
  },
];

/**
 * Ray-casting point-in-polygon check for [lng, lat] inside a closed ring.
 */
export function isPointInPolygon(
  lng: number,
  lat: number,
  polygon: Array<[number, number]>,
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function projectPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { lng: number; lat: number; t: number; distSq: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 1e-14 ? clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1) : 0;
  const lng = ax + dx * t;
  const lat = ay + dy * t;
  const ex = px - lng;
  const ey = py - lat;
  return { lng, lat, t, distSq: ex * ex + ey * ey };
}

export function findWaterBodyForRegion(regionId: string): WaterPolygon {
  return WATER_POLYGONS.find((w) => w.regionId === regionId) ?? WATER_POLYGONS[0];
}

export function getWaterPolygonCentroid(water: WaterPolygon): { lng: number; lat: number } {
  let sumLng = 0;
  let sumLat = 0;
  for (const [lng, lat] of water.polygon) {
    sumLng += lng;
    sumLat += lat;
  }
  return {
    lng: sumLng / water.polygon.length,
    lat: sumLat / water.polygon.length,
  };
}

/**
 * Keeps boats strictly inside real navigable water polygons.
 * If a proposed step crosses onto land, smoothly slides along the shoreline
 * and deflects inward slightly while reporting shoreline proximity + realistic depth.
 */
export function clampToWaterBody(
  lat: number,
  lng: number,
  regionId: string,
): {
  lat: number;
  lng: number;
  water: WaterPolygon;
  hitShoreline: boolean;
  depthM: number;
} {
  // Check all water polygons first in case boat navigated to another basin
  let water = WATER_POLYGONS.find((w) => isPointInPolygon(lng, lat, w.polygon));
  if (water) {
    const shoreDistM = distanceToPolygonBoundaryM(lat, lng, water.polygon);
    const depthFactor = clamp(shoreDistM / 320, 0.15, 1.15);
    return {
      lat,
      lng,
      water,
      hitShoreline: shoreDistM < 55,
      depthM: Math.max(2.2, Number((water.avgDepthM * depthFactor).toFixed(1))),
    };
  }

  // Outside water — clamp strictly back inside the nearest edge of the region's water polygon
  water = findWaterBodyForRegion(regionId);
  const poly = water.polygon;
  let bestLng = poly[0][0];
  let bestLat = poly[0][1];
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const proj = projectPointToSegment(lng, lat, a[0], a[1], b[0], b[1]);
    if (proj.distSq < bestDistSq) {
      bestDistSq = proj.distSq;
      bestLng = proj.lng;
      bestLat = proj.lat;
    }
  }

  // Pull slightly (6%) toward water basin centroid so vessel hull stays cleanly afloat
  const center = getWaterPolygonCentroid(water);
  const clampedLng = bestLng + (center.lng - bestLng) * 0.06;
  const clampedLat = bestLat + (center.lat - bestLat) * 0.06;

  return {
    lat: clampedLat,
    lng: clampedLng,
    water,
    hitShoreline: true,
    depthM: 2.5,
  };
}

function distanceToPolygonBoundaryM(
  lat: number,
  lng: number,
  polygon: Array<[number, number]>,
): number {
  let minM = Number.POSITIVE_INFINITY;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const proj = projectPointToSegment(lng, lat, a[0], a[1], b[0], b[1]);
    const d = haversineMeters(lat, lng, proj.lat, proj.lng);
    if (d < minM) minM = d;
  }
  return minM;
}

/**
 * Computes realistic water wave height, heave offset, and wave swell pitch/roll
 * coupled with active weather mode and vessel speed.
 */
export function computeWaveHydrodynamics(
  weather: WeatherMode,
  timeSec: number,
  speedKnots: number,
  headingDeg: number,
): {
  waveHeightM: number;
  heaveM: number;
  wavePitchDeg: number;
  waveRollDeg: number;
} {
  const baseAmp =
    weather === 'storm'
      ? 2.4
      : weather === 'rain'
        ? 1.25
        : weather === 'snow'
          ? 0.95
          : weather === 'clouds'
            ? 0.65
            : 0.35;

  const waveFreq = 1.15 + speedKnots * 0.045;
  const headingRad = (headingDeg * Math.PI) / 180;
  const swell1 = Math.sin(timeSec * waveFreq + headingRad);
  const swell2 = Math.cos(timeSec * (waveFreq * 0.63) - headingRad * 0.5);

  const heaveM = (swell1 * 0.65 + swell2 * 0.35) * (baseAmp * 0.5);
  const wavePitchDeg = swell1 * (baseAmp * 2.1) + clamp(speedKnots * 0.09, 0, 4.2);
  const waveRollDeg = swell2 * (baseAmp * 3.4);

  return {
    waveHeightM: Number(baseAmp.toFixed(1)),
    heaveM,
    wavePitchDeg: clamp(wavePitchDeg, -9, 11),
    waveRollDeg: clamp(waveRollDeg, -14, 14),
  };
}

/**
 * Snaps a car or bike onto the nearest paved road segment in On-Road Mode,
 * preserving smooth lane offset (-6m to +6m) and road alignment heading.
 */
export function snapToNearestRoad(
  lat: number,
  lng: number,
  currentHeadingDeg: number,
  laneOffsetM: number,
  regionId: string,
): {
  lat: number;
  lng: number;
  roadHeadingDeg: number;
  roadName: string;
  speedLimitKmh: number;
} {
  const candidates = ROAD_CORRIDORS.filter((r) => r.regionId === regionId);
  const pool = candidates.length > 0 ? candidates : ROAD_CORRIDORS;

  let bestRoad = pool[0];
  let bestProj = { lng: pool[0].points[0][0], lat: pool[0].points[0][1], distSq: Number.POSITIVE_INFINITY };
  let bestSegHeading = currentHeadingDeg;

  for (const road of pool) {
    const pts = road.points;
    const segCount = road.loop ? pts.length : pts.length - 1;
    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const proj = projectPointToSegment(lng, lat, a[0], a[1], b[0], b[1]);
      if (proj.distSq < bestProj.distSq) {
        bestProj = proj;
        bestRoad = road;
        const forwardBearing = computeBearingDeg(a[1], a[0], b[1], b[0]);
        const reverseBearing = normalizeAngleDeg(forwardBearing + 180);
        // Pick whichever direction along the road matches vehicle's current travel direction
        const diffFwd = Math.abs(shortestAngleDeltaDeg(currentHeadingDeg, forwardBearing));
        const diffRev = Math.abs(shortestAngleDeltaDeg(currentHeadingDeg, reverseBearing));
        bestSegHeading = diffFwd <= diffRev ? forwardBearing : reverseBearing;
      }
    }
  }

  // Apply lateral lane offset perpendicular to road heading (+right, -left)
  const clampedLane = clamp(laneOffsetM, -6, 6);
  const perpRad = (normalizeAngleDeg(bestSegHeading + 90) * Math.PI) / 180;
  const metersPerDegLat = 111320;
  const metersPerDegLng = Math.max(1e-5, 111320 * Math.cos((bestProj.lat * Math.PI) / 180));
  const finalLat = bestProj.lat + (Math.cos(perpRad) * clampedLane) / metersPerDegLat;
  const finalLng = bestProj.lng + (Math.sin(perpRad) * clampedLane) / metersPerDegLng;

  return {
    lat: finalLat,
    lng: finalLng,
    roadHeadingDeg: bestSegHeading,
    roadName: bestRoad.name,
    speedLimitKmh: bestRoad.speedLimitKmh,
  };
}

/**
 * Pure solar lighting calculator for Time-of-Day (0-24h) driving Cesium lighting,
 * sky horizon colors, sun elevation, and ambient mood labels.
 */
export function computeSolarLighting(timeOfDayHours: number): {
  phaseLabel: 'Night' | 'Dawn' | 'Morning' | 'Midday' | 'Golden Hour' | 'Sunset' | 'Dusk';
  sunElevationDeg: number;
  skyHex: string;
  sunColorHex: string;
  sunIntensity: number;
  brightnessShift: number;
  hueShift: number;
  isNight: boolean;
} {
  const h = ((timeOfDayHours % 24) + 24) % 24;
  // Simple smooth solar arc: peaks at 12:30 (+68°), rises ~06:00, sets ~18:30
  const sunElevationDeg = Math.sin(((h - 6.25) / 24) * Math.PI * 2) * 68;

  if (h < 5.0 || h >= 20.0) {
    return {
      phaseLabel: 'Night',
      sunElevationDeg,
      skyHex: '#050914',
      sunColorHex: '#64748b',
      sunIntensity: 0.45,
      brightnessShift: -0.58,
      hueShift: 0.02,
      isNight: true,
    };
  }
  if (h < 7.0) {
    return {
      phaseLabel: 'Dawn',
      sunElevationDeg,
      skyHex: '#7c5c75',
      sunColorHex: '#fdba74',
      sunIntensity: 1.5,
      brightnessShift: -0.14,
      hueShift: -0.14,
      isNight: false,
    };
  }
  if (h < 10.5) {
    return {
      phaseLabel: 'Morning',
      sunElevationDeg,
      skyHex: '#6b9ac8',
      sunColorHex: '#fff7ed',
      sunIntensity: 2.1,
      brightnessShift: 0.04,
      hueShift: 0.0,
      isNight: false,
    };
  }
  if (h < 15.8) {
    return {
      phaseLabel: 'Midday',
      sunElevationDeg,
      skyHex: '#6c95c2',
      sunColorHex: '#ffffff',
      sunIntensity: 2.4,
      brightnessShift: 0.08,
      hueShift: 0.0,
      isNight: false,
    };
  }
  if (h < 17.5) {
    return {
      phaseLabel: 'Golden Hour',
      sunElevationDeg,
      skyHex: '#8d7a84',
      sunColorHex: '#fde68a',
      sunIntensity: 1.9,
      brightnessShift: -0.04,
      hueShift: -0.08,
      isNight: false,
    };
  }
  if (h < 19.0) {
    return {
      phaseLabel: 'Sunset',
      sunElevationDeg,
      skyHex: '#8c4c47',
      sunColorHex: '#fb923c',
      sunIntensity: 1.45,
      brightnessShift: -0.18,
      hueShift: -0.18,
      isNight: false,
    };
  }
  return {
    phaseLabel: 'Dusk',
    sunElevationDeg,
    skyHex: '#1f2947',
    sunColorHex: '#93c5fd',
    sunIntensity: 0.8,
    brightnessShift: -0.4,
    hueShift: 0.04,
    isNight: true,
  };
}

export function formatTimeOfDay(hours: number): string {
  const norm = ((hours % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.floor((norm - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
