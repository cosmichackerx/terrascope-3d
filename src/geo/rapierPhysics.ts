import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { computeAirportSceneryGeometry, type AirportBuildingPart } from './airports';
import { clamp, destinationPoint } from './geodesy';
import type { AirportRunway, PilotInput, TrackedVehicle, WeatherMode } from './types';

export type SurfaceType =
  | 'dry-tarmac'
  | 'wet-tarmac'
  | 'snow-ice'
  | 'gravel'
  | 'grass-dirt';

export interface SurfaceGripInfo {
  surfaceType: SurfaceType;
  label: string;
  frictionCoeff: number;
  brakingMultiplier: number;
  wheelSlipMultiplier: number;
  dragMultiplier: number;
  plumeColorHex: string;
  plumeOpacity: number;
}

/**
 * Classifies ground/runway tire grip and plume visuals from weather, road/runway
 * contact, and vehicle context.
 */
export function classifySurfaceGrip(params: {
  weather?: WeatherMode;
  onRunway?: boolean;
  onRoadLocked?: boolean;
  groundElevationM?: number;
  vehicleType?: TrackedVehicle['type'];
}): SurfaceGripInfo {
  const { weather = 'clear', onRunway = false, onRoadLocked = false, groundElevationM = 0 } = params;
  const paved = onRunway || onRoadLocked;

  if (weather === 'snow' || (paved && groundElevationM > 2900 && weather !== 'clear')) {
    return {
      surfaceType: 'snow-ice',
      label: 'Snow / Ice',
      frictionCoeff: 0.28,
      brakingMultiplier: 0.36,
      wheelSlipMultiplier: 0.55,
      dragMultiplier: 1.18,
      plumeColorHex: '#e0f2fe',
      plumeOpacity: 0.62,
    };
  }
  if (weather === 'rain' || weather === 'storm') {
    return {
      surfaceType: 'wet-tarmac',
      label: paved ? 'Wet Tarmac' : 'Mud / Wet',
      frictionCoeff: paved ? 0.58 : 0.42,
      brakingMultiplier: paved ? 0.64 : 0.48,
      wheelSlipMultiplier: paved ? 0.78 : 0.62,
      dragMultiplier: paved ? 1.08 : 1.24,
      plumeColorHex: paved ? '#cbd5e1' : '#78716c',
      plumeOpacity: paved ? 0.48 : 0.58,
    };
  }
  if (paved) {
    return {
      surfaceType: 'dry-tarmac',
      label: 'Dry Tarmac',
      frictionCoeff: 0.95,
      brakingMultiplier: 1.0,
      wheelSlipMultiplier: 1.0,
      dragMultiplier: 1.0,
      plumeColorHex: '#f1f5f9',
      plumeOpacity: 0.25,
    };
  }
  if (groundElevationM > 1400) {
    return {
      surfaceType: 'gravel',
      label: 'Gravel',
      frictionCoeff: 0.62,
      brakingMultiplier: 0.7,
      wheelSlipMultiplier: 0.82,
      dragMultiplier: 1.16,
      plumeColorHex: '#d6c7b2',
      plumeOpacity: 0.55,
    };
  }
  return {
    surfaceType: 'grass-dirt',
    label: 'Grass / Dirt',
    frictionCoeff: 0.48,
    brakingMultiplier: 0.56,
    wheelSlipMultiplier: 0.7,
    dragMultiplier: 1.28,
    plumeColorHex: '#b8a282',
    plumeOpacity: 0.52,
  };
}

export interface RapierPhysicsStatus {
  ready: boolean;
  initializing: boolean;
  version: string | null;
  error: string | null;
}

export interface RapierStepOptions {
  weather?: WeatherMode;
  onRunway?: boolean;
  airport?: AirportRunway | null;
  sampleTerrainElev?: (lat: number, lng: number) => number;
}

export interface TireBrakeThermalState {
  tireTempC: number;
  brakeTempC: number;
  /** 1.0 when cool, fades down to 0.42 when overheated (> 480°C) */
  brakeFadeFactor: number;
  /** True when rolling fast across wet/storm standing water */
  aquaplaneActive: boolean;
  /** Extra lateral wobble during hydroplaning (deg) */
  aquaplaneYawJitterDeg: number;
  /** Effective grip multiplier combining surface grip, tire heat, and aquaplaning */
  effectiveGripMultiplier: number;
}

export const DEFAULT_THERMAL_STATE: TireBrakeThermalState = {
  tireTempC: 24,
  brakeTempC: 26,
  brakeFadeFactor: 1,
  aquaplaneActive: false,
  aquaplaneYawJitterDeg: 0,
  effectiveGripMultiplier: 1,
};

/**
 * Pure thermal and aquaplaning step for tires and brakes.
 * Braking at high speed spikes brake temperature and induces fade above 420°C;
 * airflow cools both systems; wet standing water above threshold speed triggers aquaplaning.
 */
export function stepTireAndBrakeThermals(
  prev: TireBrakeThermalState,
  params: {
    grounded: boolean;
    speedMps: number;
    braking: boolean;
    surfaceType: SurfaceType;
    dtSec: number;
    simTimeSec?: number;
  },
): TireBrakeThermalState {
  const dt = clamp(params.dtSec, 0.005, 0.25);
  const ambientC = params.surfaceType === 'snow-ice' ? 0 : 22;
  const speed = Math.max(0, params.speedMps);

  // Cooling airflow increases with speed; wet/snow splashes cool faster
  const wetCoolBonus =
    params.surfaceType === 'wet-tarmac' ? 1.55 : params.surfaceType === 'snow-ice' ? 1.9 : 1.0;
  const coolingRate = (0.045 + speed * 0.0022) * wetCoolBonus;

  let brakeTempC = prev.brakeTempC - (prev.brakeTempC - ambientC) * coolingRate * dt;
  let tireTempC = prev.tireTempC - (prev.tireTempC - ambientC) * (0.032 + speed * 0.0014) * wetCoolBonus * dt;

  if (params.grounded) {
    // Rolling tire warmth
    tireTempC += speed * (params.surfaceType === 'dry-tarmac' ? 0.14 : 0.09) * dt;
    if (params.braking && speed > 1.5) {
      // Braking converts kinetic energy directly into rotor/pad heat
      brakeTempC += (18 + speed * 2.9) * dt;
      tireTempC += (4 + speed * 0.48) * dt;
    }
  }

  brakeTempC = clamp(brakeTempC, ambientC, 780);
  tireTempC = clamp(tireTempC, ambientC, 195);

  // Brake fade begins around 420°C and bottoms at 0.42× bite near 750°C
  const brakeFadeFactor =
    brakeTempC <= 420
      ? 1.0
      : clamp(1.0 - ((brakeTempC - 420) / 330) * 0.58, 0.42, 1.0);

  // Aquaplaning on wet tarmac/mud at high speed (~26 m/s = 50 kt / 94 km/h)
  const aquaplaneActive =
    params.grounded &&
    params.surfaceType === 'wet-tarmac' &&
    speed >= 26;

  // Warm slick tires peak slightly above ambient; cold/overheated tires lose a little bite
  const tireTempFactor =
    tireTempC < 45
      ? 0.94 + (tireTempC / 45) * 0.06
      : tireTempC <= 115
        ? 1.03
        : clamp(1.03 - ((tireTempC - 115) / 100) * 0.22, 0.81, 1.03);

  const aquaplaneGrip = aquaplaneActive ? 0.34 : 1.0;
  const effectiveGripMultiplier = Number(clamp(tireTempFactor * aquaplaneGrip, 0.25, 1.05).toFixed(2));
  const aquaplaneYawJitterDeg = aquaplaneActive
    ? Number((Math.sin((params.simTimeSec ?? 0) * 9.5) * clamp((speed - 24) * 0.08, 0.4, 2.2)).toFixed(2))
    : 0;

  return {
    tireTempC: Math.round(tireTempC),
    brakeTempC: Math.round(brakeTempC),
    brakeFadeFactor: Number(brakeFadeFactor.toFixed(2)),
    aquaplaneActive,
    aquaplaneYawJitterDeg,
    effectiveGripMultiplier,
  };
}

export interface RapierStepOutput {
  active: boolean;
  grounded: boolean;
  /** Subtle chassis vertical heave offset from spring compression/bounce (meters) */
  heaveOffsetM: number;
  /** Suspension-induced nose pitch delta (degrees) */
  suspPitchDeg: number;
  /** Suspension-induced body roll delta (degrees) */
  suspRollDeg: number;
  /** Normalized compression 0 (drooped) .. 1 (bottomed) per wheel */
  wheelCompressions: number[];
  /** Vertical impulse peak measured during touchdown contact (N·s) */
  impactImpulseNs: number;
  /** Rigid-body forward speed estimate when ground vehicle raycast is active */
  chassisSpeedMps: number;
  /** True when the terrain collider is using a real Rapier heightfield patch */
  heightfieldActive: boolean;
  /** Number of airport building box colliders mounted in Rapier */
  buildingColliderCount: number;
  /** Active building obstacle collision label, if intersecting */
  collidedObstacle: string | null;
  /** Computed surface grip profile applied to Rapier friction */
  surfaceGrip: SurfaceGripInfo;
  /** Live tire temperature, brake fade, and wet aquaplaning state */
  thermals: TireBrakeThermalState;
  /** True when craft is floating/ditching on water waves */
  waterBuoyancyActive: boolean;
  /** Wave height displacement in meters */
  waveHeightM: number;
}

export interface WaveBuoyancySample {
  waveHeightM: number;
  slopePitchDeg: number;
  slopeRollDeg: number;
  buoyancyAccelMps2: number;
  waterDragMultiplier: number;
}

/**
 * Pure multi-octave Gerstner-style wave surface height and hydrostatic buoyancy
 * sample powering Rapier boats and aircraft water ditching.
 */
export function computeWaveBuoyancySample(params: {
  lat: number;
  lng: number;
  simTimeSec: number;
  weather?: WeatherMode;
  submersionM: number;
}): WaveBuoyancySample {
  const { lat, lng, simTimeSec, weather = 'clear', submersionM } = params;
  const seaState =
    weather === 'storm' ? 2.4 : weather === 'rain' ? 1.25 : weather === 'clouds' ? 0.72 : 0.42;
  const x = lng * 111_320 * 0.04;
  const y = lat * 111_320 * 0.04;

  const w1 = Math.sin(x * 0.65 + simTimeSec * 1.45) * 0.55;
  const w2 = Math.cos(y * 0.85 - simTimeSec * 1.15) * 0.35;
  const w3 = Math.sin((x + y) * 1.2 + simTimeSec * 2.1) * 0.18;
  const waveHeightM = Number(((w1 + w2 + w3) * seaState).toFixed(3));

  const slopePitchDeg = Number(
    clamp(Math.cos(y * 0.85 - simTimeSec * 1.15) * seaState * 2.8, -8.5, 8.5).toFixed(2),
  );
  const slopeRollDeg = Number(
    clamp(Math.cos(x * 0.65 + simTimeSec * 1.45) * seaState * 3.4, -10.5, 10.5).toFixed(2),
  );

  const depth = clamp(submersionM, 0, 2.5);
  const buoyancyAccelMps2 = Number((depth * 14.5).toFixed(2));
  const waterDragMultiplier = depth > 0.05 ? Number((1 + depth * 0.55).toFixed(2)) : 1.0;

  return { waveHeightM, slopePitchDeg, slopeRollDeg, buoyancyAccelMps2, waterDragMultiplier };
}

type RapierModule = typeof RAPIER_NS;

let rapierMod: RapierModule | null = null;
let initPromise: Promise<boolean> | null = null;
let initError: string | null = null;

/**
 * Lazily initializes the Rapier 3D WASM physics engine singleton.
 * Safe in browsers, Web Workers, and Node.js test environments.
 */
export async function initRapierPhysics(): Promise<boolean> {
  if (rapierMod) return true;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const mod = (await import('@dimforge/rapier3d-compat')) as unknown as {
        default?: RapierModule;
      } & RapierModule;
      const api: RapierModule = mod.default ?? mod;
      await api.init();
      rapierMod = api;
      initError = null;
      if (typeof document !== 'undefined' && document.body) {
        document.body.dataset.rapier = 'active';
      }
      return true;
    } catch (err) {
      initError = err instanceof Error ? err.message : String(err);
      if (typeof document !== 'undefined' && document.body) {
        document.body.dataset.rapier = 'error';
      }
      return false;
    }
  })();

  return initPromise;
}

export function isRapierReady(): boolean {
  return rapierMod !== null;
}

export function getRapierStatus(): RapierPhysicsStatus {
  return {
    ready: rapierMod !== null,
    initializing: initPromise !== null && rapierMod === null && initError === null,
    version: rapierMod ? rapierMod.version() : null,
    error: initError,
  };
}

function getEulerFromQuat(q: { x: number; y: number; z: number; w: number }): {
  pitchDeg: number;
  rollDeg: number;
} {
  const sinr = 2 * (q.w * q.z + q.x * q.y);
  const cosr = 1 - 2 * (q.y * q.y + q.z * q.z);
  const rollRad = Math.atan2(sinr, cosr);

  const sinp = 2 * (q.w * q.x - q.z * q.y);
  const pitchRad =
    Math.abs(sinp) >= 1 ? Math.sign(sinp) * (Math.PI / 2) : Math.asin(sinp);

  return {
    pitchDeg: (pitchRad * 180) / Math.PI,
    rollDeg: (rollRad * 180) / Math.PI,
  };
}

function latLngToLocalMeters(
  refLat: number,
  refLng: number,
  lat: number,
  lng: number,
): { x: number; z: number } {
  const metersPerDegLat = 111_320;
  const metersPerDegLng = metersPerDegLat * Math.max(0.2, Math.cos((refLat * Math.PI) / 180));
  return {
    x: (lng - refLng) * metersPerDegLng,
    z: -(lat - refLat) * metersPerDegLat,
  };
}

const DEFAULT_GRIP = classifySurfaceGrip({ weather: 'clear', onRunway: true });

const EMPTY_OUTPUT: RapierStepOutput = {
  active: false,
  grounded: false,
  heaveOffsetM: 0,
  suspPitchDeg: 0,
  suspRollDeg: 0,
  wheelCompressions: [],
  impactImpulseNs: 0,
  chassisSpeedMps: 0,
  heightfieldActive: false,
  buildingColliderCount: 0,
  collidedObstacle: null,
  surfaceGrip: DEFAULT_GRIP,
  thermals: DEFAULT_THERMAL_STATE,
  waterBuoyancyActive: false,
  waveHeightM: 0,
};

const HEIGHTFIELD_ROWS = 8; // 8 cells -> 9 vertices per axis
const HEIGHTFIELD_COLS = 8;
const HEIGHTFIELD_CELL_M = 28; // 224m × 224m local terrain patch

/**
 * Per-session Rapier 3D WASM physics world layered beneath the CesiumJS globe
 * in a local tangent-plane frame (meters, Y-up). Simulates a local terrain
 * heightfield patch, airport building box colliders, surface-aware tire grip,
 * 4-wheel/2-wheel raycast suspension, and landing-gear touchdown bounce.
 */
export class RapierVehiclePhysicsWorld {
  private world: RAPIER_NS.World | null = null;
  private terrainBody: RAPIER_NS.RigidBody | null = null;
  private terrainCollider: RAPIER_NS.Collider | null = null;
  private terrainPatchCenter: { lat: number; lng: number; baseElevM: number } | null = null;
  private heightfieldActive = false;

  private buildingBodies: Array<{
    body: RAPIER_NS.RigidBody;
    part: AirportBuildingPart;
    baseElevM: number;
  }> = [];
  private mountedAirportIcao: string | null = null;

  private chassisBody: RAPIER_NS.RigidBody | null = null;
  private vehicleController: RAPIER_NS.DynamicRayCastVehicleController | null = null;
  private activeVehicleId: string | null = null;
  private activeVehicleType: TrackedVehicle['type'] | null = null;
  private prevAglM = 100;
  private restHeightM = 0.85;
  private lastGroundElevM = 0;
  private thermals: TireBrakeThermalState = { ...DEFAULT_THERMAL_STATE };
  private simTimeAccSec = 0;

  private ensureWorld(): RAPIER_NS.World | null {
    if (!rapierMod) return null;
    if (this.world) return this.world;

    const R = rapierMod;
    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    this.terrainBody = this.world.createRigidBody(
      R.RigidBodyDesc.fixed().setTranslation(0, 0, 0),
    );
    // Initial flat fallback until first terrain patch is sampled
    this.terrainCollider = this.world.createCollider(
      R.ColliderDesc.cuboid(400, 0.5, 400).setTranslation(0, -0.5, 0).setFriction(0.95).setRestitution(0.05),
      this.terrainBody,
    );
    return this.world;
  }

  private rebuildTerrainHeightfield(
    centerLat: number,
    centerLng: number,
    centerElevM: number,
    frictionCoeff: number,
    sampleTerrainElev?: (lat: number, lng: number) => number,
  ): void {
    const R = rapierMod;
    const world = this.ensureWorld();
    if (!R || !world || !this.terrainBody) return;

    if (this.terrainCollider) {
      world.removeCollider(this.terrainCollider, true);
      this.terrainCollider = null;
    }

    const nRows = HEIGHTFIELD_ROWS;
    const nCols = HEIGHTFIELD_COLS;
    const spanX = nCols * HEIGHTFIELD_CELL_M;
    const spanZ = nRows * HEIGHTFIELD_CELL_M;
    const heights = new Float32Array((nRows + 1) * (nCols + 1));

    const metersPerDegLat = 111_320;
    const metersPerDegLng = metersPerDegLat * Math.max(0.2, Math.cos((centerLat * Math.PI) / 180));

    for (let r = 0; r <= nRows; r++) {
      const northM = (0.5 - r / nRows) * spanZ;
      const lat = centerLat + northM / metersPerDegLat;
      for (let c = 0; c <= nCols; c++) {
        const eastM = (c / nCols - 0.5) * spanX;
        const lng = centerLng + eastM / metersPerDegLng;
        const rawElev = sampleTerrainElev ? sampleTerrainElev(lat, lng) : centerElevM;
        const rel = Number.isFinite(rawElev) ? clamp(rawElev - centerElevM, -45, 45) : 0;
        // Rapier heightfield layout is column-major (col * (nrows + 1) + row)
        heights[c * (nRows + 1) + r] = rel;
      }
    }

    const desc = R.ColliderDesc.heightfield(nRows, nCols, heights, {
      x: spanX,
      y: 1.0,
      z: spanZ,
    })
      .setFriction(frictionCoeff)
      .setRestitution(0.06);
    this.terrainCollider = world.createCollider(desc, this.terrainBody);
    this.terrainPatchCenter = { lat: centerLat, lng: centerLng, baseElevM: centerElevM };
    this.heightfieldActive = true;
  }

  private syncAirportBuildings(
    airport: AirportRunway | null | undefined,
    vehicleLat: number,
    vehicleLng: number,
    vehicleAltM: number,
  ): string | null {
    const R = rapierMod;
    const world = this.ensureWorld();
    if (!R || !world) return null;

    const targetIcao = airport?.icao ?? null;
    if (targetIcao !== this.mountedAirportIcao) {
      for (const b of this.buildingBodies) {
        world.removeRigidBody(b.body);
      }
      this.buildingBodies = [];
      this.mountedAirportIcao = targetIcao;

      if (airport) {
        const scenery = computeAirportSceneryGeometry(airport);
        for (const part of scenery.buildings) {
          const offset = latLngToLocalMeters(airport.lat, airport.lng, part.lat, part.lng);
          const halfH = part.heightM * 0.5;
          const body = world.createRigidBody(
            R.RigidBodyDesc.fixed().setTranslation(offset.x, halfH, offset.z),
          );
          world.createCollider(
            R.ColliderDesc.cuboid(part.widthM * 0.5, halfH, part.lengthM * 0.5).setFriction(0.75),
            body,
          );
          this.buildingBodies.push({ body, part, baseElevM: airport.elevationM });
        }
      }
    }

    // Fast oriented bounding-box obstacle intersection check against mounted airport structures
    for (const entry of this.buildingBodies) {
      const p = entry.part;
      const topElev = entry.baseElevM + p.heightM + 1.5;
      if (vehicleAltM > topElev || vehicleAltM < entry.baseElevM - 2) continue;
      const local = latLngToLocalMeters(p.lat, p.lng, vehicleLat, vehicleLng);
      const rad = ((p.headingDeg * Math.PI) / 180);
      const cosH = Math.cos(rad);
      const sinH = Math.sin(rad);
      const along = local.x * sinH - local.z * cosH;
      const across = local.x * cosH + local.z * sinH;
      const pad = 4.2;
      if (Math.abs(along) <= p.lengthM * 0.5 + pad && Math.abs(across) <= p.widthM * 0.5 + pad) {
        return p.kind === 'terminal'
          ? 'Airport Terminal Collision'
          : p.kind === 'hangar'
            ? 'Hangar Building Collision'
            : 'Control Tower Collision';
      }
    }
    return null;
  }

  private rebuildVehicleRig(v: TrackedVehicle): void {
    const R = rapierMod;
    const world = this.ensureWorld();
    if (!R || !world) return;

    if (this.vehicleController) {
      world.removeVehicleController(this.vehicleController);
      this.vehicleController = null;
    }
    if (this.chassisBody) {
      world.removeRigidBody(this.chassisBody);
      this.chassisBody = null;
    }

    this.activeVehicleId = v.id;
    this.activeVehicleType = v.type;

    const isBike = v.type === 'bike';
    const isCar = v.type === 'car';
    const isFighter = v.type === 'fighter';
    const isHeli = v.type === 'helicopter';

    const halfW = isBike ? 0.35 : isCar ? 0.92 : isFighter ? 1.45 : isHeli ? 1.15 : 1.75;
    const halfH = isBike ? 0.45 : isCar ? 0.48 : 0.62;
    const halfL = isBike ? 1.05 : isCar ? 2.15 : isFighter ? 3.8 : 4.1;
    const density = isBike ? 180 : isCar ? 320 : isFighter ? 520 : 440;
    this.restHeightM = isBike ? 0.72 : isCar ? 0.88 : 1.35;

    const bodyDesc = R.RigidBodyDesc.dynamic()
      .setTranslation(0, this.restHeightM, 0)
      .setLinearDamping(isCar || isBike ? 0.45 : 0.95)
      .setAngularDamping(isCar || isBike ? 2.8 : 3.6);
    this.chassisBody = world.createRigidBody(bodyDesc);

    world.createCollider(
      R.ColliderDesc.cuboid(halfW, halfH, halfL)
        .setDensity(density)
        .setFriction(0.65)
        .setRestitution(isCar || isBike ? 0.08 : 0.14),
      this.chassisBody,
    );

    if (isCar || isBike) {
      const controller = world.createVehicleController(this.chassisBody);
      controller.indexUpAxis = 1;
      controller.setIndexForwardAxis = 2;

      const suspRest = isBike ? 0.44 : 0.56;
      const wheelRadius = isBike ? 0.33 : 0.38;
      const stiffness = isBike ? 28 : 34;
      const compression = isBike ? 3.8 : 4.4;
      const relaxation = isBike ? 4.2 : 4.8;

      const wheelSpecs: Array<{ x: number; y: number; z: number }> = isBike
        ? [
            { x: 0, y: -0.16, z: 0.78 },
            { x: 0, y: -0.16, z: -0.78 },
          ]
        : [
            { x: -0.88, y: -0.18, z: 1.32 },
            { x: 0.88, y: -0.18, z: 1.32 },
            { x: -0.88, y: -0.18, z: -1.32 },
            { x: 0.88, y: -0.18, z: -1.32 },
          ];

      for (let i = 0; i < wheelSpecs.length; i++) {
        const ws = wheelSpecs[i];
        controller.addWheel(
          { x: ws.x, y: ws.y, z: ws.z },
          { x: 0, y: -1, z: 0 },
          { x: -1, y: 0, z: 0 },
          suspRest,
          wheelRadius,
        );
        controller.setWheelSuspensionStiffness(i, stiffness);
        controller.setWheelSuspensionCompression(i, compression);
        controller.setWheelSuspensionRelaxation(i, relaxation);
        controller.setWheelMaxSuspensionTravel(i, isBike ? 0.28 : 0.36);
        controller.setWheelFrictionSlip(i, isBike ? 2.4 : 2.1);
      }
      this.vehicleController = controller;
    }

    this.prevAglM = v.aglM;
    this.lastGroundElevM = v.altitudeM - v.aglM;
    this.thermals = { ...DEFAULT_THERMAL_STATE };
  }

  /**
   * Advances the Rapier rigid-body / wheel suspension simulation for the active
   * piloted vehicle and returns bounded physical offsets to layer onto the
   * CesiumJS vehicle pose.
   */
  public stepVehicle(
    v: TrackedVehicle,
    input: PilotInput,
    dtSec: number,
    groundElevationM: number,
    options?: RapierStepOptions,
  ): RapierStepOutput {
    const surfaceGrip = classifySurfaceGrip({
      weather: options?.weather,
      onRunway: options?.onRunway ?? (v.aglM <= 3 && (v.type === 'aeroplane' || v.type === 'fighter')),
      onRoadLocked: v.onRoadLocked,
      groundElevationM,
      vehicleType: v.type,
    });

    if (!rapierMod) return { ...EMPTY_OUTPUT, surfaceGrip };
    const world = this.ensureWorld();
    if (!world) return { ...EMPTY_OUTPUT, surfaceGrip };

    if (
      this.activeVehicleId !== v.id ||
      this.activeVehicleType !== v.type ||
      !this.chassisBody
    ) {
      this.rebuildVehicleRig(v);
    }
    const body = this.chassisBody;
    if (!body) return { ...EMPTY_OUTPUT, surfaceGrip };

    // Rebuild local 224m × 224m terrain heightfield patch when vehicle moves > 45m from center
    const patchDist = this.terrainPatchCenter
      ? Math.hypot(
          latLngToLocalMeters(this.terrainPatchCenter.lat, this.terrainPatchCenter.lng, v.lat, v.lng).x,
          latLngToLocalMeters(this.terrainPatchCenter.lat, this.terrainPatchCenter.lng, v.lat, v.lng).z,
        )
      : Infinity;
    if (!this.heightfieldActive || patchDist > 45) {
      this.rebuildTerrainHeightfield(
        v.lat,
        v.lng,
        groundElevationM,
        surfaceGrip.frictionCoeff,
        options?.sampleTerrainElev,
      );
    } else if (this.terrainCollider) {
      this.terrainCollider.setFriction(surfaceGrip.frictionCoeff);
    }

    const collidedObstacle = this.syncAirportBuildings(
      options?.airport,
      v.lat,
      v.lng,
      v.altitudeM,
    );

    const dt = clamp(dtSec, 0.008, 0.06);
    world.timestep = dt;

    const curPos = body.translation();
    if (Math.abs(curPos.x) > 85 || Math.abs(curPos.z) > 85) {
      body.setTranslation({ x: 0, y: curPos.y, z: 0 }, true);
    }

    const groundDeltaM = groundElevationM - this.lastGroundElevM;
    this.lastGroundElevM = groundElevationM;

    if (v.type === 'car' || v.type === 'bike') {
      const controller = this.vehicleController;
      if (!controller) {
        return {
          ...EMPTY_OUTPUT,
          heightfieldActive: this.heightfieldActive,
          buildingColliderCount: this.buildingBodies.length,
          collidedObstacle,
          surfaceGrip,
        };
      }

      const speedMps = v.speedKmh / 3.6;
      this.simTimeAccSec += dt;
      this.thermals = stepTireAndBrakeThermals(this.thermals, {
        grounded: v.aglM <= 2.4,
        speedMps,
        braking: input.brake,
        surfaceType: surfaceGrip.surfaceType,
        dtSec: dt,
        simTimeSec: this.simTimeAccSec,
      });

      const bumpImpulse = clamp(-groundDeltaM * 45, -180, 180);
      if (Math.abs(bumpImpulse) > 4) {
        body.applyImpulse({ x: 0, y: bumpImpulse, z: 0 }, true);
      }

      const steerDir =
        input.analogRoll !== undefined && Math.abs(input.analogRoll) > 0.04
          ? clamp(input.analogRoll, -1, 1)
          : (input.turnRight ? 1 : 0) - (input.turnLeft ? 1 : 0);
      const steerRad = -steerDir * 0.42;
      const effectiveBrakeMult = surfaceGrip.brakingMultiplier * this.thermals.brakeFadeFactor * (this.thermals.aquaplaneActive ? 0.45 : 1.0);
      const engineForce = input.throttleUp
        ? (v.type === 'bike' ? 2400 : 5200) * surfaceGrip.frictionCoeff * this.thermals.effectiveGripMultiplier
        : input.brake
          ? -3200 * effectiveBrakeMult
          : 0;
      const brakeForce = input.brake ? 140 * effectiveBrakeMult : 0;

      const wheelCount = controller.numWheels();
      const targetSlip =
        (v.type === 'bike' ? 2.4 : 2.1) *
        surfaceGrip.wheelSlipMultiplier *
        this.thermals.effectiveGripMultiplier;
      for (let i = 0; i < wheelCount; i++) {
        controller.setWheelFrictionSlip(i, targetSlip);
      }
      if (v.type === 'bike') {
        controller.setWheelSteering(0, steerRad);
        controller.setWheelEngineForce(1, engineForce);
        controller.setWheelBrake(0, brakeForce * 0.7);
        controller.setWheelBrake(1, brakeForce);
      } else {
        controller.setWheelSteering(0, steerRad);
        controller.setWheelSteering(1, steerRad);
        controller.setWheelEngineForce(0, engineForce * 0.4);
        controller.setWheelEngineForce(1, engineForce * 0.4);
        controller.setWheelEngineForce(2, engineForce * 0.6);
        controller.setWheelEngineForce(3, engineForce * 0.6);
        for (let i = 0; i < wheelCount; i++) {
          controller.setWheelBrake(i, brakeForce);
        }
      }

      const cornerTorque = steerDir * Math.min(1, speedMps / 18) * (v.type === 'bike' ? 18 : 115);
      const accelTorque = input.brake
        ? 145 * surfaceGrip.brakingMultiplier
        : input.throttleUp
          ? -95 * surfaceGrip.frictionCoeff
          : 0;
      body.applyTorqueImpulse({ x: accelTorque * dt, y: 0, z: cornerTorque * dt }, true);

      controller.updateVehicle(dt);
      world.step();

      const afterPos = body.translation();
      const rot = getEulerFromQuat(body.rotation());
      const wheelCompressions: number[] = [];
      let grounded = false;
      for (let i = 0; i < wheelCount; i++) {
        const contact = controller.wheelIsInContact(i);
        if (contact) grounded = true;
        const len = controller.wheelSuspensionLength(i) ?? 0.45;
        const maxLen = v.type === 'bike' ? 0.44 : 0.56;
        wheelCompressions.push(Number(clamp(1 - len / maxLen, 0, 1).toFixed(3)));
      }

      const linvel = body.linvel();
      const chassisSpeedMps = Math.hypot(linvel.x, linvel.z);
      const heaveOffsetM = clamp(afterPos.y - this.restHeightM, -0.35, 0.45);
      this.prevAglM = v.aglM;

      return {
        active: true,
        grounded,
        heaveOffsetM,
        suspPitchDeg: clamp(rot.pitchDeg, -6, 6),
        suspRollDeg: clamp(rot.rollDeg, -8, 8),
        wheelCompressions,
        impactImpulseNs: Math.abs(bumpImpulse),
        chassisSpeedMps,
        heightfieldActive: this.heightfieldActive,
        buildingColliderCount: this.buildingBodies.length,
        collidedObstacle,
        surfaceGrip,
        thermals: this.thermals,
        waterBuoyancyActive: false,
        waveHeightM: 0,
      };
    }

    // Aircraft & Helicopter landing-gear rigid-body contact bounce solver
    const justTouchedDown =
      this.prevAglM > 3.2 && v.aglM <= 2.6 && !v.crashed && v.type !== 'balloon';
    let impactImpulseNs = 0;

    if (justTouchedDown) {
      const sinkMps = Math.max(0.5, Math.abs(v.verticalSpeedFpm) / 196.85);
      const mass = body.mass();
      impactImpulseNs = Math.min(mass * sinkMps * 0.42, mass * 3.8);
      body.setTranslation({ x: 0, y: this.restHeightM + 0.14, z: 0 }, true);
      body.setLinvel({ x: 0, y: -Math.min(sinkMps, 4.5), z: 0 }, true);
      const rollKick = clamp(v.rollDeg * 0.08, -0.6, 0.6) * mass * 0.06;
      body.applyTorqueImpulse({ x: impactImpulseNs * 0.08, y: 0, z: rollKick }, true);
    } else if (v.aglM <= 2.8) {
      const roughGain = surfaceGrip.surfaceType === 'dry-tarmac' ? 14 : 28;
      const rumble = Math.min(1, v.speedKnots / 130) * Math.sin(Date.now() * 0.032) * roughGain;
      body.applyImpulse({ x: 0, y: rumble * dt, z: 0 }, true);
    } else {
      body.setTranslation({ x: 0, y: this.restHeightM, z: 0 }, false);
      body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, false);
    }

    // Aircraft water ditching & boat hydrostatic wave buoyancy inside Rapier
    const isBoat = v.type === 'boat';
    const isWaterDitching =
      !isBoat &&
      v.type !== 'balloon' &&
      groundElevationM <= 1.2 &&
      v.aglM <= 2.4 &&
      !options?.onRunway;
    const waterBuoyancyActive = isBoat || isWaterDitching;
    const waveSample = waterBuoyancyActive
      ? computeWaveBuoyancySample({
          lat: v.lat,
          lng: v.lng,
          simTimeSec: this.simTimeAccSec,
          weather: options?.weather,
          submersionM: isBoat ? 0.65 : Math.max(0.1, 1.4 - v.aglM * 0.5),
        })
      : null;

    if (waterBuoyancyActive && waveSample) {
      const mass = body.mass();
      const targetY = this.restHeightM + waveSample.waveHeightM * 0.45;
      const errY = targetY - body.translation().y;
      body.applyImpulse({ x: 0, y: clamp(errY * mass * 2.4 * dt, -mass * 4, mass * 4), z: 0 }, true);
      body.applyTorqueImpulse(
        {
          x: (waveSample.slopePitchDeg * 0.015) * mass * dt,
          y: 0,
          z: (waveSample.slopeRollDeg * 0.015) * mass * dt,
        },
        true,
      );
    }

    world.step();
    const afterPos = body.translation();
    const rot = getEulerFromQuat(body.rotation());
    const grounded = isBoat || v.aglM <= 2.8;
    const speedMps = v.speedKnots * 0.514444;
    this.simTimeAccSec += dt;
    this.thermals = stepTireAndBrakeThermals(this.thermals, {
      grounded: !waterBuoyancyActive && grounded,
      speedMps,
      braking: !waterBuoyancyActive && (input.brake || Boolean(v.reverserActive)),
      surfaceType: surfaceGrip.surfaceType,
      dtSec: dt,
      simTimeSec: this.simTimeAccSec,
    });
    const heaveOffsetM = grounded
      ? clamp(afterPos.y - this.restHeightM + (waveSample?.waveHeightM ?? 0) * 0.5, -0.5, 1.2)
      : 0;
    this.prevAglM = v.aglM;

    return {
      active: true,
      grounded,
      heaveOffsetM,
      suspPitchDeg: grounded
        ? clamp(rot.pitchDeg + (waveSample?.slopePitchDeg ?? 0) * 0.55, -8, 8)
        : 0,
      suspRollDeg: grounded
        ? clamp(rot.rollDeg + (waveSample?.slopeRollDeg ?? 0) * 0.55, -10, 10)
        : 0,
      wheelCompressions: grounded && !isBoat ? [clamp(0.5 - heaveOffsetM, 0, 1)] : [],
      impactImpulseNs,
      chassisSpeedMps: speedMps,
      heightfieldActive: this.heightfieldActive,
      buildingColliderCount: this.buildingBodies.length,
      collidedObstacle,
      surfaceGrip,
      thermals: this.thermals,
      waterBuoyancyActive,
      waveHeightM: waveSample?.waveHeightM ?? 0,
    };
  }

  public dispose(): void {
    if (this.world) {
      if (this.vehicleController) {
        this.world.removeVehicleController(this.vehicleController);
        this.vehicleController = null;
      }
      this.world.free();
      this.world = null;
    }
    this.terrainBody = null;
    this.terrainCollider = null;
    this.terrainPatchCenter = null;
    this.heightfieldActive = false;
    this.buildingBodies = [];
    this.mountedAirportIcao = null;
    this.chassisBody = null;
    this.activeVehicleId = null;
    this.activeVehicleType = null;
  }
}

export { destinationPoint };
