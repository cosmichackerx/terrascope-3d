import { destinationPoint, proceduralElevationAt } from './geodesy';
import type { TrackedVehicle } from './types';
import { wasmEvaluateEgpwsSlice } from './wasmKernels';

export interface EgpwsSample {
  distanceKm: number;
  terrainElevM: number;
  corridorPeakElevM: number;
  projectedAltM: number;
  warningFloorM: number;
  cautionFloorM: number;
  clearanceM: number;
  severity: 'safe' | 'caution' | 'warning';
}

export interface EgpwsProfile {
  samples: EgpwsSample[];
  horizonKm: number;
  minClearanceM: number;
  maxTerrainElevM: number;
  peakDistanceKm: number;
  timeToImpactSec: number | null;
  alertLevel: 'safe' | 'caution' | 'warning';
  statusText: 'TERRAIN CLEAR' | 'CAUTION TERRAIN' | 'PULL UP' | 'LANDING MODE';
  landingMode?: boolean;
}

/**
 * Computes a forward-looking terrain profile radar scan ahead of the vehicle
 * across the chosen horizon (5-20 km), sampling centerline + lateral +/-2.5 deg
 * flank corridors for collision avoidance, buffer envelopes, and time-to-impact.
 */
export function computeEgpwsProfile(
  vehicle: TrackedVehicle,
  terrainSampler: (lat: number, lng: number) => number = proceduralElevationAt,
  horizonKm = 10,
  stepCount = 20,
  options?: { landingMode?: boolean },
): EgpwsProfile {
  const safeHorizonKm = Math.max(2, Math.min(40, horizonKm));
  const safeSteps = Math.max(4, Math.min(48, Math.round(stepCount)));
  const count = safeSteps + 1;
  const groundSpeedMps = Math.max(18, vehicle.speedKnots * 0.514444);
  const vsMps = vehicle.verticalSpeedFpm * 0.00508;

  const distsKm = new Float32Array(count);
  const centerElevs = new Float32Array(count);
  const peakElevs = new Float32Array(count);
  const projectedAlts = new Float32Array(count);

  for (let i = 0; i <= safeSteps; i++) {
    const distanceKm = Number(((i / safeSteps) * safeHorizonKm).toFixed(1));
    const distanceM = (i / safeSteps) * safeHorizonKm * 1000;
    const pt =
      distanceM === 0
        ? { lat: vehicle.lat, lng: vehicle.lng }
        : destinationPoint(vehicle.lat, vehicle.lng, vehicle.headingDeg, distanceM);
    const centerElevM = Math.max(0, Math.round(terrainSampler(pt.lat, pt.lng)));
    let corridorPeakElevM = centerElevM;

    if (distanceM > 250) {
      const leftPt = destinationPoint(vehicle.lat, vehicle.lng, vehicle.headingDeg - 2.5, distanceM);
      const rightPt = destinationPoint(vehicle.lat, vehicle.lng, vehicle.headingDeg + 2.5, distanceM);
      const leftElev = Math.max(0, Math.round(terrainSampler(leftPt.lat, leftPt.lng)));
      const rightElev = Math.max(0, Math.round(terrainSampler(rightPt.lat, rightPt.lng)));
      corridorPeakElevM = Math.max(centerElevM, leftElev, rightElev);
    }

    const timeToPointSec = distanceM / groundSpeedMps;
    distsKm[i] = distanceKm;
    centerElevs[i] = centerElevM;
    peakElevs[i] = corridorPeakElevM;
    projectedAlts[i] = Math.round(vehicle.altitudeM + vsMps * timeToPointSec);
  }

  const wasmRes = wasmEvaluateEgpwsSlice(projectedAlts, peakElevs, distsKm, groundSpeedMps);
  const samples: EgpwsSample[] = [];
  let minClearanceM = Infinity;
  let maxTerrainElevM = 0;
  let peakDistanceKm = 0;
  let timeToImpactSec: number | null = null;

  if (wasmRes) {
    minClearanceM = wasmRes.minClearanceM;
    maxTerrainElevM = wasmRes.maxTerrainElevM;
    peakDistanceKm = Number(wasmRes.peakDistanceKm.toFixed(1));
    timeToImpactSec = wasmRes.timeToImpactSec;
    for (let i = 0; i < count; i++) {
      const sevCode = wasmRes.severities[i];
      const severity: EgpwsSample['severity'] =
        sevCode === 2 ? 'warning' : sevCode === 1 ? 'caution' : 'safe';
      const corridorPeakElevM = peakElevs[i];
      const projectedAltM = projectedAlts[i];
      samples.push({
        distanceKm: Number(distsKm[i].toFixed(1)),
        terrainElevM: centerElevs[i],
        corridorPeakElevM,
        projectedAltM,
        warningFloorM: corridorPeakElevM + 120,
        cautionFloorM: corridorPeakElevM + 320,
        clearanceM: projectedAltM - corridorPeakElevM,
        severity,
      });
    }
  } else {
    for (let i = 0; i < count; i++) {
      const distanceKm = Number(distsKm[i].toFixed(1));
      const corridorPeakElevM = peakElevs[i];
      const projectedAltM = projectedAlts[i];
      const clearanceM = projectedAltM - corridorPeakElevM;
      if (clearanceM < minClearanceM) minClearanceM = clearanceM;
      if (corridorPeakElevM >= maxTerrainElevM) {
        maxTerrainElevM = corridorPeakElevM;
        peakDistanceKm = distanceKm;
      }
      if (timeToImpactSec === null && clearanceM <= 0 && i > 0) {
        const prev = samples[i - 1];
        const denom = prev.clearanceM - clearanceM;
        const frac = denom > 0.001 ? Math.max(0, Math.min(1, prev.clearanceM / denom)) : 0;
        const interpDistM = (prev.distanceKm + (distanceKm - prev.distanceKm) * frac) * 1000;
        timeToImpactSec = Math.max(1, Math.round(interpDistM / groundSpeedMps));
      }
      const severity: EgpwsSample['severity'] =
        clearanceM < 120 ? 'warning' : clearanceM < 320 ? 'caution' : 'safe';
      samples.push({
        distanceKm,
        terrainElevM: centerElevs[i],
        corridorPeakElevM,
        projectedAltM,
        warningFloorM: corridorPeakElevM + 120,
        cautionFloorM: corridorPeakElevM + 320,
        clearanceM,
        severity,
      });
    }
  }

  const landingMode = Boolean(options?.landingMode);
  const alertLevel: EgpwsProfile['alertLevel'] = landingMode
    ? 'safe'
    : minClearanceM < 120 || timeToImpactSec !== null
      ? 'warning'
      : minClearanceM < 320
        ? 'caution'
        : 'safe';

  const statusText: EgpwsProfile['statusText'] = landingMode
    ? 'LANDING MODE'
    : alertLevel === 'warning'
      ? 'PULL UP'
      : alertLevel === 'caution'
        ? 'CAUTION TERRAIN'
        : 'TERRAIN CLEAR';

  return {
    samples,
    horizonKm: safeHorizonKm,
    minClearanceM: Number.isFinite(minClearanceM) ? Math.round(minClearanceM) : 0,
    maxTerrainElevM,
    peakDistanceKm,
    timeToImpactSec: landingMode ? null : timeToImpactSec,
    alertLevel,
    statusText,
    landingMode,
  };
}
