import type { WeatherMode } from './types';

export type HazeConditionLabel = 'Clear' | 'Misty' | 'Heavy Fog';
export type ShadowConditionLabel = 'Off' | 'Soft' | 'Balanced' | 'Sharp';

export interface AtmosphericScatteringUniforms {
  /** RGB sky zenith color [0..1] */
  zenithColor: [number, number, number];
  /** RGB horizon atmospheric band color [0..1] */
  horizonColor: [number, number, number];
  /** RGB Mie forward solar scatter tint [0..1] */
  sunGlowColor: [number, number, number];
  /** RGB terrain aerial-perspective haze tint [0..1] */
  hazeColor: [number, number, number];
  /** Screen-space sun position (x in [0..1], y in [-0.2..1.1]) */
  sunScreenPos: [number, number];
  /** Screen-space horizon line height [0..1] */
  horizonY: number;
  /** Overall twilight / golden-hour scattering intensity [0..1] */
  scatterStrength: number;
  /** Mie sun disk & aureole intensity [0..1] */
  sunGlowIntensity: number;
  /** Terrain aerial perspective haze strength [0..1] */
  aerialHazeStrength: number;
  /** Night star-tint / lunar ambient balance [0..1] */
  nightFactor: number;
  /** Normalized log camera height above terrain [0..1] (0 = surface, 1 = orbital) */
  altitudeFactor: number;
  /** Rayleigh horizon / orbital limb glow intensity [0..1] */
  limbGlowStrength: number;
  /** Scene exponential fog density tuned to AGL altitude, weather & haze slider */
  fogDensity: number;
}

export interface TerrainShadowParams {
  enabled: boolean;
  label: ShadowConditionLabel;
  /** Cesium ShadowMap darkness: smaller = deeper contrast, larger = softer shadows */
  darkness: number;
  /** Enables PCF soft shadow filtering when true; crisper hard shadow edges when false */
  softShadows: boolean;
  /** Directional sunlight relief contrast factor [0.7..1.35] */
  directionalBoost: number;
  /** Sun elevation above horizon in degrees [-68..+68] */
  sunElevationDeg: number;
  /** Dynamic shadow elongation multiplier (1.0 at high noon -> up to 2.4 during low twilight) */
  shadowLengthFactor: number;
}

export interface SolarLensFlareState {
  intensity: number; // 0..1
  xPct: number; // 0..100
  yPct: number; // 0..100
  warmTint: string;
  haloScale: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp01(t);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

export function getHazeConditionLabel(hazeDensity: number): HazeConditionLabel {
  const d = clamp01(hazeDensity);
  if (d <= 0.33) return 'Clear';
  if (d <= 0.66) return 'Misty';
  return 'Heavy Fog';
}

export function computeTerrainShadowParams(
  shadowIntensity: number,
  timeOfDayHours: number,
  weather: WeatherMode,
): TerrainShadowParams {
  const s = clamp01(shadowIntensity);
  const h = ((timeOfDayHours % 24) + 24) % 24;
  const sunElevDeg = Math.sin(((h - 6) / 24) * Math.PI * 2) * 68;
  // Low sun angles (twilight / golden hour) stretch shadows longer & soften edges
  const lowSunWeight = smoothstep(22.0, 2.0, sunElevDeg) * (1 - smoothstep(1.0, -10.0, sunElevDeg));
  const shadowLengthFactor = Number((1.0 + lowSunWeight * 1.4).toFixed(2));

  if (s <= 0.03) {
    return {
      enabled: false,
      label: 'Off',
      darkness: 0.92,
      softShadows: true,
      directionalBoost: 0.78,
      sunElevationDeg: Number(sunElevDeg.toFixed(1)),
      shadowLengthFactor,
    };
  }

  const nightSoftener = clamp01(smoothstep(2.0, -14.0, sunElevDeg)) * 0.25;
  const twilightSoftener = lowSunWeight * 0.16;
  const weatherSoftener = weather === 'storm' ? 0.22 : weather === 'rain' ? 0.12 : 0;

  // Higher shadowIntensity -> lower darkness value (darker/deeper shadows)
  const baseDarkness = 0.78 - s * 0.66;
  const darkness = Math.max(
    0.1,
    Math.min(0.92, baseDarkness + nightSoftener + twilightSoftener + weatherSoftener),
  );
  const softShadows = s < 0.72 || lowSunWeight > 0.45;
  const label: ShadowConditionLabel =
    s <= 0.38 ? 'Soft' : s < 0.72 ? 'Balanced' : 'Sharp';

  return {
    enabled: true,
    label,
    darkness: Number(darkness.toFixed(3)),
    softShadows,
    directionalBoost: Number((0.84 + s * 0.42).toFixed(3)),
    sunElevationDeg: Number(sunElevDeg.toFixed(1)),
    shadowLengthFactor,
  };
}

/**
 * Computes screen-space solar flare intensity & position when camera looks toward the sun,
 * blooming warmly during sunrise and sunset hours.
 */
export function computeSolarLensFlare(
  timeOfDayHours: number,
  weather: WeatherMode,
  cameraHeadingDeg: number,
  cameraPitchDeg: number,
  hazeDensity = 0.25,
): SolarLensFlareState {
  const h = ((timeOfDayHours % 24) + 24) % 24;
  const sunElevDeg = Math.sin(((h - 6) / 24) * Math.PI * 2) * 68;
  const sunAzimuthDeg = 90 + ((h - 6) / 12) * 180;

  if (sunElevDeg < -4) {
    return { intensity: 0, xPct: 50, yPct: 50, warmTint: '#fbbf24', haloScale: 1 };
  }

  const relAz = ((((sunAzimuthDeg - cameraHeadingDeg) % 360) + 540) % 360) - 180;
  // Camera pitch is typically negative when pitched down (-34 deg) or near 0 when level
  const viewElevationDeg = Math.max(-50, Math.min(60, cameraPitchDeg + 12));
  const relElev = sunElevDeg - viewElevationDeg;

  const azAlignment = clamp01(1 - Math.abs(relAz) / 44);
  const elevAlignment = clamp01(1 - Math.abs(relElev) / 36);
  const lookingAtSun = azAlignment * elevAlignment;

  // Sunrise & sunset produce stronger warm optical bloom
  const goldenBoost = 1 + smoothstep(26, 2, Math.abs(sunElevDeg)) * 0.65;
  const weatherAtten =
    weather === 'storm' ? 0.15 : weather === 'rain' ? 0.3 : weather === 'clouds' ? 0.55 : 1.0;
  const hazeAtten = clamp01(1 - hazeDensity * 0.55);

  const intensity = Number(
    clamp01(lookingAtSun * 0.85 * goldenBoost * weatherAtten * hazeAtten).toFixed(3),
  );

  const xPct = Number((50 + (relAz / 75) * 42).toFixed(1));
  const yPct = Number((50 - (relElev / 52) * 38).toFixed(1));
  const isWarm = sunElevDeg < 22;

  return {
    intensity,
    xPct: Math.max(6, Math.min(94, xPct)),
    yPct: Math.max(8, Math.min(88, yPct)),
    warmTint: isWarm ? '#fb923c' : '#fde68a',
    haloScale: Number((0.9 + intensity * 0.55).toFixed(2)),
  };
}

/**
 * Pure physically-inspired Rayleigh + Mie atmospheric scattering parameter model.
 * Computes zenith/horizon/solar/aerial-haze RGB gradients and altitude-reactive
 * Rayleigh limb scattering from time-of-day (0–24h), active weather, camera
 * orientation, camera height above terrain (AGL in meters), and user haze density.
 */
export function computeAtmosphericScatteringUniforms(
  timeOfDayHours: number,
  weather: WeatherMode,
  cameraPitchDeg = -34,
  cameraHeadingDeg = 0,
  cameraHeightAboveTerrainM = 5000,
  hazeDensity = 0.25,
): AtmosphericScatteringUniforms {
  const h = ((timeOfDayHours % 24) + 24) % 24;
  const sunElevDeg = Math.sin(((h - 6) / 24) * Math.PI * 2) * 68;

  // Phase weights
  const dawnWeight = smoothstep(4.5, 6.1, h) * (1 - smoothstep(6.8, 8.6, h));
  const sunsetWeight = smoothstep(16.2, 18.1, h) * (1 - smoothstep(18.6, 20.0, h));
  const duskWeight =
    smoothstep(18.3, 19.3, h) * (1 - smoothstep(19.8, 21.4, h)) +
    smoothstep(3.8, 4.9, h) * (1 - smoothstep(5.3, 6.2, h));
  const goldenWeight = clamp01(dawnWeight + sunsetWeight);
  const nightFactor = clamp01(smoothstep(2.0, -14.0, sunElevDeg));

  // Altitude-above-terrain curves for Rayleigh optical depth & orbital limb glow
  const aglM = Math.max(10, cameraHeightAboveTerrainM);
  const altitudeFactor = clamp01(Math.log10(Math.max(100, aglM) / 100) / 3.8);
  const lowToMidHaze = smoothstep(350, 14000, aglM);
  const orbitalFactor = smoothstep(25000, 260000, aglM);

  // User-controlled Rayleigh haze density [0..1] -> Clear (0..0.33), Misty (0.34..0.66), Heavy Fog (0.67..1.0)
  const clampedHaze = clamp01(hazeDensity);
  const hazeMultiplier = 0.35 + clampedHaze * 1.95; // 0.35x at 0, ~0.84x at 0.25, 2.3x at 1.0

  // Palette anchors (linearized sRGB 0..1)
  const middayZenith: [number, number, number] = [0.16, 0.38, 0.72];
  const middayHorizon: [number, number, number] = [0.58, 0.77, 0.94];
  const middayHaze: [number, number, number] = [0.46, 0.64, 0.84];

  const sunriseZenith: [number, number, number] = [0.16, 0.24, 0.48];
  const sunriseHorizon: [number, number, number] = [0.96, 0.56, 0.34];
  const sunriseHaze: [number, number, number] = [0.92, 0.58, 0.4];

  const sunsetZenith: [number, number, number] = [0.18, 0.16, 0.38];
  const sunsetHorizon: [number, number, number] = [0.98, 0.43, 0.22];
  const sunsetHaze: [number, number, number] = [0.94, 0.46, 0.26];

  const duskZenith: [number, number, number] = [0.06, 0.08, 0.2];
  const duskHorizon: [number, number, number] = [0.52, 0.24, 0.44];
  const duskHaze: [number, number, number] = [0.34, 0.2, 0.4];

  const nightZenith: [number, number, number] = [0.02, 0.035, 0.08];
  const nightHorizon: [number, number, number] = [0.06, 0.1, 0.2];
  const nightHaze: [number, number, number] = [0.05, 0.08, 0.16];

  let zenithColor = middayZenith;
  let horizonColor = middayHorizon;
  let hazeColor = middayHaze;

  if (dawnWeight > 0.01) {
    zenithColor = lerp3(zenithColor, sunriseZenith, dawnWeight);
    horizonColor = lerp3(horizonColor, sunriseHorizon, dawnWeight);
    hazeColor = lerp3(hazeColor, sunriseHaze, dawnWeight);
  }
  if (sunsetWeight > 0.01) {
    zenithColor = lerp3(zenithColor, sunsetZenith, sunsetWeight);
    horizonColor = lerp3(horizonColor, sunsetHorizon, sunsetWeight);
    hazeColor = lerp3(hazeColor, sunsetHaze, sunsetWeight);
  }
  if (duskWeight > 0.01) {
    zenithColor = lerp3(zenithColor, duskZenith, duskWeight * 0.92);
    horizonColor = lerp3(horizonColor, duskHorizon, duskWeight * 0.92);
    hazeColor = lerp3(hazeColor, duskHaze, duskWeight * 0.85);
  }
  if (nightFactor > 0.01) {
    zenithColor = lerp3(zenithColor, nightZenith, nightFactor * (1 - duskWeight * 0.5));
    horizonColor = lerp3(horizonColor, nightHorizon, nightFactor * (1 - duskWeight * 0.55));
    hazeColor = lerp3(hazeColor, nightHaze, nightFactor * 0.85);
  }

  // Heavy mist/fog desaturates & brightens daytime atmospheric scattering softly
  if (clampedHaze > 0.35) {
    const fogPale: [number, number, number] =
      nightFactor > 0.5 ? [0.1, 0.14, 0.22] : [0.68, 0.76, 0.84];
    const mistMix = smoothstep(0.35, 1.0, clampedHaze) * 0.42;
    horizonColor = lerp3(horizonColor, fogPale, mistMix);
    hazeColor = lerp3(hazeColor, fogPale, mistMix * 1.1);
  }

  if (orbitalFactor > 0.01) {
    const spaceZenith: [number, number, number] = [0.015, 0.03, 0.075];
    zenithColor = lerp3(zenithColor, spaceZenith, orbitalFactor * 0.72);
    hazeColor = lerp3(hazeColor, [0.32, 0.62, 0.95], orbitalFactor * (1 - nightFactor) * 0.35);
  }

  if (weather === 'storm' || weather === 'rain') {
    const stormMix = weather === 'storm' ? 0.55 : 0.34;
    const overcastTone: [number, number, number] =
      nightFactor > 0.5 ? [0.05, 0.07, 0.12] : [0.28, 0.35, 0.44];
    zenithColor = lerp3(zenithColor, overcastTone, stormMix);
    horizonColor = lerp3(horizonColor, overcastTone, stormMix * 0.78);
    hazeColor = lerp3(hazeColor, overcastTone, stormMix * 0.68);
  }

  const sunGlowColor: [number, number, number] =
    sunsetWeight > dawnWeight
      ? [1.0, 0.54, 0.24]
      : dawnWeight > 0.05
        ? [1.0, 0.72, 0.42]
        : duskWeight > 0.05
          ? [0.82, 0.42, 0.58]
          : [1.0, 0.95, 0.84];

  const pitchNorm = clamp01((cameraPitchDeg + 65) / 65);
  const horizonY = clamp01(0.44 + (pitchNorm - 0.5) * 0.36);

  const sunAzimuthDeg = 90 + ((h - 6) / 12) * 180;
  const relAz = ((((sunAzimuthDeg - cameraHeadingDeg) % 360) + 540) % 360) - 180;
  const sunX = clamp01(0.5 + (relAz / 110) * 0.45);
  const sunY = clamp01(horizonY + (sunElevDeg / 75) * 0.42);

  const weatherHazeBoost =
    weather === 'storm' ? 0.2 : weather === 'rain' ? 0.13 : weather === 'clouds' ? 0.06 : 0;

  const baseAerialHaze =
    0.05 +
    lowToMidHaze * 0.16 +
    orbitalFactor * 0.14 +
    goldenWeight * 0.18 +
    duskWeight * 0.14 +
    weatherHazeBoost;

  const aerialHazeStrength = clamp01(baseAerialHaze * hazeMultiplier + clampedHaze * 0.24);

  const limbGlowStrength = clamp01(
    (0.14 + lowToMidHaze * 0.2 + orbitalFactor * 0.52 + goldenWeight * 0.18 + clampedHaze * 0.18) *
      (1 - nightFactor * 0.62),
  );

  const baseFog = 0.00008 + lowToMidHaze * 0.0001;
  const weatherFog =
    weather === 'storm' ? 0.00016 : weather === 'rain' ? 0.00011 : weather === 'clouds' ? 0.00004 : 0;
  const fogDensity =
    (baseFog + weatherFog) * (0.4 + clampedHaze * 1.85) * (1 - orbitalFactor * 0.72);

  return {
    zenithColor,
    horizonColor,
    sunGlowColor,
    hazeColor,
    sunScreenPos: [sunX, sunY],
    horizonY,
    scatterStrength: clamp01(
      0.45 + goldenWeight * 0.48 + duskWeight * 0.38 + nightFactor * 0.22 + orbitalFactor * 0.12,
    ),
    sunGlowIntensity: clamp01(
      (goldenWeight * 0.92 + duskWeight * 0.38 + (1 - nightFactor) * 0.28) *
        (weather === 'storm' ? 0.35 : weather === 'rain' ? 0.55 : 1.0) *
        (1 - clampedHaze * 0.35),
    ),
    aerialHazeStrength,
    nightFactor,
    altitudeFactor,
    limbGlowStrength,
    fogDensity: Number(fogDensity.toFixed(6)),
  };
}
