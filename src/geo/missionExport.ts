import type {
  BlackboxEvent,
  PilotProficiencyState,
  TrackedVehicle,
  WeatherMode,
} from './types';

export interface PilotMissionExportPayload {
  schemaVersion: 1;
  exportedAtIso: string;
  app: string;
  pilotCallsign: string;
  proficiency: PilotProficiencyState;
  activeVehicle: {
    id: string;
    callsign: string;
    name: string;
    type: TrackedVehicle['type'];
    lat: number;
    lng: number;
    altitudeM: number;
    aglM: number;
    speedKnots: number;
    speedKmh: number;
    headingDeg: number;
    fuelPct: number;
    engineTempC: number;
    turbulenceIntensity: number;
    weather: WeatherMode;
  } | null;
  blackboxReportsCount: number;
  blackboxReports: BlackboxEvent[];
}

export function buildPilotMissionExport(options: {
  pilotCallsign: string;
  proficiency: PilotProficiencyState;
  activeVehicle?: TrackedVehicle | null;
  weather?: WeatherMode;
  blackboxReports: BlackboxEvent[];
  exportedAtIso?: string;
}): PilotMissionExportPayload {
  const cleanCallsign = options.pilotCallsign.trim() || 'MAVERICK-01';
  const v = options.activeVehicle ?? null;
  return {
    schemaVersion: 1,
    exportedAtIso: options.exportedAtIso ?? new Date().toISOString(),
    app: 'TerraScope 3D',
    pilotCallsign: cleanCallsign,
    proficiency: {
      ...options.proficiency,
      skills: { ...options.proficiency.skills },
      achievements: [...options.proficiency.achievements],
    },
    activeVehicle: v
      ? {
          id: v.id,
          callsign: v.callsign,
          name: v.name,
          type: v.type,
          lat: Number(v.lat.toFixed(5)),
          lng: Number(v.lng.toFixed(5)),
          altitudeM: Math.round(v.altitudeM),
          aglM: Math.round(v.aglM),
          speedKnots: Number(v.speedKnots.toFixed(1)),
          speedKmh: Math.round(v.speedKmh),
          headingDeg: Math.round(v.headingDeg),
          fuelPct: Number(v.fuelPct.toFixed(1)),
          engineTempC: Number(v.engineTempC.toFixed(1)),
          turbulenceIntensity: Number(v.turbulenceIntensity.toFixed(2)),
          weather: options.weather ?? 'clear',
        }
      : null,
    blackboxReportsCount: options.blackboxReports.length,
    blackboxReports: options.blackboxReports.map((evt) => ({
      ...evt,
      report: { ...evt.report },
      samples: evt.samples.map((s) => ({ ...s, input: { ...s.input } })),
    })),
  };
}

export function serializeMissionExportJson(payload: PilotMissionExportPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function buildMissionExportFilename(pilotCallsign: string, date = new Date()): string {
  const slug = (pilotCallsign.trim() || 'MAVERICK-01')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-');
  const stamp = date.toISOString().slice(0, 19).replace(/[:T]/g, '-');
  return `terrascope-${slug}-flight-summary-${stamp}.json`;
}

export function triggerJsonFileDownload(filename: string, jsonText: string): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  } catch {
    return false;
  }
}
