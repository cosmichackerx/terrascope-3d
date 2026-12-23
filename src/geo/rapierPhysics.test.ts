import assert from 'node:assert/strict';
import test from 'node:test';
import { computeAirportSceneryGeometry, WORLD_AIRPORTS } from './airports';
import { createInitialFleet, DEFAULT_PILOT_INPUT } from './fleet';
import {
  classifySurfaceGrip,
  computeWaveBuoyancySample,
  DEFAULT_THERMAL_STATE,
  getRapierStatus,
  initRapierPhysics,
  isRapierReady,
  RapierVehiclePhysicsWorld,
  stepTireAndBrakeThermals,
} from './rapierPhysics';
import type { TrackedVehicle } from './types';

test('Rapier 3D WASM initializes cleanly and reports version', async () => {
  const ok = await initRapierPhysics();
  assert.equal(ok, true);
  assert.equal(isRapierReady(), true);
  const status = getRapierStatus();
  assert.equal(status.ready, true);
  assert.equal(status.error, null);
  assert.ok(typeof status.version === 'string' && status.version.length > 0);
});

test('classifySurfaceGrip ranks dry tarmac > gravel > wet tarmac > snow/ice friction', () => {
  const dry = classifySurfaceGrip({ weather: 'clear', onRunway: true });
  const gravel = classifySurfaceGrip({ weather: 'clear', onRunway: false, groundElevationM: 1800 });
  const wet = classifySurfaceGrip({ weather: 'rain', onRunway: true });
  const snow = classifySurfaceGrip({ weather: 'snow', onRunway: true });

  assert.equal(dry.surfaceType, 'dry-tarmac');
  assert.equal(gravel.surfaceType, 'gravel');
  assert.equal(wet.surfaceType, 'wet-tarmac');
  assert.equal(snow.surfaceType, 'snow-ice');
  assert.ok(dry.frictionCoeff > gravel.frictionCoeff);
  assert.ok(gravel.frictionCoeff > wet.frictionCoeff);
  assert.ok(wet.frictionCoeff > snow.frictionCoeff);
  assert.ok(dry.brakingMultiplier > wet.brakingMultiplier);
  assert.ok(wet.brakingMultiplier > snow.brakingMultiplier);
});

test('Rapier heightfield terrain patch, 4-wheel car suspension, and airport building colliders work end-to-end', async () => {
  await initRapierPhysics();
  const ksfo = WORLD_AIRPORTS.find((a) => a.icao === 'KSFO')!;
  const scenery = computeAirportSceneryGeometry(ksfo);
  const terminal = scenery.buildings.find((b) => b.kind === 'terminal') ?? scenery.buildings[0];

  const fleet = createInitialFleet();
  const baseCar = fleet.find((v) => v.type === 'car') ?? fleet[0];
  const car: TrackedVehicle = {
    ...baseCar,
    type: 'car',
    lat: ksfo.lat,
    lng: ksfo.lng,
    altitudeM: ksfo.elevationM + 0.4,
    aglM: 0.4,
    speedKmh: 62,
    onRoadLocked: true,
  };

  const world = new RapierVehiclePhysicsWorld();
  try {
    let lastOut = world.stepVehicle(car, DEFAULT_PILOT_INPUT, 1 / 60, ksfo.elevationM, {
      weather: 'rain',
      airport: ksfo,
      sampleTerrainElev: (lat) => ksfo.elevationM + (lat - ksfo.lat) * 200,
    });
    for (let i = 0; i < 30; i++) {
      lastOut = world.stepVehicle(
        car,
        { ...DEFAULT_PILOT_INPUT, throttleUp: i > 8, turnRight: i > 16 },
        1 / 60,
        ksfo.elevationM,
        {
          weather: 'rain',
          airport: ksfo,
          sampleTerrainElev: (lat) => ksfo.elevationM + (lat - ksfo.lat) * 200,
        },
      );
    }
    assert.equal(lastOut.active, true);
    assert.equal(lastOut.heightfieldActive, true);
    assert.ok(lastOut.buildingColliderCount >= 3, `expected >= 3 building colliders, got ${lastOut.buildingColliderCount}`);
    assert.equal(lastOut.surfaceGrip.surfaceType, 'wet-tarmac');
    assert.equal(lastOut.wheelCompressions.length, 4);
    assert.equal(lastOut.collidedObstacle, null);

    // Move directly inside terminal building footprint -> expect collision report
    const hitCar: TrackedVehicle = {
      ...car,
      lat: terminal.lat,
      lng: terminal.lng,
      altitudeM: ksfo.elevationM + 3,
      aglM: 3,
    };
    const hitOut = world.stepVehicle(hitCar, DEFAULT_PILOT_INPUT, 1 / 60, ksfo.elevationM, {
      weather: 'clear',
      airport: ksfo,
    });
    assert.ok(hitOut.collidedObstacle !== null, 'expected building obstacle collision');
  } finally {
    world.dispose();
  }
});

test('Rapier 2-wheel bike suspension and aircraft touchdown gear bounce stay bounded', async () => {
  await initRapierPhysics();
  const fleet = createInitialFleet();
  const baseBike = fleet.find((v) => v.type === 'bike') ?? fleet[0];
  const bike: TrackedVehicle = { ...baseBike, type: 'bike', aglM: 0.35, speedKmh: 78 };

  const world = new RapierVehiclePhysicsWorld();
  try {
    const bikeOut = world.stepVehicle(bike, { ...DEFAULT_PILOT_INPUT, throttleUp: true, turnLeft: true }, 1 / 60, 600);
    assert.equal(bikeOut.active, true);
    assert.equal(bikeOut.wheelCompressions.length, 2);

    const basePlane = fleet.find((v) => v.type === 'aeroplane') ?? fleet[0];
    const airPlane: TrackedVehicle = {
      ...basePlane,
      type: 'aeroplane',
      aglM: 12,
      verticalSpeedFpm: -360,
      speedKnots: 124,
      rollDeg: 4,
    };
    const airOut = world.stepVehicle(airPlane, DEFAULT_PILOT_INPUT, 1 / 60, 500);
    assert.equal(airOut.grounded, false);
    assert.equal(airOut.heaveOffsetM, 0);

    const tdPlane: TrackedVehicle = { ...airPlane, aglM: 1.4, verticalSpeedFpm: -420 };
    const tdOut = world.stepVehicle(tdPlane, DEFAULT_PILOT_INPUT, 1 / 60, 500);
    assert.equal(tdOut.active, true);
    assert.equal(tdOut.grounded, true);
    assert.ok(tdOut.impactImpulseNs > 0);
    assert.ok(Math.abs(tdOut.suspPitchDeg) <= 3.5);
    assert.ok(Math.abs(tdOut.suspRollDeg) <= 3.5);
  } finally {
    world.dispose();
  }
});

test('stepTireAndBrakeThermals models brake heat fade, airflow cooling, and wet aquaplaning', () => {
  // Heavy high-speed braking heats brakes and induces fade
  let th = { ...DEFAULT_THERMAL_STATE };
  for (let i = 0; i < 60; i++) {
    th = stepTireAndBrakeThermals(th, {
      grounded: true,
      speedMps: 45,
      braking: true,
      surfaceType: 'dry-tarmac',
      dtSec: 0.1,
    });
  }
  assert.ok(th.brakeTempC > 420, `expected hot brakes > 420°C, got ${th.brakeTempC}`);
  assert.ok(th.brakeFadeFactor < 1.0, `expected brake fade < 1.0, got ${th.brakeFadeFactor}`);
  assert.equal(th.aquaplaneActive, false);

  // Wet tarmac at high speed triggers aquaplaning and drastic grip loss
  const wetFast = stepTireAndBrakeThermals(DEFAULT_THERMAL_STATE, {
    grounded: true,
    speedMps: 36,
    braking: false,
    surfaceType: 'wet-tarmac',
    dtSec: 0.1,
    simTimeSec: 1.2,
  });
  assert.equal(wetFast.aquaplaneActive, true);
  assert.ok(wetFast.effectiveGripMultiplier < 0.45);
});

test('computeWaveBuoyancySample scales storm waves above calm seas and Rapier activates boat water buoyancy', async () => {
  const calm = computeWaveBuoyancySample({
    lat: 37.8,
    lng: -122.4,
    simTimeSec: 2.1,
    weather: 'clear',
    submersionM: 0.4,
  });
  const storm = computeWaveBuoyancySample({
    lat: 37.8,
    lng: -122.4,
    simTimeSec: 2.1,
    weather: 'storm',
    submersionM: 1.2,
  });
  assert.ok(Math.abs(storm.waveHeightM) > Math.abs(calm.waveHeightM));
  assert.ok(storm.buoyancyAccelMps2 > calm.buoyancyAccelMps2);
  assert.ok(storm.waterDragMultiplier > calm.waterDragMultiplier);

  await initRapierPhysics();
  const fleet = createInitialFleet();
  const baseBoat = fleet.find((v) => v.type === 'boat') ?? fleet[0];
  const boat: TrackedVehicle = { ...baseBoat, type: 'boat', lat: 37.8, lng: -122.4, aglM: 0.1 };
  const world = new RapierVehiclePhysicsWorld();
  try {
    const out = world.stepVehicle(boat, DEFAULT_PILOT_INPUT, 1 / 60, 0, { weather: 'storm' });
    assert.equal(out.active, true);
    assert.equal(out.waterBuoyancyActive, true);
    assert.ok(Number.isFinite(out.waveHeightM));
  } finally {
    world.dispose();
  }
});
