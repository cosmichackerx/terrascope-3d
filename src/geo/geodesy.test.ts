import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBearingDeg,
  computeScaleBarMeters,
  decodeTerrariumElevation,
  destinationPoint,
  formatBytes,
  formatDMS,
  getTilesForBounds,
  haversineMeters,
  parseCoordinateQuery,
} from './geodesy';
import {
  createInitialFleet,
  DEFAULT_PILOT_INPUT,
  recoverCrashedVehicle,
  stepAutonomousVehicle,
  stepInterpolatedVehiclePose,
  stepPilotedVehicle,
  toggleLandingGear,
} from './fleet';
import { searchLocations } from './regions';
import {
  clampToWaterBody,
  computeSolarLighting,
  computeWaveHydrodynamics,
  formatTimeOfDay,
  isPointInPolygon,
  snapToNearestRoad,
  WATER_POLYGONS,
} from './waterAndRoads';
import {
  computeFeatureLabelVisibility,
  countVisibleFeaturesByCategory,
  formatTerrainFeatureLabel,
  TERRAIN_FEATURES,
} from './terrainFeatures';
import {
  computeAtmosphericScatteringUniforms,
  computeSolarLensFlare,
  computeTerrainShadowParams,
  getHazeConditionLabel,
} from './atmosphereMath';
import {
  computeAmbientSoundtrackParams,
  computePilotWindAudioParams,
  computeVehicleGearRpm,
} from './pilotAudioMath';
import {
  createBookmarkFromCamera,
  createBookmarkFromVehicle,
  DEFAULT_BOOKMARKS,
  loadBookmarks,
  removeBookmark,
  saveBookmarks,
  upsertBookmark,
} from './bookmarks';
import { mapGyroToPilotInput, mergePilotInputs } from './gyroscope';
import {
  computeArtificialHorizonGeometry,
  computeThrottleLeverState,
} from './instrumentHorizonMath';
import {
  classifyGForceState,
  computeGForceComponents,
  resolveVehicleGForceReading,
} from './gForceMath';
import {
  computeWaypointPathStats,
  computeWaypointTargetAltM,
  createWaypointMarkerSvg,
  formatEtaSeconds,
} from './waypoints';
import {
  computePilotTacticalRadarEntities,
  projectRelativeToVehicle,
} from './minimapMath';
import { formatCockpitDrumValue, tokenizeTickerValue } from './tickerMath';
import {
  formatAtcSpeechText,
  selectCockpitVoice,
  shouldPreemptOrDeferSpeech,
} from './cockpitSpeech';
import {
  chooseGraticuleStepDeg,
  computeMiniMapSpanDeg,
  elevationToHypsometricRgb,
  projectLatLngToMiniMap,
  unprojectMiniMapToLatLng,
} from './miniMapCanvasMath';
import { computeRealTimeSolarPosition, stepTimelapseHours } from './solarPosition';
import {
  analyzeTacticalTerrain,
  classifySlopeDegrees,
  computeSlopeAtPoint,
} from './tacticalAnalysis';
import {
  createMissileGlbBytes,
  createVehicleGlbBytes,
  formatVehicleFloatingLabel,
} from './vehicleModels';
import {
  computeTurbulenceHudState,
  evaluateMicroburstWindshear,
  evaluateWeatherHazards,
  stepVehicleSystems,
} from './weatherHazards';
import {
  buildMissionExportFilename,
  buildPilotMissionExport,
  serializeMissionExportJson,
} from './missionExport';
import {
  deployCountermeasureFlares,
  evaluateAirspaceSafety,
  RESTRICTED_ZONES,
  stepRestrictedZoneInterceptors,
} from './restrictedZones';
import {
  awardFlightProgress,
  computeLandingPrecisionScore,
  DEFAULT_PROFICIENCY_STATE,
  recordLandingEvent,
  upgradePilotSkill,
} from './proficiency';
import { BlackboxRecorder } from './blackbox';
import {
  computeAirportSceneryGeometry,
  computeRunwayFixturesGeometry,
  computeRunwayLightPoints,
  computeRunwaySurfaceGeometry,
  createTaxiwaySignSvgDataUrl,
  findNearestAirport,
  getIlsCapabilityRank,
  getRunwayEndLabels,
  resolveAirportRunwayEnd,
  sortAirportsForPicker,
} from './airports';
import {
  APPROACH_WEATHER_PRESETS,
  buildApproachWeatherPatch,
  computeApproachCorridorHoops,
  computeApproachFinalPreset,
  computeGlideSlopeChartMetrics,
  computeHoopPulseGlow,
  computeTouchdownMapCoords,
  evaluateRunwayTouchdown,
  getBestLandingByAirport,
  isStabilizedIlsApproach,
  sampleApproachTracePoint,
} from './runwayLanding';
import {
  applyImageryTileSeamFeather,
  computeCloseRangeImageryPolish,
  computeTileEdgeLumaStats,
} from './terrainBlending';
import { generateAtcMessage } from './atcRadio';
import { evaluateAircraftStall, stepLandingGear } from './aircraftSystems';
import http from 'node:http';
import { COPILOT_SNIPPETS, pickCopilotSnippet } from './safetyAudio';
import {
  computeStereoEyeOffset,
  computeVrTerrainLodProfile,
  extractHeadTrackingAngles,
} from './webxr';
import { buildSessionShareUrl, normalizeSessionCode } from './multiplayerClient';
import { handleWebSocketUpgrade } from '../server/rfc6455';
import { MultiplayerHub } from '../server/multiplayerHub';
import {
  HUD_THEME_LIST,
  NVG_EFIS_PALETTE,
  resolveEffectiveHudPalette,
  resolveHudPalette,
} from './hudThemes';
import { getVariantsForVehicleType, getVariantSpec } from './vehicleVariants';
import {
  computeApproachGuidance,
  computeAutopilotCommands,
  computeIlsGuidance,
  createDefaultAutopilot,
  cycleFlapSetting,
  evaluateVehicleDamage,
} from './flightControlSystems';
import { evaluateTcasConflicts } from './tcas';
import { computeEgpwsProfile } from './egpws';
import {
  createWindParticlePool,
  getWindParticleTrailEndpoint,
  packWindStreamRibbonVertices,
  packWindVortexGpuSeedVertices,
  resolveWindAltitudeBandSpec,
  stepWindParticlePool,
  WIND_FLOATS_PER_FILAMENT,
  WIND_FLOATS_PER_QUAD,
  WIND_GPU_SEED_FLOATS_PER_FILAMENT,
  WIND_GPU_SEED_FLOATS_PER_VERTEX,
  writeWindParticleTrailEndpoint,
} from './windParticles';
import {
  MAX_PRECIP_GPU_PARTICLES,
  packPrecipitationSeedVertices,
  PRECIP_FLOATS_PER_QUAD,
  PRECIP_FLOATS_PER_VERTEX,
} from './precipitationGpu';
import {
  CONTRAIL_FLOATS_PER_VERTEX,
  MAX_CONTRAIL_INDICES,
  MAX_CONTRAIL_VERTICES,
  packContrailVortexSamples,
} from './contrailGpu';
import {
  computeInstrumentNeonStatus,
  computeMechanicalShutterState,
  computeWeatherWindVisuals,
  stepInstrumentSpring,
  unwrapCompassHeadingDeg,
} from './instrumentDynamics';
import {
  applySpectralFilterRgb,
  getImageryFilterSpec,
  IMAGERY_FILTER_OPTIONS,
  sampleNightLightsIntensity,
} from './imageryFilters';
import {
  evaluateMissionProgress,
  MISSION_CATALOG,
  startMissionState,
  triggerMissionCargoDrop,
} from './missions';
import {
  applyProcedurePresetToWaypoints,
  buildWaypointsFromPreset,
  computeFlightPlanMetrics,
  exportFlightPlanToGpx,
  exportFlightPlanToKml,
  getScenicFlightPlanById,
  parseRouteXmlToWaypoints,
  SCENIC_FLIGHT_PLAN_PRESETS,
} from './flightPlan';
import {
  buildSmoothedTrailNodes,
  MAX_TRAIL_BREADCRUMB_QUADS,
  MAX_TRAIL_RIBBON_INDICES,
  MAX_TRAIL_RIBBON_VERTICES,
  packVehicleTrailBuffers,
  parseHexColorRgb,
  TRAIL_BREADCRUMB_FLOATS_PER_VERTEX,
  TRAIL_RIBBON_FLOATS_PER_VERTEX,
} from './vehicleTrails';
import { formatMetarString, mapWmoCodeToWeatherMode } from './liveWeather';
import { applyAxisDeadzone, mergeGamepadIntoPilotInput } from './gamepad';
import {
  classifyPerfStatus,
  computeDynamicFrustumNearM,
  computeFlightAdaptiveSse,
  computeRenderEngineDirectives,
  computeRequestRenderSettings,
  computeTerrainLodSettings,
  createInitialQualityProfile,
  ElevationLruCache,
  quantizeTerrainCacheKey,
  shouldUseFullAtmosphereStage,
  stepAdaptiveQuality,
  stepSmoothedTerrainClearance,
} from './adaptiveQuality';
import { WORLD_AIRPORTS } from './airports';
import { PAINT_FINISH_PRESETS } from './vehicleVariants';
import {
  bilinearSampleTerrariumRgba,
  decodeTerrariumPixel,
  TERRAIN_HEIGHTMAP_SIZE,
  upscaleParentHeightmapSubquadrant,
} from './terrainBlending';
import {
  buildMissionElevationProfile,
  classifyMissionGrade,
  downsampleDebriefSamples,
  scoreMissionRun,
} from './missionScoring';
import {
  evaluateConsolidatedPilotAlerts,
  getHudDensityConfig,
} from './hudDensity';
import {
  computeLandmarkWorldParts,
  LANDMARK_STRUCTURES,
} from './landmarkStructures';
import {
  appendCameraGateToDraft,
  createDefaultCustomMissionDraft,
  estimateMissionParTimeSec,
  validateAndBuildCustomMission,
} from './customMissions';

test('formatDMS formats northern/eastern and southern/western coordinates accurately', () => {
  const latStr = formatDMS(33.744, true);
  const lngStr = formatDMS(73.058, false);
  assert.match(latStr, /^33°44'38\.40"N$/);
  assert.match(lngStr, /^73°03'28\.80"E$/);

  const westStr = formatDMS(-122.4783, false);
  assert.ok(westStr.endsWith('W'));
});

test('decodeTerrariumElevation matches AWS Terrarium elevation spec', () => {
  assert.equal(decodeTerrariumElevation(128, 0, 0), 0);
  assert.equal(decodeTerrariumElevation(131, 232, 0), 1000);
});

test('geodesic distance, bearing, and destination round-trip accurately', () => {
  const startLat = 33.74;
  const startLng = 73.05;
  const dest = destinationPoint(startLat, startLng, 90, 5000);
  const dist = haversineMeters(startLat, startLng, dest.lat, dest.lng);
  const bearing = computeBearingDeg(startLat, startLng, dest.lat, dest.lng);
  assert.ok(Math.abs(dist - 5000) < 5, `expected ~5000m, got ${dist}`);
  assert.ok(Math.abs(bearing - 90) < 0.2, `expected ~90deg, got ${bearing}`);
});

test('getTilesForBounds generates bounded tile coordinates across zoom levels', () => {
  const tiles = getTilesForBounds(73.0, 33.68, 73.15, 33.78, 10, 12, 64);
  assert.ok(tiles.length > 0 && tiles.length <= 64);
  assert.ok(tiles.every((t) => t.z >= 10 && t.z <= 12 && t.x >= 0 && t.y >= 0));
});

test('parseCoordinateQuery parses valid lat,lng and rejects invalid input', () => {
  assert.deepEqual(parseCoordinateQuery('33.744, 73.058'), { lat: 33.744, lng: 73.058 });
  assert.equal(parseCoordinateQuery('95.0, 73.0'), null);
  assert.equal(parseCoordinateQuery('Islamabad'), null);
});

test('scale bar and byte formatters produce clean human units', () => {
  assert.equal(computeScaleBarMeters(10000), 2000);
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(1024 * 1024 * 2.5), '2.50 MB');
});

test('boat containment keeps boats strictly inside real water polygons', () => {
  const rawal = WATER_POLYGONS.find((w) => w.id === 'rawal-lake')!;
  // Center of Rawal Lake is inside water
  assert.equal(isPointInPolygon(73.126, 33.704, rawal.polygon), true);
  // Mountain ridge north of Islamabad is outside water
  assert.equal(isPointInPolygon(73.05, 33.76, rawal.polygon), false);

  // Attempting to move boat onto dry mountain land clamps strictly back into Rawal Lake
  const clamped = clampToWaterBody(33.76, 73.05, 'islamabad');
  assert.equal(clamped.hitShoreline, true);
  assert.equal(isPointInPolygon(clamped.lng, clamped.lat, rawal.polygon), true);
  assert.equal(clamped.water.id, 'rawal-lake');
});

test('hydrodynamic wave physics intensify in storm weather vs clear calm water', () => {
  const calm = computeWaveHydrodynamics('clear', 2.0, 18, 90);
  const storm = computeWaveHydrodynamics('storm', 2.0, 18, 90);
  assert.ok(storm.waveHeightM > calm.waveHeightM * 4);
});

test('snapToNearestRoad keeps cars and bikes aligned to paved Islamabad road corridors', () => {
  const snapped = snapToNearestRoad(33.719, 73.052, 45, 2.0, 'islamabad');
  assert.ok(snapped.roadName.includes('Jinnah') || snapped.roadName.includes('Daman'));
  const distFromCenter = haversineMeters(33.719, 73.052, snapped.lat, snapped.lng);
  assert.ok(distFromCenter < 350);
});

test('computeSolarLighting transitions accurately between night, dawn, midday, and sunset', () => {
  assert.equal(computeSolarLighting(2.0).phaseLabel, 'Night');
  assert.equal(computeSolarLighting(6.0).phaseLabel, 'Dawn');
  assert.equal(computeSolarLighting(12.5).phaseLabel, 'Midday');
  assert.equal(computeSolarLighting(18.2).phaseLabel, 'Sunset');
  assert.equal(formatTimeOfDay(18.25), '18:15');
});

test('autonomous fleet includes all 5 vehicle types and advances smoothly', () => {
  const fleet = createInitialFleet();
  assert.ok(fleet.some((v) => v.type === 'bike'));
  assert.ok(fleet.some((v) => v.type === 'car'));
  assert.ok(fleet.some((v) => v.type === 'boat'));
  assert.ok(fleet.some((v) => v.type === 'helicopter'));
  assert.ok(fleet.some((v) => v.type === 'aeroplane'));

  const plane = fleet.find((v) => v.type === 'aeroplane')!;
  const stepped = stepAutonomousVehicle(plane, 2.0, 600);
  const moved = haversineMeters(plane.lat, plane.lng, stepped.lat, stepped.lng);
  assert.ok(moved > 100);
});

test('piloted vehicle physics work authentically for aeroplane, helicopter, boat, car, and bike', () => {
  const fleet = createInitialFleet();
  const plane = fleet.find((v) => v.type === 'aeroplane')!;
  const heli = fleet.find((v) => v.type === 'helicopter')!;
  const boat = fleet.find((v) => v.type === 'boat')!;
  const car = fleet.find((v) => v.type === 'car')!;
  const bike = fleet.find((v) => v.type === 'bike')!;

  // Aeroplane climbs and banks right
  let p = plane;
  for (let i = 0; i < 10; i++) {
    p = stepPilotedVehicle(p, { ...DEFAULT_PILOT_INPUT, pitchUp: true, turnRight: true }, 0.1, 600);
  }
  assert.ok(p.pitchDeg > 5 && p.altitudeM > plane.altitudeM);

  // Helicopter ascends and hovers
  let h = heli;
  for (let i = 0; i < 10; i++) {
    h = stepPilotedVehicle(h, { ...DEFAULT_PILOT_INPUT, ascend: true, hoverLock: true }, 0.1, 600);
  }
  assert.ok(h.altitudeM > heli.altitudeM && h.speedKnots < heli.speedKnots);

  // Boat stays strictly inside Rawal Lake even under sustained hard throttle
  const rawal = WATER_POLYGONS.find((w) => w.id === 'rawal-lake')!;
  let b = boat;
  for (let i = 0; i < 40; i++) {
    b = stepPilotedVehicle(
      b,
      { ...DEFAULT_PILOT_INPUT, throttleUp: true, turnLeft: true },
      0.2,
      534,
      { weather: 'storm', simTimeSec: i * 0.2 },
    );
  }
  assert.equal(isPointInPolygon(b.lng, b.lat, rawal.polygon), true);
  assert.ok(b.waveHeightM > 2.0);

  // Car accelerates on-road and stays ground-clamped
  let c = car;
  for (let i = 0; i < 10; i++) {
    c = stepPilotedVehicle(c, { ...DEFAULT_PILOT_INPUT, throttleUp: true }, 0.1, 620, {
      onRoadMode: true,
    });
  }
  assert.equal(c.altitudeM, 622);
  assert.equal(c.onRoadLocked, true);
  assert.ok(c.speedKmh > car.speedKmh);

  // Bike leans into right turn and accelerates rapidly on road
  let bk = bike;
  for (let i = 0; i < 10; i++) {
    bk = stepPilotedVehicle(
      bk,
      { ...DEFAULT_PILOT_INPUT, throttleUp: true, turnRight: true },
      0.1,
      680,
      { onRoadMode: true },
    );
  }
  assert.ok(bk.leanDeg > 10, `expected bike leanDeg > 10, got ${bk.leanDeg}`);
  assert.ok(bk.engineRpm > 3000);
  assert.equal(bk.onRoadLocked, true);
});

test('searchLocations finds Islamabad and global landmarks', () => {
  const res = searchLocations('margalla');
  assert.ok(res.some((r) => r.regionId === 'islamabad'));
  const sf = searchLocations('golden gate');
  assert.ok(sf.some((r) => r.regionId === 'san-francisco'));
});

test('terrain label collection visibility adjusts dynamically by camera altitude across cities, peaks, and landmarks', () => {
  // Continental/orbital altitude (3,000 km): major cities visible, micro landmarks & peaks hidden
  const orbital = countVisibleFeaturesByCategory(3_000_000, true);
  assert.ok(orbital.city >= 4, `expected major cities visible at orbital alt, got ${orbital.city}`);
  assert.equal(orbital.peak, 0);
  assert.equal(orbital.landmark, 0);

  // Regional mountain altitude (85 km): cities & peaks visible, low-altitude local landmarks filtered
  const regional = countVisibleFeaturesByCategory(85_000, true);
  assert.ok(regional.city >= 8);
  assert.ok(regional.peak >= 8);

  // Close terrain exploration altitude (5.8 km): cities, peaks, and landmarks all active
  const close = countVisibleFeaturesByCategory(5_800, true);
  assert.ok(close.city >= 10);
  assert.ok(close.peak >= 10);
  assert.ok(close.landmark >= 12);

  // Toggling labels OFF hides every category
  const hidden = countVisibleFeaturesByCategory(5_800, false);
  assert.deepEqual(hidden, { city: 0, peak: 0, landmark: 0 });

  // Peak labels include elevation formatting
  const matterhorn = TERRAIN_FEATURES.find((f) => f.id === 'peak-matterhorn')!;
  assert.match(formatTerrainFeatureLabel(matterhorn), /▲ Matterhorn · 4,478 m/);
  assert.equal(computeFeatureLabelVisibility(matterhorn, 5000, true).visible, true);
});

test('atmospheric scattering shader computes distinct sunrise, midday, sunset, dusk, and night gradients', () => {
  const sunrise = computeAtmosphericScatteringUniforms(6.2, 'clear', -25, 90);
  const midday = computeAtmosphericScatteringUniforms(12.5, 'clear', -25, 180);
  const sunset = computeAtmosphericScatteringUniforms(18.2, 'clear', -25, 270);
  const dusk = computeAtmosphericScatteringUniforms(19.4, 'clear', -25, 270);
  const night = computeAtmosphericScatteringUniforms(23.0, 'clear', -25, 0);

  // Sunrise & Sunset have warm red-dominant horizon scattering compared to cool blue midday
  assert.ok(sunrise.horizonColor[0] > sunrise.horizonColor[2]);
  assert.ok(sunset.horizonColor[0] > sunset.horizonColor[2]);
  assert.ok(midday.horizonColor[2] > midday.horizonColor[0]);

  // Sunset has stronger warm Mie solar glow than deep night
  assert.ok(sunset.sunGlowIntensity > 0.7);
  assert.ok(night.nightFactor > 0.9);
  assert.ok(dusk.horizonColor[0] > night.horizonColor[0]);
});

test('pilot wind audio pitch-shifts upward with throttle, velocity, and storm weather', () => {
  const slowPlane = computePilotWindAudioParams(
    {
      type: 'aeroplane',
      speedKnots: 90,
      speedKmh: 166,
      throttle: 25,
      rotorRpm: 0,
      engineRpm: 0,
      altitudeM: 2200,
    },
    'clear',
  );
  const fastPlane = computePilotWindAudioParams(
    {
      type: 'aeroplane',
      speedKnots: 280,
      speedKmh: 518,
      throttle: 95,
      rotorRpm: 0,
      engineRpm: 0,
      altitudeM: 3200,
    },
    'clear',
  );
  const stormPlane = computePilotWindAudioParams(
    {
      type: 'aeroplane',
      speedKnots: 280,
      speedKmh: 518,
      throttle: 95,
      rotorRpm: 0,
      engineRpm: 0,
      altitudeM: 3200,
    },
    'storm',
  );
  const heli = computePilotWindAudioParams(
    {
      type: 'helicopter',
      speedKnots: 95,
      speedKmh: 175,
      throttle: 75,
      rotorRpm: 102,
      engineRpm: 0,
      altitudeM: 1400,
    },
    'clear',
  );

  assert.ok(fastPlane.windFreqHz > slowPlane.windFreqHz * 2);
  assert.ok(fastPlane.windGain > slowPlane.windGain);
  assert.ok(stormPlane.windGain > fastPlane.windGain);
  assert.ok(heli.rotorPulseHz > 5);
  assert.equal(fastPlane.rotorPulseHz, 0);
});

test('gyroscope mapper respects deadzone and maps tilt cleanly per vehicle type', () => {
  const base = { beta: 45, gamma: 0 };

  // Within deadzone -> all false
  const neutral = mapGyroToPilotInput(47, 2, base, 'aeroplane');
  assert.equal(neutral.turnLeft, false);
  assert.equal(neutral.turnRight, false);
  assert.equal(neutral.pitchUp, false);
  assert.equal(neutral.pitchDown, false);

  // Aeroplane: tilt right & back -> turnRight + pitchUp
  const planeClimbRight = mapGyroToPilotInput(62, 18, base, 'aeroplane');
  assert.equal(planeClimbRight.turnRight, true);
  assert.equal(planeClimbRight.pitchUp, true);

  // Helicopter: tilt back -> ascend, tilt left -> turnLeft
  const heliAscendLeft = mapGyroToPilotInput(60, -15, base, 'helicopter');
  assert.equal(heliAscendLeft.turnLeft, true);
  assert.equal(heliAscendLeft.ascend, true);

  // Car: tilt forward -> pitchUp (accelerate), tilt back strongly -> brake
  const carAccel = mapGyroToPilotInput(28, 0, base, 'car');
  assert.equal(carAccel.pitchUp, true);
  const carBrake = mapGyroToPilotInput(64, 0, base, 'car');
  assert.equal(carBrake.brake, true);

  // Merge combines keyboard thrust with gyro steering
  const merged = mergePilotInputs(
    { ...DEFAULT_PILOT_INPUT, throttleUp: true },
    planeClimbRight,
    true,
  );
  assert.equal(merged.throttleUp, true);
  assert.equal(merged.turnRight, true);
  assert.equal(merged.pitchUp, true);
});

test('searchLocations finds Burj Khalifa and horizon culling prevents far-side city bleed', () => {
  const burj = searchLocations('burj khalifa');
  assert.ok(burj.some((r) => r.title.toLowerCase().includes('burj khalifa')));

  const islamabadPos = { lat: 33.712, lng: 73.052 };
  const isbCity = TERRAIN_FEATURES.find((f) => f.id === 'city-islamabad')!;
  const dubaiCity = TERRAIN_FEATURES.find((f) => f.id === 'city-dubai')!;

  // At 5.8 km altitude over Islamabad, Islamabad is visible while Dubai (~1,950 km away) is culled!
  assert.equal(computeFeatureLabelVisibility(isbCity, 5_800, true, islamabadPos).visible, true);
  assert.equal(computeFeatureLabelVisibility(dubaiCity, 5_800, true, islamabadPos).visible, false);

  // At orbital altitude (3,000 km), Dubai becomes visible across the continent
  assert.equal(computeFeatureLabelVisibility(dubaiCity, 3_000_000, true, islamabadPos).visible, true);
});

test('waypoint marking utilities compute realistic 3D altitudes, multi-leg path distance, ETA, and SVG pins', () => {
  assert.ok(computeWaypointTargetAltM('aeroplane', 600, 2400) >= 2400);
  assert.ok(computeWaypointTargetAltM('helicopter', 600, 1200) >= 860);
  assert.equal(computeWaypointTargetAltM('car', 580, 582), 583);
  assert.equal(computeWaypointTargetAltM('boat', 534, 536), 536);

  const vehicle = {
    lat: 33.712,
    lng: 73.052,
    speedKnots: 180,
    speedKmh: 333,
    type: 'aeroplane' as const,
  };
  const wp1 = destinationPoint(vehicle.lat, vehicle.lng, 90, 5000);
  const wp2 = destinationPoint(wp1.lat, wp1.lng, 0, 4000);

  const stats = computeWaypointPathStats(vehicle, [
    { id: 'w1', index: 1, label: 'WP1', lat: wp1.lat, lng: wp1.lng, elevationM: 600, targetAltM: 2400 },
    { id: 'w2', index: 2, label: 'WP2', lat: wp2.lat, lng: wp2.lng, elevationM: 750, targetAltM: 2400 },
  ]);

  assert.equal(stats.legDistancesM.length, 2);
  assert.ok(Math.abs(stats.totalDistanceM - 9000) < 20);
  assert.ok(stats.nextBearingDeg !== null && Math.abs(stats.nextBearingDeg - 90) < 0.5);
  assert.ok(stats.etaSec !== null && stats.etaSec > 60 && stats.etaSec < 140);
  assert.match(formatEtaSeconds(95), /^1m 35s$/);
  assert.ok(createWaypointMarkerSvg(1, '#38bdf8').startsWith('data:image/svg+xml'));
});

test('circular radar minimap projects surrounding targets accurately in North-Up and Heading-Up modes', () => {
  const originLat = 33.712;
  const originLng = 73.052;
  const eastTarget = destinationPoint(originLat, originLng, 90, 6000);

  // North-Up: target due east at half range (6km / 12km) should project to (+33, ~0) for radius 66
  const northUpPt = projectRelativeToVehicle(
    originLat,
    originLng,
    eastTarget.lat,
    eastTarget.lng,
    12000,
    66,
    true,
    90,
  );
  assert.equal(northUpPt.clamped, false);
  assert.ok(Math.abs(northUpPt.x - 33) < 1.0);
  assert.ok(Math.abs(northUpPt.y) < 1.0);

  // Heading-Up with vehicle heading East (90°): same target is directly ahead -> (0, -33)
  const headingUpPt = projectRelativeToVehicle(
    originLat,
    originLng,
    eastTarget.lat,
    eastTarget.lng,
    12000,
    66,
    false,
    90,
  );
  assert.ok(Math.abs(headingUpPt.x) < 1.0);
  assert.ok(Math.abs(headingUpPt.y - -33) < 1.0);

  // Far target (40 km > 12 km range) clamps smoothly onto outer radar perimeter (r = 66)
  const farNorth = destinationPoint(originLat, originLng, 0, 40000);
  const clampedPt = projectRelativeToVehicle(
    originLat,
    originLng,
    farNorth.lat,
    farNorth.lng,
    12000,
    66,
    true,
    0,
  );
  assert.equal(clampedPt.clamped, true);
  assert.ok(Math.abs(Math.hypot(clampedPt.x, clampedPt.y) - 66) < 0.5);
});

test('Rayleigh scattering uniforms scale haze, limb glow, and fog density by camera height above terrain', () => {
  const lowAgl = computeAtmosphericScatteringUniforms(12.5, 'clear', -34, 0, 250);
  const midAgl = computeAtmosphericScatteringUniforms(12.5, 'clear', -34, 0, 12_000);
  const orbitalAgl = computeAtmosphericScatteringUniforms(12.5, 'clear', -34, 0, 280_000);

  assert.ok(lowAgl.altitudeFactor < midAgl.altitudeFactor);
  assert.ok(midAgl.altitudeFactor < orbitalAgl.altitudeFactor);
  assert.ok(orbitalAgl.limbGlowStrength > midAgl.limbGlowStrength);
  assert.ok(midAgl.aerialHazeStrength > lowAgl.aerialHazeStrength);
  assert.ok(midAgl.fogDensity > orbitalAgl.fogDensity);
});

test('2D MiniMap projection and unprojection round-trip accurately across camera coordinates', () => {
  const centerLat = 33.712;
  const centerLng = 73.052;
  const span = computeMiniMapSpanDeg(5800);
  assert.ok(span >= 0.06 && span <= 0.3);
  assert.equal(chooseGraticuleStepDeg(span), 0.02);

  const testLat = 33.735;
  const testLng = 73.081;
  const pt = projectLatLngToMiniMap(testLat, testLng, centerLat, centerLng, span, 204, 136);
  assert.equal(pt.inside, true);

  const roundTrip = unprojectMiniMapToLatLng(pt.x, pt.y, centerLat, centerLng, span, 204, 136);
  assert.ok(Math.abs(roundTrip.lat - testLat) < 0.0001);
  assert.ok(Math.abs(roundTrip.lng - testLng) < 0.0001);

  const waterRgb = elevationToHypsometricRgb(0, 'satellite');
  const peakRgb = elevationToHypsometricRgb(3200, 'satellite');
  assert.ok(waterRgb[2] > waterRgb[0]); // blue water
  assert.ok(peakRgb[0] > waterRgb[0]); // brighter alpine ridge
});

test('haze density slider maps Clear, Misty, and Heavy Fog conditions and scales Rayleigh scattering uniforms', () => {
  assert.equal(getHazeConditionLabel(0.15), 'Clear');
  assert.equal(getHazeConditionLabel(0.55), 'Misty');
  assert.equal(getHazeConditionLabel(0.95), 'Heavy Fog');

  const clear = computeAtmosphericScatteringUniforms(12.5, 'clear', -34, 0, 5000, 0.15);
  const misty = computeAtmosphericScatteringUniforms(12.5, 'clear', -34, 0, 5000, 0.55);
  const heavyFog = computeAtmosphericScatteringUniforms(12.5, 'clear', -34, 0, 5000, 0.95);

  assert.ok(misty.aerialHazeStrength > clear.aerialHazeStrength);
  assert.ok(heavyFog.aerialHazeStrength > misty.aerialHazeStrength);
  assert.ok(misty.fogDensity > clear.fogDensity);
  assert.ok(heavyFog.fogDensity > misty.fogDensity);
});

test('terrain shadow intensity transitions cleanly from Off and Soft to Balanced and Sharp across day/night', () => {
  const off = computeTerrainShadowParams(0, 12.5, 'clear');
  const soft = computeTerrainShadowParams(0.25, 12.5, 'clear');
  const balanced = computeTerrainShadowParams(0.6, 12.5, 'clear');
  const sharp = computeTerrainShadowParams(0.95, 12.5, 'clear');
  const nightSharp = computeTerrainShadowParams(0.95, 23.0, 'clear');
  const stormSharp = computeTerrainShadowParams(0.95, 12.5, 'storm');

  assert.equal(off.enabled, false);
  assert.equal(off.label, 'Off');

  assert.equal(soft.enabled, true);
  assert.equal(soft.label, 'Soft');
  assert.equal(soft.softShadows, true);

  assert.equal(balanced.label, 'Balanced');
  assert.equal(balanced.softShadows, true);
  assert.ok(balanced.darkness < soft.darkness);

  assert.equal(sharp.label, 'Sharp');
  assert.equal(sharp.softShadows, false);
  assert.ok(sharp.darkness < balanced.darkness);
  assert.ok(sharp.directionalBoost > balanced.directionalBoost);

  // Night and storm weather soften shadow darkness compared to clear midday
  assert.ok(nightSharp.darkness > sharp.darkness);
  assert.ok(stormSharp.darkness > sharp.darkness);
});

test('real-time UTC sun position calculator computes accurate day/night hemispheres and solar geometry', () => {
  // At 12:00 UTC on June 21 solstice, Prime Meridian (lng 0) is near solar noon while Pacific (lng 180) is midnight
  const solsticeNoonUtc = new Date('2026-06-21T12:00:00Z');
  const londonNoon = computeRealTimeSolarPosition(solsticeNoonUtc, 51.5, 0);
  const pacificMidnight = computeRealTimeSolarPosition(solsticeNoonUtc, 21.3, 180);

  assert.equal(londonNoon.utcTimeLabel, '12:00 UTC');
  assert.ok(londonNoon.elevationDeg > 55 && londonNoon.elevationDeg < 65);
  assert.equal(londonNoon.isDaylight, true);
  assert.equal(londonNoon.phaseLabel, 'Midday');
  assert.ok(londonNoon.declinationDeg > 22 && londonNoon.declinationDeg < 24);

  assert.ok(pacificMidnight.elevationDeg < -35);
  assert.equal(pacificMidnight.isDaylight, false);
  assert.equal(pacificMidnight.phaseLabel, 'Night');
});

test('procedural 3D GLB generator builds valid glTF 2.0 binaries for all 5 vehicle types and formats floating labels', () => {
  const types = ['aeroplane', 'helicopter', 'car', 'bike', 'boat'] as const;
  for (const type of types) {
    const glb = createVehicleGlbBytes(type, '#38bdf8');
    const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    // Verify GLB header: 'glTF' magic, version 2, exact total length
    assert.equal(view.getUint32(0, true), 0x46546c67);
    assert.equal(view.getUint32(4, true), 2);
    assert.equal(view.getUint32(8, true), glb.byteLength);

    // Verify JSON chunk header & parse glTF JSON structure
    const jsonLen = view.getUint32(12, true);
    assert.equal(view.getUint32(16, true), 0x4e4f534a);
    const jsonStr = new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)).trim();
    const gltf = JSON.parse(jsonStr);
    assert.equal(gltf.asset.version, '2.0');
    assert.ok(gltf.meshes[0].primitives.length >= 3);
    assert.ok(gltf.materials.length >= 6);
  }

  assert.equal(
    formatVehicleFloatingLabel({ callsign: 'AP-MAR', altitudeM: 2850, type: 'aeroplane' }, 'standard'),
    'AP-MAR · 2,850 m',
  );
  assert.equal(
    formatVehicleFloatingLabel({ callsign: 'AP-MAR', altitudeM: 1000, type: 'aeroplane' }, 'imperial'),
    'AP-MAR · 3,281 ft',
  );
});

test('24-hour sun cycle timelapse advances cleanly and wraps around midnight [0..24)', () => {
  const t1 = stepTimelapseHours(10.0, 0.5, 1); // +1.0h -> 11.0
  assert.equal(t1, 11);

  const t2 = stepTimelapseHours(23.5, 0.5, 1); // +1.0h -> wraps to 0.5
  assert.equal(t2, 0.5);

  const tFast = stepTimelapseHours(6.0, 0.5, 4); // +4.0h -> 10.0
  assert.equal(tFast, 10);
});

test('tactical terrain analyzer classifies slope gradients and selects flat valley landing zones', () => {
  assert.equal(classifySlopeDegrees(3.2).category, 'flat');
  assert.equal(classifySlopeDegrees(9.5).category, 'moderate');
  assert.equal(classifySlopeDegrees(21.0).category, 'steep');

  // Synthetic terrain: flat plateau near center (33.712, 73.052) and steep ridge to the north
  const centerLat = 33.712;
  const centerLng = 73.052;
  const syntheticElev = (lat: number, _lng: number) => {
    const northDistM = (lat - centerLat) * 111_320;
    if (northDistM > 300) {
      return 500 + (northDistM - 300) * 0.45; // ~24 deg slope
    }
    return 500;
  };

  const flatSample = computeSlopeAtPoint(centerLat, centerLng, syntheticElev, 80);
  assert.equal(flatSample.category, 'flat');
  assert.equal(flatSample.slopeDeg, 0);

  const ridgeSample = computeSlopeAtPoint(centerLat + 0.008, centerLng, syntheticElev, 80);
  assert.equal(ridgeSample.category, 'steep');
  assert.ok(ridgeSample.slopeDeg > 20);

  const analysis = analyzeTacticalTerrain(centerLat, centerLng, syntheticElev, 1500);
  assert.equal(analysis.gridCells.length, 49);
  assert.equal(analysis.landingZones.length, 3);
  assert.equal(analysis.landingZones[0].label, 'LZ-ALPHA');
  assert.equal(analysis.landingZones[0].status, 'SUITABLE');
  assert.ok(analysis.landingZones[0].suitabilityPct >= 85);
});

test('weather hazards evaluate dynamic wind direction, fog IFR threshold, and high-altitude icing', () => {
  const clearLow = evaluateWeatherHazards(33.74, 73.06, 900, 350, 'clear', 0.2, 4.0, 0, 0, 0.2);
  assert.equal(clearLow.ifrRestricted, false);
  assert.equal(clearLow.icingLevel, 0);
  assert.ok(clearLow.windDirectionDeg >= 0 && clearLow.windDirectionDeg < 360);

  const stormHigh = evaluateWeatherHazards(33.76, 73.06, 4200, 1200, 'storm', 0.9, 4.0, 0, 0.4, 0.5);
  assert.equal(stormHigh.ifrRestricted, true);
  assert.ok(stormHigh.icingLevel > 0.4);
  assert.ok(stormHigh.turbulenceIntensity > clearLow.turbulenceIntensity);
  assert.ok(stormHigh.windSpeedKnots > clearLow.windSpeedKnots);
});

test('stepVehicleSystems drains fuel with throttle and triggers thermal overheat failure', () => {
  const plane = createInitialFleet().find((v) => v.type === 'aeroplane')!;
  const hotPlane = { ...plane, throttle: 100, engineTempC: 114.8, fuelPct: 50 };
  const sys = stepVehicleSystems(hotPlane, 0.25, 18, 0, 0);
  assert.ok(sys.fuelPct < hotPlane.fuelPct);
  assert.ok(sys.gForce > 1.0);

  const failedSys = stepVehicleSystems({ ...hotPlane, engineTempC: 118 }, 0.25, 10, 0, 0);
  assert.equal(failedSys.engineFailed, true);
});

test('evaluateAirspaceSafety detects terrain PULL UP proximity and restricted geofence breaches', () => {
  const zone = RESTRICTED_ZONES[0];
  const breach = evaluateAirspaceSafety('aeroplane', zone.lat, zone.lng, 1200, 600, 0, 600);
  assert.equal(breach.geofenceBreach, true);
  assert.equal(breach.geofenceZoneName, zone.name);
  assert.equal(breach.geofenceProximity, 1);

  const lowTerrain = evaluateAirspaceSafety('aeroplane', 33.76, 73.05, 620, 45, -600, 575);
  assert.equal(lowTerrain.terrainPullUp, true);
});

test('proficiency upgrades, precision landings, distance progress & achievement badges work cleanly', () => {
  const upgraded = upgradePilotSkill(DEFAULT_PROFICIENCY_STATE, 'advancedStability');
  assert.equal(upgraded.skills.advancedStability, 1);
  assert.ok(upgraded.xp < DEFAULT_PROFICIENCY_STATE.xp);

  const precision = computeLandingPrecisionScore(-140, 2, 110);
  assert.ok(precision >= 90);
  const afterLanding = recordLandingEvent(upgraded, precision);
  assert.ok(afterLanding.achievements.includes('Precision Ace'));

  const afterFlight = awardFlightProgress(afterLanding, 120, 82, 'storm', true);
  assert.ok(afterFlight.achievements.includes('100 km Voyager'));
  assert.ok(afterFlight.achievements.includes('Night Aviator'));
  assert.ok(afterFlight.achievements.includes('Storm Survivor'));
});

test('BlackboxRecorder maintains rolling 60s window and generates accurate session summary report', () => {
  const recorder = new BlackboxRecorder();
  const plane = createInitialFleet().find((v) => v.type === 'aeroplane')!;
  let cur = plane;
  for (let i = 0; i < 6; i++) {
    cur = stepPilotedVehicle(cur, { ...DEFAULT_PILOT_INPUT, throttleUp: true }, 0.2, 600);
    recorder.push(cur, DEFAULT_PILOT_INPUT, i * 0.6, 'ACE-99');
  }
  const evt = recorder.snapshot(cur, 'manual', 'Session Review', 'Summary', 'ACE-99');
  assert.equal(evt.pilotCallsign, 'ACE-99');
  assert.ok(evt.samples.length >= 5);
  assert.ok(evt.report.durationSec >= 2);
  assert.ok(evt.report.maxSpeedKnots > 100);
  assert.ok(evt.report.maxAltitudeM > 2000);
});

test('airports, ATC radio, and solar lens flare helpers produce coherent aviation outputs', () => {
  const plane = createInitialFleet().find((v) => v.type === 'aeroplane')!;
  const { airport } = findNearestAirport(plane.lat, plane.lng);
  assert.equal(airport.icao, 'OPRN');
  const lights = computeRunwayLightPoints(airport);
  assert.ok(lights.length > 20);

  const atc = generateAtcMessage(plane, false);
  assert.equal(atc.icao, 'OPRN');
  assert.ok(atc.text.includes(plane.callsign));

  const flare = computeSolarLensFlare(18.0, 'clear', 270, -5, 0.35);
  assert.ok(flare.intensity > 0.2);
});

test('landing gear toggles between up, transitioning, and down states and adds drag in stepPilotedVehicle', () => {
  const plane = createInitialFleet().find((v) => v.type === 'aeroplane')!;
  assert.equal(plane.landingGearState, 'up');
  assert.equal(plane.landingGearProgress, 0);

  // Toggle gear down -> immediately transitioning
  let cur = toggleLandingGear(plane);
  assert.equal(cur.landingGearTarget, 'down');
  assert.equal(cur.landingGearState, 'transitioning');

  // Step halfway (~1.0s < 2.2s cycle) -> still transitioning
  cur = stepPilotedVehicle(cur, DEFAULT_PILOT_INPUT, 0.25, 600);
  cur = stepPilotedVehicle(cur, DEFAULT_PILOT_INPUT, 0.25, 600);
  assert.equal(cur.landingGearState, 'transitioning');
  assert.ok(cur.landingGearProgress > 0.1 && cur.landingGearProgress < 0.9);

  // Step through remaining cycle -> locks down
  for (let i = 0; i < 12; i++) {
    cur = stepPilotedVehicle(cur, DEFAULT_PILOT_INPUT, 0.25, 600);
  }
  assert.equal(cur.landingGearState, 'down');
  assert.equal(cur.landingGearProgress, 1);

  // Toggle back up -> transitioning then locked up
  cur = toggleLandingGear(cur);
  assert.equal(cur.landingGearTarget, 'up');
  assert.equal(cur.landingGearState, 'transitioning');
  const retract = stepLandingGear(1, 'up', 2.5);
  assert.equal(retract.landingGearState, 'up');
  assert.equal(retract.landingGearProgress, 0);
});

test('aircraft stall detection monitors airspeed vs AoA and triggers STALL & nose-drop recovery in stepPilotedVehicle', () => {
  const cruiseStall = evaluateAircraftStall({
    speedKnots: 172,
    pitchDeg: 0,
    gForce: 1.0,
    icingLevel: 0,
    landingGearProgress: 0,
    pitchUpActive: false,
  });
  assert.equal(cruiseStall.stallWarning, false);
  assert.equal(cruiseStall.isStalling, false);
  assert.ok(cruiseStall.aoaDeg < 6);

  const criticalStall = evaluateAircraftStall({
    speedKnots: 72,
    pitchDeg: 18,
    gForce: 1.25,
    icingLevel: 0,
    landingGearProgress: 0,
    pitchUpActive: true,
  });
  assert.equal(criticalStall.stallWarning, true);
  assert.equal(criticalStall.isStalling, true);
  assert.ok(criticalStall.aoaDeg > 16);

  // Verify stepPilotedVehicle enters stall warning & stall break when throttled down and pitched up
  const plane = createInitialFleet().find((v) => v.type === 'aeroplane')!;
  let slowPlane = { ...plane, throttle: 10, speedKnots: 82, pitchDeg: 15 };
  slowPlane = stepPilotedVehicle(
    slowPlane,
    { ...DEFAULT_PILOT_INPUT, throttleDown: true, pitchUp: true },
    0.2,
    600,
  );
  assert.equal(slowPlane.stallWarning, true);
  assert.ok(slowPlane.aoaDeg > 12);
});

test('stepPilotedVehicle handles PilotInput.gearToggle directly for aeroplane and helicopter', () => {
  const fleet = createInitialFleet();
  const plane = fleet.find((v) => v.type === 'aeroplane')!;
  const heli = fleet.find((v) => v.type === 'helicopter')!;

  // One-shot gearToggle: true flips aeroplane gear target up -> down and starts transitioning
  let nextPlane = stepPilotedVehicle(plane, { ...DEFAULT_PILOT_INPUT, gearToggle: true }, 0.2, 600);
  assert.equal(nextPlane.landingGearTarget, 'down');
  assert.equal(nextPlane.landingGearState, 'transitioning');
  assert.ok(nextPlane.landingGearProgress > 0 && nextPlane.landingGearProgress < 1);

  // Subsequent ticks with gearToggle: false finish extending until locked down
  for (let i = 0; i < 12; i++) {
    nextPlane = stepPilotedVehicle(nextPlane, DEFAULT_PILOT_INPUT, 0.2, 600);
  }
  assert.equal(nextPlane.landingGearTarget, 'down');
  assert.equal(nextPlane.landingGearState, 'down');
  assert.equal(nextPlane.landingGearProgress, 1);

  // Helicopter (AW139 retractable gear) starts airborne with gear 'up' and toggles to 'down' via gearToggle: true
  const nextHeli = stepPilotedVehicle(heli, { ...DEFAULT_PILOT_INPUT, gearToggle: true }, 0.2, 600);
  assert.equal(nextHeli.landingGearTarget, 'down');
  assert.equal(nextHeli.landingGearState, 'transitioning');
  assert.ok(nextHeli.landingGearProgress > 0 && nextHeli.landingGearProgress < 1);
});

test('procedural co-pilot module provides randomized non-repeating snippets for critical alerts', () => {
  const keys = ['pullup', 'lowfuel', 'geofence', 'stall', 'overheat', 'icing'] as const;
  for (const key of keys) {
    assert.ok(COPILOT_SNIPPETS[key].length >= 3, `Expected >=3 snippets for ${key}`);
    const first = pickCopilotSnippet(key, null, () => 0.1);
    const second = pickCopilotSnippet(key, first, () => 0.1);
    assert.ok(first.length > 5);
    assert.notEqual(second, first);
  }
});

test('high-altitude freezing cloud icing degrades sensor effectiveness and increases aircraft drag', () => {
  const lowWarm = evaluateWeatherHazards(33.74, 73.06, 900, 350, 'clouds', 0.3, 4.0, 0, 0, 0.25);
  assert.ok(lowWarm.outsideAirTempC > 5);
  assert.equal(lowWarm.icingLevel, 0);
  assert.equal(lowWarm.sensorEffectiveness, 1);

  const highClouds = evaluateWeatherHazards(33.74, 73.06, 3600, 1800, 'clouds', 0.4, 4.0, 0, 0.7, 0.25);
  assert.ok(highClouds.outsideAirTempC <= 0);
  assert.ok(highClouds.icingLevel > 0.35);
  assert.ok(highClouds.sensorEffectiveness < 0.85);

  const plane = createInitialFleet().find((v) => v.type === 'aeroplane')!;
  const cleanPlane = stepPilotedVehicle(
    { ...plane, altitudeM: 3600, icingLevel: 0, throttle: 80, speedKnots: 220 },
    DEFAULT_PILOT_INPUT,
    0.25,
    600,
    { weather: 'clear' },
  );
  const icedPlane = stepPilotedVehicle(
    { ...plane, altitudeM: 3600, icingLevel: 0.85, throttle: 80, speedKnots: 220 },
    DEFAULT_PILOT_INPUT,
    0.25,
    600,
    { weather: 'storm' },
  );
  assert.ok(icedPlane.speedKnots < cleanPlane.speedKnots);
  assert.ok(icedPlane.sensorEffectiveness < cleanPlane.sensorEffectiveness);
  assert.ok(icedPlane.outsideAirTempC <= 0);
});

test('WebXR VR mode reduces terrain LOD, computes IPD stereo eye offsets, and extracts head-tracking angles', () => {
  const normalGpu = computeVrTerrainLodProfile(false, false, 2);
  const vrGpu = computeVrTerrainLodProfile(true, false, 2);
  assert.ok(vrGpu.maximumScreenSpaceError > normalGpu.maximumScreenSpaceError);
  assert.ok(vrGpu.tileCacheSize < normalGpu.tileCacheSize);
  assert.equal(vrGpu.shadowsEnabled, false);

  const normalSoft = computeVrTerrainLodProfile(false, true, 1);
  const vrSoft = computeVrTerrainLodProfile(true, true, 1);
  assert.ok(vrSoft.maximumScreenSpaceError > normalSoft.maximumScreenSpaceError);

  // Neutral quaternion (0, 0, 0, 1) -> zero head angles
  const neutral = extractHeadTrackingAngles({ x: 0, y: 0, z: 0, w: 1 });
  assert.equal(neutral.yawOffsetDeg, 0);
  assert.equal(neutral.pitchOffsetDeg, 0);
  assert.equal(neutral.rollOffsetDeg, 0);

  // Rotate ~30 deg around Y (yaw)
  const yawRad = (30 * Math.PI) / 180;
  const yawQuat = { x: 0, y: Math.sin(yawRad / 2), z: 0, w: Math.cos(yawRad / 2) };
  const turned = extractHeadTrackingAngles(yawQuat);
  assert.ok(Math.abs(Math.abs(turned.yawOffsetDeg) - 30) < 0.5);

  const leftEye = computeStereoEyeOffset('left', 33.74, 0, 0.064);
  const rightEye = computeStereoEyeOffset('right', 33.74, 0, 0.064);
  assert.ok(leftEye.dLng < 0 && rightEye.dLng > 0);
  assert.ok(Math.abs(leftEye.dLng + rightEye.dLng) < 1e-12);
});

test('multiplayer helpers normalize session codes and build invite URLs cleanly', () => {
  assert.equal(normalizeSessionCode(' ab-92 x '), 'AB92X');
  assert.equal(
    buildSessionShareUrl('https://terrascope.example/', 'ab-92x'),
    'https://terrascope.example/?session=AB92X',
  );
});

test('RFC6455 WebSocket MultiplayerHub syncs private sessions, aircraft telemetry, chat, and disconnect', async () => {
  const hub = new MultiplayerHub();
  const server = http.createServer();
  server.on('upgrade', (req, socket, head) => {
    handleWebSocketUpgrade(req, socket, head, {
      onConnect: (wsConn) => wsConn.sendJson({ type: 'server:ready' }),
      onMessage: (wsConn, text) => hub.handleMessage(wsConn, text),
      onClose: (wsConn) => hub.leaveConnection(wsConn.id),
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const wsUrl = `ws://127.0.0.1:${port}/ws/multiplayer`;

  const connectClient = () =>
    new Promise<{
      ws: WebSocket;
      queue: Record<string, unknown>[];
      nextMsg: (predicate?: (m: Record<string, unknown>) => boolean) => Promise<Record<string, unknown>>;
    }>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const queue: Record<string, unknown>[] = [];
      const waiters: Array<{
        predicate?: (m: Record<string, unknown>) => boolean;
        res: (m: Record<string, unknown>) => void;
      }> = [];

      ws.addEventListener('message', (evt) => {
        const parsed = JSON.parse(String(evt.data)) as Record<string, unknown>;
        const idx = waiters.findIndex((w) => !w.predicate || w.predicate(parsed));
        if (idx >= 0) {
          const [w] = waiters.splice(idx, 1);
          w.res(parsed);
        } else {
          queue.push(parsed);
        }
      });
      ws.addEventListener('open', () => {
        resolve({
          ws,
          queue,
          nextMsg: (predicate) => {
            const qIdx = queue.findIndex((m) => !predicate || predicate(m));
            if (qIdx >= 0) {
              return Promise.resolve(queue.splice(qIdx, 1)[0]);
            }
            return new Promise((res) => waiters.push({ predicate, res }));
          },
        });
      });
      ws.addEventListener('error', reject);
    });

  const c1 = await connectClient();
  const c2 = await connectClient();

  try {
    c1.ws.send(
      JSON.stringify({
        type: 'session:create',
        pilotId: 'pilot-alpha',
        sessionName: 'Wing Alpha',
        callsign: 'ALPHA-1',
        vehicleType: 'aeroplane',
        lat: 33.71,
        lng: 73.05,
        altitudeM: 2800,
        headingDeg: 45,
        speedKnots: 180,
      }),
    );

    const joined1 = await c1.nextMsg((m) => m.type === 'session:joined');
    const sessionCode = (joined1.session as { code: string }).code;
    assert.equal(sessionCode.length, 6);

    c2.ws.send(
      JSON.stringify({
        type: 'session:join',
        code: sessionCode,
        pilotId: 'pilot-bravo',
        callsign: 'BRAVO-2',
        vehicleType: 'helicopter',
        lat: 33.72,
        lng: 73.06,
        altitudeM: 2400,
        headingDeg: 90,
        speedKnots: 120,
      }),
    );

    const joined2 = await c2.nextMsg((m) => m.type === 'session:joined');
    assert.equal((joined2.players as unknown[]).length, 2);

    const pJoinedOn1 = await c1.nextMsg((m) => m.type === 'player:joined');
    assert.equal((pJoinedOn1.player as { callsign: string }).callsign, 'BRAVO-2');

    // Stream live telemetry from client 2 and verify client 1 receives updated position
    c2.ws.send(
      JSON.stringify({
        type: 'player:telemetry',
        telemetry: {
          lat: 33.735,
          lng: 73.075,
          altitudeM: 2550,
          headingDeg: 112,
          speedKnots: 132,
        },
      }),
    );
    const updatedOn1 = await c1.nextMsg((m) => m.type === 'player:updated');
    assert.equal((updatedOn1.player as { lat: number }).lat, 33.735);
    assert.equal((updatedOn1.player as { headingDeg: number }).headingDeg, 112);

    // Radio chat message broadcast
    c1.ws.send(JSON.stringify({ type: 'session:chat', text: 'Formation check at 2800m!' }));
    const chatOn2 = await c2.nextMsg((m) => m.type === 'session:chat');
    assert.equal((chatOn2.chat as { text: string }).text, 'Formation check at 2800m!');

    // Client 2 leaves session -> Client 1 receives player:left
    c2.ws.send(JSON.stringify({ type: 'session:leave' }));
    const leftOn1 = await c1.nextMsg((m) => m.type === 'player:left');
    assert.equal(leftOn1.pilotId, 'pilot-bravo');
  } finally {
    c1.ws.close();
    c2.ws.close();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('GPS & camera-angle quick bookmarks create, persist, recall, and delete cleanly', () => {
  const storeMap = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => storeMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storeMap.set(k, v);
    },
  };

  // Fresh storage starts with starter presets
  assert.equal(loadBookmarks(mockStorage).length, DEFAULT_BOOKMARKS.length);

  const camBm = createBookmarkFromCamera(
    {
      lat: 46.01234,
      lng: 7.74567,
      cameraAltitudeM: 3820,
      headingDeg: 215,
      pitchDeg: -24,
    },
    'Zermatt Ridge Sweep',
  );
  assert.equal(camBm.name, 'Zermatt Ridge Sweep');
  assert.equal(camBm.altitudeM, 3820);
  assert.equal(camBm.headingDeg, 215);
  assert.equal(camBm.pitchDeg, -24);

  const fleet = createInitialFleet();
  const car = fleet.find((v) => v.type === 'car')!;
  const vehBm = createBookmarkFromVehicle(car, 'Highway Apex');
  assert.equal(vehBm.name, 'Highway Apex');

  let list = upsertBookmark(loadBookmarks(mockStorage), camBm);
  list = upsertBookmark(list, vehBm);
  saveBookmarks(list, mockStorage);

  const reloaded = loadBookmarks(mockStorage);
  assert.equal(reloaded[0].id, vehBm.id);
  assert.equal(reloaded[1].id, camBm.id);

  // Deleting all preserves explicit empty state
  let emptied = reloaded;
  for (const item of reloaded) {
    emptied = removeBookmark(emptied, item.id);
  }
  saveBookmarks(emptied, mockStorage);
  assert.equal(loadBookmarks(mockStorage).length, 0);
});

test('multi-gear racing engine audio responds to acceleration increase, braking decrease, and vehicle types', () => {
  // Car shifting through gears as speed increases
  const gear1 = computeVehicleGearRpm('car', 28, 85, 16);
  const gear4 = computeVehicleGearRpm('car', 128, 92, 18);
  assert.equal(gear1.gear, 1);
  assert.equal(gear4.gear, 4);

  // Sportbike redline RPM scales higher than car at equivalent racing acceleration
  const fleet = createInitialFleet();
  const car = { ...fleet.find((v) => v.type === 'car')!, speedKmh: 120, throttle: 92, engineRpm: 5400 };
  const bike = { ...fleet.find((v) => v.type === 'bike')!, speedKmh: 145, throttle: 95, engineRpm: 9800 };
  const boat = { ...fleet.find((v) => v.type === 'boat')!, speedKnots: 38, throttle: 85 };

  const carAccel = computePilotWindAudioParams(car, 'clear', { accelKmhPerSec: 22, braking: false });
  const carBrake = computePilotWindAudioParams(
    { ...car, throttle: 15, engineRpm: 2400 },
    'clear',
    { accelKmhPerSec: -20, braking: true },
  );
  assert.ok(carAccel.engineFreqHz > carBrake.engineFreqHz);
  assert.ok(carAccel.engineFilterHz > carBrake.engineFilterHz);
  assert.ok(carBrake.overrunIntensity > 0.4);

  const bikeAccel = computePilotWindAudioParams(bike, 'clear', { accelKmhPerSec: 24 });
  const boatCruise = computePilotWindAudioParams(boat, 'clear');
  assert.ok(bikeAccel.engineFreqHz > carAccel.engineFreqHz);
  assert.equal(boatCruise.engineWaveform, 'triangle');
  assert.ok(boatCruise.wakeNoiseGain > 0.04);
});

test('ambient soundtrack synthesizer shifts chord mood & filter cutoff across time of day and altitude', () => {
  const dayLow = computeAmbientSoundtrackParams(500, 'clear', 13.0);
  const nightHigh = computeAmbientSoundtrackParams(5500, 'clear', 23.0);
  const dusk = computeAmbientSoundtrackParams(1800, 'clouds', 18.5);

  assert.equal(dayLow.mood, 'day');
  assert.equal(nightHigh.mood, 'night');
  assert.equal(dusk.mood, 'dusk');
  assert.notEqual(dayLow.rootFreqHz, nightHigh.rootFreqHz);
  assert.ok(nightHigh.filterHz > 340);
});

test('artificial horizon geometry transforms pitch ladder, negative roll, and slip offset accurately', () => {
  const geom = computeArtificialHorizonGeometry(12.5, 22, -10, 3.2);
  assert.equal(geom.rollTransformDeg, -22);
  assert.equal(geom.pitchTranslatePx, 40);
  assert.ok(geom.rungs.some((r) => r.deg === 30 && !r.dashed && r.label === '+30'));
  assert.ok(geom.rungs.some((r) => r.deg === -20 && r.dashed && r.label === '-20'));
  assert.ok(geom.slipOffsetPx < 0);
  assert.deepEqual(geom.bankScaleDeg, [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]);
});

test('throttle lever state computes travel, power zones, and active acceleration/deceleration feedback', () => {
  const idle = computeThrottleLeverState(8, { decreasing: true });
  assert.equal(idle.zone, 'idle');
  assert.equal(idle.trend, 'decreasing');
  assert.equal(idle.statusLabel, '-THR 8%');

  const ab = computeThrottleLeverState(94, { increasing: true });
  assert.equal(ab.zone, 'afterburner');
  assert.equal(ab.trend, 'increasing');
  assert.equal(ab.statusLabel, '+THR 94%');

  const maxSteady = computeThrottleLeverState(92);
  assert.equal(maxSteady.zone, 'afterburner');
  assert.equal(maxSteady.statusLabel, 'MAX 92%');

  const cut = computeThrottleLeverState(45, { engineFailed: true });
  assert.equal(cut.statusLabel, 'CUT');
});

test('pilot mission JSON export builds schema-valid summary payload and sanitized filenames', () => {
  const fleet = createInitialFleet();
  const plane = fleet.find((v) => v.type === 'aeroplane')!;
  const recorder = new BlackboxRecorder();
  recorder.push(plane, DEFAULT_PILOT_INPUT, 1.0, 'MAVERICK-01');
  const event = recorder.snapshot(plane, 'landing', 'Precision Touchdown', 'Smooth runway arrival', 'MAVERICK-01');

  const payload = buildPilotMissionExport({
    pilotCallsign: ' MAVERICK-01 ',
    proficiency: {
      ...DEFAULT_PROFICIENCY_STATE,
      flightHours: 14.5,
      totalDistanceKm: 420.2,
      landingsCount: 6,
      xp: 850,
      achievements: ['Precision Ace'],
    },
    activeVehicle: plane,
    weather: 'storm',
    blackboxReports: [event],
    exportedAtIso: '2026-12-09T12:00:00.000Z',
  });

  assert.equal(payload.schemaVersion, 1);
  assert.equal(payload.pilotCallsign, 'MAVERICK-01');
  assert.equal(payload.proficiency.flightHours, 14.5);
  assert.equal(payload.blackboxReportsCount, 1);
  assert.equal(payload.activeVehicle?.weather, 'storm');

  const json = serializeMissionExportJson(payload);
  const parsed = JSON.parse(json) as typeof payload;
  assert.equal(parsed.pilotCallsign, 'MAVERICK-01');
  assert.equal(parsed.blackboxReports[0].summary, 'Smooth runway arrival');

  const filename = buildMissionExportFilename('Callsign / #07!', new Date('2026-12-09T12:34:56.000Z'));
  assert.equal(filename, 'terrascope-callsign-07--flight-summary-2026-12-09-12-34-56.json');
});

test('computeTurbulenceHudState classifies calm air, moderate chop, and mountain rotor/downdraft pockets', () => {
  const smooth = computeTurbulenceHudState(0.06, 2, 0, 1200, 900);
  assert.equal(smooth.level, 'SMOOTH');
  assert.equal(smooth.mountainPocketAlert, false);
  assert.equal(smooth.barsActive, 1);

  const moderate = computeTurbulenceHudState(0.45, 13, -120, 1400, 1050);
  assert.equal(moderate.level, 'MODERATE');
  assert.equal(moderate.mountainPocketAlert, false);

  const ridgeShear = computeTurbulenceHudState(0.55, 19, -140, 2600, 1100);
  assert.equal(ridgeShear.mountainPocketAlert, true);
  assert.equal(ridgeShear.pocketLabel, 'MTN WIND SHEAR POCKET');

  const ridgeDowndraft = computeTurbulenceHudState(0.84, 22, -460, 2400, 950);
  assert.equal(ridgeDowndraft.level, 'SEVERE');
  assert.equal(ridgeDowndraft.mountainPocketAlert, true);
  assert.equal(ridgeDowndraft.pocketLabel, 'MTN DOWNDRAFT POCKET');
  assert.equal(ridgeDowndraft.barsActive, 5);
});

test('aircraft descends to real ground contact, detects terrain impact crashes vs safe gear-down touchdowns, and recovers cleanly', () => {
  const fleet = createInitialFleet();
  const basePlane = fleet.find((v) => v.type === 'aeroplane')!;
  const baseHeli = fleet.find((v) => v.type === 'helicopter')!;
  const groundElev = 600;

  // 1. Steep gear-up dive reaches ground contact (aglM = 2.2m) and triggers a crash
  let divePlane: typeof basePlane = {
    ...basePlane,
    altitudeM: groundElev + 36,
    aglM: 36,
    pitchDeg: -14,
    speedKnots: 165,
    landingGearState: 'up',
    landingGearTarget: 'up',
    landingGearProgress: 0,
  };
  for (let i = 0; i < 20 && !divePlane.crashed; i++) {
    divePlane = stepPilotedVehicle(
      divePlane,
      { ...DEFAULT_PILOT_INPUT, pitchDown: true },
      0.15,
      groundElev,
    );
  }
  assert.equal(divePlane.crashed, true);
  assert.ok(divePlane.crashReason && divePlane.crashReason.length > 5);
  assert.ok(divePlane.aglM <= 2.3);
  assert.equal(divePlane.speedKnots, 0);
  assert.equal(divePlane.throttle, 0);

  // Blackbox immediately captures a 'crash' snapshot on transition
  const recorder = new BlackboxRecorder();
  const preCrash = { ...basePlane, altitudeM: groundElev + 20, crashed: false };
  recorder.push(preCrash, DEFAULT_PILOT_INPUT, 1.0, 'ACE-01');
  const crashEvent = recorder.push(divePlane, DEFAULT_PILOT_INPUT, 1.15, 'ACE-01');
  assert.ok(crashEvent !== null);
  assert.equal(crashEvent.type, 'crash');

  // 2. Recover places crashed plane safely airborne again
  const recoveredPlane = recoverCrashedVehicle(divePlane, groundElev);
  assert.equal(recoveredPlane.crashed, false);
  assert.equal(recoveredPlane.crashReason, null);
  assert.equal(recoveredPlane.engineFailed, false);
  assert.ok(recoveredPlane.altitudeM >= groundElev + 420);
  assert.ok(recoveredPlane.speedKnots >= 150);

  // 3. Gentle gear-down flare touches down safely without crashing
  let gentlePlane: typeof basePlane = {
    ...basePlane,
    altitudeM: groundElev + 2.6,
    aglM: 2.6,
    speedKnots: 88,
    throttle: 26,
    pitchDeg: -0.6,
    rollDeg: 0.2,
    landingGearState: 'down',
    landingGearTarget: 'down',
    landingGearProgress: 1,
  };
  gentlePlane = stepPilotedVehicle(gentlePlane, DEFAULT_PILOT_INPUT, 0.15, groundElev);
  // Step once more onto contact if still slightly above
  if (gentlePlane.aglM > 2.25) {
    gentlePlane = stepPilotedVehicle(
      { ...gentlePlane, altitudeM: groundElev + 2.25, pitchDeg: -0.5 },
      DEFAULT_PILOT_INPUT,
      0.15,
      groundElev,
    );
  }
  assert.equal(gentlePlane.crashed, false);

  // 4. Helicopter descends to 1.5m ground contact and recovers safely on R
  let dropHeli: typeof baseHeli = {
    ...baseHeli,
    altitudeM: groundElev + 12,
    aglM: 12,
    speedKnots: 65,
    landingGearState: 'up',
    landingGearTarget: 'up',
    landingGearProgress: 0,
  };
  for (let i = 0; i < 20 && !dropHeli.crashed; i++) {
    dropHeli = stepPilotedVehicle(
      dropHeli,
      { ...DEFAULT_PILOT_INPUT, descend: true },
      0.15,
      groundElev,
    );
  }
  assert.equal(dropHeli.crashed, true);
  assert.ok(dropHeli.aglM <= 1.6);
  const recoveredHeli = recoverCrashedVehicle(dropHeli, groundElev);
  assert.equal(recoveredHeli.crashed, false);
  assert.ok(recoveredHeli.altitudeM >= groundElev + 180);
});

test('stepInterpolatedVehiclePose dead-reckons smoothly between simulation ticks and snaps across teleports', () => {
  const plane = createInitialFleet().find((v) => v.type === 'aeroplane')!;
  const initialPose = stepInterpolatedVehiclePose(null, plane, 0.016, 0);
  assert.equal(initialPose.lat, plane.lat);
  assert.equal(initialPose.altitudeM, plane.altitudeM);

  const turnedTarget = {
    ...plane,
    headingDeg: (plane.headingDeg + 18) % 360,
    altitudeM: plane.altitudeM + 12,
  };
  const blended = stepInterpolatedVehiclePose(initialPose, turnedTarget, 0.016, 0.05);
  assert.ok(blended.altitudeM > initialPose.altitudeM && blended.altitudeM < turnedTarget.altitudeM + 4);
  assert.notEqual(blended.headingDeg, initialPose.headingDeg);

  // Teleport (>450m jump) snaps cleanly without lerping across the continent
  const farTarget = { ...plane, lat: plane.lat + 2.5, lng: plane.lng + 2.5 };
  const snapped = stepInterpolatedVehiclePose(blended, farTarget, 0.016, 0);
  assert.ok(Math.abs(snapped.lat - farTarget.lat) < 0.001);
});

test('computePilotTacticalRadarEntities projects nearby vehicles, waypoints, restricted zones, and steep terrain hazards', () => {
  const fleet = createInitialFleet();
  const plane = fleet.find((v) => v.type === 'aeroplane')!;
  const wp = {
    id: 'wp-1',
    index: 1,
    label: 'WP-1',
    lat: plane.lat + 0.02,
    lng: plane.lng + 0.02,
    elevationM: 650,
    targetAltM: 2100,
  };
  const tactical = analyzeTacticalTerrain(plane.lat, plane.lng, () => 600, 1500);
  const snapshot = computePilotTacticalRadarEntities({
    originVehicle: plane,
    vehicles: fleet,
    waypoints: [wp],
    tacticalAnalysis: tactical,
    rangeMeters: 18_000,
    radiusPx: 64,
    centerPx: 80,
    northUp: false,
  });

  assert.ok(snapshot.vehicles.length >= 1);
  assert.equal(snapshot.waypoints.length, 1);
  assert.ok(snapshot.waypointPolyline.includes('80,80'));
  assert.ok(snapshot.hazards.some((h) => h.kind === 'restricted-zone' || h.kind === 'terrain-peak'));
  assert.ok(snapshot.landingZones.length >= 1);
});

test('tokenizeTickerValue right-anchors digit column keys across width changes for smooth CSS strip transitions', () => {
  const twoDigits = tokenizeTickerValue('99');
  const threeDigits = tokenizeTickerValue('100');
  assert.equal(twoDigits.length, 2);
  assert.equal(threeDigits.length, 3);
  assert.equal(twoDigits[1].key, 'd-pos-0');
  assert.equal(threeDigits[2].key, 'd-pos-0');
  assert.equal(threeDigits[0].digit, 1);

  const signed = tokenizeTickerValue('-355');
  assert.equal(signed[0].kind, 'static');
  assert.equal(signed[0].char, '-');
  assert.equal(signed[1].digit, 3);
  assert.equal(signed[3].digit, 5);
});

test('hudThemes resolve all four publication HUD themes cleanly with fallback palette', () => {
  assert.equal(HUD_THEME_LIST.length, 4);
  assert.equal(resolveHudPalette('amber').id, 'amber');
  assert.equal(resolveHudPalette('cyber').stroke, '#38bdf8');
  assert.equal(resolveHudPalette('white').id, 'white');
  assert.equal(resolveHudPalette(undefined, 'car').id, 'amber');
});

test('vehicleVariants & flightControlSystems support variant tuning, AP HDG/NAV, flaps, ILS/PAPI, and over-G damage', () => {
  assert.ok(getVariantsForVehicleType('aeroplane').length >= 3);
  const jet = getVariantSpec('supersonic-jet');
  assert.ok(jet.maxSpeedMult > 1.5);

  assert.equal(cycleFlapSetting(0, 1), 10);
  assert.equal(cycleFlapSetting(10, 1), 25);
  assert.equal(cycleFlapSetting(40, 1), 40);
  assert.equal(cycleFlapSetting(25, -1), 10);

  const plane = createInitialFleet().find((v) => v.type === 'aeroplane')!;
  const ap = { ...createDefaultAutopilot(plane), enabled: true, hdgHoldDeg: (plane.headingDeg + 25) % 360 };
  const planeWithAp = { ...plane, autopilot: ap };
  const cmd = computeAutopilotCommands(planeWithAp, DEFAULT_PILOT_INPUT, []);
  assert.equal(cmd.active, true);
  assert.ok(cmd.turnCommand > 0.2);

  // Manual stick yields autopilot gracefully
  const manualOverride = computeAutopilotCommands(
    planeWithAp,
    { ...DEFAULT_PILOT_INPUT, turnLeft: true },
    [],
  );
  assert.equal(manualOverride.active, false);

  // ILS + 4-light PAPI near Islamabad airport
  const islRunway = WORLD_AIRPORTS.find((a) => a.regionId === 'islamabad')!;
  const onApproach = {
    ...plane,
    lat: islRunway.lat - 0.03,
    lng: islRunway.lng,
    altitudeM: islRunway.elevationM + 190,
  };
  const ils = computeIlsGuidance(onApproach, WORLD_AIRPORTS);
  assert.ok(ils !== null);
  assert.equal(ils!.papiLights.length, 4);

  // Over-G structural damage + high heat flameout
  const stressed = { ...plane, gForce: 5.8, engineTempC: 126 };
  const dmg = evaluateVehicleDamage(stressed, 1.0, -960);
  assert.ok(dmg.airframeDamagePct > 15);
  assert.equal(dmg.gearDamaged, true);
  assert.equal(dmg.engineFlameout, true);
});

test('TCAS & EGPWS evaluate airborne traffic conflicts and forward terrain clearance VSD', () => {
  const fleet = createInitialFleet();
  const ownship = fleet.find((v) => v.type === 'aeroplane')!;
  const intruder = {
    ...ownship,
    id: 'intruder-1',
    callsign: 'VIPER-9',
    lat: ownship.lat + 0.008,
    lng: ownship.lng,
    altitudeM: ownship.altitudeM + 80,
  };
  const advisory = evaluateTcasConflicts(ownship, [ownship, intruder], []);
  assert.ok(advisory !== null);
  assert.equal(advisory!.level, 'RA_DESCEND');

  const profile = computeEgpwsProfile(
    { ...ownship, altitudeM: 900, verticalSpeedFpm: -600 },
    () => 840,
    10,
    10,
  );
  assert.equal(profile.samples.length, 11);
  assert.equal(profile.alertLevel, 'warning');
});

test('3D wind particle pool advects along meteorological wind vector and preserves finite bounds', () => {
  const cfg = {
    centerLat: 33.72,
    centerLng: 73.06,
    centerAltM: 1800,
    windDirectionDeg: 270, // wind FROM West -> flows East (+lng)
    windSpeedKnots: 28,
    turbulenceIntensity: 0.4,
    weather: 'clouds' as const,
    radiusMeters: 3500,
    count: 24,
  };
  const pool = createWindParticlePool(cfg);
  assert.equal(pool.length, 24);
  const startLng = pool[0].lng;
  stepWindParticlePool(pool, cfg, 0.04, 1.2);
  assert.ok(Number.isFinite(pool[0].lat) && Number.isFinite(pool[0].lng));
  assert.ok(pool[0].lng > startLng || pool[0].ageSec === 0);
  const tail = getWindParticleTrailEndpoint(pool[0], cfg.windDirectionDeg, cfg.windSpeedKnots, cfg.centerLat);
  assert.ok(Number.isFinite(tail.tailLat) && Number.isFinite(tail.tailLng));
});

test('missions engine clears checkpoints, handles manual cargo drops, and completes mission with best time', () => {
  const slalom = MISSION_CATALOG[0];
  let state = startMissionState(slalom, 1000);
  const plane = createInitialFleet().find((v) => v.type === 'aeroplane')!;
  const atGate1 = {
    ...plane,
    lat: slalom.checkpoints[0].lat,
    lng: slalom.checkpoints[0].lng,
    altitudeM: slalom.checkpoints[0].targetAltM,
  };
  const res1 = evaluateMissionProgress(state, atGate1, 5000);
  assert.equal(res1.checkpointCleared, true);
  assert.equal(res1.nextState.currentIndex, 1);

  const medevac = MISSION_CATALOG.find((m) => m.id === 'isl-medevac')!;
  let mState = { ...startMissionState(medevac, 1000), currentIndex: 1 };
  const dropZone = medevac.checkpoints[1];
  const heliAtDrop = { ...plane, type: 'helicopter' as const, lat: dropZone.lat, lng: dropZone.lng, altitudeM: dropZone.targetAltM };
  // Before manual drop, zone doesn't auto-clear
  const preDrop = evaluateMissionProgress(mState, heliAtDrop, 4000);
  assert.equal(preDrop.checkpointCleared, false);
  mState = triggerMissionCargoDrop(preDrop.nextState, heliAtDrop);
  assert.equal(mState.lastDropAccuracyPct, 100);
  const postDrop = evaluateMissionProgress(mState, heliAtDrop, 4500);
  assert.equal(postDrop.checkpointCleared, true);
});

test('flightPlan computes ETE/fuel, applies SID/STAR, and roundtrips GPX & KML XML', () => {
  const waypoints = [
    { id: 'w1', index: 1, label: 'Alpha', lat: 33.71, lng: 73.04, elevationM: 540, targetAltM: 1800 },
    { id: 'w2', index: 2, label: 'Bravo', lat: 33.76, lng: 73.11, elevationM: 760, targetAltM: 2200 },
  ];
  const metrics = computeFlightPlanMetrics(waypoints, 160, 'aeroplane');
  assert.ok(metrics.totalDistanceKm > 6);
  assert.ok(metrics.eteMinutes > 1);
  assert.ok(metrics.estimatedFuelPct > 1);

  const star = applyProcedurePresetToWaypoints(waypoints, 'STAR-ILS', 9000);
  assert.equal(star[1].targetAltM, 760 + 260);

  const doc = {
    id: 'fp-test',
    name: 'Test Route',
    originIcao: 'OPRN',
    destinationIcao: 'OPIS',
    cruiseAltFt: 9000,
    procedurePreset: 'DIRECT' as const,
    waypoints,
  };
  const gpx = exportFlightPlanToGpx(doc);
  const kml = exportFlightPlanToKml(doc);
  const parsedGpx = parseRouteXmlToWaypoints(gpx, () => 550);
  const parsedKml = parseRouteXmlToWaypoints(kml, () => 550);
  assert.equal(parsedGpx.length, 2);
  assert.equal(parsedKml.length, 2);
  assert.equal(parsedGpx[0].label, 'Alpha');
});

test('liveWeather, gamepad deadzones, adaptiveQuality, and extended MultiplayerHub race/waypoint/callout flows work reliably', () => {
  assert.equal(mapWmoCodeToWeatherMode(96, 80, 18), 'storm');
  assert.equal(mapWmoCodeToWeatherMode(73, 70, 12), 'snow');
  const metar = formatMetarString({
    stationLabel: 'ISLAMABAD',
    windDirectionDeg: 245,
    windSpeedKnots: 18,
    visibilityKm: 12,
    temperatureC: 22,
    weatherMode: 'clear',
  });
  assert.ok(metar.includes('24518KT 9999 CAVOK'));

  assert.equal(applyAxisDeadzone(0.08, 0.12), 0);
  assert.ok(applyAxisDeadzone(0.6, 0.12) > 0.5);
  const gpMerged = mergeGamepadIntoPilotInput(DEFAULT_PILOT_INPUT, {
    connected: true,
    id: 'HOTAS',
    rollAxis: 0.45,
    pitchAxis: -0.3,
    throttlePct: 82,
    gearPressedEdge: false,
    flapUpEdge: false,
    flapDownEdge: false,
    apToggleEdge: false,
  });
  assert.equal(gpMerged.analogRoll, 0.45);
  assert.equal(gpMerged.analogThrottle, 82);

  let q = createInitialQualityProfile(false);
  q = stepAdaptiveQuality(q, 24, false);
  assert.ok(q.terrainSse > 4.2);
  assert.ok(q.particleDensity < 1.0);

  const hub = new MultiplayerHub();
  const hostSent: Array<{ type: string }> = [];
  const guestSent: Array<{ type: string }> = [];
  const hostSock = {
    id: 'ws-host',
    sendJson: (p: unknown) => hostSent.push(p as { type: string }),
    close: () => {},
    ping: () => {},
  };
  const guestSock = {
    id: 'ws-guest',
    sendJson: (p: unknown) => guestSent.push(p as { type: string }),
    close: () => {},
    ping: () => {},
  };

  hub.handleMessage(
    hostSock,
    JSON.stringify({
      type: 'session:create',
      pilotId: 'p1',
      callsign: 'ALPHA',
      sessionName: 'Race Wing',
      roomMode: 'race',
      regionId: 'islamabad',
    }),
  );
  const joinedMsg = hostSent.find((m) => m.type === 'session:joined') as
    | { type: string; session?: { code: string } }
    | undefined;
  const code = joinedMsg?.session?.code;
  assert.ok(code && code.length >= 4);

  hub.handleMessage(
    guestSock,
    JSON.stringify({
      type: 'session:join',
      code,
      pilotId: 'p2',
      callsign: 'BRAVO',
      regionId: 'islamabad',
    }),
  );
  hub.handleMessage(
    hostSock,
    JSON.stringify({
      type: 'race:progress',
      checkpointIdx: 2,
      elapsedMs: 14500,
      finished: false,
    }),
  );
  hub.handleMessage(
    hostSock,
    JSON.stringify({
      type: 'radio:callout',
      callout: 'On Final',
    }),
  );
  hub.handleMessage(
    hostSock,
    JSON.stringify({
      type: 'waypoints:share',
      waypoints: [{ id: 'wp1', index: 1, label: 'Gate 1', lat: 33.7, lng: 73.1, elevationM: 500, targetAltM: 1400 }],
    }),
  );

  assert.ok(guestSent.some((m) => m.type === 'race:leaderboard'));
  assert.ok(guestSent.some((m) => m.type === 'radio:callout'));
  assert.ok(guestSent.some((m) => m.type === 'waypoints:shared'));
});

test('cockpit rolling drum formatter pads digits cleanly and handles edge values', () => {
  assert.equal(formatCockpitDrumValue(42, 3), '042');
  assert.equal(formatCockpitDrumValue(9350, 4), '9350');
  assert.equal(formatCockpitDrumValue(125.6, 0), '126');
  assert.equal(formatCockpitDrumValue(-5, 3), '-005');
  assert.equal(formatCockpitDrumValue(Number.NaN, 3), '000');
});

test('Web Speech cockpit helpers format ATC transmissions, select distinct voices, and arbitrate priority', () => {
  const sampleAtc = {
    id: 'atc-1',
    icao: 'OPRN',
    facility: 'OPRN Tower',
    frequencyMhz: '118.10 MHz',
    text: 'MAVERICK-01, fly heading 033°, 9500 ft MSL, altimeter 29.92, 4.2 km.',
    timestamp: '12:00:00',
  };
  const spoken = formatAtcSpeechText(sampleAtc);
  assert.ok(spoken.startsWith('OPRN Tower. '));
  assert.ok(spoken.includes('29 point 92'));
  assert.ok(spoken.includes('9500 feet MSL'));
  assert.ok(spoken.includes('033 degrees'));
  assert.ok(spoken.includes('4 point 2 kilometers'));

  const voices = [
    { name: 'Google UK English Male', lang: 'en-GB' },
    { name: 'Google US English Female', lang: 'en-US' },
    { name: 'French Voice', lang: 'fr-FR' },
  ];
  const atcVoice = selectCockpitVoice(voices, 'atc');
  const copilotVoice = selectCockpitVoice(voices, 'copilot');
  assert.equal(atcVoice?.name, 'Google UK English Male');
  assert.equal(copilotVoice?.name, 'Google US English Female');
  assert.equal(selectCockpitVoice([], 'atc'), null);

  // Priority preemption: emergency always preempts ATC; ATC skips while emergency is speaking
  assert.equal(shouldPreemptOrDeferSpeech('atc', true, 'emergency', 2000, 1800), 'preempt');
  assert.equal(shouldPreemptOrDeferSpeech('emergency', true, 'atc', 2500, 1800), 'skip');
  assert.equal(shouldPreemptOrDeferSpeech('atc', true, 'atc', 2200, 1000), 'skip');
  assert.equal(shouldPreemptOrDeferSpeech('atc', true, 'atc', 5200, 1000), 'preempt');

  // New TCAS & windshear co-pilot emergency callouts
  for (const key of ['tcas_climb', 'tcas_descend', 'tcas_ta', 'windshear'] as const) {
    assert.ok(COPILOT_SNIPPETS[key].length >= 2);
    const first = pickCopilotSnippet(key, null, () => 0.1);
    const second = pickCopilotSnippet(key, first, () => 0.1);
    assert.ok(first.length > 8);
    assert.notEqual(second, first);
  }
});

test('rendering engine directives, adaptive FPS convergence, and asymmetric terrain smoother behave deterministically', () => {
  const hwInitial = createInitialQualityProfile(false);
  const swInitial = createInitialQualityProfile(true);
  assert.ok(swInitial.terrainSse > hwInitial.terrainSse);
  assert.ok(swInitial.particleDensity < hwInitial.particleDensity);

  // Sharp FPS drop takes proportional large SSE step instead of slow creeping
  const degraded = stepAdaptiveQuality(hwInitial, 16, false);
  assert.ok(degraded.terrainSse - hwInitial.terrainSse >= 2.5);
  assert.ok(degraded.particleDensity < hwInitial.particleDensity);

  // Recovery tightens SSE gracefully when FPS holds at target
  const recovered = stepAdaptiveQuality(degraded, 60, false);
  assert.ok(recovered.terrainSse < degraded.terrainSse);

  // Unified render directives: software GL disables heavy shaders/shadows and caps resolution scale; hardware keeps crisp quality
  const swPilotDir = computeRenderEngineDirectives(swInitial, true, 'pilot', false, 2);
  const hwPilotDir = computeRenderEngineDirectives(hwInitial, false, 'pilot', false, 1.2);
  const vrDir = computeRenderEngineDirectives(hwInitial, false, 'pilot', true, 1.5);
  assert.equal(swPilotDir.postProcessEnabled, false);
  assert.equal(swPilotDir.shadowsEnabled, false);
  assert.equal(swPilotDir.fxaaEnabled, false);
  assert.ok(swPilotDir.resolutionScale <= 0.54);
  assert.ok(swPilotDir.pilotRenderIntervalMs >= 60);
  assert.equal(hwPilotDir.postProcessEnabled, true);
  assert.equal(hwPilotDir.shadowsEnabled, true);
  assert.equal(hwPilotDir.pilotRenderIntervalMs, 16);
  assert.ok(hwPilotDir.terrainSse < swPilotDir.terrainSse);
  assert.equal(vrDir.shadowsEnabled, false);
  assert.ok(vrDir.terrainSse > hwPilotDir.terrainSse);

  // Asymmetric ground clearance climbs rapidly on rising ridges and settles slowly across valleys
  const ridgeClimb = stepSmoothedTerrainClearance(500, 620, 0.05);
  const valleyDrop = stepSmoothedTerrainClearance(500, 380, 0.05);
  assert.ok(ridgeClimb - 500 > 500 - valleyDrop);
  assert.equal(stepSmoothedTerrainClearance(500, 1200, 0.016), 1200);

  // Spatial cache keys coalesce ~5m neighbors while distinguishing distant points
  const kA = quantizeTerrainCacheKey(33.712, 73.052);
  const kNear = quantizeTerrainCacheKey(33.71201, 73.05201);
  const kFar = quantizeTerrainCacheKey(33.722, 73.062);
  assert.equal(kA, kNear);
  assert.notEqual(kA, kFar);
});

test('wind GPU buffer packing writes tapered RTC vertices into pre-allocated Float32Array without reallocating', () => {
  const pool = createWindParticlePool({
    centerLat: 33.712,
    centerLng: 73.052,
    centerAltM: 1800,
    windDirectionDeg: 240,
    windSpeedKnots: 28,
    turbulenceIntensity: 0.4,
    weather: 'clear',
    radiusMeters: 3000,
    count: 24,
  });
  const outTuple: [number, number, number] = [0, 0, 0];
  writeWindParticleTrailEndpoint(pool[0], 240, 28, 33.712, outTuple);
  const refEndpoint = getWindParticleTrailEndpoint(pool[0], 240, 28, 33.712);
  assert.ok(Math.abs(outTuple[0] - refEndpoint.tailLat) < 1e-9);
  assert.ok(Math.abs(outTuple[1] - refEndpoint.tailLng) < 1e-9);
  assert.ok(Math.abs(outTuple[2] - refEndpoint.tailAltM) < 1e-9);

  const vbo = new Float32Array(24 * WIND_FLOATS_PER_QUAD);
  const basis = {
    centerLat: 33.712,
    centerLng: 73.052,
    centerAltM: 1800,
    eastEcef: [0, 1, 0] as const,
    northEcef: [0, 0, 1] as const,
    upEcef: [1, 0, 0] as const,
    windDirectionDeg: 240,
    windSpeedKnots: 32,
    turbulenceIntensity: 0.4,
    weather: 'clear' as const,
  };
  const written = packWindStreamRibbonVertices(pool, 10, basis, vbo);
  assert.equal(written, 10);
  // First 10 quads populated with finite non-zero coordinates & valid tail->head alpha gradient
  assert.ok(Number.isFinite(vbo[0]));
  assert.ok(vbo[3] >= 0 && vbo[3] < 0.08); // tail left vertex soft fade-in
  assert.ok(vbo[2 * 4 + 3] > vbo[3] * 4); // head vertex substantially brighter than tail
  // Unwritten tail slots remain untouched at 0
  assert.equal(vbo[10 * WIND_FLOATS_PER_QUAD], 0);
});

test('computeFlightAdaptiveSse relaxes terrain/imagery SSE on high-speed low-AGL sprints and sharpens on approach', () => {
  const hwInitial = createInitialQualityProfile(false);
  const baseDir = computeRenderEngineDirectives(hwInitial, false, 'pilot', false, 1.0);

  const slowApproach = computeFlightAdaptiveSse(baseDir, {
    speedKnots: 45,
    aglM: 90,
    verticalSpeedFpm: -400,
    appMode: 'pilot',
    isSoftwareGl: false,
    vrActive: false,
  });
  const machCanyonSprint = computeFlightAdaptiveSse(baseDir, {
    speedKnots: 480,
    aglM: 180,
    verticalSpeedFpm: 1600,
    appMode: 'pilot',
    isSoftwareGl: false,
    vrActive: false,
  });

  assert.ok(machCanyonSprint.terrainSse > slowApproach.terrainSse + 4);
  assert.ok(machCanyonSprint.imagerySse > slowApproach.imagerySse + 3);
  assert.ok(machCanyonSprint.loadingDescendantLimit < slowApproach.loadingDescendantLimit);
  assert.ok(machCanyonSprint.maxImageryLevel < slowApproach.maxImageryLevel);
});

test('helicopter physics models IGE hover cushion, ETL, VRS warning, and boat/car travel dynamics', () => {
  const fleet = createInitialFleet();
  const baseHeli = {
    ...fleet.find((v) => v.type === 'helicopter')!,
    crashed: false,
    altitudeM: 612,
    aglM: 12,
    speedKnots: 8,
    throttle: 32,
    verticalSpeedFpm: -180,
    fuelPct: 85,
    engineTempC: 72,
  };
  const groundM = 600;

  // Low hover <= 15m AGL triggers IGE cushion while staying below ETL speed
  const igeHeli = stepPilotedVehicle(baseHeli, { ...DEFAULT_PILOT_INPUT, hoverLock: true }, 0.2, groundM);
  assert.equal(igeHeli.groundEffectActive, true);
  assert.equal(igeHeli.etlActive, false);

  // Forward cyclic acceleration accelerates past 16 kt into ETL with forward pitch-down
  const flyingHeli = { ...baseHeli, altitudeM: 900, aglM: 300, speedKnots: 38, throttle: 78 };
  const etlHeli = stepPilotedVehicle(
    flyingHeli,
    { ...DEFAULT_PILOT_INPUT, throttleUp: true },
    0.2,
    groundM,
  );
  assert.equal(etlHeli.etlActive, true);
  assert.ok(etlHeli.pitchDeg < -1.5);

  // Low forward speed + steep sink above IGE triggers Vortex Ring State (VRS) warning
  const vrsInputHeli = {
    ...flyingHeli,
    altitudeM: 900,
    aglM: 300,
    speedKnots: 10,
    verticalSpeedFpm: -1150,
    throttle: 8,
  };
  const vrsHeli = stepPilotedVehicle(
    vrsInputHeli,
    { ...DEFAULT_PILOT_INPUT, descend: true, throttleDown: true, brake: true },
    0.2,
    groundM,
  );
  assert.equal(vrsHeli.vrsWarning, true);

  // Boat & Car travel dynamics stay finite and respond to braking/steering
  const baseCar = {
    ...fleet.find((v) => v.type === 'car')!,
    crashed: false,
    speedKnots: 52,
    speedKmh: 96,
    altitudeM: 602,
    aglM: 0,
    throttle: 55,
  };
  const carBraking = stepPilotedVehicle(baseCar, { ...DEFAULT_PILOT_INPUT, brake: true }, 0.2, groundM);
  assert.ok(carBraking.speedKnots < baseCar.speedKnots);
  assert.ok(carBraking.pitchDeg < 0); // suspension brake dive

  const baseBoat = {
    ...fleet.find((v) => v.type === 'boat')!,
    crashed: false,
    speedKnots: 36,
    throttle: 78,
  };
  const boatPlaning = stepPilotedVehicle(baseBoat, { ...DEFAULT_PILOT_INPUT, throttleUp: true }, 0.2, 0);
  assert.ok(boatPlaning.pitchDeg > 0);
});

test('dual-altitude approach director handles both 3deg high-alt ILS and 6deg low-alt tactical LZ', () => {
  const fleet = createInitialFleet();
  const plane = {
    ...fleet.find((v) => v.type === 'aeroplane')!,
    lat: 33.616,
    lng: 73.12,
    altitudeM: 3400,
    aglM: 2850,
    speedKnots: 165,
  };
  const highIls = computeApproachGuidance(plane, WORLD_AIRPORTS, [], [], 'high-alt-ils');
  assert.ok(highIls);
  assert.equal(highIls.mode, 'high-alt-ils');
  assert.equal(highIls.glideAngleDeg, 3);
  assert.ok(highIls.todDistanceKm > 10);
  assert.ok(highIls.targetVerticalSpeedFpm < -500);

  const heli = {
    ...fleet.find((v) => v.type === 'helicopter')!,
    lat: 33.74,
    lng: 73.06,
    altitudeM: 880,
    aglM: 240,
    speedKnots: 48,
  };
  const lz = [{ id: 'lz-1', label: 'LZ ECHO FLAT', lat: 33.752, lng: 73.072, elevM: 610, status: 'CLEAR' }];
  const lowTac = computeApproachGuidance(heli, WORLD_AIRPORTS, lz, [], 'low-alt-tactical');
  assert.ok(lowTac);
  assert.equal(lowTac.mode, 'low-alt-tactical');
  assert.equal(lowTac.glideAngleDeg, 6);
  assert.equal(lowTac.targetKind, 'landing-zone');
  assert.equal(lowTac.targetLabel, 'LZ ECHO FLAT');
});

test('lightweight zero-texture PBR paint finishes compile compact glTF binaries without raster textures', () => {
  assert.equal(PAINT_FINISH_PRESETS.length, 5);
  for (const preset of PAINT_FINISH_PRESETS) {
    const glb = createVehicleGlbBytes('helicopter', '#38bdf8', preset.id);
    assert.ok(glb.byteLength > 1024 && glb.byteLength < 75_000, `Expected <75KB, got ${glb.byteLength}`);
    const magic = String.fromCharCode(glb[0], glb[1], glb[2], glb[3]);
    assert.equal(magic, 'glTF');
  }
});

test('instrument 2nd-order spring physics exhibits smooth inertial convergence and bounded overshoot', () => {
  let spring = { value: 120, velocity: 0 };
  let maxSeen = 120;
  for (let i = 0; i < 90; i++) {
    spring = stepInstrumentSpring(spring, 180, 1 / 60, {
      stiffness: 92,
      dampingRatio: 0.7,
    });
    if (spring.value > maxSeen) maxSeen = spring.value;
  }
  // Underdamped spring overshoots slightly above 180 then settles near target
  assert.ok(maxSeen > 180 && maxSeen < 190, `Unexpected overshoot ${maxSeen}`);
  assert.ok(Math.abs(spring.value - 180) < 0.8, `Did not converge: ${spring.value}`);

  // Large discontinuity snaps cleanly without runaway velocity
  const snapped = stepInstrumentSpring({ value: 50, velocity: 10 }, 900, 0.016, {
    snapDistance: 200,
  });
  assert.equal(snapped.value, 900);
  assert.equal(snapped.velocity, 0);
});

test('mechanical shutter kinematics animate calibration iris, 10k barber-pole flag, and hazard shutters', () => {
  const bootClosed = computeMechanicalShutterState({
    instrument: 'airspeed',
    sensorEffectiveness: 1.0,
    crashed: false,
    bootProgress: 0,
    altitudeFt: 3200,
    speedKnots: 145,
    stallWarning: false,
    springVelocity: 18,
  });
  assert.equal(bootClosed.bladeClosure, 1);
  assert.equal(bootClosed.upperBladeY, 0);
  assert.equal(bootClosed.lowerBladeY, 0);
  assert.equal(bootClosed.shutterFlagText, 'CAL');
  assert.ok(bootClosed.trendBarPx > 10);
  assert.ok(bootClosed.pointerTiltDeg < 0);

  const lowAlt = computeMechanicalShutterState({
    instrument: 'altimeter',
    sensorEffectiveness: 1.0,
    crashed: false,
    bootProgress: 1,
    altitudeFt: 4500,
    speedKnots: 150,
    stallWarning: false,
    springVelocity: 0,
  });
  assert.equal(lowAlt.bladeClosure, 0);
  assert.equal(lowAlt.tenThousandHatchedRatio, 1);

  const highAlt = computeMechanicalShutterState({
    instrument: 'altimeter',
    sensorEffectiveness: 0.55,
    crashed: false,
    bootProgress: 1,
    altitudeFt: 12500,
    speedKnots: 220,
    stallWarning: false,
    springVelocity: -45,
  });
  assert.equal(highAlt.tenThousandHatchedRatio, 0);
  assert.ok(highAlt.warningFlagRatio > 0.4);
  assert.equal(highAlt.shutterFlagText, 'PITOT');
});

test('volumetric 3D wind filaments build orthogonal crossed planes and intensify under storm weather', () => {
  const clearVis = computeWeatherWindVisuals('clear', 16, 0.2);
  const stormVis = computeWeatherWindVisuals('storm', 16, 0.2);
  assert.ok(stormVis.effectiveSpeedKnots > clearVis.effectiveSpeedKnots * 2);
  assert.ok(stormVis.effectiveTurbulence > clearVis.effectiveTurbulence * 2);
  assert.ok(stormVis.streakLengthMultiplier > clearVis.streakLengthMultiplier);

  const pool = createWindParticlePool({
    centerLat: 33.712,
    centerLng: 73.052,
    centerAltM: 1800,
    windDirectionDeg: 250,
    windSpeedKnots: stormVis.effectiveSpeedKnots,
    turbulenceIntensity: stormVis.effectiveTurbulence,
    weather: 'storm',
    radiusMeters: 3000,
    count: 8,
  });
  const vbo = new Float32Array(8 * WIND_FLOATS_PER_FILAMENT);
  const packed = packWindStreamRibbonVertices(
    pool,
    8,
    {
      centerLat: 33.712,
      centerLng: 73.052,
      centerAltM: 1800,
      eastEcef: [0, 1, 0],
      northEcef: [0, 0, 1],
      upEcef: [1, 0, 0],
      windDirectionDeg: 250,
      windSpeedKnots: stormVis.effectiveSpeedKnots,
      turbulenceIntensity: stormVis.effectiveTurbulence,
      weather: 'storm',
    },
    vbo,
  );
  assert.equal(packed, 8);
  // Orthogonal vertical plane (vertices 4 and 5) spans nonzero height along upEcef = [1, 0, 0] (X coordinate)
  const v4UpX = vbo[4 * 4];
  const v5UpX = vbo[5 * 4];
  assert.ok(v5UpX > v4UpX + 1.5, `Expected vertical volumetric vane span, got ${v4UpX} vs ${v5UpX}`);
});

test('scenic global flight plan presets build safe terrain-cleared waypoints and valid flight metrics', () => {
  assert.ok(SCENIC_FLIGHT_PLAN_PRESETS.length >= 6);
  for (const requiredId of ['grand-canyon', 'swiss-alps', 'mount-fuji']) {
    const preset = getScenicFlightPlanById(requiredId);
    assert.ok(preset, `Missing scenic preset ${requiredId}`);
    const wps = buildWaypointsFromPreset(preset, () => 1400);
    assert.equal(wps.length, 4);
    for (let i = 0; i < wps.length; i++) {
      assert.equal(wps[i].index, i + 1);
      assert.ok(wps[i].targetAltM > wps[i].elevationM, 'Waypoint targetAltM must clear terrain');
    }
    const metrics = computeFlightPlanMetrics(wps, 165, 'aeroplane');
    assert.ok(metrics.totalDistanceKm > 5, `Expected multi-leg distance for ${requiredId}`);
    assert.ok(metrics.eteMinutes > 1);
    assert.ok(metrics.estimatedFuelPct > 0);
  }
});

test('3D vehicle trails smooth splines, ramp ribbon alpha tail-to-head, drop altitude curtains, and emit glowing breadcrumb quads', () => {
  const rawTrail: Array<[number, number, number]> = [
    [73.04, 33.71, 1600],
    [73.05, 33.72, 1850],
    [73.06, 33.73, 2100],
  ];
  const smoothed = buildSmoothedTrailNodes(rawTrail, 73.07, 33.74, 2250, 3);
  // 4 base nodes -> 3 segments * 3 subdivisions + 1 final head node = 10 nodes
  assert.equal(smoothed.length, 10);
  assert.equal(smoothed[smoothed.length - 1].lng, 73.07);
  assert.equal(smoothed[smoothed.length - 1].altM, 2250);

  const ribbonVerts = new Float32Array(2048 * TRAIL_RIBBON_FLOATS_PER_VERTEX);
  const ribbonIndices = new Uint16Array(4096);
  const bcVerts = new Float32Array(128 * 4 * TRAIL_BREADCRUMB_FLOATS_PER_VERTEX);

  const counts = packVehicleTrailBuffers(
    [
      {
        id: 'plane-1',
        type: 'aeroplane',
        colorHex: '#38bdf8',
        isSelected: true,
        trail: rawTrail,
        headLng: 73.07,
        headLat: 33.74,
        headAltM: 2250,
      },
    ],
    {
      centerLat: 33.74,
      centerLng: 73.07,
      centerAltM: 2250,
      eastEcef: [1, 0, 0],
      northEcef: [0, 1, 0],
      upEcef: [0, 0, 1],
      camRightEcef: [1, 0, 0],
      camUpEcef: [0, 0, 1],
      simTimeSec: 12.4,
      exaggeration: 1,
      groundSampler: () => 550,
    },
    ribbonVerts,
    ribbonIndices,
    bcVerts,
  );

  assert.equal(counts.ribbonVertices, 60); // 10 nodes * 6 verts per air node
  assert.ok(counts.ribbonTriangles > 0);
  assert.ok(counts.breadcrumbQuads >= 4);

  // Tail ribbon alpha (node 0, vert 0) = 0, head ribbon alpha (node 9, vert 9*6) > 0.75
  const tailAlpha = ribbonVerts[7];
  const headAlpha = ribbonVerts[9 * 6 * TRAIL_RIBBON_FLOATS_PER_VERTEX + 7];
  assert.equal(tailAlpha, 0);
  assert.ok(headAlpha > 0.75, `Expected bright head alpha, got ${headAlpha}`);

  // Cross-strip edge coordinate spans [-1, +1] for anti-aliased shader feathering
  assert.equal(ribbonVerts[3], -1);
  assert.equal(ribbonVerts[TRAIL_RIBBON_FLOATS_PER_VERTEX + 3], 1);

  // Altitude curtain bottom vertex (index 5 within each 6-vertex slice) fades completely to 0
  const curtainBottomAlpha = ribbonVerts[(9 * 6 + 5) * TRAIL_RIBBON_FLOATS_PER_VERTEX + 7];
  assert.equal(curtainBottomAlpha, 0);

  // Pilot 3D Chase suppresses the vertical altitude-drop curtain (4 verts/node instead of 6)
  const noCurtainCounts = packVehicleTrailBuffers(
    [
      {
        id: 'plane-1',
        type: 'aeroplane',
        colorHex: '#38bdf8',
        isSelected: true,
        trail: rawTrail,
        headLng: 73.07,
        headLat: 33.74,
        headAltM: 2250,
        suppressCurtain: true,
      },
    ],
    {
      centerLat: 33.74,
      centerLng: 73.07,
      centerAltM: 2250,
      eastEcef: [1, 0, 0],
      northEcef: [0, 1, 0],
      upEcef: [0, 0, 1],
      camRightEcef: [1, 0, 0],
      camUpEcef: [0, 0, 1],
      simTimeSec: 12.4,
      exaggeration: 1,
      groundSampler: () => 550,
    },
    ribbonVerts,
    ribbonIndices,
    bcVerts,
  );
  assert.equal(noCurtainCounts.ribbonVertices, 40); // 10 nodes * 4 verts (no drop curtain)
  assert.ok(noCurtainCounts.breadcrumbQuads >= 4);

  // Breadcrumb quad corners carry UV [-1..+1] and positive radial glow alpha
  assert.equal(bcVerts[3], -1);
  assert.equal(bcVerts[4], -1);
  assert.equal(bcVerts[2 * TRAIL_BREADCRUMB_FLOATS_PER_VERTEX + 3], 1);
  assert.equal(bcVerts[2 * TRAIL_BREADCRUMB_FLOATS_PER_VERTEX + 4], 1);
  assert.ok(bcVerts[8] > 0.1);

  // When headingDeg is supplied, trail trims any future/inside-fuselage points ahead of tailOffsetM
  const headLat = 33.74;
  const headLng = 73.07;
  const metersPerDegLat = 111_320;
  const trimmedCounts = packVehicleTrailBuffers(
    [
      {
        id: 'jet-1',
        type: 'fighter',
        colorHex: '#38bdf8',
        isSelected: true,
        trail: [
          [headLng, headLat - 300 / metersPerDegLat, 2250],
          [headLng, headLat - 120 / metersPerDegLat, 2250],
          [headLng, headLat - 8 / metersPerDegLat, 2250], // inside fuselage -> trimmed
          [headLng, headLat + 140 / metersPerDegLat, 2250], // ahead of nose -> trimmed
        ],
        headLng,
        headLat,
        headAltM: 2250,
        headHeadingDeg: 0, // flying due North (+Y in northEcef=[0,1,0])
        tailOffsetM: 24,
      },
    ],
    {
      centerLat: headLat,
      centerLng: headLng,
      centerAltM: 2250,
      eastEcef: [1, 0, 0],
      northEcef: [0, 1, 0],
      upEcef: [0, 0, 1],
      camRightEcef: [1, 0, 0],
      camUpEcef: [0, 0, 1],
      simTimeSec: 12.4,
      exaggeration: 1,
      groundSampler: () => 550,
    },
    ribbonVerts,
    ribbonIndices,
    bcVerts,
  );
  assert.ok(trimmedCounts.ribbonVertices > 0);
  for (let v = 0; v < trimmedCounts.ribbonVertices; v++) {
    const northPos = ribbonVerts[v * TRAIL_RIBBON_FLOATS_PER_VERTEX + 1];
    assert.ok(
      northPos <= -23.5,
      `Expected all ribbon vertices astern of -24m tailcone, found north=${northPos}`,
    );
  }
});

test('NVG EFIS monochrome mode overrides all 4 HUD themes with green phosphor palette', () => {
  assert.equal(HUD_THEME_LIST.length, 4);
  for (const theme of HUD_THEME_LIST) {
    const day = resolveEffectiveHudPalette(theme.id, 'fighter', false);
    assert.equal(day.stroke, theme.stroke);
    const nvg = resolveEffectiveHudPalette(theme.id, 'fighter', true);
    assert.equal(nvg.stroke, NVG_EFIS_PALETTE.stroke);
    assert.equal(nvg.text, NVG_EFIS_PALETTE.text);
  }
});

test('microburst and severe windshear hazard classifier escalates properly', () => {
  const calm = evaluateMicroburstWindshear(-90, 5, 0.18, 1200, 'clear');
  assert.equal(calm.alert, 'none');
  assert.equal(calm.microburstActive, false);

  const shear = evaluateMicroburstWindshear(-340, 14, 0.55, 800, 'rain');
  assert.equal(shear.alert, 'windshear');
  assert.equal(shear.microburstActive, false);

  const micro = evaluateMicroburstWindshear(-460, 26, 0.88, 1400, 'storm');
  assert.equal(micro.alert, 'microburst');
  assert.equal(micro.microburstActive, true);
});

test('all 7 vehicle glTF GLB models plus interceptor missile compile compact valid glTF binaries', () => {
  const types = [
    'aeroplane',
    'fighter',
    'helicopter',
    'balloon',
    'boat',
    'car',
    'bike',
  ] as const;
  for (const t of types) {
    const glb = createVehicleGlbBytes(t, '#38bdf8', 'metallic');
    assert.ok(glb.byteLength > 1024 && glb.byteLength < 75_000, `${t} GLB too large: ${glb.byteLength}`);
    assert.equal(String.fromCharCode(glb[0], glb[1], glb[2], glb[3]), 'glTF');
  }
  const missileGlb = createMissileGlbBytes();
  assert.ok(missileGlb.byteLength > 512 && missileGlb.byteLength < 75_000);
  assert.equal(String.fromCharCode(missileGlb[0], missileGlb[1], missileGlb[2], missileGlb[3]), 'glTF');
});

test('supersonic fighter accelerates past Mach 1 with afterburner and balloon responds to burner heat & wind drift', () => {
  const fleet = createInitialFleet();
  const fighter = fleet.find((v) => v.type === 'fighter');
  const balloon = fleet.find((v) => v.type === 'balloon');
  assert.ok(fighter, 'Expected fighter in starter fleet');
  assert.ok(balloon, 'Expected balloon in starter fleet');

  let jet: ReturnType<typeof createInitialFleet>[number] = {
    ...fighter,
    crashed: false,
    throttle: 96,
    speedKnots: 640,
    altitudeM: 5200,
    aglM: 4600,
  };
  for (let i = 0; i < 12; i++) {
    jet = stepPilotedVehicle(jet, { ...DEFAULT_PILOT_INPUT, throttleUp: true }, 0.25, 600);
  }
  assert.equal(jet.afterburnerActive, true);
  assert.ok(jet.speedKnots > 661.5, `Expected supersonic speed > 661.5 KT, got ${jet.speedKnots}`);

  let bal: ReturnType<typeof createInitialFleet>[number] = {
    ...balloon,
    crashed: false,
    burnerTempC: 92,
    throttle: 85,
    altitudeM: 1200,
    aglM: 600,
    lat: 33.71,
    lng: 73.05,
  };
  const startLat = bal.lat;
  const startLng = bal.lng;
  for (let i = 0; i < 8; i++) {
    bal = stepPilotedVehicle(bal, { ...DEFAULT_PILOT_INPUT, pitchUp: true }, 0.25, 600);
  }
  assert.ok((bal.burnerTempC ?? 0) > 95, `Expected burner temp rise, got ${bal.burnerTempC}`);
  assert.ok(bal.verticalSpeedFpm > 0, `Expected positive climb FPM, got ${bal.verticalSpeedFpm}`);
  assert.ok(
    Math.hypot(bal.lat - startLat, bal.lng - startLng) > 1e-5,
    'Expected balloon wind drift displacement',
  );
});

test('restricted airspace SAM interceptors acquire lock, launch homing missile, and are decoyed by flares', () => {
  const zone = RESTRICTED_ZONES[0];
  const fleet = createInitialFleet();
  const jet = {
    ...fleet.find((v) => v.type === 'fighter')!,
    lat: zone.lat,
    lng: zone.lng,
    altitudeM: Math.min(zone.maxAltM - 400, 2200),
    aglM: 1500,
    headingDeg: 90,
    speedKnots: 420,
    flaresRemaining: 12,
    crashed: false,
  };

  let missiles = [] as ReturnType<typeof stepRestrictedZoneInterceptors>['missiles'];
  let rwr = 0;
  let maxRwr = 0;
  let launched = false;
  for (let i = 0; i < 8; i++) {
    const step = stepRestrictedZoneInterceptors(missiles, jet, 0.35, 10 + i * 0.35, rwr);
    missiles = step.missiles;
    rwr = step.rwrLockPct;
    maxRwr = Math.max(maxRwr, rwr);
    if (step.launchedNew) launched = true;
  }
  assert.equal(launched, true);
  assert.ok(maxRwr >= 0.25 && rwr > 0);
  const tracking = missiles.filter((m) => m.status === 'tracking');
  assert.ok(tracking.length >= 1, 'Expected at least 1 active tracking SAM interceptor');

  // Deploying flares near tracking missile decoys it off course
  const decoyRes = deployCountermeasureFlares(missiles, jet);
  assert.ok(decoyRes.decoyedCount >= 1 || decoyRes.missiles.some((m) => m.status === 'evaded'));
});

test('ElevationLruCache enforces bounded size, promotes hits, and evicts least-recently-used keys', () => {
  const cache = new ElevationLruCache(64);
  for (let i = 0; i < 64; i++) {
    cache.set(i, i * 10);
  }
  assert.equal(cache.size, 64);

  // Touch key 0 so it becomes MRU; key 1 is now the oldest entry
  assert.equal(cache.get(0), 0);

  // Inserting key 64 should evict key 1 while preserving key 0
  cache.set(64, 640);
  assert.equal(cache.size, 64);
  assert.equal(cache.get(1), undefined);
  assert.equal(cache.get(0), 0);
  assert.equal(cache.get(64), 640);

  // Updating an existing key preserves size and updates value
  cache.set(64, 999);
  assert.equal(cache.size, 64);
  assert.equal(cache.get(64), 999);

  cache.clear();
  assert.equal(cache.size, 0);
});

test('stepAdaptiveQuality preserves object reference when FPS and directives stabilize, and tileCacheSize scales cleanly', () => {
  const ultra = {
    enabled: true,
    targetFps: 60 as const,
    currentFps: 60,
    terrainSse: 2.2,
    particleDensity: 1.0,
    tierLabel: 'Ultra' as const,
  };
  const sameRef = stepAdaptiveQuality(ultra, 60, false);
  assert.equal(sameRef, ultra);

  const balanced = createInitialQualityProfile(false);
  const perf = { ...balanced, tierLabel: 'Performance' as const, terrainSse: 8.2, particleDensity: 0.45 };
  const dUltra = computeRenderEngineDirectives(ultra, false, 'pilot', false, 1);
  const dBalanced = computeRenderEngineDirectives(balanced, false, 'pilot', false, 1);
  const dPerf = computeRenderEngineDirectives(perf, false, 'pilot', false, 1);

  assert.equal(dUltra.tileCacheSize, 512);
  assert.equal(dBalanced.tileCacheSize, 384);
  assert.equal(dPerf.tileCacheSize, 224);
  assert.ok(dPerf.pilotRenderIntervalMs > dBalanced.pilotRenderIntervalMs);
});

test('packVehicleTrailBuffers reuses module scratch buffers deterministically across long and short trails', () => {
  const ribbonVerts = new Float32Array(MAX_TRAIL_RIBBON_VERTICES * TRAIL_RIBBON_FLOATS_PER_VERTEX);
  const ribbonIndices = new Uint16Array(MAX_TRAIL_RIBBON_INDICES);
  const breadVerts = new Float32Array(MAX_TRAIL_BREADCRUMB_QUADS * 4 * TRAIL_BREADCRUMB_FLOATS_PER_VERTEX);

  const basis = {
    centerLat: 33.74,
    centerLng: 73.05,
    centerAltM: 2200,
    eastEcef: [1, 0, 0] as const,
    northEcef: [0, 1, 0] as const,
    upEcef: [0, 0, 1] as const,
    camRightEcef: [1, 0, 0] as const,
    camUpEcef: [0, 0, 1] as const,
    simTimeSec: 12.5,
    exaggeration: 1,
  };

  // Large air trail first (grows scratch buffers)
  const longTrail: Array<[number, number, number]> = [];
  for (let i = 0; i < 40; i++) {
    longTrail.push([73.05 + i * 0.001, 33.74 + i * 0.0005, 2200 + i * 10]);
  }
  const resLong = packVehicleTrailBuffers(
    [
      {
        id: 'jet-1',
        type: 'fighter',
        colorHex: '#38bdf8',
        isSelected: true,
        trail: longTrail,
        headLng: 73.091,
        headLat: 33.761,
        headAltM: 2610,
        headHeadingDeg: 62,
      },
    ],
    basis,
    ribbonVerts,
    ribbonIndices,
    breadVerts,
  );
  assert.ok(resLong.ribbonVertices > 200);
  assert.ok(resLong.ribbonIndices > 300);
  assert.ok(resLong.breadcrumbQuads > 4);

  // Short boat + car trail second (must pack cleanly without stale scratch bleed)
  const resShort = packVehicleTrailBuffers(
    [
      {
        id: 'boat-1',
        type: 'boat',
        colorHex: '#0ea5e9',
        isSelected: false,
        trail: [
          [73.04, 33.73, 520],
          [73.042, 33.731, 520],
          [73.044, 33.732, 520],
        ],
        headLng: 73.046,
        headLat: 33.733,
        headAltM: 520,
        headHeadingDeg: 70,
      },
      {
        id: 'car-1',
        type: 'car',
        colorHex: '#f59e0b',
        isSelected: true,
        trail: [
          [73.05, 33.74, 580],
          [73.051, 33.741, 582],
        ],
        headLng: 73.052,
        headLat: 33.742,
        headAltM: 584,
      },
    ],
    basis,
    ribbonVerts,
    ribbonIndices,
    breadVerts,
  );
  assert.ok(resShort.ribbonVertices > 0 && resShort.ribbonVertices < resLong.ribbonVertices);
  assert.ok(resShort.ribbonIndices > 0 && resShort.ribbonIndices < resLong.ribbonIndices);
  for (let i = 0; i < resShort.ribbonVertices * TRAIL_RIBBON_FLOATS_PER_VERTEX; i++) {
    assert.ok(Number.isFinite(ribbonVerts[i]), `Expected finite ribbon vertex scalar at ${i}`);
  }

  // Memoized hex color parsing returns identical values across repeated calls
  assert.deepEqual(parseHexColorRgb('#38bdf8'), parseHexColorRgb('#38bdf8'));
  assert.deepEqual(parseHexColorRgb('#fb0'), [1, 187 / 255, 0]);
});

test('low-end hardware frustum culling, fog SSE, dynamic near plane, and requestRenderMode scale for peak stability', () => {
  const swProfile = createInitialQualityProfile(true);
  const hwProfile = createInitialQualityProfile(false);
  const swDir = computeRenderEngineDirectives(swProfile, true, 'pilot', false, 1.5);
  const hwDir = computeRenderEngineDirectives(hwProfile, false, 'pilot', false, 1.0);

  assert.equal(swDir.cullPrimitives, true);
  assert.equal(hwDir.cullPrimitives, true);
  assert.ok(swDir.fogSseFactor > hwDir.fogSseFactor);
  assert.ok(swDir.frustumFarToNearRatio > hwDir.frustumFarToNearRatio);
  assert.ok(swDir.tileLoadCooldownMs >= 200);
  assert.ok(swDir.gpuParticleBudgetScale < hwDir.gpuParticleBudgetScale);

  // Dynamic frustum near scales smoothly in orbital explore while keeping road/cockpit crisp
  const roadNear = computeDynamicFrustumNearM('pilot', 'road', 1, 1.8);
  const orbitalNear = computeDynamicFrustumNearM('explore', 'chase', 22_000, 1.8);
  assert.ok(roadNear < 0.6);
  assert.ok(orbitalNear > 40 && orbitalNear <= 95);

  // Request render mode relaxes tile cooldown & max render time on low-end GPUs
  const lowActive = computeRequestRenderSettings(false, true, true);
  const hiActive = computeRequestRenderSettings(false, false, true);
  assert.equal(lowActive.requestRenderMode, true);
  assert.equal(lowActive.maximumRenderTimeChange, Infinity);
  assert.ok(lowActive.tileCooldownMs > hiActive.tileCooldownMs);
  assert.ok(hiActive.maximumRenderTimeChange < 1);
});

test('GPU precipitation, wind vortex, and contrail vertex packers generate compact static/dynamic GPU buffers', () => {
  const precipSeeds = new Float32Array(MAX_PRECIP_GPU_PARTICLES * PRECIP_FLOATS_PER_QUAD);
  const precipCount = packPrecipitationSeedVertices(128, precipSeeds);
  assert.equal(precipCount, 128);
  assert.ok(precipSeeds[0] >= 0 && precipSeeds[0] <= 1);
  assert.ok(precipSeeds[1] >= 0 && precipSeeds[1] <= 1);
  assert.ok(precipSeeds[2] >= 0 && precipSeeds[2] <= 1);
  assert.equal(precipSeeds[3], -1);
  assert.equal(precipSeeds[PRECIP_FLOATS_PER_VERTEX + 3], 1);
  assert.equal(precipSeeds[2 * PRECIP_FLOATS_PER_VERTEX + 4], 1);

  const windSeeds = new Float32Array(32 * WIND_GPU_SEED_FLOATS_PER_FILAMENT);
  const windCount = packWindVortexGpuSeedVertices(32, windSeeds);
  assert.equal(windCount, 32);
  // Horizontal vane tail->head endFlag and plane sign (+/-1), vertical vane plane sign (+/-2)
  assert.equal(windSeeds[3], 0);
  assert.equal(windSeeds[4], 1);
  assert.equal(windSeeds[2 * WIND_GPU_SEED_FLOATS_PER_VERTEX + 3], 1);
  assert.equal(windSeeds[4 * WIND_GPU_SEED_FLOATS_PER_VERTEX + 4], -2);
  assert.equal(windSeeds[5 * WIND_GPU_SEED_FLOATS_PER_VERTEX + 4], 2);

  const contrailVerts = new Float32Array(MAX_CONTRAIL_VERTICES * CONTRAIL_FLOATS_PER_VERTEX);
  const contrailIndices = new Uint16Array(MAX_CONTRAIL_INDICES);
  const packedContrail = packContrailVortexSamples(
    [
      { lng: 73.05, lat: 33.71, altM: 1800, bornTimeSec: 10.0 },
      { lng: 73.052, lat: 33.712, altM: 1810, bornTimeSec: 10.5 },
      { lng: 73.054, lat: 33.714, altM: 1820, bornTimeSec: 11.0 },
    ],
    [
      { lng: 73.0504, lat: 33.7098, altM: 1800, bornTimeSec: 10.0 },
      { lng: 73.0524, lat: 33.7118, altM: 1810, bornTimeSec: 10.5 },
      { lng: 73.0544, lat: 33.7138, altM: 1820, bornTimeSec: 11.0 },
    ],
    33.714,
    73.054,
    1820,
    1.75,
    0,
    contrailVerts,
    contrailIndices,
    {
      enabled: true,
      lat: 33.714,
      lng: 73.054,
      groundAltM: 550,
      radiusM: 22,
      simTimeSec: 11.0,
    },
  );
  // 2 strips * 3 samples * 2 verts (12) + 21 ring pairs * 2 verts (42) = 54 vertices
  assert.equal(packedContrail.vertexCount, 54);
  // 2 strips * 2 quads * 6 indices (24) + 20 ring quads * 6 indices (120) = 144 indices
  assert.equal(packedContrail.indexCount, 144);
  for (let i = 0; i < packedContrail.vertexCount * CONTRAIL_FLOATS_PER_VERTEX; i++) {
    assert.ok(Number.isFinite(contrailVerts[i]), `Expected finite contrail vertex at ${i}`);
  }
});

test('unwrapCompassHeadingDeg unwraps 359 <-> 001 deg continuously for CSS spring ribbons', () => {
  const start = unwrapCompassHeadingDeg(null, 355);
  assert.equal(start, 355);

  // Turning right 10 deg across North should advance +10 to 365 rather than snapping -350
  const crossRight = unwrapCompassHeadingDeg(start, 5);
  assert.equal(crossRight, 365);

  // Turning left 10 deg back across North should return cleanly to 355
  const crossLeft = unwrapCompassHeadingDeg(crossRight, 355);
  assert.equal(crossLeft, 355);

  // Second full right rotation keeps continuous world coordinate
  const nextTurn = unwrapCompassHeadingDeg(crossRight, 15);
  assert.equal(nextTurn, 375);
});

test('computeInstrumentNeonStatus resolves glowing neon badge labels and tones across telemetry states', () => {
  const hdgLive = computeInstrumentNeonStatus({
    instrument: 'compass',
    crashed: false,
    sensorDegraded: false,
    hudAccentHex: '#38bdf8',
  });
  assert.equal(hdgLive.label, 'HDG LIVE');
  assert.equal(hdgLive.tone, 'nominal');
  assert.equal(hdgLive.pulsing, false);

  const hdgLock = computeInstrumentNeonStatus({
    instrument: 'compass',
    crashed: false,
    sensorDegraded: false,
    autopilotEnabled: true,
  });
  assert.equal(hdgLock.label, 'HDG LOCK');
  assert.equal(hdgLock.tone, 'locked');

  const navTrk = computeInstrumentNeonStatus({
    instrument: 'compass',
    crashed: false,
    sensorDegraded: false,
    autopilotEnabled: true,
    autopilotNavMode: true,
  });
  assert.equal(navTrk.label, 'NAV TRK');
  assert.equal(navTrk.tone, 'locked');

  const altHold = computeInstrumentNeonStatus({
    instrument: 'altimeter',
    crashed: false,
    sensorDegraded: false,
    autopilotEnabled: true,
    verticalSpeedFpm: 800,
  });
  assert.equal(altHold.label, 'ALT HOLD');
  assert.equal(altHold.tone, 'locked');

  const altClimb = computeInstrumentNeonStatus({
    instrument: 'altimeter',
    crashed: false,
    sensorDegraded: false,
    verticalSpeedFpm: 1200,
  });
  assert.equal(altClimb.label, 'CLIMB');
  assert.equal(altClimb.tone, 'climbing');

  const altDescent = computeInstrumentNeonStatus({
    instrument: 'altimeter',
    crashed: false,
    sensorDegraded: false,
    verticalSpeedFpm: -950,
  });
  assert.equal(altDescent.label, 'DESCENT');
  assert.equal(altDescent.tone, 'descending');

  const pitotIce = computeInstrumentNeonStatus({
    instrument: 'altimeter',
    crashed: false,
    sensorDegraded: true,
  });
  assert.equal(pitotIce.label, 'PITOT ICE');
  assert.equal(pitotIce.tone, 'warning');
  assert.equal(pitotIce.pulsing, true);

  const inop = computeInstrumentNeonStatus({
    instrument: 'compass',
    crashed: true,
    sensorDegraded: false,
  });
  assert.equal(inop.label, 'INOP');
  assert.equal(inop.tone, 'critical');
  assert.equal(inop.pulsing, true);
});

test('spectral imagery filters differentiate NDVI vegetation, Infrared thermal, and VIIRS Nighttime Lights', () => {
  assert.equal(IMAGERY_FILTER_OPTIONS.length, 4);
  const irSpec = getImageryFilterSpec('infrared');
  const ndviSpec = getImageryFilterSpec('ndvi');
  const lightsSpec = getImageryFilterSpec('night-lights');

  assert.equal(irSpec.shaderModeIndex, 1);
  assert.equal(ndviSpec.shaderModeIndex, 2);
  assert.equal(lightsSpec.shaderModeIndex, 3);
  assert.ok(lightsSpec.nightLightsAlpha > 0.8);
  assert.ok(lightsSpec.layerBrightness < 0.7);

  // NDVI should map lush green canopy to strong NIR/crimson vs barren soil vs deep ocean
  const [vegR, vegG] = applySpectralFilterRgb('ndvi', 32, 175, 42);
  const [barrenR, barrenG, barrenB] = applySpectralFilterRgb('ndvi', 148, 128, 112);
  const [seaR, seaG, seaB] = applySpectralFilterRgb('ndvi', 20, 46, 128);
  assert.ok(vegR > barrenR || vegG !== barrenG);
  assert.ok(seaB > seaR && seaB > seaG);

  // Infrared thermal maps sunlit hot peaks (yellow-white) higher in R/G than cool basins (indigo/violet)
  const [hotR, hotG, hotB] = applySpectralFilterRgb('infrared', 220, 200, 110);
  const [, , warmB] = applySpectralFilterRgb('infrared', 180, 120, 75);
  const [coolR, coolG, coolB] = applySpectralFilterRgb('infrared', 48, 88, 128);
  assert.ok(hotR > coolR && hotG > coolG);
  assert.ok(coolB > warmB && hotB > warmB);

  // Nighttime Lights hub radiance peaks strongly over Islamabad and Dubai vs open mid-ocean
  const islamabadLights = sampleNightLightsIntensity(33.715, 73.055);
  const dubaiLights = sampleNightLightsIntensity(25.2, 55.27);
  const pacificOcean = sampleNightLightsIntensity(0.0, -140.0);
  assert.ok(islamabadLights > 0.85, `Expected strong city lights in Islamabad, got ${islamabadLights}`);
  assert.ok(dubaiLights > 0.85, `Expected strong city lights in Dubai, got ${dubaiLights}`);
  assert.ok(pacificOcean < 0.2, `Expected dark mid-ocean radiance, got ${pacificOcean}`);
});

test('forward terrain radar scans flank corridors, computes warning/caution TAWS buffers, and estimates time-to-impact', () => {
  const fleet = createInitialFleet();
  const basePlane = fleet.find((v) => v.type === 'aeroplane') ?? fleet[0];
  const levelFlight = {
    ...basePlane,
    lat: 35.0,
    lng: 74.0,
    headingDeg: 0,
    altitudeM: 1800,
    speedKnots: 194.384, // ~100 m/s
    verticalSpeedFpm: -1181, // ~ -6 m/s descent
  };

  // Flat terrain at 1500m except an off-center ridge on the +2 deg flank around 5 km ahead
  const corridorSampler = (lat: number, lng: number) => {
    const distNorthM = (lat - 35.0) * 111_320;
    const distEastM = (lng - 74.0) * 111_320 * Math.cos((35.0 * Math.PI) / 180);
    if (distNorthM > 4500 && distNorthM < 6500 && distEastM > 80) {
      return 1920;
    }
    return 1400;
  };

  const radar20 = computeEgpwsProfile(levelFlight, corridorSampler, 20, 20);
  assert.equal(radar20.horizonKm, 20);
  assert.equal(radar20.samples.length, 21);
  assert.equal(radar20.maxTerrainElevM, 1920);
  assert.equal(radar20.alertLevel, 'warning');
  assert.equal(radar20.statusText, 'PULL UP');
  assert.ok(
    radar20.timeToImpactSec !== null && radar20.timeToImpactSec > 0 && radar20.timeToImpactSec <= 65,
    `Expected TTC <= 65s, got ${radar20.timeToImpactSec}`,
  );
  const peakSample = radar20.samples.find((s) => s.corridorPeakElevM === 1920);
  assert.ok(peakSample, 'Expected flank corridor ridge sample to be captured');
  assert.equal(peakSample.warningFloorM, 1920 + 120);
  assert.equal(peakSample.cautionFloorM, 1920 + 320);

  // High altitude clear check across 5km horizon
  const clearFlight = { ...levelFlight, altitudeM: 4200, verticalSpeedFpm: 0 };
  const radar5 = computeEgpwsProfile(clearFlight, () => 1200, 5, 10);
  assert.equal(radar5.horizonKm, 5);
  assert.equal(radar5.alertLevel, 'safe');
  assert.equal(radar5.statusText, 'TERRAIN CLEAR');
  assert.equal(radar5.timeToImpactSec, null);
});

test('high-altitude wind stratum resolver configures jet stream, mid troposphere, boundary layer, and orbital column speeds', () => {
  const lowBand = resolveWindAltitudeBandSpec('low', 200, 1500, false);
  const midBand = resolveWindAltitudeBandSpec('mid', 200, 25000, false);
  const jetBand = resolveWindAltitudeBandSpec('jetstream', 200, 120000, false);
  const allOrbital = resolveWindAltitudeBandSpec('all', 200, 80000, false);

  assert.equal(lowBand.layer, 'low');
  assert.ok(lowBand.centerAltM < 2000);
  assert.equal(lowBand.speedMultiplier, 1.0);

  assert.equal(midBand.layer, 'mid');
  assert.ok(midBand.centerAltM >= 4000 && midBand.centerAltM <= 6500);
  assert.ok(midBand.speedMultiplier > lowBand.speedMultiplier);

  assert.equal(jetBand.layer, 'jetstream');
  assert.ok(jetBand.centerAltM >= 9500);
  assert.ok(jetBand.speedMultiplier > 2.0);
  assert.equal(jetBand.stratumColorMix, 1.0);

  assert.equal(allOrbital.layer, 'all');
  assert.ok(allOrbital.boxHeightM >= 10000);
});

test('dynamic 2-axis G-force physics computes vertical (Nz) and lateral (Ny) centrifugal loads during aerobatics and cornering', () => {
  const fleet = createInitialFleet();
  const fighter = {
    ...(fleet.find((v) => v.type === 'fighter') ?? fleet[0]),
    speedKnots: 460,
    pitchDeg: 0,
    rollDeg: 0,
    verticalSpeedFpm: 0,
    turbulenceIntensity: 0,
    gustCrosswindKnots: 0,
    gForce: 1.0,
    verticalG: 1.0,
    lateralG: 0,
  };

  // Level straight flight settles near +1.0 Nz and ~0.0 Ny
  const level = computeGForceComponents(fighter, 0, 0, 0.4);
  assert.ok(Math.abs(level.verticalG - 1.0) < 0.08);
  assert.ok(Math.abs(level.lateralG) < 0.08);

  // Aggressive 65 deg right bank + high turn & pull-up yields strong +Nz and right lateral +Ny
  const aerobatic = computeGForceComponents(
    {
      ...fighter,
      rollDeg: 65,
      pitchDeg: 28,
      verticalSpeedFpm: 4200,
      turbulenceIntensity: 0.4,
      gustCrosswindKnots: 18,
    },
    48,
    24,
    0.5,
  );
  assert.ok(aerobatic.verticalG > 4.0, `Expected high +Nz in hard bank pull, got ${aerobatic.verticalG}`);
  assert.ok(aerobatic.lateralG > 0.6, `Expected lateral Ny > 0.6 in aggressive snap turn, got ${aerobatic.lateralG}`);

  // Sharp nose pushover drops Nz below 1.0G (negative / unloaded G)
  const pushover = computeGForceComponents(
    { ...fighter, rollDeg: 0, pitchDeg: -22, verticalG: 1.0 },
    0,
    -42,
    0.5,
  );
  assert.ok(pushover.verticalG < 0.4, `Expected sub-0.4G unloaded pushover Nz, got ${pushover.verticalG}`);

  // Fighter vs Aeroplane classification escalates cleanly
  assert.equal(classifyGForceState(1.05, 0.05, 1.05, 'fighter').statusLabel, 'NOMINAL');
  assert.equal(classifyGForceState(5.6, 0.4, 5.62, 'fighter').statusLabel, 'HIGH G');
  assert.equal(classifyGForceState(8.5, 0.7, 8.53, 'fighter').statusLabel, 'OVER-G');
  assert.equal(classifyGForceState(5.0, 0.4, 5.02, 'aeroplane').statusLabel, 'OVER-G');

  // Surface vehicle high-speed cornering generates lateral centripetal Ny
  const car = {
    ...(fleet.find((v) => v.type === 'car') ?? fleet[0]),
    speedKmh: 150,
    rollDeg: -4,
    leanDeg: 0,
    verticalG: 1.0,
    lateralG: 0,
  };
  const corner = computeGForceComponents(car, 28, 0, 0.5);
  assert.ok(corner.lateralG > 0.9, `Expected strong lateral cornering G, got ${corner.lateralG}`);

  const resolved = resolveVehicleGForceReading({
    ...fighter,
    verticalG: 5.4,
    lateralG: -1.1,
    gForce: 5.5,
  });
  assert.equal(resolved.verticalG, 5.4);
  assert.equal(resolved.lateralG, -1.1);
  assert.equal(resolved.maxScaleG, 9);
  assert.equal(resolved.statusLabel, 'HIGH G');
});

test('real-hardware rendering directives avoid DPI oversampling, Explorer double-render shadows, and excessive descendant fan-out', () => {
  const balanced = createInitialQualityProfile(false);
  const exploreBalanced = computeRenderEngineDirectives(balanced, false, 'explore', false, 1.5);
  const pilotBalanced = computeRenderEngineDirectives(balanced, false, 'pilot', false, 1.5);

  assert.ok(exploreBalanced.resolutionScale <= 1.0);
  assert.ok(pilotBalanced.resolutionScale <= 1.0);
  assert.equal(exploreBalanced.shadowsEnabled, false);
  assert.equal(exploreBalanced.fxaaEnabled, false);
  assert.ok(exploreBalanced.windIntervalMs >= 45);
  assert.ok(exploreBalanced.terrainSse > pilotBalanced.terrainSse);

  const exploreSse = computeFlightAdaptiveSse(exploreBalanced, {
    speedKnots: 0,
    aglM: 2500,
    verticalSpeedFpm: 0,
    appMode: 'explore',
    isSoftwareGl: false,
    vrActive: false,
  });
  assert.ok(exploreSse.loadingDescendantLimit <= 12);
});

test('computeTerrainLodSettings optimizes low-end hardware LOD & stutter relief and classifyPerfStatus flags bottlenecks', () => {
  const ultraProfile = { ...createInitialQualityProfile(false), tierLabel: 'Ultra' as const, terrainSse: 2.4 };
  const perfProfile = { ...createInitialQualityProfile(false), tierLabel: 'Performance' as const, terrainSse: 7.8 };
  const swProfile = createInitialQualityProfile(true);

  const dUltra = computeRenderEngineDirectives(ultraProfile, false, 'explore', false, 1.0);
  const dPerf = computeRenderEngineDirectives(perfProfile, false, 'explore', false, 1.0);
  const dSw = computeRenderEngineDirectives(swProfile, true, 'explore', false, 1.0);

  const lodUltra = computeTerrainLodSettings(dUltra, {
    speedKnots: 0,
    aglM: 2200,
    verticalSpeedFpm: 0,
    appMode: 'explore',
    isSoftwareGl: false,
    vrActive: false,
    tierLabel: 'Ultra',
    frameTimeMs: 9,
    isCameraMoving: false,
  });
  const lodPerfMoving = computeTerrainLodSettings(dPerf, {
    speedKnots: 0,
    aglM: 12000,
    verticalSpeedFpm: 0,
    appMode: 'explore',
    isSoftwareGl: false,
    vrActive: false,
    tierLabel: 'Performance',
    frameTimeMs: 25,
    isCameraMoving: true,
  });
  const lodSw = computeTerrainLodSettings(dSw, {
    speedKnots: 0,
    aglM: 2400,
    verticalSpeedFpm: 0,
    appMode: 'explore',
    isSoftwareGl: true,
    vrActive: false,
    tierLabel: 'Performance',
    frameTimeMs: 42,
    isCameraMoving: true,
  });

  assert.ok(lodPerfMoving.terrainSse > lodUltra.terrainSse);
  assert.ok(lodPerfMoving.fogSseFactor > lodUltra.fogSseFactor);
  assert.ok(lodPerfMoving.loadingDescendantLimit <= 8);
  assert.ok(lodPerfMoving.maxDemZoom <= 12);
  assert.equal(lodPerfMoving.preloadSiblings, false);
  assert.equal(lodPerfMoving.preloadAncestors, true);
  assert.equal(lodPerfMoving.stutterReliefActive, true);
  assert.ok(lodSw.loadingDescendantLimit <= 7);
  assert.equal(lodSw.maxDemZoom, 11);

  const smooth = classifyPerfStatus({
    fps: 60,
    renderRateHz: 60,
    frameTimeMs: 8.4,
    maxFrameTimeMs: 12.1,
    terrainSse: 3.4,
    fogSseFactor: 2.8,
    loadingDescendantLimit: 10,
    maxDemZoom: 13,
    resolutionScale: 1.0,
    queuedTiles: 0,
    idleRenderMode: false,
    tierLabel: 'Balanced',
    isSoftwareGl: false,
    stutterReliefActive: false,
    timestampMs: 1000,
  });
  assert.equal(smooth.status, 'SMOOTH');

  const stutter = classifyPerfStatus({
    fps: 22,
    renderRateHz: 22,
    frameTimeMs: 31.2,
    maxFrameTimeMs: 48.0,
    terrainSse: 8.5,
    fogSseFactor: 4.0,
    loadingDescendantLimit: 6,
    maxDemZoom: 12,
    resolutionScale: 0.82,
    queuedTiles: 12,
    idleRenderMode: false,
    tierLabel: 'Performance',
    isSoftwareGl: false,
    stutterReliefActive: true,
    timestampMs: 2000,
  });
  assert.equal(stutter.status, 'STUTTER');
  assert.ok(stutter.bottleneck.includes('tile'));
});

test('shouldUseFullAtmosphereStage bypasses overhead daytime clear Explorer pass and preserves horizon sunset/pilot shaders', () => {
  // Overhead daytime Explore view with clear air skips redundant full-screen shader pass
  assert.equal(
    shouldUseFullAtmosphereStage({
      postProcessEnabled: true,
      isSoftwareGl: false,
      imageryMode: 'satellite',
      tierLabel: 'Balanced',
      appMode: 'explore',
      cameraPitchDeg: -34,
      hazeDensity: 0.22,
      timeOfDayHours: 12.5,
      frameTimeMs: 11,
    }),
    false,
  );

  // Horizon pitch at sunset or heavy haze keeps full atmospheric scattering stage enabled
  assert.equal(
    shouldUseFullAtmosphereStage({
      postProcessEnabled: true,
      isSoftwareGl: false,
      imageryMode: 'satellite',
      tierLabel: 'Balanced',
      appMode: 'explore',
      cameraPitchDeg: -10,
      hazeDensity: 0.25,
      timeOfDayHours: 18.2,
      frameTimeMs: 12,
    }),
    true,
  );

  // Pilot mode on hardware within budget enables full sky scattering; tight GPU budget or Performance tier bypasses
  assert.equal(
    shouldUseFullAtmosphereStage({
      postProcessEnabled: true,
      isSoftwareGl: false,
      imageryMode: 'satellite',
      tierLabel: 'Balanced',
      appMode: 'pilot',
      cameraPitchDeg: -8,
      hazeDensity: 0.22,
      timeOfDayHours: 12.5,
      frameTimeMs: 12,
    }),
    true,
  );
  assert.equal(
    shouldUseFullAtmosphereStage({
      postProcessEnabled: true,
      isSoftwareGl: false,
      imageryMode: 'satellite',
      tierLabel: 'Balanced',
      appMode: 'pilot',
      cameraPitchDeg: -8,
      hazeDensity: 0.22,
      timeOfDayHours: 12.5,
      frameTimeMs: 20,
    }),
    false,
  );

  // Sustained 35 FPS converges within 2 ticks to Performance tier while shedding fill-rate & post-processing immediately
  let q35 = stepAdaptiveQuality(createInitialQualityProfile(false), 35, false);
  assert.ok(q35.terrainSse >= 6.5);
  const dirTick1 = computeRenderEngineDirectives(q35, false, 'explore', false, 1.5);
  assert.ok(dirTick1.resolutionScale <= 0.88);
  assert.equal(dirTick1.postProcessEnabled, false);

  q35 = stepAdaptiveQuality(q35, 35, false);
  assert.equal(q35.tierLabel, 'Performance');
  const dir35 = computeRenderEngineDirectives(q35, false, 'explore', false, 1.5);
  assert.ok(dir35.resolutionScale <= 0.85);
  assert.equal(dir35.postProcessEnabled, false);
  assert.ok(dir35.windIntervalMs >= 100);
});

test('bilinearSampleTerrariumRgba and upscaleParentHeightmapSubquadrant eliminate tile seam steps and share edge vertices', () => {
  assert.equal(TERRAIN_HEIGHTMAP_SIZE, 33);
  assert.equal(decodeTerrariumPixel(128, 0, 0), 0);
  assert.equal(decodeTerrariumPixel(131, 232, 0), 1000);

  // Construct a smooth 8x8 linear gradient tile in Terrarium RGB (100m at col=0 -> 800m at col=7)
  const w = 8;
  const h = 8;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const elev = 100 + x * 100 + y * 50;
      const raw = Math.round((elev + 32768) * 256);
      const r = (raw >> 16) & 255;
      const g = (raw >> 8) & 255;
      const b = raw & 255;
      const idx = (y * w + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }

  const out = bilinearSampleTerrariumRgba(rgba, w, h, 33);
  assert.equal(out.length, 33 * 33);
  // Top-left exact endpoint = 100m; top-right exact endpoint = 800m; bottom-right = 800 + 350 = 1150m
  assert.ok(Math.abs(out[0] - 100) < 0.05);
  assert.ok(Math.abs(out[32] - 800) < 0.05);
  assert.ok(Math.abs(out[32 * 33 + 32] - 1150) < 0.05);
  // Midpoint (row=16, col=16) should smoothly interpolate halfway between corners = 625m
  assert.ok(Math.abs(out[16 * 33 + 16] - 625) < 0.05);

  // Verify child sub-quadrants (scale=2) share exact boundary height along the seam between child x=0 and child x=1
  const leftChild = upscaleParentHeightmapSubquadrant(out, 33, 0, 0, 0, 0, 2);
  const rightChild = upscaleParentHeightmapSubquadrant(out, 33, 1, 0, 0, 0, 2);
  for (let row = 0; row < 33; row++) {
    const leftEdge = leftChild[row * 33 + 32];
    const rightEdge = rightChild[row * 33 + 0];
    assert.ok(
      Math.abs(leftEdge - rightEdge) < 0.05,
      `Expected seamless boundary match at row ${row}, got ${leftEdge} vs ${rightEdge}`,
    );
  }
});

test('computeTerrainLodSettings enables sibling preloading on steady Balanced/Ultra frames and couples imagery SSE', () => {
  const balanced = computeRenderEngineDirectives(createInitialQualityProfile(false), false, 'explore', false, 1.0);
  const steadyBalanced = computeTerrainLodSettings(balanced, {
    speedKnots: 0,
    aglM: 2200,
    verticalSpeedFpm: 0,
    appMode: 'explore',
    isSoftwareGl: false,
    vrActive: false,
    tierLabel: 'Balanced',
    frameTimeMs: 11,
    isCameraMoving: false,
  });
  assert.equal(steadyBalanced.preloadSiblings, true);
  assert.ok(steadyBalanced.imagerySse < steadyBalanced.terrainSse);

  const movingBalanced = computeTerrainLodSettings(balanced, {
    speedKnots: 0,
    aglM: 2200,
    verticalSpeedFpm: 0,
    appMode: 'explore',
    isSoftwareGl: false,
    vrActive: false,
    tierLabel: 'Balanced',
    frameTimeMs: 11,
    isCameraMoving: true,
  });
  assert.equal(movingBalanced.preloadSiblings, false);
});

test('buildMissionElevationProfile and scoreMissionRun compute briefing terrain profiles, S-D grades, and gate splits', () => {
  const mission = MISSION_CATALOG[0];
  const profile = buildMissionElevationProfile(mission);
  assert.equal(profile.gateNodes.length, mission.checkpoints.length);
  assert.ok(profile.totalDistanceKm > 2);
  assert.ok(profile.points.length > mission.checkpoints.length * 2);

  assert.equal(classifyMissionGrade(910, 88, 95), 'S');
  assert.equal(classifyMissionGrade(790, 108, 95), 'A');
  assert.equal(classifyMissionGrade(620, 130, 95), 'B');
  assert.equal(classifyMissionGrade(440, 160, 95), 'C');
  assert.equal(classifyMissionGrade(310, 220, 95), 'D');

  const plane = createInitialFleet().find((v) => v.type === 'aeroplane')!;
  const mockSamples = Array.from({ length: 260 }, (_, idx) => ({
    tSec: Number((idx * 0.32).toFixed(2)),
    lat: 33.72 + idx * 0.0001,
    lng: 73.04 + idx * 0.0001,
    altitudeM: 1450 + (idx % 30) * 5,
    aglM: 450,
    speedKnots: 215,
    speedKmh: 398,
    headingDeg: 62,
    pitchDeg: 1.5,
    rollDeg: 4,
    throttle: 82,
    gForce: 1.35,
    engineTempC: 640,
    fuelPct: 88,
    verticalSpeedFpm: 120,
    input: DEFAULT_PILOT_INPUT,
  }));

  const downsampled = downsampleDebriefSamples(mockSamples, 120);
  assert.equal(downsampled.length, 120);

  const debrief = scoreMissionRun({
    mission,
    elapsedSec: 84,
    splitTimesSec: [20, 42, 65, 84],
    vehicle: { ...plane, airframeDamagePct: 0, verticalSpeedFpm: 80 },
    samples: mockSamples,
    dropAccuracyPct: null,
    previousBest: null,
    completedAt: '12:34:56',
  });

  assert.equal(debrief.grade, 'S');
  assert.ok(debrief.totalScore >= 880);
  assert.equal(debrief.isNewBestScore, true);
  assert.equal(debrief.isNewBestTime, true);
  assert.equal(debrief.bonusXp, 120);
  assert.equal(debrief.gateSplits.length, mission.checkpoints.length);
  assert.equal(debrief.gateSplits[0].legDurationSec, 20);
  assert.equal(debrief.gateSplits[1].legDurationSec, 22);
  assert.ok(debrief.samples.length <= 220);
});

test('getHudDensityConfig and evaluateConsolidatedPilotAlerts streamline HUD density and Master Caution warnings', () => {
  const minCfg = getHudDensityConfig('minimal');
  const tacCfg = getHudDensityConfig('tactical');
  const fullCfg = getHudDensityConfig('full');

  assert.equal(minCfg.showTacticalRadarByDefault, false);
  assert.equal(minCfg.showGForceMeter, false);
  assert.equal(minCfg.showForwardTerrainRadar, false);
  assert.equal(minCfg.consolidateAlerts, true);

  assert.equal(tacCfg.showTacticalRadarByDefault, true);
  assert.equal(tacCfg.showGForceMeter, true);
  assert.equal(tacCfg.showForwardTerrainRadar, true);
  assert.equal(tacCfg.showShearWidget, false);
  assert.equal(tacCfg.consolidateAlerts, true);

  assert.equal(fullCfg.showShearWidget, true);
  assert.equal(fullCfg.showSecondaryAirData, true);
  assert.equal(fullCfg.consolidateAlerts, false);

  const summary = evaluateConsolidatedPilotAlerts({
    hasMissileLaunch: false,
    rwrLockPct: 0,
    closestMissileKm: null,
    terrainPullUp: true,
    isStalling: false,
    stallWarning: false,
    isFixedWing: true,
    aoaDeg: 8,
    microburstActive: false,
    windshearAlert: 'none',
    downdraftFpm: -320,
    tcasMessage: null,
    tcasIsRa: false,
    geofenceBreach: false,
    geofenceProximity: true,
    geofenceZoneName: 'Sector Alpha',
    engineFailed: false,
    lowFuel: true,
    fuelPct: 8.5,
    isGround: false,
    engineOverheat: false,
    engineLoadPct: 48,
    engineTempC: 82,
    icingLevel: 0.35,
    sensorEffectiveness: 0.86,
    ifrRestricted: true,
    gustCrosswindKnots: 15,
    needsService: true,
    needsRepair: false,
    damagePct: 0,
  });

  assert.equal(summary.criticalAlerts.length, 1);
  assert.equal(summary.criticalAlerts[0].id, 'pullup');
  assert.ok(summary.cautionAlerts.length >= 4);
  assert.equal(summary.highestNonCriticalSeverity, 'caution');
  assert.match(summary.headlineLabel, /^MASTER CAUTION \(\d+\)/);
});

test('computeLandmarkWorldParts covers all 6 regions, scales cleanly with exaggeration, and filters heroOnly for SoftwareGL', () => {
  const regionIds = new Set(LANDMARK_STRUCTURES.map((s) => s.regionId));
  for (const req of ['islamabad', 'san-francisco', 'swiss-alps', 'tokyo-bay', 'dubai-coast', 'grand-canyon']) {
    assert.ok(regionIds.has(req), `Missing landmarks for region ${req}`);
  }

  const allParts1x = computeLandmarkWorldParts(LANDMARK_STRUCTURES, 1.0, false, () => 500);
  const allParts2x = computeLandmarkWorldParts(LANDMARK_STRUCTURES, 2.0, false, () => 500);
  const heroParts = computeLandmarkWorldParts(LANDMARK_STRUCTURES, 1.0, true, () => 500);

  assert.ok(allParts1x.length > heroParts.length);
  assert.ok(heroParts.length >= 12);
  assert.ok(allParts2x[0].centerAltM > allParts1x[0].centerAltM + 400);
});

test('customMissions builder validates inputs, places gates from camera, and estimates par time', () => {
  let draft = createDefaultCustomMissionDraft('san-francisco', 'slalom-race', 'aeroplane', () => 12);
  assert.equal(draft.checkpoints.length, 3);

  draft = appendCameraGateToDraft(draft, 37.82, -122.47, 1800, () => 12);
  assert.equal(draft.checkpoints.length, 4);
  assert.ok(draft.checkpoints[3].targetAltM >= 590);

  const parSec = estimateMissionParTimeSec(draft.checkpoints, 'aeroplane');
  assert.ok(parSec >= 35 && parSec <= 600);

  const invalid = validateAndBuildCustomMission({ ...draft, title: 'ab' });
  assert.equal(invalid.mission, null);
  assert.ok(invalid.error);

  const valid = validateAndBuildCustomMission({ ...draft, title: 'Bay Bridge Sprint' });
  assert.ok(valid.mission);
  assert.equal(valid.mission?.isCustom, true);
  assert.equal(valid.mission?.checkpoints.length, 4);
});

test('runwayLanding scores butter runway touchdowns, penalizes gear-up landings, and computes 3-deg final presets', () => {
  const airport = WORLD_AIRPORTS[0];
  const preset = computeApproachFinalPreset(airport, 4200);
  assert.ok(preset.altitudeM > airport.elevationM + 180);
  assert.equal(preset.headingDeg, airport.headingDeg);

  const butter = evaluateRunwayTouchdown(
    {
      lat: airport.lat,
      lng: airport.lng,
      headingDeg: airport.headingDeg,
      verticalSpeedFpm: -95,
      speedKnots: 112,
      rollDeg: 0.4,
      landingGearState: 'down',
      callsign: 'AP-MAR',
      type: 'aeroplane',
    },
    WORLD_AIRPORTS,
  );
  assert.equal(butter.surface, 'runway');
  assert.equal(butter.grade, 'BUTTER');
  assert.ok(butter.score >= 92);

  const gearUp = evaluateRunwayTouchdown(
    {
      lat: airport.lat,
      lng: airport.lng,
      headingDeg: airport.headingDeg,
      verticalSpeedFpm: -140,
      speedKnots: 118,
      rollDeg: 0.5,
      landingGearState: 'up',
      callsign: 'AP-MAR',
      type: 'aeroplane',
    },
    WORLD_AIRPORTS,
  );
  assert.equal(gearUp.grade, 'HARD');
  assert.ok(gearUp.score <= 48);

  // Verify Fly 3° Final preset lands squarely on the ILS glide slope & localizer (threshold-anchored!)
  const fleet = createInitialFleet();
  const plane = {
    ...fleet.find((v) => v.type === 'aeroplane')!,
    lat: preset.lat,
    lng: preset.lng,
    altitudeM: preset.altitudeM,
    aglM: preset.altitudeM - airport.elevationM,
    headingDeg: preset.headingDeg,
    speedKnots: preset.speedKnots,
  };
  const ilsCheck = computeIlsGuidance(plane, WORLD_AIRPORTS);
  assert.ok(ilsCheck);
  assert.equal(ilsCheck.onGlidePath, true);
  assert.ok(Math.abs(ilsCheck.glideSlopeDots) < 0.25);
  assert.ok(Math.abs(ilsCheck.localizerDots) < 0.25);
  assert.equal(ilsCheck.distanceKm, 4.2);

  const approachCheck = computeApproachGuidance(plane, WORLD_AIRPORTS, [], [], 'high-alt-ils');
  assert.ok(approachCheck);
  assert.equal(approachCheck.onGlidePath, true);
  assert.ok(Math.abs(approachCheck.glideSlopeDots) < 0.25);
  assert.ok(Math.abs(approachCheck.localizerDots) < 0.25);
  assert.equal(approachCheck.distanceKm, 4.2);
  assert.equal(approachCheck.phaseCue, '3° ON GLIDE');
});

test('terrainBlending seam feathering harmonizes tile borders without mutating center pixels and polishes close range', () => {
  const w = 16;
  const h = 16;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = 80;
    rgba[i * 4 + 1] = 100;
    rgba[i * 4 + 2] = 90;
    rgba[i * 4 + 3] = 255;
  }
  const before = computeTileEdgeLumaStats(rgba, w, h, 1);
  assert.equal(Math.round(before.meanR), 80);

  const rgbaPre = new Uint8ClampedArray(rgba);
  applyImageryTileSeamFeather(rgba, w, h, { meanR: 130, meanG: 130, meanB: 130 }, 4, 0.5);
  applyImageryTileSeamFeather(rgbaPre, w, h, { meanR: 130, meanG: 130, meanB: 130 }, 4, 0.5, before);
  assert.deepEqual(rgbaPre, rgba);
  const after = computeTileEdgeLumaStats(rgba, w, h, 1);
  assert.ok(after.meanR > before.meanR);
  // Center pixel stays untouched
  const centerIdx = (8 * w + 8) * 4;
  assert.equal(rgba[centerIdx], 80);

  const closePolish = computeCloseRangeImageryPolish(300, 110, false);
  const orbitalPolish = computeCloseRangeImageryPolish(12000, 420, false);
  assert.ok(closePolish.contrast > orbitalPolish.contrast);
  assert.ok(closePolish.sharpenStrength > orbitalPolish.sharpenStrength);

  // Low-end SoftwareGL must never enable preloadSiblings even on slow close-up approaches
  const softBase = createInitialQualityProfile(true);
  const softDirs = computeRenderEngineDirectives(softBase, true, 'pilot', false, 1);
  const softLodClose = computeTerrainLodSettings(softDirs, {
    speedKnots: 110,
    aglM: 320,
    verticalSpeedFpm: -400,
    appMode: 'pilot',
    isSoftwareGl: true,
    vrActive: false,
    tierLabel: 'Performance',
    frameTimeMs: 12,
    isCameraMoving: false,
  });
  assert.equal(softLodClose.preloadSiblings, false);
});

test('computeRunwaySurfaceGeometry produces tarmac, shoulders, centerline dashes, threshold keys, and aiming blocks', () => {
  for (const icao of ['OPRN', 'KSFO']) {
    const ap = WORLD_AIRPORTS.find((a) => a.icao === icao);
    assert.ok(ap, `Missing airport ${icao}`);
    const geom = computeRunwaySurfaceGeometry(ap);
    assert.equal(geom.icao, icao);
    assert.equal(geom.shoulder.corners.length, 4);
    assert.equal(geom.asphalt.corners.length, 4);
    assert.equal(geom.centerlineSegments.length, 12);
    assert.equal(geom.thresholdBars.length, 12);
    assert.equal(geom.aimingMarkers.length, 2);

    // Every corner and centerline coordinate must be finite WGS84 coordinates
    for (const [lng, lat] of [...geom.shoulder.corners, ...geom.asphalt.corners]) {
      assert.ok(Number.isFinite(lng) && Math.abs(lng) <= 180);
      assert.ok(Number.isFinite(lat) && Math.abs(lat) <= 90);
    }
    for (const [lng1, lat1, lng2, lat2] of geom.centerlineSegments) {
      assert.ok(Number.isFinite(lng1) && Number.isFinite(lat1));
      assert.ok(Number.isFinite(lng2) && Number.isFinite(lat2));
      assert.ok(lng1 !== lng2 || lat1 !== lat2);
    }
  }
});

test('ILS Landing Mode suppresses false PULL UP alerts and builds tapering 3D approach hoops', () => {
  const oprn = WORLD_AIRPORTS.find((a) => a.icao === 'OPRN')!;
  const preset = computeApproachFinalPreset(oprn, 4200);
  const stabilized = isStabilizedIlsApproach(
    {
      type: 'aeroplane',
      lat: preset.lat,
      lng: preset.lng,
      altitudeM: preset.altitudeM,
      aglM: preset.altitudeM - oprn.elevationM,
      headingDeg: preset.headingDeg,
      verticalSpeedFpm: -680,
      landingGearState: 'down',
    },
    WORLD_AIRPORTS,
  );
  assert.equal(stabilized.active, true);
  assert.equal(stabilized.airport?.icao, 'OPRN');

  // Gear up must NOT trigger stabilized Landing Mode
  const gearUp = isStabilizedIlsApproach(
    {
      type: 'aeroplane',
      lat: preset.lat,
      lng: preset.lng,
      altitudeM: preset.altitudeM,
      aglM: preset.altitudeM - oprn.elevationM,
      headingDeg: preset.headingDeg,
      verticalSpeedFpm: -680,
      landingGearState: 'up',
    },
    WORLD_AIRPORTS,
  );
  assert.equal(gearUp.active, false);

  const hoops = computeApproachCorridorHoops(oprn, 5, 750, 3);
  assert.equal(hoops.length, 5);
  assert.ok(hoops[0].distanceM > hoops[4].distanceM);
  assert.ok(hoops[0].altM > hoops[4].altM);
  assert.ok(hoops[0].radiusM > hoops[4].radiusM);

  const mockVeh = {
    ...createInitialFleet()[0],
    type: 'aeroplane' as const,
    lat: preset.lat,
    lng: preset.lng,
    altitudeM: preset.altitudeM,
    headingDeg: preset.headingDeg,
    speedKnots: 120,
    verticalSpeedFpm: -750,
    landingGearState: 'down' as const,
  };
  const normalRadar = computeEgpwsProfile(mockVeh, () => oprn.elevationM, 10, 16);
  const landingRadar = computeEgpwsProfile(mockVeh, () => oprn.elevationM, 10, 16, {
    landingMode: true,
  });
  assert.equal(normalRadar.alertLevel, 'warning');
  assert.equal(landingRadar.alertLevel, 'safe');
  assert.equal(landingRadar.statusText, 'LANDING MODE');
  assert.equal(landingRadar.timeToImpactSec, null);
  assert.equal(landingRadar.landingMode, true);
});

test('computeAirportSceneryGeometry builds clear-of-centerline buildings and getBestLandingByAirport selects peak scores', () => {
  for (const ap of WORLD_AIRPORTS) {
    const scenery = computeAirportSceneryGeometry(ap);
    assert.equal(scenery.icao, ap.icao);
    assert.equal(scenery.taxiway.corners.length, 4);
    assert.equal(scenery.apron.corners.length, 4);
    assert.equal(scenery.connectors.length, 3);
    assert.equal(scenery.buildings.length, 5);
    assert.ok(scenery.towerBeacon.heightOffsetM > 40);

    for (const [lng, lat] of scenery.taxiway.corners) {
      assert.ok(Number.isFinite(lng) && Number.isFinite(lat));
    }
    for (const b of scenery.buildings) {
      assert.ok(Number.isFinite(b.lat) && Number.isFinite(b.lng));
      const distFromCenter = haversineMeters(ap.lat, ap.lng, b.lat, b.lng);
      assert.ok(
        distFromCenter > ap.widthM + 80,
        `${ap.icao} ${b.kind} must stay well clear of runway centerline`,
      );
    }
  }

  const makeCard = (
    id: string,
    icao: string | null,
    score: number,
    grade: 'BUTTER' | 'A' | 'B',
  ) => ({
    id,
    timestampIso: '2026-12-18T00:00:00.000Z',
    airportIcao: icao,
    airportName: icao ?? 'Off-Airport',
    surface: 'runway' as const,
    grade,
    score,
    bonusXp: 60,
    verticalSpeedFpm: -140,
    speedKnots: 95,
    rollDeg: 0.4,
    centerlineErrorM: 4,
    headingErrorDeg: 1.2,
    touchdownZoneM: 320,
    gearDown: true,
    summary: 'test',
    vehicleCallsign: 'TEST-1',
    vehicleType: 'aeroplane' as const,
  });

  const best = getBestLandingByAirport([
    makeCard('1', 'OPRN', 78, 'A'),
    makeCard('2', 'OPRN', 96, 'BUTTER'),
    makeCard('3', 'KSFO', 68, 'B'),
    makeCard('4', null, 55, 'B'),
  ]);
  assert.equal(Object.keys(best).length, 2);
  assert.equal(best.OPRN.score, 96);
  assert.equal(best.OPRN.grade, 'BUTTER');
  assert.equal(best.KSFO.score, 68);

  // Confirm stabilized gear-down ILS final suppresses false PULL UP alert in live flight physics
  const oprn = WORLD_AIRPORTS.find((a) => a.icao === 'OPRN')!;
  const nearFinal = computeApproachFinalPreset(oprn, 1200);
  const lowPlane = {
    ...createInitialFleet().find((v) => v.type === 'aeroplane')!,
    lat: nearFinal.lat,
    lng: nearFinal.lng,
    altitudeM: oprn.elevationM + 75,
    aglM: 75,
    headingDeg: nearFinal.headingDeg,
    pitchDeg: -2.8,
    rollDeg: 0,
    speedKnots: 120,
    throttle: 45,
    verticalSpeedFpm: -650,
    landingGearState: 'down' as const,
    landingGearTarget: 'down' as const,
    landingGearProgress: 1,
    flapsDeg: 25 as const,
  };
  const stepped = stepPilotedVehicle(lowPlane, DEFAULT_PILOT_INPUT, 0.1, oprn.elevationM);
  assert.equal(stepped.terrainPullUp, false);
});

test('computeRunwayFixturesGeometry and ILS metadata build 3D lights, PAPI boxes, glide slope shelter, and taxiway signs', () => {
  for (const ap of WORLD_AIRPORTS) {
    assert.ok(ap.ilsFreqMhz && ap.ilsFreqMhz.endsWith('MHz'), `${ap.icao} missing ILS frequency`);
    assert.ok(ap.ilsIdent && ap.ilsIdent.length >= 2, `${ap.icao} missing ILS ident`);
    assert.ok(ap.approachSystem, `${ap.icao} missing approach system`);
    assert.ok(
      typeof ap.glideSlopeDeg === 'number' && ap.glideSlopeDeg >= 2.5 && ap.glideSlopeDeg <= 7.0,
      `${ap.icao} glideSlopeDeg out of range: ${ap.glideSlopeDeg}`,
    );

    const fx = computeRunwayFixturesGeometry(ap);
    assert.equal(fx.icao, ap.icao);
    assert.ok(fx.edgeFixtures.length >= 26);
    assert.equal(fx.approachCrossbars.length, 5);
    assert.equal(fx.papiHousings.length, 4);
    assert.ok(fx.glideSlopeShelter.mastHeightM >= 18);
    assert.ok(fx.taxiwaySigns.length >= 7);

    // Ensure PAPI boxes and glide slope shelter sit safely clear of runway edge
    for (const papi of fx.papiHousings) {
      assert.ok(Number.isFinite(papi.lat) && Number.isFinite(papi.lng));
      const d = haversineMeters(ap.lat, ap.lng, papi.lat, papi.lng);
      assert.ok(d > ap.lengthM * 0.35);
    }
    const shelterDist = haversineMeters(
      ap.lat,
      ap.lng,
      fx.glideSlopeShelter.lat,
      fx.glideSlopeShelter.lng,
    );
    assert.ok(shelterDist > ap.widthM * 0.5 + 40);

    const signKinds = new Set(fx.taxiwaySigns.map((s) => s.kind));
    assert.ok(signKinds.has('mandatory'));
    assert.ok(signKinds.has('location'));
    assert.ok(signKinds.has('direction'));
  }

  const holdSvg = createTaxiwaySignSvgDataUrl('12-30', 'mandatory');
  const locSvg = createTaxiwaySignSvgDataUrl('A1', 'location');
  const dirSvg = createTaxiwaySignSvgDataUrl('TERM / APRON →', 'direction');
  assert.ok(holdSvg.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.ok(decodeURIComponent(holdSvg).includes('12-30'));
  assert.ok(decodeURIComponent(holdSvg).includes('#dc2626'));
  assert.ok(decodeURIComponent(locSvg).includes('#facc15'));
  assert.ok(decodeURIComponent(dirSvg).includes('TERM / APRON'));
});

test('sortAirportsForPicker orders airports by ILS capability, length, and landing grade, and computeHoopPulseGlow boosts low visibility', () => {
  assert.equal(getIlsCapabilityRank('ILS CAT III'), 3);
  assert.equal(getIlsCapabilityRank('ILS CAT I'), 1);
  assert.equal(getIlsCapabilityRank('VOR/ILS SIM'), 0);

  const byNearest = sortAirportsForPicker(WORLD_AIRPORTS, 'default', {}, 'EGLL');
  assert.equal(byNearest[0].icao, 'EGLL');

  const byLength = sortAirportsForPicker(WORLD_AIRPORTS, 'length', {});
  assert.equal(byLength[0].icao, 'OMDB'); // 4000m longest
  assert.equal(byLength[byLength.length - 1].icao, 'VNLK'); // 527m Lukla shortest

  const byIls = sortAirportsForPicker(WORLD_AIRPORTS, 'ils', {});
  assert.equal(byIls[0].approachSystem, 'ILS CAT III');
  assert.equal(byIls[0].icao, 'OMDB'); // CAT III + longest 4000m
  assert.equal(byIls[byIls.length - 1].icao, 'VNLK'); // rank 0 + shortest strip last

  const byGrade = sortAirportsForPicker(WORLD_AIRPORTS, 'grade', {
    KGCN: { score: 98 },
    LSZH: { score: 84 },
  });
  assert.equal(byGrade[0].icao, 'KGCN');
  assert.equal(byGrade[1].icao, 'LSZH');
  // Ungraded airports follow sorted by longest runway
  assert.equal(byGrade[2].icao, 'OMDB');

  // Pulsating hoop glow check: oscillates over time and boosts intensity in low-vis
  const clearA = computeHoopPulseGlow(0, 0, true, false, false);
  const clearB = computeHoopPulseGlow(0.65, 0, true, false, false);
  assert.notEqual(clearA.glowPower, clearB.glowPower);
  const lowVisPeak = computeHoopPulseGlow(Math.PI / (2 * 3.4), 0, true, false, true);
  const clearPeak = computeHoopPulseGlow(Math.PI / (2 * 2.5), 0, true, false, false);
  assert.ok(lowVisPeak.glowPower > clearPeak.glowPower);
  assert.ok(lowVisPeak.widthPx > clearPeak.widthPx);
  assert.ok(lowVisPeak.alpha >= clearPeak.alpha);

  const passed = computeHoopPulseGlow(1.0, 0, false, true, true);
  assert.ok(passed.alpha < 0.2);
  assert.equal(passed.widthPx, 1.2);
});

test('challenge airports, reciprocal runway ends, approach weather presets, and touchdown/glide-slope analytics', () => {
  // 1. All 4 challenge airports exist with tags & realistic specs
  const expectedIds = ['VNLK', 'LOWI', 'TFFJ', 'LPMA'];
  for (const icao of expectedIds) {
    const ap = WORLD_AIRPORTS.find((a) => a.icao === icao);
    assert.ok(ap, `Missing challenge airport ${icao}`);
    assert.ok(ap.challengeTag, `${icao} missing challengeTag`);
    const labels = getRunwayEndLabels(ap);
    assert.ok(labels.primary.length >= 2 && labels.reciprocal.length >= 2);
    assert.notEqual(labels.primary, labels.reciprocal);
  }
  const vnlk = WORLD_AIRPORTS.find((a) => a.icao === 'VNLK')!;
  const ksfo = WORLD_AIRPORTS.find((a) => a.icao === 'KSFO')!;
  assert.equal(vnlk.lengthM, 527);
  assert.ok((vnlk.glideSlopeDeg ?? 3) > 5.0);
  const vnlkScenery = computeAirportSceneryGeometry(vnlk);
  assert.ok(vnlkScenery.taxiway.corners.length === 4);

  // 2. Reciprocal runway end flips heading +180° and swaps labels
  const ksfoLabels = getRunwayEndLabels(ksfo);
  assert.equal(ksfoLabels.primary, '28R');
  assert.equal(ksfoLabels.reciprocal, '10L');
  const ksfoRecip = resolveAirportRunwayEnd(ksfo, 'reciprocal');
  assert.equal(ksfoRecip.headingDeg, (ksfo.headingDeg + 180) % 360);
  assert.ok(ksfoRecip.name.includes('10L'));

  // 3. computeApproachFinalPreset & isStabilizedIlsApproach honor reciprocal ends & steep glide slope
  const recipPreset = computeApproachFinalPreset(ksfo, 4200, 'reciprocal');
  assert.equal(recipPreset.runwayEnd, 'reciprocal');
  assert.equal(recipPreset.runwayLabel, '10L');
  assert.equal(recipPreset.headingDeg, ksfoRecip.headingDeg);
  const recipStatus = isStabilizedIlsApproach(
    {
      type: 'aeroplane',
      lat: recipPreset.lat,
      lng: recipPreset.lng,
      altitudeM: recipPreset.altitudeM,
      aglM: 230,
      headingDeg: recipPreset.headingDeg,
      verticalSpeedFpm: -630,
      landingGearState: 'down',
    },
    WORLD_AIRPORTS,
    12_000,
  );
  assert.equal(recipStatus.active, true);
  assert.equal(recipStatus.airport?.icao, 'KSFO');
  assert.equal(recipStatus.runwayEnd, 'reciprocal');

  const vnlkHoops = computeApproachCorridorHoops(vnlk, 5, 520, vnlk.glideSlopeDeg);
  const vnlkFarAlt = vnlkHoops[0].altM - vnlk.elevationM;
  const flatHoops = computeApproachCorridorHoops(vnlk, 5, 520, 3.0);
  const flatFarAlt = flatHoops[0].altM - vnlk.elevationM;
  assert.ok(vnlkFarAlt > flatFarAlt + 90);

  // 4. Approach weather presets compute crosswind relative to runway heading & boost XP
  assert.equal(APPROACH_WEATHER_PRESETS.length, 4);
  const stormPatch = buildApproachWeatherPatch('storm-shear', ksfo.headingDeg);
  assert.equal(stormPatch.weather, 'storm');
  assert.ok((stormPatch.windSpeedOverrideKnots ?? 0) >= 30);
  assert.ok((stormPatch.turbulenceOverride ?? 0) >= 0.7);
  assert.equal(stormPatch.windDirectionOverrideDeg, (ksfo.headingDeg + 65) % 360);

  const trace = [
    sampleApproachTracePoint(
      { lat: recipPreset.lat, lng: recipPreset.lng, altitudeM: recipPreset.altitudeM + 20, speedKnots: 120 },
      ksfo,
      'reciprocal',
    ),
    sampleApproachTracePoint(
      { lat: ksfo.lat, lng: ksfo.lng, altitudeM: ksfo.elevationM + 12, speedKnots: 92 },
      ksfo,
      'reciprocal',
    ),
  ];
  const calmCard = evaluateRunwayTouchdown(
    {
      lat: ksfo.lat,
      lng: ksfo.lng,
      headingDeg: ksfoRecip.headingDeg,
      verticalSpeedFpm: -110,
      speedKnots: 90,
      rollDeg: 0.4,
      landingGearState: 'down',
      callsign: 'ALPHA-1',
      type: 'aeroplane',
    },
    WORLD_AIRPORTS,
    -110,
    { weatherPresetId: 'calm-vfr', approachTrace: trace },
  );
  const stormCard = evaluateRunwayTouchdown(
    {
      lat: ksfo.lat,
      lng: ksfo.lng,
      headingDeg: ksfoRecip.headingDeg,
      verticalSpeedFpm: -110,
      speedKnots: 90,
      rollDeg: 0.4,
      landingGearState: 'down',
      callsign: 'ALPHA-1',
      type: 'aeroplane',
    },
    WORLD_AIRPORTS,
    -110,
    { weatherPresetId: 'storm-shear', approachTrace: trace },
  );
  assert.equal(calmCard.runwayEnd, 'reciprocal');
  assert.equal(calmCard.runwayLabel, '10L');
  assert.ok(stormCard.bonusXp > calmCard.bonusXp);

  // 5. Touchdown footprint map & glide-slope chart metrics
  const centerMap = computeTouchdownMapCoords({
    touchdownZoneM: 500,
    centerlineErrorM: 0,
    crossOffsetM: 0,
    runwayLengthM: 3000,
    runwayWidthM: 45,
  });
  assert.equal(centerMap.clampedOutside, false);
  assert.ok(Math.abs(centerMap.yPct - 0.5) < 0.001);
  const rightMap = computeTouchdownMapCoords({
    touchdownZoneM: 500,
    centerlineErrorM: 12,
    crossOffsetM: 12,
    runwayLengthM: 3000,
    runwayWidthM: 45,
  });
  assert.ok(rightMap.yPct > centerMap.yPct);

  const gsChart = computeGlideSlopeChartMetrics(trace, 3.0);
  assert.equal(gsChart.points.length, 2);
  assert.ok(gsChart.maxDeviationM > 0);
  assert.ok(gsChart.points[0].xPct < gsChart.points[1].xPct);
});








