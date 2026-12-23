import type { HudDensityMode } from './types';

export const HUD_DENSITY_STORAGE_KEY = 'terrascope_hud_density_v1';

export interface HudDensityConfig {
  mode: HudDensityMode;
  label: string;
  showTacticalRadarByDefault: boolean;
  showGForceMeter: boolean;
  showForwardTerrainRadar: boolean;
  showShearWidget: boolean;
  showSecondaryAirData: boolean; // AoA + OAT/SENS pills
  showAvionicsStrip: boolean;
  showProficiencyStrip: boolean;
  consolidateAlerts: boolean;
}

export const HUD_DENSITY_PRESETS: ReadonlyArray<{
  mode: HudDensityMode;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    mode: 'minimal',
    label: 'Minimal',
    shortLabel: 'Min',
    description: 'Essential flight tapes, compass, horizon & consolidated caution only',
  },
  {
    mode: 'tactical',
    label: 'Tactical',
    shortLabel: 'Tac',
    description: 'Streamlined HUD with Radar, EGPWS, G-Meter & Master Caution strip',
  },
  {
    mode: 'full',
    label: 'Full',
    shortLabel: 'Full',
    description: 'Complete cockpit instrumentation, shear, AoA & ungrouped alerts',
  },
];

export function getHudDensityConfig(mode: HudDensityMode): HudDensityConfig {
  if (mode === 'minimal') {
    return {
      mode: 'minimal',
      label: 'Minimal',
      showTacticalRadarByDefault: false,
      showGForceMeter: false,
      showForwardTerrainRadar: false,
      showShearWidget: false,
      showSecondaryAirData: false,
      showAvionicsStrip: false,
      showProficiencyStrip: false,
      consolidateAlerts: true,
    };
  }
  if (mode === 'full') {
    return {
      mode: 'full',
      label: 'Full',
      showTacticalRadarByDefault: true,
      showGForceMeter: true,
      showForwardTerrainRadar: true,
      showShearWidget: true,
      showSecondaryAirData: true,
      showAvionicsStrip: true,
      showProficiencyStrip: true,
      consolidateAlerts: false,
    };
  }
  return {
    mode: 'tactical',
    label: 'Tactical',
    showTacticalRadarByDefault: true,
    showGForceMeter: true,
    showForwardTerrainRadar: true,
    showShearWidget: false,
    showSecondaryAirData: false,
    showAvionicsStrip: true,
    showProficiencyStrip: false,
    consolidateAlerts: true,
  };
}

export function loadHudDensityMode(): HudDensityMode {
  try {
    const raw = window.localStorage.getItem(HUD_DENSITY_STORAGE_KEY);
    if (raw === 'minimal' || raw === 'tactical' || raw === 'full') {
      return raw;
    }
  } catch {
    // Ignore storage read failures
  }
  return 'tactical';
}

export function saveHudDensityMode(mode: HudDensityMode): void {
  try {
    window.localStorage.setItem(HUD_DENSITY_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write failures
  }
}

export type PilotAlertSeverity = 'critical' | 'caution' | 'advisory';

export interface PilotAlertDescriptor {
  id: string;
  label: string;
  severity: PilotAlertSeverity;
  actionKind?: 'flares' | 'refuel' | 'repair';
}

export interface ConsolidatedAlertSummary {
  criticalAlerts: PilotAlertDescriptor[];
  cautionAlerts: PilotAlertDescriptor[];
  totalCount: number;
  headlineLabel: string;
  highestNonCriticalSeverity: 'caution' | 'advisory' | null;
}

export interface PilotAlertEvaluationInput {
  hasMissileLaunch: boolean;
  rwrLockPct: number;
  closestMissileKm: number | null;
  terrainPullUp: boolean;
  isStalling: boolean;
  stallWarning: boolean;
  isFixedWing: boolean;
  aoaDeg: number;
  microburstActive: boolean;
  windshearAlert: string | null | undefined;
  downdraftFpm: number;
  tcasMessage: string | null;
  tcasIsRa: boolean;
  geofenceBreach: boolean;
  geofenceProximity: boolean;
  geofenceZoneName?: string;
  engineFailed: boolean;
  lowFuel: boolean;
  fuelPct: number;
  isGround: boolean;
  engineOverheat: boolean;
  engineLoadPct: number;
  engineTempC: number;
  icingLevel: number;
  sensorEffectiveness: number;
  ifrRestricted: boolean;
  gustCrosswindKnots: number;
  needsService: boolean;
  needsRepair: boolean;
  damagePct: number;
}

/**
 * Evaluates active hazards and separates critical life-safety warnings (always
 * surfaced immediately) from caution/advisory messages that collapse cleanly into
 * a single expandable Master Caution pill in Minimal & Tactical HUD modes.
 */
export function evaluateConsolidatedPilotAlerts(
  input: PilotAlertEvaluationInput,
): ConsolidatedAlertSummary {
  const criticalAlerts: PilotAlertDescriptor[] = [];
  const cautionAlerts: PilotAlertDescriptor[] = [];

  if (input.hasMissileLaunch || input.rwrLockPct > 0.15) {
    const label = input.hasMissileLaunch
      ? `MISSILE LAUNCH${input.closestMissileKm !== null ? ` (${input.closestMissileKm.toFixed(1)} KM)` : ''}`
      : `RWR SAM LOCK ${Math.round(input.rwrLockPct * 100)}%`;
    criticalAlerts.push({
      id: 'missile',
      label,
      severity: 'critical',
      actionKind: 'flares',
    });
  }

  if (input.terrainPullUp) {
    criticalAlerts.push({
      id: 'pullup',
      label: 'PULL UP — TERRAIN PROXIMITY',
      severity: 'critical',
    });
  }

  if (input.isFixedWing && (input.isStalling || input.stallWarning)) {
    criticalAlerts.push({
      id: 'stall',
      label: `STALL · ${input.isStalling ? 'NOSE DOWN' : 'LOW AIRSPEED'} (AoA ${input.aoaDeg.toFixed(1)}°)`,
      severity: 'critical',
    });
  }

  if (input.microburstActive || (input.windshearAlert && input.windshearAlert !== 'none')) {
    const isMicroburst = input.microburstActive || input.windshearAlert === 'microburst';
    const desc: PilotAlertDescriptor = {
      id: 'windshear',
      label: isMicroburst
        ? `MICROBURST (${input.downdraftFpm} FPM)`
        : `WINDSHEAR (${input.downdraftFpm} FPM)`,
      severity: isMicroburst ? 'critical' : 'caution',
    };
    if (desc.severity === 'critical') {
      criticalAlerts.push(desc);
    } else {
      cautionAlerts.push(desc);
    }
  }

  if (input.tcasMessage) {
    const desc: PilotAlertDescriptor = {
      id: 'tcas',
      label: input.tcasMessage,
      severity: input.tcasIsRa ? 'critical' : 'caution',
    };
    if (input.tcasIsRa) {
      criticalAlerts.push(desc);
    } else {
      cautionAlerts.push(desc);
    }
  }

  if (input.engineFailed) {
    criticalAlerts.push({
      id: 'engine-failed',
      label: 'ENGINE CUT — SERVICE REQUIRED',
      severity: 'critical',
      actionKind: 'refuel',
    });
  }

  if (input.geofenceBreach && input.geofenceZoneName) {
    cautionAlerts.push({
      id: 'geofence-breach',
      label: `RESTRICTED ZONE: ${input.geofenceZoneName}`,
      severity: 'caution',
    });
  } else if (input.geofenceProximity && input.geofenceZoneName) {
    cautionAlerts.push({
      id: 'geofence-prox',
      label: `AIRSPACE NEAR: ${input.geofenceZoneName}`,
      severity: 'advisory',
    });
  }

  if (input.lowFuel) {
    cautionAlerts.push({
      id: 'low-fuel',
      label: `LOW ${input.isGround ? 'BATTERY' : 'FUEL'} (${input.fuelPct.toFixed(0)}%)`,
      severity: 'caution',
      actionKind: 'refuel',
    });
  }

  if (input.engineOverheat && !input.engineFailed) {
    cautionAlerts.push({
      id: 'overheat',
      label: `ENGINE TEMP ${Math.round(input.engineTempC)}°C (${input.engineLoadPct}%)`,
      severity: 'caution',
      actionKind: 'refuel',
    });
  }

  if (input.needsRepair) {
    cautionAlerts.push({
      id: 'damage',
      label: `AIRFRAME ${Math.round(input.damagePct)}% DMG`,
      severity: 'caution',
      actionKind: 'repair',
    });
  }

  if (input.icingLevel > 0.2) {
    cautionAlerts.push({
      id: 'icing',
      label: `ICING ${Math.round(input.icingLevel * 100)}% · SENS ${Math.round(input.sensorEffectiveness * 100)}%`,
      severity: 'caution',
    });
  }

  if (input.ifrRestricted) {
    cautionAlerts.push({
      id: 'ifr',
      label: 'IFR INSTRUMENTS ONLY',
      severity: 'advisory',
    });
  }

  if (input.downdraftFpm < -250 && !input.microburstActive) {
    cautionAlerts.push({
      id: 'downdraft',
      label: `DOWNDRAFT ${input.downdraftFpm} FPM`,
      severity: 'advisory',
    });
  }

  if (Math.abs(input.gustCrosswindKnots) >= 12) {
    cautionAlerts.push({
      id: 'crosswind',
      label: `X-WIND ${input.gustCrosswindKnots >= 0 ? '+' : ''}${Math.round(input.gustCrosswindKnots)} KT`,
      severity: 'advisory',
    });
  }

  const highestNonCriticalSeverity: 'caution' | 'advisory' | null = cautionAlerts.some(
    (a) => a.severity === 'caution',
  )
    ? 'caution'
    : cautionAlerts.length > 0
      ? 'advisory'
      : null;

  const headlineLabel =
    cautionAlerts.length === 0
      ? ''
      : cautionAlerts.length === 1
        ? cautionAlerts[0].label
        : `MASTER CAUTION (${cautionAlerts.length}) · ${cautionAlerts[0].label}`;

  return {
    criticalAlerts,
    cautionAlerts,
    totalCount: criticalAlerts.length + cautionAlerts.length,
    headlineLabel,
    highestNonCriticalSeverity,
  };
}
