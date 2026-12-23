import { clamp } from './geodesy';
import type { ImageryFilterMode } from './types';

export interface ImageryFilterSpec {
  id: ImageryFilterMode;
  label: string;
  shortLabel: string;
  description: string;
  badgeText: string;
  shaderModeIndex: number; // 0 = none, 1 = infrared, 2 = ndvi, 3 = night-lights
  layerBrightness: number;
  layerContrast: number;
  layerSaturation: number;
  layerGamma: number;
  nightLightsAlpha: number;
  swatchGradient: string;
  legendLow: string;
  legendHigh: string;
}

export const IMAGERY_FILTER_OPTIONS: ImageryFilterSpec[] = [
  {
    id: 'none',
    label: 'Standard Natural',
    shortLabel: 'Filter',
    description: 'True-color natural surface imagery',
    badgeText: 'STD',
    shaderModeIndex: 0,
    layerBrightness: 1.0,
    layerContrast: 1.0,
    layerSaturation: 1.0,
    layerGamma: 1.0,
    nightLightsAlpha: 0,
    swatchGradient: 'linear-gradient(90deg, #38bdf8, #34d399)',
    legendLow: 'Natural',
    legendHigh: 'RGB',
  },
  {
    id: 'infrared',
    label: 'Infrared Thermal',
    shortLabel: 'Infrared',
    description: 'False-color thermal & near-IR signature composite',
    badgeText: 'IR',
    shaderModeIndex: 1,
    layerBrightness: 1.06,
    layerContrast: 1.18,
    layerSaturation: 1.12,
    layerGamma: 0.96,
    nightLightsAlpha: 0,
    swatchGradient: 'linear-gradient(90deg, #1e1b4b, #9333ea, #ef4444, #fde047)',
    legendLow: 'Cool Basin',
    legendHigh: 'Hot Ridge',
  },
  {
    id: 'ndvi',
    label: 'Vegetation (NDVI)',
    shortLabel: 'NDVI',
    description: 'False-color photosynthetic vigor index composite',
    badgeText: 'NDVI',
    shaderModeIndex: 2,
    layerBrightness: 1.04,
    layerContrast: 1.15,
    layerSaturation: 1.24,
    layerGamma: 1.0,
    nightLightsAlpha: 0,
    swatchGradient: 'linear-gradient(90deg, #64748b, #eab308, #22c55e, #f43f5e)',
    legendLow: 'Barren',
    legendHigh: 'Dense NIR',
  },
  {
    id: 'night-lights',
    label: 'Nighttime Lights',
    shortLabel: 'Lights',
    description: 'VIIRS urban grid & corridor radiance composite layer',
    badgeText: 'VIIRS',
    shaderModeIndex: 3,
    layerBrightness: 0.56,
    layerContrast: 1.22,
    layerSaturation: 0.72,
    layerGamma: 0.92,
    nightLightsAlpha: 0.94,
    swatchGradient: 'linear-gradient(90deg, #090d16, #1e3a8a, #f59e0b, #fef08a)',
    legendLow: 'Dark Sky',
    legendHigh: 'Urban Core',
  },
];

export function getImageryFilterSpec(mode: ImageryFilterMode | null | undefined): ImageryFilterSpec {
  return IMAGERY_FILTER_OPTIONS.find((item) => item.id === mode) ?? IMAGERY_FILTER_OPTIONS[0];
}

/**
 * Applies deterministic RGB false-color spectral transformation matching the GPU GLSL shader
 * for Infrared, NDVI vegetation, and Nighttime Lights composites.
 */
export function applySpectralFilterRgb(
  mode: ImageryFilterMode,
  r: number,
  g: number,
  b: number,
): [number, number, number] {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const luma = rn * 0.299 + gn * 0.587 + bn * 0.114;

  if (mode === 'infrared') {
    // Thermal + Near-IR radiance proxy: emphasizes sunlit ridges/veg & cools deep water while keeping relief crisp
    const thermal = clamp(rn * 0.44 + gn * 0.48 + (1 - bn) * 0.14 - Math.max(0, bn - rn) * 0.35, 0, 1);
    let irR = 0;
    let irG = 0;
    let irB = 0;
    if (thermal < 0.28) {
      const t = thermal / 0.28;
      irR = 0.08 + t * 0.38;
      irG = 0.06 + t * 0.04;
      irB = 0.28 + t * 0.46;
    } else if (thermal < 0.62) {
      const t = (thermal - 0.28) / 0.34;
      irR = 0.46 + t * 0.48;
      irG = 0.1 + t * 0.22;
      irB = 0.74 - t * 0.58;
    } else {
      const t = (thermal - 0.62) / 0.38;
      irR = 0.94 + t * 0.06;
      irG = 0.32 + t * 0.64;
      irB = 0.16 + t * 0.52;
    }
    const relief = 0.72 + luma * 0.38;
    return [
      Math.round(clamp(irR * relief, 0, 1) * 255),
      Math.round(clamp(irG * relief, 0, 1) * 255),
      Math.round(clamp(irB * relief, 0, 1) * 255),
    ];
  }

  if (mode === 'ndvi') {
    // False-color vegetation index with crisp chlorophyll contrast and hillshade relief
    const waterMask = clamp((bn - Math.max(rn, gn) - 0.03) * 4.0, 0, 1);
    const rawVeg = ((gn - rn) / Math.max(0.06, gn + rn)) * 1.85 + (gn - bn) * 0.62;
    if (waterMask > 0.45) {
      return [24, 58, 118];
    }
    const v = clamp(rawVeg * 0.95 + 0.24, 0, 1);
    let oR = 0;
    let oG = 0;
    let oB = 0;
    if (v < 0.34) {
      const t = v / 0.34;
      oR = 0.38 + t * 0.48;
      oG = 0.36 + t * 0.34;
      oB = 0.34 - t * 0.18;
    } else if (v < 0.72) {
      const t = (v - 0.34) / 0.38;
      oR = 0.86 - t * 0.72;
      oG = 0.7 + t * 0.18;
      oB = 0.16 + t * 0.22;
    } else {
      const t = (v - 0.72) / 0.28;
      oR = 0.14 + t * 0.82;
      oG = 0.88 - t * 0.64;
      oB = 0.38 - t * 0.08;
    }
    const hillshade = 0.42 + luma * 0.92;
    return [
      Math.round(clamp(oR * hillshade, 0, 1) * 255),
      Math.round(clamp(oG * hillshade, 0, 1) * 255),
      Math.round(clamp(oB * hillshade, 0, 1) * 255),
    ];
  }

  if (mode === 'night-lights') {
    // Dim natural terrain to cool midnight indigo while preserving crisp warm amber city light filaments
    const warmth = clamp((rn * 0.65 + gn * 0.35 - bn * 0.92) * 2.1, 0, 1);
    const rawGlow = clamp(luma * warmth * 1.9, 0, 1);
    const cityGlow = rawGlow > 0.34 ? clamp((rawGlow - 0.34) / 0.66, 0, 1) : 0;
    const outR = clamp(rn * 0.11 + cityGlow * 1.05, 0, 1);
    const outG = clamp(gn * 0.14 + cityGlow * 0.78, 0, 1);
    const outB = clamp(bn * 0.28 + 0.03 + cityGlow * 0.22, 0, 1);
    return [
      Math.round(outR * 255),
      Math.round(outG * 255),
      Math.round(outB * 255),
    ];
  }

  return [Math.round(rn * 255), Math.round(gn * 255), Math.round(bn * 255)];
}

export interface UrbanLightNode {
  lat: number;
  lng: number;
  radiusDeg: number;
  intensity: number;
}

/**
 * Curated global and regional metropolitan radiance hubs so the Nighttime Lights
 * composite imagery layer shows crisp city lights and corridors globally and across all presets.
 */
export const GLOBAL_URBAN_LIGHT_HUBS: UrbanLightNode[] = [
  // Islamabad & Rawalpindi corridor
  { lat: 33.715, lng: 73.055, radiusDeg: 0.16, intensity: 1.0 },
  { lat: 33.6, lng: 73.04, radiusDeg: 0.18, intensity: 0.96 },
  { lat: 33.66, lng: 72.92, radiusDeg: 0.09, intensity: 0.78 },
  { lat: 33.74, lng: 73.17, radiusDeg: 0.08, intensity: 0.72 },
  // Dubai & Persian Gulf urban coastline
  { lat: 25.2, lng: 55.27, radiusDeg: 0.24, intensity: 1.0 },
  { lat: 25.09, lng: 55.16, radiusDeg: 0.15, intensity: 0.92 },
  { lat: 25.34, lng: 55.41, radiusDeg: 0.16, intensity: 0.88 },
  { lat: 24.47, lng: 54.37, radiusDeg: 0.22, intensity: 0.92 },
  // Tokyo, Yokohama & Mount Fuji foothills corridor
  { lat: 35.68, lng: 139.76, radiusDeg: 0.42, intensity: 1.0 },
  { lat: 35.44, lng: 139.64, radiusDeg: 0.24, intensity: 0.94 },
  { lat: 35.22, lng: 138.91, radiusDeg: 0.12, intensity: 0.72 },
  { lat: 35.11, lng: 138.86, radiusDeg: 0.14, intensity: 0.76 },
  // Swiss Alps / Zermatt / Rhone Valley towns
  { lat: 46.02, lng: 7.75, radiusDeg: 0.06, intensity: 0.72 },
  { lat: 46.23, lng: 7.36, radiusDeg: 0.11, intensity: 0.86 },
  { lat: 46.3, lng: 7.88, radiusDeg: 0.1, intensity: 0.8 },
  { lat: 46.2, lng: 6.14, radiusDeg: 0.22, intensity: 0.95 },
  { lat: 47.37, lng: 8.54, radiusDeg: 0.24, intensity: 0.95 },
  // Grand Canyon / Southwest corridor
  { lat: 36.05, lng: -112.14, radiusDeg: 0.05, intensity: 0.62 },
  { lat: 35.2, lng: -111.65, radiusDeg: 0.14, intensity: 0.84 },
  { lat: 36.17, lng: -115.14, radiusDeg: 0.28, intensity: 1.0 },
  // Major Global Megacities for orbital zoom
  { lat: 51.51, lng: -0.13, radiusDeg: 0.45, intensity: 1.0 },
  { lat: 48.86, lng: 2.35, radiusDeg: 0.42, intensity: 1.0 },
  { lat: 40.71, lng: -74.01, radiusDeg: 0.52, intensity: 1.0 },
  { lat: 34.05, lng: -118.24, radiusDeg: 0.48, intensity: 1.0 },
  { lat: 31.23, lng: 121.47, radiusDeg: 0.5, intensity: 1.0 },
  { lat: 28.61, lng: 77.21, radiusDeg: 0.44, intensity: 0.98 },
  { lat: 31.55, lng: 74.34, radiusDeg: 0.34, intensity: 0.95 },
  { lat: 24.86, lng: 67.01, radiusDeg: 0.34, intensity: 0.95 },
  { lat: 30.04, lng: 31.24, radiusDeg: 0.38, intensity: 0.98 },
  { lat: 1.35, lng: 103.82, radiusDeg: 0.22, intensity: 0.98 },
  { lat: -23.55, lng: -46.63, radiusDeg: 0.45, intensity: 0.98 },
];

/**
 * Evaluates normalized VIIRS-style artificial city light intensity [0..1] at (lat, lng).
 * Combines regional urban radiance hubs + deterministic synthetic settlement filaments.
 */
export function sampleNightLightsIntensity(lat: number, lng: number): number {
  let envelope = 0;
  let coreBloom = 0;

  for (let i = 0; i < GLOBAL_URBAN_LIGHT_HUBS.length; i++) {
    const hub = GLOBAL_URBAN_LIGHT_HUBS[i];
    const dLat = lat - hub.lat;
    const dLng = lng - hub.lng;
    const distSq = dLat * dLat + dLng * dLng;
    const rSq = hub.radiusDeg * hub.radiusDeg;
    if (distSq < rSq * 3.8) {
      const falloff = Math.exp(-distSq / (0.28 * rSq));
      envelope = Math.max(envelope, hub.intensity * falloff);
      // Tight downtown core so city avenues and unlit blocks remain crisp even at low altitude
      const tightCore = Math.exp(-distSq / (0.008 * rSq));
      coreBloom = Math.max(coreBloom, hub.intensity * tightCore);
    }
  }

  if (envelope < 0.02 && Math.abs(lat) >= 62) {
    return 0;
  }

  // Orthogonal sector avenues + highway arterials + pinpoint block nodes for realistic VIIRS structure
  const gridNS = Math.pow(Math.max(0, Math.cos(lat * 280 + Math.sin(lng * 65) * 0.35)), 14);
  const gridEW = Math.pow(Math.max(0, Math.cos(lng * 260 + Math.cos(lat * 58) * 0.35)), 14);
  const arterialDiagonal = Math.pow(Math.max(0, Math.cos((lat * 1.15 - lng * 0.85) * 195)), 20);
  const blockCluster = Math.max(
    0,
    Math.sin(lat * 640 + lng * 210) * Math.cos(lng * 590 - lat * 180),
  );
  const pinpointDots = blockCluster > 0.58 ? Math.pow((blockCluster - 0.58) / 0.42, 1.4) : 0;

  const streetStructure = clamp(
    Math.max(gridNS, gridEW) * 0.88 + arterialDiagonal * 0.95 + pinpointDots * 0.92,
    0,
    1.15,
  );

  // Sparse rural highway network outside dense urban envelopes
  const ruralHighway = Math.abs(lat) < 62 ? arterialDiagonal * 0.22 + pinpointDots * 0.07 : 0;
  const urbanLit = envelope * (0.03 + 0.97 * streetStructure);
  const downtownLit = coreBloom * (0.86 + 0.14 * streetStructure);
  return clamp(Math.max(downtownLit, urbanLit, ruralHighway), 0, 1);
}

/**
 * Generates a transparent-background 256x256 Nighttime Lights composite tile canvas
 * to layer directly over the Cesium globe via ImageryLayer.
 */
export function renderNightLightsTileCanvas(z: number, x: number, y: number): HTMLCanvasElement {
  const size = 256;
  const grid = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = grid;
  sampleCanvas.height = grid;
  const sCtx = sampleCanvas.getContext('2d');
  if (!sCtx) return canvas;

  const imageData = sCtx.createImageData(grid, grid);
  const pxData = imageData.data;

  const n = Math.pow(2, z);
  const lng0 = (x / n) * 360 - 180;
  const lng1 = ((x + 1) / n) * 360 - 180;
  const lat0 = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const lat1 = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180) / Math.PI;
  const dLat = (lat1 - lat0) / grid;
  const dLng = (lng1 - lng0) / grid;

  let anyLit = false;
  let off = 0;
  for (let py = 0; py < grid; py++) {
    const lat = lat0 + (py + 0.5) * dLat;
    for (let px = 0; px < grid; px++) {
      const lng = lng0 + (px + 0.5) * dLng;
      const intensity = sampleNightLightsIntensity(lat, lng);
      if (intensity > 0.1) {
        anyLit = true;
        const shaped = Math.pow((intensity - 0.1) / 0.9, 1.35);
        const core = clamp((shaped - 0.45) / 0.55, 0, 1);
        pxData[off] = Math.round(240 + core * 15);
        pxData[off + 1] = Math.round(142 + shaped * 76 + core * 32);
        pxData[off + 2] = Math.round(24 + core * 150);
        pxData[off + 3] = Math.round(clamp(shaped * 235, 0, 240));
      } else {
        pxData[off] = 0;
        pxData[off + 1] = 0;
        pxData[off + 2] = 0;
        pxData[off + 3] = 0;
      }
      off += 4;
    }
  }

  if (!anyLit) {
    return canvas;
  }

  sCtx.putImageData(imageData, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sampleCanvas, 0, 0, size, size);
  return canvas;
}
