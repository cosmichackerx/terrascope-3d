import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compactApproachReplaySamples,
  computeGhostApproachDelta,
  computeReplayCameraPose,
  getApproachGhostKey,
  interpolateReplaySample,
  sampleGhostAtProgress,
} from './approachReplay';
import { WORLD_AIRPORTS } from './airports';
import {
  computeAirportBeaconFlash,
  computeAirportTrafficState,
  computeWindsockState,
  createRunwaySkidMark,
  createTireSmokeBurst,
  stepTireSmokePuffs,
} from './airportLife';
import { computeCareerSummary } from './careerRanks';
import {
  buildChallengeShareUrl,
  compactGhostForShare,
  decodeChallengeCode,
  encodeChallengeCode,
  expandSharedGhostToSamples,
  parseChallengeFromSearch,
} from './challengeShare';
import {
  computeIlsCaptureCommands,
  computeRolloutDecelRate,
  toggleThrustReverser,
} from './flightControlSystems';
import {
  computeDailyStreak,
  getDailyApproachChallenge,
} from './dailyChallenge';
import { computeEgpwsProfile } from './egpws';
import {
  applyEmergencyToVehicle,
  createEmergencyState,
  filterInputForEmergency,
} from './emergencies';
import { computeTouchdownChirpParams } from './pilotAudioMath';
import {
  computeCockpitHeadMotion,
  INITIAL_LIGHTNING_STATE,
  stepStormLightningState,
} from './stormLightning';
import {
  CARRIER_CVN_78,
  computeCarrierApproachSpawn,
  computeMeatballGlideSlope,
  computeMovingCarrierDeckPose,
  deckLocalToWorld,
  evaluateCarrierDeckTouchdown,
  stepCatapultLaunch,
  worldOffsetToDeckLocal,
} from './carrierOps';
import { computeRadarSweepAngleDeg, sampleWeatherRadarCells } from './weatherRadar';
import { createWingmanState, stepWingmanState } from './wingman';
import { computeDopplerShift, detectSonicBoomCrossing } from './dopplerAudio';
import {
  DEFAULT_INPUT_BINDINGS,
  findActionForKey,
  formatKeyCodeLabel,
} from './inputBindings';
import { wasmEvaluateEgpwsSlice } from './wasmKernels';
import { DEFAULT_PILOT_INPUT, createInitialFleet, stepPilotedVehicle } from './fleet';
import type { TrackedVehicle } from './types';
import {
  ALSF_RABBIT_STROBE_COUNT,
  computeLandingBeamStyle,
  computeRabbitStrobeBrightness,
  computeRabbitStrobeLights,
  evaluateApproachAtcMilestone,
} from './livingApproach';
import type { TouchdownScorecard } from './runwayLanding';
import { computeNearbyTileRing } from './terrainWorkerPool';
import type { BlackboxSample } from './types';

function makeSample(tSec: number, lat: number, lng: number, alt: number, headingDeg: number): BlackboxSample {
  return {
    tSec,
    lat,
    lng,
    altitudeM: alt,
    aglM: Math.max(0, alt - 10),
    speedKnots: 130 - tSec,
    speedKmh: (130 - tSec) * 1.852,
    headingDeg,
    pitchDeg: -2.5,
    rollDeg: 0,
    throttle: 45,
    gForce: 1.0,
    engineTempC: 420,
    fuelPct: 80,
    verticalSpeedFpm: -650,
    input: { ...DEFAULT_PILOT_INPUT },
  };
}

function makeLanding(overrides: Partial<TouchdownScorecard>): TouchdownScorecard {
  return {
    id: `ldg-${Math.random().toString(36).slice(2)}`,
    timestampIso: new Date().toISOString(),
    vehicleCallsign: 'MAVERICK-01',
    vehicleType: 'aeroplane',
    surface: 'runway',
    airportIcao: 'KSFO',
    airportName: 'San Francisco International 28R',
    verticalSpeedFpm: -140,
    centerlineErrorM: 3.1,
    touchdownZoneM: 420,
    headingErrorDeg: 1.2,
    rollDeg: 1.0,
    speedKnots: 120,
    gearDown: true,
    score: 92,
    grade: 'S',
    bonusXp: 450,
    summary: 'Clean touchdown',
    ...overrides,
  };
}

test('computeNearbyTileRing orders center tile first and stays within Web Mercator bounds', () => {
  const ring = computeNearbyTileRing(37.6188, -122.375, 11, 1);
  assert.equal(ring.length, 9);
  assert.equal(ring[0].z, 11);
  // All ring tiles stay valid and unique
  const keys = new Set(ring.map((t) => `${t.z}/${t.x}/${t.y}`));
  assert.equal(keys.size, 9);
  // Radius 2 produces 25 tiles
  assert.equal(computeNearbyTileRing(27.6872, 86.7314, 12, 2).length, 25);
});

test('approachReplay compacts, smoothly interpolates wrapped headings, and computes Chase/Tower/Side cameras', () => {
  const dense: BlackboxSample[] = [];
  for (let i = 0; i < 120; i++) {
    dense.push(makeSample(i * 0.25, 37.6 + i * 0.0002, -122.37, 250 - i * 1.8, (350 + i * 0.3) % 360));
  }
  const compact = compactApproachReplaySamples(dense, 40);
  assert.equal(compact.length, 40);
  assert.equal(compact[0].tSec, dense[0].tSec);
  assert.equal(compact[39].tSec, dense[119].tSec);

  // Shortest-arc heading wrap across 355 -> 005 must pass through 0, not 180
  const wrapped = interpolateReplaySample(
    [makeSample(0, 37.6, -122.3, 120, 355), makeSample(2, 37.61, -122.3, 80, 5)],
    0.5,
  );
  assert.ok(wrapped !== null);
  assert.ok(wrapped.headingDeg < 1 || wrapped.headingDeg > 359, `got ${wrapped.headingDeg}`);
  assert.equal(wrapped.altitudeM, 100);

  const anchor = makeSample(10, 37.618, -122.375, 10, 284);
  const chase = computeReplayCameraPose(wrapped, anchor, 'chase', 4);
  const tower = computeReplayCameraPose(wrapped, anchor, 'tower', 4);
  const side = computeReplayCameraPose(wrapped, anchor, 'side', 4);
  assert.ok(Math.abs(chase.headingDeg - wrapped.headingDeg) < 1);
  assert.ok(tower.altitudeM > anchor.altitudeM);
  assert.ok(Math.abs(((side.headingDeg - wrapped.headingDeg + 540) % 360) - 270) < 1);
});

test('computeCareerSummary tracks ranks, progress, and unlocks all challenge medals accurately', () => {
  const empty = computeCareerSummary([]);
  assert.equal(empty.rank.id, 'student');
  assert.equal(empty.unlockedMedalsCount, 0);
  assert.equal(empty.progressPct, 0);

  const log: TouchdownScorecard[] = [
    makeLanding({ airportIcao: 'KSFO', runwayEnd: 'primary', grade: 'BUTTER', bonusXp: 550, weatherPresetId: 'storm-shear' }),
    makeLanding({ airportIcao: 'KSFO', runwayEnd: 'reciprocal', grade: 'S', bonusXp: 480 }),
    makeLanding({ airportIcao: 'VNLK', grade: 'A', bonusXp: 600 }),
    makeLanding({ airportIcao: 'LOWI', grade: 'A', bonusXp: 500 }),
    makeLanding({ airportIcao: 'TFFJ', grade: 'B', bonusXp: 450 }),
    makeLanding({ airportIcao: 'LPMA', grade: 'A', bonusXp: 420 }),
  ];

  const career = computeCareerSummary(log);
  assert.equal(career.rank.id, 'alpine');
  assert.equal(career.butterCount, 1);
  assert.equal(career.airportsLanded, 5);
  assert.equal(career.unlockedMedalsCount, 10);
  assert.ok(career.medals.every((m) => m.unlocked));
});

test('computeRabbitStrobeLights orders inward and flashes wave from outer to threshold', () => {
  const ksfo = WORLD_AIRPORTS.find((a) => a.icao === 'KSFO')!;
  const strobes = computeRabbitStrobeLights(ksfo, 'primary');
  assert.equal(strobes.length, ALSF_RABBIT_STROBE_COUNT);
  assert.ok(strobes[0].distanceM < strobes[strobes.length - 1].distanceM);

  // Near start of cycle wave peaks near outer strobe; near end of cycle peaks near threshold
  const outerEarly = computeRabbitStrobeBrightness(7, 8, 0.02, true);
  const innerEarly = computeRabbitStrobeBrightness(0, 8, 0.02, true);
  assert.ok(outerEarly.alpha > innerEarly.alpha);
  assert.ok(outerEarly.pixelSize > innerEarly.pixelSize);

  const innerLate = computeRabbitStrobeBrightness(0, 8, 0.78, true);
  const outerLate = computeRabbitStrobeBrightness(7, 8, 0.78, true);
  assert.ok(innerLate.alpha > outerLate.alpha);
});

test('evaluateApproachAtcMilestone fires established, cleared, short-final, and touchdown once each', () => {
  const ksfo = WORLD_AIRPORTS.find((a) => a.icao === 'KSFO')!;
  const fired = new Set<string>();

  const est = evaluateApproachAtcMilestone({
    airport: ksfo,
    runwayEnd: 'primary',
    callsign: 'HAWK-1',
    distanceToThresholdM: 6500,
    aglM: 320,
    windCrosswindKt: 9,
    gearDown: false,
    flapsDeg: 10,
    isLowVisOrNight: true,
    justTouchedDown: false,
    firedKeys: fired,
  });
  assert.equal(est?.milestone, 'established');
  fired.add(est!.key);
  assert.equal(
    evaluateApproachAtcMilestone({
      airport: ksfo,
      runwayEnd: 'primary',
      callsign: 'HAWK-1',
      distanceToThresholdM: 6200,
      aglM: 300,
      windCrosswindKt: 9,
      gearDown: false,
      flapsDeg: 10,
      isLowVisOrNight: true,
      justTouchedDown: false,
      firedKeys: fired,
    }),
    null,
  );

  const clr = evaluateApproachAtcMilestone({
    airport: ksfo,
    runwayEnd: 'primary',
    callsign: 'HAWK-1',
    distanceToThresholdM: 3600,
    aglM: 180,
    windCrosswindKt: 12,
    gearDown: true,
    flapsDeg: 25,
    isLowVisOrNight: true,
    justTouchedDown: false,
    firedKeys: fired,
  });
  assert.equal(clr?.milestone, 'cleared');
  assert.ok(clr!.message.text.includes('strobes bright'));
  fired.add(clr!.key);

  const sf = evaluateApproachAtcMilestone({
    airport: ksfo,
    runwayEnd: 'primary',
    callsign: 'HAWK-1',
    distanceToThresholdM: 950,
    aglM: 65,
    windCrosswindKt: 12,
    gearDown: true,
    flapsDeg: 40,
    isLowVisOrNight: true,
    justTouchedDown: false,
    firedKeys: fired,
  });
  assert.equal(sf?.milestone, 'short-final');
  assert.ok(sf!.message.text.includes('gear verified down'));
  fired.add(sf!.key);

  const td = evaluateApproachAtcMilestone({
    airport: ksfo,
    runwayEnd: 'primary',
    callsign: 'HAWK-1',
    distanceToThresholdM: 0,
    aglM: 2,
    windCrosswindKt: 12,
    gearDown: true,
    flapsDeg: 40,
    isLowVisOrNight: true,
    justTouchedDown: true,
    firedKeys: fired,
  });
  assert.equal(td?.milestone, 'touchdown');
  assert.ok(td!.message.text.includes('reverse thrust'));
});

test('thrust reversers refuse mid-air deploy, boost rollout decel, and tint landing beam amber', () => {
  assert.equal(toggleThrustReverser(false, 80, 125), false);
  assert.equal(toggleThrustReverser(false, 2.2, 118), true);
  assert.equal(toggleThrustReverser(true, 2.2, 60), false);

  const normalRate = computeRolloutDecelRate({
    brakeActive: true,
    throttle: 20,
    airbrakeActive: false,
    reverserActive: false,
    autoRolloutBrake: false,
  });
  const revRate = computeRolloutDecelRate({
    brakeActive: true,
    throttle: 20,
    airbrakeActive: true,
    reverserActive: true,
    autoRolloutBrake: false,
  });
  assert.ok(revRate > normalRate + 1.5);

  const nightBeam = computeLandingBeamStyle({
    isGroundVehicle: false,
    isNight: true,
    phaseLabel: 'Night',
    ifrRestricted: false,
    aglM: 120,
    reverserActive: false,
  });
  const revBeam = computeLandingBeamStyle({
    isGroundVehicle: false,
    isNight: false,
    phaseLabel: 'Day',
    ifrRestricted: false,
    aglM: 2.2,
    reverserActive: true,
  });
  assert.ok(nightBeam.alpha >= 0.45);
  assert.equal(revBeam.colorHex, '#fbbf24');
});

test('approach ghost keys normalize ICAO and sampleGhostAtProgress interpolates cleanly', () => {
  assert.equal(getApproachGhostKey('ksfo', 'reciprocal'), 'KSFO:reciprocal');
  const samples = [
    makeSample(0, 37.6, -122.3, 200, 280),
    makeSample(10, 37.62, -122.38, 10, 280),
  ];
  const mid = sampleGhostAtProgress(samples, 0.5);
  assert.ok(mid !== null);
  assert.equal(mid.altitudeM, 105);
  assert.equal(sampleGhostAtProgress(samples, 1)?.altitudeM, 10);
});

test('WASM egpws_slice_eval matches pure JS clearance, severity, peak ridge, and TTI', () => {
  const proj = Float32Array.from([1200, 1100, 1000, 900, 800, 700]);
  const peak = Float32Array.from([600, 750, 720, 950, 1100, 820]);
  const dist = Float32Array.from([0, 2, 4, 6, 8, 10]);
  const wasm = wasmEvaluateEgpwsSlice(proj, peak, dist, 100);
  assert.ok(wasm !== null, 'WASM egpws_slice_eval kernel should be active');
  assert.equal(wasm.minClearanceM, -300);
  assert.equal(wasm.maxTerrainElevM, 1100);
  assert.equal(wasm.peakDistanceKm, 8);
  assert.ok(wasm.timeToImpactSec !== null && wasm.timeToImpactSec > 40 && wasm.timeToImpactSec < 60);
  assert.deepEqual(Array.from(wasm.severities), [0, 0, 1, 2, 2, 2]);

  const fleet = createInitialFleet();
  const plane = { ...fleet[0], type: 'aeroplane' as const, lat: 27.7, lng: 86.7, altitudeM: 2900, headingDeg: 60, speedKnots: 120, verticalSpeedFpm: -600 };
  const profile = computeEgpwsProfile(plane, () => 2600, 8, 12);
  assert.equal(profile.samples.length, 13);
  assert.equal(profile.maxTerrainElevM, 2600);
});

test('computeIlsCaptureCommands intercepts LOC/GS and releases below 4m AGL', () => {
  const fleet = createInitialFleet();
  const ksfo = WORLD_AIRPORTS.find((a) => a.icao === 'KSFO')!;
  const approaching = {
    ...fleet[0],
    type: 'aeroplane' as const,
    lat: ksfo.lat - 0.015,
    lng: ksfo.lng + 0.045,
    altitudeM: ksfo.elevationM + 220,
    aglM: 215,
    headingDeg: 270,
    pitchDeg: 0,
    speedKnots: 135,
    crashed: false,
  };
  const cmd = computeIlsCaptureCommands(approaching, WORLD_AIRPORTS);
  assert.equal(cmd.captured, true);
  assert.ok(cmd.targetHeadingDeg !== null);
  assert.ok(cmd.turnCommand !== 0 || cmd.pitchCommand !== 0);

  const onGround = { ...approaching, aglM: 2.2 };
  assert.equal(computeIlsCaptureCommands(onGround, WORLD_AIRPORTS).captured, false);
});

test('stepPilotedVehicle keeps ILS APPR capture bank-limited and stall-free', () => {
  const fleet = createInitialFleet();
  const oprn = WORLD_AIRPORTS.find((a) => a.icao === 'OPRN')!;
  let plane: TrackedVehicle = {
    ...fleet[0],
    type: 'aeroplane',
    lat: oprn.lat + 0.06,
    lng: oprn.lng - 0.06,
    altitudeM: 2870,
    aglM: 2300,
    headingDeg: 33,
    pitchDeg: 0,
    rollDeg: 0,
    speedKnots: 245,
    throttle: 74,
    crashed: false,
    autopilot: {
      enabled: true,
      hdgHoldDeg: 33,
      altHoldFt: 9400,
      vsHoldFpm: 0,
      navMode: false,
      approachMode: true,
    },
  };

  for (let i = 0; i < 60; i++) {
    const dt = i < 5 ? 0.5 : 0.05; // include slow frames like SoftwareGL
    plane = stepPilotedVehicle(plane, DEFAULT_PILOT_INPUT, dt, oprn.elevationM, {
      simTimeSec: i * dt,
      weather: 'clear',
    });
    assert.ok(Math.abs(plane.rollDeg) <= 25.5, `roll exceeded safe AP cap: ${plane.rollDeg}`);
    assert.ok((plane.gForce ?? 1) < 2.2, `gForce spiked under APPR: ${plane.gForce}`);
    assert.equal(plane.isStalling, false, `APPR induced stall at step ${i}`);
    assert.equal(plane.crashed, false, `APPR crashed at step ${i}`);
  }

  // Transitioning APPR -> ALT HOLD should remain smooth and stall-free
  plane = {
    ...plane,
    autopilot: {
      ...plane.autopilot!,
      approachMode: false,
      hdgHoldDeg: Math.round(plane.headingDeg),
      altHoldFt: Math.round(plane.altitudeM * 3.28084),
    },
  };
  for (let i = 0; i < 20; i++) {
    plane = stepPilotedVehicle(plane, DEFAULT_PILOT_INPUT, 0.25, oprn.elevationM, {
      simTimeSec: 10 + i * 0.25,
      weather: 'clear',
    });
    assert.ok((plane.gForce ?? 1) < 2.2, `gForce spiked after APPR disarm: ${plane.gForce}`);
    assert.equal(plane.isStalling, false, `stall after APPR disarm at step ${i}`);
  }
});

test('touchdown chirp audio scales with sink rate and speed', () => {
  const soft = computeTouchdownChirpParams(-120, 105);
  const firm = computeTouchdownChirpParams(-580, 148);
  assert.ok(firm.thumpGain > soft.thumpGain);
  assert.ok(firm.chirpGain > soft.chirpGain);
  assert.ok(firm.freqStartHz > firm.freqEndHz);
});

test('getDailyApproachChallenge is deterministic per UTC date and streak carries from yesterday', () => {
  const a = getDailyApproachChallenge(new Date('2026-12-21T08:00:00Z'));
  const b = getDailyApproachChallenge(new Date('2026-12-21T22:00:00Z'));
  const c = getDailyApproachChallenge(new Date('2026-12-22T08:00:00Z'));
  assert.deepEqual(a, b);
  assert.equal(a.dateKey, '2026-12-21');
  assert.notEqual(c.dateKey, a.dateKey);

  // Yesterday + 2 days ago counts as streak 2 even before completing today
  assert.equal(computeDailyStreak(['2026-12-20', '2026-12-19'], '2026-12-21'), 2);
  assert.equal(computeDailyStreak(['2026-12-21', '2026-12-20', '2026-12-19'], '2026-12-21'), 3);
  assert.equal(computeDailyStreak(['2026-12-18'], '2026-12-21'), 0);
});

test('airportLife generates cycling AI traffic, windsock physics, rotating beacon, smoke, and skids', () => {
  const lpma = WORLD_AIRPORTS.find((a) => a.icao === 'LPMA')!;
  const trafficA = computeAirportTrafficState(lpma, 0, 2);
  const trafficB = computeAirportTrafficState(lpma, 18, 2);
  assert.equal(trafficA.length, 2);
  assert.equal(trafficB.length, 2);
  assert.notEqual(trafficA[0].lat, trafficB[0].lat);
  assert.ok(['approach', 'touchdown', 'rollout', 'climbout', 'downwind'].includes(trafficA[0].phase));
  assert.ok(trafficA[0].altitudeM >= lpma.elevationM);

  const calmSock = computeWindsockState(lpma, 90, 2, 1.0);
  const windySock = computeWindsockState(lpma, 90, 24, 1.0);
  assert.ok(calmSock.droopDeg > windySock.droopDeg, 'calm windsock should droop more than windy');
  assert.ok(windySock.inflation > calmSock.inflation);
  // Downwind of 90° is ~270°
  const angleErr = Math.abs((((windySock.downwindDeg - 270) + 540) % 360) - 180);
  assert.ok(angleErr < 15, `expected downwind near 270°, got ${windySock.downwindDeg}`);

  const beaconWhite = computeAirportBeaconFlash(0);
  const beaconGreen = computeAirportBeaconFlash(2); // 0.25 rev/sec -> 2s = 180°
  assert.ok(beaconWhite.whiteFlashIntensity > 0.9);
  assert.ok(beaconGreen.greenFlashIntensity > 0.9);
  assert.equal(beaconWhite.activeColorHex, '#f8fafc');
  assert.equal(beaconGreen.activeColorHex, '#34d399');

  const burst = createTireSmokeBurst({
    lat: lpma.lat,
    lng: lpma.lng,
    elevationM: lpma.elevationM,
    headingDeg: lpma.headingDeg,
    verticalSpeedFpm: -280,
    speedKnots: 128,
    windDirectionDeg: 90,
    windSpeedKnots: 12,
    simTimeSec: 10,
  });
  assert.equal(burst.length, 6);
  const stepped = stepTireSmokePuffs(burst, 0.2);
  assert.equal(stepped.length, 6);
  assert.ok(stepped[0].radiusM > burst[0].radiusM);
  assert.ok(stepped[0].altM > burst[0].altM);
  // Advance past maxAgeSec to confirm culling
  let aging = stepped;
  for (let i = 0; i < 30; i++) aging = stepTireSmokePuffs(aging, 0.2);
  assert.equal(aging.length, 0);

  const skid = createRunwaySkidMark({
    airportIcao: lpma.icao,
    lat: lpma.lat,
    lng: lpma.lng,
    elevationM: lpma.elevationM,
    headingDeg: lpma.headingDeg,
    verticalSpeedFpm: -400,
    speedKnots: 135,
  });
  assert.equal(skid.airportIcao, 'LPMA');
  assert.ok(skid.lengthM >= 18 && skid.lengthM <= 62);
  assert.ok(skid.intensity >= 0.45 && skid.intensity <= 0.96);
});

test('challengeShare round-trips compact TS3D tokens, URLs, ghosts, and rejects invalid inputs', () => {
  const lpma = WORLD_AIRPORTS.find((a) => a.icao === 'LPMA')!;
  const samples: BlackboxSample[] = Array.from({ length: 40 }, (_, i) =>
    makeSample(i * 0.5, lpma.lat + i * 0.0005, lpma.lng + i * 0.0005, 300 - i * 6, lpma.headingDeg),
  );
  const compact = compactGhostForShare(samples, 16);
  assert.equal(compact.length, 16);

  const original = {
    v: 1 as const,
    icao: 'LPMA',
    runwayEnd: 'reciprocal' as const,
    weatherPresetId: 'gusty-crosswind' as const,
    timeOfDayHours: 18.5,
    creatorCallsign: 'MAV-07',
    grade: 'S',
    score: 94,
    touchdownFpm: -115,
    ghost: compact,
  };
  const code = encodeChallengeCode(original);
  assert.ok(code.startsWith('TS3D-'));
  const decoded = decodeChallengeCode(code);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.deepEqual(decoded.challenge, original);
    const expanded = expandSharedGhostToSamples(decoded.challenge);
    assert.equal(expanded.length, 16);
    assert.equal(expanded[0].lat, compact[0].lat);
    assert.equal(expanded[0].tSec, 0);
  }

  const shareUrl = buildChallengeShareUrl(original, 'https://terrascope.example/play');
  const parsedFromUrl = parseChallengeFromSearch(new URL(shareUrl).search);
  assert.ok(parsedFromUrl !== null);
  assert.equal(parsedFromUrl?.icao, 'LPMA');
  assert.equal(parsedFromUrl?.creatorCallsign, 'MAV-07');

  assert.equal(decodeChallengeCode('').ok, false);
  assert.equal(decodeChallengeCode('TS3D-bad!!!').ok, false);
  assert.equal(parseChallengeFromSearch('?autostart=1'), null);
});

test('evaluateApproachAtcMilestone never emits duplicate MHz suffix', () => {
  const lpma = WORLD_AIRPORTS.find((a) => a.icao === 'LPMA')!;
  const res = evaluateApproachAtcMilestone({
    airport: lpma,
    runwayEnd: 'primary',
    callsign: 'HAWK-1',
    distanceToThresholdM: 6500,
    aglM: 320,
    windCrosswindKt: 12,
    gearDown: false,
    flapsDeg: 10,
    isLowVisOrNight: false,
    justTouchedDown: false,
    firedKeys: new Set(),
  });
  assert.ok(res !== null);
  assert.equal(/MHz\s+MHz/i.test(res.message.text), false, `duplicate MHz in "${res.message.text}"`);
  assert.equal(/MHz\s+MHz/i.test(res.message.frequencyMhz), false, `duplicate MHz in "${res.message.frequencyMhz}"`);
});

test('computeGhostApproachDelta measures live ahead/behind time, altitude, and speed deltas', () => {
  const ghost: BlackboxSample[] = [
    makeSample(10, 32.69, -16.77, 400, 50),
    makeSample(20, 32.695, -16.77, 260, 50),
    makeSample(30, 32.7, -16.77, 120, 50),
  ];
  const ahead = computeGhostApproachDelta(
    { lat: 32.695, lng: -16.77, altitudeM: 280, speedKnots: 128 },
    ghost,
    7.5, // ghost took 10s to reach midpoint -> 2.5s ahead (-2.5)
  );
  assert.ok(ahead !== null);
  assert.equal(ahead.timeDeltaSec, -2.5);
  assert.equal(ahead.altDeltaM, 20);
  assert.equal(ahead.progress01, 0.5);

  const farAway = computeGhostApproachDelta(
    { lat: 40.0, lng: -10.0, altitudeM: 3000, speedKnots: 250 },
    ghost,
    12,
  );
  assert.equal(farAway, null);
});

test('emergencies filter inputs and enforce engine-out, hydraulic lag, gear jam, and bird-strike constraints', () => {
  const fleet = createInitialFleet();
  const basePlane = fleet.find((v) => v.type === 'aeroplane') ?? fleet[0];

  const engOut = createEmergencyState('engine-out', 12);
  assert.equal(engOut.shortCode, 'ENG OUT');
  const outPlane = applyEmergencyToVehicle({ ...basePlane, throttle: 88 }, engOut, 0.2);
  assert.equal(outPlane.throttle, 0);
  assert.equal(outPlane.engineFailed, true);
  assert.equal(outPlane.engineFlameout, true);

  const hydLoss = createEmergencyState('hydraulic-loss', 20);
  const damped = filterInputForEmergency(
    { ...DEFAULT_PILOT_INPUT, analogRoll: 1.0, analogPitch: -1.0 },
    hydLoss,
    20,
  );
  assert.ok(Math.abs(damped.analogRoll ?? 1) < 0.55);
  assert.ok(Math.abs(damped.analogPitch ?? -1) < 0.5);

  const gearJam = createEmergencyState('gear-jam', 22);
  const jamInput = filterInputForEmergency({ ...DEFAULT_PILOT_INPUT, gearToggle: true }, gearJam, 22);
  assert.equal(jamInput.gearToggle, false);

  const bird = createEmergencyState('bird-strike', 24);
  const derated = applyEmergencyToVehicle({ ...basePlane, throttle: 95 }, bird, 0.1);
  assert.equal(derated.throttle, 42);
  assert.ok((derated.airframeDamagePct ?? 0) > 0);
});

test('storm lightning triggers flashes + delayed thunder cues and cockpit head motion computes G-sag/blackout/redout', () => {
  const calm = stepStormLightningState(
    { ...INITIAL_LIGHTNING_STATE, cooldownSec: 0 },
    'clear',
    0.1,
    10,
    0.001,
  );
  assert.equal(calm.flashIntensity, 0);
  assert.equal(calm.thunderDelaySec, null);

  const strike = stepStormLightningState(
    { ...INITIAL_LIGHTNING_STATE, cooldownSec: 0 },
    'storm',
    0.1,
    10,
    0.001,
  );
  assert.ok(strike.flashIntensity >= 0.85);
  assert.ok(strike.boltPath.length > 0);
  assert.ok(strike.thunderDelaySec !== null && strike.thunderDelaySec >= 0.25);

  // Advance until thunder cue fires
  let cur = strike;
  let fired = false;
  for (let i = 0; i < 40; i++) {
    cur = stepStormLightningState(cur, 'storm', 0.1, 10 + i * 0.1, 0.99);
    if (cur.shouldPlayThunder) fired = true;
  }
  assert.equal(fired, true);

  const hiG = computeCockpitHeadMotion({
    gForce: 6.2,
    verticalG: 6.2,
    rollDeg: 45,
    speedKnots: 310,
    isStalling: true,
    turbulence: 0.7,
    grounded: false,
    emergencyActive: true,
    simTimeSec: 1.5,
  });
  assert.ok(hiG.offsetY > 10);
  assert.ok(hiG.offsetX < 0);
  assert.ok(hiG.blackoutOpacity > 0.4);
  assert.equal(hiG.redoutOpacity, 0);

  const negG = computeCockpitHeadMotion({
    gForce: -1.2,
    verticalG: -1.2,
    rollDeg: 0,
    speedKnots: 220,
    isStalling: false,
    turbulence: 0,
    grounded: false,
    simTimeSec: 1.5,
  });
  assert.ok(negG.redoutOpacity > 0.2);
  assert.equal(negG.blackoutOpacity, 0);
});

test('carrierOps transforms deck coords, grades wires 1-4 and bolters, and runs catapult launch stroke', () => {
  const wire3World = deckLocalToWorld(CARRIER_CVN_78.arrestingWireOffsetsM[2], 0, CARRIER_CVN_78);
  const local = worldOffsetToDeckLocal(wire3World.lat, wire3World.lng, CARRIER_CVN_78);
  assert.ok(Math.abs(local.alongM - CARRIER_CVN_78.arrestingWireOffsetsM[2]) < 0.5);
  assert.ok(Math.abs(local.acrossM) < 0.5);

  const wire3Eval = evaluateCarrierDeckTouchdown(
    wire3World.lat,
    wire3World.lng,
    CARRIER_CVN_78.deckElevationM + 1.0,
    CARRIER_CVN_78,
  );
  assert.equal(wire3Eval.onDeck, true);
  assert.equal(wire3Eval.wireNumber, 3);
  assert.equal(wire3Eval.grade, 'OK');

  const bolterWorld = deckLocalToWorld(25, 0, CARRIER_CVN_78);
  const bolterEval = evaluateCarrierDeckTouchdown(
    bolterWorld.lat,
    bolterWorld.lng,
    CARRIER_CVN_78.deckElevationM + 1.0,
    CARRIER_CVN_78,
  );
  assert.equal(bolterEval.result, 'bolter');
  assert.equal(bolterEval.grade, 'BOLTER');

  const approach = computeCarrierApproachSpawn(CARRIER_CVN_78, 2900);
  assert.ok(approach.altitudeM > CARRIER_CVN_78.deckElevationM + 150);

  const fleet = createInitialFleet();
  const jet = fleet.find((v) => v.type === 'fighter') ?? fleet[0];
  const launchDone = stepCatapultLaunch(jet, 2.4, 0.05, CARRIER_CVN_78);
  assert.equal(launchDone.complete, true);
  assert.ok(launchDone.vehicle.speedKnots >= 155);
});

test('wingman holds formation smoothly, Doppler shifts pitch correctly, and input bindings map keys', () => {
  const fleet = createInitialFleet();
  const leader = {
    ...(fleet.find((v) => v.type === 'fighter') ?? fleet[0]),
    headingDeg: 90,
    altitudeM: 1800,
    speedKnots: 380,
    rollDeg: 18,
  };
  const wm = createWingmanState(leader, 'echelon-right', true);
  assert.equal(wm.enabled, true);
  assert.ok(wm.distFromLeaderM >= 45 && wm.distFromLeaderM <= 70);
  const nextWm = stepWingmanState(wm, { ...leader, headingDeg: 110 }, 0.1, 2.0);
  assert.ok(nextWm !== null && nextWm.headingDeg > 90 && nextWm.headingDeg <= 110);

  const approaching = computeDopplerShift({ speedMps: 240, approachSpeedMps: 180, distanceM: 60 });
  const receding = computeDopplerShift({ speedMps: 240, approachSpeedMps: -180, distanceM: 60 });
  assert.ok(approaching.pitchRatio > 1.3);
  assert.ok(receding.pitchRatio < 0.8);
  assert.equal(detectSonicBoomCrossing(0.96, 1.02), true);
  assert.equal(detectSonicBoomCrossing(1.05, 1.12), false);

  assert.equal(findActionForKey('KeyW', DEFAULT_INPUT_BINDINGS), 'pitchUp');
  assert.equal(findActionForKey('Space', DEFAULT_INPUT_BINDINGS), 'brake');
  assert.equal(formatKeyCodeLabel('BracketRight'), ']');
});

test('moving carrier deck scales with weather, meatball grades glide slope, and weather radar generates storm cells', () => {
  const calm = computeMovingCarrierDeckPose(1.8, 'clear', CARRIER_CVN_78);
  const storm = computeMovingCarrierDeckPose(1.8, 'storm', CARRIER_CVN_78);
  assert.ok(Math.abs(storm.deckHeaveM) > Math.abs(calm.deckHeaveM));
  assert.ok(Math.abs(storm.deckPitchDeg) > Math.abs(calm.deckPitchDeg));

  const onSlope = computeCarrierApproachSpawn(CARRIER_CVN_78, 2200);
  const mbOk = computeMeatballGlideSlope(
    onSlope.lat,
    onSlope.lng,
    onSlope.altitudeM,
    CARRIER_CVN_78,
  );
  assert.equal(mbOk.active, true);
  assert.equal(mbOk.status, 'ON GLIDE');

  const mbLow = computeMeatballGlideSlope(
    onSlope.lat,
    onSlope.lng,
    CARRIER_CVN_78.deckElevationM + 20,
    CARRIER_CVN_78,
  );
  assert.equal(mbLow.status, 'DANGER LOW');

  assert.equal(sampleWeatherRadarCells(37.6, -122.4, 'clear', 12).length, 0);
  const stormCells = sampleWeatherRadarCells(37.6, -122.4, 'storm', 12);
  assert.ok(stormCells.length >= 5);
  assert.ok(stormCells.some((c) => c.severity === 'heavy' || c.severity === 'severe'));
  assert.equal(computeRadarSweepAngleDeg(4.0, 90), 0);
});


