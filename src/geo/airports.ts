import { destinationPoint, haversineMeters, normalizeAngleDeg } from './geodesy';
import type { AirportRunway } from './types';

export const WORLD_AIRPORTS: AirportRunway[] = [
  {
    icao: 'OPRN',
    name: 'Islamabad Intl / Chaklala Strip',
    regionId: 'islamabad',
    lat: 33.6166,
    lng: 73.0992,
    headingDeg: 120,
    lengthM: 3200,
    widthM: 48,
    elevationM: 508,
    ilsFreqMhz: '112.10 MHz',
    ilsIdent: 'RN',
    approachSystem: 'VOR/ILS SIM',
    glideSlopeDeg: 3.0,
    runwayPrimaryLabel: '12',
    runwayReciprocalLabel: '30',
  },
  {
    icao: 'KSFO',
    name: 'San Francisco International 28R',
    regionId: 'san-francisco',
    lat: 37.6188,
    lng: -122.375,
    headingDeg: 284,
    lengthM: 3618,
    widthM: 60,
    elevationM: 4,
    ilsFreqMhz: '111.70 MHz',
    ilsIdent: 'IGWQ',
    approachSystem: 'ILS CAT III',
    glideSlopeDeg: 3.0,
    runwayPrimaryLabel: '28R',
    runwayReciprocalLabel: '10L',
  },
  {
    icao: 'LSZH',
    name: 'Zurich / Alpine Regional',
    regionId: 'swiss-alps',
    lat: 46.2381,
    lng: 7.3268,
    headingDeg: 72,
    lengthM: 2100,
    widthM: 42,
    elevationM: 482,
    ilsFreqMhz: '110.50 MHz',
    ilsIdent: 'IZH',
    approachSystem: 'ILS CAT III',
    glideSlopeDeg: 3.0,
    runwayPrimaryLabel: '07',
    runwayReciprocalLabel: '25',
  },
  {
    icao: 'RJTT',
    name: 'Tokyo Haneda Bay 34R',
    regionId: 'tokyo-bay',
    lat: 35.5494,
    lng: 139.7798,
    headingDeg: 337,
    lengthM: 3360,
    widthM: 60,
    elevationM: 11,
    ilsFreqMhz: '108.90 MHz',
    ilsIdent: 'ITC',
    approachSystem: 'ILS CAT III',
    glideSlopeDeg: 3.0,
    runwayPrimaryLabel: '34R',
    runwayReciprocalLabel: '16L',
  },
  {
    icao: 'OMDB',
    name: 'Dubai International 30R',
    regionId: 'dubai-coast',
    lat: 25.2528,
    lng: 55.3644,
    headingDeg: 300,
    lengthM: 4000,
    widthM: 60,
    elevationM: 19,
    ilsFreqMhz: '110.90 MHz',
    ilsIdent: 'IDBR',
    approachSystem: 'ILS CAT III',
    glideSlopeDeg: 3.0,
    runwayPrimaryLabel: '30R',
    runwayReciprocalLabel: '12L',
  },
  {
    icao: 'KGCN',
    name: 'Grand Canyon National Park RWY 03',
    regionId: 'grand-canyon',
    lat: 35.9524,
    lng: -112.147,
    headingDeg: 33,
    lengthM: 2743,
    widthM: 45,
    elevationM: 2014,
    ilsFreqMhz: '108.90 MHz',
    ilsIdent: 'GCN',
    approachSystem: 'ILS CAT I',
    glideSlopeDeg: 3.0,
    runwayPrimaryLabel: '03',
    runwayReciprocalLabel: '21',
  },
  {
    icao: 'EGLL',
    name: 'London Heathrow 27L',
    regionId: 'global',
    lat: 51.4649,
    lng: -0.452,
    headingDeg: 270,
    lengthM: 3660,
    widthM: 50,
    elevationM: 25,
    ilsFreqMhz: '109.50 MHz',
    ilsIdent: 'ILL',
    approachSystem: 'ILS CAT III',
    glideSlopeDeg: 3.0,
    runwayPrimaryLabel: '27L',
    runwayReciprocalLabel: '09R',
  },
  {
    icao: 'VNLK',
    name: 'Tenzing-Hillary Lukla',
    regionId: 'global',
    lat: 27.6872,
    lng: 86.7314,
    headingDeg: 56,
    lengthM: 527,
    widthM: 20,
    elevationM: 2845,
    ilsFreqMhz: '118.10 MHz',
    ilsIdent: 'LUK',
    approachSystem: 'STOL / RNAV',
    glideSlopeDeg: 5.5,
    runwayPrimaryLabel: '06',
    runwayReciprocalLabel: '24',
    challengeTag: 'EXTREME',
  },
  {
    icao: 'LOWI',
    name: 'Innsbruck Kranebitten',
    regionId: 'swiss-alps',
    lat: 47.2602,
    lng: 11.344,
    headingDeg: 256,
    lengthM: 2000,
    widthM: 45,
    elevationM: 581,
    ilsFreqMhz: '111.10 MHz',
    ilsIdent: 'OEJ',
    approachSystem: 'ILS CAT I',
    glideSlopeDeg: 3.8,
    runwayPrimaryLabel: '26',
    runwayReciprocalLabel: '08',
    challengeTag: 'TERRAIN',
  },
  {
    icao: 'TFFJ',
    name: 'Gustaf III — St. Barts',
    regionId: 'global',
    lat: 17.9044,
    lng: -62.8439,
    headingDeg: 99,
    lengthM: 646,
    widthM: 18,
    elevationM: 15,
    ilsFreqMhz: '118.45 MHz',
    ilsIdent: 'SBH',
    approachSystem: 'STOL / VFR',
    glideSlopeDeg: 5.2,
    runwayPrimaryLabel: '10',
    runwayReciprocalLabel: '28',
    challengeTag: 'SHORT',
  },
  {
    icao: 'LPMA',
    name: 'Cristiano Ronaldo Madeira',
    regionId: 'global',
    lat: 32.6979,
    lng: -16.7745,
    headingDeg: 46,
    lengthM: 2781,
    widthM: 45,
    elevationM: 59,
    ilsFreqMhz: '112.20 MHz',
    ilsIdent: 'FUN',
    approachSystem: 'ILS CAT I',
    glideSlopeDeg: 3.0,
    runwayPrimaryLabel: '05',
    runwayReciprocalLabel: '23',
    challengeTag: 'CROSSWIND',
  },
];

export function findNearestAirport(
  lat: number,
  lng: number,
): { airport: AirportRunway; distanceM: number; bearingDeg: number } {
  let best = WORLD_AIRPORTS[0];
  let bestDist = Infinity;
  for (const ap of WORLD_AIRPORTS) {
    const d = haversineMeters(lat, lng, ap.lat, ap.lng);
    if (d < bestDist) {
      bestDist = d;
      best = ap;
    }
  }
  const dy = (best.lat - lat) * 111_320;
  const dx = (best.lng - lng) * 111_320 * Math.max(0.1, Math.cos((lat * Math.PI) / 180));
  const bearingDeg = normalizeAngleDeg((Math.atan2(dx, dy) * 180) / Math.PI);
  return { airport: best, distanceM: bestDist, bearingDeg };
}

export interface RunwayLightPoint {
  lat: number;
  lng: number;
  elevM: number;
  colorHex: string;
  sizePx: number;
  kind: 'edge' | 'threshold' | 'centerline' | 'approach';
}

/**
 * Procedurally computes illuminated runway edge, threshold, centerline,
 * and approach lead-in light coordinates for an AirportRunway.
 */
export function computeRunwayLightPoints(airport: AirportRunway): RunwayLightPoint[] {
  const pts: RunwayLightPoint[] = [];
  const halfLen = airport.lengthM * 0.5;
  const halfWid = airport.widthM * 0.5;
  const hdg = airport.headingDeg;
  const oppHdg = normalizeAngleDeg(hdg + 180);
  const leftHdg = normalizeAngleDeg(hdg - 90);
  const rightHdg = normalizeAngleDeg(hdg + 90);

  const steps = 11;
  for (let i = 0; i <= steps; i++) {
    const along = -halfLen + (i / steps) * airport.lengthM;
    const center = destinationPoint(
      airport.lat,
      airport.lng,
      along >= 0 ? hdg : oppHdg,
      Math.abs(along),
    );
    // Centerline lights
    pts.push({
      lat: center.lat,
      lng: center.lng,
      elevM: airport.elevationM + 1.5,
      colorHex: i === 0 || i === steps ? '#34d399' : '#f8fafc',
      sizePx: i === 0 || i === steps ? 7 : 5,
      kind: i === 0 || i === steps ? 'threshold' : 'centerline',
    });

    // Left & Right Edge Lights (amber caution in final third)
    const edgeColor = i >= steps - 2 ? '#fbbf24' : '#e2e8f0';
    for (const sideHdg of [leftHdg, rightHdg]) {
      const edgePt = destinationPoint(center.lat, center.lng, sideHdg, halfWid);
      pts.push({
        lat: edgePt.lat,
        lng: edgePt.lng,
        elevM: airport.elevationM + 1.5,
        colorHex: edgeColor,
        sizePx: 6,
        kind: 'edge',
      });
    }
  }

  // Green threshold wingbars + amber approach lead-in strobes
  const thresholdStart = destinationPoint(airport.lat, airport.lng, oppHdg, halfLen);
  for (const offsetM of [-halfWid * 0.6, -halfWid * 0.3, halfWid * 0.3, halfWid * 0.6]) {
    const p = destinationPoint(
      thresholdStart.lat,
      thresholdStart.lng,
      offsetM < 0 ? leftHdg : rightHdg,
      Math.abs(offsetM),
    );
    pts.push({
      lat: p.lat,
      lng: p.lng,
      elevM: airport.elevationM + 2,
      colorHex: '#22c55e',
      sizePx: 7,
      kind: 'threshold',
    });
  }

  for (let a = 1; a <= 5; a++) {
    const apPt = destinationPoint(thresholdStart.lat, thresholdStart.lng, oppHdg, a * 180);
    pts.push({
      lat: apPt.lat,
      lng: apPt.lng,
      elevM: airport.elevationM + 2.5,
      colorHex: a <= 2 ? '#fb7185' : '#fbbf24',
      sizePx: 7,
      kind: 'approach',
    });
  }

  return pts;
}

export interface RunwayRectQuad {
  corners: ReadonlyArray<readonly [number, number]>; // [lng, lat] x 4
}

export interface RunwaySurfaceGeometry {
  icao: string;
  elevationM: number;
  shoulder: RunwayRectQuad;
  asphalt: RunwayRectQuad;
  centerlineSegments: Array<[number, number, number, number]>; // [lng1, lat1, lng2, lat2]
  thresholdBars: RunwayRectQuad[];
  aimingMarkers: RunwayRectQuad[];
}

function buildRunwayRect(
  centerLat: number,
  centerLng: number,
  headingDeg: number,
  lengthM: number,
  widthM: number,
): RunwayRectQuad {
  const halfLen = lengthM * 0.5;
  const halfWid = widthM * 0.5;
  const hdg = normalizeAngleDeg(headingDeg);
  const opp = normalizeAngleDeg(hdg + 180);
  const left = normalizeAngleDeg(hdg - 90);
  const right = normalizeAngleDeg(hdg + 90);

  const far = destinationPoint(centerLat, centerLng, hdg, halfLen);
  const near = destinationPoint(centerLat, centerLng, opp, halfLen);

  const fl = destinationPoint(far.lat, far.lng, left, halfWid);
  const fr = destinationPoint(far.lat, far.lng, right, halfWid);
  const nr = destinationPoint(near.lat, near.lng, right, halfWid);
  const nl = destinationPoint(near.lat, near.lng, left, halfWid);

  return {
    corners: [
      [fl.lng, fl.lat],
      [fr.lng, fr.lat],
      [nr.lng, nr.lat],
      [nl.lng, nl.lat],
    ],
  };
}

/**
 * Generates pure 3D runway tarmac, shoulder, centerline dashes, piano-key threshold bars,
 * and touchdown-zone aiming markers so runways read crisply even on low-detail terrain tiles.
 */
export function computeRunwaySurfaceGeometry(airport: AirportRunway): RunwaySurfaceGeometry {
  const hdg = normalizeAngleDeg(airport.headingDeg);
  const opp = normalizeAngleDeg(hdg + 180);
  const left = normalizeAngleDeg(hdg - 90);
  const right = normalizeAngleDeg(hdg + 90);
  const halfLen = airport.lengthM * 0.5;

  const shoulder = buildRunwayRect(
    airport.lat,
    airport.lng,
    hdg,
    airport.lengthM + 40,
    airport.widthM + 18,
  );
  const asphalt = buildRunwayRect(
    airport.lat,
    airport.lng,
    hdg,
    airport.lengthM,
    airport.widthM,
  );

  // Dashed white centerline along runway length (leave room for piano keys at both ends)
  const centerlineSegments: Array<[number, number, number, number]> = [];
  const dashCount = 12;
  const usableStart = -halfLen + 110;
  const usableEnd = halfLen - 110;
  const stepSpan = (usableEnd - usableStart) / dashCount;
  const dashLen = stepSpan * 0.58;
  for (let i = 0; i < dashCount; i++) {
    const startAlong = usableStart + i * stepSpan + stepSpan * 0.1;
    const endAlong = startAlong + dashLen;
    const p1 = destinationPoint(
      airport.lat,
      airport.lng,
      startAlong >= 0 ? hdg : opp,
      Math.abs(startAlong),
    );
    const p2 = destinationPoint(
      airport.lat,
      airport.lng,
      endAlong >= 0 ? hdg : opp,
      Math.abs(endAlong),
    );
    centerlineSegments.push([p1.lng, p1.lat, p2.lng, p2.lat]);
  }

  // Threshold "piano key" stripes on both runway ends
  const thresholdBars: RunwayRectQuad[] = [];
  const barWidthM = Math.max(2.0, airport.widthM * 0.065);
  const barLenM = Math.min(38, Math.max(18, airport.lengthM * 0.06));
  const thresholdInsetM = Math.min(34, Math.max(18, airport.lengthM * 0.055));
  const lateralOffsets = [-0.36, -0.2, -0.08, 0.08, 0.2, 0.36];
  for (const endDir of [opp, hdg]) {
    const endCenter = destinationPoint(airport.lat, airport.lng, endDir, halfLen - thresholdInsetM);
    for (const frac of lateralOffsets) {
      const barCenter = destinationPoint(
        endCenter.lat,
        endCenter.lng,
        frac < 0 ? left : right,
        Math.abs(frac) * airport.widthM,
      );
      thresholdBars.push(buildRunwayRect(barCenter.lat, barCenter.lng, hdg, barLenM, barWidthM));
    }
  }

  // Touchdown-zone aiming-point blocks (~300m beyond approach threshold)
  const aimingMarkers: RunwayRectQuad[] = [];
  const aimDistFromCenter = halfLen - Math.min(340, airport.lengthM * 0.18);
  const aimCenter = destinationPoint(airport.lat, airport.lng, opp, aimDistFromCenter);
  for (const side of [left, right]) {
    const mCenter = destinationPoint(aimCenter.lat, aimCenter.lng, side, airport.widthM * 0.23);
    aimingMarkers.push(
      buildRunwayRect(mCenter.lat, mCenter.lng, hdg, 52, Math.max(6.5, airport.widthM * 0.16)),
    );
  }

  return {
    icao: airport.icao,
    elevationM: airport.elevationM,
    shoulder,
    asphalt,
    centerlineSegments,
    thresholdBars,
    aimingMarkers,
  };
}

export interface AirportBuildingPart {
  kind: 'terminal' | 'hangar' | 'tower-shaft' | 'tower-cab';
  lat: number;
  lng: number;
  headingDeg: number;
  lengthM: number;
  widthM: number;
  heightM: number;
  colorHex: string;
}

export interface AirportSceneryGeometry {
  icao: string;
  elevationM: number;
  taxiway: RunwayRectQuad;
  connectors: RunwayRectQuad[];
  apron: RunwayRectQuad;
  buildings: AirportBuildingPart[];
  towerBeacon: { lat: number; lng: number; heightOffsetM: number };
}

/**
 * Computes airport taxiway, connectors, parking apron, terminal, hangars, and control tower
 * offset cleanly clear of the active runway centerline and approach path.
 */
export function computeAirportSceneryGeometry(airport: AirportRunway): AirportSceneryGeometry {
  const hdg = normalizeAngleDeg(airport.headingDeg);
  const opp = normalizeAngleDeg(hdg + 180);
  const right = normalizeAngleDeg(hdg + 90);
  const sideOffsetM = airport.widthM * 0.5 + 88;
  const taxiCenter = destinationPoint(airport.lat, airport.lng, right, sideOffsetM);

  const taxiLengthM = Math.min(airport.lengthM * 0.9, Math.max(360, airport.lengthM * 0.84));
  const taxiWidthM = airport.lengthM < 1000 ? 14 : 20;
  const taxiway = buildRunwayRect(taxiCenter.lat, taxiCenter.lng, hdg, taxiLengthM, taxiWidthM);

  const connectors: RunwayRectQuad[] = [];
  const connSpanM = sideOffsetM - airport.widthM * 0.5 + 6;
  const connMidOffsetM = airport.widthM * 0.5 + connSpanM * 0.5 - 3;
  for (const frac of [-0.34, 0, 0.34]) {
    const baseAlong = frac * taxiLengthM;
    const alongPt = destinationPoint(
      airport.lat,
      airport.lng,
      baseAlong >= 0 ? hdg : opp,
      Math.abs(baseAlong),
    );
    const connCenter = destinationPoint(alongPt.lat, alongPt.lng, right, connMidOffsetM);
    connectors.push(buildRunwayRect(connCenter.lat, connCenter.lng, right, connSpanM, 18));
  }

  const apronOffsetM = sideOffsetM + 68;
  const apronCenter = destinationPoint(airport.lat, airport.lng, right, apronOffsetM);
  const apronLengthM = Math.min(680, Math.max(360, airport.lengthM * 0.22));
  const apronWidthM = 110;
  const apron = buildRunwayRect(apronCenter.lat, apronCenter.lng, hdg, apronLengthM, apronWidthM);

  const terminalCenter = destinationPoint(
    apronCenter.lat,
    apronCenter.lng,
    right,
    apronWidthM * 0.5 + 34,
  );
  const hangar1 = destinationPoint(
    destinationPoint(terminalCenter.lat, terminalCenter.lng, opp, apronLengthM * 0.42).lat,
    destinationPoint(terminalCenter.lat, terminalCenter.lng, opp, apronLengthM * 0.42).lng,
    right,
    -6,
  );
  const hangar2 = destinationPoint(
    destinationPoint(terminalCenter.lat, terminalCenter.lng, hdg, apronLengthM * 0.42).lat,
    destinationPoint(terminalCenter.lat, terminalCenter.lng, hdg, apronLengthM * 0.42).lng,
    right,
    -6,
  );
  const towerPt = destinationPoint(
    destinationPoint(terminalCenter.lat, terminalCenter.lng, hdg, apronLengthM * 0.22).lat,
    destinationPoint(terminalCenter.lat, terminalCenter.lng, hdg, apronLengthM * 0.22).lng,
    right,
    24,
  );

  const buildings: AirportBuildingPart[] = [
    {
      kind: 'terminal',
      lat: terminalCenter.lat,
      lng: terminalCenter.lng,
      headingDeg: hdg,
      lengthM: Math.min(260, apronLengthM * 0.52),
      widthM: 42,
      heightM: 18,
      colorHex: '#64748b',
    },
    {
      kind: 'hangar',
      lat: hangar1.lat,
      lng: hangar1.lng,
      headingDeg: hdg,
      lengthM: 68,
      widthM: 46,
      heightM: 15,
      colorHex: '#475569',
    },
    {
      kind: 'hangar',
      lat: hangar2.lat,
      lng: hangar2.lng,
      headingDeg: hdg,
      lengthM: 68,
      widthM: 46,
      heightM: 15,
      colorHex: '#475569',
    },
    {
      kind: 'tower-shaft',
      lat: towerPt.lat,
      lng: towerPt.lng,
      headingDeg: hdg,
      lengthM: 12,
      widthM: 12,
      heightM: 44,
      colorHex: '#cbd5e1',
    },
    {
      kind: 'tower-cab',
      lat: towerPt.lat,
      lng: towerPt.lng,
      headingDeg: hdg,
      lengthM: 20,
      widthM: 20,
      heightM: 8,
      colorHex: '#38bdf8',
    },
  ];

  return {
    icao: airport.icao,
    elevationM: airport.elevationM,
    taxiway,
    connectors,
    apron,
    buildings,
    towerBeacon: { lat: towerPt.lat, lng: towerPt.lng, heightOffsetM: 54 },
  };
}

export type RunwayFixtureKind = 'edge' | 'threshold' | 'approach-bar';

export interface RunwayLightFixture {
  lat: number;
  lng: number;
  headingDeg: number;
  colorHex: string;
  heightM: number;
  widthM: number;
  kind: RunwayFixtureKind;
}

export interface PapiHousingBox {
  index: number;
  lat: number;
  lng: number;
  headingDeg: number;
  widthM: number;
  lengthM: number;
  heightM: number;
}

export interface GlideSlopeShelterGeometry {
  lat: number;
  lng: number;
  headingDeg: number;
  shelterWidthM: number;
  shelterLengthM: number;
  shelterHeightM: number;
  mastLat: number;
  mastLng: number;
  mastHeightM: number;
}

export type TaxiwaySignKind = 'mandatory' | 'location' | 'direction';

export interface TaxiwayGuidanceSign {
  id: string;
  label: string;
  kind: TaxiwaySignKind;
  lat: number;
  lng: number;
  headingDeg: number;
  heightOffsetM: number;
}

export interface RunwayFixturesGeometry {
  icao: string;
  elevationM: number;
  edgeFixtures: RunwayLightFixture[];
  approachCrossbars: RunwayLightFixture[];
  papiHousings: PapiHousingBox[];
  glideSlopeShelter: GlideSlopeShelterGeometry;
  taxiwaySigns: TaxiwayGuidanceSign[];
}

export function getRunwayDesignator(headingDeg: number): string {
  const num = Math.round(normalizeAngleDeg(headingDeg) / 10);
  const clamped = num === 0 ? 36 : num;
  return clamped.toString().padStart(2, '0');
}

/**
 * Generates pure 3D geometry descriptors for runway edge light bollards, threshold wingbar
 * fixtures, approach light crossbars, PAPI glide-slope indicator housings, ILS glide-slope
 * antenna shelter/mast, and ICAO taxiway guidance signs.
 */
export function computeRunwayFixturesGeometry(airport: AirportRunway): RunwayFixturesGeometry {
  const hdg = normalizeAngleDeg(airport.headingDeg);
  const opp = normalizeAngleDeg(hdg + 180);
  const left = normalizeAngleDeg(hdg - 90);
  const right = normalizeAngleDeg(hdg + 90);
  const halfLen = airport.lengthM * 0.5;
  const halfWid = airport.widthM * 0.5;

  const edgeFixtures: RunwayLightFixture[] = [];
  const edgeCount = 12;
  for (let i = 0; i <= edgeCount; i++) {
    const along = -halfLen + (i / edgeCount) * airport.lengthM;
    const c = destinationPoint(
      airport.lat,
      airport.lng,
      along >= 0 ? hdg : opp,
      Math.abs(along),
    );
    const isCautionZone = i >= edgeCount - 2;
    const colorHex = isCautionZone ? '#fbbf24' : '#f8fafc';
    for (const sideHdg of [left, right]) {
      const pt = destinationPoint(c.lat, c.lng, sideHdg, halfWid + 3.2);
      edgeFixtures.push({
        lat: pt.lat,
        lng: pt.lng,
        headingDeg: hdg,
        colorHex,
        heightM: 1.6,
        widthM: 1.2,
        kind: 'edge',
      });
    }
  }

  // Green threshold wingbar light stands on both sides of approach end
  const thresholdStart = destinationPoint(airport.lat, airport.lng, opp, halfLen + 4);
  for (const offsetM of [-halfWid - 6, -halfWid - 2, halfWid + 2, halfWid + 6]) {
    const pt = destinationPoint(
      thresholdStart.lat,
      thresholdStart.lng,
      offsetM < 0 ? left : right,
      Math.abs(offsetM),
    );
    edgeFixtures.push({
      lat: pt.lat,
      lng: pt.lng,
      headingDeg: hdg,
      colorHex: '#22c55e',
      heightM: 2.0,
      widthM: 1.6,
      kind: 'threshold',
    });
  }

  // Elevated approach lighting crossbars leading into the threshold
  const approachCrossbars: RunwayLightFixture[] = [];
  for (let a = 1; a <= 5; a++) {
    const apPt = destinationPoint(thresholdStart.lat, thresholdStart.lng, opp, a * 180);
    approachCrossbars.push({
      lat: apPt.lat,
      lng: apPt.lng,
      headingDeg: hdg,
      colorHex: a <= 2 ? '#fb7185' : '#fde68a',
      heightM: 2.8 + (a - 1) * 0.6,
      widthM: a === 2 ? 28 : 16,
      kind: 'approach-bar',
    });
  }

  // 4-Box PAPI / Glide Slope Indicator housings beside the left side of touchdown threshold
  const papiCenter = destinationPoint(airport.lat, airport.lng, opp, halfLen * 0.84);
  const papiHousings: PapiHousingBox[] = [];
  for (let pi = 0; pi < 4; pi++) {
    const p = destinationPoint(papiCenter.lat, papiCenter.lng, left, halfWid + 14 + pi * 12);
    papiHousings.push({
      index: pi,
      lat: p.lat,
      lng: p.lng,
      headingDeg: hdg,
      widthM: 5.5,
      lengthM: 3.8,
      heightM: 3.2,
    });
  }

  // ILS Glide Slope equipment shelter + antenna mast safely clear on left flank near aiming zone
  const gsBase = destinationPoint(airport.lat, airport.lng, opp, halfLen * 0.72);
  const shelterPt = destinationPoint(gsBase.lat, gsBase.lng, left, halfWid + 74);
  const mastPt = destinationPoint(shelterPt.lat, shelterPt.lng, hdg, 9);
  const glideSlopeShelter: GlideSlopeShelterGeometry = {
    lat: shelterPt.lat,
    lng: shelterPt.lng,
    headingDeg: hdg,
    shelterWidthM: 8,
    shelterLengthM: 12,
    shelterHeightM: 5.5,
    mastLat: mastPt.lat,
    mastLng: mastPt.lng,
    mastHeightM: 22,
  };

  // ICAO Taxiway guidance signs at each connector turnoff + apron entrance
  const rwyPrimary = getRunwayDesignator(hdg);
  const rwyRecip = getRunwayDesignator(opp);
  const taxiLengthM = Math.min(airport.lengthM * 0.9, Math.max(360, airport.lengthM * 0.84));
  const taxiSignOffsetM = halfWid + 24;
  const taxiwaySigns: TaxiwayGuidanceSign[] = [];
  const connectorConfigs: Array<{ frac: number; twyLabel: string; dirLabel: string }> = [
    { frac: -0.34, twyLabel: 'A1', dirLabel: '← A' },
    { frac: 0, twyLabel: 'A2', dirLabel: 'A · TERM →' },
    { frac: 0.34, twyLabel: 'A3', dirLabel: 'A →' },
  ];

  for (let i = 0; i < connectorConfigs.length; i++) {
    const cfg = connectorConfigs[i];
    const baseAlong = cfg.frac * taxiLengthM;
    const alongPt = destinationPoint(
      airport.lat,
      airport.lng,
      baseAlong >= 0 ? hdg : opp,
      Math.abs(baseAlong),
    );
    const holdPt = destinationPoint(
      destinationPoint(alongPt.lat, alongPt.lng, right, taxiSignOffsetM).lat,
      destinationPoint(alongPt.lat, alongPt.lng, right, taxiSignOffsetM).lng,
      opp,
      16,
    );
    taxiwaySigns.push({
      id: `hold-${i}`,
      label: `${rwyPrimary}-${rwyRecip}`,
      kind: 'mandatory',
      lat: holdPt.lat,
      lng: holdPt.lng,
      headingDeg: right,
      heightOffsetM: 4.5,
    });

    const locPt = destinationPoint(
      destinationPoint(alongPt.lat, alongPt.lng, right, halfWid + 62).lat,
      destinationPoint(alongPt.lat, alongPt.lng, right, halfWid + 62).lng,
      hdg,
      15,
    );
    taxiwaySigns.push({
      id: `loc-${i}`,
      label: cfg.twyLabel,
      kind: 'location',
      lat: locPt.lat,
      lng: locPt.lng,
      headingDeg: hdg,
      heightOffsetM: 4.5,
    });
  }

  const apronSignPt = destinationPoint(airport.lat, airport.lng, right, halfWid + 114);
  taxiwaySigns.push({
    id: 'dir-apron',
    label: 'TERM / APRON →',
    kind: 'direction',
    lat: apronSignPt.lat,
    lng: apronSignPt.lng,
    headingDeg: hdg,
    heightOffsetM: 5.0,
  });

  return {
    icao: airport.icao,
    elevationM: airport.elevationM,
    edgeFixtures,
    approachCrossbars,
    papiHousings,
    glideSlopeShelter,
    taxiwaySigns,
  };
}

/**
 * Generates a crisp ICAO-styled taxiway guidance sign SVG data URI for billboard rendering.
 */
export function createTaxiwaySignSvgDataUrl(label: string, kind: TaxiwaySignKind): string {
  const safeLabel = label.replace(/[<>&"']/g, '').trim() || 'A';
  const width = Math.max(96, safeLabel.length * 14 + 30);
  const height = 38;
  const bg = kind === 'mandatory' ? '#dc2626' : kind === 'location' ? '#0f172a' : '#facc15';
  const fg = kind === 'mandatory' ? '#ffffff' : kind === 'location' ? '#facc15' : '#0f172a';
  const border = kind === 'mandatory' ? '#ffffff' : kind === 'location' ? '#facc15' : '#0f172a';

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<rect x="2" y="2" width="${width - 4}" height="${height - 4}" rx="5" fill="${bg}" stroke="${border}" stroke-width="3"/>` +
    `<text x="${width / 2}" y="25" text-anchor="middle" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="16" font-weight="800" fill="${fg}">${safeLabel}</text>` +
    `</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export type RunwayPickerSortMode = 'default' | 'ils' | 'length' | 'grade';

/**
 * Returns a numeric rank for ILS/approach precision so airports can be sorted by capability.
 */
export function getIlsCapabilityRank(approachSystem?: string): number {
  const s = (approachSystem ?? '').toUpperCase();
  if (s.includes('CAT III')) return 3;
  if (s.includes('CAT II')) return 2;
  if (s.includes('CAT I')) return 1;
  return 0;
}

/**
 * Pure sorter for the Runway Picker UI cards.
 */
export function sortAirportsForPicker(
  airports: readonly AirportRunway[],
  mode: RunwayPickerSortMode,
  bestByAirport: Record<string, { score: number }>,
  nearestIcao?: string | null,
): AirportRunway[] {
  const list = [...airports];
  if (mode === 'default') {
    if (!nearestIcao) return list;
    return list.sort((a, b) => {
      if (a.icao === nearestIcao) return -1;
      if (b.icao === nearestIcao) return 1;
      return 0;
    });
  }
  if (mode === 'ils') {
    return list.sort((a, b) => {
      const rankDiff =
        getIlsCapabilityRank(b.approachSystem) - getIlsCapabilityRank(a.approachSystem);
      if (rankDiff !== 0) return rankDiff;
      return b.lengthM - a.lengthM;
    });
  }
  if (mode === 'length') {
    return list.sort((a, b) => {
      if (b.lengthM !== a.lengthM) return b.lengthM - a.lengthM;
      return a.icao.localeCompare(b.icao);
    });
  }
  // mode === 'grade'
  return list.sort((a, b) => {
    const scoreA = bestByAirport[a.icao]?.score ?? -1;
    const scoreB = bestByAirport[b.icao]?.score ?? -1;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return b.lengthM - a.lengthM;
  });
}

export type RunwayEnd = 'primary' | 'reciprocal';

/**
 * Returns display designators for both ends of an AirportRunway (e.g., "28R" / "10L").
 */
export function getRunwayEndLabels(airport: AirportRunway): {
  primary: string;
  reciprocal: string;
} {
  return {
    primary: airport.runwayPrimaryLabel ?? getRunwayDesignator(airport.headingDeg),
    reciprocal:
      airport.runwayReciprocalLabel ??
      getRunwayDesignator(normalizeAngleDeg(airport.headingDeg + 180)),
  };
}

/**
 * Returns an AirportRunway view oriented for the requested runway end ('primary' or 'reciprocal').
 */
export function resolveAirportRunwayEnd(
  airport: AirportRunway,
  end: RunwayEnd = 'primary',
): AirportRunway {
  if (end === 'primary') return airport;
  const labels = getRunwayEndLabels(airport);
  return {
    ...airport,
    headingDeg: normalizeAngleDeg(airport.headingDeg + 180),
    name: airport.name.replace(labels.primary, labels.reciprocal),
  };
}

