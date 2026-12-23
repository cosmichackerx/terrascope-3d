import { computeBearingDeg, haversineMeters } from './geodesy';
import type { RemotePlayerState, TrackedVehicle } from './types';

export type TcasAlertLevel = 'CLEAR' | 'TA' | 'RA_CLIMB' | 'RA_DESCEND';

export interface TcasAdvisory {
  level: TcasAlertLevel;
  intruderId: string;
  intruderCallsign: string;
  distanceMeters: number;
  altDiffMeters: number;
  bearingDeg: number;
  recommendedVsFpm: number;
  message: string;
}

/**
 * Evaluates TCAS II traffic conflict & resolution advisories (TA / RA)
 * against nearby fleet aircraft and multiplayer pilots.
 */
export function evaluateTcasConflicts(
  ownship: TrackedVehicle,
  fleet: TrackedVehicle[],
  remotePlayers: RemotePlayerState[] = [],
): TcasAdvisory | null {
  const isAir = (t: TrackedVehicle['type']) =>
    t === 'aeroplane' || t === 'helicopter' || t === 'fighter' || t === 'balloon';
  if (!isAir(ownship.type)) return null;

  let highest: TcasAdvisory | null = null;
  const severityRank = (lvl: TcasAlertLevel) =>
    lvl === 'RA_CLIMB' || lvl === 'RA_DESCEND' ? 2 : lvl === 'TA' ? 1 : 0;

  const inspectCandidate = (
    id: string,
    callsign: string,
    lat: number,
    lng: number,
    altM: number,
  ) => {
    const distM = haversineMeters(ownship.lat, ownship.lng, lat, lng);
    if (distM > 6500) return;

    const altDiffM = altM - ownship.altitudeM;
    const absAltDiff = Math.abs(altDiffM);

    let level: TcasAlertLevel = 'CLEAR';
    let recommendedVsFpm = 0;
    let message = '';

    if (distM <= 2100 && absAltDiff <= 280) {
      if (altDiffM >= 0) {
        level = 'RA_DESCEND';
        recommendedVsFpm = -1400;
        message = `TCAS RA: DESCEND · ${callsign} (${(distM / 1000).toFixed(1)} km)`;
      } else {
        level = 'RA_CLIMB';
        recommendedVsFpm = 1400;
        message = `TCAS RA: CLIMB · ${callsign} (${(distM / 1000).toFixed(1)} km)`;
      }
    } else if (distM <= 4800 && absAltDiff <= 520) {
      level = 'TA';
      message = `TRAFFIC: ${callsign} · ${(distM / 1000).toFixed(1)} km (${altDiffM >= 0 ? '+' : ''}${Math.round(altDiffM)}m)`;
    }

    if (level === 'CLEAR') return;
    if (!highest || severityRank(level) > severityRank(highest.level) || (severityRank(level) === severityRank(highest.level) && distM < highest.distanceMeters)) {
      highest = {
        level,
        intruderId: id,
        intruderCallsign: callsign,
        distanceMeters: Math.round(distM),
        altDiffMeters: Math.round(altDiffM),
        bearingDeg: Math.round(computeBearingDeg(ownship.lat, ownship.lng, lat, lng)),
        recommendedVsFpm,
        message,
      };
    }
  };

  for (const v of fleet) {
    if (v.id === ownship.id) continue;
    if (!isAir(v.type)) continue;
    inspectCandidate(v.id, v.callsign, v.lat, v.lng, v.altitudeM);
  }

  for (const r of remotePlayers) {
    if (!isAir(r.vehicleType)) continue;
    inspectCandidate(r.pilotId, r.callsign, r.lat, r.lng, r.altitudeM);
  }

  return highest;
}
