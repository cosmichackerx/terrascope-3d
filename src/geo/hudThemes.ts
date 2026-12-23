import type { HudThemeId, VehicleType } from './types';

export interface HudColorPalette {
  id: HudThemeId;
  label: string;
  shortLabel: string;
  swatchHex: string;
  stroke: string;
  secondaryStroke: string;
  text: string;
  mutedText: string;
  border: string;
  accentBg: string;
  badgeBg: string;
}

export const HUD_THEME_STORAGE_KEY = 'terrascope_hud_theme_v1';

export const HUD_THEMES: Record<HudThemeId, HudColorPalette> = {
  amber: {
    id: 'amber',
    label: 'Classic Amber',
    shortLabel: 'Amber',
    swatchHex: '#f59e0b',
    stroke: '#fbbf24',
    secondaryStroke: '#fcd34d',
    text: 'text-amber-300',
    mutedText: 'text-amber-200/75',
    border: 'border-amber-400/45',
    accentBg: 'bg-amber-500',
    badgeBg: 'bg-amber-500/15',
  },
  green: {
    id: 'green',
    label: 'Tactical Green',
    shortLabel: 'Tactical',
    swatchHex: '#34d399',
    stroke: '#34d399',
    secondaryStroke: '#6ee7b7',
    text: 'text-emerald-400',
    mutedText: 'text-emerald-200/75',
    border: 'border-emerald-500/45',
    accentBg: 'bg-emerald-500',
    badgeBg: 'bg-emerald-500/15',
  },
  cyber: {
    id: 'cyber',
    label: 'Cyber Neon Blue',
    shortLabel: 'Cyber',
    swatchHex: '#38bdf8',
    stroke: '#38bdf8',
    secondaryStroke: '#7dd3fc',
    text: 'text-sky-300',
    mutedText: 'text-cyan-200/75',
    border: 'border-sky-400/50',
    accentBg: 'bg-sky-500',
    badgeBg: 'bg-sky-500/18',
  },
  white: {
    id: 'white',
    label: 'High Contrast White',
    shortLabel: 'Contrast',
    swatchHex: '#f8fafc',
    stroke: '#f8fafc',
    secondaryStroke: '#cbd5e1',
    text: 'text-white',
    mutedText: 'text-slate-200/85',
    border: 'border-white/55',
    accentBg: 'bg-white',
    badgeBg: 'bg-white/16',
  },
};

export const HUD_THEME_LIST: HudColorPalette[] = [
  HUD_THEMES.amber,
  HUD_THEMES.green,
  HUD_THEMES.cyber,
  HUD_THEMES.white,
];

/**
 * Dedicated Military Night-Vision (NVG AN/AVS-9) Green Phosphor Monochrome Palette
 * for EFIS glass displays, synthetic horizon, EGPWS VSD, and HUD readouts.
 */
export const NVG_EFIS_PALETTE: HudColorPalette = {
  id: 'green',
  label: 'NVG Phosphor Monochrome',
  shortLabel: 'NVG',
  swatchHex: '#4ade80',
  stroke: '#4ade80',
  secondaryStroke: '#86efac',
  text: 'text-emerald-300',
  mutedText: 'text-emerald-300/75',
  border: 'border-emerald-400/55',
  accentBg: 'bg-emerald-400',
  badgeBg: 'bg-emerald-950/85',
};

export function resolveHudPalette(
  themeId: HudThemeId | null | undefined,
  fallbackVehicleType?: VehicleType,
): HudColorPalette {
  if (themeId && themeId in HUD_THEMES) {
    return HUD_THEMES[themeId];
  }
  switch (fallbackVehicleType) {
    case 'car':
    case 'balloon':
      return HUD_THEMES.amber;
    case 'helicopter':
    case 'boat':
      return HUD_THEMES.cyber;
    case 'fighter':
    default:
      return HUD_THEMES.green;
  }
}

export function resolveEffectiveHudPalette(
  themeId: HudThemeId | null | undefined,
  fallbackVehicleType?: VehicleType,
  nvgMode?: boolean,
): HudColorPalette {
  if (nvgMode) {
    return NVG_EFIS_PALETTE;
  }
  return resolveHudPalette(themeId, fallbackVehicleType);
}

export function loadHudThemeId(): HudThemeId {
  try {
    const raw = window.localStorage.getItem(HUD_THEME_STORAGE_KEY);
    if (raw === 'amber' || raw === 'green' || raw === 'cyber' || raw === 'white') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'green';
}

export function saveHudThemeId(themeId: HudThemeId): void {
  try {
    window.localStorage.setItem(HUD_THEME_STORAGE_KEY, themeId);
  } catch {
    // Ignore storage errors
  }
}
