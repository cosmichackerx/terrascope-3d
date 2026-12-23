import type { VehicleType, VehicleVariantId } from './types';

export interface VehicleVariantSpec {
  id: VehicleVariantId;
  label: string;
  vehicleTypes: VehicleType[];
  maxSpeedMult: number;
  climbMult: number;
  stallSpeedOffsetKt: number;
  dragMult: number;
  fuelBurnMult: number;
  defaultLivery: string;
  summary: string;
}

export const VEHICLE_VARIANTS: VehicleVariantSpec[] = [
  {
    id: 'standard',
    label: 'Standard Fleet',
    vehicleTypes: ['aeroplane', 'helicopter', 'boat', 'car', 'bike'],
    maxSpeedMult: 1,
    climbMult: 1,
    stallSpeedOffsetKt: 0,
    dragMult: 1,
    fuelBurnMult: 1,
    defaultLivery: '#38bdf8',
    summary: 'Balanced stock telemetry and endurance profile.',
  },
  {
    id: 'bush-stol',
    label: 'Bush STOL',
    vehicleTypes: ['aeroplane'],
    maxSpeedMult: 0.78,
    climbMult: 1.25,
    stallSpeedOffsetKt: -18,
    dragMult: 1.08,
    fuelBurnMult: 0.85,
    defaultLivery: '#f59e0b',
    summary: 'High-lift wings for short alpine and valley strips.',
  },
  {
    id: 'supersonic-jet',
    label: 'Supersonic Jet',
    vehicleTypes: ['fighter', 'aeroplane'],
    maxSpeedMult: 1.85,
    climbMult: 1.55,
    stallSpeedOffsetKt: 22,
    dragMult: 0.84,
    fuelBurnMult: 1.45,
    defaultLivery: '#e2e8f0',
    summary: 'Twin-tail afterburner interceptor with Mach sprint envelope.',
  },
  {
    id: 'stealth-raptor',
    label: 'Stealth Air Superiority',
    vehicleTypes: ['fighter'],
    maxSpeedMult: 2.05,
    climbMult: 1.75,
    stallSpeedOffsetKt: 18,
    dragMult: 0.78,
    fuelBurnMult: 1.55,
    defaultLivery: '#64748b',
    summary: 'Low-observable twin-engine fighter with 9G supercruise authority.',
  },
  {
    id: 'delta-interceptor',
    label: 'Delta Mach Interceptor',
    vehicleTypes: ['fighter'],
    maxSpeedMult: 2.25,
    climbMult: 1.65,
    stallSpeedOffsetKt: 28,
    dragMult: 0.74,
    fuelBurnMult: 1.7,
    defaultLivery: '#38bdf8',
    summary: 'High-altitude Mach 1.6+ delta interceptor with rapid roll rate.',
  },
  {
    id: 'scenic-montgolfier',
    label: 'Scenic Montgolfier',
    vehicleTypes: ['balloon'],
    maxSpeedMult: 1.0,
    climbMult: 1.0,
    stallSpeedOffsetKt: 0,
    dragMult: 1.0,
    fuelBurnMult: 0.65,
    defaultLivery: '#f97316',
    summary: 'Classic multi-gore hot air balloon riding local winds and burner thermals.',
  },
  {
    id: 'alpine-explorer',
    label: 'Alpine Thermal Cruiser',
    vehicleTypes: ['balloon'],
    maxSpeedMult: 1.18,
    climbMult: 1.35,
    stallSpeedOffsetKt: 0,
    dragMult: 0.92,
    fuelBurnMult: 0.72,
    defaultLivery: '#eab308',
    summary: 'High-output dual-burner envelope built for high mountain valleys.',
  },
  {
    id: 'rescue-chopper',
    label: 'Rescue Chopper',
    vehicleTypes: ['helicopter'],
    maxSpeedMult: 1.12,
    climbMult: 1.3,
    stallSpeedOffsetKt: 0,
    dragMult: 0.96,
    fuelBurnMult: 0.92,
    defaultLivery: '#fb7185',
    summary: 'High-visibility SAR twin-turbine with boosted hoist climb.',
  },
  {
    id: 'hydrofoil-racer',
    label: 'Hydrofoil Racer',
    vehicleTypes: ['boat'],
    maxSpeedMult: 1.55,
    climbMult: 1,
    stallSpeedOffsetKt: 0,
    dragMult: 0.8,
    fuelBurnMult: 1.2,
    defaultLivery: '#22d3ee',
    summary: 'Low-drag foil hull engineered for calm & chop sprints.',
  },
  {
    id: 'rally-awd',
    label: 'Rally AWD',
    vehicleTypes: ['car'],
    maxSpeedMult: 1.28,
    climbMult: 1.2,
    stallSpeedOffsetKt: 0,
    dragMult: 0.92,
    fuelBurnMult: 1.15,
    defaultLivery: '#34d399',
    summary: 'Tuned all-wheel traction with aggressive hill-climb torque.',
  },
  {
    id: 'superbike',
    label: 'Track Superbike',
    vehicleTypes: ['bike'],
    maxSpeedMult: 1.38,
    climbMult: 1.15,
    stallSpeedOffsetKt: 0,
    dragMult: 0.88,
    fuelBurnMult: 1.18,
    defaultLivery: '#a78bfa',
    summary: 'Deep lean-angle sport chassis with rapid acceleration.',
  },
];

export const LIVERY_SWATCHES = [
  { id: 'sky', label: 'Arctic Sky', hex: '#38bdf8' },
  { id: 'sar', label: 'Rescue Coral', hex: '#fb7185' },
  { id: 'amber', label: 'Gold Amber', hex: '#f59e0b' },
  { id: 'emerald', label: 'Emerald Ops', hex: '#34d399' },
  { id: 'stealth', label: 'Stealth Slate', hex: '#94a3b8' },
];

export interface PaintFinishSpec {
  id: 'gloss' | 'metallic' | 'matte' | 'stealth' | 'racing';
  label: string;
  bodyRgba: [number, number, number, number];
  bodyMetallic: number;
  bodyRoughness: number;
  accentMetallic: number;
  accentRoughness: number;
  swatchHex: string;
}

export const PAINT_FINISH_PRESETS: PaintFinishSpec[] = [
  {
    id: 'gloss',
    label: 'Gloss',
    bodyRgba: [0.93, 0.96, 0.99, 1],
    bodyMetallic: 0.2,
    bodyRoughness: 0.24,
    accentMetallic: 0.45,
    accentRoughness: 0.22,
    swatchHex: '#f1f5f9',
  },
  {
    id: 'metallic',
    label: 'Metallic',
    bodyRgba: [0.78, 0.84, 0.91, 1],
    bodyMetallic: 0.82,
    bodyRoughness: 0.24,
    accentMetallic: 0.8,
    accentRoughness: 0.2,
    swatchHex: '#cbd5e1',
  },
  {
    id: 'matte',
    label: 'Matte',
    bodyRgba: [0.84, 0.87, 0.9, 1],
    bodyMetallic: 0.06,
    bodyRoughness: 0.78,
    accentMetallic: 0.08,
    accentRoughness: 0.72,
    swatchHex: '#94a3b8',
  },
  {
    id: 'stealth',
    label: 'Stealth',
    bodyRgba: [0.16, 0.2, 0.26, 1],
    bodyMetallic: 0.22,
    bodyRoughness: 0.68,
    accentMetallic: 0.28,
    accentRoughness: 0.54,
    swatchHex: '#334155',
  },
  {
    id: 'racing',
    label: 'Aero',
    bodyRgba: [0.98, 0.97, 0.93, 1],
    bodyMetallic: 0.34,
    bodyRoughness: 0.16,
    accentMetallic: 0.62,
    accentRoughness: 0.16,
    swatchHex: '#fef3c7',
  },
];

export function getPaintFinishSpec(
  id?: 'gloss' | 'metallic' | 'matte' | 'stealth' | 'racing',
): PaintFinishSpec {
  return PAINT_FINISH_PRESETS.find((f) => f.id === id) ?? PAINT_FINISH_PRESETS[0];
}

export function getVariantsForVehicleType(type: VehicleType): VehicleVariantSpec[] {
  return VEHICLE_VARIANTS.filter((v) => v.vehicleTypes.includes(type));
}

export function getVariantSpec(id?: VehicleVariantId): VehicleVariantSpec {
  return VEHICLE_VARIANTS.find((v) => v.id === id) ?? VEHICLE_VARIANTS[0];
}

