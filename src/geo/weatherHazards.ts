import { clamp, haversineMeters, normalizeAngleDeg } from './geodesy';
import { computeGForceComponents } from './gForceMath';
import { TERRAIN_FEATURES } from './terrainFeatures';
import type { TrackedVehicle, WeatherMode } from './types';

export interface EnvironmentalHazardSample {
  turbulenceIntensity: number; // 0..1
  gustCrosswindKnots: number;
  windDirectionDeg: number; // 0..359
  windSpeedKnots: number;
  rollBumpDeg: number;
  yawBumpDeg: number;
  downdraftFpm: number;
  windshearAlert: 'none' | 'windshear' | 'microburst';
  microburstActive: boolean;
  fogVisibilityM: number;
  ifrRestricted: boolean;
  icingLevel: number; // 0..1
  outsideAirTempC: number;
  sensorEffectiveness: number; // 0.35..1.0
}

const PEAK_FEATURES = TERRAIN_FEATURES.filter((f) => f.category === 'peak');

/**
 * Evaluates localized weather turbulence, crosswind gusts, wind direction/speed,
 * mountain peak downdrafts, low-visibility IFR fog restrictions, and high-altitude airframe icing.
 */
export function evaluateWeatherHazards(
  lat: number,
  lng: number,
  altitudeM: number,
  aglM: number,
  weather: WeatherMode,
  hazeDensity: number,
  simTimeSec: number,
  stabilitySkillLevel = 0,
  prevIcingLevel = 0,
  dtSec = 0.1,
): EnvironmentalHazardSample {
  const weatherBaseTurb =
    weather === 'storm'
      ? 0.85
      : weather === 'rain'
        ? 0.48
        : weather === 'snow'
          ? 0.42
          : weather === 'clouds'
            ? 0.24
            : 0.05;

  // Check proximity to rugged alpine peaks for localized mountain downdrafts & rotor turbulence
  let peakSeverity = 0;
  for (const peak of PEAK_FEATURES) {
    const dist = haversineMeters(lat, lng, peak.lat, peak.lng);
    if (dist < 14000) {
      const proximity = 1 - dist / 14000;
      const altProximity = aglM < 1800 ? 1 - Math.max(0, aglM - 300) / 1500 : 0.2;
      peakSeverity = Math.max(peakSeverity, proximity * clamp(altProximity, 0.2, 1));
    }
  }

  // High terrain altitude (> 1,350m) adds ridge-wave downdraft potential
  const ridgeFactor = altitudeM > 1350 ? clamp((altitudeM - 1350) / 1800, 0, 0.75) : 0;
  const wavePhase = Math.sin(simTimeSec * 0.85 + lat * 240 + lng * 180);
  const downdraftTrigger = clamp(peakSeverity * 0.85 + ridgeFactor * 0.45, 0, 1);

  // Advanced Stability skill dampens gust & turbulence disturbance by 18% per level
  const damping = clamp(1 - stabilitySkillLevel * 0.18, 0.4, 1);

  // Localized convective microburst shaft inside storm/mountain cells
  const microburstCellPhase = Math.sin(simTimeSec * 0.42 + lat * 320 + lng * 290);
  const stormMicroburst =
    weather === 'storm' && aglM > 25 && aglM < 3400 && microburstCellPhase > 0.38;
  const microburstBoost = stormMicroburst ? Math.round((360 + microburstCellPhase * 420) * damping) : 0;

  const baseDowndraft =
    downdraftTrigger > 0.22 && wavePhase > -0.2
      ? -Math.round((160 + downdraftTrigger * 460 + (weather === 'storm' ? 180 : 0)) * damping)
      : 0;
  const downdraftFpm = baseDowndraft - microburstBoost;

  const turbulenceIntensity = clamp(
    (weatherBaseTurb + peakSeverity * 0.35) * damping,
    0,
    1,
  );

  const gustWave =
    Math.sin(simTimeSec * 1.9 + lng * 90) * 0.65 +
    Math.cos(simTimeSec * 3.1 + lat * 110) * 0.35;
  const maxGustKnots =
    weather === 'storm'
      ? 34
      : weather === 'rain'
        ? 20
        : weather === 'snow'
          ? 16
          : weather === 'clouds'
            ? 10
            : 4;
  const gustCrosswindKnots = Number(((maxGustKnots + peakSeverity * 12) * gustWave * damping).toFixed(1));

  // Dynamic wind direction & sustained speed
  const windDirectionDeg = Math.round(
    normalizeAngleDeg(238 + Math.sin(simTimeSec * 0.14 + lat * 10) * 28 + Math.cos(lng * 6) * 16),
  );
  const baseWindKt =
    weather === 'storm'
      ? 34
      : weather === 'rain'
        ? 22
        : weather === 'snow'
          ? 19
          : weather === 'clouds'
            ? 14
            : 8;
  const windSpeedKnots = Math.round(
    clamp(baseWindKt + ridgeFactor * 14 + Math.abs(gustWave) * 7, 3, 68),
  );

  const rollBumpDeg = Number((gustWave * turbulenceIntensity * 5.2).toFixed(2));
  const yawBumpDeg = Number((Math.sin(simTimeSec * 2.4) * turbulenceIntensity * 2.4).toFixed(2));

  // Fog visibility model combining hazeDensity slider, weather, and cloud deck altitude
  const weatherFog =
    weather === 'storm' ? 0.52 : weather === 'rain' ? 0.35 : weather === 'snow' ? 0.42 : weather === 'clouds' ? 0.22 : 0.0;
  const combinedFog = clamp(hazeDensity * 0.78 + weatherFog, 0, 1.35);
  const fogVisibilityM = Math.round(clamp(16000 * Math.exp(-combinedFog * 2.65), 140, 16000));
  const ifrRestricted = fogVisibilityM < 1350;

  // Standard atmospheric lapse rate (~6.5°C per 1,000m) + storm/snow thermal offset
  const weatherTempOffsetC = weather === 'snow' ? -7 : weather === 'storm' ? -2.5 : 0;
  const outsideAirTempC = Number(
    clamp(15 - altitudeM * 0.0065 + weatherTempOffsetC, -48, 38).toFixed(1),
  );

  // High-altitude airframe icing when flying inside cloud/precip layers at freezing temperatures (<= 0°C)
  const inCloudMoisture = weather !== 'clear' && altitudeM >= 2100;
  const freezingDepth = outsideAirTempC <= 0 ? clamp((-outsideAirTempC + 1.5) / 10, 0.25, 1) : 0;
  const weatherMoistureMult =
    weather === 'snow' || weather === 'storm'
      ? 1.0
      : weather === 'rain'
        ? 0.85
        : weather === 'clouds'
          ? 0.72
          : 0;
  const freezingMoisture = inCloudMoisture && outsideAirTempC <= 0 ? freezingDepth * weatherMoistureMult : 0;
  const icingTarget = freezingMoisture;
  const icingRate = freezingMoisture > 0 ? 0.22 : 0.32;
  const icingLevel = Number(
    clamp(prevIcingLevel + (icingTarget - prevIcingLevel) * Math.min(1, dtSec * icingRate), 0, 1).toFixed(2),
  );
  // Icing coats pitot tubes, static ports, and optical/radar sensors, degrading sensor accuracy
  const sensorEffectiveness = Number(clamp(1 - icingLevel * 0.55, 0.35, 1).toFixed(2));

  const windshearStatus = evaluateMicroburstWindshear(
    downdraftFpm,
    gustCrosswindKnots,
    turbulenceIntensity,
    aglM,
    weather,
  );

  return {
    turbulenceIntensity: Number(turbulenceIntensity.toFixed(2)),
    gustCrosswindKnots,
    windDirectionDeg,
    windSpeedKnots,
    rollBumpDeg,
    yawBumpDeg,
    downdraftFpm,
    windshearAlert: windshearStatus.alert,
    microburstActive: windshearStatus.microburstActive,
    fogVisibilityM,
    ifrRestricted,
    icingLevel,
    outsideAirTempC,
    sensorEffectiveness,
  };
}

/**
 * Classifies reactive Wind Shear & Microburst hazard severity from sink shaft FPM and crosswind shear.
 */
export function evaluateMicroburstWindshear(
  downdraftFpm: number,
  gustCrosswindKnots: number,
  turbulenceIntensity: number,
  aglM: number,
  weather: WeatherMode = 'clear',
): {
  alert: 'none' | 'windshear' | 'microburst';
  microburstActive: boolean;
  recommendedAction: string | null;
} {
  if (
    downdraftFpm <= -580 ||
    (weather === 'storm' && downdraftFpm <= -420 && Math.abs(gustCrosswindKnots) >= 22 && aglM < 3600)
  ) {
    return {
      alert: 'microburst',
      microburstActive: true,
      recommendedAction: 'MAX THRUST · PITCH +15° · GO AROUND',
    };
  }
  if (
    downdraftFpm <= -310 ||
    Math.abs(gustCrosswindKnots) >= 20 ||
    (turbulenceIntensity >= 0.72 && Math.abs(gustCrosswindKnots) >= 15)
  ) {
    return {
      alert: 'windshear',
      microburstActive: false,
      recommendedAction: 'ADD POWER · MAINTAIN AIRSPEED',
    };
  }
  return {
    alert: 'none',
    microburstActive: false,
    recommendedAction: null,
  };
}

/**
 * Computes instantaneous G-load from roll bank, vertical climb/pull, and speed,
 * plus air-density-coupled engine temperature evolution and fuel/battery burn.
 */
export function stepVehicleSystems(
  v: TrackedVehicle,
  dt: number,
  turnRateDegPerSec: number,
  fuelEfficiencyLevel = 0,
  enhancedHudLevel = 0,
  pitchRateDegPerSec = 0,
): {
  fuelPct: number;
  engineTempC: number;
  engineFailed: boolean;
  gForce: number;
  verticalG: number;
  lateralG: number;
} {
  const speedRatio =
    v.type === 'car' || v.type === 'bike'
      ? v.speedKmh / 160
      : v.type === 'boat'
        ? v.speedKnots / 35
        : v.type === 'fighter'
          ? v.speedKnots / 480
          : v.type === 'balloon'
            ? v.speedKnots / 45
            : v.speedKnots / 220;

  const gComponents = computeGForceComponents(v, turnRateDegPerSec, pitchRateDegPerSec, dt);
  const maxAllowedG = v.type === 'fighter' ? 9.5 : 5.8;
  const gForce = Number(clamp(gComponents.totalG, 0.5, maxAllowedG).toFixed(2));
  const verticalG = gComponents.verticalG;
  const lateralG = gComponents.lateralG;

  // Fuel / Battery drain scales with throttle & speed; Fuel Efficiency saves 15% per level
  const efficiencyMult = clamp(1 - fuelEfficiencyLevel * 0.15, 0.5, 1);
  const baseDrainPerSec =
    v.type === 'fighter'
      ? 0.36
      : v.type === 'aeroplane'
        ? 0.24
        : v.type === 'helicopter'
          ? 0.30
          : v.type === 'boat'
            ? 0.26
            : v.type === 'balloon'
              ? 0.12
              : 0.20;
  const afterburnerMult = v.type === 'fighter' && v.afterburnerActive ? 1.65 : 1.0;
  const throttleFactor = (0.2 + (v.throttle / 100) * 1.15) * afterburnerMult;
  const drain = v.engineFailed ? 0.02 : baseDrainPerSec * throttleFactor * efficiencyMult * dt;
  const fuelPct = Number(clamp(v.fuelPct - drain, 0, 100).toFixed(2));

  // Engine Temperature: rises under high throttle + thin high-altitude air (less cooling)
  const airDensity = Math.exp(-Math.max(0, v.altitudeM) / 8500);
  const rotorWashCooling = v.type === 'helicopter' ? 0.3 : 0;
  const coolingEfficiency = clamp(
    0.5 + airDensity * 0.52 + clamp(speedRatio, 0, 1) * 0.22 + rotorWashCooling,
    0.42,
    1.28,
  );
  const heatInput = (v.throttle / 100) * (v.afterburnerActive ? 29 : 23) * (1 - fuelEfficiencyLevel * 0.08);
  const coolingRate = (15 + (v.engineFailed ? 6 : 0)) * coolingEfficiency;
  const ambientTempC = Math.max(8, 28 - v.altitudeM * 0.004);
  const targetEquilibriumTemp =
    fuelPct <= 0.05 || v.engineFailed
      ? ambientTempC + 18
      : ambientTempC + 35 + (heatInput / coolingRate) * 23;

  const tempRate = v.throttle > 90 ? 1.8 : 1.3;
  const nextTemp = v.engineTempC + (targetEquilibriumTemp - v.engineTempC) * Math.min(1, dt * tempRate * 0.2);
  const engineTempC = Number(clamp(nextTemp, 25, 128).toFixed(1));

  // Overheat failure threshold (higher HUD/thermal margin at Enhanced HUD levels)
  const failThreshold = 115 + enhancedHudLevel * 2;
  let engineFailed = v.engineFailed;
  if (fuelPct <= 0.05 || engineTempC >= failThreshold) {
    engineFailed = true;
  } else if (engineFailed && fuelPct > 1 && engineTempC < 82) {
    engineFailed = false;
  }

  return {
    fuelPct,
    engineTempC,
    engineFailed,
    gForce,
    verticalG,
    lateralG,
  };
}

export type TurbulenceSeverityLevel = 'SMOOTH' | 'LIGHT' | 'MODERATE' | 'SEVERE';

export interface TurbulenceHudState {
  pct: number;
  level: TurbulenceSeverityLevel;
  shearKnots: number;
  downdraftFpm: number;
  barsActive: number; // 1..5
  mountainPocketAlert: boolean;
  pocketLabel: string;
}

/**
 * Computes structured wind shear & atmospheric turbulence readout for the Pilot HUD,
 * flagging rough rotor/shear pockets near mountainous high-relief terrain.
 */
export function computeTurbulenceHudState(
  turbulenceIntensity: number,
  gustCrosswindKnots: number,
  downdraftFpm: number,
  altitudeM: number,
  aglM: number,
): TurbulenceHudState {
  const groundElevM = Math.max(0, altitudeM - aglM);
  const shearKnots = Math.round(
    Math.hypot(Math.abs(gustCrosswindKnots), Math.abs(downdraftFpm) / 95),
  );
  const effectiveIntensity = clamp(
    Math.max(turbulenceIntensity, shearKnots / 36),
    0,
    1,
  );
  const pct = Math.round(effectiveIntensity * 100);

  let level: TurbulenceSeverityLevel = 'SMOOTH';
  if (pct >= 68 || Math.abs(downdraftFpm) >= 420) {
    level = 'SEVERE';
  } else if (pct >= 38 || shearKnots >= 14 || Math.abs(downdraftFpm) >= 200) {
    level = 'MODERATE';
  } else if (pct >= 14 || shearKnots >= 6) {
    level = 'LIGHT';
  }

  const nearMountainTerrain = groundElevM >= 850 && aglM <= 2400;
  const mountainPocketAlert =
    nearMountainTerrain &&
    (level === 'MODERATE' ||
      level === 'SEVERE' ||
      downdraftFpm <= -180 ||
      Math.abs(gustCrosswindKnots) >= 12);

  const pocketLabel = mountainPocketAlert
    ? downdraftFpm <= -240
      ? 'MTN DOWNDRAFT POCKET'
      : 'MTN WIND SHEAR POCKET'
    : level === 'SEVERE'
      ? 'SEVERE WIND SHEAR'
      : level === 'MODERATE'
        ? 'MODERATE CHOP'
        : level === 'LIGHT'
          ? 'LIGHT TURBULENCE'
          : 'SMOOTH AIR';

  const barsActive = clamp(Math.max(1, Math.ceil((pct / 100) * 5)), 1, 5);

  return {
    pct,
    level,
    shearKnots,
    downdraftFpm: Math.round(downdraftFpm),
    barsActive,
    mountainPocketAlert,
    pocketLabel,
  };
}

