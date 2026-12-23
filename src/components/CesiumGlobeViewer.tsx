import { memo, useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import * as Cesium from 'cesium';
import { MiniMap } from './MiniMap';
import {
  clamp,
  computeScaleBarMeters,
  normalizeAngleDeg,
  proceduralElevationAt,
} from '../geo/geodesy';
import {
  computeDynamicFrustumNearM,
  computeRenderEngineDirectives,
  computeRequestRenderSettings,
  computeTerrainLodSettings,
  ElevationLruCache,
  quantizeTerrainCacheKey,
  shouldUseFullAtmosphereStage,
  stepSmoothedTerrainClearance,
  type PerfTelemetrySample,
  type RenderEngineDirectives,
} from '../geo/adaptiveQuality';
import {
  CachedImageryProvider,
  createVehicleIconSvg,
  NightLightsCompositeImageryProvider,
  TerrariumWorldTerrainProvider,
} from '../geo/cesiumProviders';
import {
  computeReplayCameraPose,
  type ReplayCameraMode,
} from '../geo/approachReplay';
import { WeatherPrimitiveManager } from '../geo/cesiumWeather';
import { TerrainLabelCollectionManager } from '../geo/cesiumTerrainLabels';
import { AtmosphericScatteringManager } from '../geo/cesiumAtmosphereShader';
import { CesiumImageryFilterManager } from '../geo/cesiumImageryFilterShader';
import { getImageryFilterSpec } from '../geo/imageryFilters';
import { computeSolarLensFlare, computeTerrainShadowParams } from '../geo/atmosphereMath';
import {
  WORLD_AIRPORTS,
  computeAirportSceneryGeometry,
  computeRunwayFixturesGeometry,
  computeRunwayLightPoints,
  computeRunwaySurfaceGeometry,
  createTaxiwaySignSvgDataUrl,
} from '../geo/airports';
import {
  computeApproachCorridorHoops,
  computeHoopPulseGlow,
  isStabilizedIlsApproach,
} from '../geo/runwayLanding';
import {
  computeLandingBeamStyle,
  computeRabbitStrobeBrightness,
  computeRabbitStrobeLights,
} from '../geo/livingApproach';
import {
  computeAirportBeaconFlash,
  computeAirportTrafficState,
  computeWindsockState,
  createRunwaySkidMark,
} from '../geo/airportLife';
import {
  CARRIER_CVN_78,
  computeMovingCarrierDeckPose,
  deckLocalToWorld,
  isNearCarrierDeck,
} from '../geo/carrierOps';
import type { WingmanState } from '../geo/wingman';
import { classifySurfaceGrip } from '../geo/rapierPhysics';
import { REGION_PRESETS } from '../geo/regions';
import {
  computeLandmarkWorldParts,
  LANDMARK_STRUCTURES,
} from '../geo/landmarkStructures';
import { RESTRICTED_ZONES } from '../geo/restrictedZones';
import { computeRealTimeSolarPosition } from '../geo/solarPosition';
import { prestreamForwardCorridor } from '../geo/tileCache';
import {
  formatVehicleFloatingLabel,
  getMissileModelUri,
  getVehicleModelUri,
} from '../geo/vehicleModels';
import { WindStreamGpuPrimitive } from '../geo/cesiumWindStream';
import {
  resolveWindAltitudeBandSpec,
  type WindParticleFieldConfig,
} from '../geo/windParticles';
import { VehicleTrailGpuPrimitive } from '../geo/vehicleTrailGpu';
import type { VehicleTrailRenderInput } from '../geo/vehicleTrails';
import { ContrailGpuPrimitive, type ContrailVortexSample } from '../geo/contrailGpu';
import { computeWeatherWindVisuals } from '../geo/instrumentDynamics';
import { computeIlsGuidance } from '../geo/flightControlSystems';
import { destinationPoint, haversineMeters } from '../geo/geodesy';
import {
  computeStereoEyeOffset,
  detectWebXrAvailability,
  extractHeadTrackingAngles,
} from '../geo/webxr';
import {
  computeSolarLighting,
  ROAD_CORRIDORS,
  WATER_POLYGONS,
} from '../geo/waterAndRoads';
import { stepInterpolatedVehiclePose } from '../geo/fleet';
import { createWaypointMarkerSvg } from '../geo/waypoints';
import type {
  ActiveMissionState,
  AdaptiveQualityProfile,
  AppMode,
  BlackboxSample,
  CameraTelemetry,
  EnvironmentState,
  ImageryMode,
  InterceptorMissileState,
  InterpolatedVehiclePose,
  PilotCameraView,
  RemotePlayerState,
  TacticalAnalysisResult,
  TerrainExaggeration,
  TerrainWaypoint,
  TrackedVehicle,
  VrModeStatus,
} from '../geo/types';

export interface CesiumGlobeHandle {
  flyToLocation: (
    lat: number,
    lng: number,
    altitudeM: number,
    pitchDeg?: number,
    headingDeg?: number,
  ) => void;
  orbitalDiveLaunch: () => void;
  zoomByFactor: (factor: number) => void;
  resetNorth: () => void;
  togglePitch3D: () => void;
  resetVrHead: () => void;
  sampleGroundElevation: (lat: number, lng: number) => number;
  getViewportBounds: () => { west: number; south: number; east: number; north: number; zoom: number };
  getCanvas: () => HTMLCanvasElement | null;
  setPhotoFov: (fovDeg: number) => void;
  predecodeTerrainAt: (lat: number, lng: number, level?: number) => void;
}

interface CesiumGlobeViewerProps {
  paused?: boolean;
  imageryMode: ImageryMode;
  showLabels: boolean;
  terrainExaggeration: TerrainExaggeration;
  environment: EnvironmentState;
  appMode: AppMode;
  vehicles: TrackedVehicle[];
  selectedVehicleId: string | null;
  followVehicle: boolean;
  waypoints: TerrainWaypoint[];
  waypointMode: boolean;
  tacticalAnalysis?: TacticalAnalysisResult | null;
  hideMiniMap?: boolean;
  vrModeActive?: boolean;
  remotePlayers?: RemotePlayerState[];
  missiles?: InterceptorMissileState[];
  activeMission?: ActiveMissionState | null;
  replayPose?: BlackboxSample | null;
  replayCameraMode?: ReplayCameraMode;
  replayAnchorSample?: BlackboxSample | null;
  ghostApproachSamples?: BlackboxSample[] | null;
  ghostApproachSample?: BlackboxSample | null;
  wingman?: WingmanState | null;
  spectatingPlayer?: RemotePlayerState | null;
  spectatorMode?: 'off' | 'follow' | 'tower';
  adaptiveQuality?: AdaptiveQualityProfile;
  perfMonitorActive?: boolean;
  onPerfMetrics?: (sample: PerfTelemetrySample) => void;
  onObservedFps?: (fps: number) => void;
  onVrStatusChange?: (
    status: VrModeStatus,
    info: { terrainSse: number; yawDeg: number; pitchDeg: number },
  ) => void;
  onSelectRemotePlayer?: (player: RemotePlayerState) => void;
  onAddWaypoint?: (lat: number, lng: number, groundElevationM: number) => void;
  onSelectVehicle: (id: string) => void;
  onTelemetryUpdate: (telemetry: CameraTelemetry) => void;
  onViewerReady?: (isSoftwareGl: boolean) => void;
}

function detectSoftwareWebGL(canvas?: HTMLCanvasElement): boolean {
  try {
    const targetCanvas =
      canvas ?? (typeof document !== 'undefined' ? document.createElement('canvas') : null);
    if (!targetCanvas) return false;
    const gl =
      (targetCanvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (targetCanvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    let isSoft = false;
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      isSoft = /SwiftShader|llvmpipe|Software|Mesa/i.test(renderer);
    }
    if (!canvas) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return isSoft;
  } catch {
    return false;
  }
}

function computeVisualVehicleAltM(
  vehicleType: TrackedVehicle['type'],
  physicalAltM: number,
  gVis: number,
  exag: number,
): number {
  if (vehicleType === 'car' || vehicleType === 'bike') {
    return gVis + (vehicleType === 'bike' ? 0.5 : 0.6);
  }
  if (vehicleType === 'boat') {
    return Math.max(physicalAltM * exag, gVis) + 0.6;
  }
  const minClear =
    vehicleType === 'helicopter' ? 1.5 : vehicleType === 'balloon' ? 3.5 : 2.2;
  const safeExag = Math.max(0.01, exag);
  const gReal = gVis / safeExag;
  const aglM = Math.max(minClear, physicalAltM - gReal);
  return Math.max(physicalAltM, gVis + aglM);
}

function computePilotCameraPose(
  pose: InterpolatedVehiclePose,
  vehicleType: TrackedVehicle['type'],
  camView: PilotCameraView,
  visualGroundAt: (lat: number, lng: number) => number,
  exag: number,
  nowMs: number,
): {
  lat: number;
  lng: number;
  altM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
} {
  const gAtVeh = visualGroundAt(pose.lat, pose.lng);
  const activeVisAlt = computeVisualVehicleAltM(vehicleType, pose.altitudeM, gAtVeh, exag);

  const headingRad = Cesium.Math.toRadians(pose.headingDeg);
  const metersPerDegLat = 111320;
  const metersPerDegLng = Math.max(1e-5, 111320 * Math.cos((pose.lat * Math.PI) / 180));

  const safeCamAlt = (
    camLat: number,
    camLng: number,
    desiredAboveVehicle: number,
    minGroundClearance: number,
  ): number => {
    const camGroundVis = visualGroundAt(camLat, camLng);
    const maxLocalTerrain = Math.max(camGroundVis, gAtVeh);
    return Math.max(activeVisAlt + desiredAboveVehicle, maxLocalTerrain + minGroundClearance);
  };

  const chase = (
    backDistM: number,
    heightAboveVehicleM: number,
    minGroundClearanceM: number,
    pitchExtraDeg: number,
    rollDeg: number,
  ) => {
    const camLat = pose.lat - (Math.cos(headingRad) * backDistM) / metersPerDegLat;
    const camLng = pose.lng - (Math.sin(headingRad) * backDistM) / metersPerDegLng;
    const camGroundVis = visualGroundAt(camLat, camLng);
    const midGroundVis = visualGroundAt((camLat + pose.lat) * 0.5, (camLng + pose.lng) * 0.5);
    const camAlt = Math.max(
      activeVisAlt + heightAboveVehicleM,
      Math.max(camGroundVis, midGroundVis) + minGroundClearanceM,
    );
    const aimPitchDeg =
      -Cesium.Math.toDegrees(Math.atan2(camAlt - activeVisAlt, backDistM)) + pitchExtraDeg;
    return {
      lat: camLat,
      lng: camLng,
      altM: camAlt,
      headingDeg: normalizeAngleDeg(pose.headingDeg),
      pitchDeg: aimPitchDeg,
      rollDeg,
    };
  };

  const showcase = (
    distM: number,
    heightAboveVehicleM: number,
    minGroundClearanceM: number,
  ) => {
    const offsetBearing = headingRad + Cesium.Math.toRadians(48);
    const aimHeadingDeg = normalizeAngleDeg(pose.headingDeg + 228);
    const camLat = pose.lat + (Math.cos(offsetBearing) * distM) / metersPerDegLat;
    const camLng = pose.lng + (Math.sin(offsetBearing) * distM) / metersPerDegLng;
    const camGroundVis = visualGroundAt(camLat, camLng);
    const camAlt = Math.max(
      activeVisAlt + heightAboveVehicleM,
      camGroundVis + minGroundClearanceM,
    );
    const aimPitchDeg = -Cesium.Math.toDegrees(Math.atan2(camAlt - activeVisAlt, distM));
    return {
      lat: camLat,
      lng: camLng,
      altM: camAlt,
      headingDeg: aimHeadingDeg,
      pitchDeg: aimPitchDeg,
      rollDeg: 0,
    };
  };

  if (camView === 'cinematic') {
    const t = nowMs * 0.00045;
    const baseDist =
      vehicleType === 'aeroplane'
        ? 76
        : vehicleType === 'fighter'
          ? 64
          : vehicleType === 'balloon'
            ? 62
            : vehicleType === 'helicopter'
              ? 54
              : vehicleType === 'boat'
                ? 40
                : 26;
    const distM = baseDist * (1 + Math.sin(t * 1.4) * 0.22);
    const orbitOffsetRad = Cesium.Math.toRadians(135) + Math.sin(t * 0.75) * 0.85 + t * 0.45;
    const orbitBearingRad = headingRad + orbitOffsetRad;
    const aimHeadingDeg = normalizeAngleDeg(Cesium.Math.toDegrees(orbitBearingRad + Math.PI));
    const camLat = pose.lat + (Math.cos(orbitBearingRad) * distM) / metersPerDegLat;
    const camLng = pose.lng + (Math.sin(orbitBearingRad) * distM) / metersPerDegLng;
    const camGroundVis = visualGroundAt(camLat, camLng);
    const heightWave =
      (vehicleType === 'car' || vehicleType === 'bike' ? 6 : 14) + Math.cos(t * 1.1) * 4;
    const minClear = vehicleType === 'car' || vehicleType === 'bike' ? 6 : 8;
    const camAlt = Math.max(activeVisAlt + heightWave, camGroundVis + minClear);
    const aimPitchDeg = -Cesium.Math.toDegrees(Math.atan2(camAlt - activeVisAlt, distM));
    return {
      lat: camLat,
      lng: camLng,
      altM: camAlt,
      headingDeg: aimHeadingDeg,
      pitchDeg: aimPitchDeg,
      rollDeg: Math.sin(t * 0.8) * 2.5,
    };
  }

  if (camView === 'showcase') {
    if (vehicleType === 'aeroplane') return showcase(86, 18, 12);
    if (vehicleType === 'fighter') return showcase(74, 15, 10);
    if (vehicleType === 'balloon') return showcase(78, 16, 12);
    if (vehicleType === 'helicopter') return showcase(58, 13, 9);
    if (vehicleType === 'boat') return showcase(44, 10, 7);
    if (vehicleType === 'car') return showcase(28, 7, 6);
    return showcase(22, 5.5, 5);
  }

  if (camView === 'road') {
    if (vehicleType === 'car' || vehicleType === 'bike') {
      const forwardM = 2.2;
      const camLat = pose.lat + (Math.cos(headingRad) * forwardM) / metersPerDegLat;
      const camLng = pose.lng + (Math.sin(headingRad) * forwardM) / metersPerDegLng;
      const camGroundVis = visualGroundAt(camLat, camLng);
      const camAlt = Math.max(camGroundVis, gAtVeh) + (vehicleType === 'bike' ? 1.8 : 2.1);
      return {
        lat: camLat,
        lng: camLng,
        altM: camAlt,
        headingDeg: normalizeAngleDeg(pose.headingDeg),
        pitchDeg: pose.pitchDeg - 1.5,
        rollDeg: vehicleType === 'bike' ? pose.leanDeg * 0.45 : pose.rollDeg * 0.25,
      };
    }
    if (vehicleType === 'boat') {
      const forwardM = 3.0;
      const camLat = pose.lat + (Math.cos(headingRad) * forwardM) / metersPerDegLat;
      const camLng = pose.lng + (Math.sin(headingRad) * forwardM) / metersPerDegLng;
      const camGroundVis = visualGroundAt(camLat, camLng);
      const camAlt = Math.max(activeVisAlt, camGroundVis) + 2.4;
      return {
        lat: camLat,
        lng: camLng,
        altM: camAlt,
        headingDeg: normalizeAngleDeg(pose.headingDeg),
        pitchDeg: -2.5 + pose.pitchDeg * 0.5,
        rollDeg: pose.rollDeg * 0.55,
      };
    }
    const camAlt = safeCamAlt(pose.lat, pose.lng, 2.2, 4.0);
    return {
      lat: pose.lat,
      lng: pose.lng,
      altM: camAlt,
      headingDeg: normalizeAngleDeg(pose.headingDeg),
      pitchDeg: pose.pitchDeg - 4,
      rollDeg: pose.rollDeg * 0.3,
    };
  }

  if (vehicleType === 'aeroplane' || vehicleType === 'fighter') {
    if (camView === 'cockpit') {
      const camAlt = safeCamAlt(pose.lat, pose.lng, 3.2, 4.5);
      return {
        lat: pose.lat,
        lng: pose.lng,
        altM: camAlt,
        headingDeg: normalizeAngleDeg(pose.headingDeg),
        pitchDeg: pose.pitchDeg - 5,
        rollDeg: pose.rollDeg * 0.45,
      };
    }
    if (vehicleType === 'fighter') {
      return chase(74, 12, 6, pose.pitchDeg * 0.42 + 2.5, pose.rollDeg * 0.4);
    }
    return chase(95, 16, 6, pose.pitchDeg * 0.4 + 2.8, pose.rollDeg * 0.35);
  }

  if (vehicleType === 'balloon') {
    if (camView === 'cockpit') {
      const camAlt = safeCamAlt(pose.lat, pose.lng, 3.0, 4.5);
      return {
        lat: pose.lat,
        lng: pose.lng,
        altM: camAlt,
        headingDeg: normalizeAngleDeg(pose.headingDeg),
        pitchDeg: -5,
        rollDeg: 0,
      };
    }
    return chase(82, 18, 10, 3.2, 0);
  }

  if (vehicleType === 'helicopter') {
    if (camView === 'cockpit') {
      const camLat = pose.lat - Math.cos(headingRad) * 0.0002;
      const camLng = pose.lng - Math.sin(headingRad) * 0.0002;
      const camAlt = safeCamAlt(camLat, camLng, 3.0, 4.2);
      return {
        lat: camLat,
        lng: camLng,
        altM: camAlt,
        headingDeg: normalizeAngleDeg(pose.headingDeg),
        pitchDeg: -7 + pose.pitchDeg * 0.4,
        rollDeg: pose.rollDeg * 0.25,
      };
    }
    return chase(72, 14, 5, pose.pitchDeg * 0.35 + 2.8, pose.rollDeg * 0.2);
  }

  if (vehicleType === 'boat') {
    if (camView === 'cockpit') {
      const camLat = pose.lat - Math.cos(headingRad) * 0.0002;
      const camLng = pose.lng - Math.sin(headingRad) * 0.0002;
      const camAlt = safeCamAlt(camLat, camLng, 3.6, 4.0);
      return {
        lat: camLat,
        lng: camLng,
        altM: camAlt,
        headingDeg: normalizeAngleDeg(pose.headingDeg),
        pitchDeg: -4 + pose.pitchDeg * 0.55,
        rollDeg: pose.rollDeg * 0.55,
      };
    }
    return chase(54, 12, 14, pose.pitchDeg * 0.35 + 3.0, pose.rollDeg * 0.35);
  }

  if (vehicleType === 'bike') {
    if (camView === 'cockpit') {
      const camLat = pose.lat - Math.cos(headingRad) * 0.00004;
      const camLng = pose.lng - Math.sin(headingRad) * 0.00004;
      const camAlt = safeCamAlt(camLat, camLng, 2.2, 2.5);
      return {
        lat: camLat,
        lng: camLng,
        altM: camAlt,
        headingDeg: normalizeAngleDeg(pose.headingDeg),
        pitchDeg: -3 + pose.pitchDeg * 0.4,
        rollDeg: pose.leanDeg * 0.42,
      };
    }
    return chase(28, 9.5, 10.5, 1.8, pose.leanDeg * 0.18);
  }

  if (camView === 'cockpit') {
    const camLat = pose.lat - Math.cos(headingRad) * 0.00005;
    const camLng = pose.lng - Math.sin(headingRad) * 0.00005;
    const camAlt = safeCamAlt(camLat, camLng, 2.4, 2.8);
    return {
      lat: camLat,
      lng: camLng,
      altM: camAlt,
      headingDeg: normalizeAngleDeg(pose.headingDeg),
      pitchDeg: -3 + pose.pitchDeg * 0.4,
      rollDeg: pose.rollDeg * 0.25,
    };
  }
  return chase(38, 12.5, 13.5, 1.8, pose.rollDeg * 0.18);
}

export const CesiumGlobeViewer = memo(
  forwardRef<CesiumGlobeHandle, CesiumGlobeViewerProps>(
  function CesiumGlobeViewer(
    {
      paused = false,
      imageryMode,
      showLabels,
      terrainExaggeration,
      environment,
      appMode,
      vehicles,
      selectedVehicleId,
      followVehicle,
      waypoints,
      waypointMode,
      tacticalAnalysis = null,
      hideMiniMap = false,
      vrModeActive = false,
      remotePlayers = [],
      missiles = [],
      activeMission = null,
      replayPose = null,
      replayCameraMode = 'chase',
      replayAnchorSample = null,
      ghostApproachSamples = null,
      ghostApproachSample = null,
      wingman = null,
      spectatingPlayer = null,
      spectatorMode = 'off',
      adaptiveQuality,
      perfMonitorActive = false,
      onPerfMetrics,
      onObservedFps,
      onVrStatusChange,
      onSelectRemotePlayer,
      onAddWaypoint,
      onSelectVehicle,
      onTelemetryUpdate,
      onViewerReady,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const viewerRef = useRef<Cesium.Viewer | null>(null);

    const [miniMapCam, setMiniMapCam] = useState(() => ({
      lat: REGION_PRESETS[0].lat,
      lng: REGION_PRESETS[0].lng,
      cameraAltitudeM: REGION_PRESETS[0].cameraAlt,
      headingDeg: REGION_PRESETS[0].heading,
      pitchDeg: REGION_PRESETS[0].pitch,
      west: REGION_PRESETS[0].lng - 0.14,
      south: REGION_PRESETS[0].lat - 0.1,
      east: REGION_PRESETS[0].lng + 0.14,
      north: REGION_PRESETS[0].lat + 0.1,
      aglM: Math.max(10, REGION_PRESETS[0].cameraAlt - 540),
      rayleighHaze: 0.14,
    }));
    const baseLayerRef = useRef<Cesium.ImageryLayer | null>(null);
    const baseProviderRef = useRef<CachedImageryProvider | null>(null);
    const terrainProviderRef = useRef<TerrariumWorldTerrainProvider | null>(null);
    const nightLightsLayerRef = useRef<Cesium.ImageryLayer | null>(null);
    const labelsLayerRef = useRef<Cesium.ImageryLayer | null>(null);
    const weatherManagerRef = useRef<WeatherPrimitiveManager | null>(null);
    const terrainLabelsRef = useRef<TerrainLabelCollectionManager | null>(null);
    const atmosphereShaderRef = useRef<AtmosphericScatteringManager | null>(null);
    const imageryFilterManagerRef = useRef<CesiumImageryFilterManager | null>(null);
    const corridorEntitiesRef = useRef<Cesium.Entity[]>([]);
    const landmarkEntitiesRef = useRef<Cesium.Entity[]>([]);
    const [landmarksCountDisplay, setLandmarksCountDisplay] = useState(0);
    const waypointEntitiesRef = useRef<Cesium.Entity[]>([]);
    const waypointPathEntityRef = useRef<Cesium.Entity | null>(null);
    const missionEntitiesRef = useRef<Cesium.Entity[]>([]);
    const tacticalEntitiesRef = useRef<Cesium.Entity[]>([]);
    const restrictedEntitiesRef = useRef<Cesium.Entity[]>([]);
    const landingBeamEntityRef = useRef<Cesium.Entity | null>(null);
    const landingPoolEntityRef = useRef<Cesium.Entity | null>(null);
    const runwayLightsRef = useRef<Cesium.PointPrimitiveCollection | null>(null);
    const runwaySurfaceEntitiesRef = useRef<Cesium.Entity[]>([]);
    const lastRunwaySurfaceKeyRef = useRef<string>('');
    const approachHoopsColRef = useRef<Cesium.PolylineCollection | null>(null);
    const approachHoopsMetaRef = useRef<
      Array<{
        core: Cesium.Polyline;
        halo: Cesium.Polyline;
        hoopIndex: number;
        isNext: boolean;
        isPassed: boolean;
        baseColor: Cesium.Color;
      }>
    >([]);
    const lastApproachHoopsKeyRef = useRef<string>('');
    const rabbitStrobesColRef = useRef<Cesium.PointPrimitiveCollection | null>(null);
    const rabbitStrobesMetaRef = useRef<
      Array<{ point: Cesium.PointPrimitive; index: number }>
    >([]);
    const lastRabbitKeyRef = useRef<string>('');
    const bestGhostTrailEntityRef = useRef<Cesium.Entity | null>(null);
    const bestGhostMarkerRef = useRef<Cesium.Entity | null>(null);
    const lastBestGhostKeyRef = useRef<string>('');
    const touchdownSmokeRef = useRef<
      Array<{ entity: Cesium.Entity; bornMs: number; baseRadiusM: number }>
    >([]);
    const runwaySkidEntitiesRef = useRef<Cesium.Entity[]>([]);
    const windsockMastRef = useRef<Cesium.Entity | null>(null);
    const windsockConeRef = useRef<Cesium.Entity | null>(null);
    const airportBeaconRef = useRef<Cesium.Entity | null>(null);
    const aiTrafficEntitiesRef = useRef<
      Map<string, { body: Cesium.Entity; wing: Cesium.Entity; strobe: Cesium.Entity }>
    >(new Map());
    const aiLastPhaseRef = useRef<Map<string, string>>(new Map());
    const carrierEntitiesRef = useRef<Cesium.Entity[]>([]);
    const wingmanEntityRef = useRef<{
      body: Cesium.Entity;
      wing: Cesium.Entity;
      label: Cesium.Entity;
    } | null>(null);
    const hardLandingSparksRef = useRef<
      Array<{ entity: Cesium.Entity; bornMs: number; colorHex: string; baseRadiusM: number }>
    >([]);
    const wingtipVortexLeftRef = useRef<Cesium.Entity | null>(null);
    const wingtipVortexRightRef = useRef<Cesium.Entity | null>(null);
    const wingtipTrailLeftPtsRef = useRef<Cesium.Cartesian3[]>([]);
    const wingtipTrailRightPtsRef = useRef<Cesium.Cartesian3[]>([]);
    const lastDustPlumeMsRef = useRef<number>(0);
    const prevAirborneStateRef = useRef<{ vehicleId: string; aglM: number } | null>(null);
    const windGpuPrimitiveRef = useRef<WindStreamGpuPrimitive | null>(null);
    const trailGpuPrimitiveRef = useRef<VehicleTrailGpuPrimitive | null>(null);
    const trailInputScratchRef = useRef<VehicleTrailRenderInput[]>([]);
    const windConfigScratchRef = useRef<WindParticleFieldConfig>({
      centerLat: REGION_PRESETS[0].lat,
      centerLng: REGION_PRESETS[0].lng,
      centerAltM: 1400,
      windDirectionDeg: 225,
      windSpeedKnots: 18,
      turbulenceIntensity: 0.25,
      weather: 'clear',
      radiusMeters: 4200,
      count: 96,
    });
    const ghostEntityRef = useRef<Cesium.Entity | null>(null);
    const contrailGpuPrimitiveRef = useRef<ContrailGpuPrimitive | null>(null);
    const contrailLeftSamplesRef = useRef<ContrailVortexSample[]>([]);
    const contrailRightSamplesRef = useRef<ContrailVortexSample[]>([]);
    const lastContrailMetaRef = useRef<{ lat: number; lng: number; type: string } | null>(null);
    const lastBeamPoseRef = useRef<{
      lat: number;
      lng: number;
      hdg: number;
      agl: number;
      alpha: number;
    } | null>(null);
    const smoothGroundFloorRef = useRef<number | null>(null);
    const elevCacheRef = useRef<ElevationLruCache>(new ElevationLruCache(1024));
    const lastTrailGpuActiveRef = useRef<boolean | null>(null);
    const scratchCartoRef = useRef<Cesium.Cartographic>(new Cesium.Cartographic());
    const pilotPosScratchRef = useRef<Cesium.Cartesian3>(new Cesium.Cartesian3());
    const pilotHprScratchRef = useRef<Cesium.HeadingPitchRoll>(new Cesium.HeadingPitchRoll());
    const pilotQuatScratchRef = useRef<Cesium.Quaternion>(new Cesium.Quaternion());
    const pilotCamDestScratchRef = useRef<Cesium.Cartesian3>(new Cesium.Cartesian3());
    const vehiclePosScratchRef = useRef<Cesium.Cartesian3>(new Cesium.Cartesian3());
    const vehicleHprScratchRef = useRef<Cesium.HeadingPitchRoll>(new Cesium.HeadingPitchRoll());
    const vehicleQuatScratchRef = useRef<Cesium.Quaternion>(new Cesium.Quaternion());
    const lightEnuScratchRef = useRef<Cesium.Matrix4>(new Cesium.Matrix4());
    const lightCamPosScratchRef = useRef<Cesium.Cartesian3>(new Cesium.Cartesian3());
    const lightLocalDirScratchRef = useRef<Cesium.Cartesian3>(new Cesium.Cartesian3());
    const lightWorldDirScratchRef = useRef<Cesium.Cartesian3>(new Cesium.Cartesian3());
    const lightColorScratchRef = useRef<Cesium.Color>(new Cesium.Color());
    const lastRunwayKeyRef = useRef<string>('');
    const lastSyncedVehicleObjRef = useRef<Map<string, TrackedVehicle>>(new Map());
    const lastSyncContextKeyRef = useRef<string>('');
    const lastTrailSyncAtRef = useRef<number>(0);
    const pilotSyncTickRef = useRef<number>(0);
    const renderStartMsRef = useRef<number>(0);
    const pendingRenderAtRef = useRef<number>(0);
    const lastPostRenderAtRef = useRef<number>(0);
    const lastRenderCostMsRef = useRef<number>(12);
    const windowMaxRenderCostMsRef = useRef<number>(12);
    const queuedTilesRef = useRef<number>(0);
    const lastCamChangedAtRef = useRef<number>(0);
    const lastPerfEmitAtRef = useRef<number>(0);
    const vehicleEntityMetaRef = useRef<
      Map<string, { hideOwnInCockpit: boolean; labelText: string; showLabel: boolean }>
    >(new Map());
    const fpsAccumRef = useRef<{
      frames: number;
      renderedFrames: number;
      windowStartMs: number;
    }>({
      frames: 0,
      renderedFrames: 0,
      windowStartMs: 0,
    });
    const lastAtmosSyncRef = useRef<{
      lat: number;
      lng: number;
      alt: number;
      pitch: number;
      hdg: number;
      hour: number;
      weather: string;
      haze: number;
      postProc: boolean;
      result: { aglM: number; uniforms: ReturnType<AtmosphericScatteringManager['update']> | undefined };
    } | null>(null);
    const smoothCamRef = useRef<{
      lat: number;
      lng: number;
      altM: number;
      headingDeg: number;
      pitchDeg: number;
      rollDeg: number;
      vehicleId: string | null;
      camView: PilotCameraView;
    } | null>(null);
    const pilotTargetCamRef = useRef<{
      lat: number;
      lng: number;
      altM: number;
      headingDeg: number;
      pitchDeg: number;
      rollDeg: number;
      vehicleId: string | null;
      camView: PilotCameraView;
    } | null>(null);
    const pilotTargetVehicleRef = useRef<{
      vehicle: TrackedVehicle;
      sampledAtMs: number;
    } | null>(null);
    const smoothVehiclePoseRef = useRef<{
      vehicleId: string;
      pose: InterpolatedVehiclePose;
    } | null>(null);
    const isSoftwareGlRef = useRef(false);
    const maxAnisotropyRef = useRef(8);
    const is3DPitchRef = useRef(true);
    const pointerPosRef = useRef<{ lat: number; lng: number } | null>(null);
    const vehicleEntitiesRef = useRef<Map<string, Cesium.Entity>>(new Map());
    const vehicleSelectionStateRef = useRef<Map<string, boolean>>(new Map());
    const vehicleLiveryRef = useRef<Map<string, string>>(new Map());
    const trailEntitiesRef = useRef<Map<string, Cesium.Entity>>(new Map());
    const trailLengthRef = useRef<Map<string, number>>(new Map());
    const selectedDropLineRef = useRef<Cesium.Entity | null>(null);
    const remoteEntitiesRef = useRef<Map<string, Cesium.Entity>>(new Map());
    const remoteTrailEntitiesRef = useRef<Map<string, Cesium.Entity>>(new Map());
    const remoteTrailHistoryRef = useRef<Map<string, Array<[number, number, number]>>>(new Map());
    const missileEntitiesRef = useRef<Map<string, Cesium.Entity>>(new Map());
    const missileTrailEntitiesRef = useRef<Map<string, Cesium.Entity>>(new Map());
    const vrHeadRef = useRef<{ yawDeg: number; pitchDeg: number; rollDeg: number }>({
      yawDeg: 0,
      pitchDeg: 0,
      rollDeg: 0,
    });
    const [vrStatus, setVrStatus] = useState<VrModeStatus>('off');
    const [windGpuReusedDisplay, setWindGpuReusedDisplay] = useState<boolean>(true);
    const [softwareGlDisplay, setSoftwareGlDisplay] = useState<boolean>(false);
    const rootContainerRef = useRef<HTMLDivElement | null>(null);
    const lastDisplayedSseRef = useRef<{
      terrain: number;
      imagery: number;
      resScale: number;
      fogSse: number;
      descLimit: number;
      maxDemZoom: number;
      stutterRelief: boolean;
      cullPrimitives: boolean | null;
    }>({
      terrain: 3.2,
      imagery: 2.8,
      resScale: 1.0,
      fogSse: 2.8,
      descLimit: 12,
      maxDemZoom: 13,
      stutterRelief: false,
      cullPrimitives: null,
    });
    const lastExploreTelemetryRef = useRef<{
      lat: number;
      lng: number;
      alt: number;
      hdg: number;
      pitch: number;
      pLat: number;
      pLng: number;
    } | null>(null);
    const photoFovOverrideRef = useRef<boolean>(false);

    const onSelectVehicleRef = useRef(onSelectVehicle);
    const onSelectRemotePlayerRef = useRef(onSelectRemotePlayer);
    const onVrStatusChangeRef = useRef(onVrStatusChange);
    const onAddWaypointRef = useRef(onAddWaypoint);
    const onTelemetryRef = useRef(onTelemetryUpdate);
    const onReadyRef = useRef(onViewerReady);
    const onObservedFpsRef = useRef(onObservedFps);
    const onPerfMetricsRef = useRef(onPerfMetrics);
    const perfMonitorActiveRef = useRef(perfMonitorActive);
    const appModeRef = useRef(appMode);
    const followVehicleRef = useRef(followVehicle);
    const selectedVehicleIdRef = useRef(selectedVehicleId);
    const vehiclesRef = useRef(vehicles);
    const remotePlayersRef = useRef(remotePlayers);
    const replayPoseRef = useRef(replayPose);
    const replayCameraModeRef = useRef<ReplayCameraMode>(replayCameraMode);
    const replayAnchorSampleRef = useRef<BlackboxSample | null>(replayAnchorSample);
    const ghostApproachSamplesRef = useRef<BlackboxSample[] | null>(ghostApproachSamples);
    const ghostApproachSampleRef = useRef<BlackboxSample | null>(ghostApproachSample);
    const wingmanRef = useRef<WingmanState | null>(wingman);
    const spectatingPlayerRef = useRef(spectatingPlayer);
    const spectatorModeRef = useRef(spectatorMode);
    const adaptiveQualityRef = useRef(adaptiveQuality);
    const vrModeActiveRef = useRef(vrModeActive);
    const environmentRef = useRef(environment);
    const showLabelsRef = useRef(showLabels);
    const terrainExaggerationRef = useRef(terrainExaggeration);
    const waypointModeRef = useRef(waypointMode);
    const pausedRef = useRef(paused);

    onSelectVehicleRef.current = onSelectVehicle;
    onSelectRemotePlayerRef.current = onSelectRemotePlayer;
    onVrStatusChangeRef.current = onVrStatusChange;
    onAddWaypointRef.current = onAddWaypoint;
    onTelemetryRef.current = onTelemetryUpdate;
    onReadyRef.current = onViewerReady;
    onObservedFpsRef.current = onObservedFps;
    onPerfMetricsRef.current = onPerfMetrics;
    perfMonitorActiveRef.current = perfMonitorActive;
    appModeRef.current = appMode;
    followVehicleRef.current = followVehicle;
    selectedVehicleIdRef.current = selectedVehicleId;
    vehiclesRef.current = vehicles;
    remotePlayersRef.current = remotePlayers;
    replayPoseRef.current = replayPose;
    replayCameraModeRef.current = replayCameraMode;
    replayAnchorSampleRef.current = replayAnchorSample;
    ghostApproachSamplesRef.current = ghostApproachSamples;
    ghostApproachSampleRef.current = ghostApproachSample;
    wingmanRef.current = wingman;
    spectatingPlayerRef.current = spectatingPlayer;
    spectatorModeRef.current = spectatorMode;
    adaptiveQualityRef.current = adaptiveQuality;
    vrModeActiveRef.current = vrModeActive;
    environmentRef.current = environment;
    showLabelsRef.current = showLabels;
    terrainExaggerationRef.current = terrainExaggeration;
    waypointModeRef.current = waypointMode;
    pausedRef.current = paused;

    const imageryModeRef = useRef(imageryMode);
    imageryModeRef.current = imageryMode;

    const modelMinPxRef = useRef<Map<string, number>>(new Map());
    const trailExagRef = useRef<number>(terrainExaggeration);

    const getActiveDirectives = (): RenderEngineDirectives =>
      computeRenderEngineDirectives(
        adaptiveQualityRef.current,
        isSoftwareGlRef.current,
        appModeRef.current,
        Boolean(vrModeActiveRef.current && appModeRef.current === 'pilot'),
        typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      );

    const applyRenderDirectives = (
      viewer: Cesium.Viewer,
      directives: RenderEngineDirectives,
      activeVeh?: TrackedVehicle,
    ) => {
      if (viewer.isDestroyed()) return;
      const nowPerf = performance.now();
      const camAglM =
        appModeRef.current === 'pilot' && activeVeh
          ? activeVeh.aglM
          : Math.max(120, (viewer.camera.positionCartographic?.height ?? 2400) - 550);
      const isCameraMoving =
        lastCamChangedAtRef.current > 0 && nowPerf - lastCamChangedAtRef.current < 480;
      const tierLabel =
        adaptiveQualityRef.current?.tierLabel ??
        (isSoftwareGlRef.current ? 'Performance' : 'Balanced');

      const lod = computeTerrainLodSettings(directives, {
        speedKnots: activeVeh?.speedKnots ?? 0,
        aglM: camAglM,
        verticalSpeedFpm: activeVeh?.verticalSpeedFpm ?? 0,
        appMode: appModeRef.current,
        isSoftwareGl: isSoftwareGlRef.current,
        vrActive: Boolean(vrModeActiveRef.current && appModeRef.current === 'pilot'),
        tierLabel,
        frameTimeMs: lastRenderCostMsRef.current,
        isCameraMoving,
      });

      if (Math.abs(viewer.scene.globe.maximumScreenSpaceError - lod.terrainSse) > 0.08) {
        viewer.scene.globe.maximumScreenSpaceError = lod.terrainSse;
      }
      if (Math.abs(lastDisplayedSseRef.current.terrain - lod.terrainSse) > 0.08) {
        lastDisplayedSseRef.current.terrain = lod.terrainSse;
        rootContainerRef.current?.setAttribute('data-terrain-sse', lod.terrainSse.toFixed(1));
      }
      if (Math.abs(lastDisplayedSseRef.current.imagery - lod.imagerySse) > 0.08) {
        lastDisplayedSseRef.current.imagery = lod.imagerySse;
        rootContainerRef.current?.setAttribute('data-imagery-sse', lod.imagerySse.toFixed(1));
      }
      if (viewer.scene.globe.loadingDescendantLimit !== lod.loadingDescendantLimit) {
        viewer.scene.globe.loadingDescendantLimit = lod.loadingDescendantLimit;
      }
      if (lastDisplayedSseRef.current.descLimit !== lod.loadingDescendantLimit) {
        lastDisplayedSseRef.current.descLimit = lod.loadingDescendantLimit;
        rootContainerRef.current?.setAttribute(
          'data-descendant-limit',
          String(lod.loadingDescendantLimit),
        );
      }
      baseProviderRef.current?.setDynamicMaxLevel(lod.maxImageryLevel);
      terrainProviderRef.current?.setDynamicMaxDemZoom(lod.maxDemZoom);
      if (lastDisplayedSseRef.current.maxDemZoom !== lod.maxDemZoom) {
        lastDisplayedSseRef.current.maxDemZoom = lod.maxDemZoom;
        rootContainerRef.current?.setAttribute('data-max-dem-zoom', String(lod.maxDemZoom));
      }
      if (lastDisplayedSseRef.current.stutterRelief !== lod.stutterReliefActive) {
        lastDisplayedSseRef.current.stutterRelief = lod.stutterReliefActive;
        rootContainerRef.current?.setAttribute(
          'data-lod-stutter-relief',
          lod.stutterReliefActive ? 'true' : 'false',
        );
      }

      if (viewer.scene.globe.tileCacheSize !== lod.tileCacheSize) {
        viewer.scene.globe.tileCacheSize = lod.tileCacheSize;
      }
      if (!viewer.scene.globe.backFaceCulling) {
        viewer.scene.globe.backFaceCulling = true;
      }
      if (viewer.scene.globe.preloadSiblings !== lod.preloadSiblings) {
        viewer.scene.globe.preloadSiblings = lod.preloadSiblings;
      }
      if (viewer.scene.globe.preloadAncestors !== lod.preloadAncestors) {
        viewer.scene.globe.preloadAncestors = lod.preloadAncestors;
      }
      if (Math.abs(viewer.scene.fog.screenSpaceErrorFactor - lod.fogSseFactor) > 0.05) {
        viewer.scene.fog.screenSpaceErrorFactor = lod.fogSseFactor;
      }
      if (Math.abs(lastDisplayedSseRef.current.fogSse - lod.fogSseFactor) > 0.05) {
        lastDisplayedSseRef.current.fogSse = lod.fogSseFactor;
        rootContainerRef.current?.setAttribute('data-fog-sse', lod.fogSseFactor.toFixed(1));
      }
      if (Math.abs(viewer.scene.farToNearRatio - directives.frustumFarToNearRatio) > 10) {
        viewer.scene.farToNearRatio = directives.frustumFarToNearRatio;
      }
      if (
        Math.abs(viewer.scene.logarithmicDepthFarToNearRatio - directives.frustumFarToNearRatio) >
        10
      ) {
        viewer.scene.logarithmicDepthFarToNearRatio = directives.frustumFarToNearRatio;
      }
      if (viewer.camera.frustum instanceof Cesium.PerspectiveFrustum) {
        const targetNear = computeDynamicFrustumNearM(
          appModeRef.current,
          environmentRef.current.pilotCameraView,
          camAglM,
          directives.frustumNearBaseM,
        );
        if (Math.abs(viewer.camera.frustum.near - targetNear) > 0.05) {
          viewer.camera.frustum.near = targetNear;
        }
      }

      const envNow = environmentRef.current;
      const hasPrecipNow =
        envNow.weather === 'rain' || envNow.weather === 'storm' || envNow.weather === 'snow';
      const hasMotionNow =
        appModeRef.current === 'pilot' ||
        envNow.windParticlesEnabled !== false ||
        hasPrecipNow ||
        Boolean(replayPoseRef.current) ||
        Boolean(spectatingPlayerRef.current && spectatorModeRef.current !== 'off');
      const renderSettings = computeRequestRenderSettings(
        pausedRef.current,
        isSoftwareGlRef.current || directives.gpuParticleBudgetScale < 0.7,
        hasMotionNow,
      );
      if (viewer.scene.requestRenderMode !== renderSettings.requestRenderMode) {
        viewer.scene.requestRenderMode = renderSettings.requestRenderMode;
      }
      if (viewer.scene.maximumRenderTimeChange !== renderSettings.maximumRenderTimeChange) {
        viewer.scene.maximumRenderTimeChange = renderSettings.maximumRenderTimeChange;
      }
      if (lastDisplayedSseRef.current.cullPrimitives !== directives.cullPrimitives) {
        lastDisplayedSseRef.current.cullPrimitives = directives.cullPrimitives;
        rootContainerRef.current?.setAttribute(
          'data-frustum-cull',
          directives.cullPrimitives ? 'true' : 'false',
        );
      }

      if (Math.abs(viewer.resolutionScale - directives.resolutionScale) > 0.02) {
        viewer.resolutionScale = directives.resolutionScale;
      }
      if (Math.abs(lastDisplayedSseRef.current.resScale - directives.resolutionScale) > 0.02) {
        lastDisplayedSseRef.current.resScale = directives.resolutionScale;
        rootContainerRef.current?.setAttribute(
          'data-resolution-scale',
          directives.resolutionScale.toFixed(2),
        );
      }
      if (viewer.scene.postProcessStages.fxaa.enabled !== directives.fxaaEnabled) {
        viewer.scene.postProcessStages.fxaa.enabled = directives.fxaaEnabled;
      }
      const camPitchNowDeg = Cesium.Math.toDegrees(viewer.camera.pitch);
      const useFullAtmosphereNow = shouldUseFullAtmosphereStage({
        postProcessEnabled: directives.postProcessEnabled,
        isSoftwareGl: isSoftwareGlRef.current,
        imageryMode: imageryModeRef.current,
        tierLabel,
        appMode: appModeRef.current,
        cameraPitchDeg: camPitchNowDeg,
        hazeDensity: environmentRef.current.hazeDensity,
        timeOfDayHours: environmentRef.current.timeOfDayHours,
        frameTimeMs: lastRenderCostMsRef.current,
      });
      atmosphereShaderRef.current?.setEnabled(useFullAtmosphereNow);
      const envShadowAllowed =
        computeTerrainShadowParams(
          environmentRef.current.shadowIntensity,
          environmentRef.current.timeOfDayHours,
          environmentRef.current.weather,
        ).enabled && directives.shadowsEnabled;
      if (viewer.shadows !== envShadowAllowed) {
        viewer.shadows = envShadowAllowed;
      }
      const desiredTerrainShadow =
        envShadowAllowed && directives.terrainSse <= 3.0
          ? Cesium.ShadowMode.ENABLED
          : Cesium.ShadowMode.DISABLED;
      if (viewer.terrainShadows !== desiredTerrainShadow) {
        viewer.terrainShadows = desiredTerrainShadow;
      }
      if (viewer.shadowMap && viewer.shadowMap.enabled !== envShadowAllowed) {
        viewer.shadowMap.enabled = envShadowAllowed;
      }
    };

    const sampleVisualElevationInternal = (lat: number, lng: number): number => {
      const viewer = viewerRef.current;
      const exag = Math.max(0.01, viewer?.scene.verticalExaggeration || 1);
      const cacheKey = quantizeTerrainCacheKey(lat, lng);
      const cache = elevCacheRef.current;
      const cached = cache.get(cacheKey);
      if (cached !== undefined) {
        return cached;
      }
      let result = proceduralElevationAt(lat, lng) * exag;
      if (viewer && !viewer.isDestroyed()) {
        const carto = Cesium.Cartographic.fromDegrees(lng, lat, 0, scratchCartoRef.current);
        const h = viewer.scene.globe.getHeight(carto);
        if (typeof h === 'number' && Number.isFinite(h) && h > -600) {
          result = h;
        }
      }
      cache.set(cacheKey, result);
      return result;
    };

    const sampleElevationInternal = (lat: number, lng: number): number => {
      const viewer = viewerRef.current;
      if (viewer && !viewer.isDestroyed()) {
        const carto = Cesium.Cartographic.fromDegrees(lng, lat, 0, scratchCartoRef.current);
        const h = viewer.scene.globe.getHeight(carto);
        if (typeof h === 'number' && Number.isFinite(h) && h > -600) {
          const exag = Math.max(0.01, viewer.scene.verticalExaggeration || 1);
          const rel = viewer.scene.verticalExaggerationRelativeHeight || 0;
          return (h - rel) / exag + rel;
        }
      }
      return proceduralElevationAt(lat, lng);
    };

    const rebuildLandmarkStructures = (
      viewer: Cesium.Viewer,
      exagFactor: number,
      isNightMode: boolean,
    ) => {
      for (const ent of landmarkEntitiesRef.current) {
        viewer.entities.remove(ent);
      }
      const parts = computeLandmarkWorldParts(
        LANDMARK_STRUCTURES,
        exagFactor,
        isSoftwareGlRef.current,
        proceduralElevationAt,
      );
      const created: Cesium.Entity[] = [];
      for (const part of parts) {
        const basePos = Cesium.Cartesian3.fromDegrees(part.lng, part.lat, part.centerAltM);
        const hpr = new Cesium.HeadingPitchRoll(
          Cesium.Math.toRadians(part.headingDeg),
          0,
          0,
        );
        const orientation = Cesium.Transforms.headingPitchRollQuaternion(basePos, hpr);
        const baseColor = Cesium.Color.fromCssColorString(part.colorHex);
        const fillColor =
          isNightMode && part.nightBeacon
            ? Cesium.Color.lerp(
                baseColor,
                Cesium.Color.fromCssColorString('#fde68a'),
                0.35,
                new Cesium.Color(),
              )
            : baseColor;
        const outlineColor = Cesium.Color.fromCssColorString(
          isNightMode && part.nightBeacon ? '#38bdf8' : part.outlineHex,
        ).withAlpha(isNightMode && part.nightBeacon ? 0.92 : 0.72);
        const distCond = new Cesium.DistanceDisplayCondition(0, part.maxDistanceM);
        const shadowsMode = isSoftwareGlRef.current
          ? Cesium.ShadowMode.DISABLED
          : Cesium.ShadowMode.ENABLED;

        if (part.kind === 'box') {
          created.push(
            viewer.entities.add({
              id: part.entityId,
              name: part.structureName,
              position: basePos,
              orientation,
              box: {
                dimensions: new Cesium.Cartesian3(part.widthM, part.depthM, part.heightM),
                material: fillColor.withAlpha(0.95),
                outline: true,
                outlineColor,
                outlineWidth: 1,
                shadows: shadowsMode,
                distanceDisplayCondition: distCond,
              },
            }),
          );
        } else {
          created.push(
            viewer.entities.add({
              id: part.entityId,
              name: part.structureName,
              position: basePos,
              orientation,
              cylinder: {
                length: part.heightM,
                topRadius: part.topRadiusM,
                bottomRadius: part.bottomRadiusM,
                numberOfVerticalLines: 0,
                slices: isSoftwareGlRef.current ? 10 : 18,
                material: fillColor.withAlpha(0.96),
                outline: true,
                outlineColor,
                outlineWidth: 1,
                shadows: shadowsMode,
                distanceDisplayCondition: distCond,
              },
            }),
          );
        }
      }
      landmarkEntitiesRef.current = created;
      setLandmarksCountDisplay(created.length);
    };

    const syncAtmosphereAndFog = (
      viewer: Cesium.Viewer,
      camLat: number,
      camLng: number,
      camAltM: number,
      pitchDeg: number,
      headingDeg: number,
    ) => {
      const groundElevM = sampleVisualElevationInternal(camLat, camLng);
      const aglM = Math.max(10, camAltM - groundElevM);
      const directives = getActiveDirectives();
      const tierNow =
        adaptiveQualityRef.current?.tierLabel ??
        (isSoftwareGlRef.current ? 'Performance' : 'Balanced');
      const useFullAtmosphere = shouldUseFullAtmosphereStage({
        postProcessEnabled: directives.postProcessEnabled,
        isSoftwareGl: isSoftwareGlRef.current,
        imageryMode: imageryModeRef.current,
        tierLabel: tierNow,
        appMode: appModeRef.current,
        cameraPitchDeg: pitchDeg,
        hazeDensity: environmentRef.current.hazeDensity,
        timeOfDayHours: environmentRef.current.timeOfDayHours,
        frameTimeMs: lastRenderCostMsRef.current,
      });
      const uniforms = atmosphereShaderRef.current?.update(
        environmentRef.current.timeOfDayHours,
        environmentRef.current.weather,
        pitchDeg,
        headingDeg,
        useFullAtmosphere,
        aglM,
        environmentRef.current.hazeDensity,
      );
      const activeVehicle = vehiclesRef.current.find(
        (v) => v.id === selectedVehicleIdRef.current,
      );
      if (uniforms && viewer.scene.fog.enabled) {
        const ifrFogMin = activeVehicle?.ifrRestricted ? 0.00052 : 0;
        viewer.scene.fog.density = Math.max(uniforms.fogDensity, ifrFogMin);
        viewer.scene.fog.minimumBrightness = 0.03 + (1 - uniforms.nightFactor) * 0.14;
      }
      return { aglM, uniforms };
    };

    const syncVehicleTrailPrimitive = (
      viewer: Cesium.Viewer,
      headOverride?: {
        vehicleId: string;
        lng: number;
        lat: number;
        altM: number;
        headingDeg: number;
      },
    ) => {
      const trailPrim = trailGpuPrimitiveRef.current;
      if (!trailPrim || trailPrim.isDestroyed() || viewer.isDestroyed()) return;

      const vehList = vehiclesRef.current;
      const selId = selectedVehicleIdRef.current;
      const mode = appModeRef.current;
      const camView = environmentRef.current.pilotCameraView;
      const exag = Math.max(0.01, viewer.scene.verticalExaggeration || 1);
      const active = vehList.find((v) => v.id === selId) ?? vehList[0];

      const inputs = trailInputScratchRef.current;
      inputs.length = 0;

      for (let i = 0; i < vehList.length; i++) {
        const v = vehList[i];
        const isSelected = v.id === selId;
        if (v.trail.length < 2) continue;
        // Hide ownship trail in first-person cockpit or road views so ribbons/breadcrumbs never enter windshield
        if (
          mode === 'pilot' &&
          isSelected &&
          (camView === 'cockpit' ||
            (camView === 'road' && (v.type === 'car' || v.type === 'bike')))
        ) {
          continue;
        }
        if (
          mode === 'pilot' &&
          !isSelected &&
          active &&
          Math.abs(v.lat - active.lat) + Math.abs(v.lng - active.lng) > 0.85
        ) {
          continue;
        }
        let headLng = v.lng;
        let headLat = v.lat;
        let headAltM = v.altitudeM;
        let headHeadingDeg = v.headingDeg;

        if (headOverride && headOverride.vehicleId === v.id) {
          headLng = headOverride.lng;
          headLat = headOverride.lat;
          headAltM = headOverride.altM;
          headHeadingDeg = headOverride.headingDeg;
        }

        inputs.push({
          id: v.id,
          type: v.type,
          colorHex: v.liveryColor || v.color,
          isSelected,
          trail: v.trail,
          headLng,
          headLat,
          headAltM,
          headHeadingDeg,
          suppressCurtain: mode === 'pilot' && isSelected && camView === 'chase',
        });
      }

      const centerLat = headOverride ? headOverride.lat : (active?.lat ?? REGION_PRESETS[0].lat);
      const centerLng = headOverride ? headOverride.lng : (active?.lng ?? REGION_PRESETS[0].lng);
      const centerGVis = sampleVisualElevationInternal(centerLat, centerLng);
      const centerAltM = headOverride
        ? computeVisualVehicleAltM(active?.type ?? 'aeroplane', headOverride.altM, centerGVis, exag)
        : active
          ? computeVisualVehicleAltM(active.type, active.altitudeM, centerGVis, exag)
          : 1200;

      trailPrim.updateTrails(
        inputs,
        centerLat,
        centerLng,
        centerAltM,
        viewer.camera.rightWC,
        viewer.camera.upWC,
        performance.now() / 1000,
        exag,
        sampleVisualElevationInternal,
        getActiveDirectives().cullPrimitives,
      );
      const isTrailGpuActive = inputs.length > 0;
      if (lastTrailGpuActiveRef.current !== isTrailGpuActive) {
        lastTrailGpuActiveRef.current = isTrailGpuActive;
        rootContainerRef.current?.setAttribute(
          'data-trail-gpu-active',
          isTrailGpuActive ? 'true' : 'false',
        );
      }
    };

    useImperativeHandle(ref, () => ({
      flyToLocation(lat, lng, altitudeM, pitchDeg = -34, headingDeg = 352) {
        const viewer = viewerRef.current;
        if (!viewer || viewer.isDestroyed()) return;
        viewer.camera.flyTo({
          destination: Cesium.Cartesian3.fromDegrees(lng, lat, altitudeM),
          orientation: {
            heading: Cesium.Math.toRadians(headingDeg),
            pitch: Cesium.Math.toRadians(pitchDeg),
            roll: 0,
          },
          duration: isSoftwareGlRef.current ? 0.45 : 1.4,
        });
        const directives = getActiveDirectives();
        const activeVehNow = vehiclesRef.current.find((v) => v.id === selectedVehicleIdRef.current);
        weatherManagerRef.current?.update(
          environmentRef.current.weather,
          lat,
          lng,
          sampleElevationInternal(lat, lng),
          computeSolarLighting(environmentRef.current.timeOfDayHours).isNight,
          isSoftwareGlRef.current,
          true,
          environmentRef.current.volumetricCloudsEnabled !== false,
          directives.weatherDensityScale,
          directives.maxWeatherStreaks,
          activeVehNow?.windDirectionDeg ?? 235,
          activeVehNow?.windSpeedKnots ?? 22,
          performance.now() / 1000,
          directives.cullPrimitives,
        );
        terrainLabelsRef.current?.updateForCameraAltitude(
          altitudeM,
          showLabelsRef.current,
          terrainExaggerationRef.current,
          true,
          { lat, lng },
        );
        viewer.scene.requestRender();
      },
      orbitalDiveLaunch() {
        const viewer = viewerRef.current;
        if (!viewer || viewer.isDestroyed()) return;
        const startRegion = REGION_PRESETS[0];
        // Start slightly higher in orbital approach and smoothly dive into Margalla Hills
        viewer.camera.setView({
          destination: Cesium.Cartesian3.fromDegrees(
            startRegion.lng,
            startRegion.lat - 0.14,
            26000,
          ),
          orientation: {
            heading: Cesium.Math.toRadians(342),
            pitch: Cesium.Math.toRadians(-52),
            roll: 0,
          },
        });
        viewer.camera.flyTo({
          destination: Cesium.Cartesian3.fromDegrees(
            startRegion.lng,
            startRegion.lat - 0.045,
            startRegion.cameraAlt,
          ),
          orientation: {
            heading: Cesium.Math.toRadians(startRegion.heading),
            pitch: Cesium.Math.toRadians(startRegion.pitch),
            roll: 0,
          },
          duration: isSoftwareGlRef.current ? 0.55 : 2.1,
          easingFunction: Cesium.EasingFunction.QUINTIC_OUT,
        });
        viewer.scene.requestRender();
      },
      zoomByFactor(factor) {
        const viewer = viewerRef.current;
        if (!viewer || viewer.isDestroyed()) return;
        const height = viewer.camera.positionCartographic.height;
        const delta = height * factor;
        if (delta > 0) {
          viewer.camera.zoomIn(Math.min(delta, Math.max(120, height - 220)));
        } else {
          viewer.camera.zoomOut(Math.abs(delta));
        }
        viewer.scene.requestRender();
      },
      resetNorth() {
        const viewer = viewerRef.current;
        if (!viewer || viewer.isDestroyed()) return;
        const carto = viewer.camera.positionCartographic;
        viewer.camera.flyTo({
          destination: Cesium.Cartesian3.fromRadians(
            carto.longitude,
            carto.latitude,
            carto.height,
          ),
          orientation: {
            heading: 0,
            pitch: viewer.camera.pitch,
            roll: 0,
          },
          duration: isSoftwareGlRef.current ? 0.3 : 0.7,
        });
        viewer.scene.requestRender();
      },
      togglePitch3D() {
        const viewer = viewerRef.current;
        if (!viewer || viewer.isDestroyed()) return;
        is3DPitchRef.current = !is3DPitchRef.current;
        const carto = viewer.camera.positionCartographic;
        viewer.camera.flyTo({
          destination: Cesium.Cartesian3.fromRadians(
            carto.longitude,
            carto.latitude,
            carto.height,
          ),
          orientation: {
            heading: viewer.camera.heading,
            pitch: Cesium.Math.toRadians(is3DPitchRef.current ? -34 : -88),
            roll: 0,
          },
          duration: isSoftwareGlRef.current ? 0.3 : 0.75,
        });
        viewer.scene.requestRender();
      },
      resetVrHead() {
        vrHeadRef.current = { yawDeg: 0, pitchDeg: 0, rollDeg: 0 };
        const viewer = viewerRef.current;
        if (viewer && !viewer.isDestroyed()) {
          viewer.scene.requestRender();
        }
      },
      sampleGroundElevation(lat, lng) {
        return sampleElevationInternal(lat, lng);
      },
      getViewportBounds() {
        const viewer = viewerRef.current;
        if (!viewer || viewer.isDestroyed()) {
          return { west: 72.95, south: 33.65, east: 73.18, north: 33.82, zoom: 11 };
        }
        const rect = viewer.camera.computeViewRectangle();
        const alt = viewer.camera.positionCartographic.height;
        const approxZoom = Math.max(
          7,
          Math.min(13, Math.round(16 - Math.log2(Math.max(500, alt) / 350))),
        );
        if (rect) {
          return {
            west: Cesium.Math.toDegrees(rect.west),
            south: Cesium.Math.toDegrees(rect.south),
            east: Cesium.Math.toDegrees(rect.east),
            north: Cesium.Math.toDegrees(rect.north),
            zoom: approxZoom,
          };
        }
        const carto = viewer.camera.positionCartographic;
        const lat = Cesium.Math.toDegrees(carto.latitude);
        const lng = Cesium.Math.toDegrees(carto.longitude);
        return {
          west: lng - 0.12,
          south: lat - 0.08,
          east: lng + 0.12,
          north: lat + 0.08,
          zoom: approxZoom,
        };
      },
      getCanvas() {
        const viewer = viewerRef.current;
        if (!viewer || viewer.isDestroyed()) return null;
        // Force synchronous frame render before PNG capture when preserveDrawingBuffer is disabled
        viewer.scene.render();
        return viewer.canvas;
      },
      setPhotoFov(fovDeg) {
        const viewer = viewerRef.current;
        if (!viewer || viewer.isDestroyed()) return;
        if (viewer.camera.frustum instanceof Cesium.PerspectiveFrustum) {
          photoFovOverrideRef.current = Math.abs(fovDeg - 60) > 0.5;
          viewer.camera.frustum.fov = Cesium.Math.toRadians(
            Math.max(22, Math.min(105, fovDeg)),
          );
          viewer.scene.requestRender();
        }
      },
      predecodeTerrainAt(lat, lng, level = 11) {
        terrainProviderRef.current?.predecodeNearbyTiles(lat, lng, level, 1);
      },
    }));

    // Mount Cesium 3D Viewer once
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      Cesium.Ion.defaultAccessToken = '';

      const softwareGlPre = detectSoftwareWebGL();
      const terrainProvider = new TerrariumWorldTerrainProvider();
      terrainProviderRef.current = terrainProvider;
      const initialBaseProvider = new CachedImageryProvider(imageryMode, false);
      baseProviderRef.current = initialBaseProvider;

      const viewer = new Cesium.Viewer(container, {
        animation: false,
        baseLayerPicker: false,
        fullscreenButton: false,
        geocoder: false,
        homeButton: false,
        infoBox: false,
        navigationHelpButton: false,
        sceneModePicker: false,
        selectionIndicator: false,
        timeline: false,
        vrButton: false,
        shadows: false,
        shouldAnimate: false,
        requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
        orderIndependentTranslucency: false,
        useBrowserRecommendedResolution: false,
        baseLayer: new Cesium.ImageryLayer(
          initialBaseProvider as unknown as Cesium.ImageryProvider,
          {
            // Cesium requires NEAREST or LINEAR here; it promotes POT LINEAR textures to LINEAR_MIPMAP_LINEAR internally.
            minificationFilter: Cesium.TextureMinificationFilter.LINEAR,
            magnificationFilter: Cesium.TextureMagnificationFilter.LINEAR,
            maximumAnisotropy: softwareGlPre ? 1 : 8,
          },
        ),
        terrainProvider: terrainProvider as unknown as Cesium.TerrainProvider,
        contextOptions: {
          webgl: {
            alpha: false,
            antialias: !softwareGlPre,
            preserveDrawingBuffer: false,
            powerPreference: 'high-performance',
          },
        },
      });

      viewerRef.current = viewer;
      baseLayerRef.current = viewer.imageryLayers.get(0);
      if (baseLayerRef.current) {
        baseLayerRef.current.contrast = 1.07;
        baseLayerRef.current.saturation = 1.05;
        baseLayerRef.current.gamma = 0.96;
      }

      const softwareGl = detectSoftwareWebGL(viewer.canvas) || softwareGlPre;
      isSoftwareGlRef.current = softwareGl;
      const hwMaxAniso = (
        viewer.scene as unknown as { context?: { maximumTextureFilterAnisotropy?: number } }
      ).context?.maximumTextureFilterAnisotropy;
      maxAnisotropyRef.current = softwareGl
        ? 1
        : Math.max(1, Math.min(12, Number.isFinite(hwMaxAniso) ? Math.round(hwMaxAniso as number) : 8));
      setSoftwareGlDisplay(softwareGl);
      // Use on-demand rendering everywhere so idle frames consume zero GPU spin
      viewer.clock.shouldAnimate = false;
      viewer.scene.requestRenderMode = true;
      viewer.scene.maximumRenderTimeChange = Infinity;
      viewer.scene.pickTranslucentDepth = false;
      viewer.scene.msaaSamples = 1;
      const initialDirectives = computeRenderEngineDirectives(
        adaptiveQualityRef.current,
        softwareGl,
        appModeRef.current,
        false,
        typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      );
      applyRenderDirectives(viewer, initialDirectives);

      // Smooth Explorer mouse/wheel camera glide inertia
      const camCtrl = viewer.scene.screenSpaceCameraController;
      camCtrl.inertiaSpin = 0.88;
      camCtrl.inertiaTranslate = 0.88;
      camCtrl.inertiaZoom = 0.82;

      // Tile pyramid tuning: prioritize visible ancestors & avoid speculative sibling fetches on CPU WebGL
      viewer.scene.globe.preloadAncestors = true;
      viewer.scene.globe.preloadSiblings = false;
      viewer.scene.globe.loadingDescendantLimit = softwareGl ? 10 : 12;

      // Configure atmospheric realism, dynamic solar lighting & 3D terrain (horizon haze + ground atmosphere active on all GPUs)
      viewer.scene.globe.enableLighting = true;
      viewer.scene.globe.dynamicAtmosphereLighting = true;
      viewer.scene.globe.dynamicAtmosphereLightingFromSun = true;
      viewer.scene.globe.depthTestAgainstTerrain = false;
      viewer.scene.globe.showGroundAtmosphere = true;
      viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#162336');
      viewer.scene.backgroundColor = Cesium.Color.fromCssColorString('#6c95c2');
      if (viewer.scene.skyAtmosphere) {
        viewer.scene.skyAtmosphere.show = true;
      }
      if (viewer.scene.skyBox) {
        viewer.scene.skyBox.show = false;
      }
      viewer.scene.fog.enabled = true;
      viewer.scene.fog.density = 0.00018;
      viewer.scene.fog.screenSpaceErrorFactor = 2.0;
      viewer.scene.verticalExaggeration = terrainExaggeration === 0 ? 0.01 : terrainExaggeration;

      // Initialize custom Cesium PrimitiveCollection for Weather (clouds & precipitation)
      weatherManagerRef.current = new WeatherPrimitiveManager(viewer);

      // Initialize PointPrimitiveCollection for global Night Runway Approach, Edge & PAPI Lights
      runwayLightsRef.current = viewer.scene.primitives.add(new Cesium.PointPrimitiveCollection());

      // Initialize GPU-buffer-reused 3D Wind Vector Stream primitive (single batched DrawCommand + gl.bufferSubData)
      const windCount = softwareGl ? 76 : 168;
      windConfigScratchRef.current.count = windCount;
      const windGpuPrimitive = new WindStreamGpuPrimitive({
        centerLat: REGION_PRESETS[0].lat,
        centerLng: REGION_PRESETS[0].lng,
        centerAltM: 1400,
        windDirectionDeg: 225,
        windSpeedKnots: 18,
        turbulenceIntensity: 0.25,
        weather: 'clear',
        radiusMeters: 2200,
        count: windCount,
      });
      viewer.scene.primitives.add(windGpuPrimitive);
      windGpuPrimitiveRef.current = windGpuPrimitive;
      setWindGpuReusedDisplay(windGpuPrimitive.isGpuBufferReused());

      // Initialize GPU-buffer-reused 3D Vehicle Trails (fading altitude ribbons + glowing particle breadcrumbs)
      const trailGpuPrimitive = new VehicleTrailGpuPrimitive();
      viewer.scene.primitives.add(trailGpuPrimitive);
      trailGpuPrimitiveRef.current = trailGpuPrimitive;

      // Initialize direct GPU vertex-shader Contrails, Wingtip Vortices, Boat Wakes & Rotor Downwash
      const contrailGpuPrimitive = new ContrailGpuPrimitive();
      viewer.scene.primitives.add(contrailGpuPrimitive);
      contrailGpuPrimitiveRef.current = contrailGpuPrimitive;

      // Initialize real-time GLSL Atmospheric Scattering PostProcessStage shader
      atmosphereShaderRef.current = new AtmosphericScatteringManager(viewer);

      // Initialize composite Spectral / Infrared / NDVI / Nighttime Lights PostProcessStage filter
      imageryFilterManagerRef.current = new CesiumImageryFilterManager(viewer);

      // Initialize native Cesium.LabelCollection for altitude-aware Cities, Peaks & Landmarks
      terrainLabelsRef.current = new TerrainLabelCollectionManager(
        viewer,
        showLabels,
        terrainExaggeration === 0 ? 0.01 : terrainExaggeration,
      );

      // Build ground-hugging Road Corridor asphalt + centerline & Navigable Water Boundary overlays
      const buildCorridors = (exagFactor: number) => {
        for (const ent of corridorEntitiesRef.current) {
          viewer.entities.remove(ent);
        }
        const corridors: Cesium.Entity[] = [];
        const showNow =
          environmentRef.current.showCorridors ||
          (appModeRef.current === 'pilot' &&
            (() => {
              const act = vehiclesRef.current.find((v) => v.id === selectedVehicleIdRef.current);
              return Boolean(act && (act.type === 'car' || act.type === 'bike' || act.type === 'boat'));
            })());

        for (const road of ROAD_CORRIDORS) {
          const pts = road.loop ? [...road.points, road.points[0]] : road.points;
          const asphaltCoords: number[] = [];
          const centerCoords: number[] = [];
          for (let i = 0; i < pts.length - 1; i++) {
            const [lngA, latA] = pts[i];
            const [lngB, latB] = pts[i + 1];
            const distApproxM = Math.hypot((latB - latA) * 111_320, (lngB - lngA) * 92_000);
            const steps = Math.max(1, Math.min(40, Math.ceil(distApproxM / 60)));
            for (let s = 0; s < steps; s++) {
              const t = s / steps;
              const lat = latA + (latB - latA) * t;
              const lng = lngA + (lngB - lngA) * t;
              const gVis = proceduralElevationAt(lat, lng) * exagFactor;
              asphaltCoords.push(lng, lat, gVis + 0.28);
              centerCoords.push(lng, lat, gVis + 0.52);
            }
          }
          const [lastLng, lastLat] = pts[pts.length - 1];
          const lastG = proceduralElevationAt(lastLat, lastLng) * exagFactor;
          asphaltCoords.push(lastLng, lastLat, lastG + 0.28);
          centerCoords.push(lastLng, lastLat, lastG + 0.52);

          corridors.push(
            viewer.entities.add({
              id: `road-asphalt-${road.id}`,
              show: showNow,
              polyline: {
                positions: Cesium.Cartesian3.fromDegreesArrayHeights(asphaltCoords),
                width: 22,
                material: Cesium.Color.fromCssColorString('#111827').withAlpha(0.82),
              },
            }),
          );
          corridors.push(
            viewer.entities.add({
              id: `road-corridor-${road.id}`,
              show: showNow,
              polyline: {
                positions: Cesium.Cartesian3.fromDegreesArrayHeights(centerCoords),
                width: 2.5,
                material: new Cesium.PolylineDashMaterialProperty({
                  color: Cesium.Color.fromCssColorString('#fbbf24').withAlpha(0.92),
                  gapColor: Cesium.Color.TRANSPARENT,
                  dashLength: 16,
                }),
              },
            }),
          );
        }
        for (const water of WATER_POLYGONS) {
          const coords: number[] = [];
          const ring = [...water.polygon, water.polygon[0]];
          for (const [lng, lat] of ring) {
            coords.push(lng, lat, water.surfaceElevM * exagFactor + 4);
          }
          corridors.push(
            viewer.entities.add({
              id: `water-zone-${water.id}`,
              show: showNow,
              polyline: {
                positions: Cesium.Cartesian3.fromDegreesArrayHeights(coords),
                width: 2.5,
                material: Cesium.Color.fromCssColorString('#38bdf8').withAlpha(0.75),
              },
            }),
          );
        }
        corridorEntitiesRef.current = corridors;
      };
      buildCorridors(terrainExaggeration === 0 ? 0.01 : terrainExaggeration);
      rebuildLandmarkStructures(
        viewer,
        terrainExaggeration === 0 ? 0.01 : terrainExaggeration,
        computeSolarLighting(environmentRef.current.timeOfDayHours).isNight,
      );

      // Initial 3D camera over Islamabad & Margalla Hills
      const startRegion = REGION_PRESETS[0];
      viewer.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(
          startRegion.lng,
          startRegion.lat - 0.045,
          startRegion.cameraAlt,
        ),
        orientation: {
          heading: Cesium.Math.toRadians(startRegion.heading),
          pitch: Cesium.Math.toRadians(startRegion.pitch),
          roll: 0,
        },
      });

      // Immediately sync altitude-responsive terrain labels, Rayleigh atmospheric shader & fog
      terrainLabelsRef.current?.updateForCameraAltitude(
        startRegion.cameraAlt,
        showLabelsRef.current,
        terrainExaggerationRef.current,
        true,
        { lat: startRegion.lat, lng: startRegion.lng },
      );
      syncAtmosphereAndFog(
        viewer,
        startRegion.lat,
        startRegion.lng,
        startRegion.cameraAlt,
        startRegion.pitch,
        startRegion.heading,
      );

      // Update dynamic terrain LabelCollection visibility, Rayleigh scattering & MiniMap on camera move
      viewer.camera.percentageChanged = 0.05;
      const removeCameraListener = viewer.camera.changed.addEventListener(() => {
        if (viewer.isDestroyed()) return;
        lastCamChangedAtRef.current = performance.now();
        const c = viewer.camera.positionCartographic;
        if (!c) return;
        const camLat = Cesium.Math.toDegrees(c.latitude);
        const camLng = Cesium.Math.toDegrees(c.longitude);
        const altM = Math.max(10, c.height);
        const headingDeg = normalizeAngleDeg(Cesium.Math.toDegrees(viewer.camera.heading));
        const pitchDeg = Cesium.Math.toDegrees(viewer.camera.pitch);

        terrainLabelsRef.current?.updateForCameraAltitude(
          altM,
          showLabelsRef.current,
          terrainExaggerationRef.current,
          false,
          { lat: camLat, lng: camLng },
        );
        const { aglM, uniforms } = syncAtmosphereAndFog(
          viewer,
          camLat,
          camLng,
          altM,
          pitchDeg,
          headingDeg,
        );
        const rect = viewer.camera.computeViewRectangle();
        setMiniMapCam((prev) => {
          const moved =
            Math.abs(prev.lat - camLat) > 0.0002 ||
            Math.abs(prev.lng - camLng) > 0.0002 ||
            Math.abs(prev.cameraAltitudeM - altM) > Math.max(25, altM * 0.015) ||
            Math.abs(prev.headingDeg - headingDeg) > 1.0 ||
            Math.abs(prev.pitchDeg - pitchDeg) > 1.2;
          if (!moved) return prev;
          return {
            lat: camLat,
            lng: camLng,
            cameraAltitudeM: altM,
            headingDeg,
            pitchDeg,
            west: rect ? Cesium.Math.toDegrees(rect.west) : camLng - 0.1,
            south: rect ? Cesium.Math.toDegrees(rect.south) : camLat - 0.08,
            east: rect ? Cesium.Math.toDegrees(rect.east) : camLng + 0.1,
            north: rect ? Cesium.Math.toDegrees(rect.north) : camLat + 0.08,
            aglM: Math.round(aglM),
            rayleighHaze: Number((uniforms?.aerialHazeStrength ?? 0.14).toFixed(3)),
          };
        });
      });

      const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      let lastHoverPickAt = 0;
      handler.setInputAction((movement: Cesium.ScreenSpaceEventHandler.MotionEvent) => {
        if (appModeRef.current !== 'explore') return;
        const nowPick = performance.now();
        if (nowPick - lastHoverPickAt < 90) return;
        lastHoverPickAt = nowPick;
        const ray = viewer.camera.getPickRay(movement.endPosition);
        if (!ray) return;
        const pos = viewer.scene.globe.pick(ray, viewer.scene);
        if (pos) {
          const carto = Cesium.Cartographic.fromCartesian(pos, undefined, scratchCartoRef.current);
          pointerPosRef.current = {
            lat: Cesium.Math.toDegrees(carto.latitude),
            lng: Cesium.Math.toDegrees(carto.longitude),
          };
        }
      }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

      handler.setInputAction((click: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
        if (waypointModeRef.current && appModeRef.current === 'explore') {
          const ray = viewer.camera.getPickRay(click.position);
          if (ray) {
            const pickedPos =
              viewer.scene.globe.pick(ray, viewer.scene) ??
              viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
            if (pickedPos) {
              const carto = Cesium.Cartographic.fromCartesian(pickedPos);
              const lat = Cesium.Math.toDegrees(carto.latitude);
              const lng = Cesium.Math.toDegrees(carto.longitude);
              const groundElev = sampleElevationInternal(lat, lng);
              onAddWaypointRef.current?.(lat, lng, groundElev);
              return;
            }
          }
        }

        const picked = viewer.scene.pick(click.position);
        if (Cesium.defined(picked) && picked.id && typeof picked.id.id === 'string') {
          const rawId: string = picked.id.id;
          if (rawId.startsWith('vehicle-')) {
            onSelectVehicleRef.current(rawId.replace('vehicle-', ''));
          } else if (rawId.startsWith('mp-vehicle-')) {
            const mpId = rawId.replace('mp-vehicle-', '');
            const target = remotePlayersRef.current.find((p) => p.pilotId === mpId);
            if (target) {
              onSelectRemotePlayerRef.current?.(target);
            }
          }
        }
      }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

      const onContextLost = (e: Event) => {
        e.preventDefault();
      };
      viewer.canvas.addEventListener('webglcontextlost', onContextLost);

      const telemetryInterval = window.setInterval(() => {
        if (viewer.isDestroyed()) return;
        const camCarto = viewer.camera.positionCartographic;
        if (!camCarto) return;
        const camLat = Cesium.Math.toDegrees(camCarto.latitude);
        const camLng = Cesium.Math.toDegrees(camCarto.longitude);
        const camAlt = Math.max(10, camCarto.height);

        terrainLabelsRef.current?.updateForCameraAltitude(
          camAlt,
          showLabelsRef.current,
          terrainExaggerationRef.current,
          false,
          { lat: camLat, lng: camLng },
        );

        const activeVehicle = vehiclesRef.current.find(
          (v) => v.id === selectedVehicleIdRef.current,
        );
        const targetLat =
          appModeRef.current === 'pilot' && activeVehicle
            ? activeVehicle.lat
            : (pointerPosRef.current?.lat ?? camLat);
        const targetLng =
          appModeRef.current === 'pilot' && activeVehicle
            ? activeVehicle.lng
            : (pointerPosRef.current?.lng ?? camLng);

        const headingDeg = normalizeAngleDeg(Cesium.Math.toDegrees(viewer.camera.heading));
        const pitchDeg = Cesium.Math.toDegrees(viewer.camera.pitch);
        const envNow = environmentRef.current;
        const postProcNow = getActiveDirectives().postProcessEnabled && imageryModeRef.current !== 'night';
        const prevAtmos = lastAtmosSyncRef.current;
        const atmosUnchanged =
          prevAtmos &&
          Math.abs(prevAtmos.lat - camLat) < 0.0004 &&
          Math.abs(prevAtmos.lng - camLng) < 0.0004 &&
          Math.abs(prevAtmos.alt - camAlt) < Math.max(15, camAlt * 0.01) &&
          Math.abs(prevAtmos.pitch - pitchDeg) < 0.45 &&
          Math.abs(prevAtmos.hdg - headingDeg) < 0.5 &&
          Math.abs(prevAtmos.hour - envNow.timeOfDayHours) < 0.02 &&
          prevAtmos.weather === envNow.weather &&
          Math.abs(prevAtmos.haze - envNow.hazeDensity) < 0.01 &&
          prevAtmos.postProc === postProcNow;
        const { aglM, uniforms } = atmosUnchanged
          ? prevAtmos.result
          : syncAtmosphereAndFog(
              viewer,
              camLat,
              camLng,
              camAlt,
              pitchDeg,
              headingDeg,
            );
        if (!atmosUnchanged) {
          lastAtmosSyncRef.current = {
            lat: camLat,
            lng: camLng,
            alt: camAlt,
            pitch: pitchDeg,
            hdg: headingDeg,
            hour: envNow.timeOfDayHours,
            weather: envNow.weather,
            haze: envNow.hazeDensity,
            postProc: postProcNow,
            result: { aglM, uniforms },
          };
        }

        // Pre-stream imagery & terrain tiles along forward flight/drive corridor when queue has headroom
        if (
          !pausedRef.current &&
          (appModeRef.current === 'pilot' || followVehicleRef.current) &&
          queuedTilesRef.current <= (isSoftwareGlRef.current ? 3 : 6)
        ) {
          const streamHeading = activeVehicle ? activeVehicle.headingDeg : headingDeg;
          const streamLat = activeVehicle ? activeVehicle.lat : camLat;
          const streamLng = activeVehicle ? activeVehicle.lng : camLng;
          const streamAlt = activeVehicle ? Math.max(120, activeVehicle.aglM) : aglM;
          prestreamForwardCorridor(
            streamLat,
            streamLng,
            streamHeading,
            streamAlt,
            imageryModeRef.current,
          );
        }

        // MiniMap and Explorer HUD telemetry are unmounted in Pilot Mode; skip emitting to prevent extra React renders
        if (appModeRef.current === 'explore') {
          const prevExp = lastExploreTelemetryRef.current;
          const exploreChanged =
            !prevExp ||
            Math.abs(prevExp.lat - camLat) > 0.00005 ||
            Math.abs(prevExp.lng - camLng) > 0.00005 ||
            Math.abs(prevExp.alt - camAlt) > Math.max(8, camAlt * 0.004) ||
            Math.abs(prevExp.hdg - headingDeg) > 0.35 ||
            Math.abs(prevExp.pitch - pitchDeg) > 0.35 ||
            Math.abs(prevExp.pLat - targetLat) > 0.0001 ||
            Math.abs(prevExp.pLng - targetLng) > 0.0001;

          if (exploreChanged) {
            lastExploreTelemetryRef.current = {
              lat: camLat,
              lng: camLng,
              alt: camAlt,
              hdg: headingDeg,
              pitch: pitchDeg,
              pLat: targetLat,
              pLng: targetLng,
            };
            const terrainElev = sampleElevationInternal(targetLat, targetLng);
            const rect = viewer.camera.computeViewRectangle();
            const nextWest = rect ? Cesium.Math.toDegrees(rect.west) : camLng - 0.1;
            const nextSouth = rect ? Cesium.Math.toDegrees(rect.south) : camLat - 0.08;
            const nextEast = rect ? Cesium.Math.toDegrees(rect.east) : camLng + 0.1;
            const nextNorth = rect ? Cesium.Math.toDegrees(rect.north) : camLat + 0.08;

            setMiniMapCam((prev) => {
              const changed =
                Math.abs(prev.lat - camLat) > 0.0002 ||
                Math.abs(prev.lng - camLng) > 0.0002 ||
                Math.abs(prev.cameraAltitudeM - camAlt) > Math.max(25, camAlt * 0.015) ||
                Math.abs(prev.headingDeg - headingDeg) > 1.0 ||
                Math.abs(prev.pitchDeg - pitchDeg) > 1.2 ||
                Math.abs(prev.aglM - aglM) > 30;
              if (!changed) return prev;
              return {
                lat: camLat,
                lng: camLng,
                cameraAltitudeM: camAlt,
                headingDeg,
                pitchDeg,
                west: nextWest,
                south: nextSouth,
                east: nextEast,
                north: nextNorth,
                aglM: Math.round(aglM),
                rayleighHaze: Number((uniforms?.aerialHazeStrength ?? 0.14).toFixed(3)),
              };
            });

            onTelemetryRef.current({
              lat: targetLat,
              lng: targetLng,
              cameraAltitudeM: camAlt,
              terrainElevationM: terrainElev,
              headingDeg,
              pitchDeg,
              scaleMeters: computeScaleBarMeters(camAlt),
              west: nextWest,
              south: nextSouth,
              east: nextEast,
              north: nextNorth,
            });
          }
        }
      }, softwareGl ? 600 : 280);

      let lastTileRenderAt = 0;
      const removeTileProgressListener = viewer.scene.globe.tileLoadProgressEvent.addEventListener(
        (queuedTilesCount: number) => {
          if (viewer.isDestroyed()) return;
          queuedTilesRef.current = queuedTilesCount;
          const now = performance.now();
          const directives = getActiveDirectives();
          const tileCooldown = directives.tileLoadCooldownMs;
          const isLowEnd =
            isSoftwareGlRef.current || directives.gpuParticleBudgetScale < 0.7 || lastRenderCostMsRef.current > 22;
          const renderInFlight =
            isLowEnd &&
            ((pendingRenderAtRef.current > 0 &&
              now - pendingRenderAtRef.current < (isSoftwareGlRef.current ? 360 : 120)) ||
              (lastPostRenderAtRef.current > 0 &&
                now - lastPostRenderAtRef.current < (isSoftwareGlRef.current ? 65 : 22)));
          if (!renderInFlight && (queuedTilesCount === 0 || now - lastTileRenderAt >= tileCooldown)) {
            lastTileRenderAt = now;
            pendingRenderAtRef.current = now;
            viewer.scene.requestRender();
          }
        },
      );

      const removePreRenderCost = viewer.scene.preRender.addEventListener(() => {
        renderStartMsRef.current = performance.now();
      });
      const removePostRenderCost = viewer.scene.postRender.addEventListener(() => {
        const now = performance.now();
        pendingRenderAtRef.current = 0;
        lastPostRenderAtRef.current = now;
        fpsAccumRef.current.renderedFrames += 1;
        if (renderStartMsRef.current > 0) {
          const cost = now - renderStartMsRef.current;
          lastRenderCostMsRef.current = lastRenderCostMsRef.current * 0.65 + cost * 0.35;
          if (cost > windowMaxRenderCostMsRef.current) {
            windowMaxRenderCostMsRef.current = cost;
          }
        }
      });

      const emitPerfSnapshot = (observedFps: number, renderRateHz: number, idleRenderMode: boolean) => {
        if (!perfMonitorActiveRef.current || !onPerfMetricsRef.current || viewer.isDestroyed()) return;
        const now = performance.now();
        lastPerfEmitAtRef.current = now;
        const maxFt = windowMaxRenderCostMsRef.current;
        windowMaxRenderCostMsRef.current = lastRenderCostMsRef.current;
        onPerfMetricsRef.current({
          fps: Math.max(1, Math.round(observedFps)),
          renderRateHz: Math.max(0, Math.round(renderRateHz)),
          frameTimeMs: Number(lastRenderCostMsRef.current.toFixed(1)),
          maxFrameTimeMs: Number(Math.max(lastRenderCostMsRef.current, maxFt).toFixed(1)),
          terrainSse: Number(viewer.scene.globe.maximumScreenSpaceError.toFixed(1)),
          fogSseFactor: Number(viewer.scene.fog.screenSpaceErrorFactor.toFixed(1)),
          loadingDescendantLimit: viewer.scene.globe.loadingDescendantLimit,
          maxDemZoom: lastDisplayedSseRef.current.maxDemZoom,
          resolutionScale: Number(viewer.resolutionScale.toFixed(2)),
          queuedTiles: queuedTilesRef.current,
          idleRenderMode,
          tierLabel:
            adaptiveQualityRef.current?.tierLabel ??
            (isSoftwareGlRef.current ? 'Performance' : 'Balanced'),
          isSoftwareGl: isSoftwareGlRef.current,
          stutterReliefActive: lastDisplayedSseRef.current.stutterRelief,
          timestampMs: now,
        });
      };

      const perfIdlePollInterval = window.setInterval(() => {
        if (viewer.isDestroyed() || !perfMonitorActiveRef.current) return;
        const now = performance.now();
        if (now - lastPerfEmitAtRef.current < 850) return;
        const idle = lastPostRenderAtRef.current > 0 && now - lastPostRenderAtRef.current > 900;
        const fallbackFps = adaptiveQualityRef.current?.currentFps ?? (softwareGl ? 30 : 60);
        const gpuBoundFps =
          lastRenderCostMsRef.current > 17 ? 1000 / Math.max(1, lastRenderCostMsRef.current) : fallbackFps;
        emitPerfSnapshot(Math.min(fallbackFps, gpuBoundFps), idle ? 0 : 1, idle);
      }, 900);

      viewer.scene.requestRender();
      onReadyRef.current?.(softwareGl);

      return () => {
        window.clearInterval(telemetryInterval);
        window.clearInterval(perfIdlePollInterval);
        removeCameraListener();
        removeTileProgressListener();
        removePreRenderCost();
        removePostRenderCost();
        handler.destroy();
        viewer.canvas.removeEventListener('webglcontextlost', onContextLost);
        weatherManagerRef.current?.destroy();
        weatherManagerRef.current = null;
        if (runwayLightsRef.current && !viewer.isDestroyed()) {
          viewer.scene.primitives.remove(runwayLightsRef.current);
        }
        runwayLightsRef.current = null;
        if (!viewer.isDestroyed() && runwaySurfaceEntitiesRef.current.length > 0) {
          for (const ent of runwaySurfaceEntitiesRef.current) {
            viewer.entities.remove(ent);
          }
        }
        runwaySurfaceEntitiesRef.current = [];
        lastRunwaySurfaceKeyRef.current = '';
        if (!viewer.isDestroyed() && approachHoopsColRef.current) {
          viewer.scene.primitives.remove(approachHoopsColRef.current);
        }
        approachHoopsColRef.current = null;
        approachHoopsMetaRef.current = [];
        lastApproachHoopsKeyRef.current = '';
        if (!viewer.isDestroyed() && rabbitStrobesColRef.current) {
          viewer.scene.primitives.remove(rabbitStrobesColRef.current);
        }
        rabbitStrobesColRef.current = null;
        rabbitStrobesMetaRef.current = [];
        lastRabbitKeyRef.current = '';
        bestGhostTrailEntityRef.current = null;
        bestGhostMarkerRef.current = null;
        lastBestGhostKeyRef.current = '';
        if (!viewer.isDestroyed() && touchdownSmokeRef.current.length > 0) {
          for (const puff of touchdownSmokeRef.current) {
            viewer.entities.remove(puff.entity);
          }
        }
        touchdownSmokeRef.current = [];
        if (!viewer.isDestroyed()) {
          for (const ent of runwaySkidEntitiesRef.current) viewer.entities.remove(ent);
          if (windsockMastRef.current) viewer.entities.remove(windsockMastRef.current);
          if (windsockConeRef.current) viewer.entities.remove(windsockConeRef.current);
          if (airportBeaconRef.current) viewer.entities.remove(airportBeaconRef.current);
          for (const rec of aiTrafficEntitiesRef.current.values()) {
            viewer.entities.remove(rec.body);
            viewer.entities.remove(rec.wing);
            viewer.entities.remove(rec.strobe);
          }
          for (const ent of carrierEntitiesRef.current) viewer.entities.remove(ent);
          if (wingmanEntityRef.current) {
            viewer.entities.remove(wingmanEntityRef.current.body);
            viewer.entities.remove(wingmanEntityRef.current.wing);
            viewer.entities.remove(wingmanEntityRef.current.label);
          }
        }
        runwaySkidEntitiesRef.current = [];
        windsockMastRef.current = null;
        windsockConeRef.current = null;
        airportBeaconRef.current = null;
        aiTrafficEntitiesRef.current.clear();
        aiLastPhaseRef.current.clear();
        carrierEntitiesRef.current = [];
        wingmanEntityRef.current = null;
        if (!viewer.isDestroyed()) {
          for (const sp of hardLandingSparksRef.current) viewer.entities.remove(sp.entity);
          if (wingtipVortexLeftRef.current) viewer.entities.remove(wingtipVortexLeftRef.current);
          if (wingtipVortexRightRef.current) viewer.entities.remove(wingtipVortexRightRef.current);
        }
        hardLandingSparksRef.current = [];
        wingtipVortexLeftRef.current = null;
        wingtipVortexRightRef.current = null;
        wingtipTrailLeftPtsRef.current = [];
        wingtipTrailRightPtsRef.current = [];
        if (windGpuPrimitiveRef.current && !viewer.isDestroyed()) {
          viewer.scene.primitives.remove(windGpuPrimitiveRef.current);
        }
        windGpuPrimitiveRef.current = null;
        if (trailGpuPrimitiveRef.current && !viewer.isDestroyed()) {
          viewer.scene.primitives.remove(trailGpuPrimitiveRef.current);
        }
        trailGpuPrimitiveRef.current?.destroy();
        trailGpuPrimitiveRef.current = null;
        if (contrailGpuPrimitiveRef.current && !viewer.isDestroyed()) {
          viewer.scene.primitives.remove(contrailGpuPrimitiveRef.current);
        }
        contrailGpuPrimitiveRef.current?.destroy();
        contrailGpuPrimitiveRef.current = null;
        baseProviderRef.current = null;
        terrainProviderRef.current = null;
        nightLightsLayerRef.current = null;
        ghostEntityRef.current = null;
        landingBeamEntityRef.current = null;
        landingPoolEntityRef.current = null;
        terrainLabelsRef.current?.destroy();
        terrainLabelsRef.current = null;
        atmosphereShaderRef.current?.destroy();
        atmosphereShaderRef.current = null;
        imageryFilterManagerRef.current?.destroy();
        imageryFilterManagerRef.current = null;
        vehicleEntitiesRef.current.clear();
        vehicleEntityMetaRef.current.clear();
        vehicleSelectionStateRef.current.clear();
        vehicleLiveryRef.current.clear();
        lastSyncedVehicleObjRef.current.clear();
        lastSyncContextKeyRef.current = '';
        lastRunwayKeyRef.current = '';
        elevCacheRef.current.clear();
        modelMinPxRef.current.clear();
        trailEntitiesRef.current.clear();
        trailLengthRef.current.clear();
        remoteEntitiesRef.current.clear();
        remoteTrailEntitiesRef.current.clear();
        remoteTrailHistoryRef.current.clear();
        missileEntitiesRef.current.clear();
        missileTrailEntitiesRef.current.clear();
        selectedDropLineRef.current = null;
        corridorEntitiesRef.current = [];
        landmarkEntitiesRef.current = [];
        waypointEntitiesRef.current = [];
        waypointPathEntityRef.current = null;
        missionEntitiesRef.current = [];
        restrictedEntitiesRef.current = [];
        if (!viewer.isDestroyed()) {
          viewer.destroy();
        }
        viewerRef.current = null;
      };
    }, []);

    // Keep Cesium in demand-driven render mode and trigger a clean frame when splash exits
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;
      viewer.clock.shouldAnimate = false;
      viewer.scene.requestRenderMode = true;
      viewer.scene.maximumRenderTimeChange = Infinity;
      if (!paused) {
        viewer.scene.requestRender();
      }
    }, [paused]);

    // Switch imagery layer dynamically
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;

      const layers = viewer.imageryLayers;
      const newProvider = new CachedImageryProvider(imageryMode, false);
      baseProviderRef.current = newProvider;
      const newLayer = new Cesium.ImageryLayer(
        newProvider as unknown as Cesium.ImageryProvider,
        {
          // Cesium requires NEAREST or LINEAR here; it promotes POT LINEAR textures to LINEAR_MIPMAP_LINEAR internally.
          minificationFilter: Cesium.TextureMinificationFilter.LINEAR,
          magnificationFilter: Cesium.TextureMagnificationFilter.LINEAR,
          maximumAnisotropy: isSoftwareGlRef.current ? 1 : maxAnisotropyRef.current,
        },
      );
      newLayer.contrast = imageryMode === 'satellite' ? 1.07 : 1.02;
      newLayer.saturation = imageryMode === 'satellite' ? 1.05 : 1.0;
      newLayer.gamma = imageryMode === 'satellite' ? 0.96 : 1.0;
      layers.add(newLayer, 0);

      if (baseLayerRef.current) {
        layers.remove(baseLayerRef.current, true);
      }
      baseLayerRef.current = newLayer;

      if (labelsLayerRef.current) {
        layers.remove(labelsLayerRef.current, true);
        labelsLayerRef.current = null;
      }

      if (nightLightsLayerRef.current) {
        layers.raiseToTop(nightLightsLayerRef.current);
      }

      const camCarto = viewer.camera.positionCartographic;
      const camAlt = camCarto?.height ?? 5800;
      const camPos = camCarto
        ? { lat: Cesium.Math.toDegrees(camCarto.latitude), lng: Cesium.Math.toDegrees(camCarto.longitude) }
        : undefined;
      terrainLabelsRef.current?.updateForCameraAltitude(
        camAlt,
        showLabels,
        terrainExaggerationRef.current,
        true,
        camPos,
      );

      viewer.scene.requestRender();
    }, [imageryMode, showLabels]);

    // Sync render directives and terrain labels when toggling Explore <-> Pilot without flushing cached imagery tiles
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;
      applyRenderDirectives(viewer, getActiveDirectives());
      const camCarto = viewer.camera.positionCartographic;
      const camAlt = camCarto?.height ?? 5800;
      const camPos = camCarto
        ? { lat: Cesium.Math.toDegrees(camCarto.latitude), lng: Cesium.Math.toDegrees(camCarto.longitude) }
        : undefined;
      terrainLabelsRef.current?.updateForCameraAltitude(
        camAlt,
        showLabelsRef.current,
        terrainExaggerationRef.current,
        true,
        camPos,
      );
      viewer.scene.requestRender();
    }, [appMode]);

    // Sync Infrared, False-Color Vegetation (NDVI), and Nighttime Lights Composite Imagery Layers
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;

      const filterMode = environment.imageryFilter ?? 'none';
      const filterSpec = getImageryFilterSpec(filterMode);
      const layers = viewer.imageryLayers;

      if (filterMode === 'night-lights') {
        if (!nightLightsLayerRef.current) {
          const provider = new NightLightsCompositeImageryProvider();
          const overlayLayer = layers.addImageryProvider(
            provider as unknown as Cesium.ImageryProvider,
          );
          overlayLayer.alpha = filterSpec.nightLightsAlpha;
          overlayLayer.brightness = 1.28;
          overlayLayer.contrast = 1.15;
          nightLightsLayerRef.current = overlayLayer;
        } else {
          nightLightsLayerRef.current.show = true;
          nightLightsLayerRef.current.alpha = filterSpec.nightLightsAlpha;
          layers.raiseToTop(nightLightsLayerRef.current);
        }
      } else if (nightLightsLayerRef.current) {
        nightLightsLayerRef.current.show = false;
      }

      imageryFilterManagerRef.current?.update(filterMode);
      viewer.scene.requestRender();
    }, [environment.imageryFilter, imageryMode]);

    // Update 3D terrain vertical exaggeration
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;
      elevCacheRef.current.clear();
      const exagValue = terrainExaggeration === 0 ? 0.01 : terrainExaggeration;
      viewer.scene.verticalExaggeration = exagValue;
      const camCarto = viewer.camera.positionCartographic;
      const camAlt = camCarto?.height ?? 5800;
      const camPos = camCarto
        ? { lat: Cesium.Math.toDegrees(camCarto.latitude), lng: Cesium.Math.toDegrees(camCarto.longitude) }
        : undefined;
      terrainLabelsRef.current?.updateForCameraAltitude(
        camAlt,
        showLabelsRef.current,
        exagValue,
        true,
        camPos,
      );
      rebuildLandmarkStructures(
        viewer,
        exagValue,
        computeSolarLighting(environmentRef.current.timeOfDayHours).isNight,
      );
      viewer.scene.requestRender();
    }, [terrainExaggeration]);

    // Time-of-Day Cesium Scene Lighting + Real-Time UTC Sun + Weather Custom PrimitiveCollection updates
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;

      const camCarto = viewer.camera.positionCartographic;
      const camLat = camCarto ? Cesium.Math.toDegrees(camCarto.latitude) : 33.712;
      const camLng = camCarto ? Cesium.Math.toDegrees(camCarto.longitude) : 73.052;

      const nowUtc = new Date();
      const rtSolar = environment.realtimeSun
        ? computeRealTimeSolarPosition(nowUtc, camLat, camLng)
        : null;
      const effectiveSolarHours = rtSolar ? rtSolar.localSolarHours : environment.timeOfDayHours;
      const solar = computeSolarLighting(effectiveSolarHours);

      if (rtSolar) {
        viewer.clock.currentTime = Cesium.JulianDate.fromDate(nowUtc);
      } else {
        // Sync Cesium Clock to the simulated solar hour at current longitude
        const utcOffsetHours = camLng / 15;
        const utcHours = ((effectiveSolarHours - utcOffsetHours) % 24 + 24) % 24;
        const hh = Math.floor(utcHours);
        const mm = Math.floor((utcHours - hh) * 60);
        const simDate = new Date(Date.UTC(2026, 5, 21, hh, mm, 0));
        viewer.clock.currentTime = Cesium.JulianDate.fromDate(simDate);
      }

      // Compute directional light vector aligned with local solar elevation & azimuth
      const sunElevDeg = rtSolar ? rtSolar.elevationDeg : solar.sunElevationDeg;
      const sunAzimDeg = rtSolar
        ? rtSolar.azimuthDeg
        : ((effectiveSolarHours - 6) / 12) * 180 + 90;
      const elevRad = Cesium.Math.toRadians(Math.max(-18, sunElevDeg));
      const azimRad = Cesium.Math.toRadians(sunAzimDeg);
      const enuTransform = Cesium.Transforms.eastNorthUpToFixedFrame(
        Cesium.Cartesian3.fromDegrees(camLng, camLat, 0, undefined, lightCamPosScratchRef.current),
        undefined,
        lightEnuScratchRef.current,
      );
      // Light travels FROM sun TO surface (negated solar vector)
      const localLightDir = lightLocalDirScratchRef.current;
      localLightDir.x = -Math.cos(elevRad) * Math.sin(azimRad);
      localLightDir.y = -Math.cos(elevRad) * Math.cos(azimRad);
      localLightDir.z = -Math.sin(Math.max(0.14, elevRad));
      const worldLightDir = Cesium.Matrix4.multiplyByPointAsVector(
        enuTransform,
        localLightDir,
        lightWorldDirScratchRef.current,
      );
      Cesium.Cartesian3.normalize(worldLightDir, worldLightDir);

      // Weather overcast dimming + global terrain shadow contrast
      const weatherDim =
        environment.weather === 'storm'
          ? 0.62
          : environment.weather === 'rain'
            ? 0.78
            : environment.weather === 'clouds'
              ? 0.9
              : 1.0;

      const shadowParams = computeTerrainShadowParams(
        environment.shadowIntensity,
        environment.timeOfDayHours,
        environment.weather,
      );
      const directives = getActiveDirectives();
      const allowShadows = shadowParams.enabled && directives.shadowsEnabled;
      viewer.shadows = allowShadows;
      viewer.terrainShadows =
        allowShadows && directives.terrainSse <= 3.0
          ? Cesium.ShadowMode.ENABLED
          : Cesium.ShadowMode.DISABLED;
      if (viewer.shadowMap) {
        viewer.shadowMap.enabled = allowShadows;
        viewer.shadowMap.size = 1024;
        viewer.shadowMap.maximumDistance = 6000;
        viewer.shadowMap.darkness = shadowParams.darkness;
        viewer.shadowMap.softShadows =
          directives.terrainSse <= 3.0 &&
          shadowParams.softShadows &&
          environment.shadowIntensity >= 0.7;
      }

      viewer.scene.globe.enableLighting = true;
      const sunColor = Cesium.Color.fromCssColorString(solar.sunColorHex, lightColorScratchRef.current);
      const sunIntensity = solar.sunIntensity * weatherDim * shadowParams.directionalBoost;
      if (viewer.scene.light instanceof Cesium.DirectionalLight) {
        Cesium.Cartesian3.clone(worldLightDir, viewer.scene.light.direction);
        Cesium.Color.clone(sunColor, viewer.scene.light.color);
        viewer.scene.light.intensity = sunIntensity;
      } else {
        viewer.scene.light = new Cesium.DirectionalLight({
          direction: Cesium.Cartesian3.clone(worldLightDir),
          color: Cesium.Color.clone(sunColor),
          intensity: sunIntensity,
        });
      }

      // Tint imagery brightness, contrast, gamma & saturation for solar phase + active spectral filter
      if (baseLayerRef.current) {
        const filterSpec = getImageryFilterSpec(environment.imageryFilter);
        const layerBright =
          solar.phaseLabel === 'Night'
            ? 0.36
            : solar.phaseLabel === 'Dusk'
              ? 0.62
              : solar.phaseLabel === 'Sunset' || solar.phaseLabel === 'Dawn'
                ? 0.84
                : 1.0;
        baseLayerRef.current.brightness =
          layerBright *
          (environment.weather === 'storm' ? 0.78 : 1.0) *
          filterSpec.layerBrightness;
        baseLayerRef.current.contrast = filterSpec.layerContrast;
        baseLayerRef.current.gamma = filterSpec.layerGamma;
        baseLayerRef.current.saturation =
          (solar.phaseLabel === 'Night'
            ? 0.55
            : solar.phaseLabel === 'Sunset' || solar.phaseLabel === 'Dawn'
              ? 1.18
              : 1.0) * filterSpec.layerSaturation;
      }
      imageryFilterManagerRef.current?.update(environment.imageryFilter ?? 'none');

      // Sky background & atmosphere tuning
      const skyColor =
        imageryMode === 'night'
          ? '#050914'
          : environment.weather === 'storm' && !solar.isNight
            ? '#334155'
            : environment.weather === 'rain' && !solar.isNight
              ? '#4b6078'
              : solar.skyHex;

      viewer.scene.backgroundColor = Cesium.Color.fromCssColorString(skyColor);
      if (viewer.scene.skyAtmosphere) {
        viewer.scene.skyAtmosphere.brightnessShift = solar.brightnessShift;
        viewer.scene.skyAtmosphere.hueShift = solar.hueShift;
      }

      // Update real-time GLSL Atmospheric Scattering shader & fog for sunrise / sunset / dusk / night & AGL
      const camAltM = Math.max(10, camCarto?.height ?? 5800);
      const camPitchDeg = Cesium.Math.toDegrees(viewer.camera.pitch);
      const camHeadingDeg = normalizeAngleDeg(Cesium.Math.toDegrees(viewer.camera.heading));
      const { aglM, uniforms } = syncAtmosphereAndFog(
        viewer,
        camLat,
        camLng,
        camAltM,
        camPitchDeg,
        camHeadingDeg,
      );
      if (appMode === 'explore') {
        setMiniMapCam((prev) => ({
          ...prev,
          aglM: Math.round(aglM),
          rayleighHaze: Number((uniforms?.aerialHazeStrength ?? prev.rayleighHaze).toFixed(3)),
        }));
      }

      const activeVehWeather = vehiclesRef.current.find((v) => v.id === selectedVehicleIdRef.current);
      // Update custom Weather PrimitiveCollection (volumetric clouds + GPU precipitation shader)
      weatherManagerRef.current?.update(
        environment.weather,
        camLat,
        camLng,
        sampleElevationInternal(camLat, camLng),
        solar.isNight,
        isSoftwareGlRef.current,
        true,
        environment.volumetricCloudsEnabled !== false,
        directives.weatherDensityScale,
        directives.maxWeatherStreaks,
        activeVehWeather?.windDirectionDeg ?? 235,
        activeVehWeather?.windSpeedKnots ?? 22,
        performance.now() / 1000,
        directives.cullPrimitives,
        appMode === 'pilot' && activeVehWeather
          ? activeVehWeather.altitudeM * Math.max(0.01, viewer.scene.verticalExaggeration || 1)
          : undefined,
      );

      // Show road & water corridor overlays when toggled or actively piloting ground/marine vehicles
      const active = activeVehWeather;
      const showRoadWaterGuides =
        environment.showCorridors ||
        (appMode === 'pilot' &&
          active &&
          (active.type === 'car' || active.type === 'bike' || active.type === 'boat'));

      for (const ent of corridorEntitiesRef.current) {
        ent.show = Boolean(showRoadWaterGuides);
      }

      // Illuminated Runway Approach, Threshold, Edge & 4-Light PAPI Approach Indicators
      const rwCollection = runwayLightsRef.current;
      if (rwCollection) {
        const showRunways =
          environment.runwayLightsEnabled !== false &&
          (solar.isNight ||
            solar.phaseLabel === 'Dusk' ||
            solar.phaseLabel === 'Sunset' ||
            solar.phaseLabel === 'Dawn' ||
            imageryMode === 'night' ||
            appMode === 'pilot' ||
            Boolean(active?.ifrRestricted));
        const exagFactor = Math.max(0.01, viewer.scene.verticalExaggeration || 1);
        const refLat = active ? active.lat : camLat;
        const refLng = active ? active.lng : camLng;
        const activeIls =
          showRunways && active ? computeIlsGuidance(active, WORLD_AIRPORTS, 40_000) : null;
        const runwayKey = showRunways
          ? `on|${exagFactor.toFixed(2)}|${Math.round(refLat * 4)},${Math.round(refLng * 4)}|${activeIls ? `${activeIls.runwayIcao}:${activeIls.papiLights.join(',')}` : 'none'}`
          : 'off';

        if (runwayKey !== lastRunwayKeyRef.current) {
          lastRunwayKeyRef.current = runwayKey;
          rwCollection.removeAll();
          if (showRunways) {
            for (const ap of WORLD_AIRPORTS) {
              if (haversineMeters(refLat, refLng, ap.lat, ap.lng) > 220_000) {
                continue;
              }
              const pts = computeRunwayLightPoints(ap);
              for (const pt of pts) {
                const gVis = Math.max(
                  pt.elevM * exagFactor,
                  sampleVisualElevationInternal(pt.lat, pt.lng),
                );
                rwCollection.add({
                  position: Cesium.Cartesian3.fromDegrees(pt.lng, pt.lat, gVis + 2.2),
                  color: Cesium.Color.fromCssColorString(pt.colorHex),
                  pixelSize: pt.sizePx,
                  outlineColor: Cesium.Color.fromCssColorString('#060a12').withAlpha(0.6),
                  outlineWidth: 1,
                  disableDepthTestDistance: 3500,
                });
              }

              // 4-Light Precision Approach Path Indicator (PAPI) bar beside approach threshold
              const oppHdg = (ap.headingDeg + 180) % 360;
              const leftWingHdg = (ap.headingDeg + 270) % 360;
              const threshCenter = destinationPoint(ap.lat, ap.lng, oppHdg, ap.lengthM * 0.42);
              const papiStates =
                activeIls && activeIls.runwayIcao === ap.icao
                  ? activeIls.papiLights
                  : (['white', 'white', 'red', 'red'] as const);
              for (let pi = 0; pi < 4; pi++) {
                const p = destinationPoint(
                  threshCenter.lat,
                  threshCenter.lng,
                  leftWingHdg,
                  ap.widthM * 0.5 + 14 + pi * 12,
                );
                const gVis = Math.max(
                  ap.elevationM * exagFactor,
                  sampleVisualElevationInternal(p.lat, p.lng),
                );
                rwCollection.add({
                  position: Cesium.Cartesian3.fromDegrees(p.lng, p.lat, gVis + 3.8),
                  color: Cesium.Color.fromCssColorString(
                    papiStates[pi] === 'white' ? '#f8fafc' : '#ef4444',
                  ),
                  pixelSize: 10,
                  outlineColor: Cesium.Color.fromCssColorString('#060a12').withAlpha(0.9),
                  outlineWidth: 1.5,
                  disableDepthTestDistance: 5000,
                });
              }
            }
          }
        }
      }

      // 3D Runway Asphalt Tarmac, Shoulders, Piano-Key Thresholds, Aiming Blocks & Centerline Dashes
      const showRunwaySurfaces =
        appMode === 'pilot' ||
        (environment.runwayLightsEnabled !== false &&
          (solar.isNight ||
            solar.phaseLabel === 'Dusk' ||
            solar.phaseLabel === 'Sunset' ||
            solar.phaseLabel === 'Dawn' ||
            imageryMode === 'night' ||
            Boolean(active?.ifrRestricted)));
      const rwExag = Math.max(0.01, viewer.scene.verticalExaggeration || 1);
      const rwRefLat = active ? active.lat : camLat;
      const rwRefLng = active ? active.lng : camLng;
      const surfaceKey = showRunwaySurfaces
        ? `on|${rwExag.toFixed(2)}|${Math.round(rwRefLat * 4)},${Math.round(rwRefLng * 4)}`
        : 'off';

      if (surfaceKey !== lastRunwaySurfaceKeyRef.current) {
        lastRunwaySurfaceKeyRef.current = surfaceKey;
        for (const ent of runwaySurfaceEntitiesRef.current) {
          viewer.entities.remove(ent);
        }
        runwaySurfaceEntitiesRef.current = [];

        if (showRunwaySurfaces) {
          const createdSurfaces: Cesium.Entity[] = [];
          const shoulderColor = Cesium.Color.fromCssColorString('#334155').withAlpha(0.92);
          const asphaltColor = Cesium.Color.fromCssColorString('#111827').withAlpha(0.96);
          const paintWhite = Cesium.Color.fromCssColorString('#f8fafc').withAlpha(0.92);
          const distCond = new Cesium.DistanceDisplayCondition(0, 42_000);

          const toCornerPositions = (
            corners: ReadonlyArray<readonly [number, number]>,
            liftM: number,
            baseElevM: number,
          ) => {
            const flat: number[] = [];
            for (const [lng, lat] of corners) {
              const gVis = Math.max(
                baseElevM * rwExag,
                sampleVisualElevationInternal(lat, lng),
              );
              flat.push(lng, lat, gVis + liftM);
            }
            return Cesium.Cartesian3.fromDegreesArrayHeights(flat);
          };

          for (const ap of WORLD_AIRPORTS) {
            if (haversineMeters(rwRefLat, rwRefLng, ap.lat, ap.lng) > 220_000) {
              continue;
            }
            const geom = computeRunwaySurfaceGeometry(ap);
            const gCenter = Math.max(
              geom.elevationM * rwExag,
              sampleVisualElevationInternal(ap.lat, ap.lng),
            );
            const baseElevForSample = Math.max(geom.elevationM, gCenter / rwExag);

            createdSurfaces.push(
              viewer.entities.add({
                id: `runway-shoulder-${ap.icao}`,
                polygon: {
                  hierarchy: new Cesium.PolygonHierarchy(
                    toCornerPositions(geom.shoulder.corners, 1.0, baseElevForSample),
                  ),
                  perPositionHeight: true,
                  material: shoulderColor,
                  distanceDisplayCondition: distCond,
                },
              }),
            );
            createdSurfaces.push(
              viewer.entities.add({
                id: `runway-asphalt-${ap.icao}`,
                polygon: {
                  hierarchy: new Cesium.PolygonHierarchy(
                    toCornerPositions(geom.asphalt.corners, 1.45, baseElevForSample),
                  ),
                  perPositionHeight: true,
                  material: asphaltColor,
                  distanceDisplayCondition: distCond,
                },
              }),
            );
            for (let bi = 0; bi < geom.thresholdBars.length; bi++) {
              createdSurfaces.push(
                viewer.entities.add({
                  id: `runway-thresh-${ap.icao}-${bi}`,
                  polygon: {
                    hierarchy: new Cesium.PolygonHierarchy(
                      toCornerPositions(geom.thresholdBars[bi].corners, 1.85, baseElevForSample),
                    ),
                    perPositionHeight: true,
                    material: paintWhite,
                    distanceDisplayCondition: distCond,
                  },
                }),
              );
            }
            for (let ai = 0; ai < geom.aimingMarkers.length; ai++) {
              createdSurfaces.push(
                viewer.entities.add({
                  id: `runway-aim-${ap.icao}-${ai}`,
                  polygon: {
                    hierarchy: new Cesium.PolygonHierarchy(
                      toCornerPositions(geom.aimingMarkers[ai].corners, 1.85, baseElevForSample),
                    ),
                    perPositionHeight: true,
                    material: paintWhite,
                    distanceDisplayCondition: distCond,
                  },
                }),
              );
            }
            for (let ci = 0; ci < geom.centerlineSegments.length; ci++) {
              const [lng1, lat1, lng2, lat2] = geom.centerlineSegments[ci];
              const g1 = Math.max(baseElevForSample * rwExag, sampleVisualElevationInternal(lat1, lng1));
              const g2 = Math.max(baseElevForSample * rwExag, sampleVisualElevationInternal(lat2, lng2));
              createdSurfaces.push(
                viewer.entities.add({
                  id: `runway-cl-${ap.icao}-${ci}`,
                  polyline: {
                    positions: Cesium.Cartesian3.fromDegreesArrayHeights([
                      lng1,
                      lat1,
                      g1 + 2.0,
                      lng2,
                      lat2,
                      g2 + 2.0,
                    ]),
                    width: 2.5,
                    material: paintWhite,
                    distanceDisplayCondition: distCond,
                  },
                }),
              );
            }

            // Airport scenery: parallel taxiway, connector turnoffs, concrete apron, terminal, hangars, tower & beacon
            const scenery = computeAirportSceneryGeometry(ap);
            const taxiColor = Cesium.Color.fromCssColorString('#1e293b').withAlpha(0.94);
            const apronColor = Cesium.Color.fromCssColorString('#475569').withAlpha(0.92);
            const towerBeaconColor = Cesium.Color.fromCssColorString('#ef4444');
            const sceneryDistCond = new Cesium.DistanceDisplayCondition(0, 32_000);

            createdSurfaces.push(
              viewer.entities.add({
                id: `airport-taxiway-${ap.icao}`,
                polygon: {
                  hierarchy: new Cesium.PolygonHierarchy(
                    toCornerPositions(scenery.taxiway.corners, 1.15, baseElevForSample),
                  ),
                  perPositionHeight: true,
                  material: taxiColor,
                  distanceDisplayCondition: sceneryDistCond,
                },
              }),
            );
            for (let ti = 0; ti < scenery.connectors.length; ti++) {
              createdSurfaces.push(
                viewer.entities.add({
                  id: `airport-conn-${ap.icao}-${ti}`,
                  polygon: {
                    hierarchy: new Cesium.PolygonHierarchy(
                      toCornerPositions(scenery.connectors[ti].corners, 1.1, baseElevForSample),
                    ),
                    perPositionHeight: true,
                    material: taxiColor,
                    distanceDisplayCondition: sceneryDistCond,
                  },
                }),
              );
            }
            createdSurfaces.push(
              viewer.entities.add({
                id: `airport-apron-${ap.icao}`,
                polygon: {
                  hierarchy: new Cesium.PolygonHierarchy(
                    toCornerPositions(scenery.apron.corners, 1.05, baseElevForSample),
                  ),
                  perPositionHeight: true,
                  material: apronColor,
                  distanceDisplayCondition: sceneryDistCond,
                },
              }),
            );

            for (let bi = 0; bi < scenery.buildings.length; bi++) {
              const b = scenery.buildings[bi];
              const gB = Math.max(
                baseElevForSample * rwExag,
                sampleVisualElevationInternal(b.lat, b.lng),
              );
              const elevOffset = b.kind === 'tower-cab' ? 44 : 0;
              const centerAlt = gB + elevOffset + b.heightM * 0.5;
              const pos = Cesium.Cartesian3.fromDegrees(b.lng, b.lat, centerAlt);
              const hpr = new Cesium.HeadingPitchRoll(
                Cesium.Math.toRadians(b.headingDeg - 90),
                0,
                0,
              );
              const orientation = Cesium.Transforms.headingPitchRollQuaternion(pos, hpr);
              const bColor = Cesium.Color.fromCssColorString(b.colorHex).withAlpha(
                b.kind === 'tower-cab' ? 0.94 : 0.96,
              );
              createdSurfaces.push(
                viewer.entities.add({
                  id: `airport-bldg-${ap.icao}-${b.kind}-${bi}`,
                  position: pos,
                  orientation,
                  box: {
                    dimensions: new Cesium.Cartesian3(b.lengthM, b.widthM, b.heightM),
                    material: bColor,
                    outline: true,
                    outlineColor: Cesium.Color.fromCssColorString('#0f172a').withAlpha(0.55),
                    distanceDisplayCondition: sceneryDistCond,
                  },
                }),
              );
            }

            const gTower = Math.max(
              baseElevForSample * rwExag,
              sampleVisualElevationInternal(scenery.towerBeacon.lat, scenery.towerBeacon.lng),
            );
            createdSurfaces.push(
              viewer.entities.add({
                id: `airport-tower-beacon-${ap.icao}`,
                position: Cesium.Cartesian3.fromDegrees(
                  scenery.towerBeacon.lng,
                  scenery.towerBeacon.lat,
                  gTower + scenery.towerBeacon.heightOffsetM,
                ),
                point: {
                  pixelSize: 8,
                  color: towerBeaconColor,
                  outlineColor: Cesium.Color.fromCssColorString('#fee2e2').withAlpha(0.85),
                  outlineWidth: 1.5,
                  disableDepthTestDistance: 8000,
                  distanceDisplayCondition: sceneryDistCond,
                },
              }),
            );

            // 3D Runway lighting markers, PAPI glide-slope indicator boxes, ILS shelter/mast & taxiway guidance signs
            const fixtures = computeRunwayFixturesGeometry(ap);
            const fixtureBaseColor = Cesium.Color.fromCssColorString('#1e293b').withAlpha(0.95);
            const papiHousingColor = Cesium.Color.fromCssColorString('#0f172a').withAlpha(0.96);
            const shelterColor = Cesium.Color.fromCssColorString('#e2e8f0').withAlpha(0.96);
            const mastRedColor = Cesium.Color.fromCssColorString('#ef4444').withAlpha(0.96);
            const fixtureDistCond = new Cesium.DistanceDisplayCondition(0, 14_000);
            const approachBarDistCond = new Cesium.DistanceDisplayCondition(0, 18_000);
            const signDistCond = new Cesium.DistanceDisplayCondition(0, 1_800);
            const signUrlCache = new Map<string, string>();

            for (let fi = 0; fi < fixtures.edgeFixtures.length; fi++) {
              const fx = fixtures.edgeFixtures[fi];
              const gFx = Math.max(
                baseElevForSample * rwExag,
                sampleVisualElevationInternal(fx.lat, fx.lng),
              );
              const pos = Cesium.Cartesian3.fromDegrees(fx.lng, fx.lat, gFx + fx.heightM * 0.5);
              const hpr = new Cesium.HeadingPitchRoll(
                Cesium.Math.toRadians(fx.headingDeg - 90),
                0,
                0,
              );
              createdSurfaces.push(
                viewer.entities.add({
                  id: `rw-fx-post-${ap.icao}-${fi}`,
                  position: pos,
                  orientation: Cesium.Transforms.headingPitchRollQuaternion(pos, hpr),
                  box: {
                    dimensions: new Cesium.Cartesian3(fx.widthM, fx.widthM, fx.heightM),
                    material: fixtureBaseColor,
                    distanceDisplayCondition: fixtureDistCond,
                  },
                }),
              );
              createdSurfaces.push(
                viewer.entities.add({
                  id: `rw-fx-lamp-${ap.icao}-${fi}`,
                  position: Cesium.Cartesian3.fromDegrees(fx.lng, fx.lat, gFx + fx.heightM + 0.35),
                  box: {
                    dimensions: new Cesium.Cartesian3(
                      fx.widthM * 0.9,
                      fx.widthM * 0.9,
                      0.7,
                    ),
                    material: Cesium.Color.fromCssColorString(fx.colorHex),
                    distanceDisplayCondition: fixtureDistCond,
                  },
                }),
              );
            }

            // Elevated approach lighting crossbars leading into threshold
            for (let ai = 0; ai < fixtures.approachCrossbars.length; ai++) {
              const bar = fixtures.approachCrossbars[ai];
              const gBar = Math.max(
                baseElevForSample * rwExag,
                sampleVisualElevationInternal(bar.lat, bar.lng),
              );
              const pos = Cesium.Cartesian3.fromDegrees(bar.lng, bar.lat, gBar + bar.heightM);
              const hpr = new Cesium.HeadingPitchRoll(
                Cesium.Math.toRadians(bar.headingDeg - 90),
                0,
                0,
              );
              const q = Cesium.Transforms.headingPitchRollQuaternion(pos, hpr);
              createdSurfaces.push(
                viewer.entities.add({
                  id: `rw-app-bar-${ap.icao}-${ai}`,
                  position: pos,
                  orientation: q,
                  box: {
                    dimensions: new Cesium.Cartesian3(1.4, bar.widthM, 0.9),
                    material: Cesium.Color.fromCssColorString(bar.colorHex).withAlpha(0.95),
                    distanceDisplayCondition: approachBarDistCond,
                  },
                }),
              );
              createdSurfaces.push(
                viewer.entities.add({
                  id: `rw-app-mast-${ap.icao}-${ai}`,
                  position: Cesium.Cartesian3.fromDegrees(bar.lng, bar.lat, gBar + bar.heightM * 0.5),
                  box: {
                    dimensions: new Cesium.Cartesian3(0.8, 0.8, bar.heightM),
                    material: fixtureBaseColor,
                    distanceDisplayCondition: approachBarDistCond,
                  },
                }),
              );
            }

            // 4-Box PAPI / Glide Slope Indicator Housings
            for (const papi of fixtures.papiHousings) {
              const gPapi = Math.max(
                baseElevForSample * rwExag,
                sampleVisualElevationInternal(papi.lat, papi.lng),
              );
              const pos = Cesium.Cartesian3.fromDegrees(
                papi.lng,
                papi.lat,
                gPapi + papi.heightM * 0.5,
              );
              const hpr = new Cesium.HeadingPitchRoll(
                Cesium.Math.toRadians(papi.headingDeg - 90),
                0,
                0,
              );
              createdSurfaces.push(
                viewer.entities.add({
                  id: `rw-papi-box-${ap.icao}-${papi.index}`,
                  position: pos,
                  orientation: Cesium.Transforms.headingPitchRollQuaternion(pos, hpr),
                  box: {
                    dimensions: new Cesium.Cartesian3(papi.lengthM, papi.widthM, papi.heightM),
                    material: papiHousingColor,
                    outline: true,
                    outlineColor: Cesium.Color.fromCssColorString('#94a3b8').withAlpha(0.75),
                    distanceDisplayCondition: approachBarDistCond,
                  },
                }),
              );
            }

            // ILS Glide Slope Equipment Shelter & Antenna Mast
            const gs = fixtures.glideSlopeShelter;
            const gGs = Math.max(
              baseElevForSample * rwExag,
              sampleVisualElevationInternal(gs.lat, gs.lng),
            );
            const gsPos = Cesium.Cartesian3.fromDegrees(
              gs.lng,
              gs.lat,
              gGs + gs.shelterHeightM * 0.5,
            );
            const gsHpr = new Cesium.HeadingPitchRoll(
              Cesium.Math.toRadians(gs.headingDeg - 90),
              0,
              0,
            );
            createdSurfaces.push(
              viewer.entities.add({
                id: `rw-gs-shelter-${ap.icao}`,
                position: gsPos,
                orientation: Cesium.Transforms.headingPitchRollQuaternion(gsPos, gsHpr),
                box: {
                  dimensions: new Cesium.Cartesian3(
                    gs.shelterLengthM,
                    gs.shelterWidthM,
                    gs.shelterHeightM,
                  ),
                  material: shelterColor,
                  outline: true,
                  outlineColor: Cesium.Color.fromCssColorString('#334155').withAlpha(0.75),
                  distanceDisplayCondition: sceneryDistCond,
                },
              }),
            );
            createdSurfaces.push(
              viewer.entities.add({
                id: `rw-gs-mast-${ap.icao}`,
                position: Cesium.Cartesian3.fromDegrees(
                  gs.mastLng,
                  gs.mastLat,
                  gGs + gs.mastHeightM * 0.5,
                ),
                box: {
                  dimensions: new Cesium.Cartesian3(1.1, 1.1, gs.mastHeightM),
                  material: mastRedColor,
                  distanceDisplayCondition: sceneryDistCond,
                },
              }),
            );
            createdSurfaces.push(
              viewer.entities.add({
                id: `rw-gs-beacon-${ap.icao}`,
                position: Cesium.Cartesian3.fromDegrees(
                  gs.mastLng,
                  gs.mastLat,
                  gGs + gs.mastHeightM + 1.0,
                ),
                point: {
                  pixelSize: 6,
                  color: towerBeaconColor,
                  outlineColor: Cesium.Color.fromCssColorString('#fee2e2').withAlpha(0.85),
                  outlineWidth: 1,
                  disableDepthTestDistance: 6000,
                  distanceDisplayCondition: sceneryDistCond,
                },
              }),
            );

            // ICAO Taxiway Guidance Signs
            for (const sign of fixtures.taxiwaySigns) {
              const gSign = Math.max(
                baseElevForSample * rwExag,
                sampleVisualElevationInternal(sign.lat, sign.lng),
              );
              const cacheKey = `${sign.kind}:${sign.label}`;
              let signUrl = signUrlCache.get(cacheKey);
              if (!signUrl) {
                signUrl = createTaxiwaySignSvgDataUrl(sign.label, sign.kind);
                signUrlCache.set(cacheKey, signUrl);
              }
              createdSurfaces.push(
                viewer.entities.add({
                  id: `twy-sign-post-${ap.icao}-${sign.id}`,
                  position: Cesium.Cartesian3.fromDegrees(
                    sign.lng,
                    sign.lat,
                    gSign + sign.heightOffsetM * 0.5,
                  ),
                  box: {
                    dimensions: new Cesium.Cartesian3(0.6, 0.6, sign.heightOffsetM),
                    material: fixtureBaseColor,
                    distanceDisplayCondition: signDistCond,
                  },
                }),
              );
              createdSurfaces.push(
                viewer.entities.add({
                  id: `twy-sign-panel-${ap.icao}-${sign.id}`,
                  position: Cesium.Cartesian3.fromDegrees(
                    sign.lng,
                    sign.lat,
                    gSign + sign.heightOffsetM + 1.2,
                  ),
                  billboard: {
                    image: signUrl,
                    width: sign.label.length > 8 ? 38 : 26,
                    height: 11,
                    verticalOrigin: Cesium.VerticalOrigin.CENTER,
                    scaleByDistance: new Cesium.NearFarScalar(80, 1.15, 1600, 0.48),
                    distanceDisplayCondition: signDistCond,
                  },
                }),
              );
            }
          }
          runwaySurfaceEntitiesRef.current = createdSurfaces;
        }
      }

      viewer.scene.requestRender();
    }, [
      environment.timeOfDayHours,
      environment.realtimeSun,
      environment.weather,
      environment.hazeDensity,
      environment.shadowIntensity,
      environment.showCorridors,
      environment.volumetricCloudsEnabled,
      environment.runwayLightsEnabled,
      environment.imageryFilter,
      imageryMode,
      appMode,
      selectedVehicleId,
      terrainExaggeration,
    ]);

    // Sync live 3D vehicle entities, trails, altitude drop-lines, and camera follow / pilot lock
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;

      // sampleVisualElevationInternal already returns rendered exaggerated terrain height,
      // and enableVerticalExaggeration=false on ModelGraphics prevents double-exaggerating 3D models.
      const exag = Math.max(0.01, viewer.scene.verticalExaggeration || 1);
      const exagChanged = Math.abs(trailExagRef.current - exag) > 0.001;
      trailExagRef.current = exag;

      const visualGroundAt = (lat: number, lng: number): number =>
        sampleVisualElevationInternal(lat, lng);

      const visualAltitudeFor = (v: TrackedVehicle): number => {
        const gVis = visualGroundAt(v.lat, v.lng);
        return computeVisualVehicleAltM(v.type, v.altitudeM, gVis, exag);
      };

      const active = vehicles.find((v) => v.id === selectedVehicleId);
      const syncTick = (pilotSyncTickRef.current = (pilotSyncTickRef.current + 1) % 4);
      const syncContextKey = `${appMode}|${selectedVehicleId}|${environment.unitSystem}|${environment.pilotCameraView}|${environment.showVehicleLabels ? 1 : 0}|${exag.toFixed(3)}|${isSoftwareGlRef.current ? 1 : 0}`;
      const contextChanged = syncContextKey !== lastSyncContextKeyRef.current;
      lastSyncContextKeyRef.current = syncContextKey;

      for (const v of vehicles) {
        const isSelected = v.id === selectedVehicleId;
        let entity = vehicleEntitiesRef.current.get(v.id);
        const prevSelected = vehicleSelectionStateRef.current.get(v.id);
        const prevLivery = vehicleLiveryRef.current.get(v.id);

        // O(1) fast-path skip for background vehicles whose state object was preserved intact
        if (entity && !contextChanged && lastSyncedVehicleObjRef.current.get(v.id) === v) {
          continue;
        }
        lastSyncedVehicleObjRef.current.set(v.id, v);

        // In Pilot Mode, distant out-of-region traffic (>240km) only needs 1-in-4 sync cadence
        if (
          entity &&
          appMode === 'pilot' &&
          !isSelected &&
          active &&
          syncTick !== 0 &&
          prevSelected === isSelected
        ) {
          const approxDistDeg = Math.abs(v.lat - active.lat) + Math.abs(v.lng - active.lng);
          if (approxDistDeg > 2.4) {
            continue;
          }
        }

        const visAlt = visualAltitudeFor(v);
        const pos = Cesium.Cartesian3.fromDegrees(
          v.lng,
          v.lat,
          visAlt,
          undefined,
          vehiclePosScratchRef.current,
        );
        const rotationRad = -Cesium.Math.toRadians(v.headingDeg);
        const bankRad = Cesium.Math.toRadians(v.type === 'bike' ? v.leanDeg : v.rollDeg);
        const hpr = vehicleHprScratchRef.current;
        hpr.heading = Cesium.Math.toRadians(v.headingDeg - 90);
        hpr.pitch = -Cesium.Math.toRadians(v.pitchDeg);
        hpr.roll = bankRad;
        const orientation = Cesium.Transforms.headingPitchRollQuaternion(
          pos,
          hpr,
          undefined,
          undefined,
          vehicleQuatScratchRef.current,
        );
        const floatingLabelText = formatVehicleFloatingLabel(v, environment.unitSystem);
        const hideOwnInCockpit =
          appMode === 'pilot' &&
          isSelected &&
          (environment.pilotCameraView === 'cockpit' ||
            (environment.pilotCameraView === 'road' &&
              (v.type === 'car' || v.type === 'bike')));
        const showFloatingLabel =
          environment.showVehicleLabels && !(appMode === 'pilot' && isSelected);
        const modelScale =
          v.type === 'aeroplane'
            ? 4.2
            : v.type === 'fighter'
              ? 4.4
              : v.type === 'balloon'
                ? 4.5
                : v.type === 'helicopter'
                  ? 4.2
                  : v.type === 'boat'
                    ? 4.0
                    : v.type === 'car'
                      ? 3.8
                      : 4.0;
        const desiredMinPx = isSelected
          ? appMode === 'pilot'
            ? environment.pilotCameraView === 'showcase'
              ? 185
              : 110
            : 56
          : 38;

        const activeColor = v.liveryColor || v.color;
        const activeFinish = v.paintFinish ?? 'gloss';
        const liveryKey = `${activeColor}:${activeFinish}`;
        if (!entity) {
          const iconUri = createVehicleIconSvg(v.type, activeColor, isSelected);
          const modelUri = getVehicleModelUri(v.type, activeColor, activeFinish);
          entity = viewer.entities.add({
            id: `vehicle-${v.id}`,
            name: v.name,
            position: Cesium.Cartesian3.clone(pos),
            orientation: Cesium.Quaternion.clone(orientation),
            model: {
              uri: modelUri,
              scale: modelScale,
              minimumPixelSize: desiredMinPx,
              maximumScale: 240,
              enableVerticalExaggeration: false,
              runAnimations: false,
              incrementallyLoadTextures: false,
              shadows:
                !isSoftwareGlRef.current && isSelected
                  ? Cesium.ShadowMode.ENABLED
                  : Cesium.ShadowMode.DISABLED,
              imageBasedLightingFactor: new Cesium.Cartesian2(1.0, 0.8),
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 140000),
              show: !hideOwnInCockpit,
            },
            billboard: {
              image: iconUri,
              width: isSelected ? 36 : 28,
              height: isSelected ? 36 : 28,
              rotation: rotationRad,
              alignedAxis: Cesium.Cartesian3.UNIT_Z,
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(
                140000,
                Number.POSITIVE_INFINITY,
              ),
              show: !hideOwnInCockpit,
            },
            label: {
              text: floatingLabelText,
              font: '600 11px "JetBrains Mono", monospace',
              fillColor: Cesium.Color.fromCssColorString(isSelected ? activeColor : '#f8fafc'),
              outlineColor: Cesium.Color.fromCssColorString('#060a12'),
              outlineWidth: 3,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
              showBackground: true,
              backgroundColor: Cesium.Color.fromCssColorString('#090d14').withAlpha(
                isSelected ? 0.88 : 0.74,
              ),
              backgroundPadding: new Cesium.Cartesian2(7, 4),
              pixelOffset: new Cesium.Cartesian2(0, -34),
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 140000),
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
              show: showFloatingLabel,
            },
          });
          vehicleEntitiesRef.current.set(v.id, entity);
          vehicleEntityMetaRef.current.set(v.id, {
            hideOwnInCockpit,
            labelText: floatingLabelText,
            showLabel: showFloatingLabel,
          });
          vehicleSelectionStateRef.current.set(v.id, isSelected);
          vehicleLiveryRef.current.set(v.id, liveryKey);
          modelMinPxRef.current.set(v.id, desiredMinPx);
        } else {
          const prevMeta = vehicleEntityMetaRef.current.get(v.id);
          const syncedByPilotLoop =
            appMode === 'pilot' &&
            isSelected &&
            smoothVehiclePoseRef.current?.vehicleId === v.id;
          if (!syncedByPilotLoop) {
            if (entity.position instanceof Cesium.ConstantPositionProperty) {
              entity.position.setValue(pos);
            } else {
              entity.position = new Cesium.ConstantPositionProperty(Cesium.Cartesian3.clone(pos));
            }
            if (entity.orientation instanceof Cesium.ConstantProperty) {
              entity.orientation.setValue(orientation);
            } else {
              entity.orientation = new Cesium.ConstantProperty(
                Cesium.Quaternion.clone(orientation),
              );
            }
          }
          if (entity.model) {
            if (!prevMeta || prevMeta.hideOwnInCockpit !== hideOwnInCockpit) {
              if (entity.model.show instanceof Cesium.ConstantProperty) {
                entity.model.show.setValue(!hideOwnInCockpit);
              } else {
                entity.model.show = new Cesium.ConstantProperty(!hideOwnInCockpit);
              }
            }
            if (prevLivery !== liveryKey) {
              const nextUri = getVehicleModelUri(v.type, activeColor, activeFinish);
              if (entity.model.uri instanceof Cesium.ConstantProperty) {
                entity.model.uri.setValue(nextUri);
              } else {
                entity.model.uri = new Cesium.ConstantProperty(nextUri);
              }
              vehicleLiveryRef.current.set(v.id, liveryKey);
            }
            if (modelMinPxRef.current.get(v.id) !== desiredMinPx) {
              if (entity.model.minimumPixelSize instanceof Cesium.ConstantProperty) {
                entity.model.minimumPixelSize.setValue(desiredMinPx);
              } else {
                entity.model.minimumPixelSize = new Cesium.ConstantProperty(desiredMinPx);
              }
              modelMinPxRef.current.set(v.id, desiredMinPx);
            }
          }
          if (entity.billboard) {
            if (prevSelected !== isSelected || prevLivery !== liveryKey) {
              const iconUri = createVehicleIconSvg(v.type, activeColor, isSelected);
              if (entity.billboard.image instanceof Cesium.ConstantProperty) {
                entity.billboard.image.setValue(iconUri);
              } else {
                entity.billboard.image = new Cesium.ConstantProperty(iconUri);
              }
              const sz = isSelected ? 36 : 28;
              if (entity.billboard.width instanceof Cesium.ConstantProperty) {
                entity.billboard.width.setValue(sz);
              } else {
                entity.billboard.width = new Cesium.ConstantProperty(sz);
              }
              if (entity.billboard.height instanceof Cesium.ConstantProperty) {
                entity.billboard.height.setValue(sz);
              } else {
                entity.billboard.height = new Cesium.ConstantProperty(sz);
              }
            }
            if (!syncedByPilotLoop) {
              if (entity.billboard.rotation instanceof Cesium.ConstantProperty) {
                entity.billboard.rotation.setValue(rotationRad);
              } else {
                entity.billboard.rotation = new Cesium.ConstantProperty(rotationRad);
              }
            }
            if (!prevMeta || prevMeta.hideOwnInCockpit !== hideOwnInCockpit) {
              if (entity.billboard.show instanceof Cesium.ConstantProperty) {
                entity.billboard.show.setValue(!hideOwnInCockpit);
              } else {
                entity.billboard.show = new Cesium.ConstantProperty(!hideOwnInCockpit);
              }
            }
          }
          if (prevSelected !== isSelected) {
            vehicleSelectionStateRef.current.set(v.id, isSelected);
          }
          if (entity.label) {
            // Update non-selected background vehicle text on 1-of-4 sync ticks to prevent constant label-atlas uploads
            const allowLabelTextUpdate = isSelected || syncTick === 0 || prevSelected !== isSelected;
            if (
              allowLabelTextUpdate &&
              (!prevMeta || prevMeta.labelText !== floatingLabelText)
            ) {
              if (entity.label.text instanceof Cesium.ConstantProperty) {
                entity.label.text.setValue(floatingLabelText);
              } else {
                entity.label.text = new Cesium.ConstantProperty(floatingLabelText);
              }
            }
            if (!prevMeta || prevMeta.showLabel !== showFloatingLabel) {
              if (entity.label.show instanceof Cesium.ConstantProperty) {
                entity.label.show.setValue(showFloatingLabel);
              } else {
                entity.label.show = new Cesium.ConstantProperty(showFloatingLabel);
              }
            }
            if (prevSelected !== isSelected || prevLivery !== liveryKey) {
              const nextFill = Cesium.Color.fromCssColorString(isSelected ? activeColor : '#f8fafc');
              const nextBg = Cesium.Color.fromCssColorString('#090d14').withAlpha(
                isSelected ? 0.88 : 0.74,
              );
              if (entity.label.fillColor instanceof Cesium.ConstantProperty) {
                entity.label.fillColor.setValue(nextFill);
              } else {
                entity.label.fillColor = new Cesium.ConstantProperty(nextFill);
              }
              if (entity.label.backgroundColor instanceof Cesium.ConstantProperty) {
                entity.label.backgroundColor.setValue(nextBg);
              } else {
                entity.label.backgroundColor = new Cesium.ConstantProperty(nextBg);
              }
            }
          }
          vehicleEntityMetaRef.current.set(v.id, {
            hideOwnInCockpit,
            labelText:
              isSelected || syncTick === 0 || prevSelected !== isSelected
                ? floatingLabelText
                : (prevMeta?.labelText ?? floatingLabelText),
            showLabel: showFloatingLabel,
          });
        }
      }

      // GPU-accelerated glowing breadcrumb + fading altitude ribbon trails replace per-entity polylines
      if (trailEntitiesRef.current.size > 0) {
        for (const ent of trailEntitiesRef.current.values()) {
          viewer.entities.remove(ent);
        }
        trailEntitiesRef.current.clear();
        trailLengthRef.current.clear();
      }
      if (appMode !== 'pilot' || !smoothVehiclePoseRef.current) {
        syncVehicleTrailPrimitive(viewer);
      }

      if (
        active &&
        appMode === 'explore' &&
        (active.type === 'aeroplane' ||
          active.type === 'fighter' ||
          active.type === 'helicopter' ||
          active.type === 'balloon')
      ) {
        const groundVisAlt = visualGroundAt(active.lat, active.lng);
        const activeVisAlt = visualAltitudeFor(active);
        const dropPositions = Cesium.Cartesian3.fromDegreesArrayHeights([
          active.lng,
          active.lat,
          groundVisAlt,
          active.lng,
          active.lat,
          activeVisAlt,
        ]);
        if (!selectedDropLineRef.current) {
          selectedDropLineRef.current = viewer.entities.add({
            id: 'selected-altitude-drop',
            polyline: {
              positions: dropPositions,
              width: 1.5,
              material: Cesium.Color.fromCssColorString(active.color).withAlpha(0.5),
            },
          });
        } else if (selectedDropLineRef.current.polyline) {
          selectedDropLineRef.current.show = true;
          if (selectedDropLineRef.current.polyline.positions instanceof Cesium.ConstantProperty) {
            selectedDropLineRef.current.polyline.positions.setValue(dropPositions);
          } else {
            selectedDropLineRef.current.polyline.positions = new Cesium.ConstantProperty(
              dropPositions,
            );
          }
        }
      } else if (selectedDropLineRef.current) {
        selectedDropLineRef.current.show = false;
      }

      // Dynamic Volumetric Searchlight / Landing Light Beam & Ground Spot
      const searchlightOn =
        active &&
        appMode === 'pilot' &&
        (environment.searchlightEnabled === true ||
          (environment.searchlightEnabled !== false &&
            (active.aglM < 500 || active.type === 'car' || active.type === 'bike')));
      if (searchlightOn && active) {
        const solarNow = computeSolarLighting(environment.timeOfDayHours);
        const beamStyle = computeLandingBeamStyle({
          isGroundVehicle: active.type === 'car' || active.type === 'bike',
          isNight: solarNow.isNight,
          phaseLabel: solarNow.phaseLabel,
          ifrRestricted: Boolean(active.ifrRestricted),
          aglM: active.aglM,
          reverserActive: Boolean(active.reverserActive),
        });
        const beamAlpha = beamStyle.alpha;
        const prevBeam = lastBeamPoseRef.current;
        const beamMoved =
          !prevBeam ||
          Math.abs(prevBeam.lat - active.lat) > 0.00004 ||
          Math.abs(prevBeam.lng - active.lng) > 0.00004 ||
          Math.abs(prevBeam.hdg - active.headingDeg) > 1.8 ||
          Math.abs(prevBeam.agl - active.aglM) > 3.0 ||
          Math.abs(prevBeam.alpha - beamAlpha) > 0.02;

        if (beamMoved || !landingBeamEntityRef.current) {
          const alphaChanged = !prevBeam || Math.abs(prevBeam.alpha - beamAlpha) > 0.02;
          lastBeamPoseRef.current = {
            lat: active.lat,
            lng: active.lng,
            hdg: active.headingDeg,
            agl: active.aglM,
            alpha: beamAlpha,
          };
          const hdgRad = Cesium.Math.toRadians(active.headingDeg);
          const activeVisAlt = visualAltitudeFor(active);
          const metersPerDegLat = 111320;
          const metersPerDegLng = Math.max(1e-5, 111320 * Math.cos((active.lat * Math.PI) / 180));
          const reachM = beamStyle.reachM;
          const spreadM = beamStyle.spreadM;

          const tipLat = active.lat + (Math.cos(hdgRad) * reachM) / metersPerDegLat;
          const tipLng = active.lng + (Math.sin(hdgRad) * reachM) / metersPerDegLng;
          const leftRad = hdgRad - Math.PI / 2;
          const rightRad = hdgRad + Math.PI / 2;
          const pLeftLat = tipLat + (Math.cos(leftRad) * spreadM) / metersPerDegLat;
          const pLeftLng = tipLng + (Math.sin(leftRad) * spreadM) / metersPerDegLng;
          const pRightLat = tipLat + (Math.cos(rightRad) * spreadM) / metersPerDegLat;
          const pRightLng = tipLng + (Math.sin(rightRad) * spreadM) / metersPerDegLng;
          const tipBaseGroundVis = visualGroundAt(tipLat, tipLng);
          const tipGroundVis = tipBaseGroundVis + 1.8;

          const beamPositions = Cesium.Cartesian3.fromDegreesArrayHeights([
            active.lng,
            active.lat,
            activeVisAlt - 0.4,
            pLeftLng,
            pLeftLat,
            tipGroundVis,
            pRightLng,
            pRightLat,
            tipGroundVis,
          ]);

          if (!landingBeamEntityRef.current) {
            const beamColor = Cesium.Color.fromCssColorString(beamStyle.colorHex).withAlpha(beamAlpha);
            landingBeamEntityRef.current = viewer.entities.add({
              id: 'pilot-landing-light-beam',
              polygon: {
                hierarchy: new Cesium.PolygonHierarchy(beamPositions),
                perPositionHeight: true,
                material: beamColor,
              },
            });
          } else if (landingBeamEntityRef.current.polygon) {
            landingBeamEntityRef.current.show = true;
            const beamHier = new Cesium.PolygonHierarchy(beamPositions);
            if (landingBeamEntityRef.current.polygon.hierarchy instanceof Cesium.ConstantProperty) {
              landingBeamEntityRef.current.polygon.hierarchy.setValue(beamHier);
            } else {
              landingBeamEntityRef.current.polygon.hierarchy = new Cesium.ConstantProperty(beamHier);
            }
            if (alphaChanged) {
              const beamColor = Cesium.Color.fromCssColorString(beamStyle.colorHex).withAlpha(beamAlpha);
              if (
                landingBeamEntityRef.current.polygon.material instanceof Cesium.ColorMaterialProperty &&
                landingBeamEntityRef.current.polygon.material.color instanceof Cesium.ConstantProperty
              ) {
                landingBeamEntityRef.current.polygon.material.color.setValue(beamColor);
              } else {
                landingBeamEntityRef.current.polygon.material = new Cesium.ColorMaterialProperty(beamColor);
              }
            }
          }

          // Illuminated ground pool ahead of nose (reuses center ground sample to avoid 13 DEM queries/tick)
          const poolSegments = isSoftwareGlRef.current ? 8 : 10;
          const poolRadius = spreadM * 0.72;
          const poolCoords: number[] = [];
          const poolElev = tipBaseGroundVis + 1.5;
          for (let i = 0; i < poolSegments; i++) {
            const th = (i / poolSegments) * Math.PI * 2;
            const ptLat = tipLat + (Math.cos(th) * poolRadius) / metersPerDegLat;
            const ptLng = tipLng + (Math.sin(th) * poolRadius) / metersPerDegLng;
            const ptAlt =
              active.aglM < 60 && i % 2 === 0 ? visualGroundAt(ptLat, ptLng) + 1.5 : poolElev;
            poolCoords.push(ptLng, ptLat, ptAlt);
          }
          const poolPos = Cesium.Cartesian3.fromDegreesArrayHeights(poolCoords);
          if (!landingPoolEntityRef.current) {
            const poolColor = Cesium.Color.fromCssColorString('#fde68a').withAlpha(beamAlpha * 0.85);
            landingPoolEntityRef.current = viewer.entities.add({
              id: 'pilot-landing-light-pool',
              polygon: {
                hierarchy: new Cesium.PolygonHierarchy(poolPos),
                perPositionHeight: true,
                material: poolColor,
              },
            });
          } else if (landingPoolEntityRef.current.polygon) {
            landingPoolEntityRef.current.show = true;
            const poolHier = new Cesium.PolygonHierarchy(poolPos);
            if (landingPoolEntityRef.current.polygon.hierarchy instanceof Cesium.ConstantProperty) {
              landingPoolEntityRef.current.polygon.hierarchy.setValue(poolHier);
            } else {
              landingPoolEntityRef.current.polygon.hierarchy = new Cesium.ConstantProperty(poolHier);
            }
            if (alphaChanged) {
              const poolColor = Cesium.Color.fromCssColorString('#fde68a').withAlpha(beamAlpha * 0.85);
              if (
                landingPoolEntityRef.current.polygon.material instanceof Cesium.ColorMaterialProperty &&
                landingPoolEntityRef.current.polygon.material.color instanceof Cesium.ConstantProperty
              ) {
                landingPoolEntityRef.current.polygon.material.color.setValue(poolColor);
              } else {
                landingPoolEntityRef.current.polygon.material = new Cesium.ColorMaterialProperty(poolColor);
              }
            }
          }
        } else if (landingBeamEntityRef.current) {
          landingBeamEntityRef.current.show = true;
          if (landingPoolEntityRef.current) landingPoolEntityRef.current.show = true;
        }
      } else {
        if (landingBeamEntityRef.current) landingBeamEntityRef.current.show = false;
        if (landingPoolEntityRef.current) landingPoolEntityRef.current.show = false;
      }

      // 3D ILS Approach Corridor Hoops via PolylineCollection (zero async rebuild lag, smooth pulsating dual-ring glow)
      const approachExag = Math.max(0.01, viewer.scene.verticalExaggeration || 1);
      const ilsApproach =
        active && appMode === 'pilot'
          ? isStabilizedIlsApproach(active, WORLD_AIRPORTS, 14_000)
          : null;
      const isLowVisApproach =
        environment.weather === 'rain' ||
        environment.weather === 'storm' ||
        environment.weather === 'snow' ||
        environment.hazeDensity >= 0.45 ||
        environment.timeOfDayHours < 6.5 ||
        environment.timeOfDayHours > 18.5 ||
        Boolean(active?.ifrRestricted);
      const pulseTimeSec =
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
      let activeHoopIdx = -1;
      if (ilsApproach?.active && ilsApproach.airport && active) {
        let hoopCol = approachHoopsColRef.current;
        if (!hoopCol) {
          hoopCol = new Cesium.PolylineCollection();
          viewer.scene.primitives.add(hoopCol);
          approachHoopsColRef.current = hoopCol;
        }
        const spacingM = ilsApproach.airport.lengthM < 1000 ? 520 : 750;
        const hoops = computeApproachCorridorHoops(
          ilsApproach.airport,
          5,
          spacingM,
          ilsApproach.airport.glideSlopeDeg ?? 3,
        );
        const nextIdx = hoops.findIndex(
          (h) => h.distanceM <= ilsApproach.distanceToThresholdM + 120,
        );
        activeHoopIdx = nextIdx === -1 ? hoops.length - 1 : nextIdx;
        const hoopKey = `${ilsApproach.airport.icao}|${ilsApproach.runwayEnd}|${activeHoopIdx}|${approachExag.toFixed(2)}`;
        if (hoopKey !== lastApproachHoopsKeyRef.current) {
          lastApproachHoopsKeyRef.current = hoopKey;
          hoopCol.removeAll();
          const createdMeta: typeof approachHoopsMetaRef.current = [];
          const metersPerDegLat = 111_320;
          for (const h of hoops) {
            const isNext = h.index === activeHoopIdx;
            const isPassed = h.index < activeHoopIdx;
            const colorHex = isNext ? '#22d3ee' : isPassed ? '#34d399' : '#10b981';
            const baseColor = Cesium.Color.fromCssColorString(colorHex);
            const pulse = computeHoopPulseGlow(
              pulseTimeSec,
              h.index,
              isNext,
              isPassed,
              isLowVisApproach,
            );
            const metersPerDegLng = Math.max(
              1e-4,
              metersPerDegLat * Math.cos((h.lat * Math.PI) / 180),
            );
            const rightRad = Cesium.Math.toRadians((h.headingDeg + 90) % 360);
            const rightE = Math.sin(rightRad);
            const rightN = Math.cos(rightRad);
            const centerGroundVis = Math.max(
              ilsApproach.airport.elevationM * approachExag,
              sampleVisualElevationInternal(h.lat, h.lng),
            );
            const centerAltVis = Math.max(h.altM * approachExag, centerGroundVis + h.radiusM * 0.55);
            const segs = 28;
            const ringCoords: number[] = [];
            for (let s = 0; s <= segs; s++) {
              const theta = (s / segs) * Math.PI * 2;
              const latOffM = Math.cos(theta) * h.radiusM * rightN;
              const lngOffM = Math.cos(theta) * h.radiusM * rightE;
              const altOffM = Math.sin(theta) * h.radiusM * 0.72;
              ringCoords.push(
                h.lng + lngOffM / metersPerDegLng,
                h.lat + latOffM / metersPerDegLat,
                centerAltVis + altOffM,
              );
            }
            const ringPositions = Cesium.Cartesian3.fromDegreesArrayHeights(ringCoords);
            const haloWidth = pulse.widthPx * (isLowVisApproach ? 2.9 : 2.3);
            const haloAlpha = pulse.alpha * (isLowVisApproach ? 0.38 : 0.24);
            const halo = hoopCol.add({
              positions: ringPositions,
              width: haloWidth,
              material: Cesium.Material.fromType('Color', {
                color: baseColor.withAlpha(haloAlpha),
              }),
            });
            const core = hoopCol.add({
              positions: ringPositions,
              width: pulse.widthPx,
              material: Cesium.Material.fromType('Color', {
                color: baseColor.withAlpha(pulse.alpha),
              }),
            });
            createdMeta.push({
              core,
              halo,
              hoopIndex: h.index,
              isNext,
              isPassed,
              baseColor,
            });
          }
          approachHoopsMetaRef.current = createdMeta;
        } else {
          // Synchronous zero-allocation GPU uniform pulse wave update
          for (const meta of approachHoopsMetaRef.current) {
            const pulse = computeHoopPulseGlow(
              pulseTimeSec,
              meta.hoopIndex,
              meta.isNext,
              meta.isPassed,
              isLowVisApproach,
            );
            meta.core.width = pulse.widthPx;
            meta.core.material.uniforms.color = meta.baseColor.withAlpha(pulse.alpha);
            meta.halo.width = pulse.widthPx * (isLowVisApproach ? 2.9 : 2.3);
            meta.halo.material.uniforms.color = meta.baseColor.withAlpha(
              pulse.alpha * (isLowVisApproach ? 0.38 : 0.24),
            );
          }
        }
      } else if (approachHoopsColRef.current && approachHoopsColRef.current.length > 0) {
        approachHoopsColRef.current.removeAll();
        approachHoopsMetaRef.current = [];
        lastApproachHoopsKeyRef.current = '';
      }

      // Sequenced Flashing ALSF-2 "Rabbit" Approach Lead-In Strobes
      const rabbitAirport =
        ilsApproach?.active && ilsApproach.airport
          ? ilsApproach.airport
          : active && appMode === 'pilot'
            ? WORLD_AIRPORTS.find((ap) => haversineMeters(active.lat, active.lng, ap.lat, ap.lng) < 22_000) ?? null
            : null;
      const rabbitEnd =
        ilsApproach?.active && ilsApproach.airport
          ? ilsApproach.runwayEnd
          : 'primary';
      if (rabbitAirport && appMode === 'pilot') {
        let rCol = rabbitStrobesColRef.current;
        if (!rCol) {
          rCol = new Cesium.PointPrimitiveCollection();
          viewer.scene.primitives.add(rCol);
          rabbitStrobesColRef.current = rCol;
        }
        const rKey = `${rabbitAirport.icao}|${rabbitEnd}|${approachExag.toFixed(2)}`;
        if (rKey !== lastRabbitKeyRef.current) {
          lastRabbitKeyRef.current = rKey;
          rCol.removeAll();
          const strobePts = computeRabbitStrobeLights(rabbitAirport, rabbitEnd);
          rabbitStrobesMetaRef.current = strobePts.map((pt) => {
            const gVis = Math.max(
              pt.elevM * approachExag,
              sampleVisualElevationInternal(pt.lat, pt.lng),
            );
            const pulse = computeRabbitStrobeBrightness(
              pt.index,
              strobePts.length,
              pulseTimeSec,
              isLowVisApproach,
            );
            const point = rCol!.add({
              position: Cesium.Cartesian3.fromDegrees(pt.lng, pt.lat, gVis + 4.2),
              color: Cesium.Color.fromCssColorString(pulse.isPeak ? '#ffffff' : '#bae6fd').withAlpha(
                pulse.alpha,
              ),
              pixelSize: pulse.pixelSize,
              outlineColor: Cesium.Color.fromCssColorString('#38bdf8').withAlpha(pulse.alpha * 0.65),
              outlineWidth: pulse.isPeak ? 2 : 1,
              disableDepthTestDistance: 8000,
            });
            return { point, index: pt.index };
          });
        } else {
          const total = rabbitStrobesMetaRef.current.length;
          for (const item of rabbitStrobesMetaRef.current) {
            const pulse = computeRabbitStrobeBrightness(
              item.index,
              total,
              pulseTimeSec,
              isLowVisApproach,
            );
            item.point.color = Cesium.Color.fromCssColorString(
              pulse.isPeak ? '#ffffff' : '#bae6fd',
            ).withAlpha(pulse.alpha);
            item.point.pixelSize = pulse.pixelSize;
            item.point.outlineWidth = pulse.isPeak ? 2 : 1;
          }
        }
      } else if (rabbitStrobesColRef.current && rabbitStrobesColRef.current.length > 0) {
        rabbitStrobesColRef.current.removeAll();
        rabbitStrobesMetaRef.current = [];
        lastRabbitKeyRef.current = '';
      }

      // Personal-Best Saved Approach 3D Ghost Path Overlay (Replay + Active Approach)
      const ghostSamples = ghostApproachSamplesRef.current;
      const ghostSample = ghostApproachSampleRef.current;
      if (ghostSamples && ghostSamples.length >= 2) {
        const gKey = `${ghostSamples.length}|${ghostSamples[0].tSec.toFixed(1)}|${ghostSamples[ghostSamples.length - 1].lat.toFixed(4)}|${approachExag.toFixed(2)}`;
        if (gKey !== lastBestGhostKeyRef.current || !bestGhostTrailEntityRef.current) {
          lastBestGhostKeyRef.current = gKey;
          const flat: number[] = [];
          for (const gs of ghostSamples) {
            const gVis = Math.max(
              gs.altitudeM * approachExag,
              sampleVisualElevationInternal(gs.lat, gs.lng) + 5,
            );
            flat.push(gs.lng, gs.lat, gVis);
          }
          const positions = Cesium.Cartesian3.fromDegreesArrayHeights(flat);
          if (!bestGhostTrailEntityRef.current) {
            bestGhostTrailEntityRef.current = viewer.entities.add({
              id: 'best-approach-ghost-trail',
              name: 'Best Approach Ghost Path',
              polyline: {
                positions,
                width: 4,
                material: new Cesium.PolylineGlowMaterialProperty({
                  glowPower: 0.28,
                  color: Cesium.Color.fromCssColorString('#fbbf24').withAlpha(0.72),
                }),
              },
            });
          } else if (bestGhostTrailEntityRef.current.polyline) {
            bestGhostTrailEntityRef.current.show = true;
            bestGhostTrailEntityRef.current.polyline.positions = new Cesium.ConstantProperty(positions);
          }
        } else if (bestGhostTrailEntityRef.current) {
          bestGhostTrailEntityRef.current.show = true;
        }

        if (ghostSample) {
          const gmAlt = Math.max(
            ghostSample.altitudeM * approachExag,
            sampleVisualElevationInternal(ghostSample.lat, ghostSample.lng) + 5,
          );
          const gmPos = Cesium.Cartesian3.fromDegrees(ghostSample.lng, ghostSample.lat, gmAlt);
          const gmHpr = new Cesium.HeadingPitchRoll(
            Cesium.Math.toRadians(ghostSample.headingDeg - 90),
            -Cesium.Math.toRadians(ghostSample.pitchDeg),
            Cesium.Math.toRadians(ghostSample.rollDeg),
          );
          const gmOrient = Cesium.Transforms.headingPitchRollQuaternion(gmPos, gmHpr);
          if (!bestGhostMarkerRef.current) {
            bestGhostMarkerRef.current = viewer.entities.add({
              id: 'best-approach-ghost-marker',
              name: 'Personal Best Ghost',
              position: gmPos,
              orientation: gmOrient,
              model: {
                uri: getVehicleModelUri('aeroplane', '#fbbf24'),
                scale: 4.1,
                minimumPixelSize: 72,
                maximumScale: 190,
                color: Cesium.Color.fromCssColorString('#fbbf24').withAlpha(0.48),
                colorBlendMode: Cesium.ColorBlendMode.MIX,
                colorBlendAmount: 0.65,
                enableVerticalExaggeration: false,
              },
            });
          } else {
            bestGhostMarkerRef.current.show = true;
            bestGhostMarkerRef.current.position = new Cesium.ConstantPositionProperty(gmPos);
            bestGhostMarkerRef.current.orientation = new Cesium.ConstantProperty(gmOrient);
          }
        } else if (bestGhostMarkerRef.current) {
          bestGhostMarkerRef.current.show = false;
        }
      } else {
        if (bestGhostTrailEntityRef.current) bestGhostTrailEntityRef.current.show = false;
        if (bestGhostMarkerRef.current) bestGhostMarkerRef.current.show = false;
        lastBestGhostKeyRef.current = '';
      }

      // Touchdown Tire Smoke Puff Burst on Gear-Down Runway Contact
      const nowMsSmoke = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (active && appMode === 'pilot') {
        const isFixedWing = active.type === 'aeroplane' || active.type === 'fighter';
        const prevAir = prevAirborneStateRef.current;
        if (
          isFixedWing &&
          prevAir &&
          prevAir.vehicleId === active.id &&
          prevAir.aglM > 4.2 &&
          active.aglM <= 2.6 &&
          active.landingGearState === 'down' &&
          active.speedKnots > 35 &&
          !active.crashed
        ) {
          const gVis = visualGroundAt(active.lat, active.lng);
          const oppHdg = (active.headingDeg + 180) % 360;
          const leftWing = (active.headingDeg + 270) % 360;
          const rightWing = (active.headingDeg + 90) % 360;
          const offsets = [
            { back: 1.5, side: -2.4, r: 4.5 },
            { back: 1.5, side: 2.4, r: 4.5 },
            { back: 5.5, side: -3.2, r: 6.2 },
            { back: 5.5, side: 3.2, r: 6.2 },
            { back: 9.0, side: 0, r: 7.5 },
          ];
          for (let oi = 0; oi < offsets.length; oi++) {
            const o = offsets[oi];
            const pBack = destinationPoint(active.lat, active.lng, oppHdg, o.back);
            const pGear = destinationPoint(
              pBack.lat,
              pBack.lng,
              o.side < 0 ? leftWing : rightWing,
              Math.abs(o.side),
            );
            const puffEnt = viewer.entities.add({
              id: `td-smoke-${nowMsSmoke}-${oi}`,
              position: Cesium.Cartesian3.fromDegrees(pGear.lng, pGear.lat, gVis + 2.2),
              ellipsoid: {
                radii: new Cesium.Cartesian3(o.r, o.r, o.r * 0.55),
                material: Cesium.Color.fromCssColorString('#f1f5f9').withAlpha(0.72),
              },
            });
            touchdownSmokeRef.current.push({
              entity: puffEnt,
              bornMs: nowMsSmoke,
              baseRadiusM: o.r,
            });
          }
          // Persistent twin-track rubber skid marks on tarmac right at main gear touchdown
          if (rabbitAirport && appMode === 'pilot') {
            const skid = createRunwaySkidMark({
              airportIcao: rabbitAirport.icao,
              lat: active.lat,
              lng: active.lng,
              elevationM: gVis,
              headingDeg: active.headingDeg,
              verticalSpeedFpm: active.verticalSpeedFpm,
              speedKnots: active.speedKnots,
            });
            const skidColor = Cesium.Color.fromCssColorString('#090d16').withAlpha(
              Math.min(0.78, skid.intensity),
            );
            for (const side of [-1, 1] as const) {
              const wheel = destinationPoint(
                skid.lat,
                skid.lng,
                (skid.headingDeg + side * 90 + 360) % 360,
                skid.gearSpanM * 0.5,
              );
              const sPos = Cesium.Cartesian3.fromDegrees(wheel.lng, wheel.lat, gVis + 0.18);
              const sHpr = new Cesium.HeadingPitchRoll(
                Cesium.Math.toRadians(skid.headingDeg - 90),
                0,
                0,
              );
              const sEnt = viewer.entities.add({
                position: sPos,
                orientation: Cesium.Transforms.headingPitchRollQuaternion(sPos, sHpr),
                box: {
                  dimensions: new Cesium.Cartesian3(skid.lengthM, 0.85, 0.08),
                  material: skidColor,
                  distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 6_500),
                },
              });
              runwaySkidEntitiesRef.current.push(sEnt);
            }
            while (runwaySkidEntitiesRef.current.length > 24) {
              const oldest = runwaySkidEntitiesRef.current.shift();
              if (oldest) viewer.entities.remove(oldest);
            }
          }
          // Hard-landing spark bursts (firm sink < -420 FPM or belly scrape)
          if (active.verticalSpeedFpm < -420 || active.landingGearState !== 'down') {
            const sparkCount = active.landingGearState !== 'down' ? 10 : 6;
            for (let si = 0; si < sparkCount; si++) {
              const spread = (si - sparkCount * 0.5) * 1.4;
              const pSparkBack = destinationPoint(active.lat, active.lng, oppHdg, 1.5 + si * 2.2);
              const pSpark = destinationPoint(
                pSparkBack.lat,
                pSparkBack.lng,
                spread < 0 ? leftWing : rightWing,
                Math.abs(spread),
              );
              const sparkHex = si % 2 === 0 ? '#fde047' : '#fb923c';
              const spEnt = viewer.entities.add({
                position: Cesium.Cartesian3.fromDegrees(pSpark.lng, pSpark.lat, gVis + 0.65 + (si % 3) * 0.35),
                point: {
                  pixelSize: 5 + (si % 3),
                  color: Cesium.Color.fromCssColorString(sparkHex).withAlpha(0.95),
                  disableDepthTestDistance: 8_000,
                },
              });
              hardLandingSparksRef.current.push({
                entity: spEnt,
                bornMs: nowMsSmoke,
                colorHex: sparkHex,
                baseRadiusM: 1,
              });
            }
          }
        }
        prevAirborneStateRef.current = { vehicleId: active.id, aglM: active.aglM };
      }

      // Surface-tinted dust / snow / water spray plumes for rolling aircraft and fast cars/bikes
      if (
        active &&
        appMode === 'pilot' &&
        !active.crashed &&
        active.aglM <= 2.9 &&
        ((active.type === 'car' || active.type === 'bike')
          ? active.speedKmh > 28
          : (active.type === 'aeroplane' || active.type === 'fighter') && active.speedKnots > 32) &&
        nowMsSmoke - lastDustPlumeMsRef.current > 180 &&
        touchdownSmokeRef.current.length < 28
      ) {
        const gDust = visualGroundAt(active.lat, active.lng);
        const grip = classifySurfaceGrip({
          weather: environment.weather,
          onRunway: Boolean(rabbitAirport && (active.type === 'aeroplane' || active.type === 'fighter')),
          onRoadLocked: active.onRoadLocked,
          groundElevationM: gDust,
          vehicleType: active.type,
        });
        if (grip.surfaceType !== 'dry-tarmac') {
          lastDustPlumeMsRef.current = nowMsSmoke;
          const backHdg = (active.headingDeg + 180) % 360;
          const pDust = destinationPoint(active.lat, active.lng, backHdg, 3.8);
          const rBase = active.type === 'car' || active.type === 'bike' ? 1.8 : 3.2;
          const dEnt = viewer.entities.add({
            position: Cesium.Cartesian3.fromDegrees(pDust.lng, pDust.lat, gDust + 1.0),
            ellipsoid: {
              radii: new Cesium.Cartesian3(rBase, rBase, rBase * 0.52),
              material: Cesium.Color.fromCssColorString(grip.plumeColorHex).withAlpha(grip.plumeOpacity),
            },
          });
          touchdownSmokeRef.current.push({
            entity: dEnt,
            bornMs: nowMsSmoke,
            baseRadiusM: rBase,
          });
        }
      }

      // Twin trailing wingtip vortex ribbons during high-G turns or high-AoA approach flares
      if (
        active &&
        appMode === 'pilot' &&
        (active.type === 'aeroplane' || active.type === 'fighter') &&
        !active.crashed &&
        active.aglM > 3.5 &&
        ((active.gForce ?? 1) >= 1.48 || (active.aoaDeg >= 8.5 && active.speedKnots >= 105))
      ) {
        const halfSpanM = active.type === 'fighter' ? 5.2 : 9.4;
        const leftPt = destinationPoint(active.lat, active.lng, (active.headingDeg + 270) % 360, halfSpanM);
        const rightPt = destinationPoint(active.lat, active.lng, (active.headingDeg + 90) % 360, halfSpanM);
        const vAlt = active.altitudeM * approachExag;
        const lCart = Cesium.Cartesian3.fromDegrees(leftPt.lng, leftPt.lat, vAlt);
        const rCart = Cesium.Cartesian3.fromDegrees(rightPt.lng, rightPt.lat, vAlt);
        wingtipTrailLeftPtsRef.current.push(lCart);
        wingtipTrailRightPtsRef.current.push(rCart);
        if (wingtipTrailLeftPtsRef.current.length > 22) wingtipTrailLeftPtsRef.current.shift();
        if (wingtipTrailRightPtsRef.current.length > 22) wingtipTrailRightPtsRef.current.shift();

        const vortexMat = Cesium.Color.fromCssColorString('#f8fafc').withAlpha(
          Math.min(0.68, 0.28 + Math.max(0, (active.gForce ?? 1) - 1.3) * 0.25),
        );
        if (!wingtipVortexLeftRef.current) {
          wingtipVortexLeftRef.current = viewer.entities.add({
            polyline: {
              positions: new Cesium.CallbackProperty(() => wingtipTrailLeftPtsRef.current, false),
              width: 2.2,
              material: vortexMat,
            },
          });
          wingtipVortexRightRef.current = viewer.entities.add({
            polyline: {
              positions: new Cesium.CallbackProperty(() => wingtipTrailRightPtsRef.current, false),
              width: 2.2,
              material: vortexMat,
            },
          });
        }
      } else if (wingtipTrailLeftPtsRef.current.length > 0) {
        wingtipTrailLeftPtsRef.current.shift();
        wingtipTrailRightPtsRef.current.shift();
      }

      // Animate & clean up hard-landing spark bursts (lifetime: 0.65s)
      if (hardLandingSparksRef.current.length > 0) {
        const aliveSparks: typeof hardLandingSparksRef.current = [];
        for (const sp of hardLandingSparksRef.current) {
          const ageSec = (nowMsSmoke - sp.bornMs) / 1000;
          if (ageSec >= 0.65) {
            viewer.entities.remove(sp.entity);
            continue;
          }
          const alpha = Math.max(0, 1 - ageSec / 0.65);
          if (sp.entity.point) {
            sp.entity.point.color = new Cesium.ConstantProperty(
              Cesium.Color.fromCssColorString(sp.colorHex).withAlpha(alpha),
            );
          }
          aliveSparks.push(sp);
        }
        hardLandingSparksRef.current = aliveSparks;
      }

      // Animate & clean up expanding touchdown tire smoke & surface plumes (lifetime: 1.7s)
      if (touchdownSmokeRef.current.length > 0) {
        const surviving: Array<{ entity: Cesium.Entity; bornMs: number; baseRadiusM: number }> = [];
        for (const puff of touchdownSmokeRef.current) {
          const ageSec = (nowMsSmoke - puff.bornMs) / 1000;
          if (ageSec >= 1.7) {
            viewer.entities.remove(puff.entity);
            continue;
          }
          const t = ageSec / 1.7;
          const r = puff.baseRadiusM * (1 + t * 2.8);
          const alpha = Math.max(0, 0.72 * (1 - t) * (1 - t));
          if (puff.entity.ellipsoid) {
            if (puff.entity.ellipsoid.radii instanceof Cesium.ConstantProperty) {
              puff.entity.ellipsoid.radii.setValue(new Cesium.Cartesian3(r, r, r * 0.5));
            }
            if (
              puff.entity.ellipsoid.material instanceof Cesium.ColorMaterialProperty &&
              puff.entity.ellipsoid.material.color instanceof Cesium.ConstantProperty
            ) {
              puff.entity.ellipsoid.material.color.setValue(
                Cesium.Color.fromCssColorString('#f1f5f9').withAlpha(alpha),
              );
            }
          }
          surviving.push(puff);
        }
        touchdownSmokeRef.current = surviving;
      }

      // Airport Life: Animated Windsock, Rotating White/Green Beacon & Ambient AI Approach Traffic
      if (rabbitAirport && appMode === 'pilot') {
        const ws = computeWindsockState(
          rabbitAirport,
          environment.windDirectionOverrideDeg ?? 225,
          environment.windSpeedOverrideKnots ?? 12,
          pulseTimeSec,
        );
        const wsGround = Math.max(
          ws.elevationM * approachExag,
          sampleVisualElevationInternal(ws.lat, ws.lng),
        );
        const mastPos = Cesium.Cartesian3.fromDegrees(
          ws.lng,
          ws.lat,
          wsGround + ws.mastheadHeightM * 0.5,
        );
        if (!windsockMastRef.current) {
          windsockMastRef.current = viewer.entities.add({
            position: mastPos,
            cylinder: {
              length: ws.mastheadHeightM,
              topRadius: 0.16,
              bottomRadius: 0.24,
              material: Cesium.Color.fromCssColorString('#e2e8f0').withAlpha(0.95),
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 12_000),
            },
          });
        } else {
          windsockMastRef.current.position = new Cesium.ConstantPositionProperty(mastPos);
        }

        const sockLen = 4.8;
        const sockMid = destinationPoint(ws.lat, ws.lng, ws.downwindDeg, sockLen * 0.5);
        const droopDropM = Math.sin((ws.droopDeg * Math.PI) / 180) * sockLen * 0.48;
        const conePos = Cesium.Cartesian3.fromDegrees(
          sockMid.lng,
          sockMid.lat,
          wsGround + ws.mastheadHeightM - droopDropM,
        );
        const coneHpr = new Cesium.HeadingPitchRoll(
          Cesium.Math.toRadians(ws.downwindDeg - 90),
          Cesium.Math.toRadians(ws.droopDeg),
          0,
        );
        const coneQuat = Cesium.Transforms.headingPitchRollQuaternion(conePos, coneHpr);
        if (!windsockConeRef.current) {
          windsockConeRef.current = viewer.entities.add({
            position: conePos,
            orientation: coneQuat,
            box: {
              dimensions: new Cesium.Cartesian3(sockLen, 1.35, 1.05),
              material: Cesium.Color.fromCssColorString('#fb923c').withAlpha(0.96),
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 12_000),
            },
          });
        } else {
          windsockConeRef.current.position = new Cesium.ConstantPositionProperty(conePos);
          windsockConeRef.current.orientation = new Cesium.ConstantProperty(coneQuat);
        }

        // Rotating civilian airport beacon (alternating crisp white & emerald green flash)
        const beacon = computeAirportBeaconFlash(pulseTimeSec);
        const bSide = destinationPoint(
          rabbitAirport.lat,
          rabbitAirport.lng,
          (rabbitAirport.headingDeg + 90) % 360,
          Math.max(85, rabbitAirport.widthM * 0.5 + 58),
        );
        const bGround = Math.max(
          rabbitAirport.elevationM * approachExag,
          sampleVisualElevationInternal(bSide.lat, bSide.lng),
        );
        const bPos = Cesium.Cartesian3.fromDegrees(bSide.lng, bSide.lat, bGround + 28);
        const bAlpha = Math.max(0.28, beacon.whiteFlashIntensity, beacon.greenFlashIntensity);
        const bSize = 7 + Math.max(beacon.whiteFlashIntensity, beacon.greenFlashIntensity) * 9;
        const bColor = Cesium.Color.fromCssColorString(beacon.activeColorHex).withAlpha(bAlpha);
        if (!airportBeaconRef.current) {
          airportBeaconRef.current = viewer.entities.add({
            position: bPos,
            point: {
              pixelSize: bSize,
              color: bColor,
              outlineColor: Cesium.Color.fromCssColorString('#0f172a').withAlpha(0.6),
              outlineWidth: 1,
              disableDepthTestDistance: 12_000,
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 26_000),
            },
          });
        } else {
          airportBeaconRef.current.position = new Cesium.ConstantPositionProperty(bPos);
          if (airportBeaconRef.current.point) {
            airportBeaconRef.current.point.color = new Cesium.ConstantProperty(bColor);
            airportBeaconRef.current.point.pixelSize = new Cesium.ConstantProperty(bSize);
          }
        }

        // Ambient AI airport traffic circuits (approach, touchdown smoke, rollout, climbout, downwind)
        const trafficList = computeAirportTrafficState(rabbitAirport, pulseTimeSec, 2);
        for (const tfc of trafficList) {
          const gTfc = Math.max(
            rabbitAirport.elevationM * approachExag,
            sampleVisualElevationInternal(tfc.lat, tfc.lng),
          );
          const altVis = Math.max(tfc.altitudeM * approachExag, gTfc + 2.2);
          const tPos = Cesium.Cartesian3.fromDegrees(tfc.lng, tfc.lat, altVis);
          const tHpr = new Cesium.HeadingPitchRoll(
            Cesium.Math.toRadians(tfc.headingDeg - 90),
            Cesium.Math.toRadians(tfc.pitchDeg),
            Cesium.Math.toRadians(tfc.rollDeg),
          );
          const tQuat = Cesium.Transforms.headingPitchRollQuaternion(tPos, tHpr);
          const strobeColor = Cesium.Color.fromCssColorString(
            tfc.strobeFlash ? '#ffffff' : tfc.landingLightsOn ? '#fef08a' : '#38bdf8',
          ).withAlpha(tfc.strobeFlash ? 1.0 : 0.72);
          const strobeSize = tfc.strobeFlash ? 8 : tfc.landingLightsOn ? 6 : 4;

          let rec = aiTrafficEntitiesRef.current.get(tfc.id);
          if (!rec) {
            const body = viewer.entities.add({
              position: tPos,
              orientation: tQuat,
              box: {
                dimensions: new Cesium.Cartesian3(18, 3.2, 3.0),
                material: Cesium.Color.fromCssColorString(tfc.bodyColorHex).withAlpha(0.96),
                distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 22_000),
              },
            });
            const wing = viewer.entities.add({
              position: tPos,
              orientation: tQuat,
              box: {
                dimensions: new Cesium.Cartesian3(3.6, 20, 0.7),
                material: Cesium.Color.fromCssColorString('#94a3b8').withAlpha(0.96),
                distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 22_000),
              },
            });
            const strobe = viewer.entities.add({
              position: tPos,
              point: {
                pixelSize: strobeSize,
                color: strobeColor,
                disableDepthTestDistance: 10_000,
                distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 22_000),
              },
            });
            rec = { body, wing, strobe };
            aiTrafficEntitiesRef.current.set(tfc.id, rec);
          } else {
            rec.body.position = new Cesium.ConstantPositionProperty(tPos);
            rec.body.orientation = new Cesium.ConstantProperty(tQuat);
            rec.wing.position = new Cesium.ConstantPositionProperty(tPos);
            rec.wing.orientation = new Cesium.ConstantProperty(tQuat);
            rec.strobe.position = new Cesium.ConstantPositionProperty(tPos);
            if (rec.strobe.point) {
              rec.strobe.point.color = new Cesium.ConstantProperty(strobeColor);
              rec.strobe.point.pixelSize = new Cesium.ConstantProperty(strobeSize);
            }
          }

          // Spawn tire smoke puff when AI aircraft transitions onto touchdown
          const prevPhase = aiLastPhaseRef.current.get(tfc.id);
          if (tfc.phase === 'touchdown' && prevPhase !== 'touchdown') {
            const pEnt = viewer.entities.add({
              position: Cesium.Cartesian3.fromDegrees(tfc.lng, tfc.lat, gTfc + 1.4),
              ellipsoid: {
                radii: new Cesium.Cartesian3(4.2, 4.2, 2.2),
                material: Cesium.Color.fromCssColorString('#f1f5f9').withAlpha(0.68),
              },
            });
            touchdownSmokeRef.current.push({
              entity: pEnt,
              bornMs: nowMsSmoke,
              baseRadiusM: 4.2,
            });
          }
          aiLastPhaseRef.current.set(tfc.id, tfc.phase);
        }
      } else if (aiTrafficEntitiesRef.current.size > 0 || windsockMastRef.current) {
        if (windsockMastRef.current) {
          viewer.entities.remove(windsockMastRef.current);
          windsockMastRef.current = null;
        }
        if (windsockConeRef.current) {
          viewer.entities.remove(windsockConeRef.current);
          windsockConeRef.current = null;
        }
        if (airportBeaconRef.current) {
          viewer.entities.remove(airportBeaconRef.current);
          airportBeaconRef.current = null;
        }
        for (const rec of aiTrafficEntitiesRef.current.values()) {
          viewer.entities.remove(rec.body);
          viewer.entities.remove(rec.wing);
          viewer.entities.remove(rec.strobe);
        }
        aiTrafficEntitiesRef.current.clear();
        aiLastPhaseRef.current.clear();
      }

      // 3D USS Horizon (CVN-78) Aircraft Carrier Battle Group Deck
      const activeForCarrier = vehiclesRef.current.find((v) => v.id === selectedVehicleIdRef.current);
      const nearCarrier = Boolean(
        activeForCarrier && isNearCarrierDeck(activeForCarrier.lat, activeForCarrier.lng, 22_000),
      );
      if (nearCarrier && carrierEntitiesRef.current.length === 0) {
        const deck = CARRIER_CVN_78;
        const deckQuat = Cesium.Transforms.headingPitchRollQuaternion(
          Cesium.Cartesian3.fromDegrees(deck.lng, deck.lat, deck.deckElevationM),
          new Cesium.HeadingPitchRoll(
            Cesium.Math.toRadians(deck.headingDeg - 90),
            0,
            0,
          ),
        );
        const hull = viewer.entities.add({
          position: Cesium.Cartesian3.fromDegrees(deck.lng, deck.lat, deck.deckElevationM * 0.45),
          orientation: deckQuat,
          box: {
            dimensions: new Cesium.Cartesian3(deck.deckLengthM - 16, deck.deckWidthM - 22, deck.deckElevationM * 0.9),
            material: Cesium.Color.fromCssColorString('#334155'),
          },
        });
        const flightDeck = viewer.entities.add({
          position: Cesium.Cartesian3.fromDegrees(deck.lng, deck.lat, deck.deckElevationM - 0.8),
          orientation: deckQuat,
          box: {
            dimensions: new Cesium.Cartesian3(deck.deckLengthM, deck.deckWidthM, 2.2),
            material: Cesium.Color.fromCssColorString('#1e293b'),
            outline: true,
            outlineColor: Cesium.Color.fromCssColorString('#cbd5e1').withAlpha(0.55),
          },
        });
        const islandPos = deckLocalToWorld(-24, 29, deck);
        const island = viewer.entities.add({
          position: Cesium.Cartesian3.fromDegrees(islandPos.lng, islandPos.lat, deck.deckElevationM + 13),
          orientation: deckQuat,
          box: {
            dimensions: new Cesium.Cartesian3(38, 12, 26),
            material: Cesium.Color.fromCssColorString('#475569'),
          },
          label: {
            text: 'CVN-78 USS HORIZON',
            font: '600 11px monospace',
            fillColor: Cesium.Color.fromCssColorString('#e2e8f0'),
            outlineColor: Cesium.Color.BLACK,
            outlineWidth: 2,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            pixelOffset: new Cesium.Cartesian2(0, -28),
            distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 14000),
          },
        });
        carrierEntitiesRef.current.push(hull, flightDeck, island);
        for (const wireOffset of deck.arrestingWireOffsetsM) {
          const leftPt = deckLocalToWorld(wireOffset, -28, deck);
          const rightPt = deckLocalToWorld(wireOffset, 28, deck);
          const wireEnt = viewer.entities.add({
            polyline: {
              positions: [
                Cesium.Cartesian3.fromDegrees(leftPt.lng, leftPt.lat, deck.deckElevationM + 0.5),
                Cesium.Cartesian3.fromDegrees(rightPt.lng, rightPt.lat, deck.deckElevationM + 0.5),
              ],
              width: 3,
              material: Cesium.Color.fromCssColorString('#f59e0b'),
            },
          });
          carrierEntitiesRef.current.push(wireEnt);
        }
        const catStart = deckLocalToWorld(deck.catapultStartOffsetM, 0, deck);
        const catEnd = deckLocalToWorld(deck.catapultReleaseOffsetM, 0, deck);
        carrierEntitiesRef.current.push(
          viewer.entities.add({
            polyline: {
              positions: [
                Cesium.Cartesian3.fromDegrees(catStart.lng, catStart.lat, deck.deckElevationM + 0.6),
                Cesium.Cartesian3.fromDegrees(catEnd.lng, catEnd.lat, deck.deckElevationM + 0.6),
              ],
              width: 4,
              material: Cesium.Color.fromCssColorString('#38bdf8'),
            },
          }),
        );
      } else if (!nearCarrier && carrierEntitiesRef.current.length > 0) {
        for (const ent of carrierEntitiesRef.current) viewer.entities.remove(ent);
        carrierEntitiesRef.current = [];
      }

      // Animate moving carrier deck pitch/roll/heave gently with live sea state
      if (nearCarrier && carrierEntitiesRef.current.length >= 3) {
        const liveDeck = computeMovingCarrierDeckPose(
          performance.now() * 0.001,
          environment.weather,
          CARRIER_CVN_78,
        );
        const liveQuat = Cesium.Transforms.headingPitchRollQuaternion(
          Cesium.Cartesian3.fromDegrees(liveDeck.lng, liveDeck.lat, liveDeck.deckElevationM),
          new Cesium.HeadingPitchRoll(
            Cesium.Math.toRadians(liveDeck.headingDeg - 90),
            Cesium.Math.toRadians(liveDeck.deckPitchDeg),
            Cesium.Math.toRadians(liveDeck.deckRollDeg),
          ),
        );
        const [hullEnt, deckEnt, islandEnt] = carrierEntitiesRef.current;
        hullEnt.position = new Cesium.ConstantPositionProperty(
          Cesium.Cartesian3.fromDegrees(liveDeck.lng, liveDeck.lat, liveDeck.deckElevationM * 0.45),
        );
        hullEnt.orientation = new Cesium.ConstantProperty(liveQuat);
        deckEnt.position = new Cesium.ConstantPositionProperty(
          Cesium.Cartesian3.fromDegrees(liveDeck.lng, liveDeck.lat, liveDeck.deckElevationM - 0.8),
        );
        deckEnt.orientation = new Cesium.ConstantProperty(liveQuat);
        const liveIsland = deckLocalToWorld(-24, 29, liveDeck);
        islandEnt.position = new Cesium.ConstantPositionProperty(
          Cesium.Cartesian3.fromDegrees(liveIsland.lng, liveIsland.lat, liveDeck.deckElevationM + 13),
        );
        islandEnt.orientation = new Cesium.ConstantProperty(liveQuat);
      }

      // 3D Formation Flying AI Wingman
      const wm = wingmanRef.current;
      if (wm?.enabled && appModeRef.current === 'pilot') {
        const wmPos = Cesium.Cartesian3.fromDegrees(wm.lng, wm.lat, wm.altitudeM);
        const wmQuat = Cesium.Transforms.headingPitchRollQuaternion(
          wmPos,
          new Cesium.HeadingPitchRoll(
            Cesium.Math.toRadians(wm.headingDeg - 90),
            Cesium.Math.toRadians(wm.pitchDeg),
            Cesium.Math.toRadians(-wm.rollDeg),
          ),
        );
        if (!wingmanEntityRef.current) {
          wingmanEntityRef.current = {
            body: viewer.entities.add({
              position: wmPos,
              orientation: wmQuat,
              box: {
                dimensions: new Cesium.Cartesian3(14.5, 2.4, 2.1),
                material: Cesium.Color.fromCssColorString('#64748b'),
              },
            }),
            wing: viewer.entities.add({
              position: wmPos,
              orientation: wmQuat,
              box: {
                dimensions: new Cesium.Cartesian3(4.6, 10.6, 0.35),
                material: Cesium.Color.fromCssColorString('#38bdf8'),
              },
            }),
            label: viewer.entities.add({
              position: wmPos,
              label: {
                text: `${wm.callsign}`,
                font: '600 10px monospace',
                fillColor: Cesium.Color.fromCssColorString('#7dd3fc'),
                outlineColor: Cesium.Color.BLACK,
                outlineWidth: 2,
                style: Cesium.LabelStyle.FILL_AND_OUTLINE,
                pixelOffset: new Cesium.Cartesian2(0, -18),
              },
            }),
          };
        } else {
          wingmanEntityRef.current.body.position = new Cesium.ConstantPositionProperty(wmPos);
          wingmanEntityRef.current.body.orientation = new Cesium.ConstantProperty(wmQuat);
          wingmanEntityRef.current.wing.position = new Cesium.ConstantPositionProperty(wmPos);
          wingmanEntityRef.current.wing.orientation = new Cesium.ConstantProperty(wmQuat);
          wingmanEntityRef.current.label.position = new Cesium.ConstantPositionProperty(wmPos);
        }
      } else if (wingmanEntityRef.current) {
        viewer.entities.remove(wingmanEntityRef.current.body);
        viewer.entities.remove(wingmanEntityRef.current.wing);
        viewer.entities.remove(wingmanEntityRef.current.label);
        wingmanEntityRef.current = null;
      }

      // Direct GPU Vertex-Shader Contrails / Wingtip Vortices, Boat V-Wake & Helicopter Rotor Downwash
      const contrailsActive =
        active && appMode === 'pilot' && environment.contrailsEnabled !== false;
      const contrailGpu = contrailGpuPrimitiveRef.current;
      if (contrailsActive && active && contrailGpu && !contrailGpu.isDestroyed()) {
        const nowSec = typeof performance !== 'undefined' ? performance.now() / 1000 : 0;
        const activeVisAlt = visualAltitudeFor(active);
        const hdgRad = Cesium.Math.toRadians(active.headingDeg);
        const leftWing = hdgRad - Math.PI / 2;
        const rightWing = hdgRad + Math.PI / 2;
        const metersPerDegLat = 111320;
        const metersPerDegLng = Math.max(1e-5, 111320 * Math.cos((active.lat * Math.PI) / 180));

        const metaPrev = lastContrailMetaRef.current;
        if (
          metaPrev &&
          (metaPrev.type !== active.type ||
            Math.hypot(active.lat - metaPrev.lat, active.lng - metaPrev.lng) > 0.05)
        ) {
          contrailLeftSamplesRef.current.length = 0;
          contrailRightSamplesRef.current.length = 0;
        }
        lastContrailMetaRef.current = { lat: active.lat, lng: active.lng, type: active.type };

        const wingStreamsEnabled =
          (active.type === 'aeroplane' && active.speedKnots >= 165) ||
          (active.type === 'fighter' && (active.speedKnots >= 220 || active.afterburnerActive)) ||
          (active.type === 'boat' && active.speedKnots >= 8);

        if (wingStreamsEnabled) {
          const wingSpanM =
            active.type === 'aeroplane' ? 22 : active.type === 'fighter' ? 9.5 : 5.5;
          const wakeAlt =
            active.type === 'boat' ? visualGroundAt(active.lat, active.lng) + 1.2 : activeVisAlt - 0.8;
          const pL: ContrailVortexSample = {
            lng: active.lng + (Math.sin(leftWing) * wingSpanM) / metersPerDegLng,
            lat: active.lat + (Math.cos(leftWing) * wingSpanM) / metersPerDegLat,
            altM: wakeAlt,
            bornTimeSec: nowSec,
          };
          const pR: ContrailVortexSample = {
            lng: active.lng + (Math.sin(rightWing) * wingSpanM) / metersPerDegLng,
            lat: active.lat + (Math.cos(rightWing) * wingSpanM) / metersPerDegLat,
            altM: wakeAlt,
            bornTimeSec: nowSec,
          };
          const histL = contrailLeftSamplesRef.current;
          const histR = contrailRightSamplesRef.current;
          const lastL = histL[histL.length - 1];
          if (!lastL || Math.hypot(pL.lng - lastL.lng, pL.lat - lastL.lat) > 0.00016) {
            histL.push(pL);
            histR.push(pR);
            if (histL.length > 32) histL.shift();
            if (histR.length > 32) histR.shift();
          }
        } else {
          contrailLeftSamplesRef.current.length = 0;
          contrailRightSamplesRef.current.length = 0;
        }

        const rotorDwEnabled = active.type === 'helicopter' && active.aglM < 38;
        const hasStrips =
          wingStreamsEnabled &&
          contrailLeftSamplesRef.current.length >= 2 &&
          contrailRightSamplesRef.current.length >= 2;

        if (hasStrips || rotorDwEnabled) {
          contrailGpu.show = true;
          contrailGpu.updateVortexGeometry(
            hasStrips ? contrailLeftSamplesRef.current : [],
            hasStrips ? contrailRightSamplesRef.current : [],
            active.lat,
            active.lng,
            activeVisAlt,
            active.type === 'boat' ? 2.6 : 1.75,
            active.type === 'boat' ? 1 : 0,
            active.windDirectionDeg ?? 235,
            active.windSpeedKnots ?? 20,
            nowSec,
            getActiveDirectives().cullPrimitives,
            rotorDwEnabled
              ? {
                  enabled: true,
                  lat: active.lat,
                  lng: active.lng,
                  groundAltM: visualGroundAt(active.lat, active.lng),
                  radiusM: Math.max(12, 34 - active.aglM * 0.55),
                }
              : undefined,
          );
        } else {
          contrailGpu.show = false;
        }
      } else if (contrailGpu) {
        contrailGpu.show = false;
        contrailLeftSamplesRef.current.length = 0;
        contrailRightSamplesRef.current.length = 0;
      }

      // Camera lock in Pilot Mode (synchronized 60fps interpolated vehicle + camera pose)
      if (active) {
        const activeVisAlt = visualAltitudeFor(active);

        if (appMode === 'pilot') {
          pilotTargetVehicleRef.current = {
            vehicle: active,
            sampledAtMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
          };
          const camView = environment.pilotCameraView;

          if (viewer.camera.frustum instanceof Cesium.PerspectiveFrustum) {
            viewer.camera.frustum.near = computeDynamicFrustumNearM(
              'pilot',
              camView,
              active.aglM,
              getActiveDirectives().frustumNearBaseM,
            );
          }

          const prevPilotPose =
            smoothVehiclePoseRef.current?.vehicleId === active.id
              ? smoothVehiclePoseRef.current.pose
              : null;
          const teleported =
            prevPilotPose !== null &&
            (haversineMeters(prevPilotPose.lat, prevPilotPose.lng, active.lat, active.lng) > 260 ||
              Math.abs(prevPilotPose.altitudeM - active.altitudeM) > 160);

          if (
            !smoothVehiclePoseRef.current ||
            smoothVehiclePoseRef.current.vehicleId !== active.id ||
            smoothCamRef.current?.vehicleId !== active.id ||
            smoothCamRef.current?.camView !== camView ||
            teleported
          ) {
            smoothGroundFloorRef.current = null;
            const initialPose: InterpolatedVehiclePose = {
              lat: active.lat,
              lng: active.lng,
              altitudeM: active.altitudeM,
              headingDeg: active.headingDeg,
              pitchDeg: active.pitchDeg,
              rollDeg: active.rollDeg,
              leanDeg: active.leanDeg,
              speedKnots: active.speedKnots,
              speedKmh: active.speedKmh,
            };
            smoothVehiclePoseRef.current = { vehicleId: active.id, pose: initialPose };
            const camPose = computePilotCameraPose(
              initialPose,
              active.type,
              camView,
              visualGroundAt,
              exag,
              typeof performance !== 'undefined' ? performance.now() : Date.now(),
            );
            const snapped = {
              ...camPose,
              vehicleId: active.id,
              camView,
            };
            pilotTargetCamRef.current = snapped;
            smoothCamRef.current = snapped;

            const vrOffset =
              vrModeActiveRef.current && camView === 'cockpit'
                ? vrHeadRef.current
                : { yawDeg: 0, pitchDeg: 0, rollDeg: 0 };

            viewer.camera.setView({
              destination: Cesium.Cartesian3.fromDegrees(snapped.lng, snapped.lat, snapped.altM),
              orientation: {
                heading: Cesium.Math.toRadians(
                  normalizeAngleDeg(snapped.headingDeg + vrOffset.yawDeg),
                ),
                pitch: Cesium.Math.toRadians(
                  Math.max(-85, Math.min(85, snapped.pitchDeg + vrOffset.pitchDeg)),
                ),
                roll: Cesium.Math.toRadians(
                  Math.max(-65, Math.min(65, snapped.rollDeg + vrOffset.rollDeg)),
                ),
              },
            });
          }

          if (environment.weather !== 'clear') {
            const directives = getActiveDirectives();
            weatherManagerRef.current?.update(
              environment.weather,
              active.lat,
              active.lng,
              Math.max(0, visualGroundAt(active.lat, active.lng)),
              computeSolarLighting(environment.timeOfDayHours).isNight,
              isSoftwareGlRef.current,
              false,
              environment.volumetricCloudsEnabled !== false,
              directives.weatherDensityScale,
              directives.maxWeatherStreaks,
              active.windDirectionDeg ?? 235,
              active.windSpeedKnots ?? 22,
              performance.now() / 1000,
              directives.cullPrimitives,
              activeVisAlt,
            );
          }
        } else {
          pilotTargetVehicleRef.current = null;
          smoothVehiclePoseRef.current = null;
          smoothCamRef.current = null;
          smoothGroundFloorRef.current = null;
          if (viewer.camera.frustum instanceof Cesium.PerspectiveFrustum) {
            viewer.camera.frustum.near = computeDynamicFrustumNearM(
              'explore',
              environment.pilotCameraView,
              active.aglM,
              getActiveDirectives().frustumNearBaseM,
            );
          }
          if (followVehicle) {
            const backMeters =
              active.type === 'aeroplane'
                ? 1350
                : active.type === 'fighter'
                  ? 1150
                  : active.type === 'balloon'
                    ? 950
                    : active.type === 'helicopter'
                      ? 850
                      : 480;
            const aboveMeters =
              active.type === 'aeroplane'
                ? 680
                : active.type === 'fighter'
                  ? 520
                  : active.type === 'balloon'
                    ? 460
                    : active.type === 'helicopter'
                      ? 440
                      : 240;
            const offsetLat = active.lat - backMeters / 111320;
            const offsetAlt = Math.max(
              activeVisAlt + aboveMeters,
              visualGroundAt(offsetLat, active.lng) + 120,
            );
            const aimPitchDeg = -Cesium.Math.toDegrees(
              Math.atan2(offsetAlt - activeVisAlt, backMeters),
            );
            viewer.camera.setView({
              destination: Cesium.Cartesian3.fromDegrees(active.lng, offsetLat, offsetAlt),
              orientation: {
                heading: Cesium.Math.toRadians(0),
                pitch: Cesium.Math.toRadians(aimPitchDeg),
                roll: 0,
              },
            });
          }
        }
      }

      if (appMode !== 'pilot' && environment.windParticlesEnabled === false) {
        viewer.scene.requestRender();
      }
    }, [
      vehicles,
      selectedVehicleId,
      appMode,
      followVehicle,
      terrainExaggeration,
      environment.pilotCameraView,
      environment.weather,
      environment.timeOfDayHours,
      environment.showVehicleLabels,
      environment.unitSystem,
      environment.searchlightEnabled,
      environment.contrailsEnabled,
      environment.volumetricCloudsEnabled,
      environment.windAltitudeLayer,
      environment.windSpeedOverrideKnots,
      environment.windDirectionOverrideDeg,
      environment.turbulenceOverride,
      environment.windDensityScale,
    ]);

    // Synchronized 60fps requestAnimationFrame Loop:
    // Interpolates Pilot vehicle + camera, steps GPU Precipitation, 3D Wind Vortex Streams & Contrail Shaders
    useEffect(() => {
      const viewer = viewerRef.current;
      const windEnabledNow = environment.windParticlesEnabled !== false;
      const precipActiveNow =
        environment.weather === 'rain' ||
        environment.weather === 'storm' ||
        environment.weather === 'snow';
      const needsActiveRaf =
        !paused &&
        !viewer?.isDestroyed() &&
        Boolean(viewer) &&
        (appMode === 'pilot' ||
          windEnabledNow ||
          precipActiveNow ||
          Boolean(replayPose) ||
          (Boolean(spectatingPlayer) && spectatorMode !== 'off'));

      if (!viewer || viewer.isDestroyed() || !needsActiveRaf) {
        if (windGpuPrimitiveRef.current && !windGpuPrimitiveRef.current.isDestroyed()) {
          windGpuPrimitiveRef.current.show = false;
        }
        return;
      }

      let rafId = 0;
      let lastTs = performance.now();
      let windAccumMs = 0;
      let lastWindStepTs = lastTs;
      let lastSseAdaptTs = 0;
      let lastPilotRenderTs = 0;
      let swGpuPaceMs = 140;
      let swRequestedRenderPrevTick = false;
      let lastAppliedCam: {
        lat: number;
        lng: number;
        altM: number;
        headingDeg: number;
        pitchDeg: number;
        rollDeg: number;
      } | null = null;
      fpsAccumRef.current = { frames: 0, renderedFrames: 0, windowStartMs: lastTs };

      const stepCameraGlide = (now: number) => {
        if (viewer.isDestroyed()) return;
        if (typeof document !== 'undefined' && document.hidden) {
          lastTs = now;
          lastWindStepTs = now;
          rafId = window.requestAnimationFrame(stepCameraGlide);
          return;
        }

        const rawDeltaMs = Math.max(4, now - lastTs);
        if (isSoftwareGlRef.current && swRequestedRenderPrevTick) {
          swGpuPaceMs = swGpuPaceMs * 0.5 + Math.min(520, Math.max(60, rawDeltaMs)) * 0.5;
          swRequestedRenderPrevTick = false;
        }
        const frameDeltaMs = Math.min(80, rawDeltaMs);
        const dt = frameDeltaMs / 1000;
        const poseDt = Math.min(0.25, rawDeltaMs / 1000);
        lastTs = now;

        const directives = getActiveDirectives();
        const activeVeh = vehiclesRef.current.find(
          (v) => v.id === selectedVehicleIdRef.current,
        );

        // 0. Adaptive FPS tracking combining RAF cadence, real Cesium postRender count & GPU render cost
        const fpsState = fpsAccumRef.current;
        fpsState.frames += 1;
        const fpsElapsed = now - fpsState.windowStartMs;
        if (perfMonitorActiveRef.current && now - lastPerfEmitAtRef.current >= 900 && fpsElapsed >= 500) {
          const rafSample = (fpsState.frames * 1000) / fpsElapsed;
          const costCap =
            lastRenderCostMsRef.current > 18 ? 1000 / (lastRenderCostMsRef.current * 1.15) : 120;
          const renderHz = (fpsState.renderedFrames * 1000) / fpsElapsed;
          const sampleObserved = Math.min(rafSample, costCap);
          const isIdleNow =
            lastPostRenderAtRef.current > 0 && now - lastPostRenderAtRef.current > 850;
          lastPerfEmitAtRef.current = now;
          const maxFt = windowMaxRenderCostMsRef.current;
          windowMaxRenderCostMsRef.current = lastRenderCostMsRef.current;
          onPerfMetricsRef.current?.({
            fps: Math.max(1, Math.round(sampleObserved)),
            renderRateHz: Math.max(0, Math.round(renderHz)),
            frameTimeMs: Number(lastRenderCostMsRef.current.toFixed(1)),
            maxFrameTimeMs: Number(Math.max(lastRenderCostMsRef.current, maxFt).toFixed(1)),
            terrainSse: Number(viewer.scene.globe.maximumScreenSpaceError.toFixed(1)),
            fogSseFactor: Number(viewer.scene.fog.screenSpaceErrorFactor.toFixed(1)),
            loadingDescendantLimit: viewer.scene.globe.loadingDescendantLimit,
            maxDemZoom: lastDisplayedSseRef.current.maxDemZoom,
            resolutionScale: Number(viewer.resolutionScale.toFixed(2)),
            queuedTiles: queuedTilesRef.current,
            idleRenderMode: isIdleNow,
            tierLabel:
              adaptiveQualityRef.current?.tierLabel ??
              (isSoftwareGlRef.current ? 'Performance' : 'Balanced'),
            isSoftwareGl: isSoftwareGlRef.current,
            stutterReliefActive: lastDisplayedSseRef.current.stutterRelief,
            timestampMs: now,
          });
        }
        if (fpsElapsed >= 1500) {
          const rafObserved = (fpsState.frames * 1000) / fpsElapsed;
          const gpuCostCap =
            fpsState.renderedFrames >= 3 && lastRenderCostMsRef.current > 18
              ? 1000 / (lastRenderCostMsRef.current * 1.15)
              : 120;
          const actualRenderFps =
            fpsState.renderedFrames >= Math.max(5, fpsState.frames * 0.45)
              ? (fpsState.renderedFrames * 1000) / fpsElapsed
              : rafObserved;
          const observed = Math.min(rafObserved, actualRenderFps, gpuCostCap);
          fpsState.frames = 0;
          fpsState.renderedFrames = 0;
          fpsState.windowStartMs = now;
          onObservedFpsRef.current?.(observed);
          applyRenderDirectives(viewer, getActiveDirectives(), activeVeh);
          lastSseAdaptTs = now;
        } else if (
          now - lastSseAdaptTs >= (appModeRef.current === 'pilot' ? 260 : 420) &&
          (appModeRef.current === 'pilot' || now - lastCamChangedAtRef.current < 550)
        ) {
          lastSseAdaptTs = now;
          applyRenderDirectives(viewer, directives, activeVeh);
        }

        const visualGroundAt = (lat: number, lng: number) => sampleVisualElevationInternal(lat, lng);
        const exag = Math.max(0.01, viewer.scene.verticalExaggeration || 1);

        const stepAndPackVolumetricWind = (windDtSec: number) => {
          const windPrim = windGpuPrimitiveRef.current;
          const envNow = environmentRef.current;
          const showWindStreams = envNow.windParticlesEnabled !== false;
          if (!windPrim || windPrim.isDestroyed()) return false;

          const camCarto = viewer.camera.positionCartographic;
          const camHeightM = camCarto?.height ?? 2400;
          const isDeepOrbitalIdleExplore =
            appModeRef.current === 'explore' &&
            !replayPoseRef.current &&
            (!spectatingPlayerRef.current || spectatorModeRef.current === 'off') &&
            camHeightM > 350_000;

          const visibleWindNow = showWindStreams && !isDeepOrbitalIdleExplore;
          windPrim.show = visibleWindNow;
          if (!visibleWindNow) return false;

          const focusLat =
            appModeRef.current === 'pilot' && activeVeh
              ? activeVeh.lat
              : camCarto
                ? Cesium.Math.toDegrees(camCarto.latitude)
                : REGION_PRESETS[0].lat;
          const focusLng =
            appModeRef.current === 'pilot' && activeVeh
              ? activeVeh.lng
              : camCarto
                ? Cesium.Math.toDegrees(camCarto.longitude)
                : REGION_PRESETS[0].lng;
          const localGroundM = visualGroundAt(focusLat, focusLng);
          const isPilotNow = appModeRef.current === 'pilot';
          const bandSpec = resolveWindAltitudeBandSpec(
            envNow.windAltitudeLayer,
            localGroundM,
            isPilotNow && activeVeh ? activeVeh.altitudeM : camHeightM,
            isPilotNow,
          );

          const weatherNow = envNow.weather;
          const baseDir =
            envNow.windDirectionOverrideDeg ??
            activeVeh?.windDirectionDeg ??
            (weatherNow === 'storm' ? 258 : weatherNow === 'rain' ? 242 : 225);
          const baseSpeed = envNow.windSpeedOverrideKnots ?? activeVeh?.windSpeedKnots ?? 24;
          const baseTurb = envNow.turbulenceOverride ?? activeVeh?.turbulenceIntensity ?? 0.25;
          const weatherEff = computeWeatherWindVisuals(weatherNow, baseSpeed, baseTurb);

          const cfg = windConfigScratchRef.current;
          cfg.centerLat = focusLat;
          cfg.centerLng = focusLng;
          cfg.centerAltM = bandSpec.centerAltM;
          cfg.boxHeightMeters = bandSpec.boxHeightM;
          cfg.altitudeLayer = bandSpec.layer;
          cfg.windDirectionDeg = baseDir;
          cfg.windSpeedKnots = weatherEff.effectiveSpeedKnots * bandSpec.speedMultiplier;
          cfg.turbulenceIntensity = weatherEff.effectiveTurbulence;
          cfg.weather = weatherNow;
          cfg.radiusMeters = isPilotNow
            ? 1250
            : clamp(camHeightM * 0.45, 2200, 110_000);
          cfg.count = windPrim.maxParticles;

          const widthScale = isPilotNow
            ? 8.5 * weatherEff.ribbonThicknessMultiplier
            : clamp(camHeightM * 0.0042, 9, 420) * weatherEff.ribbonThicknessMultiplier;
          const densityMult = clamp(envNow.windDensityScale ?? 1, 0.35, 1.0);
          windPrim.stepAndPack(
            cfg,
            windDtSec,
            now / 1000,
            directives.particleDensity * directives.gpuParticleBudgetScale * densityMult,
            widthScale,
            directives.cullPrimitives,
          );
          return true;
        };

        // Determine if unified Pilot camera render will govern this frame's render request
        const unifiedPilotFrame =
          appModeRef.current === 'pilot' &&
          !vrModeActiveRef.current &&
          Boolean(pilotTargetVehicleRef.current) &&
          !replayPoseRef.current &&
          (!spectatingPlayerRef.current || spectatorModeRef.current === 'off');

        if (!unifiedPilotFrame) {
          windAccumMs += frameDeltaMs;
          const swMinIdle = Math.max(85, Math.min(180, swGpuPaceMs * 0.32));
          const renderBusySw =
            isSoftwareGlRef.current &&
            ((pendingRenderAtRef.current > 0 && now - pendingRenderAtRef.current < 420) ||
              (lastPostRenderAtRef.current > 0 && now - lastPostRenderAtRef.current < swMinIdle));
          if (!renderBusySw && windAccumMs >= Math.max(directives.windIntervalMs, isSoftwareGlRef.current ? swGpuPaceMs : 0)) {
            const windDt = Math.min(0.1, windAccumMs / 1000);
            windAccumMs = 0;
            lastWindStepTs = now;
            const simSecNow = now / 1000;
            const didWind = stepAndPackVolumetricWind(windDt);
            const didPrecip = weatherManagerRef.current?.advancePrecipitationShader(simSecNow) ?? false;
            contrailGpuPrimitiveRef.current?.advanceTime(simSecNow);
            if (didWind || didPrecip) {
              pendingRenderAtRef.current = now;
              swRequestedRenderPrevTick = true;
              viewer.scene.requestRender();
            }
          }
        }

        // 2. Spectator Follow / ATC Tower View
        const specTarget = spectatingPlayerRef.current;
        const specMode = spectatorModeRef.current;
        if (specTarget && specMode !== 'off') {
          const targetVisAlt = Math.max(
            specTarget.altitudeM * exag,
            visualGroundAt(specTarget.lat, specTarget.lng) + 25,
          );
          if (specMode === 'tower') {
            let bestAirport = WORLD_AIRPORTS[0];
            let bestDist = Infinity;
            for (const ap of WORLD_AIRPORTS) {
              const d = haversineMeters(specTarget.lat, specTarget.lng, ap.lat, ap.lng);
              if (d < bestDist) {
                bestDist = d;
                bestAirport = ap;
              }
            }
            const towerLat = bestAirport.lat + 0.004;
            const towerLng = bestAirport.lng + 0.004;
            const towerAlt = visualGroundAt(towerLat, towerLng) + 58;
            const dy = (specTarget.lat - towerLat) * 111_320;
            const dx =
              (specTarget.lng - towerLng) *
              111_320 *
              Math.max(0.2, Math.cos((towerLat * Math.PI) / 180));
            const horiz = Math.max(20, Math.hypot(dx, dy));
            const aimHdg = Cesium.Math.toDegrees(Math.atan2(dx, dy));
            const aimPitch = Cesium.Math.toDegrees(Math.atan2(targetVisAlt - towerAlt, horiz));
            viewer.camera.setView({
              destination: Cesium.Cartesian3.fromDegrees(
                towerLng,
                towerLat,
                towerAlt,
                undefined,
                pilotCamDestScratchRef.current,
              ),
              orientation: {
                heading: Cesium.Math.toRadians(normalizeAngleDeg(aimHdg)),
                pitch: Cesium.Math.toRadians(Math.max(-80, Math.min(35, aimPitch))),
                roll: 0,
              },
            });
          } else {
            const hdgRad = Cesium.Math.toRadians(specTarget.headingDeg);
            const backM = 110;
            const camLat = specTarget.lat - (Math.cos(hdgRad) * backM) / 111_320;
            const camLng =
              specTarget.lng -
              (Math.sin(hdgRad) * backM) / (111_320 * Math.max(0.2, Math.cos((specTarget.lat * Math.PI) / 180)));
            const camAlt = Math.max(targetVisAlt + 22, visualGroundAt(camLat, camLng) + 12);
            viewer.camera.setView({
              destination: Cesium.Cartesian3.fromDegrees(
                camLng,
                camLat,
                camAlt,
                undefined,
                pilotCamDestScratchRef.current,
              ),
              orientation: {
                heading: Cesium.Math.toRadians(normalizeAngleDeg(specTarget.headingDeg)),
                pitch: Cesium.Math.toRadians(-11),
                roll: 0,
              },
            });
          }
          viewer.scene.requestRender();
        } else if (replayPoseRef.current) {
          // 3. 3D Blackbox Ghost Aircraft Replay
          const rp = replayPoseRef.current;
          const ghostAlt = Math.max(rp.altitudeM, visualGroundAt(rp.lat, rp.lng) + 4);
          const pos = Cesium.Cartesian3.fromDegrees(
            rp.lng,
            rp.lat,
            ghostAlt,
            undefined,
            pilotPosScratchRef.current,
          );
          const hpr = pilotHprScratchRef.current;
          hpr.heading = Cesium.Math.toRadians(rp.headingDeg - 90);
          hpr.pitch = -Cesium.Math.toRadians(rp.pitchDeg);
          hpr.roll = Cesium.Math.toRadians(rp.rollDeg);
          const orientation = Cesium.Transforms.headingPitchRollQuaternion(
            pos,
            hpr,
            undefined,
            undefined,
            pilotQuatScratchRef.current,
          );
          if (!ghostEntityRef.current) {
            ghostEntityRef.current = viewer.entities.add({
              id: 'blackbox-ghost-replay',
              name: 'Blackbox Ghost',
              position: Cesium.Cartesian3.clone(pos),
              orientation: Cesium.Quaternion.clone(orientation),
              model: {
                uri: getVehicleModelUri('aeroplane', '#22d3ee'),
                scale: 4.5,
                minimumPixelSize: 96,
                maximumScale: 220,
                color: Cesium.Color.fromCssColorString('#67e8f9').withAlpha(0.76),
                colorBlendMode: Cesium.ColorBlendMode.MIX,
                colorBlendAmount: 0.45,
                enableVerticalExaggeration: false,
              },
            });
          } else {
            ghostEntityRef.current.show = true;
            if (ghostEntityRef.current.position instanceof Cesium.ConstantPositionProperty) {
              ghostEntityRef.current.position.setValue(pos);
            } else {
              ghostEntityRef.current.position = new Cesium.ConstantPositionProperty(
                Cesium.Cartesian3.clone(pos),
              );
            }
            if (ghostEntityRef.current.orientation instanceof Cesium.ConstantProperty) {
              ghostEntityRef.current.orientation.setValue(orientation);
            } else {
              ghostEntityRef.current.orientation = new Cesium.ConstantProperty(
                Cesium.Quaternion.clone(orientation),
              );
            }
          }
          const anchor = replayAnchorSampleRef.current ?? rp;
          const groundUnder = visualGroundAt(rp.lat, rp.lng);
          const camPose = computeReplayCameraPose(
            rp,
            anchor,
            replayCameraModeRef.current,
            groundUnder,
          );
          viewer.camera.setView({
            destination: Cesium.Cartesian3.fromDegrees(
              camPose.lng,
              camPose.lat,
              camPose.altitudeM,
              undefined,
              pilotCamDestScratchRef.current,
            ),
            orientation: {
              heading: Cesium.Math.toRadians(camPose.headingDeg),
              pitch: Cesium.Math.toRadians(camPose.pitchDeg),
              roll: 0,
            },
          });
          viewer.scene.requestRender();
        } else {
          if (ghostEntityRef.current) {
            ghostEntityRef.current.show = false;
          }

          // 4. Synchronized 60fps Pilot Mode Camera + Vehicle Interpolation (Zero-GC scratch buffers + terrain clearance smoothing)
          const targetEntry = pilotTargetVehicleRef.current;
          if (appModeRef.current === 'pilot' && targetEntry && !vrModeActiveRef.current) {
            const targetVeh = targetEntry.vehicle;
            const elapsedSinceSnap = Math.max(0, (now - targetEntry.sampledAtMs) / 1000);
            const prevPose =
              smoothVehiclePoseRef.current?.vehicleId === targetVeh.id
                ? smoothVehiclePoseRef.current.pose
                : null;
            const nextPose = stepInterpolatedVehiclePose(
              prevPose,
              targetVeh,
              poseDt,
              elapsedSinceSnap,
            );
            smoothVehiclePoseRef.current = { vehicleId: targetVeh.id, pose: nextPose };

            const vehRawGround = visualGroundAt(nextPose.lat, nextPose.lng);
            const visAlt = computeVisualVehicleAltM(targetVeh.type, nextPose.altitudeM, vehRawGround, exag);

            const entity = vehicleEntitiesRef.current.get(targetVeh.id);
            if (entity) {
              const pos = Cesium.Cartesian3.fromDegrees(
                nextPose.lng,
                nextPose.lat,
                visAlt,
                undefined,
                pilotPosScratchRef.current,
              );
              const bankRad = Cesium.Math.toRadians(
                targetVeh.type === 'bike' ? nextPose.leanDeg : nextPose.rollDeg,
              );
              const hpr = pilotHprScratchRef.current;
              hpr.heading = Cesium.Math.toRadians(nextPose.headingDeg - 90);
              hpr.pitch = -Cesium.Math.toRadians(nextPose.pitchDeg);
              hpr.roll = bankRad;
              const orientation = Cesium.Transforms.headingPitchRollQuaternion(
                pos,
                hpr,
                undefined,
                undefined,
                pilotQuatScratchRef.current,
              );
              if (entity.position instanceof Cesium.ConstantPositionProperty) {
                entity.position.setValue(pos);
              } else {
                entity.position = new Cesium.ConstantPositionProperty(Cesium.Cartesian3.clone(pos));
              }
              if (entity.orientation instanceof Cesium.ConstantProperty) {
                entity.orientation.setValue(orientation);
              } else {
                entity.orientation = new Cesium.ConstantProperty(
                  Cesium.Quaternion.clone(orientation),
                );
              }
              if (entity.billboard) {
                const rot = -Cesium.Math.toRadians(nextPose.headingDeg);
                if (entity.billboard.rotation instanceof Cesium.ConstantProperty) {
                  entity.billboard.rotation.setValue(rot);
                } else {
                  entity.billboard.rotation = new Cesium.ConstantProperty(rot);
                }
              }
            }

            const camView = environmentRef.current.pilotCameraView;
            const smoothVisualGround = (lat: number, lng: number): number => {
              const raw = visualGroundAt(lat, lng);
              // Keep road/surface vehicle cameras tight on road/waterbed while smoothing air camera over jagged ridges
              if (targetVeh.type === 'car' || targetVeh.type === 'bike' || camView === 'road') {
                return raw;
              }
              const smoothed = stepSmoothedTerrainClearance(smoothGroundFloorRef.current, raw, dt);
              smoothGroundFloorRef.current = smoothed;
              return smoothed;
            };

            const desiredCam = computePilotCameraPose(
              nextPose,
              targetVeh.type,
              camView,
              smoothVisualGround,
              exag,
              now,
            );
            const targetCam = {
              ...desiredCam,
              vehicleId: targetVeh.id,
              camView,
            };
            pilotTargetCamRef.current = targetCam;

            const prevCam = smoothCamRef.current;
            const sameContext =
              prevCam !== null &&
              prevCam.vehicleId === targetCam.vehicleId &&
              prevCam.camView === targetCam.camView;
            const camRate = camView === 'cinematic' || camView === 'showcase' ? 14 : 20;
            const alpha = sameContext ? Math.min(1, 1 - Math.exp(-camRate * dt)) : 1;

            const lerpScalar = (a: number, b: number, k: number) => a + (b - a) * k;

            const nextCam =
              !sameContext || !prevCam
                ? targetCam
                : {
                    lat: targetCam.lat,
                    lng: targetCam.lng,
                    altM: targetCam.altM,
                    headingDeg: targetCam.headingDeg,
                    pitchDeg: targetCam.pitchDeg,
                    rollDeg: lerpScalar(prevCam.rollDeg, targetCam.rollDeg, alpha),
                    vehicleId: targetCam.vehicleId,
                    camView: targetCam.camView,
                  };
            smoothCamRef.current = nextCam;

            const vrOffset =
              camView === 'cockpit'
                ? vrHeadRef.current
                : { yawDeg: 0, pitchDeg: 0, rollDeg: 0 };

            const camChanged =
              !lastAppliedCam ||
              Math.abs(lastAppliedCam.lat - nextCam.lat) > 2e-7 ||
              Math.abs(lastAppliedCam.lng - nextCam.lng) > 2e-7 ||
              Math.abs(lastAppliedCam.altM - nextCam.altM) > 0.03 ||
              Math.abs(lastAppliedCam.headingDeg - nextCam.headingDeg) > 0.02 ||
              Math.abs(lastAppliedCam.pitchDeg - nextCam.pitchDeg) > 0.02 ||
              Math.abs(lastAppliedCam.rollDeg - nextCam.rollDeg) > 0.02;

            const swMinIdle = Math.max(90, Math.min(200, swGpuPaceMs * 0.35));
            const renderBusySw =
              isSoftwareGlRef.current &&
              ((pendingRenderAtRef.current > 0 && now - pendingRenderAtRef.current < 420) ||
                (lastPostRenderAtRef.current > 0 && now - lastPostRenderAtRef.current < swMinIdle));
            const adaptiveSpacingMs = isSoftwareGlRef.current
              ? Math.max(
                  directives.pilotRenderIntervalMs,
                  swGpuPaceMs * 1.15,
                  Math.min(280, lastRenderCostMsRef.current * 1.45),
                )
              : directives.pilotRenderIntervalMs;
            const effectiveWindIntervalMs = isSoftwareGlRef.current
              ? Math.max(directives.windIntervalMs, adaptiveSpacingMs)
              : directives.windIntervalMs;
            const precipDueInPilot =
              Boolean(weatherManagerRef.current?.isPrecipitationActive()) &&
              now - lastWindStepTs >= effectiveWindIntervalMs;
            const windDueInPilot =
              (environmentRef.current.windParticlesEnabled !== false || precipDueInPilot) &&
              now - lastWindStepTs >= effectiveWindIntervalMs;

            if (!renderBusySw && ((camChanged && now - lastPilotRenderTs >= adaptiveSpacingMs) || windDueInPilot)) {
              const windDt = Math.max(0.008, Math.min(0.1, (now - lastWindStepTs) / 1000));
              lastWindStepTs = now;
              const simSecNow = now / 1000;
              const didWind = stepAndPackVolumetricWind(windDt);
              const didPrecip = weatherManagerRef.current?.advancePrecipitationShader(simSecNow) ?? false;
              contrailGpuPrimitiveRef.current?.advanceTime(simSecNow);

              if (camChanged) {
                lastPilotRenderTs = now;
                lastAppliedCam = {
                  lat: nextCam.lat,
                  lng: nextCam.lng,
                  altM: nextCam.altM,
                  headingDeg: nextCam.headingDeg,
                  pitchDeg: nextCam.pitchDeg,
                  rollDeg: nextCam.rollDeg,
                };
                if (
                  !photoFovOverrideRef.current &&
                  (camView === 'chase' || camView === 'cockpit') &&
                  viewer.camera.frustum instanceof Cesium.PerspectiveFrustum &&
                  typeof viewer.camera.frustum.fov === 'number'
                ) {
                  const targetFovDeg = 60 + clamp((nextPose.speedKnots - 140) / 360, 0, 1) * 7.5;
                  const targetFovRad = Cesium.Math.toRadians(targetFovDeg);
                  if (Math.abs(viewer.camera.frustum.fov - targetFovRad) > 0.003) {
                    viewer.camera.frustum.fov = targetFovRad;
                  }
                }
                viewer.camera.setView({
                  destination: Cesium.Cartesian3.fromDegrees(
                    nextCam.lng,
                    nextCam.lat,
                    nextCam.altM,
                    undefined,
                    pilotCamDestScratchRef.current,
                  ),
                  orientation: {
                    heading: Cesium.Math.toRadians(
                      normalizeAngleDeg(nextCam.headingDeg + vrOffset.yawDeg),
                    ),
                    pitch: Cesium.Math.toRadians(
                      Math.max(-85, Math.min(85, nextCam.pitchDeg + vrOffset.pitchDeg)),
                    ),
                    roll: Cesium.Math.toRadians(
                      Math.max(-65, Math.min(65, nextCam.rollDeg + vrOffset.rollDeg)),
                    ),
                  },
                });
                if (now - lastTrailSyncAtRef.current >= 42) {
                  lastTrailSyncAtRef.current = now;
                  syncVehicleTrailPrimitive(viewer, {
                    vehicleId: targetVeh.id,
                    lng: nextPose.lng,
                    lat: nextPose.lat,
                    altM: nextPose.altitudeM,
                    headingDeg: nextPose.headingDeg,
                  });
                }
              } else if ((didWind || didPrecip) && now - lastTrailSyncAtRef.current >= 42) {
                lastTrailSyncAtRef.current = now;
                syncVehicleTrailPrimitive(viewer, {
                  vehicleId: targetVeh.id,
                  lng: nextPose.lng,
                  lat: nextPose.lat,
                  altM: nextPose.altitudeM,
                  headingDeg: nextPose.headingDeg,
                });
              }

              if (camChanged || didWind || didPrecip) {
                pendingRenderAtRef.current = now;
                swRequestedRenderPrevTick = true;
                viewer.scene.requestRender();
              }
            }
          }
        }
        rafId = window.requestAnimationFrame(stepCameraGlide);
      };

      rafId = window.requestAnimationFrame(stepCameraGlide);
      return () => {
        window.cancelAnimationFrame(rafId);
      };
    }, [
      paused,
      appMode,
      environment.windParticlesEnabled,
      environment.windAltitudeLayer,
      environment.windSpeedOverrideKnots,
      environment.windDirectionOverrideDeg,
      environment.turbulenceOverride,
      environment.windDensityScale,
      environment.weather,
      Boolean(replayPose),
      Boolean(spectatingPlayer),
      spectatorMode,
    ]);

    // Render static 3D Waypoint Pins + Ground-Anchor Stems only when route, vehicle selection, or exaggeration changes (zero 15Hz rebuild churn)
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;

      for (const ent of waypointEntitiesRef.current) {
        viewer.entities.remove(ent);
      }
      waypointEntitiesRef.current = [];

      if (waypoints.length === 0) {
        viewer.scene.requestRender();
        return;
      }

      const exag = Math.max(0.01, viewer.scene.verticalExaggeration || 1);
      const active =
        vehiclesRef.current.find((v) => v.id === selectedVehicleId) ?? vehiclesRef.current[0];
      const accentHex = active?.liveryColor || active?.color || '#38bdf8';
      const isAir = active
        ? active.type === 'aeroplane' ||
          active.type === 'fighter' ||
          active.type === 'helicopter' ||
          active.type === 'balloon'
        : true;

      const created: Cesium.Entity[] = [];
      for (const wp of waypoints) {
        const groundVis = sampleVisualElevationInternal(wp.lat, wp.lng);
        const markerAlt = isAir
          ? Math.max(wp.targetAltM, groundVis + Math.max(140, wp.targetAltM - groundVis / exag))
          : groundVis + 22;

        const iconUri = createWaypointMarkerSvg(wp.index, accentHex);
        created.push(
          viewer.entities.add({
            id: `waypoint-pin-${wp.id}`,
            position: Cesium.Cartesian3.fromDegrees(wp.lng, wp.lat, markerAlt),
            billboard: {
              image: iconUri,
              width: 34,
              height: 40,
              verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
            label: {
              text: `${wp.label} · ${Math.round(wp.elevationM)}m`,
              font: '600 10.5px "JetBrains Mono", monospace',
              fillColor: Cesium.Color.fromCssColorString('#f8fafc'),
              outlineColor: Cesium.Color.fromCssColorString('#060a12'),
              outlineWidth: 3,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              pixelOffset: new Cesium.Cartesian2(0, -44),
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
          }),
        );

        created.push(
          viewer.entities.add({
            id: `waypoint-stem-${wp.id}`,
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArrayHeights([
                wp.lng,
                wp.lat,
                groundVis,
                wp.lng,
                wp.lat,
                markerAlt,
              ]),
              width: 1.5,
              material: Cesium.Color.fromCssColorString(accentHex).withAlpha(0.6),
            },
          }),
        );
      }

      waypointEntitiesRef.current = created;
      viewer.scene.requestRender();
    }, [waypoints, selectedVehicleId, terrainExaggeration]);

    // Update live dashed 3D path-line in-place without rebuilding waypoint pin entities
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;

      if (waypoints.length === 0) {
        if (waypointPathEntityRef.current) {
          viewer.entities.remove(waypointPathEntityRef.current);
          waypointPathEntityRef.current = null;
          viewer.scene.requestRender();
        }
        return;
      }

      const exag = Math.max(0.01, viewer.scene.verticalExaggeration || 1);
      const active = vehicles.find((v) => v.id === selectedVehicleId) ?? vehicles[0];
      const accentHex = active?.liveryColor || active?.color || '#38bdf8';
      const isAir = active
        ? active.type === 'aeroplane' ||
          active.type === 'fighter' ||
          active.type === 'helicopter' ||
          active.type === 'balloon'
        : true;

      const pathCoords: number[] = [];
      if (active) {
        const activeGroundVis = sampleVisualElevationInternal(active.lat, active.lng);
        const activeVisAlt = computeVisualVehicleAltM(active.type, active.altitudeM, activeGroundVis, exag);
        pathCoords.push(active.lng, active.lat, activeVisAlt);
      }

      for (const wp of waypoints) {
        const groundVis = sampleVisualElevationInternal(wp.lat, wp.lng);
        const markerAlt = isAir
          ? Math.max(wp.targetAltM, groundVis + Math.max(140, wp.targetAltM - groundVis / exag))
          : groundVis + 22;
        pathCoords.push(wp.lng, wp.lat, markerAlt);
      }

      if (pathCoords.length >= 6) {
        const positions = Cesium.Cartesian3.fromDegreesArrayHeights(pathCoords);
        if (!waypointPathEntityRef.current) {
          waypointPathEntityRef.current = viewer.entities.add({
            id: 'waypoint-active-path',
            polyline: {
              positions,
              width: 3.5,
              material: new Cesium.PolylineDashMaterialProperty({
                color: Cesium.Color.fromCssColorString(accentHex).withAlpha(0.95),
                gapColor: Cesium.Color.fromCssColorString('#0ea5e9').withAlpha(0.18),
                dashLength: 18,
              }),
            },
          });
        } else if (waypointPathEntityRef.current.polyline) {
          if (waypointPathEntityRef.current.polyline.positions instanceof Cesium.ConstantProperty) {
            waypointPathEntityRef.current.polyline.positions.setValue(positions);
          } else {
            waypointPathEntityRef.current.polyline.positions = new Cesium.ConstantProperty(positions);
          }
        }
      } else if (waypointPathEntityRef.current) {
        viewer.entities.remove(waypointPathEntityRef.current);
        waypointPathEntityRef.current = null;
      }

      if (appMode !== 'pilot') {
        viewer.scene.requestRender();
      }
    }, [waypoints, vehicles, selectedVehicleId, terrainExaggeration, appMode]);

    // Render live 3D SAM Interceptor Missiles & glowing exhaust smoke plumes
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;

      const activeIds = new Set<string>();
      const missileUri = getMissileModelUri();

      for (const m of missiles) {
        if (m.status !== 'tracking') continue;
        activeIds.add(m.id);

        const groundVis = sampleVisualElevationInternal(m.lat, m.lng);
        const visAlt = Math.max(m.altitudeM, groundVis + 8);
        const pos = Cesium.Cartesian3.fromDegrees(
          m.lng,
          m.lat,
          visAlt,
          undefined,
          vehiclePosScratchRef.current,
        );
        const hpr = vehicleHprScratchRef.current;
        hpr.heading = Cesium.Math.toRadians(m.headingDeg - 90);
        hpr.pitch = -Cesium.Math.toRadians(m.pitchDeg);
        hpr.roll = 0;
        const orientation = Cesium.Transforms.headingPitchRollQuaternion(
          pos,
          hpr,
          undefined,
          undefined,
          vehicleQuatScratchRef.current,
        );

        let ent = missileEntitiesRef.current.get(m.id);
        if (!ent) {
          ent = viewer.entities.add({
            id: `interceptor-missile-${m.id}`,
            position: Cesium.Cartesian3.clone(pos),
            orientation: Cesium.Quaternion.clone(orientation),
            model: {
              uri: missileUri,
              scale: 5.2,
              minimumPixelSize: 34,
              maximumScale: 160,
              enableVerticalExaggeration: false,
              runAnimations: false,
              shadows: Cesium.ShadowMode.DISABLED,
            },
            label: {
              text: `SAM ${m.id.slice(-4)} · ${Math.round(m.speedKnots)}KT`,
              font: '700 10px "JetBrains Mono", monospace',
              fillColor: Cesium.Color.fromCssColorString('#fb7185'),
              outlineColor: Cesium.Color.fromCssColorString('#060a12'),
              outlineWidth: 3,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              pixelOffset: new Cesium.Cartesian2(0, -24),
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
          });
          missileEntitiesRef.current.set(m.id, ent);
        } else {
          if (ent.position instanceof Cesium.ConstantPositionProperty) {
            ent.position.setValue(pos);
          } else {
            ent.position = new Cesium.ConstantPositionProperty(Cesium.Cartesian3.clone(pos));
          }
          if (ent.orientation instanceof Cesium.ConstantProperty) {
            ent.orientation.setValue(orientation);
          } else {
            ent.orientation = new Cesium.ConstantProperty(Cesium.Quaternion.clone(orientation));
          }
          if (ent.label) {
            const nextLabel = `SAM ${m.id.slice(-4)} · ${Math.round(m.speedKnots)}KT`;
            if (ent.label.text instanceof Cesium.ConstantProperty) {
              if (ent.label.text.getValue() !== nextLabel) {
                ent.label.text.setValue(nextLabel);
              }
            } else {
              ent.label.text = new Cesium.ConstantProperty(nextLabel);
            }
          }
        }

        if (m.trail.length >= 2) {
          const flatTrail: number[] = [];
          for (const pt of m.trail) {
            flatTrail.push(pt[0], pt[1], pt[2]);
          }
          const trailPos = Cesium.Cartesian3.fromDegreesArrayHeights(flatTrail);
          let tEnt = missileTrailEntitiesRef.current.get(m.id);
          if (!tEnt) {
            tEnt = viewer.entities.add({
              id: `interceptor-trail-${m.id}`,
              polyline: {
                positions: trailPos,
                width: 3.5,
                material: Cesium.Color.fromCssColorString('#fb7185').withAlpha(0.85),
              },
            });
            missileTrailEntitiesRef.current.set(m.id, tEnt);
          } else if (tEnt.polyline) {
            if (tEnt.polyline.positions instanceof Cesium.ConstantProperty) {
              tEnt.polyline.positions.setValue(trailPos);
            } else {
              tEnt.polyline.positions = new Cesium.ConstantProperty(trailPos);
            }
          }
        }
      }

      for (const [id, ent] of missileEntitiesRef.current.entries()) {
        if (!activeIds.has(id)) {
          viewer.entities.remove(ent);
          missileEntitiesRef.current.delete(id);
        }
      }
      for (const [id, tEnt] of missileTrailEntitiesRef.current.entries()) {
        if (!activeIds.has(id)) {
          viewer.entities.remove(tEnt);
          missileTrailEntitiesRef.current.delete(id);
        }
      }
      viewer.scene.requestRender();
    }, [missiles, terrainExaggeration, appMode]);

    // Render 3D Mission Checkpoint Rings / Slalom Gates & Cargo Drop Zones
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;

      for (const ent of missionEntitiesRef.current) {
        viewer.entities.remove(ent);
      }
      missionEntitiesRef.current = [];

      if (!activeMission || activeMission.completed) {
        viewer.scene.requestRender();
        return;
      }

      const exag = Math.max(0.01, viewer.scene.verticalExaggeration || 1);
      const metersPerDegLat = 111_320;
      const created: Cesium.Entity[] = [];

      for (const cp of activeMission.mission.checkpoints) {
        const isCurrent = cp.index - 1 === activeMission.currentIndex;
        const isCleared = cp.index - 1 < activeMission.currentIndex;
        const ringColorHex = isCleared ? '#34d399' : isCurrent ? '#22d3ee' : '#f59e0b';
        const ringColor = Cesium.Color.fromCssColorString(ringColorHex);
        const metersPerDegLng = Math.max(
          1e-4,
          metersPerDegLat * Math.cos((cp.lat * Math.PI) / 180),
        );
        const groundVis = sampleVisualElevationInternal(cp.lat, cp.lng);
        const centerAlt =
          activeMission.mission.vehicleType === 'boat' ||
          activeMission.mission.vehicleType === 'car'
            ? groundVis + 22
            : Math.max(cp.targetAltM * exag, groundVis + 65);

        const coords: number[] = [];
        const radiusVis = Math.min(260, Math.max(70, cp.radiusM * 0.35));
        for (let s = 0; s <= 24; s++) {
          const theta = (s / 24) * Math.PI * 2;
          const pLat = cp.lat + (Math.cos(theta) * radiusVis) / metersPerDegLat;
          const pLng = cp.lng + (Math.sin(theta) * radiusVis) / metersPerDegLng;
          coords.push(pLng, pLat, centerAlt);
        }

        created.push(
          viewer.entities.add({
            id: `mission-gate-ring-${cp.id}`,
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArrayHeights(coords),
              width: isCurrent ? 5 : 2.8,
              material: ringColor.withAlpha(isCleared ? 0.35 : isCurrent ? 0.96 : 0.65),
            },
          }),
        );

        created.push(
          viewer.entities.add({
            id: `mission-gate-stem-${cp.id}`,
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArrayHeights([
                cp.lng,
                cp.lat,
                groundVis,
                cp.lng,
                cp.lat,
                centerAlt,
              ]),
              width: 1.5,
              material: ringColor.withAlpha(0.5),
            },
          }),
        );

        created.push(
          viewer.entities.add({
            id: `mission-gate-label-${cp.id}`,
            position: Cesium.Cartesian3.fromDegrees(cp.lng, cp.lat, centerAlt + 28),
            label: {
              text: `${isCleared ? '✓ ' : isCurrent ? '▶ ' : ''}${cp.label}`,
              font: '600 11px "JetBrains Mono", monospace',
              fillColor: ringColor,
              outlineColor: Cesium.Color.fromCssColorString('#060a12'),
              outlineWidth: 3,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              showBackground: true,
              backgroundColor: Cesium.Color.fromCssColorString('#090d14').withAlpha(0.86),
              backgroundPadding: new Cesium.Cartesian2(7, 4),
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
          }),
        );
      }

      missionEntitiesRef.current = created;
      viewer.scene.requestRender();
    }, [activeMission?.mission.id, activeMission?.currentIndex, activeMission?.completed, terrainExaggeration]);

    // Render 3D Tactical Slope Gradient Heatmap & Landing Zone Perimeters on the Globe
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;

      for (const ent of tacticalEntitiesRef.current) {
        viewer.entities.remove(ent);
      }
      tacticalEntitiesRef.current = [];

      if (!environment.tacticalOverlay || appMode !== 'explore' || !tacticalAnalysis) {
        viewer.scene.requestRender();
        return;
      }

      const created: Cesium.Entity[] = [];

      for (let i = 0; i < tacticalAnalysis.gridCells.length; i++) {
        const cell = tacticalAnalysis.gridCells[i];
        const hLat = cell.halfSpanLat ?? 0.0018;
        const hLng = cell.halfSpanLng ?? 0.002;
        const color = Cesium.Color.fromCssColorString(cell.colorHex);
        const hBL = sampleVisualElevationInternal(cell.lat - hLat, cell.lng - hLng) + 14;
        const hBR = sampleVisualElevationInternal(cell.lat - hLat, cell.lng + hLng) + 14;
        const hTR = sampleVisualElevationInternal(cell.lat + hLat, cell.lng + hLng) + 14;
        const hTL = sampleVisualElevationInternal(cell.lat + hLat, cell.lng - hLng) + 14;

        created.push(
          viewer.entities.add({
            id: `tactical-slope-${i}`,
            polygon: {
              hierarchy: Cesium.Cartesian3.fromDegreesArrayHeights([
                cell.lng - hLng,
                cell.lat - hLat,
                hBL,
                cell.lng + hLng,
                cell.lat - hLat,
                hBR,
                cell.lng + hLng,
                cell.lat + hLat,
                hTR,
                cell.lng - hLng,
                cell.lat + hLat,
                hTL,
              ]),
              perPositionHeight: true,
              material: color.withAlpha(0.36),
              outline: true,
              outlineColor: color.withAlpha(0.75),
            },
          }),
        );
      }

      const metersPerDegLat = 111_320;
      for (const lz of tacticalAnalysis.landingZones) {
        const ringColorHex =
          lz.status === 'SUITABLE'
            ? '#34d399'
            : lz.status === 'CAUTION'
              ? '#fbbf24'
              : '#fb7185';
        const ringColor = Cesium.Color.fromCssColorString(ringColorHex);
        const metersPerDegLng = Math.max(
          1e-4,
          metersPerDegLat * Math.cos((lz.lat * Math.PI) / 180),
        );
        const ringCoords: number[] = [];
        const segments = 24;
        for (let s = 0; s <= segments; s++) {
          const theta = (s / segments) * Math.PI * 2;
          const pLat = lz.lat + (Math.cos(theta) * lz.radiusM) / metersPerDegLat;
          const pLng = lz.lng + (Math.sin(theta) * lz.radiusM) / metersPerDegLng;
          const pAlt = sampleVisualElevationInternal(pLat, pLng) + 24;
          ringCoords.push(pLng, pLat, pAlt);
        }

        created.push(
          viewer.entities.add({
            id: `tactical-lz-ring-${lz.id}`,
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArrayHeights(ringCoords),
              width: 3.5,
              material: ringColor.withAlpha(0.95),
            },
          }),
        );

        const centerGroundVis = sampleVisualElevationInternal(lz.lat, lz.lng);
        const centerVis = centerGroundVis + 42;
        created.push(
          viewer.entities.add({
            id: `tactical-lz-stem-${lz.id}`,
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArrayHeights([
                lz.lng,
                lz.lat,
                centerGroundVis + 14,
                lz.lng,
                lz.lat,
                centerVis,
              ]),
              width: 2,
              material: ringColor.withAlpha(0.85),
            },
          }),
        );
        created.push(
          viewer.entities.add({
            id: `tactical-lz-label-${lz.id}`,
            position: Cesium.Cartesian3.fromDegrees(lz.lng, lz.lat, centerVis),
            label: {
              text: `${lz.label} · ${lz.suitabilityPct}% (${lz.slopeDeg.toFixed(1)}°)`,
              font: '600 10.5px "JetBrains Mono", monospace',
              fillColor: ringColor,
              outlineColor: Cesium.Color.fromCssColorString('#060a12'),
              outlineWidth: 3,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
              showBackground: true,
              backgroundColor: Cesium.Color.fromCssColorString('#090d14').withAlpha(0.86),
              backgroundPadding: new Cesium.Cartesian2(7, 4),
              pixelOffset: new Cesium.Cartesian2(0, -10),
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
          }),
        );
      }

      tacticalEntitiesRef.current = created;
      viewer.scene.requestRender();
    }, [environment.tacticalOverlay, appMode, tacticalAnalysis, terrainExaggeration]);

    // Render Restricted Airspace Geofence Rings & Center Beacons in Pilot Mode
    const activePilotVehicle = vehicles.find((v) => v.id === selectedVehicleId);
    const activeBreachZone = activePilotVehicle?.geofenceZoneName ?? null;
    const activeBreached = Boolean(activePilotVehicle?.geofenceBreach);
    const activeZoneLatBucket = Math.round(
      (activePilotVehicle?.lat ?? REGION_PRESETS[0].lat) * 2,
    );
    const activeZoneLngBucket = Math.round(
      (activePilotVehicle?.lng ?? REGION_PRESETS[0].lng) * 2,
    );
    const activePilotOnFinal =
      appMode === 'pilot' && activePilotVehicle
        ? isStabilizedIlsApproach(activePilotVehicle, WORLD_AIRPORTS, 14_000).active
        : false;

    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;

      for (const ent of restrictedEntitiesRef.current) {
        viewer.entities.remove(ent);
      }
      restrictedEntitiesRef.current = [];

      if (appMode !== 'pilot') {
        viewer.scene.requestRender();
        return;
      }

      const exag = Math.max(0.01, viewer.scene.verticalExaggeration || 1);
      const metersPerDegLat = 111_320;
      const created: Cesium.Entity[] = [];

      const activeZoneLat = activeZoneLatBucket * 0.5;
      const activeZoneLng = activeZoneLngBucket * 0.5;

      for (const zone of RESTRICTED_ZONES) {
        if (haversineMeters(activeZoneLat, activeZoneLng, zone.lat, zone.lng) > 220_000) {
          continue;
        }
        const isBreached = activeBreached && activeBreachZone === zone.name;
        const fadeForFinal = activePilotOnFinal && !isBreached;
        const baseColorHex =
          zone.severity === 'prohibited' || isBreached ? '#f43f5e' : '#f59e0b';
        const ringColor = Cesium.Color.fromCssColorString(baseColorHex);
        const metersPerDegLng = Math.max(
          1e-4,
          metersPerDegLat * Math.cos((zone.lat * Math.PI) / 180),
        );
        const coords: number[] = [];
        const segments = 28;
        const ringAltM = Math.max(120, proceduralElevationAt(zone.lat, zone.lng) * exag + 85);
        for (let s = 0; s <= segments; s++) {
          const theta = (s / segments) * Math.PI * 2;
          const pLat = zone.lat + (Math.cos(theta) * zone.radiusM) / metersPerDegLat;
          const pLng = zone.lng + (Math.sin(theta) * zone.radiusM) / metersPerDegLng;
          const pGround = proceduralElevationAt(pLat, pLng) * exag;
          coords.push(pLng, pLat, Math.max(ringAltM, pGround + 45));
        }

        const codeMatch = zone.name.match(/\b([PR]-\d+|Class [A-Z]|TFR)\b/i);
        const shortTag = codeMatch
          ? codeMatch[1].toUpperCase()
          : zone.name.length > 18
            ? `${zone.name.slice(0, 17).trim()}…`
            : zone.name;

        created.push(
          viewer.entities.add({
            id: `restricted-ring-${zone.id}`,
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArrayHeights(coords),
              width: isBreached ? 4.5 : fadeForFinal ? 1.6 : 2.2,
              material: new Cesium.PolylineDashMaterialProperty({
                color: ringColor.withAlpha(isBreached ? 0.98 : fadeForFinal ? 0.24 : 0.68),
                gapColor: Cesium.Color.TRANSPARENT,
                dashLength: 20,
              }),
            },
          }),
        );

        created.push(
          viewer.entities.add({
            id: `restricted-beacon-${zone.id}`,
            position: Cesium.Cartesian3.fromDegrees(zone.lng, zone.lat, ringAltM + 12),
            label: {
              text: `${zone.severity === 'prohibited' ? 'NO-FLY' : 'RSTR'} · ${shortTag}`,
              font: '600 9.5px "JetBrains Mono", monospace',
              fillColor: ringColor.withAlpha(fadeForFinal ? 0.22 : 1.0),
              outlineColor: Cesium.Color.fromCssColorString('#060a12').withAlpha(
                fadeForFinal ? 0.16 : 0.95,
              ),
              outlineWidth: 2.5,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              showBackground: true,
              backgroundColor: Cesium.Color.fromCssColorString('#090d14').withAlpha(
                fadeForFinal ? 0.14 : 0.78,
              ),
              backgroundPadding: new Cesium.Cartesian2(5, 2),
              pixelOffset: new Cesium.Cartesian2(0, -14),
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(600, 18000),
              disableDepthTestDistance: 3500,
            },
          }),
        );
      }

      restrictedEntitiesRef.current = created;
      viewer.scene.requestRender();

      return () => {
        if (!viewer.isDestroyed()) {
          for (const ent of created) {
            viewer.entities.remove(ent);
          }
        }
      };
    }, [
      appMode,
      activeBreachZone,
      activeBreached,
      terrainExaggeration,
      activeZoneLatBucket,
      activeZoneLngBucket,
      activePilotOnFinal,
    ]);

    // Sync Remote Multiplayer Players on the Cesium Globe in real time
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;

      const exag = Math.max(0.01, viewer.scene.verticalExaggeration || 1);
      const activeIds = new Set(remotePlayers.map((rp) => rp.pilotId));

      // Remove disconnected remote pilots
      for (const [id, entity] of remoteEntitiesRef.current.entries()) {
        if (!activeIds.has(id)) {
          viewer.entities.remove(entity);
          remoteEntitiesRef.current.delete(id);
          remoteTrailHistoryRef.current.delete(id);
        }
      }
      for (const [id, trailEnt] of remoteTrailEntitiesRef.current.entries()) {
        if (!activeIds.has(id)) {
          viewer.entities.remove(trailEnt);
          remoteTrailEntitiesRef.current.delete(id);
        }
      }

      for (const rp of remotePlayers) {
        const gVis = sampleVisualElevationInternal(rp.lat, rp.lng);
        const visAlt =
          rp.vehicleType === 'car' || rp.vehicleType === 'bike'
            ? gVis + 0.8
            : rp.vehicleType === 'boat'
              ? Math.max(rp.altitudeM * exag, gVis) + 0.8
              : Math.max(rp.altitudeM, gVis + 42);
        const pos = Cesium.Cartesian3.fromDegrees(rp.lng, rp.lat, visAlt);
        const hpr = new Cesium.HeadingPitchRoll(
          Cesium.Math.toRadians(rp.headingDeg - 90),
          -Cesium.Math.toRadians(rp.pitchDeg),
          Cesium.Math.toRadians(rp.rollDeg),
        );
        const orientation = Cesium.Transforms.headingPitchRollQuaternion(pos, hpr);
        const altVal =
          environment.unitSystem === 'imperial'
            ? `${Math.round(rp.altitudeM * 3.28084)}ft`
            : `${Math.round(rp.altitudeM)}m`;
        const spdVal =
          environment.unitSystem === 'imperial'
            ? `${Math.round(rp.speedKnots * 1.15078)}mph`
            : `${Math.round(rp.speedKnots)}kt`;
        const labelText = `[MP] ${rp.callsign} · ${spdVal} · ${altVal}`;

        let ent = remoteEntitiesRef.current.get(rp.pilotId);
        if (!ent) {
          ent = viewer.entities.add({
            id: `mp-vehicle-${rp.pilotId}`,
            name: rp.callsign,
            position: pos,
            orientation,
            model: {
              uri: getVehicleModelUri(rp.vehicleType, rp.color),
              scale: 4.2,
              minimumPixelSize: 52,
              maximumScale: 240,
              enableVerticalExaggeration: false,
              runAnimations: false,
              incrementallyLoadTextures: false,
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 180000),
            },
            billboard: {
              image: createVehicleIconSvg(rp.vehicleType, rp.color, true),
              width: 32,
              height: 32,
              rotation: -Cesium.Math.toRadians(rp.headingDeg),
              alignedAxis: Cesium.Cartesian3.UNIT_Z,
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(
                180000,
                Number.POSITIVE_INFINITY,
              ),
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
            label: {
              text: labelText,
              font: '600 11px "JetBrains Mono", monospace',
              fillColor: Cesium.Color.fromCssColorString(rp.color),
              outlineColor: Cesium.Color.fromCssColorString('#060a12'),
              outlineWidth: 3,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
              showBackground: true,
              backgroundColor: Cesium.Color.fromCssColorString('#090d14').withAlpha(0.88),
              backgroundPadding: new Cesium.Cartesian2(7, 4),
              pixelOffset: new Cesium.Cartesian2(0, -34),
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
              show: true,
            },
          });
          remoteEntitiesRef.current.set(rp.pilotId, ent);
        } else {
          ent.position = new Cesium.ConstantPositionProperty(pos);
          ent.orientation = new Cesium.ConstantProperty(orientation);
          if (ent.billboard) {
            ent.billboard.rotation = new Cesium.ConstantProperty(-Cesium.Math.toRadians(rp.headingDeg));
          }
          if (ent.label) {
            ent.label.text = new Cesium.ConstantProperty(labelText);
          }
        }

        // Update remote player trail polyline
        const history = remoteTrailHistoryRef.current.get(rp.pilotId) ?? [];
        const last = history[history.length - 1];
        if (
          !last ||
          Math.abs(last[0] - rp.lng) > 0.00018 ||
          Math.abs(last[1] - rp.lat) > 0.00018 ||
          Math.abs(last[2] - visAlt) > 12
        ) {
          history.push([rp.lng, rp.lat, visAlt]);
          if (history.length > 42) history.shift();
          remoteTrailHistoryRef.current.set(rp.pilotId, history);
        }
        if (history.length >= 2) {
          const flat: number[] = [];
          for (const pt of history) {
            flat.push(pt[0], pt[1], pt[2]);
          }
          const positions = Cesium.Cartesian3.fromDegreesArrayHeights(flat);
          let trailEnt = remoteTrailEntitiesRef.current.get(rp.pilotId);
          if (!trailEnt) {
            trailEnt = viewer.entities.add({
              id: `mp-trail-${rp.pilotId}`,
              polyline: {
                positions,
                width: 2.8,
                material: new Cesium.PolylineDashMaterialProperty({
                  color: Cesium.Color.fromCssColorString(rp.color).withAlpha(0.82),
                  gapColor: Cesium.Color.TRANSPARENT,
                  dashLength: 14,
                }),
              },
            });
            remoteTrailEntitiesRef.current.set(rp.pilotId, trailEnt);
          } else if (trailEnt.polyline) {
            trailEnt.polyline.positions = new Cesium.ConstantProperty(positions);
          }
        }
      }

      viewer.scene.requestRender();
    }, [remotePlayers, terrainExaggeration, environment.unitSystem]);

    // Immersive VR Mode: WebXR API head-tracking + stereoscopic rendering & dynamic terrain LOD reduction
    useEffect(() => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.isDestroyed()) return;

      const vrActiveNow = Boolean(vrModeActive && appMode === 'pilot');
      const directives = computeRenderEngineDirectives(
        adaptiveQualityRef.current,
        isSoftwareGlRef.current,
        appMode,
        vrActiveNow,
        typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      );
      applyRenderDirectives(viewer, directives);

      if (!vrActiveNow) {
        vrHeadRef.current = { yawDeg: 0, pitchDeg: 0, rollDeg: 0 };
        setVrStatus('off');
        onVrStatusChangeRef.current?.('off', {
          terrainSse: directives.terrainSse,
          yawDeg: 0,
          pitchDeg: 0,
        });
        viewer.scene.requestRender();
        return;
      }

      let cancelled = false;
      let activeSession: {
        end: () => Promise<void>;
        requestAnimationFrame: (cb: (t: number, frame: unknown) => void) => number;
        updateRenderState: (state: unknown) => void;
        requestReferenceSpace: (type: string) => Promise<unknown>;
      } | null = null;
      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      let prevHeading = 0;

      const emitStatus = (status: VrModeStatus) => {
        if (cancelled) return;
        setVrStatus(status);
        onVrStatusChangeRef.current?.(status, {
          terrainSse: directives.terrainSse,
          yawDeg: Math.round(vrHeadRef.current.yawDeg),
          pitchDeg: Math.round(vrHeadRef.current.pitchDeg),
        });
      };

      emitStatus('preview-stereo');

      // Desktop stereoscopic head-tracking drag & orientation fallback
      const canvasEl = viewer.canvas;
      const onPointerDown = (e: PointerEvent) => {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
      };
      const onPointerMove = (e: PointerEvent) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        vrHeadRef.current.yawDeg = Math.max(
          -110,
          Math.min(110, vrHeadRef.current.yawDeg + dx * 0.22),
        );
        vrHeadRef.current.pitchDeg = Math.max(
          -60,
          Math.min(60, vrHeadRef.current.pitchDeg - dy * 0.18),
        );
        emitStatus(activeSession ? 'webxr-active' : 'preview-stereo');
      };
      const onPointerUp = () => {
        dragging = false;
      };
      const onDeviceOrientation = (e: DeviceOrientationEvent) => {
        if (e.alpha === null && e.beta === null) return;
        if (prevHeading === 0 && typeof e.alpha === 'number') {
          prevHeading = e.alpha;
        }
        if (typeof e.alpha === 'number') {
          const delta = ((((e.alpha - prevHeading) % 360) + 540) % 360) - 180;
          vrHeadRef.current.yawDeg = Math.max(-95, Math.min(95, -delta * 0.65));
        }
        if (typeof e.beta === 'number') {
          vrHeadRef.current.pitchDeg = Math.max(-45, Math.min(45, (e.beta - 45) * 0.55));
        }
      };

      canvasEl.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('deviceorientation', onDeviceOrientation);

      // Probe & attach native WebXR immersive-vr session when headset hardware is present
      void (async () => {
        const probe = await detectWebXrAvailability();
        if (cancelled || !probe.supported) return;
        const nav = navigator as Navigator & {
          xr?: {
            requestSession: (mode: string, opts?: Record<string, unknown>) => Promise<typeof activeSession>;
          };
        };
        if (!nav.xr) return;

        try {
          const session = await nav.xr.requestSession('immersive-vr', {
            optionalFeatures: ['local-floor', 'local'],
          });
          if (cancelled || !session) {
            await session?.end().catch(() => {});
            return;
          }
          activeSession = session;
          const gl =
            (viewer.canvas.getContext('webgl2') as (WebGL2RenderingContext & { makeXRCompatible?: () => Promise<void> }) | null) ||
            (viewer.canvas.getContext('webgl') as (WebGLRenderingContext & { makeXRCompatible?: () => Promise<void> }) | null);
          if (gl?.makeXRCompatible) {
            await gl.makeXRCompatible();
          }
          const XRWebGLLayerCtor = (window as unknown as { XRWebGLLayer?: new (s: unknown, g: unknown) => { framebuffer: WebGLFramebuffer | null; getViewport: (v: unknown) => { x: number; y: number; width: number; height: number } | null } }).XRWebGLLayer;
          if (!gl || !XRWebGLLayerCtor) return;
          const layer = new XRWebGLLayerCtor(session, gl);
          session.updateRenderState({ baseLayer: layer });
          const refSpace = await session.requestReferenceSpace('local');
          viewer.useDefaultRenderLoop = false;
          emitStatus('webxr-active');

          const onXrFrame = (_time: number, frame: unknown) => {
            if (cancelled || viewer.isDestroyed() || !activeSession) return;
            activeSession.requestAnimationFrame(onXrFrame);
            const f = frame as {
              getViewerPose?: (r: unknown) => {
                transform: { orientation: { x: number; y: number; z: number; w: number } };
                views: Array<{ eye: string }>;
              } | null;
            };
            const pose = f.getViewerPose?.(refSpace);
            if (!pose) return;
            const angles = extractHeadTrackingAngles(pose.transform.orientation);
            vrHeadRef.current = {
              yawDeg: angles.yawOffsetDeg,
              pitchDeg: angles.pitchOffsetDeg,
              rollDeg: angles.rollOffsetDeg,
            };
            const base = pilotTargetCamRef.current;
            if (!base) return;
            gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
            for (const view of pose.views) {
              const vp = layer.getViewport(view);
              if (vp) {
                gl.viewport(vp.x, vp.y, vp.width, vp.height);
              }
              const eyeOffset = computeStereoEyeOffset(
                view.eye === 'right' ? 'right' : 'left',
                base.lat,
                base.headingDeg,
              );
              viewer.camera.setView({
                destination: Cesium.Cartesian3.fromDegrees(
                  base.lng + eyeOffset.dLng,
                  base.lat + eyeOffset.dLat,
                  base.altM,
                ),
                orientation: {
                  heading: Cesium.Math.toRadians(
                    normalizeAngleDeg(base.headingDeg + angles.yawOffsetDeg),
                  ),
                  pitch: Cesium.Math.toRadians(
                    Math.max(-85, Math.min(85, base.pitchDeg + angles.pitchOffsetDeg)),
                  ),
                  roll: Cesium.Math.toRadians(base.rollDeg + angles.rollOffsetDeg),
                },
              });
              viewer.scene.render();
            }
          };
          session.requestAnimationFrame(onXrFrame);
        } catch {
          if (!cancelled) {
            emitStatus('preview-stereo');
          }
        }
      })();

      return () => {
        cancelled = true;
        canvasEl.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('deviceorientation', onDeviceOrientation);
        if (activeSession) {
          void activeSession.end().catch(() => {});
          activeSession = null;
        }
        if (!viewer.isDestroyed()) {
          viewer.useDefaultRenderLoop = true;
          viewer.scene.requestRender();
        }
      };
    }, [vrModeActive, appMode]);

    const currentShadowParams = computeTerrainShadowParams(
      environment.shadowIntensity,
      environment.timeOfDayHours,
      environment.weather,
    );
    const solarFlare = computeSolarLensFlare(
      environment.timeOfDayHours,
      environment.weather,
      miniMapCam.headingDeg,
      miniMapCam.pitchDeg,
      environment.hazeDensity,
    );

    return (
      <div
        ref={rootContainerRef}
        data-testid="cesium-globe-container"
        data-imagery-filter={environment.imageryFilter ?? 'none'}
        data-night-lights-layer={environment.imageryFilter === 'night-lights' ? 'true' : 'false'}
        data-waypoint-mode={waypointMode ? 'true' : 'false'}
        data-tactical-overlay={environment.tacticalOverlay ? 'true' : 'false'}
        data-pilot-camera={environment.pilotCameraView}
        data-vr-active={vrModeActive && appMode === 'pilot' ? 'true' : 'false'}
        data-vr-status={vrModeActive && appMode === 'pilot' ? vrStatus : 'off'}
        data-terrain-sse={lastDisplayedSseRef.current.terrain.toFixed(1)}
        data-imagery-sse={lastDisplayedSseRef.current.imagery.toFixed(1)}
        data-fog-sse={lastDisplayedSseRef.current.fogSse.toFixed(1)}
        data-descendant-limit={lastDisplayedSseRef.current.descLimit}
        data-max-dem-zoom={lastDisplayedSseRef.current.maxDemZoom}
        data-lod-stutter-relief={lastDisplayedSseRef.current.stutterRelief ? 'true' : 'false'}
        data-frustum-cull="true"
        data-gpu-particles="precip,wind,contrail"
        data-wind-gpu-reused={windGpuReusedDisplay ? 'true' : 'false'}
        data-remote-players={remotePlayers.length}
        data-agl-m={miniMapCam.aglM}
        data-rayleigh-haze={miniMapCam.rayleighHaze}
        data-haze-density={environment.hazeDensity.toFixed(2)}
        data-shadow-darkness={currentShadowParams.darkness}
        data-shadow-soft={currentShadowParams.softShadows ? 'true' : 'false'}
        data-shadow-length={currentShadowParams.shadowLengthFactor}
        data-sun-elevation={currentShadowParams.sunElevationDeg}
        data-solar-flare={solarFlare.intensity.toFixed(2)}
        data-realtime-sun={environment.realtimeSun ? 'true' : 'false'}
        data-vehicle-labels={environment.showVehicleLabels ? 'true' : 'false'}
        data-wind-particles={environment.windParticlesEnabled !== false ? 'true' : 'false'}
        data-wind-altitude-layer={environment.windAltitudeLayer ?? 'all'}
        data-wind-turbulence={
          environment.turbulenceOverride != null
            ? environment.turbulenceOverride.toFixed(2)
            : 'auto'
        }
        data-volumetric-clouds={environment.volumetricCloudsEnabled !== false ? 'true' : 'false'}
        data-software-gl={softwareGlDisplay ? 'true' : 'false'}
        data-landmarks-count={landmarksCountDisplay}
        data-resolution-scale={lastDisplayedSseRef.current.resScale.toFixed(2)}
        data-observed-fps={adaptiveQuality?.currentFps ?? (softwareGlDisplay ? 30 : 60)}
        data-adaptive-tier={adaptiveQuality?.tierLabel ?? 'Balanced'}
        className={`w-full h-full relative bg-[#060911] ${waypointMode && appMode === 'explore' ? 'cursor-crosshair' : ''}`}
      >
        <div ref={containerRef} className="w-full h-full" />

        {/* Solar Lens Flare Bloom & Optical Halo Rings when looking toward sun (sunrise/sunset pulse) */}
        {!paused && solarFlare.intensity > 0.08 && (
          <div
            data-testid="solar-lens-flare"
            aria-hidden="true"
            className="fixed inset-0 z-10 pointer-events-none overflow-hidden"
          >
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full animate-pulse"
              style={{
                left: `${solarFlare.xPct}%`,
                top: `${solarFlare.yPct}%`,
                width: `${280 * solarFlare.haloScale}px`,
                height: `${280 * solarFlare.haloScale}px`,
                opacity: Math.min(0.75, solarFlare.intensity * 0.85),
                background: `radial-gradient(circle, rgba(255,250,230,0.92) 0%, ${solarFlare.warmTint}66 28%, ${solarFlare.warmTint}18 58%, transparent 74%)`,
              }}
            />
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{
                left: `${50 + (50 - solarFlare.xPct) * 0.55}%`,
                top: `${50 + (50 - solarFlare.yPct) * 0.55}%`,
                width: '72px',
                height: '72px',
                opacity: solarFlare.intensity * 0.34,
                background: `radial-gradient(circle, transparent 42%, ${solarFlare.warmTint}88 62%, transparent 76%)`,
              }}
            />
          </div>
        )}

        {!paused && appMode === 'explore' && !hideMiniMap && (
          <div className="fixed right-[62px] bottom-11 z-20 pointer-events-none">
            <MiniMap
              latitude={miniMapCam.lat}
              longitude={miniMapCam.lng}
              cameraAltitudeM={miniMapCam.cameraAltitudeM}
              headingDeg={miniMapCam.headingDeg}
              west={miniMapCam.west}
              south={miniMapCam.south}
              east={miniMapCam.east}
              north={miniMapCam.north}
              imageryMode={imageryMode}
              vehicles={vehicles}
              selectedVehicleId={selectedVehicleId}
              waypoints={waypoints}
              onFlyTo={(lat, lng) => {
                const viewer = viewerRef.current;
                if (!viewer || viewer.isDestroyed()) return;
                const keepAlt = Math.max(1200, miniMapCam.cameraAltitudeM);
                viewer.camera.flyTo({
                  destination: Cesium.Cartesian3.fromDegrees(lng, lat, keepAlt),
                  orientation: {
                    heading: viewer.camera.heading,
                    pitch: viewer.camera.pitch,
                    roll: 0,
                  },
                  duration: isSoftwareGlRef.current ? 0.35 : 0.9,
                });
                viewer.scene.requestRender();
              }}
            />
          </div>
        )}
      </div>
    );
  },
  ),
);
