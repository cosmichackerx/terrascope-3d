import { haversineMeters } from './geodesy';
import type { FlightPlanDocument, TerrainWaypoint, VehicleType } from './types';

export interface FlightPlanMetrics {
  totalDistanceKm: number;
  totalDistanceNm: number;
  eteMinutes: number;
  estimatedFuelPct: number;
  legDistancesKm: number[];
}

export function computeFlightPlanMetrics(
  waypoints: TerrainWaypoint[],
  cruiseSpeedKnots: number,
  vehicleType: VehicleType,
): FlightPlanMetrics {
  const legDistancesKm: number[] = [];
  let totalM = 0;

  for (let i = 1; i < waypoints.length; i++) {
    const dM = haversineMeters(
      waypoints[i - 1].lat,
      waypoints[i - 1].lng,
      waypoints[i].lat,
      waypoints[i].lng,
    );
    totalM += dM;
    legDistancesKm.push(Number((dM / 1000).toFixed(2)));
  }

  const totalDistanceKm = Number((totalM / 1000).toFixed(2));
  const totalDistanceNm = Number((totalM / 1852).toFixed(2));
  const effectiveSpeedKmh = Math.max(45, cruiseSpeedKnots * 1.852);
  const eteMinutes = Number(((totalDistanceKm / effectiveSpeedKmh) * 60).toFixed(1));
  const burnRatePerMin =
    vehicleType === 'fighter'
      ? 2.9
      : vehicleType === 'aeroplane'
        ? 1.8
        : vehicleType === 'helicopter'
          ? 2.2
          : vehicleType === 'boat'
            ? 1.4
            : vehicleType === 'balloon'
              ? 0.8
              : 1.1;
  const estimatedFuelPct = Number(Math.min(100, eteMinutes * burnRatePerMin).toFixed(1));

  return {
    totalDistanceKm,
    totalDistanceNm,
    eteMinutes,
    estimatedFuelPct,
    legDistancesKm,
  };
}

export function applyProcedurePresetToWaypoints(
  waypoints: TerrainWaypoint[],
  preset: FlightPlanDocument['procedurePreset'],
  cruiseAltFt: number,
): TerrainWaypoint[] {
  const cruiseM = Math.round(cruiseAltFt / 3.28084);
  return waypoints.map((wp, idx) => {
    let targetAltM = Math.max(wp.elevationM + 220, cruiseM);
    if (preset === 'SID-MOUNTAIN' && idx === 0) {
      targetAltM = Math.max(wp.elevationM + 350, Math.round(cruiseM * 0.65));
    } else if (preset === 'STAR-ILS' && idx === waypoints.length - 1 && waypoints.length > 1) {
      targetAltM = wp.elevationM + 260;
    }
    return {
      ...wp,
      index: idx + 1,
      targetAltM,
    };
  });
}

export function exportFlightPlanToGpx(plan: FlightPlanDocument): string {
  const rtepts = plan.waypoints
    .map(
      (wp) =>
        `      <rtept lat="${wp.lat.toFixed(6)}" lon="${wp.lng.toFixed(6)}">\n        <ele>${Math.round(wp.targetAltM)}</ele>\n        <name>${escapeXml(wp.label)}</name>\n      </rtept>`,
    )
    .join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="TerraScope 3D">',
    '  <rte>',
    `    <name>${escapeXml(plan.name)} (${plan.originIcao}-${plan.destinationIcao})</name>`,
    rtepts,
    '  </rte>',
    '</gpx>',
  ].join('\n');
}

export function exportFlightPlanToKml(plan: FlightPlanDocument): string {
  const coords = plan.waypoints
    .map((wp) => `${wp.lng.toFixed(6)},${wp.lat.toFixed(6)},${Math.round(wp.targetAltM)}`)
    .join(' ');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2">',
    '  <Document>',
    `    <name>${escapeXml(plan.name)}</name>`,
    '    <Placemark>',
    `      <name>${escapeXml(plan.originIcao)} to ${escapeXml(plan.destinationIcao)}</name>`,
    '      <LineString>',
    '        <altitudeMode>absolute</altitudeMode>',
    `        <coordinates>${coords}</coordinates>`,
    '      </LineString>',
    '    </Placemark>',
    '  </Document>',
    '</kml>',
  ].join('\n');
}

export function parseRouteXmlToWaypoints(
  xmlText: string,
  terrainSampler: (lat: number, lng: number) => number,
): TerrainWaypoint[] {
  const out: TerrainWaypoint[] = [];

  // GPX <rtept|wpt|trkpt lat="..." lon="...">
  const gpxRegex = /<(?:rtept|wpt|trkpt)\b[^>]*lat=["']([^"']+)["'][^>]*lon=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:rtept|wpt|trkpt)>/gi;
  let match: RegExpExecArray | null;
  while ((match = gpxRegex.exec(xmlText)) !== null) {
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const eleMatch = /<ele>([^<]+)<\/ele>/i.exec(match[3]);
    const nameMatch = /<name>([^<]+)<\/name>/i.exec(match[3]);
    const groundM = Math.max(0, Math.round(terrainSampler(lat, lng)));
    const parsedAlt = eleMatch ? Number(eleMatch[1]) : groundM + 950;
    out.push({
      id: `imp-${Date.now()}-${out.length}`,
      index: out.length + 1,
      label: nameMatch ? nameMatch[1].trim().slice(0, 24) : `WP-${out.length + 1}`,
      lat,
      lng,
      elevationM: groundM,
      targetAltM: Number.isFinite(parsedAlt) ? Math.max(groundM + 80, Math.round(parsedAlt)) : groundM + 950,
    });
  }

  if (out.length > 0) return out;

  // KML <coordinates>lng,lat,alt ...</coordinates>
  const kmlMatch = /<coordinates>([\s\S]*?)<\/coordinates>/i.exec(xmlText);
  if (kmlMatch) {
    const tuples = kmlMatch[1].trim().split(/\s+/);
    for (const tuple of tuples) {
      const [lngStr, latStr, altStr] = tuple.split(',');
      const lng = Number(lngStr);
      const lat = Number(latStr);
      const alt = Number(altStr);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const groundM = Math.max(0, Math.round(terrainSampler(lat, lng)));
      out.push({
        id: `kml-${Date.now()}-${out.length}`,
        index: out.length + 1,
        label: `KML-${out.length + 1}`,
        lat,
        lng,
        elevationM: groundM,
        targetAltM: Number.isFinite(alt) ? Math.max(groundM + 80, Math.round(alt)) : groundM + 950,
      });
    }
  }

  return out;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface ScenicPresetWaypointSeed {
  label: string;
  lat: number;
  lng: number;
  altM: number;
}

export interface ScenicFlightPlanPreset {
  id: string;
  name: string;
  regionLabel: string;
  regionId: string;
  originIcao: string;
  destinationIcao: string;
  cruiseAltFt: number;
  procedurePreset: FlightPlanDocument['procedurePreset'];
  summary: string;
  waypoints: ScenicPresetWaypointSeed[];
}

export const SCENIC_FLIGHT_PLAN_PRESETS: ScenicFlightPlanPreset[] = [
  {
    id: 'grand-canyon',
    name: 'Grand Canyon Gorge Run',
    regionLabel: 'Arizona, USA',
    regionId: 'grand-canyon',
    originIcao: 'KGCN',
    destinationIcao: 'KGCN',
    cruiseAltFt: 8500,
    procedurePreset: 'DIRECT',
    summary: 'South Rim departure descending along Colorado River gorge walls to Desert View.',
    waypoints: [
      { label: 'Mather Rim Entry', lat: 36.0619, lng: -112.1078, altM: 2450 },
      { label: 'Bright Angel Gorge', lat: 36.0998, lng: -112.1125, altM: 1880 },
      { label: 'Colorado Bend', lat: 36.1125, lng: -112.062, altM: 1760 },
      { label: 'Desert View Climb', lat: 36.0442, lng: -111.8261, altM: 2580 },
    ],
  },
  {
    id: 'swiss-alps',
    name: 'Swiss Alps — Matterhorn Loop',
    regionLabel: 'Valais, Switzerland',
    regionId: 'swiss-alps',
    originIcao: 'LSZH',
    destinationIcao: 'LSZH',
    cruiseAltFt: 14500,
    procedurePreset: 'SID-MOUNTAIN',
    summary: 'High-altitude alpine circuit climbing Zermatt Valley around the Matterhorn ridge.',
    waypoints: [
      { label: 'Zermatt Valley Entry', lat: 46.0207, lng: 7.7491, altM: 3150 },
      { label: 'Gornergrat Ridge', lat: 45.9836, lng: 7.7852, altM: 3980 },
      { label: 'Matterhorn North Face', lat: 45.9763, lng: 7.6586, altM: 4680 },
      { label: 'Theodul Glacier Exit', lat: 45.9435, lng: 7.7095, altM: 4120 },
    ],
  },
  {
    id: 'mount-fuji',
    name: 'Mount Fuji & Tokyo Bay',
    regionLabel: 'Honshu, Japan',
    regionId: 'tokyo-bay',
    originIcao: 'RJTT',
    destinationIcao: 'RJTT',
    cruiseAltFt: 13500,
    procedurePreset: 'STAR-ILS',
    summary: 'Tokyo Bay departure climbing past Lake Ashi to orbit Mount Fuji before Haneda final.',
    waypoints: [
      { label: 'Tokyo Bay Gate', lat: 35.588, lng: 139.772, altM: 1650 },
      { label: 'Hakone Ashi Pass', lat: 35.204, lng: 139.026, altM: 2850 },
      { label: 'Mount Fuji Summit Orbit', lat: 35.3606, lng: 138.7274, altM: 4280 },
      { label: 'Sagami Bay Approach', lat: 35.302, lng: 139.465, altM: 1950 },
    ],
  },
  {
    id: 'margalla-ridge',
    name: 'Margalla & Tarbela Corridor',
    regionLabel: 'Islamabad, Pakistan',
    regionId: 'islamabad',
    originIcao: 'OPRN',
    destinationIcao: 'OPRN',
    cruiseAltFt: 7500,
    procedurePreset: 'SID-MOUNTAIN',
    summary: 'Faisal Mosque climb along Pir Sohawa ridge out to Tarbela Reservoir and back.',
    waypoints: [
      { label: 'Faisal Climb', lat: 33.7295, lng: 73.0372, altM: 1450 },
      { label: 'Daman-e-Koh Ridge', lat: 33.742, lng: 73.058, altM: 1750 },
      { label: 'Tilla Charouni Crest', lat: 33.7652, lng: 73.0688, altM: 2150 },
      { label: 'Rawal Lake Downwind', lat: 33.7025, lng: 73.128, altM: 1420 },
    ],
  },
  {
    id: 'san-francisco-bay',
    name: 'Golden Gate & Marin Tour',
    regionLabel: 'California, USA',
    regionId: 'san-francisco',
    originIcao: 'KSFO',
    destinationIcao: 'KSFO',
    cruiseAltFt: 4500,
    procedurePreset: 'DIRECT',
    summary: 'Low coastal sightseeing arc over the Bay Bridge, Alcatraz, Golden Gate, and Marin.',
    waypoints: [
      { label: 'Embarcadero Bay', lat: 37.7955, lng: -122.3937, altM: 1050 },
      { label: 'Alcatraz Island', lat: 37.8267, lng: -122.423, altM: 1180 },
      { label: 'Golden Gate Span', lat: 37.8199, lng: -122.4783, altM: 1320 },
      { label: 'Marin Headlands', lat: 37.8322, lng: -122.4995, altM: 1480 },
    ],
  },
  {
    id: 'dubai-skyline',
    name: 'Dubai Palm & Gulf Skyline',
    regionLabel: 'Dubai, UAE',
    regionId: 'dubai-coast',
    originIcao: 'OMDB',
    destinationIcao: 'OMDB',
    cruiseAltFt: 4000,
    procedurePreset: 'STAR-ILS',
    summary: 'Coastal flight rounding Dubai Marina, Palm Jumeirah crescent, and Burj skyline.',
    waypoints: [
      { label: 'Dubai Marina Coast', lat: 25.0785, lng: 55.134, altM: 920 },
      { label: 'Palm Atlantis Crescent', lat: 25.1304, lng: 55.1171, altM: 1120 },
      { label: 'World Islands Turn', lat: 25.222, lng: 55.166, altM: 1240 },
      { label: 'Downtown Burj Vector', lat: 25.1972, lng: 55.2744, altM: 1180 },
    ],
  },
];

export function getScenicFlightPlanById(presetId: string): ScenicFlightPlanPreset | undefined {
  return SCENIC_FLIGHT_PLAN_PRESETS.find((p) => p.id === presetId);
}

export function buildWaypointsFromPreset(
  preset: ScenicFlightPlanPreset,
  terrainSampler: (lat: number, lng: number) => number,
): TerrainWaypoint[] {
  const baseStamp = Date.now();
  const rawWaypoints: TerrainWaypoint[] = preset.waypoints.map((seed, idx) => {
    const elevM = Math.max(0, Math.round(terrainSampler(seed.lat, seed.lng)));
    const safeAltM = Math.max(elevM + 260, Math.round(seed.altM));
    return {
      id: `preset-${preset.id}-${baseStamp}-${idx + 1}`,
      index: idx + 1,
      label: seed.label,
      lat: seed.lat,
      lng: seed.lng,
      elevationM: elevM,
      targetAltM: safeAltM,
    };
  });
  return applyProcedurePresetToWaypoints(
    rawWaypoints,
    preset.procedurePreset,
    preset.cruiseAltFt,
  );
}

