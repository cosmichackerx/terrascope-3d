import { clamp, haversineMeters, normalizeAngleDeg } from './geodesy';
import type {
  LandingZoneCandidate,
  SlopeCategory,
  SlopeSample,
  TacticalAnalysisResult,
} from './types';

const METERS_PER_DEG_LAT = 111_320;

export function classifySlopeDegrees(slopeDeg: number): {
  category: SlopeCategory;
  colorHex: string;
} {
  if (slopeDeg < 6) {
    return { category: 'flat', colorHex: '#22c55e' };
  }
  if (slopeDeg < 14) {
    return { category: 'moderate', colorHex: '#f59e0b' };
  }
  return { category: 'steep', colorHex: '#ef4444' };
}

function bearingToCompass(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(normalizeAngleDeg(deg) / 45) % 8;
  return dirs[idx];
}

/**
 * Computes central-difference terrain slope gradient, grade %, and aspect direction
 * around a geographic point using the provided elevation sampler (meters MSL).
 */
export function computeSlopeAtPoint(
  lat: number,
  lng: number,
  sampleElevFn: (lat: number, lng: number) => number,
  baselineMeters = 80,
): SlopeSample {
  const dLat = baselineMeters / METERS_PER_DEG_LAT;
  const metersPerDegLng = Math.max(
    1e-4,
    METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180),
  );
  const dLng = baselineMeters / metersPerDegLng;

  const elevM = sampleElevFn(lat, lng);
  const elevN = sampleElevFn(lat + dLat, lng);
  const elevS = sampleElevFn(lat - dLat, lng);
  const elevE = sampleElevFn(lat, lng + dLng);
  const elevW = sampleElevFn(lat, lng - dLng);

  // Derivative (m/m) along East (+x) and North (+y)
  const dzDx = (elevE - elevW) / (2 * baselineMeters);
  const dzDy = (elevN - elevS) / (2 * baselineMeters);
  const gradMag = Math.hypot(dzDx, dzDy);

  const slopeDeg = Number((Math.atan(gradMag) * (180 / Math.PI)).toFixed(1));
  const gradePct = Number((gradMag * 100).toFixed(1));
  // Downslope aspect bearing clockwise from North
  const aspectDeg =
    gradMag > 1e-4
      ? Math.round(normalizeAngleDeg((Math.atan2(-dzDx, -dzDy) * 180) / Math.PI))
      : 0;
  const aspectLabel = gradMag > 1e-4 ? bearingToCompass(aspectDeg) : 'LEVEL';
  const { category, colorHex } = classifySlopeDegrees(slopeDeg);

  return {
    lat,
    lng,
    elevM,
    slopeDeg,
    gradePct,
    aspectDeg,
    aspectLabel,
    category,
    colorHex,
  };
}

const LZ_CALLOUTS = ['LZ-ALPHA', 'LZ-BRAVO', 'LZ-CHARLIE', 'LZ-DELTA'];

/**
 * Scans a local grid around the camera center to compute live terrain slope gradients
 * and identify the flattest, safest candidate Landing Zones (LZs) for rotary/VTOL craft.
 */
export function analyzeTacticalTerrain(
  centerLat: number,
  centerLng: number,
  sampleElevFn: (lat: number, lng: number) => number,
  radiusMeters = 1800,
): TacticalAnalysisResult {
  const gridDim = 7; // 7x7 = 49 cells
  const halfIndex = Math.floor(gridDim / 2);
  const cellSpanM = (radiusMeters * 2) / gridDim;
  const stepLat = cellSpanM / METERS_PER_DEG_LAT;
  const metersPerDegLng = Math.max(
    1e-4,
    METERS_PER_DEG_LAT * Math.cos((centerLat * Math.PI) / 180),
  );
  const stepLng = cellSpanM / metersPerDegLng;

  const centerSlope = computeSlopeAtPoint(centerLat, centerLng, sampleElevFn, 90);
  const grid: Array<
    SlopeSample & {
      row: number;
      col: number;
      halfSpanLat: number;
      halfSpanLng: number;
    }
  > = [];

  for (let row = 0; row < gridDim; row++) {
    for (let col = 0; col < gridDim; col++) {
      const lat = centerLat + (halfIndex - row) * stepLat;
      const lng = centerLng + (col - halfIndex) * stepLng;
      const sample = computeSlopeAtPoint(lat, lng, sampleElevFn, 75);
      grid.push({
        ...sample,
        row,
        col,
        halfSpanLat: stepLat * 0.48,
        halfSpanLng: stepLng * 0.48,
      });
    }
  }

  // Score every cell for LZ suitability (flatness + neighbor flatness + proximity)
  const scored = grid.map((cell) => {
    const neighbors = grid.filter(
      (other) => Math.abs(other.row - cell.row) <= 1 && Math.abs(other.col - cell.col) <= 1,
    );
    const maxNeighborSlope = neighbors.reduce((m, n) => Math.max(m, n.slopeDeg), cell.slopeDeg);
    const elevSpread =
      Math.max(...neighbors.map((n) => n.elevM)) - Math.min(...neighbors.map((n) => n.elevM));
    const distFromCenterM = haversineMeters(centerLat, centerLng, cell.lat, cell.lng);

    const slopePenalty = cell.slopeDeg * 4.2;
    const neighborPenalty = Math.max(0, maxNeighborSlope - cell.slopeDeg) * 1.4;
    const roughnessPenalty = clamp(elevSpread / 25, 0, 18);
    const distPenalty = clamp((distFromCenterM / Math.max(1, radiusMeters)) * 6, 0, 6);
    const suitabilityPct = Math.round(
      clamp(100 - slopePenalty - neighborPenalty - roughnessPenalty - distPenalty, 5, 99),
    );

    const status: LandingZoneCandidate['status'] =
      cell.slopeDeg < 6 && maxNeighborSlope < 10
        ? 'SUITABLE'
        : cell.slopeDeg < 13
          ? 'CAUTION'
          : 'HAZARD';

    return {
      cell,
      maxNeighborSlope: Number(maxNeighborSlope.toFixed(1)),
      suitabilityPct,
      status,
      distFromCenterM: Math.round(distFromCenterM),
    };
  });

  scored.sort((a, b) => b.suitabilityPct - a.suitabilityPct);

  // Pick top 3 spatially separated LZs (>= 450m apart)
  const landingZones: LandingZoneCandidate[] = [];
  for (const item of scored) {
    const tooClose = landingZones.some(
      (existing) => haversineMeters(existing.lat, existing.lng, item.cell.lat, item.cell.lng) < 480,
    );
    if (tooClose) continue;
    const idx = landingZones.length;
    landingZones.push({
      id: `lz-${idx + 1}`,
      label: LZ_CALLOUTS[idx] ?? `LZ-${idx + 1}`,
      lat: item.cell.lat,
      lng: item.cell.lng,
      elevM: Math.round(item.cell.elevM),
      slopeDeg: item.cell.slopeDeg,
      maxNeighborSlopeDeg: item.maxNeighborSlope,
      suitabilityPct: item.suitabilityPct,
      radiusM: item.status === 'SUITABLE' ? 140 : 105,
      status: item.status,
      distanceFromCenterM: item.distFromCenterM,
    });
    if (landingZones.length >= 3) break;
  }

  return {
    centerLat,
    centerLng,
    centerSlope,
    gridCells: grid.map(({ row: _r, col: _c, ...rest }) => rest),
    landingZones,
  };
}
