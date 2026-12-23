const EARTH_RADIUS_M = 6371008.8;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function normalizeAngleDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

export function shortestAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  let diff = normalizeAngleDeg(toDeg) - normalizeAngleDeg(fromDeg);
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function formatDMS(decimalDeg: number, isLat: boolean): string {
  const hemisphere = isLat
    ? decimalDeg >= 0
      ? 'N'
      : 'S'
    : decimalDeg >= 0
      ? 'E'
      : 'W';
  const abs = Math.abs(decimalDeg);
  const degrees = Math.floor(abs);
  const minFloat = (abs - degrees) * 60;
  const minutes = Math.floor(minFloat);
  const seconds = (minFloat - minutes) * 60;
  return `${degrees}°${String(minutes).padStart(2, '0')}'${seconds.toFixed(2).padStart(5, '0')}"${hemisphere}`;
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLng = (lng2 - lng1) * DEG2RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_M * c;
}

export function computeBearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const phi1 = lat1 * DEG2RAD;
  const phi2 = lat2 * DEG2RAD;
  const dLambda = (lng2 - lng1) * DEG2RAD;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return normalizeAngleDeg(Math.atan2(y, x) * RAD2DEG);
}

export function destinationPoint(
  lat: number,
  lng: number,
  bearingDeg: number,
  distanceMeters: number,
): { lat: number; lng: number } {
  const delta = distanceMeters / EARTH_RADIUS_M;
  const theta = bearingDeg * DEG2RAD;
  const phi1 = lat * DEG2RAD;
  const lambda1 = lng * DEG2RAD;

  const sinPhi2 =
    Math.sin(phi1) * Math.cos(delta) +
    Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
  const phi2 = Math.asin(clamp(sinPhi2, -1, 1));

  const y = Math.sin(theta) * Math.sin(delta) * Math.cos(phi1);
  const x = Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2);
  const lambda2 = lambda1 + Math.atan2(y, x);

  return {
    lat: phi2 * RAD2DEG,
    lng: ((lambda2 * RAD2DEG + 540) % 360) - 180,
  };
}

/**
 * Decodes AWS Open Elevation Terrarium RGB pixel into elevation in meters.
 * Spec: elevation = (R * 256 + G + B / 256) - 32768
 */
export function decodeTerrariumElevation(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/**
 * Deterministic procedural elevation fallback (in meters) used when offline
 * without cached DEM tiles or before terrain tiles arrive.
 */
export function proceduralElevationAt(lat: number, lng: number): number {
  // Known mountain/basin anchors give plausible elevation in key regions
  const islamabadDist = haversineMeters(lat, lng, 33.7463, 73.0479);
  if (islamabadDist < 45000) {
    // Margalla Hills rise steeply north of lat 33.735
    const ridgeBoost = lat > 33.73 ? Math.min(720, (lat - 33.73) * 14000) : 0;
    const undulation =
      Math.sin(lat * 180) * 55 + Math.cos(lng * 170) * 45 + Math.sin((lat + lng) * 95) * 35;
    return Math.max(460, 540 + ridgeBoost + undulation);
  }

  const alpsDist = haversineMeters(lat, lng, 45.9763, 7.6586);
  if (alpsDist < 40000) {
    const peak = Math.max(0, 2600 - alpsDist * 0.12);
    return 1620 + peak + Math.sin(lat * 140) * 180 + Math.cos(lng * 130) * 160;
  }

  const canyonDist = haversineMeters(lat, lng, 36.0544, -112.1401);
  if (canyonDist < 40000) {
    const gorge = Math.abs(Math.sin((lat - 36.06) * 160)) * 950;
    return 1100 + gorge;
  }

  // Generic smooth terrain harmonic
  const macro = Math.sin(lat * 8) * Math.cos(lng * 6) * 420;
  const ridge = Math.abs(Math.sin(lat * 65 + lng * 45)) * 260;
  return Math.max(0, 120 + macro + ridge);
}

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

export function lngLatToTile(lng: number, lat: number, zoom: number): TileCoord {
  const n = Math.pow(2, zoom);
  const clampedLat = clamp(lat, -85.05112878, 85.05112878);
  const latRad = clampedLat * DEG2RAD;
  const x = Math.floor(((lng + 180) / 360) * n);
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  );
  return {
    z: zoom,
    x: clamp(x, 0, n - 1),
    y: clamp(y, 0, n - 1),
  };
}

export function getTilesForBounds(
  west: number,
  south: number,
  east: number,
  north: number,
  minZoom: number,
  maxZoom: number,
  maxTiles = 96,
): TileCoord[] {
  const tiles: TileCoord[] = [];
  const safeMinZ = clamp(Math.floor(minZoom), 1, 16);
  const safeMaxZ = clamp(Math.floor(maxZoom), safeMinZ, 16);

  for (let z = safeMinZ; z <= safeMaxZ; z++) {
    const nw = lngLatToTile(west, north, z);
    const se = lngLatToTile(east, south, z);
    const xStart = Math.min(nw.x, se.x);
    const xEnd = Math.max(nw.x, se.x);
    const yStart = Math.min(nw.y, se.y);
    const yEnd = Math.max(nw.y, se.y);

    for (let x = xStart; x <= xEnd; x++) {
      for (let y = yStart; y <= yEnd; y++) {
        tiles.push({ z, x, y });
        if (tiles.length >= maxTiles) {
          return tiles;
        }
      }
    }
  }
  return tiles;
}

const NICE_SCALES = [
  50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000,
];

export function computeScaleBarMeters(cameraAltitudeM: number): number {
  const approx = Math.max(50, cameraAltitudeM * 0.22);
  let best = NICE_SCALES[0];
  for (const s of NICE_SCALES) {
    if (s <= approx) {
      best = s;
    } else {
      break;
    }
  }
  return best;
}

export function formatDistance(meters: number): string {
  if (meters >= 10000) {
    return `${Math.round(meters / 1000).toLocaleString('en-US')} km`;
  }
  if (meters >= 1000) {
    return `${Math.round(meters).toLocaleString('en-US')} m`;
  }
  return `${Math.round(meters)} m`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function parseCoordinateQuery(query: string): { lat: number; lng: number } | null {
  const trimmed = query.trim();
  const match = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -85 || lat > 85 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}
