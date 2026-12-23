import { clamp, destinationPoint, normalizeAngleDeg } from './geodesy';
import type { AirportRunway } from './types';

export type TrafficPhase =
  | 'approach'
  | 'touchdown'
  | 'rollout'
  | 'climbout'
  | 'downwind';

export interface AirportTrafficAircraft {
  id: string;
  callsign: string;
  airportIcao: string;
  lat: number;
  lng: number;
  altitudeM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  speedKnots: number;
  phase: TrafficPhase;
  landingLightsOn: boolean;
  strobeFlash: boolean;
  bodyColorHex: string;
}

export interface WindsockState {
  lat: number;
  lng: number;
  elevationM: number;
  downwindDeg: number;
  droopDeg: number;
  inflation: number;
  flutterDeg: number;
  mastheadHeightM: number;
}

export interface AirportBeaconState {
  angleDeg: number;
  activeColorHex: string;
  secondaryColorHex: string;
  whiteFlashIntensity: number;
  greenFlashIntensity: number;
}

export interface TireSmokePuff {
  id: string;
  lat: number;
  lng: number;
  altM: number;
  radiusM: number;
  ageSec: number;
  maxAgeSec: number;
  driftNorthMps: number;
  driftEastMps: number;
  riseMps: number;
  opacity: number;
}

export interface RunwaySkidMark {
  id: string;
  airportIcao: string;
  lat: number;
  lng: number;
  elevationM: number;
  headingDeg: number;
  lengthM: number;
  gearSpanM: number;
  intensity: number;
}

const TRAFFIC_CALLSIGNS: readonly string[] = [
  'SKY-402',
  'TRR-118',
  'AERO-77',
  'FLT-295',
  'VCT-614',
  'HOR-803',
];

const TRAFFIC_LIVERIES: readonly string[] = [
  '#e2e8f0',
  '#38bdf8',
  '#f8fafc',
  '#f59e0b',
];

/**
 * Generates deterministic ambient AI traffic cycling smoothly through final approach,
 * touchdown rollout, departure climbout, and downwind legs around an airport.
 */
export function computeAirportTrafficState(
  airport: AirportRunway,
  simTimeSec: number,
  aircraftCount = 2,
): AirportTrafficAircraft[] {
  const results: AirportTrafficAircraft[] = [];
  const cycleSec = 108; // ~1.8 min full touch-and-go / circuit
  const rwyHdg = normalizeAngleDeg(airport.headingDeg);
  const backHdg = normalizeAngleDeg(rwyHdg + 180);
  const rightHdg = normalizeAngleDeg(rwyHdg + 90);
  const baseAlt = airport.elevationM;
  const seedHash = airport.icao
    .split('')
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  for (let i = 0; i < aircraftCount; i++) {
    const offsetSec = (i * (cycleSec / aircraftCount) + (seedHash % 37)) % cycleSec;
    const t = ((simTimeSec + offsetSec) % cycleSec + cycleSec) % cycleSec;
    const norm = t / cycleSec; // 0..1

    const threshold = destinationPoint(airport.lat, airport.lng, backHdg, airport.lengthM * 0.5);
    const farEnd = destinationPoint(airport.lat, airport.lng, rwyHdg, airport.lengthM * 0.5);

    let lat = airport.lat;
    let lng = airport.lng;
    let altitudeM = baseAlt + 400;
    let headingDeg = rwyHdg;
    let pitchDeg = 0;
    let rollDeg = 0;
    let speedKnots = 135;
    let phase: TrafficPhase = 'approach';
    let landingLightsOn = true;

    if (norm < 0.34) {
      // Final approach: 6.2 km out down to threshold on 3°–4° glide slope
      const p = norm / 0.34;
      const distOutM = (1 - p) * 6200;
      const pt = destinationPoint(threshold.lat, threshold.lng, backHdg, distOutM);
      lat = pt.lat;
      lng = pt.lng;
      const glideSlopeRad = (clamp(airport.glideSlopeDeg ?? 3.0, 2.8, 5.5) * Math.PI) / 180;
      altitudeM = baseAlt + 3 + distOutM * Math.tan(glideSlopeRad);
      headingDeg = rwyHdg;
      pitchDeg = p > 0.9 ? 2.5 : -2.8;
      speedKnots = 148 - p * 32;
      phase = p > 0.96 ? 'touchdown' : 'approach';
    } else if (norm < 0.44) {
      // Runway rollout + rotation
      const p = (norm - 0.34) / 0.1;
      const distAlong = p * airport.lengthM;
      const pt = destinationPoint(threshold.lat, threshold.lng, rwyHdg, distAlong);
      lat = pt.lat;
      lng = pt.lng;
      altitudeM = baseAlt + 2.4 + (p > 0.72 ? (p - 0.72) * 140 : 0);
      headingDeg = rwyHdg;
      pitchDeg = p > 0.68 ? 8.5 : 0.4;
      speedKnots = 114 - Math.sin(p * Math.PI) * 18 + p * 26;
      phase = p < 0.12 ? 'touchdown' : p > 0.72 ? 'climbout' : 'rollout';
    } else if (norm < 0.68) {
      // Departure climbout & right turn to downwind
      const p = (norm - 0.44) / 0.24;
      const climbDist = p * 5400;
      const lateralTurn = p > 0.55 ? ((p - 0.55) / 0.45) * 2100 : 0;
      const fwd = destinationPoint(farEnd.lat, farEnd.lng, rwyHdg, climbDist);
      const pt = lateralTurn > 0 ? destinationPoint(fwd.lat, fwd.lng, rightHdg, lateralTurn) : fwd;
      lat = pt.lat;
      lng = pt.lng;
      altitudeM = baseAlt + 42 + p * 490;
      headingDeg = p > 0.55 ? normalizeAngleDeg(rwyHdg + ((p - 0.55) / 0.45) * 90) : rwyHdg;
      pitchDeg = p < 0.55 ? 8.0 : 3.5;
      rollDeg = p > 0.55 && p < 0.9 ? 16 : 0;
      speedKnots = 138 + p * 42;
      phase = 'climbout';
      landingLightsOn = p < 0.45;
    } else {
      // Downwind & base leg sweeping back to line up at 6.2 km final
      const p = (norm - 0.68) / 0.32;
      const startFwd = destinationPoint(farEnd.lat, farEnd.lng, rwyHdg, 5400);
      const startPt = destinationPoint(startFwd.lat, startFwd.lng, rightHdg, 2100);
      const endPt = destinationPoint(threshold.lat, threshold.lng, backHdg, 6200);
      // Curved quadratic arc laterally offset so pattern never cuts across the terminal
      const midPt = destinationPoint(airport.lat, airport.lng, rightHdg, 2600);
      const u = 1 - p;
      lat = u * u * startPt.lat + 2 * u * p * midPt.lat + p * p * endPt.lat;
      lng = u * u * startPt.lng + 2 * u * p * midPt.lng + p * p * endPt.lng;
      altitudeM =
        baseAlt + 532 * (1 - p) + (3 + 6200 * Math.tan(((airport.glideSlopeDeg ?? 3.0) * Math.PI) / 180)) * p;
      headingDeg = normalizeAngleDeg(backHdg - (1 - p) * 20 + (p > 0.7 ? -((p - 0.7) / 0.3) * 160 : 0));
      pitchDeg = p > 0.65 ? -1.8 : 0.2;
      rollDeg = p > 0.7 ? -15 : 0;
      speedKnots = 180 - p * 32;
      phase = 'downwind';
      landingLightsOn = p > 0.75;
    }

    const strobePhase = (simTimeSec * 1.4 + i * 0.47 + seedHash * 0.13) % 1;
    results.push({
      id: `ai-tfc-${airport.icao}-${i}`,
      callsign: TRAFFIC_CALLSIGNS[(seedHash + i) % TRAFFIC_CALLSIGNS.length],
      airportIcao: airport.icao,
      lat,
      lng,
      altitudeM,
      headingDeg,
      pitchDeg,
      rollDeg,
      speedKnots: Math.round(speedKnots),
      phase,
      landingLightsOn,
      strobeFlash: strobePhase < 0.08 || (strobePhase > 0.14 && strobePhase < 0.2),
      bodyColorHex: TRAFFIC_LIVERIES[(seedHash + i) % TRAFFIC_LIVERIES.length],
    });
  }

  return results;
}

/**
 * Computes animated windsock orientation, wind-speed droop, and gust flutter
 * anchored clear of the runway threshold edge.
 */
export function computeWindsockState(
  airport: AirportRunway,
  windDirectionDeg: number,
  windSpeedKnots: number,
  simTimeSec: number,
): WindsockState {
  const backHdg = normalizeAngleDeg(airport.headingDeg + 180);
  const sideHdg = normalizeAngleDeg(airport.headingDeg - 90);
  const threshold = destinationPoint(airport.lat, airport.lng, backHdg, airport.lengthM * 0.44);
  const offsetM = Math.max(42, airport.widthM * 0.5 + 34);
  const pos = destinationPoint(threshold.lat, threshold.lng, sideHdg, offsetM);

  const safeKt = Math.max(0, windSpeedKnots);
  const inflation = clamp(safeKt / 18, 0.08, 1);
  // Meteorological windDirectionDeg is FROM -> sock points downwind (+180°)
  const flutterDeg = Math.sin(simTimeSec * (3.2 + inflation * 5.0)) * (2.5 + inflation * 6.5);
  const downwindDeg = normalizeAngleDeg(windDirectionDeg + 180 + flutterDeg);
  // Limp at ~62° droop in calm air, nearly level (~2°) in strong wind
  const droopDeg = Number(((1 - inflation) * 60 + 2 + Math.sin(simTimeSec * 4.7) * (1.8 * inflation)).toFixed(1));

  return {
    lat: pos.lat,
    lng: pos.lng,
    elevationM: airport.elevationM,
    downwindDeg,
    droopDeg,
    inflation: Number(inflation.toFixed(2)),
    flutterDeg: Number(flutterDeg.toFixed(1)),
    mastheadHeightM: 12,
  };
}

/**
 * Computes rotating civilian airport beacon alternating white and green flash intensities.
 */
export function computeAirportBeaconFlash(simTimeSec: number): AirportBeaconState {
  const revPerSec = 0.25; // 15 RPM civilian beacon
  const angleDeg = normalizeAngleDeg(simTimeSec * revPerSec * 360);
  // Smooth pulse windows at 0° (white) and 180° (green)
  const rad = (angleDeg * Math.PI) / 180;
  const whiteFlashIntensity = Number(Math.pow(Math.max(0, Math.cos(rad)), 6).toFixed(3));
  const greenFlashIntensity = Number(Math.pow(Math.max(0, -Math.cos(rad)), 6).toFixed(3));
  return {
    angleDeg,
    activeColorHex: whiteFlashIntensity >= greenFlashIntensity ? '#f8fafc' : '#34d399',
    secondaryColorHex: '#34d399',
    whiteFlashIntensity,
    greenFlashIntensity,
  };
}

/**
 * Spawns billowing twin-wheel tire smoke puffs at aircraft touchdown coordinates.
 */
export function createTireSmokeBurst(params: {
  lat: number;
  lng: number;
  elevationM: number;
  headingDeg: number;
  verticalSpeedFpm: number;
  speedKnots: number;
  windDirectionDeg?: number;
  windSpeedKnots?: number;
  simTimeSec: number;
  idPrefix?: string;
}): TireSmokePuff[] {
  const {
    lat,
    lng,
    elevationM,
    headingDeg,
    verticalSpeedFpm,
    speedKnots,
    windDirectionDeg = 270,
    windSpeedKnots = 6,
    simTimeSec,
    idPrefix = 'smk',
  } = params;

  const intensity = clamp(Math.abs(verticalSpeedFpm) / 360 + speedKnots / 240, 0.45, 1.5);
  const downwindRad = (normalizeAngleDeg(windDirectionDeg + 180) * Math.PI) / 180;
  const windMps = clamp(windSpeedKnots * 0.514444 * 0.45, 0.6, 8);
  const driftNorthBase = Math.cos(downwindRad) * windMps;
  const driftEastBase = Math.sin(downwindRad) * windMps;
  const backHdg = normalizeAngleDeg(headingDeg + 180);

  const puffs: TireSmokePuff[] = [];
  for (let side = -1; side <= 1; side += 2) {
    const sideHdg = normalizeAngleDeg(headingDeg + side * 90);
    const wheel = destinationPoint(lat, lng, sideHdg, 3.2);
    for (let k = 0; k < 3; k++) {
      const pt = destinationPoint(wheel.lat, wheel.lng, backHdg, k * 4.5);
      puffs.push({
        id: `${idPrefix}-${Math.round(simTimeSec * 100)}-${side > 0 ? 'r' : 'l'}-${k}`,
        lat: pt.lat,
        lng: pt.lng,
        altM: elevationM + 1.4 + k * 0.4,
        radiusM: (2.8 + k * 1.1) * intensity,
        ageSec: k * 0.08,
        maxAgeSec: 3.0 + k * 0.55,
        driftNorthMps: driftNorthBase + (Math.sin(k * 2.3 + side) * 0.8),
        driftEastMps: driftEastBase + (Math.cos(k * 1.9 + side) * 0.8),
        riseMps: 1.4 + intensity * 1.2 + k * 0.25,
        opacity: clamp(0.62 * intensity, 0.3, 0.85),
      });
    }
  }
  return puffs;
}

const METERS_PER_DEG_LAT = 111_320;

/**
 * Advances active touchdown tire smoke puffs in place, culling expired puffs.
 */
export function stepTireSmokePuffs(
  puffs: TireSmokePuff[],
  dtSec: number,
): TireSmokePuff[] {
  const dt = clamp(dtSec, 0.005, 0.25);
  const alive: TireSmokePuff[] = [];
  for (let i = 0; i < puffs.length; i++) {
    const p = puffs[i];
    const ageSec = p.ageSec + dt;
    if (ageSec >= p.maxAgeSec) continue;
    const t = ageSec / p.maxAgeSec;
    const cosLat = Math.max(0.2, Math.cos((p.lat * Math.PI) / 180));
    alive.push({
      ...p,
      ageSec,
      lat: p.lat + (p.driftNorthMps * dt) / METERS_PER_DEG_LAT,
      lng: p.lng + (p.driftEastMps * dt) / (METERS_PER_DEG_LAT * cosLat),
      altM: p.altM + p.riseMps * (1 - t * 0.65) * dt,
      radiusM: p.radiusM + (4.2 - t * 1.6) * dt,
      opacity: Math.max(0, (1 - t) * (1 - t) * 0.72),
    });
  }
  return alive;
}

/**
 * Creates a persistent twin-track rubber skid mark anchored along the runway tarmac.
 */
export function createRunwaySkidMark(params: {
  airportIcao: string;
  lat: number;
  lng: number;
  elevationM: number;
  headingDeg: number;
  verticalSpeedFpm: number;
  speedKnots: number;
  id?: string;
}): RunwaySkidMark {
  const intensity = Number(clamp(0.45 + Math.abs(params.verticalSpeedFpm) / 680, 0.45, 0.96).toFixed(2));
  const lengthM = Number(clamp(16 + params.speedKnots * 0.24, 18, 62).toFixed(1));
  return {
    id: params.id ?? `skid-${params.airportIcao}-${Date.now()}-${Math.round(params.lat * 1000)}`,
    airportIcao: params.airportIcao,
    lat: params.lat,
    lng: params.lng,
    elevationM: params.elevationM,
    headingDeg: normalizeAngleDeg(params.headingDeg),
    lengthM,
    gearSpanM: 6.2,
    intensity,
  };
}
