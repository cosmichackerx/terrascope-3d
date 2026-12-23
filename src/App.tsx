import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { BlackboxModal } from './components/BlackboxModal';
import {
  CesiumGlobeViewer,
  type CesiumGlobeHandle,
} from './components/CesiumGlobeViewer';
import { ExplorerOverlays } from './components/ExplorerOverlays';
import { FleetTrackerDrawer } from './components/FleetTrackerDrawer';
import { FlightManualModal } from './components/FlightManualModal';
import { FlightPlanModal } from './components/FlightPlanModal';
import { MissionDebriefModal } from './components/MissionDebriefModal';
import { MissionsModal } from './components/MissionsModal';
import { MultiplayerLobbyModal } from './components/MultiplayerLobbyModal';
import { OfflineCacheDrawer } from './components/OfflineCacheDrawer';
import { OrbitalSplash, type LaunchScenarioId } from './components/OrbitalSplash';
import { CarrierMeatballHud } from './components/CarrierMeatballHud';
import { WeatherRadarWidget } from './components/WeatherRadarWidget';
import { NightSkyOverlay } from './components/NightSkyOverlay';
import { PhotoModeBar } from './components/PhotoModeBar';
import { PilotEffectsOverlay } from './components/PilotEffectsOverlay';
import { PilotProficiencyModal } from './components/PilotProficiencyModal';
import { VehicleSimulatorHUD } from './components/VehicleSimulatorHUD';
import {
  createInitialQualityProfile,
  stepAdaptiveQuality,
  type PerfTelemetrySample,
} from './geo/adaptiveQuality';
import { generateAtcMessage, playAtcRadioSquelch } from './geo/atcRadio';
import { ApproachReplayBar } from './components/ApproachReplayBar';
import { CockpitWeatherOverlay } from './components/CockpitWeatherOverlay';
import {
  applyEmergencyToVehicle,
  createEmergencyState,
  filterInputForEmergency,
  type ActiveEmergencyState,
  type EmergencyFailureType,
} from './geo/emergencies';
import {
  INITIAL_LIGHTNING_STATE,
  playThunderAudio,
  stepStormLightningState,
  type StormLightningState,
} from './geo/stormLightning';
import {
  CARRIER_CVN_78,
  computeCarrierApproachSpawn,
  computeCatapultSpawn,
  computeMeatballGlideSlope,
  computeMovingCarrierDeckPose,
  evaluateCarrierDeckTouchdown,
  stepCatapultLaunch,
  type CarrierTouchdownEvaluation,
  type MeatballGlideInfo,
  type MovingCarrierDeckPose,
} from './geo/carrierOps';
import {
  createWingmanState,
  stepWingmanState,
  type WingmanFormation,
  type WingmanState,
} from './geo/wingman';
import {
  detectSonicBoomCrossing,
  playDopplerFlyby,
  playSonicBoomCrack,
} from './geo/dopplerAudio';
import {
  findActionForKey,
  loadInputBindings,
  resetInputBindings,
  saveInputBindings,
  type InputBindingConfig,
} from './geo/inputBindings';
import {
  computeGhostApproachDelta,
  getBestApproachGhost,
  interpolateReplaySample,
  loadApproachReplay,
  sampleGhostAtProgress,
  saveApproachReplay,
  saveBestApproachGhost,
  type ApproachGhostRecord,
  type ReplayCameraMode,
} from './geo/approachReplay';
import { evaluateApproachAtcMilestone } from './geo/livingApproach';
import {
  recordDailyChallengeAttempt,
  type DailyApproachChallenge,
} from './geo/dailyChallenge';
import {
  buildChallengeShareUrl,
  compactGhostForShare,
  expandSharedGhostToSamples,
  parseChallengeFromSearch,
  type SharedApproachChallenge,
} from './geo/challengeShare';
import { BlackboxRecorder } from './geo/blackbox';
import {
  cancelCockpitSpeech,
  getSpeechStateSnapshot,
  subscribeSpeechState,
  unlockCockpitSpeech,
  type CockpitSpeechSnapshot,
} from './geo/cockpitSpeech';
import {
  createBookmarkFromCamera,
  createBookmarkFromVehicle,
  loadBookmarks,
  removeBookmark,
  saveBookmarks,
  upsertBookmark,
} from './geo/bookmarks';
import {
  createDefaultAutopilot,
  cycleFlapSetting,
  toggleThrustReverser,
} from './geo/flightControlSystems';
import {
  createInitialFleet,
  DEFAULT_PILOT_INPUT,
  recoverCrashedVehicle,
  refuelAndCoolVehicle,
  stepAutonomousVehicle,
  stepPilotedVehicle,
  toggleLandingGear,
} from './geo/fleet';
import { GamepadFlightController, mergeGamepadIntoPilotInput } from './geo/gamepad';
import { isWasmActive } from './geo/wasmKernels';
import {
  initRapierPhysics,
  RapierVehiclePhysicsWorld,
  type SurfaceGripInfo,
  type TireBrakeThermalState,
} from './geo/rapierPhysics';
import {
  computeBearingDeg,
  destinationPoint,
  haversineMeters,
  proceduralElevationAt,
} from './geo/geodesy';
import {
  mapGyroToPilotInput,
  mergePilotInputs,
  requestGyroscopePermission,
  type GyroCalibration,
} from './geo/gyroscope';
import { loadHudThemeId, saveHudThemeId } from './geo/hudThemes';
import { fetchLiveRegionMetar } from './geo/liveWeather';
import { CanvasClipRecorder, captureCanvasPng } from './geo/mediaCapture';
import {
  buildMissionExportFilename,
  buildPilotMissionExport,
  serializeMissionExportJson,
  triggerJsonFileDownload,
} from './geo/missionExport';
import {
  evaluateMissionProgress,
  loadMissionBestTimes,
  MISSION_CATALOG,
  startMissionState,
  triggerMissionCargoDrop,
} from './geo/missions';
import {
  loadCustomMissions,
  removeCustomMission,
  upsertCustomMission,
} from './geo/customMissions';
import {
  loadMissionRecords,
  loadRecentMissionDebriefs,
  saveMissionDebrief,
  saveMissionRecord,
  scoreMissionRun,
  type MissionDebriefRecord,
  type MissionPersonalBest,
} from './geo/missionScoring';
import {
  MultiplayerClient,
  normalizeSessionCode,
  type MultiplayerConnectionState,
} from './geo/multiplayerClient';
import { PilotAudioEngine } from './geo/pilotAudio';
import {
  awardFlightProgress,
  computeLandingPrecisionScore,
  computePilotRank,
  loadPilotProficiency,
  recordLandingEvent,
  savePilotProficiency,
  upgradePilotSkill,
} from './geo/proficiency';
import {
  WORLD_AIRPORTS,
  findNearestAirport,
  resolveAirportRunwayEnd,
  type RunwayEnd,
} from './geo/airports';
import { REGION_PRESETS } from './geo/regions';
import {
  buildApproachWeatherPatch,
  computeApproachFinalPreset,
  evaluateRunwayTouchdown,
  getApproachWeatherPreset,
  isStabilizedIlsApproach,
  loadLandingLog,
  sampleApproachTracePoint,
  saveLandingToLog,
  type ApproachTraceSample,
  type ApproachWeatherPresetId,
  type TouchdownScorecard,
} from './geo/runwayLanding';
import {
  deployCountermeasureFlares,
  stepRestrictedZoneInterceptors,
} from './geo/restrictedZones';
import {
  maybeAnnounceCopilotWarning,
  triggerCheckpointCueTone,
  triggerCrashImpactTone,
  triggerLandingGearTone,
  triggerSafetyAlarmTone,
} from './geo/safetyAudio';
import { computeRealTimeSolarPosition, stepTimelapseHours } from './geo/solarPosition';
import { analyzeTacticalTerrain } from './geo/tacticalAnalysis';
import { evaluateTcasConflicts } from './geo/tcas';
import {
  clearTileCache,
  getCacheStatsSnapshot,
  precacheViewportRegion,
  refreshCacheStats,
  setOfflineMode,
  subscribeCacheStats,
} from './geo/tileCache';
import { getVariantSpec } from './geo/vehicleVariants';
import { computeSolarLighting } from './geo/waterAndRoads';
import { computeWaypointTargetAltM } from './geo/waypoints';
import type {
  ActiveMissionState,
  AdaptiveQualityProfile,
  AppMode,
  AtcMessage,
  BlackboxEvent,
  BlackboxSample,
  CacheStats,
  CameraTelemetry,
  EnvironmentState,
  GlobeBookmark,
  GyroscopeStatus,
  HudThemeId,
  ImageryMode,
  InterceptorMissileState,
  LiveMetarReport,
  MissionDefinition,
  MultiplayerRoomMode,
  MultiplayerSessionInfo,
  PaintFinishId,
  PhotoModeSettings,
  PilotCameraView,
  PilotInput,
  PilotProficiencyState,
  RaceLeaderboardEntry,
  RegionPreset,
  RemotePlayerState,
  SessionChatMessage,
  SkillId,
  TerrainExaggeration,
  TerrainWaypoint,
  TrackedVehicle,
  VehicleTelemetrySample,
  VehicleType,
  VehicleVariantId,
  VrModeStatus,
  WeatherMode,
} from './geo/types';

const EXAGGERATION_STEPS: TerrainExaggeration[] = [1.5, 2.5, 1, 0];
const WEATHER_CYCLE: WeatherMode[] = ['clear', 'clouds', 'rain', 'storm', 'snow'];

function shouldAutostart(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const globeRef = useRef<CesiumGlobeHandle | null>(null);

  const [showSplash, setShowSplash] = useState<boolean>(() => !shouldAutostart());
  const [splashLaunching, setSplashLaunching] = useState(false);
  const [viewerReady, setViewerReady] = useState(false);
  const [isSoftwareGl, setIsSoftwareGl] = useState(false);

  const [imageryMode, setImageryMode] = useState<ImageryMode>('satellite');
  const [showLabels, setShowLabels] = useState(true);
  const [terrainExaggeration, setTerrainExaggeration] = useState<TerrainExaggeration>(1.5);

  const [environment, setEnvironment] = useState<EnvironmentState>({
    weather: 'clear',
    timeOfDayHours: 12.5,
    realtimeSun: false,
    sunTimelapse: false,
    sunTimelapseSpeed: 1,
    tacticalOverlay: false,
    showVehicleLabels: true,
    hazeDensity: 0.25,
    shadowIntensity: 0.6,
    onRoadMode: true,
    pilotCameraView: 'chase',
    unitSystem: 'standard',
    showCorridors: false,
    windParticlesEnabled: true,
    volumetricCloudsEnabled: true,
    contrailsEnabled: true,
    runwayLightsEnabled: true,
    searchlightEnabled: false,
    nvgMode: false,
    imageryFilter: 'none',
    windAltitudeLayer: 'all',
    windSpeedOverrideKnots: null,
    windDirectionOverrideDeg: null,
    turbulenceOverride: null,
    windDensityScale: 1,
  });

  const [appMode, setAppMode] = useState<AppMode>('explore');
  const [activeRegionId, setActiveRegionId] = useState<string>(REGION_PRESETS[0].id);
  const [activeRegionLabel, setActiveRegionLabel] = useState<string>(REGION_PRESETS[0].name);

  const [vehicles, setVehicles] = useState<TrackedVehicle[]>(() => createInitialFleet());
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>('pk-air-01');
  const [followVehicle, setFollowVehicle] = useState(false);
  const [missiles, setMissiles] = useState<InterceptorMissileState[]>([]);
  const missilesRef = useRef<InterceptorMissileState[]>([]);
  missilesRef.current = missiles;
  const rwrLockRef = useRef<number>(0);

  // Temporary 3D terrain waypoints & FMS Flight Plan for the currently tracked vehicle
  const [waypointMode, setWaypointMode] = useState(false);
  const [waypoints, setWaypoints] = useState<TerrainWaypoint[]>([]);
  const waypointsRef = useRef<TerrainWaypoint[]>(waypoints);
  waypointsRef.current = waypoints;

  const [fleetOpen, setFleetOpen] = useState(false);
  const [cacheOpen, setCacheOpen] = useState(false);

  const [pilotInput, setPilotInput] = useState<PilotInput>(DEFAULT_PILOT_INPUT);
  const pilotInputRef = useRef<PilotInput>(DEFAULT_PILOT_INPUT);
  pilotInputRef.current = pilotInput;

  // Web Audio API wind, multi-harmonic vehicle engine & ambient synth for Pilot Mode
  const pilotAudioRef = useRef<PilotAudioEngine | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);
  const audioMutedRef = useRef(false);
  audioMutedRef.current = audioMuted;
  const [ambientEnabled, setAmbientEnabled] = useState(false);
  const ambientEnabledRef = useRef(false);
  ambientEnabledRef.current = ambientEnabled;
  const lastAudioSampleRef = useRef<{ id: string; speedKmh: number; ts: number } | null>(null);

  // Quick GPS & 3D Camera Angle Bookmarks + HUD Color Theme
  const [bookmarks, setBookmarks] = useState<GlobeBookmark[]>(() => loadBookmarks());
  const [artificialHorizonEnabled, setArtificialHorizonEnabled] = useState(false);
  const [hudTheme, setHudTheme] = useState<HudThemeId>(() => loadHudThemeId());

  // Guided Missions, Air Races, Live METAR, Photo Mode, 3D Blackbox Replay, HOTAS/Touch & Quality Scaler
  const [missionsModalOpen, setMissionsModalOpen] = useState(false);
  const [flightPlanModalOpen, setFlightPlanModalOpen] = useState(false);
  const [activeMission, setActiveMission] = useState<ActiveMissionState | null>(null);
  const activeMissionRef = useRef<ActiveMissionState | null>(activeMission);
  activeMissionRef.current = activeMission;
  const [missionDistanceM, setMissionDistanceM] = useState(0);
  const [missionBestTimes, setMissionBestTimes] = useState<Record<string, number>>(() =>
    loadMissionBestTimes(),
  );
  const [missionRecords, setMissionRecords] = useState<Record<string, MissionPersonalBest>>(() =>
    loadMissionRecords(),
  );
  const missionRecordsRef = useRef<Record<string, MissionPersonalBest>>(missionRecords);
  missionRecordsRef.current = missionRecords;
  const [recentDebriefs, setRecentDebriefs] = useState<MissionDebriefRecord[]>(() =>
    loadRecentMissionDebriefs(),
  );
  const [customMissions, setCustomMissions] = useState<MissionDefinition[]>(() =>
    loadCustomMissions(),
  );
  const [activeDebrief, setActiveDebrief] = useState<MissionDebriefRecord | null>(null);
  const [debriefModalOpen, setDebriefModalOpen] = useState(false);
  const [lastTouchdown, setLastTouchdown] = useState<TouchdownScorecard | null>(
    () => loadLandingLog()[0] ?? null,
  );
  const [touchdownCardOpen, setTouchdownCardOpen] = useState(false);
  const missionSamplesRef = useRef<BlackboxSample[]>([]);
  const missionLastSampleTSecRef = useRef<number>(-10);
  const approachTraceRef = useRef<ApproachTraceSample[]>([]);
  const lastApproachSampleDistRef = useRef<number>(Infinity);
  const activeApproachWeatherRef = useRef<ApproachWeatherPresetId | undefined>(undefined);
  const activeApproachAirportRef = useRef<{ icao: string; end: RunwayEnd } | null>(null);

  const [liveMetar, setLiveMetar] = useState<LiveMetarReport | null>(null);
  const liveMetarRef = useRef<LiveMetarReport | null>(liveMetar);
  liveMetarRef.current = liveMetar;
  const [syncingMetar, setSyncingMetar] = useState(false);

  const [photoMode, setPhotoMode] = useState<PhotoModeSettings>({
    active: false,
    fovDeg: 60,
    vignettePct: 18,
    hideHud: false,
  });
  const clipRecorderRef = useRef<CanvasClipRecorder>(new CanvasClipRecorder());
  const [isRecordingClip, setIsRecordingClip] = useState(false);

  const [replaySamples, setReplaySamples] = useState<BlackboxSample[] | null>(null);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<0.5 | 1 | 2>(1);
  const [replayCameraMode, setReplayCameraMode] = useState<ReplayCameraMode>('chase');
  const [replayLabel, setReplayLabel] = useState('Approach Replay');
  const [replayGhostRecord, setReplayGhostRecord] = useState<ApproachGhostRecord | null>(null);
  const [liveGhostRecord, setLiveGhostRecord] = useState<ApproachGhostRecord | null>(null);
  const [showBestGhost, setShowBestGhost] = useState(true);
  const firedApproachAtcRef = useRef<Set<string>>(new Set());
  const lastLiveGhostKeyRef = useRef<string>('');

  const gamepadControllerRef = useRef<GamepadFlightController>(new GamepadFlightController());
  const [gamepadStatus, setGamepadStatus] = useState<{ connected: boolean; name: string | null }>({
    connected: false,
    name: null,
  });
  const [touchControlsEnabled, setTouchControlsEnabled] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
    } catch {
      return false;
    }
  });
  const touchStickRef = useRef<{ roll: number; pitch: number }>({ roll: 0, pitch: 0 });

  const [adaptiveQuality, setAdaptiveQuality] = useState<AdaptiveQualityProfile>(() =>
    createInitialQualityProfile(false),
  );
  const lastQualityStepRef = useRef(0);
  const simTickCounterRef = useRef(0);
  const bgVehicleAccumDtRef = useRef<Map<string, number>>(new Map());
  const [perfMonitorOpen, setPerfMonitorOpen] = useState(false);
  const [perfSample, setPerfSample] = useState<PerfTelemetrySample | null>(null);
  const [perfHistoryMs, setPerfHistoryMs] = useState<number[]>([]);

  // Pilot Callsign, Flight Manual, Proficiency & Skill Tree, Blackbox & ATC Radio
  const [pilotCallsign, setPilotCallsign] = useState<string>(() => {
    try {
      return window.localStorage.getItem('terrascope_callsign_v1') || 'MAVERICK-01';
    } catch {
      return 'MAVERICK-01';
    }
  });
  const pilotCallsignRef = useRef(pilotCallsign);
  pilotCallsignRef.current = pilotCallsign;
  const preferredPaintFinishRef = useRef<PaintFinishId | null>(null);

  const [proficiency, setProficiency] = useState<PilotProficiencyState>(() => loadPilotProficiency());
  const proficiencyRef = useRef(proficiency);
  proficiencyRef.current = proficiency;

  const [skillsModalOpen, setSkillsModalOpen] = useState(false);
  const [blackboxModalOpen, setBlackboxModalOpen] = useState(false);
  const [flightManualOpen, setFlightManualOpen] = useState(false);
  const [blackboxHistory, setBlackboxHistory] = useState<BlackboxEvent[]>(() => {
    try {
      const raw = window.localStorage.getItem('terrascope_blackbox_history_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as BlackboxEvent[]).slice(0, 12) : [];
    } catch {
      return [];
    }
  });
  const blackboxHistoryRef = useRef<BlackboxEvent[]>(blackboxHistory);
  blackboxHistoryRef.current = blackboxHistory;
  const [blackboxEvent, setBlackboxEvent] = useState<BlackboxEvent | null>(null);
  const blackboxRecorderRef = useRef<BlackboxRecorder>(new BlackboxRecorder());

  const [atcEnabled, setAtcEnabled] = useState(true);
  const atcEnabledRef = useRef(true);
  atcEnabledRef.current = atcEnabled;
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('terrascope_tts_enabled_v1') !== '0';
    } catch {
      return true;
    }
  });
  const ttsEnabledRef = useRef<boolean>(ttsEnabled);
  ttsEnabledRef.current = ttsEnabled;
  const [speechState, setSpeechState] = useState<CockpitSpeechSnapshot>(() =>
    getSpeechStateSnapshot(),
  );
  const [atcMessage, setAtcMessage] = useState<AtcMessage | null>(null);
  const [copilotCaption, setCopilotCaption] = useState<string | null>(null);
  const lastProficiencyTickRef = useRef(0);
  const lastPilotPosRef = useRef<{ lat: number; lng: number } | null>(null);

  // Mobile / Device Gyroscope pilot control state
  const [gyroStatus, setGyroStatus] = useState<GyroscopeStatus>('off');
  const [gyroNotice, setGyroNotice] = useState<string | null>(null);
  const gyroStatusRef = useRef<GyroscopeStatus>('off');
  gyroStatusRef.current = gyroStatus;
  const gyroInputRef = useRef<Partial<PilotInput>>({});
  const gyroCalibrationRef = useRef<GyroCalibration | null>(null);
  const lastGyroReadingRef = useRef<GyroCalibration | null>(null);

  // Rolling real-time telemetry history for the D3 line chart in Explorer Mode
  const [telemetryHistory, setTelemetryHistory] = useState<VehicleTelemetrySample[]>([]);
  const lastHistoryPushRef = useRef(0);

  const appModeRef = useRef<AppMode>(appMode);
  appModeRef.current = appMode;
  const selectedVehicleIdRef = useRef<string | null>(selectedVehicleId);
  selectedVehicleIdRef.current = selectedVehicleId;
  const selectedVehicleTypeRef = useRef<VehicleType>('aeroplane');
  const environmentRef = useRef<EnvironmentState>(environment);
  environmentRef.current = environment;
  const simTimeRef = useRef(0);

  const [cacheStats, setCacheStats] = useState<CacheStats>(() => getCacheStatsSnapshot());

  const [telemetry, setTelemetry] = useState<CameraTelemetry>({
    lat: REGION_PRESETS[0].lat,
    lng: REGION_PRESETS[0].lng,
    cameraAltitudeM: REGION_PRESETS[0].cameraAlt,
    terrainElevationM: REGION_PRESETS[0].baseElevationM,
    headingDeg: REGION_PRESETS[0].heading,
    pitchDeg: REGION_PRESETS[0].pitch,
    scaleMeters: 2000,
    west: 72.95,
    south: 33.65,
    east: 73.18,
    north: 33.82,
  });
  const telemetryRef = useRef(telemetry);
  telemetryRef.current = telemetry;

  useEffect(() => {
    const unsubscribe = subscribeCacheStats(setCacheStats);
    void refreshCacheStats();
    return unsubscribe;
  }, []);

  // Immersive WebXR / Stereoscopic Cockpit VR Mode state
  const [vrModeActive, setVrModeActive] = useState(false);
  const [vrStatus, setVrStatus] = useState<VrModeStatus>('off');
  const [vrTelemetry, setVrTelemetry] = useState<{
    terrainSse: number;
    yawDeg: number;
    pitchDeg: number;
  }>({ terrainSse: 6.5, yawDeg: 0, pitchDeg: 0 });

  // Real-time WebSocket Multiplayer Session state
  const mpPilotId = useMemo(() => {
    if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
      return `pilot-${window.crypto.randomUUID().slice(0, 8)}`;
    }
    return `pilot-${Math.random().toString(36).slice(2, 10)}`;
  }, []);
  const [mpLobbyOpen, setMpLobbyOpen] = useState(false);
  const [mpConnectionState, setMpConnectionState] =
    useState<MultiplayerConnectionState>('disconnected');
  const [mpSession, setMpSession] = useState<MultiplayerSessionInfo | null>(null);
  const [remotePlayers, setRemotePlayers] = useState<RemotePlayerState[]>([]);
  const [mpChatMessages, setMpChatMessages] = useState<SessionChatMessage[]>([]);
  const [mpLeaderboard, setMpLeaderboard] = useState<RaceLeaderboardEntry[]>([]);
  const [mpRoomMode, setMpRoomMode] = useState<MultiplayerRoomMode>('freeflight');
  const [spectatingPlayerId, setSpectatingPlayerId] = useState<string | null>(null);
  const [spectatorMode, setSpectatorMode] = useState<'off' | 'follow' | 'tower'>('off');
  const [mpError, setMpError] = useState<string | null>(null);
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const vehiclesStateRef = useRef(vehicles);
  vehiclesStateRef.current = vehicles;
  const remotePlayersRef = useRef<RemotePlayerState[]>(remotePlayers);
  remotePlayersRef.current = remotePlayers;
  const activeRegionIdRef = useRef(activeRegionId);
  activeRegionIdRef.current = activeRegionId;

  const rapierWorldRef = useRef<RapierVehiclePhysicsWorld | null>(null);
  const [liveSurfaceGrip, setLiveSurfaceGrip] = useState<SurfaceGripInfo | null>(null);
  const [liveThermals, setLiveThermals] = useState<TireBrakeThermalState | null>(null);
  const lastSurfaceTypeRef = useRef<string>('');
  const lastThermalUiRef = useRef<{ brake: number; aqua: boolean; fade: boolean }>({
    brake: 0,
    aqua: false,
    fade: false,
  });
  const approachTimerStartSecRef = useRef<number | null>(null);
  const [activeEmergency, setActiveEmergency] = useState<ActiveEmergencyState | null>(null);
  const activeEmergencyRef = useRef<ActiveEmergencyState | null>(null);
  activeEmergencyRef.current = activeEmergency;
  const [lightningState, setLightningState] = useState<StormLightningState>(INITIAL_LIGHTNING_STATE);
  const lightningRef = useRef<StormLightningState>(INITIAL_LIGHTNING_STATE);
  const lastLightningUiFlashRef = useRef(0);
  const [inputBindings, setInputBindings] = useState<InputBindingConfig>(() => loadInputBindings());
  const inputBindingsRef = useRef<InputBindingConfig>(inputBindings);
  inputBindingsRef.current = inputBindings;
  const [wingman, setWingman] = useState<WingmanState | null>(null);
  const wingmanRef = useRef<WingmanState | null>(null);
  wingmanRef.current = wingman;
  const lastWingmanUiMsRef = useRef(0);
  const catapultStartSecRef = useRef<number | null>(null);
  const [carrierNotice, setCarrierNotice] = useState<CarrierTouchdownEvaluation | null>(null);
  const carrierNoticeTimerRef = useRef<number | null>(null);
  const prevMachRef = useRef<number>(0);
  const [liveDeckPose, setLiveDeckPose] = useState<MovingCarrierDeckPose>(() =>
    computeMovingCarrierDeckPose(0, 'clear', CARRIER_CVN_78),
  );
  const [liveMeatball, setLiveMeatball] = useState<MeatballGlideInfo | null>(null);
  const lastMeatballUiMsRef = useRef(0);

  useEffect(() => {
    document.body.dataset.wasm = isWasmActive() ? 'active' : 'fallback';
    rapierWorldRef.current = new RapierVehiclePhysicsWorld();
    void initRapierPhysics();
    const unsubSpeech = subscribeSpeechState(setSpeechState);
    return () => {
      unsubSpeech();
      rapierWorldRef.current?.dispose();
      rapierWorldRef.current = null;
    };
  }, []);

  useEffect(() => {
    const client = new MultiplayerClient(mpPilotId, {
      onConnectionChange: (st) => setMpConnectionState(st),
      onSessionJoined: (session, _selfId, players) => {
        setMpSession(session);
        setMpRoomMode(session.roomMode ?? 'freeflight');
        setRemotePlayers(players);
        setMpError(null);
        setMpChatMessages([]);
        setMpLeaderboard([]);
      },
      onPlayersChange: (players, playerCount) => {
        setRemotePlayers(players);
        setMpSession((prev) => (prev ? { ...prev, playerCount } : prev));
      },
      onChatMessage: (chat) => {
        setMpChatMessages((prev) => [...prev.slice(-40), chat]);
      },
      onLeaderboardChange: (entries) => {
        setMpLeaderboard(entries);
      },
      onSharedWaypoints: (fromCallsign, sharedWps) => {
        setWaypoints(sharedWps);
        setCopilotCaption(`${fromCallsign} shared ${sharedWps.length} wing waypoints`);
      },
      onRadioCallout: (callsign, callout, chat) => {
        setMpChatMessages((prev) => [...prev.slice(-40), chat]);
        playAtcRadioSquelch(audioMutedRef.current);
        setCopilotCaption(`${callsign}: ${callout}`);
      },
      onSessionLeft: () => {
        setMpSession(null);
        setRemotePlayers([]);
        setMpChatMessages([]);
        setMpLeaderboard([]);
        setSpectatingPlayerId(null);
        setSpectatorMode('off');
      },
      onError: (msg) => {
        setMpError(msg);
      },
    });
    mpClientRef.current = client;

    // Auto-join if ?session=CODE invite URL is present
    try {
      const params = new URLSearchParams(window.location.search);
      const inviteCode = normalizeSessionCode(params.get('session') || '');
      if (inviteCode.length >= 4) {
        const veh = vehiclesStateRef.current[0];
        if (veh) {
          client.joinSession(inviteCode, {
            callsign: pilotCallsignRef.current || 'MAVERICK-01',
            vehicleType: veh.type,
            lat: veh.lat,
            lng: veh.lng,
            altitudeM: veh.altitudeM,
            headingDeg: veh.headingDeg,
            pitchDeg: veh.pitchDeg,
            rollDeg: veh.rollDeg,
            speedKnots: veh.speedKnots,
            regionId: activeRegionIdRef.current,
          });
          setMpLobbyOpen(true);
        }
      }
    } catch {
      // Ignore query parse failures
    }

    return () => {
      client.disconnect();
      mpClientRef.current = null;
    };
  }, [mpPilotId]);

  // Stream live aircraft/vehicle telemetry into active Multiplayer session at ~160ms
  useEffect(() => {
    if (!mpSession) return;
    const timer = window.setInterval(() => {
      const client = mpClientRef.current;
      if (!client) return;
      const veh =
        vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current) ??
        vehiclesStateRef.current[0];
      if (!veh) return;
      client.sendTelemetry({
        callsign: pilotCallsignRef.current || 'MAVERICK-01',
        vehicleType: veh.type,
        lat: veh.lat,
        lng: veh.lng,
        altitudeM: veh.altitudeM,
        headingDeg: veh.headingDeg,
        pitchDeg: veh.pitchDeg,
        rollDeg: veh.rollDeg,
        speedKnots: veh.speedKnots,
        regionId: activeRegionIdRef.current,
      });
    }, 160);
    return () => window.clearInterval(timer);
  }, [mpSession]);

  // Real-time UTC Sun Position auto-sync when 'Real-time' day-night mode is enabled
  const telemetryCoordsRef = useRef({ lat: telemetry.lat, lng: telemetry.lng });
  telemetryCoordsRef.current = { lat: telemetry.lat, lng: telemetry.lng };
  const solarLngBucket = Math.round(telemetry.lng * 4);
  const solarLatBucket = Math.round(telemetry.lat * 4);
  useEffect(() => {
    if (!environment.realtimeSun) return;

    const syncRealTimeSun = () => {
      const { lat, lng } = telemetryCoordsRef.current;
      const solarPos = computeRealTimeSolarPosition(new Date(), lat, lng);
      setEnvironment((prev) =>
        prev.realtimeSun
          ? { ...prev, timeOfDayHours: solarPos.localSolarHours }
          : prev,
      );
    };

    syncRealTimeSun();
    const intervalId = window.setInterval(syncRealTimeSun, 15_000);
    return () => window.clearInterval(intervalId);
  }, [environment.realtimeSun, solarLatBucket, solarLngBucket]);

  // Continuous 24-hour sun cycle timelapse animation
  useEffect(() => {
    if (!environment.sunTimelapse || showSplash) return;

    let lastTs = performance.now();
    const intervalMs = isSoftwareGl ? 160 : 55;
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dtSec = Math.min(0.4, Math.max(0.016, (now - lastTs) / 1000));
      lastTs = now;
      setEnvironment((prev) => {
        if (!prev.sunTimelapse) return prev;
        return {
          ...prev,
          timeOfDayHours: stepTimelapseHours(prev.timeOfDayHours, dtSec, prev.sunTimelapseSpeed),
        };
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [environment.sunTimelapse, showSplash, isSoftwareGl]);

  // Multi-vehicle simulation loop (paused during splash screen so orbital motion graphics run at locked 60fps!)
  useEffect(() => {
    if (showSplash && !splashLaunching) return;

    let lastTime = performance.now();
    const tickMs = isSoftwareGl
      ? appMode === 'pilot'
        ? 165
        : 1200
      : appMode === 'pilot'
        ? 70
        : 750;

    const timer = window.setInterval(() => {
      const now = performance.now();
      const dtSec = Math.min(0.65, Math.max(0.02, (now - lastTime) / 1000));
      lastTime = now;
      simTimeRef.current += dtSec;

      const env = environmentRef.current;
      let activeAfterTick: TrackedVehicle | null = null;

      if (appModeRef.current === 'pilot') {
        const nextLightning = stepStormLightningState(
          lightningRef.current,
          env.weather,
          dtSec,
          simTimeRef.current,
        );
        lightningRef.current = nextLightning;
        if (nextLightning.shouldPlayThunder) {
          playThunderAudio(nextLightning.strikeDistKm, audioMutedRef.current);
        }
        const visFlash = nextLightning.flashIntensity > 0.04 ? nextLightning.flashIntensity : 0;
        if (visFlash > 0 || lastLightningUiFlashRef.current > 0) {
          lastLightningUiFlashRef.current = visFlash;
          setLightningState(nextLightning);
        }
      }

      // Poll USB / Bluetooth Flight Stick / Gamepad when in Pilot Mode
      const gpSnap =
        appModeRef.current === 'pilot'
          ? gamepadControllerRef.current.poll({
              deadzone: inputBindingsRef.current.hotasDeadzone,
              sensitivity: inputBindingsRef.current.hotasSensitivity,
              invertPitch: inputBindingsRef.current.hotasInvertPitch,
              invertRoll: inputBindingsRef.current.hotasInvertRoll,
            })
          : {
              connected: false,
              id: null,
              rollAxis: 0,
              pitchAxis: 0,
              throttlePct: null,
              gearPressedEdge: false,
              flapUpEdge: false,
              flapDownEdge: false,
              apToggleEdge: false,
            };

      if (appModeRef.current === 'pilot') {
        setGamepadStatus((prev) =>
          prev.connected === gpSnap.connected && prev.name === gpSnap.id
            ? prev
            : { connected: gpSnap.connected, name: gpSnap.id },
        );
      }

      const touchStick = touchStickRef.current;
      const baseWithTouch: PilotInput =
        Math.abs(touchStick.roll) > 0.02 || Math.abs(touchStick.pitch) > 0.02
          ? {
              ...pilotInputRef.current,
              analogRoll: touchStick.roll,
              analogPitch: touchStick.pitch,
            }
          : pilotInputRef.current;

      const mergedGyro = mergePilotInputs(
        baseWithTouch,
        gyroInputRef.current,
        gyroStatusRef.current === 'active',
      );
      const combinedPilotInput = mergeGamepadIntoPilotInput(mergedGyro, gpSnap);

      const metar = liveMetarRef.current;
      const windOverride =
        metar && metar.regionId === activeRegionIdRef.current
          ? { directionDeg: metar.windDirectionDeg, speedKnots: metar.windSpeedKnots }
          : undefined;

      const tickIndex = (simTickCounterRef.current += 1);
      const isPilotLoop = appModeRef.current === 'pilot';
      const activeRegId = activeRegionIdRef.current;

      setVehicles((prev) =>
        prev.map((v, idx) => {
          const isSelectedVeh = v.id === selectedVehicleIdRef.current;

          if (isPilotLoop && isSelectedVeh) {
            const groundElev =
              globeRef.current?.sampleGroundElevation(v.lat, v.lng) ?? Math.max(0, v.altitudeM - 200);
            let working = v;
            if (
              gpSnap.gearPressedEdge &&
              (v.type === 'aeroplane' || v.type === 'helicopter' || v.type === 'fighter')
            ) {
              working = toggleLandingGear(working);
              triggerLandingGearTone(working.landingGearTarget, audioMutedRef.current);
            }
            if (gpSnap.flapUpEdge && (v.type === 'aeroplane' || v.type === 'fighter')) {
              working = { ...working, flapsDeg: cycleFlapSetting(working.flapsDeg, 1) };
            }
            if (gpSnap.flapDownEdge && (v.type === 'aeroplane' || v.type === 'fighter')) {
              working = { ...working, flapsDeg: cycleFlapSetting(working.flapsDeg, -1) };
            }
            if (gpSnap.apToggleEdge) {
              const ap = working.autopilot ?? createDefaultAutopilot(working);
              working = {
                ...working,
                autopilot: {
                  ...ap,
                  enabled: !ap.enabled,
                  hdgHoldDeg: Math.round(working.headingDeg),
                  altHoldFt: Math.round(working.altitudeM * 3.28084),
                },
              };
            }

            const emergencyFilteredInput = filterInputForEmergency(
              combinedPilotInput,
              activeEmergencyRef.current,
              simTimeRef.current,
            );
            const rawUpdated = stepPilotedVehicle(working, emergencyFilteredInput, dtSec, groundElev, {
              weather: env.weather,
              onRoadMode: env.onRoadMode,
              simTimeSec: simTimeRef.current,
              hazeDensity: env.hazeDensity,
              skills: proficiencyRef.current.skills,
              waypoints: waypointsRef.current,
              windOverride,
            });
            let updated = rawUpdated;
            const nearestAirportForRapier = (() => {
              let best: (typeof WORLD_AIRPORTS)[number] | null = null;
              let bestDist = 3500;
              for (const ap of WORLD_AIRPORTS) {
                const d = haversineMeters(rawUpdated.lat, rawUpdated.lng, ap.lat, ap.lng);
                if (d < bestDist) {
                  bestDist = d;
                  best = ap;
                }
              }
              return best;
            })();
            const rapierOut = rapierWorldRef.current?.stepVehicle(
              rawUpdated,
              combinedPilotInput,
              dtSec,
              groundElev,
              {
                weather: env.weather,
                onRunway: Boolean(
                  nearestAirportForRapier &&
                    (rawUpdated.type === 'aeroplane' || rawUpdated.type === 'fighter') &&
                    rawUpdated.aglM <= 3.0,
                ),
                airport: nearestAirportForRapier,
                sampleTerrainElev: (lat, lng) =>
                  globeRef.current?.sampleGroundElevation(lat, lng) ??
                  proceduralElevationAt(lat, lng),
              },
            );
            if (rapierOut?.active) {
              if (rapierOut.surfaceGrip.surfaceType !== lastSurfaceTypeRef.current) {
                lastSurfaceTypeRef.current = rapierOut.surfaceGrip.surfaceType;
                setLiveSurfaceGrip(rapierOut.surfaceGrip);
              }
              const th = rapierOut.thermals;
              const isFaded = th.brakeFadeFactor < 0.94;
              if (
                Math.abs(th.brakeTempC - lastThermalUiRef.current.brake) >= 15 ||
                th.aquaplaneActive !== lastThermalUiRef.current.aqua ||
                isFaded !== lastThermalUiRef.current.fade
              ) {
                lastThermalUiRef.current = { brake: th.brakeTempC, aqua: th.aquaplaneActive, fade: isFaded };
                setLiveThermals(th);
              }
              if (rapierOut.collidedObstacle && !rawUpdated.crashed) {
                updated = {
                  ...rawUpdated,
                  crashed: true,
                  crashReason: rapierOut.collidedObstacle,
                  speedKnots: 0,
                  speedKmh: 0,
                  throttle: 0,
                  engineFailed: true,
                  status: `CRASHED · ${rapierOut.collidedObstacle}`,
                };
              } else if (rapierOut.waterBuoyancyActive && !rawUpdated.crashed) {
                const waterDrag = 1 - Math.min(0.45, 0.35 * dtSec);
                if (rawUpdated.type === 'boat') {
                  updated = {
                    ...rawUpdated,
                    altitudeM: Math.max(groundElev, groundElev + rapierOut.waveHeightM * 0.45),
                    pitchDeg: rawUpdated.pitchDeg + rapierOut.suspPitchDeg * 0.55,
                    rollDeg: rawUpdated.rollDeg + rapierOut.suspRollDeg * 0.55,
                  };
                } else {
                  updated = {
                    ...rawUpdated,
                    speedKnots: Math.max(0, rawUpdated.speedKnots * waterDrag),
                    altitudeM: Math.max(groundElev, rawUpdated.altitudeM + rapierOut.waveHeightM * 0.35),
                    pitchDeg: rawUpdated.pitchDeg + rapierOut.suspPitchDeg * 0.45,
                    rollDeg: rawUpdated.rollDeg + rapierOut.suspRollDeg * 0.4,
                    status: 'WATER DITCHING · BUOYANCY ACTIVE',
                  };
                }
              } else if (rapierOut.grounded && !rawUpdated.crashed) {
                const grip = rapierOut.surfaceGrip;
                const combinedBrakeMult = grip.brakingMultiplier * th.brakeFadeFactor * (th.aquaplaneActive ? 0.5 : 1);
                // Modulate braking effectiveness by surface grip, brake fade, and wet aquaplaning
                const brakeReduction =
                  combinedPilotInput.brake && combinedBrakeMult < 1
                    ? 1 + (1 - combinedBrakeMult) * 0.14 * dtSec
                    : 1;
                if (rawUpdated.type === 'car' || rawUpdated.type === 'bike') {
                  updated = {
                    ...rawUpdated,
                    headingDeg: (rawUpdated.headingDeg + th.aquaplaneYawJitterDeg * dtSec * 2 + 360) % 360,
                    speedKmh: Math.max(0, rawUpdated.speedKmh * Math.min(1.04, brakeReduction)),
                    altitudeM: Math.max(groundElev, rawUpdated.altitudeM + rapierOut.heaveOffsetM * 0.45),
                    pitchDeg: rawUpdated.pitchDeg + rapierOut.suspPitchDeg * 0.45,
                    rollDeg: rawUpdated.rollDeg + rapierOut.suspRollDeg * 0.35,
                  };
                } else if (rawUpdated.type !== 'balloon' && rawUpdated.aglM <= 2.8) {
                  updated = {
                    ...rawUpdated,
                    headingDeg: (rawUpdated.headingDeg + th.aquaplaneYawJitterDeg * dtSec * 1.4 + 360) % 360,
                    speedKnots: Math.max(0, rawUpdated.speedKnots * Math.min(1.03, brakeReduction)),
                    altitudeM: Math.max(groundElev, rawUpdated.altitudeM + Math.max(0, rapierOut.heaveOffsetM * 0.3)),
                    pitchDeg: rawUpdated.pitchDeg + rapierOut.suspPitchDeg * 0.3,
                    rollDeg: rawUpdated.rollDeg + rapierOut.suspRollDeg * 0.25,
                  };
                }
              }
            }
            updated = applyEmergencyToVehicle(updated, activeEmergencyRef.current, dtSec);

            // Moving CVN-78 carrier deck + IFLOLS meatball + arresting wires
            const movingDeck = computeMovingCarrierDeckPose(
              simTimeRef.current,
              env.weather,
              CARRIER_CVN_78,
            );
            const mb = computeMeatballGlideSlope(
              updated.lat,
              updated.lng,
              updated.altitudeM,
              movingDeck,
            );
            if (now - lastMeatballUiMsRef.current >= 90) {
              lastMeatballUiMsRef.current = now;
              if (mb.active) {
                setLiveDeckPose(movingDeck);
                setLiveMeatball(mb);
              } else {
                setLiveMeatball((prev) => (prev ? null : prev));
              }
            }

            // Steam catapult launch stroke on USS Horizon (CVN-78)
            if (catapultStartSecRef.current !== null) {
              const catElapsed = simTimeRef.current - catapultStartSecRef.current;
              const catOut = stepCatapultLaunch(updated, catElapsed, dtSec, movingDeck);
              updated = catOut.vehicle;
              if (catOut.complete) {
                catapultStartSecRef.current = null;
                playDopplerFlyby({ speedMps: 81, closestDistM: 45, muted: audioMutedRef.current });
                setCopilotCaption('Catapult launch complete — positive rate, gear up');
              }
            } else if (
              (updated.type === 'aeroplane' || updated.type === 'fighter') &&
              updated.speedKnots > 35 &&
              updated.altitudeM <= movingDeck.deckElevationM + 7.5 &&
              updated.altitudeM >= movingDeck.deckElevationM - 4.5
            ) {
              const trap = evaluateCarrierDeckTouchdown(
                updated.lat,
                updated.lng,
                updated.altitudeM,
                movingDeck,
              );
              if (trap.onDeck) {
                if (trap.wireNumber !== null) {
                  updated = {
                    ...updated,
                    altitudeM: movingDeck.deckElevationM + 2.2,
                    aglM: 2.2,
                    speedKnots: Math.max(0, updated.speedKnots * Math.max(0, 1 - 2.6 * dtSec)),
                    speedKmh: Math.max(0, updated.speedKmh * Math.max(0, 1 - 2.6 * dtSec)),
                    verticalSpeedFpm: 0,
                    pitchDeg: movingDeck.deckPitchDeg,
                    rollDeg: movingDeck.deckRollDeg,
                    status: `ARRESTED · ${trap.label}`,
                  };
                }
                setCarrierNotice(trap);
                if (carrierNoticeTimerRef.current) window.clearTimeout(carrierNoticeTimerRef.current);
                carrierNoticeTimerRef.current = window.setTimeout(() => setCarrierNotice(null), 5000);
              }
            }

            // Sonic boom crack on Mach 1.0 upward crossing
            const curMach = (updated.speedKnots * 0.514444) / 340.3;
            if (
              (updated.type === 'fighter' || updated.type === 'aeroplane') &&
              detectSonicBoomCrossing(prevMachRef.current, curMach)
            ) {
              playSonicBoomCrack(audioMutedRef.current);
              setCopilotCaption('MACH 1.0 — SONIC BOOM');
            }
            prevMachRef.current = curMach;

            // AI Formation Wingman update
            if (wingmanRef.current?.enabled) {
              const steppedWm = stepWingmanState(
                wingmanRef.current,
                updated,
                dtSec,
                simTimeRef.current,
              );
              wingmanRef.current = steppedWm;
              if (now - lastWingmanUiMsRef.current >= 55) {
                lastWingmanUiMsRef.current = now;
                setWingman(steppedWm);
              }
            }

            activeAfterTick = updated;
            return updated;
          }

          // Stage background vehicles cleanly to cut per-tick elevation lookups & object cloning
          const shouldStepBg = isPilotLoop
            ? idx % 4 === tickIndex % 4
            : isSelectedVeh || v.regionId === activeRegId || idx % 2 === tickIndex % 2;

          if (!shouldStepBg) {
            bgVehicleAccumDtRef.current.set(
              v.id,
              Math.min(1.6, (bgVehicleAccumDtRef.current.get(v.id) ?? 0) + dtSec),
            );
            return v;
          }

          const stepDt = Math.min(
            1.6,
            dtSec + (bgVehicleAccumDtRef.current.get(v.id) ?? 0),
          );
          bgVehicleAccumDtRef.current.set(v.id, 0);

          const groundElev =
            globeRef.current?.sampleGroundElevation(v.lat, v.lng) ?? Math.max(0, v.altitudeM - 200);
          const updated = stepAutonomousVehicle(
            v,
            stepDt,
            groundElev,
            env.weather,
            simTimeRef.current,
          );
          if (isSelectedVeh) {
            activeAfterTick = updated;
          }
          return updated;
        }),
      );

      // Update Blackbox 60s recorder, interceptor missiles, missions, safety alerts & proficiency in Pilot Mode
      const activeVehCandidate =
        activeAfterTick ??
        vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current) ??
        null;
      if (appModeRef.current === 'pilot' && activeVehCandidate) {
        let activeVeh = activeVehCandidate;
        const interceptorRes = stepRestrictedZoneInterceptors(
          missilesRef.current,
          activeVeh,
          dtSec,
          simTimeRef.current,
          rwrLockRef.current,
        );
        const hadMissiles = missilesRef.current.length > 0;
        missilesRef.current = interceptorRes.missiles;
        if (hadMissiles || interceptorRes.missiles.length > 0) {
          setMissiles(interceptorRes.missiles);
        }
        rwrLockRef.current = interceptorRes.rwrLockPct;

        if (
          interceptorRes.impactOccurred ||
          Math.abs((activeVeh.rwrLockPct ?? 0) - interceptorRes.rwrLockPct) > 0.02
        ) {
          const nextDamage = interceptorRes.impactOccurred
            ? Math.min(100, (activeVeh.airframeDamagePct ?? 0) + 38)
            : (activeVeh.airframeDamagePct ?? 0);
          const impactCrash = interceptorRes.impactOccurred && nextDamage >= 100;
          activeVeh = {
            ...activeVeh,
            rwrLockPct: interceptorRes.rwrLockPct,
            airframeDamagePct: nextDamage,
            engineFlameout: interceptorRes.impactOccurred ? true : activeVeh.engineFlameout,
            crashed: impactCrash ? true : activeVeh.crashed,
            crashReason: impactCrash ? 'SAM Interceptor Impact' : activeVeh.crashReason,
          };
          setVehicles((prev) =>
            prev.map((v) =>
              v.id === activeVeh.id
                ? {
                    ...v,
                    rwrLockPct: interceptorRes.rwrLockPct,
                    airframeDamagePct: nextDamage,
                    engineFlameout: interceptorRes.impactOccurred ? true : v.engineFlameout,
                    crashed: impactCrash ? true : v.crashed,
                    crashReason: impactCrash ? 'SAM Interceptor Impact' : v.crashReason,
                  }
                : v,
            ),
          );
        }

        if (activeMissionRef.current && !activeMissionRef.current.completed) {
          const missionElapsedSampleT = Number(
            Math.max(0, (Date.now() - activeMissionRef.current.startedAtMs) / 1000).toFixed(2),
          );
          if (missionElapsedSampleT - missionLastSampleTSecRef.current >= 0.45) {
            missionLastSampleTSecRef.current = missionElapsedSampleT;
            missionSamplesRef.current.push({
              tSec: missionElapsedSampleT,
              lat: activeVeh.lat,
              lng: activeVeh.lng,
              altitudeM: Math.round(activeVeh.altitudeM),
              aglM: Math.round(activeVeh.aglM),
              speedKnots: Number(activeVeh.speedKnots.toFixed(1)),
              speedKmh: Math.round(activeVeh.speedKmh),
              headingDeg: Math.round(activeVeh.headingDeg),
              pitchDeg: Number(activeVeh.pitchDeg.toFixed(1)),
              rollDeg: Number(activeVeh.rollDeg.toFixed(1)),
              throttle: Math.round(activeVeh.throttle),
              gForce: activeVeh.gForce,
              engineTempC: activeVeh.engineTempC,
              fuelPct: activeVeh.fuelPct,
              verticalSpeedFpm: activeVeh.verticalSpeedFpm,
              input: { ...combinedPilotInput },
            });
          }

          const evalRes = evaluateMissionProgress(activeMissionRef.current, activeVeh);
          activeMissionRef.current = evalRes.nextState;
          setActiveMission(evalRes.nextState);
          const nextMissionDist = Math.round(evalRes.distanceToActiveM);
          setMissionDistanceM((prev) => (prev === nextMissionDist ? prev : nextMissionDist));

          if (evalRes.checkpointCleared || evalRes.missionJustCompleted) {
            triggerCheckpointCueTone(evalRes.missionJustCompleted, audioMutedRef.current);
            mpClientRef.current?.sendRaceProgress({
              checkpointIdx: evalRes.nextState.currentIndex,
              elapsedMs: Math.round(evalRes.nextState.elapsedSec * 1000),
              finished: evalRes.missionJustCompleted,
              formationBonusXp: evalRes.missionJustCompleted ? 40 : 0,
            });
          }
          if (evalRes.missionJustCompleted) {
            const m = evalRes.nextState.mission;
            const capturedSamples =
              missionSamplesRef.current.length >= 2
                ? missionSamplesRef.current
                : blackboxRecorderRef.current.getSamples();
            const debrief = scoreMissionRun({
              mission: m,
              elapsedSec: evalRes.nextState.elapsedSec,
              splitTimesSec: evalRes.nextState.splitTimesSec,
              vehicle: activeVeh,
              samples: capturedSamples,
              dropAccuracyPct: evalRes.nextState.lastDropAccuracyPct,
              previousBest: missionRecordsRef.current[m.id] ?? null,
            });
            const nextRecords = saveMissionRecord(debrief);
            const nextDebriefs = saveMissionDebrief(debrief);
            missionRecordsRef.current = nextRecords;
            setMissionRecords(nextRecords);
            setRecentDebriefs(nextDebriefs);
            setActiveDebrief(debrief);
            setDebriefModalOpen(true);

            setMissionBestTimes(evalRes.nextState.bestTimesSec);
            const totalAwardXp = m.rewardXp + debrief.bonusXp;
            setCopilotCaption(
              `Mission Complete: ${m.title} · Rank ${debrief.grade} (${debrief.totalScore} pts) · +${totalAwardXp} XP`,
            );
            setProficiency((prev) => {
              const nextXp = prev.xp + totalAwardXp;
              const next = {
                ...prev,
                xp: nextXp,
                rank: computePilotRank(prev.flightHours, prev.landingsCount, nextXp),
              };
              savePilotProficiency(next);
              return next;
            });
          }
        }

        if (gpSnap.connected && (activeVeh.stallWarning || activeVeh.turbulenceIntensity > 0.65 || activeVeh.crashed)) {
          gamepadControllerRef.current.triggerHapticRumble(activeVeh.crashed ? 1.0 : 0.45, 110);
        }

        const approachStatus = isStabilizedIlsApproach(activeVeh, WORLD_AIRPORTS, 10_000);
        if (approachStatus.active && approachStatus.airport) {
          const baseAp =
            WORLD_AIRPORTS.find((a) => a.icao === approachStatus.airport!.icao) ??
            approachStatus.airport;
          const pt = sampleApproachTracePoint(activeVeh, baseAp, approachStatus.runwayEnd);
          const distDelta = Math.abs(lastApproachSampleDistRef.current - pt.distToThresholdM);
          if (
            approachTraceRef.current.length === 0 ||
            activeApproachAirportRef.current?.icao !== baseAp.icao ||
            activeApproachAirportRef.current?.end !== approachStatus.runwayEnd
          ) {
            if (activeApproachAirportRef.current?.icao !== baseAp.icao || activeApproachAirportRef.current?.end !== approachStatus.runwayEnd) {
              approachTraceRef.current = [pt];
              activeApproachAirportRef.current = { icao: baseAp.icao, end: approachStatus.runwayEnd };
            } else {
              approachTraceRef.current.push(pt);
            }
            lastApproachSampleDistRef.current = pt.distToThresholdM;
          } else if (distDelta >= 140) {
            approachTraceRef.current.push(pt);
            if (approachTraceRef.current.length > 48) {
              approachTraceRef.current.shift();
            }
            lastApproachSampleDistRef.current = pt.distToThresholdM;
          }

          // Track personal-best ghost for active approach runway
          const liveGKey = `${baseAp.icao}:${approachStatus.runwayEnd}`;
          if (liveGKey !== lastLiveGhostKeyRef.current) {
            lastLiveGhostKeyRef.current = liveGKey;
            setLiveGhostRecord(getBestApproachGhost(baseAp.icao, approachStatus.runwayEnd));
          }

          // Fire living Tower/Approach ATC voice & subtitle cues once per approach milestone
          if (atcEnabledRef.current) {
            const envNow = environmentRef.current;
            const isLowVis =
              computeSolarLighting(envNow.timeOfDayHours).isNight ||
              envNow.timeOfDayHours < 6.5 ||
              envNow.timeOfDayHours > 18.5 ||
              Boolean(activeVeh.ifrRestricted);
            const atcCue = evaluateApproachAtcMilestone({
              airport: baseAp,
              runwayEnd: approachStatus.runwayEnd,
              callsign: pilotCallsignRef.current,
              distanceToThresholdM: approachStatus.distanceToThresholdM,
              aglM: activeVeh.aglM,
              windCrosswindKt: activeVeh.gustCrosswindKnots,
              gearDown: activeVeh.landingGearTarget === 'down',
              flapsDeg: activeVeh.flapsDeg ?? 0,
              isLowVisOrNight: isLowVis,
              justTouchedDown: false,
              firedKeys: firedApproachAtcRef.current,
            });
            if (atcCue) {
              firedApproachAtcRef.current.add(atcCue.key);
              setAtcMessage(atcCue.message);
              playAtcRadioSquelch(audioMutedRef.current, {
                msg: atcCue.message,
                ttsEnabled: ttsEnabledRef.current,
              });
            }
          }
        } else if (lastLiveGhostKeyRef.current) {
          lastLiveGhostKeyRef.current = '';
          setLiveGhostRecord(null);
          firedApproachAtcRef.current.clear();
        }

        const bbEvt = blackboxRecorderRef.current.push(
          activeVeh,
          combinedPilotInput,
          simTimeRef.current,
          pilotCallsignRef.current,
        );
        if (bbEvt) {
          setBlackboxEvent(bbEvt);
          setBlackboxHistory((prev) => {
            const next = [bbEvt, ...prev].slice(0, 12);
            try {
              window.localStorage.setItem('terrascope_blackbox_history_v1', JSON.stringify(next));
            } catch {
              // Ignore storage quota errors
            }
            return next;
          });
          if (bbEvt.type === 'landing') {
            const scorecard = evaluateRunwayTouchdown(
              activeVeh,
              WORLD_AIRPORTS,
              activeVeh.verticalSpeedFpm,
              {
                weatherPresetId: activeApproachWeatherRef.current,
                approachTrace: [...approachTraceRef.current],
              },
            );
            approachTraceRef.current = [];
            lastApproachSampleDistRef.current = Infinity;
            saveLandingToLog(scorecard);
            saveApproachReplay(scorecard.id, bbEvt.samples);
            pilotAudioRef.current?.triggerTouchdownChirp(
              activeVeh.verticalSpeedFpm,
              activeVeh.speedKnots,
            );
            const dailyResult = recordDailyChallengeAttempt(scorecard);
            const dailyBonusXp = dailyResult.completedNow ? dailyResult.challenge.bonusXp : 0;
            if (scorecard.airportIcao && scorecard.surface === 'runway') {
              saveBestApproachGhost({
                landingId: scorecard.id,
                airportIcao: scorecard.airportIcao,
                runwayEnd: scorecard.runwayEnd ?? 'primary',
                runwayLabel: scorecard.runwayLabel ?? '',
                score: scorecard.score,
                grade: scorecard.grade,
                samples: bbEvt.samples,
              });
              const tdAp = WORLD_AIRPORTS.find((a) => a.icao === scorecard.airportIcao);
              if (tdAp && atcEnabledRef.current) {
                const tdCue = evaluateApproachAtcMilestone({
                  airport: tdAp,
                  runwayEnd: scorecard.runwayEnd ?? 'primary',
                  callsign: pilotCallsignRef.current,
                  distanceToThresholdM: 0,
                  aglM: activeVeh.aglM,
                  windCrosswindKt: activeVeh.gustCrosswindKnots,
                  gearDown: activeVeh.landingGearTarget === 'down',
                  flapsDeg: activeVeh.flapsDeg ?? 0,
                  isLowVisOrNight: false,
                  justTouchedDown: true,
                  firedKeys: firedApproachAtcRef.current,
                });
                if (tdCue) {
                  firedApproachAtcRef.current.add(tdCue.key);
                  setAtcMessage(tdCue.message);
                  playAtcRadioSquelch(audioMutedRef.current, {
                    msg: tdCue.message,
                    ttsEnabled: ttsEnabledRef.current,
                  });
                }
              }
            }
            setLastTouchdown(scorecard);
            setTouchdownCardOpen(true);
            setCopilotCaption(scorecard.summary);
            const score = computeLandingPrecisionScore(
              activeVeh.verticalSpeedFpm,
              activeVeh.rollDeg,
              activeVeh.speedKnots,
            );
            setProficiency((prev) => {
              const updated = recordLandingEvent(prev, score);
              const nextXp = updated.xp + scorecard.bonusXp + dailyBonusXp;
              const next = {
                ...updated,
                xp: nextXp,
                rank: computePilotRank(updated.flightHours, updated.landingsCount, nextXp),
              };
              savePilotProficiency(next);
              return next;
            });
          }
        }

        // Audible terrain impact, SAM missile, microburst, PULL UP, TCAS, STALL & restricted airspace alarms + voice callouts
        const tcasConflict = evaluateTcasConflicts(
          activeVeh,
          vehiclesStateRef.current,
          remotePlayersRef.current,
        );
        const ttsOn = ttsEnabledRef.current;
        const hasTrackingMissile =
          interceptorRes.launchedNew ||
          missilesRef.current.some((m) => m.status === 'tracking');

        if (activeVeh.crashed) {
          if (bbEvt?.type === 'crash') {
            triggerCrashImpactTone(audioMutedRef.current);
            const line = maybeAnnounceCopilotWarning('crash', audioMutedRef.current, {
              ttsEnabled: ttsOn,
            });
            if (line) setCopilotCaption(line);
          }
        } else if (hasTrackingMissile) {
          triggerSafetyAlarmTone('missile', 1, audioMutedRef.current);
          const line = maybeAnnounceCopilotWarning('missile', audioMutedRef.current, {
            ttsEnabled: ttsOn,
          });
          if (line) setCopilotCaption(line);
        } else if (activeVeh.microburstActive || activeVeh.windshearAlert === 'microburst') {
          triggerSafetyAlarmTone('microburst', 1, audioMutedRef.current);
          const line = maybeAnnounceCopilotWarning('microburst', audioMutedRef.current, {
            ttsEnabled: ttsOn,
          });
          if (line) setCopilotCaption(line);
        } else if (activeVeh.terrainPullUp && activeVeh.aglM > 14) {
          triggerSafetyAlarmTone('pullup', 1, audioMutedRef.current);
          const line = maybeAnnounceCopilotWarning('pullup', audioMutedRef.current, {
            ttsEnabled: ttsOn,
          });
          if (line) setCopilotCaption(line);
        } else if (
          tcasConflict &&
          (tcasConflict.level === 'RA_CLIMB' || tcasConflict.level === 'RA_DESCEND')
        ) {
          triggerSafetyAlarmTone('tcas', 1, audioMutedRef.current);
          const line = maybeAnnounceCopilotWarning(
            tcasConflict.level === 'RA_CLIMB' ? 'tcas_climb' : 'tcas_descend',
            audioMutedRef.current,
            { ttsEnabled: ttsOn },
          );
          if (line) setCopilotCaption(line);
        } else if (activeVeh.stallWarning || activeVeh.isStalling) {
          triggerSafetyAlarmTone('stall', activeVeh.isStalling ? 1 : 0.78, audioMutedRef.current);
          const line = maybeAnnounceCopilotWarning('stall', audioMutedRef.current, {
            ttsEnabled: ttsOn,
          });
          if (line) setCopilotCaption(line);
        } else if (activeVeh.geofenceBreach || activeVeh.geofenceProximity > 0.35) {
          triggerSafetyAlarmTone(
            'geofence',
            activeVeh.geofenceProximity,
            audioMutedRef.current,
          );
          if (activeVeh.geofenceBreach) {
            const line = maybeAnnounceCopilotWarning('geofence', audioMutedRef.current, {
              ttsEnabled: ttsOn,
            });
            if (line) setCopilotCaption(line);
          }
        } else if (activeVeh.windshearAlert === 'windshear' || activeVeh.downdraftFpm < -360) {
          triggerSafetyAlarmTone('windshear', 0.85, audioMutedRef.current);
          const line = maybeAnnounceCopilotWarning('windshear', audioMutedRef.current, {
            ttsEnabled: ttsOn,
          });
          if (line) setCopilotCaption(line);
        } else if (tcasConflict?.level === 'TA') {
          triggerSafetyAlarmTone('tcas', 0.55, audioMutedRef.current);
          const line = maybeAnnounceCopilotWarning('tcas_ta', audioMutedRef.current, {
            ttsEnabled: ttsOn,
          });
          if (line) setCopilotCaption(line);
        } else if (activeVeh.fuelPct < 10) {
          const line = maybeAnnounceCopilotWarning('lowfuel', audioMutedRef.current, {
            ttsEnabled: ttsOn,
          });
          if (line) setCopilotCaption(line);
        } else if (activeVeh.engineTempC > 107) {
          const line = maybeAnnounceCopilotWarning('overheat', audioMutedRef.current, {
            ttsEnabled: ttsOn,
          });
          if (line) setCopilotCaption(line);
        } else if (activeVeh.icingLevel > 0.2) {
          const line = maybeAnnounceCopilotWarning('icing', audioMutedRef.current, {
            ttsEnabled: ttsOn,
          });
          if (line) setCopilotCaption(line);
        }

        // Track flight hours, distance flown & achievement badges every ~4s
        if (now - lastProficiencyTickRef.current >= 4000) {
          const elapsedSec =
            lastProficiencyTickRef.current === 0
              ? 4
              : (now - lastProficiencyTickRef.current) / 1000;
          lastProficiencyTickRef.current = now;
          const prevPos = lastPilotPosRef.current;
          const distDeltaKm = prevPos
            ? haversineMeters(prevPos.lat, prevPos.lng, activeVeh.lat, activeVeh.lng) / 1000
            : 0;
          lastPilotPosRef.current = { lat: activeVeh.lat, lng: activeVeh.lng };
          const isNight = computeSolarLighting(env.timeOfDayHours).isNight;
          setProficiency((prev) => {
            const next = awardFlightProgress(prev, elapsedSec, distDeltaKm, env.weather, isNight);
            savePilotProficiency(next);
            return next;
          });
        }
      }

      // Append sample to rolling D3 telemetry chart history aligned with Explorer simulation tick
      if (
        appModeRef.current === 'explore' &&
        activeAfterTick &&
        now - lastHistoryPushRef.current >= 650
      ) {
        lastHistoryPushRef.current = now;
        const veh = activeAfterTick as TrackedVehicle;
        setTelemetryHistory((hist) => [
          ...hist.slice(-47),
          {
            t: now,
            elapsedSec: simTimeRef.current,
            altitudeM: veh.altitudeM,
            speedKnots: veh.speedKnots,
            speedKmh: veh.speedKmh,
          },
        ]);
      }
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [appMode, isSoftwareGl, showSplash, splashLaunching]);

  // Seed & reset rolling telemetry chart buffer when switching selected vehicle
  useEffect(() => {
    const target = vehicles.find((v) => v.id === selectedVehicleId) ?? vehicles[0];
    if (!target) return;
    selectedVehicleTypeRef.current = target.type;
    const now = performance.now();
    const baseSec = simTimeRef.current;
    // Seed 6 baseline points so the D3 curve renders smoothly right away and updates live
    const seed: VehicleTelemetrySample[] = Array.from({ length: 6 }, (_, i) => ({
      t: now - (5 - i) * 400,
      elapsedSec: Math.max(0, baseSec - (5 - i) * 0.4),
      altitudeM: target.altitudeM,
      speedKnots: target.speedKnots,
      speedKmh: target.speedKmh,
    }));
    setTelemetryHistory(seed);
    lastHistoryPushRef.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVehicleId]);

  // Web Audio API Pilot Wind, Vehicle Engine & Ambient Synth lifecycle
  useEffect(() => {
    if (appMode === 'pilot') {
      if (!pilotAudioRef.current) {
        pilotAudioRef.current = new PilotAudioEngine();
      }
      pilotAudioRef.current.start();
      pilotAudioRef.current.setMuted(audioMuted);
      pilotAudioRef.current.setAmbientEnabled(ambientEnabledRef.current);
      const active = vehicles.find((v) => v.id === selectedVehicleIdRef.current);
      if (active) {
        lastAudioSampleRef.current = {
          id: active.id,
          speedKmh: active.speedKmh,
          ts: performance.now(),
        };
        pilotAudioRef.current.update(active, environmentRef.current.weather, {
          timeOfDayHours: environmentRef.current.timeOfDayHours,
        });
      }
    } else {
      lastAudioSampleRef.current = null;
      pilotAudioRef.current?.stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appMode]);

  useEffect(() => {
    pilotAudioRef.current?.setMuted(audioMuted);
  }, [audioMuted]);

  useEffect(() => {
    pilotAudioRef.current?.setAmbientEnabled(ambientEnabled);
  }, [ambientEnabled]);

  useEffect(() => {
    return () => {
      pilotAudioRef.current?.destroy();
      pilotAudioRef.current = null;
    };
  }, []);

  // DeviceOrientation Gyroscope listener in Pilot Mode
  useEffect(() => {
    if (appMode !== 'pilot' || gyroStatus !== 'active') {
      gyroInputRef.current = {};
      return;
    }

    let receivedReading = false;
    const onOrientation = (event: DeviceOrientationEvent) => {
      if (event.beta === null || event.gamma === null) return;
      receivedReading = true;
      lastGyroReadingRef.current = { beta: event.beta, gamma: event.gamma };
      if (!gyroCalibrationRef.current) {
        gyroCalibrationRef.current = { beta: event.beta, gamma: event.gamma };
      }
      gyroInputRef.current = mapGyroToPilotInput(
        event.beta,
        event.gamma,
        gyroCalibrationRef.current,
        selectedVehicleTypeRef.current,
      );
    };

    window.addEventListener('deviceorientation', onOrientation);
    const sensorCheckTimer = window.setTimeout(() => {
      if (!receivedReading) {
        setGyroNotice('Gyro ON — tilt sensor not detected on this browser (use mobile device or arrow keys)');
      }
    }, 1400);

    return () => {
      window.clearTimeout(sensorCheckTimer);
      window.removeEventListener('deviceorientation', onOrientation);
      gyroInputRef.current = {};
    };
  }, [appMode, gyroStatus]);

  // Auto-dismiss transient gyro notices and co-pilot captions
  useEffect(() => {
    if (!gyroNotice) return;
    const t = window.setTimeout(() => setGyroNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [gyroNotice]);

  useEffect(() => {
    if (!copilotCaption) return;
    const t = window.setTimeout(() => setCopilotCaption(null), 4500);
    return () => window.clearTimeout(t);
  }, [copilotCaption]);

  // Procedural ATC Radio transmissions & Web Speech TTS synthesis in Pilot Mode
  useEffect(() => {
    if (appMode !== 'pilot' || !atcEnabled) {
      return;
    }
    const emitAtc = () => {
      const veh = vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current);
      if (!veh) return;
      const env = environmentRef.current;
      const isNight = computeSolarLighting(env.timeOfDayHours).isNight;
      const msg = generateAtcMessage(veh, isNight);
      setAtcMessage(msg);
      playAtcRadioSquelch(audioMutedRef.current, {
        msg,
        ttsEnabled: ttsEnabledRef.current,
      });
    };
    emitAtc();
    const timer = window.setInterval(emitAtc, 15_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appMode, atcEnabled, selectedVehicleId]);

  // Sync Photo Mode FOV & 3D Blackbox Ghost Replay timeline
  useEffect(() => {
    globeRef.current?.setPhotoFov(photoMode.active ? photoMode.fovDeg : 60);
  }, [photoMode.active, photoMode.fovDeg]);

  useEffect(() => {
    if (!replaySamples || !replayPlaying || replaySamples.length <= 1) return;
    let lastTs = performance.now();
    let rafId = 0;
    const totalDur = Math.max(
      0.5,
      replaySamples[replaySamples.length - 1].tSec - replaySamples[0].tSec,
    );
    const idxPerSec = (replaySamples.length - 1) / totalDur;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setReplayIndex((prev) => {
        const next = prev + dt * idxPerSec * replaySpeed;
        if (next >= replaySamples.length - 1) {
          setReplayPlaying(false);
          return replaySamples.length - 1;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [replaySamples, replayPlaying, replaySpeed]);

  // Keyboard controls for Pilot Simulator Mode + global H Photo Mode toggle
  // Arrows (Left/Right/Up/Down) + WASD for steering/pitch/altitude; PageUp/PageDown (+/-) for Thrust
  useEffect(() => {
    const updateKey = (code: string, pressed: boolean, e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;

      if (code === 'KeyH' && pressed && !e.repeat && !showSplash) {
        e.preventDefault();
        setPhotoMode((prev) => ({
          ...prev,
          active: !prev.active,
          hideHud: false,
        }));
        return;
      }

      if (appModeRef.current !== 'pilot') return;

      if (pressed) {
        pilotAudioRef.current?.unlock();
        unlockCockpitSpeech();
      }

      if (code === 'Escape' && pressed) {
        cancelCockpitSpeech();
        setAppMode('explore');
        setPilotInput(DEFAULT_PILOT_INPUT);
        return;
      }

      if (code === 'KeyP' && pressed && !e.repeat) {
        e.preventDefault();
        setVehicles((prev) =>
          prev.map((v) => {
            if (v.id !== selectedVehicleIdRef.current) return v;
            const ap = v.autopilot ?? createDefaultAutopilot(v);
            return {
              ...v,
              autopilot: {
                ...ap,
                enabled: !ap.enabled,
                hdgHoldDeg: Math.round(v.headingDeg),
                altHoldFt: Math.round(v.altitudeM * 3.28084),
              },
            };
          }),
        );
        return;
      }

      if (code === 'KeyB' && pressed && !e.repeat) {
        e.preventDefault();
        setVehicles((prev) =>
          prev.map((v) =>
            v.id === selectedVehicleIdRef.current ? { ...v, airbrakeActive: !v.airbrakeActive } : v,
          ),
        );
        return;
      }

      if (code === 'KeyR' && pressed && !e.repeat) {
        if (
          selectedVehicleTypeRef.current === 'aeroplane' ||
          selectedVehicleTypeRef.current === 'fighter'
        ) {
          e.preventDefault();
          setVehicles((prev) =>
            prev.map((v) =>
              v.id === selectedVehicleIdRef.current
                ? {
                    ...v,
                    reverserActive: toggleThrustReverser(
                      v.reverserActive,
                      v.aglM,
                      v.speedKnots,
                    ),
                  }
                : v,
            ),
          );
        }
        return;
      }

      if ((code === 'BracketLeft' || code === 'BracketRight') && pressed && !e.repeat) {
        if (
          selectedVehicleTypeRef.current === 'aeroplane' ||
          selectedVehicleTypeRef.current === 'fighter'
        ) {
          e.preventDefault();
          const dir: 1 | -1 = code === 'BracketRight' ? 1 : -1;
          setVehicles((prev) =>
            prev.map((v) =>
              v.id === selectedVehicleIdRef.current
                ? { ...v, flapsDeg: cycleFlapSetting(v.flapsDeg, dir) }
                : v,
            ),
          );
        }
        return;
      }

      if (code === 'KeyL' && pressed && !e.repeat) {
        e.preventDefault();
        setEnvironment((prev) => ({ ...prev, searchlightEnabled: !prev.searchlightEnabled }));
        return;
      }

      if (code === 'KeyN' && pressed && !e.repeat) {
        e.preventDefault();
        setEnvironment((prev) => ({ ...prev, nvgMode: !prev.nvgMode }));
        return;
      }

      if (code === 'KeyX' && pressed && !e.repeat) {
        e.preventDefault();
        const active = vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current);
        if (active && !active.crashed) {
          if ((active.flaresRemaining ?? 0) <= 0) {
            setCopilotCaption('Countermeasure flare magazines empty');
          } else {
            const res = deployCountermeasureFlares(missilesRef.current, active);
            missilesRef.current = res.missiles;
            setMissiles(res.missiles);
            const remaining = Math.max(0, (active.flaresRemaining ?? 12) - 1);
            setVehicles((prev) =>
              prev.map((v) => (v.id === active.id ? { ...v, flaresRemaining: remaining } : v)),
            );
            triggerSafetyAlarmTone('geofence', 0.9, audioMutedRef.current);
            setCopilotCaption(
              res.decoyedCount > 0
                ? `Flares Deployed! (${res.decoyedCount} interceptor decoyed · ${remaining} left)`
                : `Flares Deployed! (${remaining} left)`,
            );
          }
        }
        return;
      }

      if (code === 'KeyG' && pressed && !e.repeat) {
        if (
          selectedVehicleTypeRef.current === 'aeroplane' ||
          selectedVehicleTypeRef.current === 'helicopter' ||
          selectedVehicleTypeRef.current === 'fighter'
        ) {
          e.preventDefault();
          setVehicles((prev) =>
            prev.map((v) => {
              if (v.id !== selectedVehicleIdRef.current) return v;
              const toggled = toggleLandingGear(v);
              triggerLandingGearTone(toggled.landingGearTarget, audioMutedRef.current);
              return toggled;
            }),
          );
        }
        return;
      }

      if (code === 'KeyR' && pressed && !e.repeat) {
        const cur = vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current);
        if (cur?.crashed) {
          e.preventDefault();
          const gElev =
            globeRef.current?.sampleGroundElevation(cur.lat, cur.lng) ??
            Math.max(0, cur.altitudeM - 200);
          setVehicles((prev) =>
            prev.map((v) => (v.id === cur.id ? recoverCrashedVehicle(v, gElev) : v)),
          );
          activeEmergencyRef.current = null;
          setActiveEmergency(null);
          setPilotInput(DEFAULT_PILOT_INPUT);
        }
        return;
      }

      const isHeli = selectedVehicleTypeRef.current === 'helicopter';
      const customAction = findActionForKey(code, inputBindingsRef.current);

      if (pressed && !e.repeat && customAction) {
        if (customAction === 'flapsUp' || customAction === 'flapsDown') {
          if (
            selectedVehicleTypeRef.current === 'aeroplane' ||
            selectedVehicleTypeRef.current === 'fighter'
          ) {
            e.preventDefault();
            const dir: 1 | -1 = customAction === 'flapsUp' ? 1 : -1;
            setVehicles((prev) =>
              prev.map((v) =>
                v.id === selectedVehicleIdRef.current
                  ? { ...v, flapsDeg: cycleFlapSetting(v.flapsDeg, dir) }
                  : v,
              ),
            );
            return;
          }
        }
        if (customAction === 'gearToggle') {
          if (
            selectedVehicleTypeRef.current === 'aeroplane' ||
            selectedVehicleTypeRef.current === 'helicopter' ||
            selectedVehicleTypeRef.current === 'fighter'
          ) {
            e.preventDefault();
            setVehicles((prev) =>
              prev.map((v) => {
                if (v.id !== selectedVehicleIdRef.current) return v;
                const toggled = toggleLandingGear(v);
                triggerLandingGearTone(toggled.landingGearTarget, audioMutedRef.current);
                return toggled;
              }),
            );
            return;
          }
        }
        if (customAction === 'searchlight') {
          e.preventDefault();
          setEnvironment((prev) => ({ ...prev, searchlightEnabled: !prev.searchlightEnabled }));
          return;
        }
        if (customAction === 'nvg') {
          e.preventDefault();
          setEnvironment((prev) => ({ ...prev, nvgMode: !prev.nvgMode }));
          return;
        }
      }

      const next: Partial<PilotInput> = {};
      if (customAction === 'pitchUp') {
        if (isHeli) next.ascend = pressed;
        else next.pitchUp = pressed;
      } else if (customAction === 'pitchDown') {
        if (isHeli) next.descend = pressed;
        else next.pitchDown = pressed;
      } else if (customAction === 'turnLeft') {
        next.turnLeft = pressed;
      } else if (customAction === 'turnRight') {
        next.turnRight = pressed;
      } else if (customAction === 'throttleUp') {
        next.throttleUp = pressed;
      } else if (customAction === 'throttleDown') {
        next.throttleDown = pressed;
      } else if (customAction === 'brake') {
        next.brake = pressed;
      } else {
        switch (code) {
          case 'ArrowUp':
            if (isHeli) next.ascend = pressed;
            else next.pitchUp = pressed;
            break;
          case 'ArrowDown':
            if (isHeli) next.descend = pressed;
            else next.pitchDown = pressed;
            break;
          case 'ArrowLeft':
            next.turnLeft = pressed;
            break;
          case 'ArrowRight':
            next.turnRight = pressed;
            break;
          case 'PageUp':
            next.throttleUp = pressed;
            break;
          case 'PageDown':
            next.throttleDown = pressed;
            break;
          case 'KeyQ':
            next.ascend = pressed;
            break;
          case 'KeyE':
            next.descend = pressed;
            break;
          default:
            return;
        }
      }

      e.preventDefault();
      setPilotInput((prev) => ({ ...prev, ...next }));
    };

    const onKeyDown = (e: KeyboardEvent) => updateKey(e.code, true, e);
    const onKeyUp = (e: KeyboardEvent) => updateKey(e.code, false, e);
    const onBlur = () => setPilotInput(DEFAULT_PILOT_INPUT);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [showSplash]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? vehicles[0] ?? null,
    [vehicles, selectedVehicleId],
  );
  if (selectedVehicle) {
    selectedVehicleTypeRef.current = selectedVehicle.type;
  }

  // Real-time vehicle engine pitch, racing acceleration/deceleration & ambient synth updates
  useEffect(() => {
    if (appMode !== 'pilot' || !selectedVehicle) return;
    const now = performance.now();
    const prev = lastAudioSampleRef.current;
    let accelKmhPerSec = 0;
    if (prev && prev.id === selectedVehicle.id) {
      const dtSec = Math.max(0.03, (now - prev.ts) / 1000);
      accelKmhPerSec = (selectedVehicle.speedKmh - prev.speedKmh) / dtSec;
    }
    lastAudioSampleRef.current = {
      id: selectedVehicle.id,
      speedKmh: selectedVehicle.speedKmh,
      ts: now,
    };
    pilotAudioRef.current?.update(selectedVehicle, environment.weather, {
      accelKmhPerSec,
      braking: pilotInput.brake || pilotInput.throttleDown,
      timeOfDayHours: environment.timeOfDayHours,
    });
  }, [
    appMode,
    selectedVehicle,
    environment.weather,
    environment.timeOfDayHours,
    pilotInput.brake,
    pilotInput.throttleDown,
  ]);

  const aglApproxM = Math.max(250, telemetry.cameraAltitudeM - telemetry.terrainElevationM);
  const lookAheadDistM = Math.min(
    18000,
    Math.max(
      600,
      aglApproxM / Math.tan((Math.max(14, Math.abs(telemetry.pitchDeg)) * Math.PI) / 180),
    ),
  );
  const tacticalCenter = destinationPoint(
    telemetry.lat,
    telemetry.lng,
    telemetry.headingDeg,
    lookAheadDistM,
  );
  const tacticalLatBucket = Math.round(tacticalCenter.lat * 250);
  const tacticalLngBucket = Math.round(tacticalCenter.lng * 250);
  const tacticalRadiusM = Math.max(
    1400,
    Math.min(3400, Math.round((aglApproxM * 0.42) / 200) * 200),
  );
  const tacticalAnalysis = useMemo(() => {
    if (!environment.tacticalOverlay || appMode !== 'explore') return null;
    return analyzeTacticalTerrain(
      tacticalCenter.lat,
      tacticalCenter.lng,
      (la, ln) => globeRef.current?.sampleGroundElevation(la, ln) ?? proceduralElevationAt(la, ln),
      tacticalRadiusM,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [environment.tacticalOverlay, appMode, tacticalLatBucket, tacticalLngBucket, tacticalRadiusM]);

  const handleToggleDefaultSatellite = useCallback(() => {
    setImageryMode((prev) => (prev === 'satellite' ? 'default' : 'satellite'));
  }, []);

  const handleCycleTerrainExaggeration = useCallback(() => {
    setTerrainExaggeration((prev) => {
      const idx = EXAGGERATION_STEPS.indexOf(prev);
      return EXAGGERATION_STEPS[(idx + 1) % EXAGGERATION_STEPS.length];
    });
  }, []);

  const handleToggleWeatherQuick = useCallback(() => {
    setEnvironment((prev) => {
      const idx = WEATHER_CYCLE.indexOf(prev.weather);
      return { ...prev, weather: WEATHER_CYCLE[(idx + 1) % WEATHER_CYCLE.length] };
    });
  }, []);

  const handleUpdateEnvironment = useCallback((patch: Partial<EnvironmentState>) => {
    setEnvironment((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectRegion = useCallback((region: RegionPreset) => {
    setFollowVehicle(false);
    setActiveRegionId(region.id);
    setActiveRegionLabel(region.name);
    globeRef.current?.flyToLocation(
      region.lat,
      region.lng,
      region.cameraAlt,
      region.pitch,
      region.heading,
    );
  }, []);

  const handleFlyToCoordinates = useCallback(
    (lat: number, lng: number, altM: number, label: string) => {
      setFollowVehicle(false);
      setActiveRegionLabel(label);
      globeRef.current?.flyToLocation(lat, lng, altM, -34, 352);
    },
    [],
  );

  const handleTrackVehicle = useCallback((vehicle: TrackedVehicle) => {
    setSelectedVehicleId(vehicle.id);
    setFollowVehicle(true);
    setActiveRegionId(vehicle.regionId);
    const reg = REGION_PRESETS.find((r) => r.id === vehicle.regionId);
    if (reg) setActiveRegionLabel(reg.name);
  }, []);

  const handlePilotVehicle = useCallback((vehicle: TrackedVehicle) => {
    unlockCockpitSpeech();
    missilesRef.current = [];
    setMissiles([]);
    rwrLockRef.current = 0;
    setSelectedVehicleId(vehicle.id);
    setFollowVehicle(false);
    setFleetOpen(false);
    setCacheOpen(false);
    setPilotInput(DEFAULT_PILOT_INPUT);
    setActiveRegionId(vehicle.regionId);
    lastPilotPosRef.current = { lat: vehicle.lat, lng: vehicle.lng };
    lastProficiencyTickRef.current = performance.now();
    blackboxRecorderRef.current.reset();
    setAppMode('pilot');
    try {
      if (window.localStorage.getItem('terrascope_manual_seen_v1') !== '1') {
        setFlightManualOpen(true);
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  const handleLaunchPilot = useCallback(() => {
    const target =
      vehicles.find((v) => v.id === selectedVehicleId) ??
      vehicles.find((v) => v.regionId === activeRegionId) ??
      vehicles[0];
    if (target) {
      handlePilotVehicle(target);
    }
  }, [vehicles, selectedVehicleId, activeRegionId, handlePilotVehicle]);

  const handleSwitchPilotVehicleType = useCallback(
    (type: VehicleType) => {
      const regionalMatch = vehicles.find(
        (v) => v.type === type && v.regionId === activeRegionId,
      );
      const anyMatch = vehicles.find((v) => v.type === type);
      const next = regionalMatch ?? anyMatch;
      if (next) {
        const prefFinish = preferredPaintFinishRef.current;
        if (prefFinish && next.paintFinish !== prefFinish) {
          setVehicles((prev) =>
            prev.map((v) => (v.id === next.id ? { ...v, paintFinish: prefFinish } : v)),
          );
        }
        missilesRef.current = [];
        setMissiles([]);
        rwrLockRef.current = 0;
        setSelectedVehicleId(next.id);
        setActiveRegionId(next.regionId);
        setPilotInput(DEFAULT_PILOT_INPUT);
      }
    },
    [vehicles, activeRegionId],
  );

  const handleExitPilot = useCallback(() => {
    cancelCockpitSpeech();
    missilesRef.current = [];
    setMissiles([]);
    rwrLockRef.current = 0;
    setAppMode('explore');
    setVrModeActive(false);
    setSkillsModalOpen(false);
    setBlackboxModalOpen(false);
    setFlightManualOpen(false);
    activeEmergencyRef.current = null;
    setActiveEmergency(null);
    lightningRef.current = INITIAL_LIGHTNING_STATE;
    setLightningState(INITIAL_LIGHTNING_STATE);
    lastLightningUiFlashRef.current = 0;
    setPilotInput(DEFAULT_PILOT_INPUT);
    if (selectedVehicle) {
      globeRef.current?.flyToLocation(
        selectedVehicle.lat - 0.02,
        selectedVehicle.lng,
        Math.max(4200, selectedVehicle.altitudeM + 2600),
        -34,
        352,
      );
    }
  }, [selectedVehicle]);

  const handleChangePilotCallsign = useCallback((callsign: string) => {
    const cleaned = callsign.slice(0, 14);
    setPilotCallsign(cleaned);
    try {
      window.localStorage.setItem('terrascope_callsign_v1', cleaned || 'MAVERICK-01');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleCloseFlightManual = useCallback(() => {
    setFlightManualOpen(false);
    try {
      window.localStorage.setItem('terrascope_manual_seen_v1', '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleUpgradeSkill = useCallback((skillId: SkillId) => {
    setProficiency((prev) => {
      const next = upgradePilotSkill(prev, skillId);
      savePilotProficiency(next);
      return next;
    });
  }, []);

  const handleOpenBlackbox = useCallback(() => {
    const veh =
      vehicles.find((v) => v.id === selectedVehicleIdRef.current) ?? vehicles[0];
    if (veh && (!blackboxEvent || blackboxEvent.type === 'manual')) {
      setBlackboxEvent(
        blackboxRecorderRef.current.snapshot(
          veh,
          'manual',
          'Flight Session Review & 60s Blackbox',
          `Telemetry & post-flight session report for ${pilotCallsignRef.current || 'MAVERICK-01'}`,
          pilotCallsignRef.current,
        ),
      );
    }
    setBlackboxModalOpen(true);
  }, [vehicles, blackboxEvent]);

  const handleExportMissionJson = useCallback(() => {
    const veh =
      vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current) ??
      vehiclesStateRef.current[0] ??
      null;
    const liveSnapshot = veh
      ? blackboxRecorderRef.current.snapshot(
          veh,
          'manual',
          'Active Session Telemetry Snapshot',
          `Live flight telemetry summary for ${pilotCallsignRef.current || 'MAVERICK-01'}`,
          pilotCallsignRef.current,
        )
      : null;

    const combinedReports: BlackboxEvent[] = [...blackboxHistoryRef.current];
    if (blackboxEvent && !combinedReports.some((r) => r.id === blackboxEvent.id)) {
      combinedReports.unshift(blackboxEvent);
    }
    if (liveSnapshot && liveSnapshot.samples.length > 0 && !combinedReports.some((r) => r.id === liveSnapshot.id)) {
      combinedReports.unshift(liveSnapshot);
    }

    const payload = buildPilotMissionExport({
      pilotCallsign: pilotCallsignRef.current,
      proficiency: proficiencyRef.current,
      activeVehicle: veh,
      weather: environmentRef.current.weather,
      blackboxReports: combinedReports,
    });
    const jsonText = serializeMissionExportJson(payload);
    const filename = buildMissionExportFilename(pilotCallsignRef.current);
    triggerJsonFileDownload(filename, jsonText);
  }, [blackboxEvent]);

  const handleRefuelVehicle = useCallback(() => {
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selectedVehicleIdRef.current ? refuelAndCoolVehicle(v) : v,
      ),
    );
  }, []);

  const handleRecoverCrashedVehicle = useCallback(() => {
    pilotAudioRef.current?.unlock();
    missilesRef.current = [];
    setMissiles([]);
    rwrLockRef.current = 0;
    setVehicles((prev) =>
      prev.map((v) => {
        if (v.id !== selectedVehicleIdRef.current) return v;
        const gElev =
          globeRef.current?.sampleGroundElevation(v.lat, v.lng) ?? Math.max(0, v.altitudeM - 200);
        return recoverCrashedVehicle(v, gElev);
      }),
    );
    activeEmergencyRef.current = null;
    setActiveEmergency(null);
    setPilotInput(DEFAULT_PILOT_INPUT);
  }, []);

  const handlePracticeRunwayLanding = useCallback(
    (icao?: string, runwayEnd: RunwayEnd = 'primary', weatherPresetId?: ApproachWeatherPresetId) => {
      pilotAudioRef.current?.unlock();
      const active = vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current);
      const targetAirport =
        (icao ? WORLD_AIRPORTS.find((a) => a.icao === icao) : null) ??
        findNearestAirport(
          active?.lat ?? REGION_PRESETS[0].lat,
          active?.lng ?? REGION_PRESETS[0].lng,
        ).airport;
      const spawnDistM = targetAirport.lengthM < 1000 ? 2800 : 4200;
      const preset = computeApproachFinalPreset(targetAirport, spawnDistM, runwayEnd);
      const oriented = resolveAirportRunwayEnd(targetAirport, runwayEnd);
      const gsDeg = oriented.glideSlopeDeg ?? 3.0;
      const sinkFpm = targetAirport.lengthM < 1000 ? -560 : -630;
      const chosenWeather = weatherPresetId ?? activeApproachWeatherRef.current;

      activeApproachWeatherRef.current = chosenWeather;
      activeApproachAirportRef.current = { icao: targetAirport.icao, end: runwayEnd };
      approachTraceRef.current = [];
      lastApproachSampleDistRef.current = Infinity;
      setTouchdownCardOpen(false);
      globeRef.current?.predecodeTerrainAt(targetAirport.lat, targetAirport.lng, 11);
      globeRef.current?.predecodeTerrainAt(preset.lat, preset.lng, 11);
      setVehicles((prev) =>
        prev.map((v) => {
          if (v.id !== selectedVehicleIdRef.current) return v;
          const oppHdg = (preset.headingDeg + 180) % 360;
          const seedTrail: Array<[number, number, number]> = [360, 260, 170, 45].map((backM) => {
            const pt = destinationPoint(preset.lat, preset.lng, oppHdg, backM);
            const climbM = Math.tan((gsDeg * Math.PI) / 180) * backM;
            return [pt.lng, pt.lat, preset.altitudeM + climbM];
          });
          return {
            ...v,
            lat: preset.lat,
            lng: preset.lng,
            altitudeM: preset.altitudeM,
            headingDeg: preset.headingDeg,
            pitchDeg: preset.pitchDeg,
            rollDeg: preset.rollDeg,
            speedKnots: preset.speedKnots,
            speedKmh: Math.round(preset.speedKnots * 1.852),
            verticalSpeedFpm: sinkFpm,
            throttle: preset.throttlePct,
            trimDeg: preset.pitchDeg,
            airbrakeActive: false,
            autopilot: v.autopilot ? { ...v.autopilot, enabled: false } : v.autopilot,
            flapsDeg: v.type === 'aeroplane' || v.type === 'fighter' ? 25 : v.flapsDeg,
            trail: seedTrail,
            landingGearTarget: 'down',
            landingGearState: 'down',
            landingGearProgress: 1,
            crashed: false,
            engineFailed: false,
            stallWarning: false,
            isStalling: false,
          };
        }),
      );
      setEnvironment((prev) => ({
        ...prev,
        approachMode: 'high-alt-ils',
        ...(chosenWeather ? buildApproachWeatherPatch(chosenWeather, oriented.headingDeg) : {}),
      }));
      setPilotInput(DEFAULT_PILOT_INPUT);
      const wxLabel = chosenWeather ? ` · ${getApproachWeatherPreset(chosenWeather).shortLabel}` : '';
      setCopilotCaption(
        `Cleared ${gsDeg.toFixed(1)}° final ${targetAirport.icao} RWY ${preset.runwayLabel}${wxLabel} · Target ${preset.speedKnots} KT`,
      );
    },
    [],
  );

  const handleDeployFlares = useCallback(() => {
    pilotAudioRef.current?.unlock();
    unlockCockpitSpeech();
    const active = vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current);
    if (!active || active.crashed) return;
    if ((active.flaresRemaining ?? 0) <= 0) {
      setCopilotCaption('Countermeasure flare magazines empty');
      return;
    }
    const res = deployCountermeasureFlares(missilesRef.current, active);
    missilesRef.current = res.missiles;
    setMissiles(res.missiles);
    const remaining = Math.max(0, (active.flaresRemaining ?? 12) - 1);
    setVehicles((prev) =>
      prev.map((v) => (v.id === active.id ? { ...v, flaresRemaining: remaining } : v)),
    );
    triggerSafetyAlarmTone('geofence', 0.9, audioMutedRef.current);
    setCopilotCaption(
      res.decoyedCount > 0
        ? `Flares Deployed! (${res.decoyedCount} interceptor decoyed · ${remaining} left)`
        : `Flares Deployed! (${remaining} left)`,
    );
  }, []);

  const handleToggleLandingGear = useCallback(() => {
    pilotAudioRef.current?.unlock();
    setVehicles((prev) =>
      prev.map((v) => {
        if (v.id !== selectedVehicleIdRef.current) return v;
        const toggled = toggleLandingGear(v);
        triggerLandingGearTone(toggled.landingGearTarget, audioMutedRef.current);
        return toggled;
      }),
    );
  }, []);

  const handleSetControl = useCallback((key: keyof PilotInput, active: boolean) => {
    if (active) {
      pilotAudioRef.current?.unlock();
    }
    setPilotInput((prev) => ({ ...prev, [key]: active }));
  }, []);

  const handleSetThrottle = useCallback((pct: number) => {
    pilotAudioRef.current?.unlock();
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selectedVehicleIdRef.current ? { ...v, throttle: clamped } : v,
      ),
    );
  }, []);

  const handleToggleArtificialHorizon = useCallback(() => {
    setArtificialHorizonEnabled((prev) => !prev);
  }, []);

  const handleToggleHoverLock = useCallback(() => {
    setPilotInput((prev) => ({ ...prev, hoverLock: !prev.hoverLock }));
  }, []);

  const handleToggleOnRoadMode = useCallback(() => {
    setEnvironment((prev) => ({ ...prev, onRoadMode: !prev.onRoadMode }));
  }, []);

  const handleSelectPilotCameraView = useCallback(
    (view: PilotCameraView) => {
      if (
        view === 'road' &&
        selectedVehicle &&
        selectedVehicle.type !== 'car' &&
        selectedVehicle.type !== 'bike'
      ) {
        const regionalCar =
          vehicles.find((v) => v.type === 'car' && v.regionId === activeRegionId) ??
          vehicles.find((v) => v.type === 'car');
        if (regionalCar) {
          setSelectedVehicleId(regionalCar.id);
          setActiveRegionId(regionalCar.regionId);
          setPilotInput(DEFAULT_PILOT_INPUT);
        }
      }
      if (view !== 'cockpit') {
        setVrModeActive(false);
      }
      setEnvironment((prev) => ({
        ...prev,
        pilotCameraView: view,
        onRoadMode: view === 'road' ? true : prev.onRoadMode,
      }));
    },
    [selectedVehicle, vehicles, activeRegionId],
  );

  const handleToggleVrMode = useCallback(() => {
    setVrModeActive((prev) => {
      const next = !prev;
      if (next) {
        setEnvironment((env) => ({ ...env, pilotCameraView: 'cockpit' }));
      }
      return next;
    });
  }, []);

  const handleResetVrHead = useCallback(() => {
    globeRef.current?.resetVrHead();
  }, []);

  const buildLocalTelemetryPayload = useCallback(() => {
    const veh =
      vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current) ??
      vehiclesStateRef.current[0];
    return {
      callsign: pilotCallsignRef.current || 'MAVERICK-01',
      vehicleType: veh?.type ?? 'aeroplane',
      lat: veh?.lat ?? 33.712,
      lng: veh?.lng ?? 73.052,
      altitudeM: veh?.altitudeM ?? 2850,
      headingDeg: veh?.headingDeg ?? 35,
      pitchDeg: veh?.pitchDeg ?? 0,
      rollDeg: veh?.rollDeg ?? 0,
      speedKnots: veh?.speedKnots ?? 165,
      regionId: activeRegionIdRef.current,
    };
  }, []);

  const handleChangeHudTheme = useCallback((theme: HudThemeId) => {
    setHudTheme(theme);
    saveHudThemeId(theme);
  }, []);

  const handleSelectVariant = useCallback((variantId: VehicleVariantId) => {
    const spec = getVariantSpec(variantId);
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selectedVehicleIdRef.current
          ? {
              ...v,
              variantId,
              liveryColor: v.liveryColor ?? spec.defaultLivery,
              status: spec.label,
            }
          : v,
      ),
    );
  }, []);

  const handleSelectLivery = useCallback((colorHex: string) => {
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selectedVehicleIdRef.current
          ? { ...v, liveryColor: colorHex }
          : v,
      ),
    );
  }, []);

  const handleSelectPaintFinish = useCallback((paintFinish: PaintFinishId) => {
    preferredPaintFinishRef.current = paintFinish;
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selectedVehicleIdRef.current
          ? { ...v, paintFinish }
          : v,
      ),
    );
  }, []);

  const handleToggleAutopilot = useCallback(
    (mode: 'enabled' | 'navMode' | 'approachMode' = 'enabled') => {
      setVehicles((prev) =>
        prev.map((v) => {
          if (v.id !== selectedVehicleIdRef.current) return v;
          const ap = v.autopilot ?? createDefaultAutopilot(v);
          if (mode === 'approachMode') {
            const nextAppr = !ap.approachMode;
            return {
              ...v,
              autopilot: {
                ...ap,
                enabled: nextAppr ? true : ap.enabled,
                approachMode: nextAppr,
                navMode: nextAppr ? false : ap.navMode,
                hdgHoldDeg: Math.round(v.headingDeg),
                altHoldFt: Math.round(v.altitudeM * 3.28084),
              },
            };
          }
          if (mode === 'navMode') {
            const nextNav = !ap.navMode;
            return {
              ...v,
              autopilot: {
                ...ap,
                enabled: nextNav ? true : ap.enabled,
                navMode: nextNav,
                approachMode: nextNav ? false : ap.approachMode,
                hdgHoldDeg: Math.round(v.headingDeg),
                altHoldFt: Math.round(v.altitudeM * 3.28084),
              },
            };
          }
          const nextEnabled = !ap.enabled;
          return {
            ...v,
            autopilot: {
              ...ap,
              enabled: nextEnabled,
              approachMode: nextEnabled ? ap.approachMode : false,
              hdgHoldDeg: Math.round(v.headingDeg),
              altHoldFt: Math.round(v.altitudeM * 3.28084),
            },
          };
        }),
      );
    },
    [],
  );

  const handleStartDailyChallenge = useCallback(
    (challenge: DailyApproachChallenge) => {
      setEnvironment((prev) => ({
        ...prev,
        timeOfDayHours: challenge.timeOfDayHours,
      }));
      handlePracticeRunwayLanding(
        challenge.airportIcao,
        challenge.runwayEnd,
        challenge.weatherPresetId,
      );
      setCopilotCaption(
        `Daily Challenge: ${challenge.title} · Target ${challenge.targetGrade} (${challenge.targetScore}+) · +${challenge.bonusXp} XP`,
      );
    },
    [handlePracticeRunwayLanding],
  );

  const handleShareChallenge = useCallback(
    (scorecard: TouchdownScorecard): string | null => {
      if (!scorecard.airportIcao) return null;
      const replay = loadApproachReplay(scorecard.id);
      const payload: SharedApproachChallenge = {
        v: 1,
        icao: scorecard.airportIcao,
        runwayEnd: scorecard.runwayEnd ?? 'primary',
        weatherPresetId: scorecard.weatherPresetId ?? activeApproachWeatherRef.current ?? 'calm-vfr',
        timeOfDayHours: environment.timeOfDayHours ?? 12.5,
        creatorCallsign: pilotCallsignRef.current || 'PILOT',
        grade: scorecard.grade,
        score: scorecard.score,
        touchdownFpm: scorecard.verticalSpeedFpm,
        ghost: compactGhostForShare(replay ?? undefined, 20),
      };
      return buildChallengeShareUrl(payload);
    },
    [environment.timeOfDayHours],
  );

  const handleShareReplay = useCallback((): string | null => {
    if (!replaySamples || replaySamples.length < 2) return null;
    if (lastTouchdown && lastTouchdown.airportIcao) {
      return handleShareChallenge(lastTouchdown);
    }
    const lastPt = replaySamples[replaySamples.length - 1];
    const nearest =
      WORLD_AIRPORTS.reduce((best, ap) => {
        const dBest = Math.hypot(best.lat - lastPt.lat, best.lng - lastPt.lng);
        const dAp = Math.hypot(ap.lat - lastPt.lat, ap.lng - lastPt.lng);
        return dAp < dBest ? ap : best;
      }, WORLD_AIRPORTS[0]) ?? WORLD_AIRPORTS[0];
    return buildChallengeShareUrl({
      v: 1,
      icao: nearest.icao,
      runwayEnd: 'primary',
      weatherPresetId: activeApproachWeatherRef.current ?? 'calm-vfr',
      timeOfDayHours: environment.timeOfDayHours ?? 12.5,
      creatorCallsign: pilotCallsignRef.current || 'PILOT',
      grade: 'A',
      score: 85,
      touchdownFpm: Math.round(lastPt.verticalSpeedFpm),
      ghost: compactGhostForShare(replaySamples, 20),
    });
  }, [replaySamples, lastTouchdown, handleShareChallenge, environment.timeOfDayHours]);

  const handleImportChallenge = useCallback(
    (shared: SharedApproachChallenge) => {
      if (shared.ghost.length >= 2) {
        const ghostSamples = expandSharedGhostToSamples(shared);
        saveBestApproachGhost({
          landingId: `shared-${shared.icao}-${Date.now()}`,
          airportIcao: shared.icao,
          runwayEnd: shared.runwayEnd,
          runwayLabel: '',
          score: shared.score,
          grade: shared.grade,
          samples: ghostSamples,
        });
        setShowBestGhost(true);
      }
      setEnvironment((prev) => ({
        ...prev,
        timeOfDayHours: shared.timeOfDayHours,
      }));
      handlePracticeRunwayLanding(
        shared.icao,
        shared.runwayEnd,
        shared.weatherPresetId,
      );
      setCopilotCaption(
        `Shared Challenge: ${shared.creatorCallsign}'s ${shared.grade} (${shared.score}) at ${shared.icao}`,
      );
    },
    [handlePracticeRunwayLanding],
  );

  // Auto-load ?challenge=TS3D-... shared link when opened directly
  const sharedUrlConsumedRef = useRef(false);
  useEffect(() => {
    if (sharedUrlConsumedRef.current || typeof window === 'undefined') return;
    const shared = parseChallengeFromSearch(window.location.search);
    if (!shared) return;
    sharedUrlConsumedRef.current = true;
    handleImportChallenge(shared);
  }, [handleImportChallenge]);

  const handleCycleFlaps = useCallback((dir: 1 | -1 = 1) => {
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selectedVehicleIdRef.current
          ? { ...v, flapsDeg: cycleFlapSetting(v.flapsDeg, dir) }
          : v,
      ),
    );
  }, []);

  const handleToggleAirbrake = useCallback(() => {
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selectedVehicleIdRef.current
          ? { ...v, airbrakeActive: !v.airbrakeActive }
          : v,
      ),
    );
  }, []);

  const handleToggleReverser = useCallback(() => {
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selectedVehicleIdRef.current
          ? {
              ...v,
              reverserActive: toggleThrustReverser(v.reverserActive, v.aglM, v.speedKnots),
            }
          : v,
      ),
    );
  }, []);

  const handleAdjustTrim = useCallback((deltaDeg: number | 'reset') => {
    setVehicles((prev) =>
      prev.map((v) => {
        if (v.id !== selectedVehicleIdRef.current) return v;
        const nextTrim =
          deltaDeg === 'reset'
            ? 0
            : Math.max(-8, Math.min(8, Number(((v.trimDeg ?? 0) + deltaDeg).toFixed(1))));
        return { ...v, trimDeg: nextTrim };
      }),
    );
  }, []);

  const handleRepairVehicle = useCallback(() => {
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selectedVehicleIdRef.current
          ? {
              ...refuelAndCoolVehicle(v),
              airframeDamagePct: 0,
              gearDamaged: false,
              engineFlameout: false,
              crashed: false,
              crashReason: null,
            }
          : v,
      ),
    );
    activeEmergencyRef.current = null;
    setActiveEmergency(null);
    setCopilotCaption('Airframe repaired, gear inspected & turbines restarted');
  }, []);

  const handleTriggerEmergency = useCallback((type: EmergencyFailureType) => {
    pilotAudioRef.current?.unlock();
    const next = createEmergencyState(type, simTimeRef.current);
    activeEmergencyRef.current = next;
    setActiveEmergency(next);
    setCopilotCaption(`${next.shortCode}: ${next.checklistHint}`);
  }, []);

  const handleClearEmergency = useCallback(() => {
    activeEmergencyRef.current = null;
    setActiveEmergency(null);
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selectedVehicleIdRef.current
          ? {
              ...v,
              engineFailed: false,
              engineFlameout: false,
              gearDamaged: false,
              status: v.crashed ? v.status : 'Systems restored',
            }
          : v,
      ),
    );
    setCopilotCaption('Emergency cleared — all flight systems restored');
  }, []);

  const handleCarrierApproach = useCallback(() => {
    pilotAudioRef.current?.unlock();
    const spawn = computeCarrierApproachSpawn(CARRIER_CVN_78, 2850);
    catapultStartSecRef.current = null;
    setCarrierNotice(null);
    activeEmergencyRef.current = null;
    setActiveEmergency(null);
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selectedVehicleIdRef.current
          ? {
              ...v,
              lat: spawn.lat,
              lng: spawn.lng,
              altitudeM: spawn.altitudeM,
              aglM: spawn.altitudeM,
              headingDeg: spawn.headingDeg,
              pitchDeg: spawn.pitchDeg,
              rollDeg: 0,
              speedKnots: spawn.speedKnots,
              speedKmh: Math.round(spawn.speedKnots * 1.852),
              throttle: 52,
              flapsDeg: 25,
              landingGearState: 'down',
              landingGearTarget: 'down',
              crashed: false,
              crashReason: null,
              status: 'CVN-78 FINAL APPROACH',
            }
          : v,
      ),
    );
    setCopilotCaption('CVN-78 Ball — on glide slope, watch wires 1–4');
  }, []);

  const handleCatapultLaunch = useCallback(() => {
    pilotAudioRef.current?.unlock();
    const spawn = computeCatapultSpawn(CARRIER_CVN_78);
    catapultStartSecRef.current = simTimeRef.current;
    setCarrierNotice(null);
    activeEmergencyRef.current = null;
    setActiveEmergency(null);
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selectedVehicleIdRef.current
          ? {
              ...v,
              lat: spawn.lat,
              lng: spawn.lng,
              altitudeM: spawn.altitudeM,
              aglM: 2.2,
              headingDeg: spawn.headingDeg,
              pitchDeg: 0,
              rollDeg: 0,
              speedKnots: 0,
              speedKmh: 0,
              throttle: 100,
              landingGearState: 'down',
              landingGearTarget: 'down',
              crashed: false,
              crashReason: null,
              status: 'CATAPULT TENSION · LAUNCHING',
            }
          : v,
      ),
    );
    setCopilotCaption('Shooter clear — steam catapult launch initiated!');
  }, []);

  const handleToggleWingman = useCallback(() => {
    const active = vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current);
    if (!active) return;
    setWingman((prev) => {
      if (prev?.enabled) {
        wingmanRef.current = null;
        return null;
      }
      const created = createWingmanState(active, prev?.formation ?? 'echelon-right', true);
      wingmanRef.current = created;
      playDopplerFlyby({ speedMps: Math.max(80, active.speedKnots * 0.514), closestDistM: 60, muted: audioMutedRef.current });
      return created;
    });
  }, []);

  const handleSetWingmanFormation = useCallback((formation: WingmanFormation) => {
    setWingman((prev) => {
      if (!prev) return prev;
      const next = { ...prev, formation };
      wingmanRef.current = next;
      return next;
    });
  }, []);

  const handleChangeInputBindings = useCallback((next: InputBindingConfig) => {
    inputBindingsRef.current = next;
    setInputBindings(next);
    saveInputBindings(next);
  }, []);

  const handleResetInputBindings = useCallback(() => {
    const reset = resetInputBindings();
    inputBindingsRef.current = reset;
    setInputBindings(reset);
  }, []);

  const handleSelectLaunchScenario = useCallback(
    (scenario: LaunchScenarioId) => {
      pilotAudioRef.current?.unlock();
      setShowSplash(false);
      setSplashLaunching(false);
      setFlightManualOpen(false);
      setAppMode('pilot');
      const fighter =
        vehiclesStateRef.current.find((v) => v.type === 'fighter') ??
        vehiclesStateRef.current.find((v) => v.type === 'aeroplane') ??
        vehiclesStateRef.current[0];
      if (fighter) {
        setSelectedVehicleId(fighter.id);
      }

      if (scenario === 'carrier-trap') {
        setEnvironment((prev) => ({
          ...prev,
          weather: 'clouds',
          timeOfDayHours: 16.5,
          pilotCameraView: 'chase',
        }));
        window.setTimeout(() => handleCarrierApproach(), 120);
      } else if (scenario === 'storm-approach') {
        setEnvironment((prev) => ({
          ...prev,
          weather: 'storm',
          timeOfDayHours: 19.5,
          pilotCameraView: 'cockpit',
        }));
        setCopilotCaption('Storm Approach active — WXR radar sweeping, watch for lightning');
      } else if (scenario === 'night-aurora') {
        setEnvironment((prev) => ({
          ...prev,
          weather: 'clear',
          timeOfDayHours: 23.0,
          pilotCameraView: 'chase',
        }));
        if (fighter) {
          setVehicles((prev) =>
            prev.map((v) =>
              v.id === fighter.id
                ? { ...v, lat: 64.15, lng: -21.95, altitudeM: 2400, aglM: 2200, speedKnots: 260 }
                : v,
            ),
          );
        }
        setCopilotCaption('Northern sky — Aurora Borealis active over high latitudes');
      } else if (scenario === 'mach-freeflight') {
        setEnvironment((prev) => ({
          ...prev,
          weather: 'clear',
          timeOfDayHours: 14.5,
          pilotCameraView: 'chase',
        }));
        if (fighter) {
          const fast = { ...fighter, speedKnots: 620, speedKmh: 1148, throttle: 96, altitudeM: 3200 };
          setVehicles((prev) => prev.map((v) => (v.id === fighter.id ? fast : v)));
          const wm = createWingmanState(fast, 'finger-four', true);
          wingmanRef.current = wm;
          setWingman(wm);
        }
        setCopilotCaption('Mach sprint with VIPER-2 wingman in Finger-Four formation');
      }
    },
    [handleCarrierApproach],
  );

  const handleStartMission = useCallback((mission: MissionDefinition) => {
    const state = startMissionState(mission);
    activeMissionRef.current = state;
    missilesRef.current = [];
    setMissiles([]);
    rwrLockRef.current = 0;
    setActiveMission(state);
    setFleetOpen(false);
    setCacheOpen(false);
    setDebriefModalOpen(false);
    setReplaySamples(null);
    setReplayPlaying(false);
    missionSamplesRef.current = [];
    missionLastSampleTSecRef.current = -10;

    const gate1 = mission.checkpoints[0];
    const gate2 = mission.checkpoints[1] ?? gate1;
    const approachHeading = gate1
      ? computeBearingDeg(gate1.lat, gate1.lng, gate2.lat, gate2.lng)
      : 45;
    const spawnOffsetM = mission.vehicleType === 'car' || mission.vehicleType === 'bike' ? 280 : 1200;
    const spawnPos = gate1
      ? destinationPoint(gate1.lat, gate1.lng, (approachHeading + 180) % 360, spawnOffsetM)
      : null;

    if (mission.weatherOverride || typeof mission.timeOverrideHours === 'number') {
      setEnvironment((prev) => ({
        ...prev,
        weather: mission.weatherOverride ?? prev.weather,
        timeOfDayHours: mission.timeOverrideHours ?? prev.timeOfDayHours,
      }));
    }

    const matchVeh =
      vehiclesStateRef.current.find(
        (v) => v.type === mission.vehicleType && v.regionId === mission.regionId,
      ) ??
      vehiclesStateRef.current.find((v) => v.type === mission.vehicleType) ??
      vehiclesStateRef.current[0];

    if (matchVeh) {
      setSelectedVehicleId(matchVeh.id);
      setActiveRegionId(mission.regionId);
      const reg = REGION_PRESETS.find((r) => r.id === mission.regionId);
      if (reg) setActiveRegionLabel(reg.name);

      if (spawnPos && gate1) {
        const groundElev =
          globeRef.current?.sampleGroundElevation(spawnPos.lat, spawnPos.lng) ??
          proceduralElevationAt(spawnPos.lat, spawnPos.lng);
        const startAlt =
          mission.vehicleType === 'boat'
            ? 2
            : mission.vehicleType === 'car' || mission.vehicleType === 'bike'
              ? groundElev + 1.5
              : Math.max(groundElev + 280, gate1.targetAltM);
        setVehicles((prev) =>
          prev.map((v) =>
            v.id === matchVeh.id
              ? {
                  ...refuelAndCoolVehicle(v),
                  lat: spawnPos.lat,
                  lng: spawnPos.lng,
                  altitudeM: startAlt,
                  aglM: Math.max(0, startAlt - groundElev),
                  headingDeg: approachHeading,
                  pitchDeg: 0,
                  rollDeg: 0,
                  crashed: false,
                  airframeDamagePct: 0,
                  engineFlameout: false,
                  trail: [],
                }
              : v,
          ),
        );
        setMissionDistanceM(Math.round(haversineMeters(spawnPos.lat, spawnPos.lng, gate1.lat, gate1.lng)));
      }
      setPilotInput(DEFAULT_PILOT_INPUT);
      blackboxRecorderRef.current.reset();
      lastPilotPosRef.current = { lat: spawnPos?.lat ?? matchVeh.lat, lng: spawnPos?.lng ?? matchVeh.lng };
      lastProficiencyTickRef.current = performance.now();
      unlockCockpitSpeech();
      setAppMode('pilot');
      setCopilotCaption(`Mission Started: ${mission.title}`);
    }
  }, []);

  const handleAbortMission = useCallback(() => {
    activeMissionRef.current = null;
    setActiveMission(null);
    setMissionDistanceM(0);
  }, []);

  const handleCargoDrop = useCallback(() => {
    const veh =
      vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current) ??
      vehiclesStateRef.current[0];
    if (!activeMissionRef.current || !veh) return;
    const next = triggerMissionCargoDrop(activeMissionRef.current, veh);
    activeMissionRef.current = next;
    setActiveMission(next);
    triggerCheckpointCueTone(false, audioMutedRef.current);
    setCopilotCaption(`Emergency drop released · ${next.lastDropAccuracyPct ?? 0}% zone accuracy`);
  }, []);

  const handleStart3DReplay = useCallback((samples: BlackboxSample[], label = 'Approach Replay') => {
    if (samples.length < 2) return;
    setReplaySamples(samples);
    setReplayIndex(0);
    setReplaySpeed(1);
    setReplayLabel(label);
    setReplayPlaying(true);
    setTouchdownCardOpen(false);
    setAppMode('explore');
    setFollowVehicle(false);
    const first = samples[0];
    globeRef.current?.flyToLocation(
      first.lat - 0.01,
      first.lng,
      Math.max(1200, first.altitudeM + 550),
      -26,
      first.headingDeg,
    );
  }, []);

  const handleSyncLiveMetar = useCallback(async () => {
    if (syncingMetar) return;
    setSyncingMetar(true);
    const reg = REGION_PRESETS.find((r) => r.id === activeRegionIdRef.current) ?? REGION_PRESETS[0];
    const report = await fetchLiveRegionMetar(
      reg.id,
      telemetryRef.current.lat || reg.lat,
      telemetryRef.current.lng || reg.lng,
      reg.name.split(',')[0].toUpperCase(),
    );
    liveMetarRef.current = report;
    setLiveMetar(report);
    setEnvironment((prev) => ({ ...prev, weather: report.weatherMode }));
    setCopilotCaption(`METAR Synced: ${report.rawMetar}`);
    setSyncingMetar(false);
  }, [syncingMetar]);

  const handleToggleAdaptiveQuality = useCallback(() => {
    setAdaptiveQuality((prev) => ({ ...prev, enabled: !prev.enabled }));
  }, []);

  const handleObservedFps = useCallback(
    (fps: number) => {
      const now = performance.now();
      if (now - lastQualityStepRef.current < 1200) return;
      lastQualityStepRef.current = now;
      setAdaptiveQuality((prev) => stepAdaptiveQuality(prev, fps, isSoftwareGl));
    },
    [isSoftwareGl],
  );

  const handlePerfMetrics = useCallback((sample: PerfTelemetrySample) => {
    setPerfSample(sample);
    setPerfHistoryMs((prev) => (prev.length >= 24 ? [...prev.slice(-23), sample.frameTimeMs] : [...prev, sample.frameTimeMs]));
  }, []);

  const handleTogglePerfMonitor = useCallback(() => {
    setPerfMonitorOpen((prev) => {
      if (prev) {
        setPerfHistoryMs([]);
      }
      return !prev;
    });
  }, []);

  const handleTouchStickChange = useCallback((roll: number, pitch: number) => {
    touchStickRef.current = { roll, pitch };
  }, []);

  const handleToggleBrakeInput = useCallback(() => {
    setPilotInput((prev) => ({ ...prev, brake: !prev.brake }));
  }, []);

  const handleTogglePhotoMode = useCallback(() => {
    setPhotoMode((prev) => ({
      ...prev,
      active: !prev.active,
      hideHud: false,
    }));
  }, []);

  const handleCapturePhotoPng = useCallback(() => {
    captureCanvasPng(globeRef.current?.getCanvas() ?? null);
  }, []);

  const handleToggleRecordClip = useCallback(() => {
    if (clipRecorderRef.current.isRecording) {
      clipRecorderRef.current.stop();
      setIsRecordingClip(false);
    } else {
      const started = clipRecorderRef.current.start(globeRef.current?.getCanvas() ?? null, () => {
        setIsRecordingClip(false);
      });
      setIsRecordingClip(started);
    }
  }, []);

  const handleCreateMpSession = useCallback(
    (sessionName: string, roomMode: MultiplayerRoomMode = 'freeflight') => {
      setMpError(null);
      setMpRoomMode(roomMode);
      mpClientRef.current?.createPrivateSession(sessionName, buildLocalTelemetryPayload(), roomMode);
    },
    [buildLocalTelemetryPayload],
  );

  const handleJoinMpSession = useCallback(
    (code: string) => {
      setMpError(null);
      mpClientRef.current?.joinSession(code, buildLocalTelemetryPayload());
    },
    [buildLocalTelemetryPayload],
  );

  const handleLeaveMpSession = useCallback(() => {
    mpClientRef.current?.leaveSession();
    setMpError(null);
  }, []);

  const handleSendMpChat = useCallback((text: string) => {
    mpClientRef.current?.sendChat(text);
  }, []);

  const handleSendMpRadioCallout = useCallback((callout: string) => {
    mpClientRef.current?.sendRadioCallout(callout);
    playAtcRadioSquelch(audioMutedRef.current);
  }, []);

  const handleShareWaypoints = useCallback(() => {
    if (waypointsRef.current.length === 0) return;
    mpClientRef.current?.shareWaypoints(waypointsRef.current);
    setCopilotCaption(`Shared ${waypointsRef.current.length} waypoints with session`);
  }, []);

  const handleSpectatePlayer = useCallback(
    (player: RemotePlayerState, mode: 'follow' | 'tower') => {
      setSpectatingPlayerId(player.pilotId);
      setSpectatorMode(mode);
      setFollowVehicle(false);
      setVrModeActive(false);
      setAppMode('explore');
      setCopilotCaption(`Spectating ${player.callsign} (${mode.toUpperCase()} cam)`);
    },
    [],
  );

  const handleLocateRemotePlayer = useCallback((player: RemotePlayerState) => {
    setMpLobbyOpen(false);
    setFollowVehicle(false);
    setSpectatingPlayerId(null);
    setSpectatorMode('off');
    setVrModeActive(false);
    setAppMode('explore');
    globeRef.current?.flyToLocation(
      player.lat - 0.015,
      player.lng,
      Math.max(1600, player.altitudeM + 950),
      -28,
      player.headingDeg,
    );
  }, []);

  const handleToggleAudioMuted = useCallback(() => {
    pilotAudioRef.current?.unlock();
    setAudioMuted((prev) => {
      const next = !prev;
      if (next) {
        cancelCockpitSpeech();
      } else {
        unlockCockpitSpeech();
      }
      return next;
    });
  }, []);

  const handleToggleTts = useCallback(() => {
    setTtsEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('terrascope_tts_enabled_v1', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      if (next) {
        unlockCockpitSpeech();
      } else {
        cancelCockpitSpeech();
      }
      return next;
    });
  }, []);

  const handleTestVoice = useCallback(() => {
    pilotAudioRef.current?.unlock();
    unlockCockpitSpeech();
    if (audioMutedRef.current) {
      setAudioMuted(false);
    }
    if (!ttsEnabledRef.current) {
      setTtsEnabled(true);
      try {
        window.localStorage.setItem('terrascope_tts_enabled_v1', '1');
      } catch {
        // Ignore storage errors
      }
    }
    const veh =
      vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current) ??
      vehiclesStateRef.current[0];
    if (veh) {
      const isNight = computeSolarLighting(environmentRef.current.timeOfDayHours).isNight;
      const msg = generateAtcMessage(veh, isNight);
      setAtcMessage(msg);
      playAtcRadioSquelch(false, { msg, ttsEnabled: true });
    }
    setCopilotCaption('Radio & Co-Pilot Voice Check Active (Web Speech Synthesis)');
  }, []);

  const handleToggleAmbient = useCallback(() => {
    pilotAudioRef.current?.unlock();
    setAmbientEnabled((prev) => !prev);
  }, []);

  const handleSaveBookmark = useCallback((name: string) => {
    let created: GlobeBookmark;
    if (appModeRef.current === 'pilot') {
      const veh =
        vehiclesStateRef.current.find((v) => v.id === selectedVehicleIdRef.current) ??
        vehiclesStateRef.current[0];
      created = veh
        ? createBookmarkFromVehicle(veh, name)
        : createBookmarkFromCamera(telemetryRef.current, name);
    } else {
      created = createBookmarkFromCamera(telemetryRef.current, name);
    }
    setBookmarks((prev) => {
      const next = upsertBookmark(prev, created);
      saveBookmarks(next);
      return next;
    });
  }, []);

  const handleRecallBookmark = useCallback((bookmark: GlobeBookmark) => {
    if (appModeRef.current === 'pilot') {
      setVehicles((prev) =>
        prev.map((v) => {
          if (v.id !== selectedVehicleIdRef.current) return v;
          const groundElev =
            globeRef.current?.sampleGroundElevation(bookmark.lat, bookmark.lng) ??
            proceduralElevationAt(bookmark.lat, bookmark.lng);
          const nextAlt =
            v.type === 'car' || v.type === 'bike'
              ? groundElev + 1.2
              : v.type === 'boat'
                ? 2
                : Math.max(groundElev + 280, bookmark.altitudeM);
          return {
            ...v,
            lat: bookmark.lat,
            lng: bookmark.lng,
            altitudeM: nextAlt,
            aglM: Math.max(0, nextAlt - groundElev),
            headingDeg: bookmark.headingDeg,
            trail: [],
          };
        }),
      );
      setActiveRegionLabel(bookmark.name);
      return;
    }

    setFollowVehicle(false);
    setActiveRegionLabel(bookmark.name);
    globeRef.current?.flyToLocation(
      bookmark.lat,
      bookmark.lng,
      bookmark.altitudeM,
      bookmark.pitchDeg,
      bookmark.headingDeg,
    );
  }, []);

  const handleDeleteBookmark = useCallback((id: string) => {
    setBookmarks((prev) => {
      const next = removeBookmark(prev, id);
      saveBookmarks(next);
      return next;
    });
  }, []);

  const handleToggleGyroscope = useCallback(async () => {
    if (gyroStatusRef.current === 'active') {
      setGyroStatus('off');
      gyroInputRef.current = {};
      setGyroNotice('Gyroscope controls turned off');
      return;
    }
    gyroCalibrationRef.current = null;
    const status = await requestGyroscopePermission();
    setGyroStatus(status);
    if (status === 'active') {
      setGyroNotice('Gyroscope active — tilt device to steer & pitch');
    } else if (status === 'denied') {
      setGyroNotice('Motion sensor permission denied by browser');
    } else {
      setGyroNotice('Gyroscope not supported on this device');
    }
  }, []);

  const handleRecenterGyroscope = useCallback(() => {
    if (lastGyroReadingRef.current) {
      gyroCalibrationRef.current = { ...lastGyroReadingRef.current };
      setGyroNotice('Gyroscope neutral tilt recalibrated');
    } else {
      gyroCalibrationRef.current = null;
      setGyroNotice('Waiting for device tilt sensor reading');
    }
  }, []);

  const handleSelectVehicleOnGlobe = useCallback((id: string) => {
    setSelectedVehicleId(id);
    setFollowVehicle(true);
  }, []);

  const handleAddWaypoint = useCallback(
    (lat: number, lng: number, groundElevationM: number) => {
      const fleet = vehiclesStateRef.current;
      const target =
        fleet.find((v) => v.id === selectedVehicleIdRef.current) ?? fleet[0];
      const targetAltM = computeWaypointTargetAltM(
        target?.type ?? 'aeroplane',
        groundElevationM,
        target?.altitudeM ?? 2400,
      );
      setWaypoints((prev) => {
        const nextIdx = prev.length + 1;
        return [
          ...prev,
          {
            id: `wp-${Date.now()}-${nextIdx}`,
            index: nextIdx,
            label: `WP${nextIdx}`,
            lat,
            lng,
            elevationM: Math.max(0, groundElevationM),
            targetAltM,
          },
        ];
      });
    },
    [],
  );

  const handleVrStatusChange = useCallback(
    (status: VrModeStatus, info: { terrainSse: number; yawDeg: number; pitchDeg: number }) => {
      setVrStatus(status);
      setVrTelemetry(info);
    },
    [],
  );

  const handleViewerReady = useCallback((soft: boolean) => {
    setIsSoftwareGl(soft);
    setAdaptiveQuality(createInitialQualityProfile(soft));
    setViewerReady(true);
  }, []);

  const handleUndoWaypoint = useCallback(() => {
    setWaypoints((prev) => prev.slice(0, -1));
  }, []);

  const handleClearWaypoints = useCallback(() => {
    setWaypoints([]);
  }, []);

  const handleApplyWaypointsToVehicle = useCallback(() => {
    if (waypoints.length === 0) return;
    const wp1 = waypoints[0];
    const wp2 = waypoints[1] ?? wp1;
    const inboundHeading =
      waypoints.length > 1
        ? computeBearingDeg(wp1.lat, wp1.lng, wp2.lat, wp2.lng)
        : 35;

    let nearestRegion = REGION_PRESETS[0];
    let nearestDistM = Infinity;
    for (const reg of REGION_PRESETS) {
      const d = haversineMeters(wp1.lat, wp1.lng, reg.lat, reg.lng);
      if (d < nearestDistM) {
        nearestDistM = d;
        nearestRegion = reg;
      }
    }
    if (nearestDistM < 180_000) {
      setActiveRegionId(nearestRegion.id);
      setActiveRegionLabel(nearestRegion.name);
    } else {
      setActiveRegionLabel(wp1.label || 'Custom FMS Corridor');
    }

    setVehicles((prev) =>
      prev.map((v) => {
        if (v.id !== selectedVehicleId) return v;
        const distFromCurrentM = haversineMeters(v.lat, v.lng, wp1.lat, wp1.lng);
        const shouldRelocate = distFromCurrentM > 65_000;
        const entryPos = shouldRelocate
          ? destinationPoint(
              wp1.lat,
              wp1.lng,
              (inboundHeading + 180) % 360,
              v.type === 'car' || v.type === 'bike' ? 280 : 1200,
            )
          : { lat: v.lat, lng: v.lng };
        const entryGroundM =
          globeRef.current?.sampleGroundElevation(entryPos.lat, entryPos.lng) ??
          proceduralElevationAt(entryPos.lat, entryPos.lng);
        const startAltM = shouldRelocate
          ? v.type === 'car' || v.type === 'bike'
            ? entryGroundM + 1.5
            : v.type === 'boat'
              ? entryGroundM + 1.5
              : Math.max(entryGroundM + 480, wp1.targetAltM + 120)
          : v.altitudeM;

        const seedTrail: Array<[number, number, number]> = shouldRelocate
          ? [320, 220, 125, 35].map((distBackM) => {
              const pt = destinationPoint(
                entryPos.lat,
                entryPos.lng,
                (inboundHeading + 180) % 360,
                v.type === 'car' || v.type === 'bike' ? distBackM * 0.28 : distBackM,
              );
              return [pt.lng, pt.lat, startAltM];
            })
          : v.trail;

        const customRoute = [
          { lng: entryPos.lng, lat: entryPos.lat, altM: startAltM },
          ...waypoints.map((wp) => ({
            lng: wp.lng,
            lat: wp.lat,
            altM: wp.targetAltM,
          })),
        ];

        const isAir =
          v.type === 'aeroplane' ||
          v.type === 'fighter' ||
          v.type === 'helicopter' ||
          v.type === 'balloon';
        const baseAp = v.autopilot ?? createDefaultAutopilot(v);
        return {
          ...v,
          lat: entryPos.lat,
          lng: entryPos.lng,
          altitudeM: startAltM,
          aglM: Math.max(0, startAltM - entryGroundM),
          headingDeg: shouldRelocate ? inboundHeading : v.headingDeg,
          pitchDeg: shouldRelocate ? 0 : v.pitchDeg,
          rollDeg: shouldRelocate ? 0 : v.rollDeg,
          trail: seedTrail,
          route: customRoute,
          routeIndex: 0,
          routeProgress: 0,
          autopilot: isAir
            ? {
                ...baseAp,
                enabled: true,
                navMode: true,
                hdgHoldDeg: Math.round(inboundHeading),
                altHoldFt: Math.round(wp1.targetAltM * 3.28084),
              }
            : v.autopilot,
          status: 'Waypoint Route',
        };
      }),
    );

    if (appModeRef.current === 'explore') {
      setFollowVehicle(false);
      globeRef.current?.flyToLocation(
        wp1.lat - 0.035,
        wp1.lng,
        Math.max(5200, wp1.targetAltM + 2800),
        -32,
        inboundHeading,
      );
    } else {
      setFollowVehicle(true);
    }
    setWaypointMode(false);
    setCopilotCaption(`Nav Route Active · ${waypoints.length} waypoints (${wp1.label})`);
  }, [waypoints, selectedVehicleId]);

  const handleCacheVisibleRegion = useCallback(async () => {
    const bounds = globeRef.current?.getViewportBounds() ?? {
      west: telemetry.west,
      south: telemetry.south,
      east: telemetry.east,
      north: telemetry.north,
      zoom: 11,
    };
    try {
      await precacheViewportRegion(activeRegionLabel, bounds, imageryMode, bounds.zoom);
    } catch {
      // Already caching
    }
  }, [activeRegionLabel, imageryMode, telemetry]);

  const handleToggleOffline = useCallback((offline: boolean) => {
    setOfflineMode(offline);
  }, []);

  const handleClearCache = useCallback(() => {
    void clearTileCache();
  }, []);

  const terrainSamplerCallback = useCallback(
    (la: number, ln: number) =>
      globeRef.current?.sampleGroundElevation(la, ln) ?? proceduralElevationAt(la, ln),
    [],
  );

  const handleSaveCustomMission = useCallback((mission: MissionDefinition) => {
    setCustomMissions((prev) => upsertCustomMission(prev, mission));
  }, []);

  const handleDeleteCustomMission = useCallback((missionId: string) => {
    setCustomMissions((prev) => removeCustomMission(prev, missionId));
  }, []);

  const handleOpenMissionsModal = useCallback(() => setMissionsModalOpen(true), []);
  const handleOpenFlightPlanModal = useCallback(() => setFlightPlanModalOpen(true), []);
  const handleOpenSkillsModal = useCallback(() => setSkillsModalOpen(true), []);
  const handleOpenManualModal = useCallback(() => setFlightManualOpen(true), []);
  const handleOpenMpLobby = useCallback(() => setMpLobbyOpen(true), []);
  const handleOpenDebriefModal = useCallback(() => setDebriefModalOpen(true), []);
  const handleDismissTouchdownCard = useCallback(() => setTouchdownCardOpen(false), []);
  const handleToggleLabels = useCallback(() => setShowLabels((v) => !v), []);
  const handleToggleWaypointMode = useCallback(() => setWaypointMode((m) => !m), []);
  const handleToggleTouchControls = useCallback(() => setTouchControlsEnabled((t) => !t), []);
  const handleStopFollow = useCallback(() => setFollowVehicle(false), []);
  const handleZoomIn = useCallback(() => globeRef.current?.zoomByFactor(0.42), []);
  const handleZoomOut = useCallback(() => globeRef.current?.zoomByFactor(-0.65), []);
  const handleResetNorth = useCallback(() => globeRef.current?.resetNorth(), []);
  const handleTogglePitch3D = useCallback(() => globeRef.current?.togglePitch3D(), []);
  const handleToggleFleetDrawer = useCallback(() => {
    setFleetOpen((prev) => !prev);
    setCacheOpen(false);
  }, []);
  const handleToggleCacheDrawer = useCallback(() => {
    setCacheOpen((prev) => !prev);
    setFleetOpen(false);
  }, []);
  const handleToggleAtc = useCallback(() => {
    setAtcEnabled((v) => {
      const next = !v;
      if (!next) cancelCockpitSpeech();
      return next;
    });
  }, []);
  const handleSyncLiveMetarClick = useCallback(() => {
    void handleSyncLiveMetar();
  }, [handleSyncLiveMetar]);

  const handleWatchLandingReplay = useCallback(
    (landingId: string) => {
      const saved = loadApproachReplay(landingId);
      if (!saved || saved.length < 2) return;
      const entry = loadLandingLog().find((e) => e.id === landingId);
      const bestGhost = entry?.airportIcao
        ? getBestApproachGhost(entry.airportIcao, entry.runwayEnd ?? 'primary')
        : null;
      setReplayGhostRecord(bestGhost);
      handleStart3DReplay(saved, 'Touchdown Approach Replay');
    },
    [handleStart3DReplay],
  );

  const activeReplayPose = replaySamples
    ? interpolateReplaySample(replaySamples, replayIndex)
    : null;
  const replayAnchorSample =
    replaySamples && replaySamples.length > 0
      ? replaySamples[replaySamples.length - 1]
      : null;
  const activeGhostRecord = replaySamples ? replayGhostRecord : liveGhostRecord;
  const replayProgress01 =
    replaySamples && replaySamples.length > 1
      ? Math.max(0, Math.min(1, replayIndex / (replaySamples.length - 1)))
      : 0;
  const activeGhostSample =
    showBestGhost && activeGhostRecord && replaySamples
      ? sampleGhostAtProgress(activeGhostRecord.samples, replayProgress01)
      : null;
  const liveGhostDelta = useMemo(() => {
    if (
      appMode !== 'pilot' ||
      replaySamples ||
      !showBestGhost ||
      !liveGhostRecord ||
      !selectedVehicle ||
      (selectedVehicle.type !== 'aeroplane' && selectedVehicle.type !== 'fighter')
    ) {
      approachTimerStartSecRef.current = null;
      return null;
    }
    if (approachTimerStartSecRef.current === null) {
      approachTimerStartSecRef.current = simTimeRef.current;
    }
    const elapsed = Math.max(0, simTimeRef.current - approachTimerStartSecRef.current);
    return computeGhostApproachDelta(selectedVehicle, liveGhostRecord.samples, elapsed);
  }, [appMode, replaySamples, showBestGhost, liveGhostRecord, selectedVehicle]);
  const spectatingPlayer = useMemo(
    () => remotePlayers.find((rp) => rp.pilotId === spectatingPlayerId) ?? null,
    [remotePlayers, spectatingPlayerId],
  );

  return (
    <main
      data-app-mode={appMode}
      data-imagery-mode={imageryMode}
      data-imagery-filter={environment.imageryFilter ?? 'none'}
      data-weather-mode={environment.weather}
      data-hud-theme={hudTheme}
      data-wind-particles={String(environment.windParticlesEnabled ?? true)}
      data-wind-altitude-layer={environment.windAltitudeLayer ?? 'all'}
      data-software-gl={String(isSoftwareGl)}
      className="relative w-screen h-screen overflow-hidden bg-[#060911]"
    >
      {/* Full-Screen CesiumJS 3D Globe, Terrain, Solar Lighting & Custom Weather Primitives */}
      <CesiumGlobeViewer
        ref={globeRef}
        paused={showSplash && !splashLaunching}
        imageryMode={imageryMode}
        showLabels={showLabels}
        terrainExaggeration={terrainExaggeration}
        environment={environment}
        appMode={appMode}
        vehicles={vehicles}
        selectedVehicleId={selectedVehicleId}
        followVehicle={followVehicle}
        waypoints={waypoints}
        waypointMode={waypointMode}
        tacticalAnalysis={tacticalAnalysis}
        hideMiniMap={fleetOpen || cacheOpen || (photoMode.active && photoMode.hideHud)}
        vrModeActive={vrModeActive}
        remotePlayers={remotePlayers}
        missiles={missiles}
        activeMission={activeMission}
        replayPose={activeReplayPose}
        replayCameraMode={replayCameraMode}
        replayAnchorSample={replayAnchorSample}
        ghostApproachSamples={showBestGhost ? activeGhostRecord?.samples ?? null : null}
        ghostApproachSample={activeGhostSample}
        wingman={wingman}
        spectatingPlayer={spectatingPlayer}
        spectatorMode={spectatorMode}
        adaptiveQuality={adaptiveQuality}
        perfMonitorActive={perfMonitorOpen && appMode === 'explore' && !showSplash}
        onPerfMetrics={handlePerfMetrics}
        onObservedFps={handleObservedFps}
        onVrStatusChange={handleVrStatusChange}
        onSelectRemotePlayer={handleLocateRemotePlayer}
        onAddWaypoint={handleAddWaypoint}
        onSelectVehicle={handleSelectVehicleOnGlobe}
        onTelemetryUpdate={setTelemetry}
        onViewerReady={handleViewerReady}
      />

      {/* Hardware-Accelerated 60fps Orbital Launch Screen */}
      {showSplash && (
        <OrbitalSplash
          ready={viewerReady}
          onLaunchStart={() => {
            setSplashLaunching(true);
            globeRef.current?.orbitalDiveLaunch();
          }}
          onEnter={() => {
            setShowSplash(false);
            setSplashLaunching(false);
          }}
          onSelectScenario={handleSelectLaunchScenario}
        />
      )}

      {/* Aurora Borealis & Meteor Streaks Night Sky Overlay */}
      {!showSplash && (
        <NightSkyOverlay
          active={true}
          timeOfDayHours={environment.timeOfDayHours}
          lat={selectedVehicle?.lat ?? telemetry.lat}
        />
      )}

      {/* Explorer Mode Overlays */}
      {!showSplash && appMode === 'explore' && !(photoMode.active && photoMode.hideHud) && (
        <>
          <ExplorerOverlays
            imageryMode={imageryMode}
            showLabels={showLabels}
            terrainExaggeration={terrainExaggeration}
            environment={environment}
            telemetry={telemetry}
            cacheStats={cacheStats}
            vehicles={vehicles}
            activeRegionId={activeRegionId}
            followVehicle={followVehicle}
            selectedVehicle={selectedVehicle}
            telemetryHistory={telemetryHistory}
            tacticalAnalysis={tacticalAnalysis}
            waypoints={waypoints}
            waypointMode={waypointMode}
            fleetOpen={fleetOpen}
            cacheOpen={cacheOpen}
            remotePlayers={remotePlayers}
            mpSessionCode={mpSession?.code ?? null}
            liveMetar={liveMetar}
            syncingMetar={syncingMetar}
            adaptiveQuality={adaptiveQuality}
            isSoftwareGl={isSoftwareGl}
            perfMonitorOpen={perfMonitorOpen}
            perfSample={perfSample}
            perfHistoryMs={perfHistoryMs}
            onTogglePerfMonitor={handleTogglePerfMonitor}
            onToggleAdaptiveQuality={handleToggleAdaptiveQuality}
            onSyncLiveMetar={handleSyncLiveMetarClick}
            onOpenMissions={handleOpenMissionsModal}
            onOpenFlightPlan={handleOpenFlightPlanModal}
            onTogglePhotoMode={handleTogglePhotoMode}
            onToggleDefaultSatellite={handleToggleDefaultSatellite}
            onSelectImageryMode={setImageryMode}
            onToggleLabels={handleToggleLabels}
            onCycleTerrainExaggeration={handleCycleTerrainExaggeration}
            onToggleWeatherQuick={handleToggleWeatherQuick}
            onUpdateEnvironment={handleUpdateEnvironment}
            onSelectRegion={handleSelectRegion}
            onFlyToCoordinates={handleFlyToCoordinates}
            onToggleWaypointMode={handleToggleWaypointMode}
            onUndoWaypoint={handleUndoWaypoint}
            onClearWaypoints={handleClearWaypoints}
            onApplyWaypointsToVehicle={handleApplyWaypointsToVehicle}
            onTrackVehicle={handleTrackVehicle}
            onSelectRemotePlayer={handleLocateRemotePlayer}
            onToggleFleet={handleToggleFleetDrawer}
            onToggleCache={handleToggleCacheDrawer}
            onOpenMultiplayer={handleOpenMpLobby}
            onLaunchPilot={handleLaunchPilot}
            onStopFollow={handleStopFollow}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onResetNorth={handleResetNorth}
            onTogglePitch3D={handleTogglePitch3D}
            bookmarks={bookmarks}
            onSaveBookmark={handleSaveBookmark}
            onRecallBookmark={handleRecallBookmark}
            onDeleteBookmark={handleDeleteBookmark}
          />

          <FleetTrackerDrawer
            open={fleetOpen}
            vehicles={vehicles}
            selectedVehicleId={selectedVehicleId}
            followVehicle={followVehicle}
            showVehicleLabels={environment.showVehicleLabels}
            onToggleVehicleLabels={() =>
              handleUpdateEnvironment({ showVehicleLabels: !environment.showVehicleLabels })
            }
            onClose={() => setFleetOpen(false)}
            onTrackVehicle={handleTrackVehicle}
            onPilotVehicle={handlePilotVehicle}
          />

          <OfflineCacheDrawer
            open={cacheOpen}
            stats={cacheStats}
            imageryMode={imageryMode}
            activeRegionName={activeRegionLabel}
            onClose={() => setCacheOpen(false)}
            onToggleOffline={handleToggleOffline}
            onCacheVisibleRegion={handleCacheVisibleRegion}
            onClearCache={handleClearCache}
          />
        </>
      )}

      {/* Multi-Vehicle Pilot Simulator HUD, Effects & Modals */}
      {!showSplash && appMode === 'pilot' && selectedVehicle && (
        <>
          {!(photoMode.active && photoMode.hideHud) && (
            <PilotEffectsOverlay
              vehicle={selectedVehicle}
              cameraView={environment.pilotCameraView}
              weather={environment.weather}
              nvgMode={Boolean(environment.nvgMode)}
              isSoftwareGl={isSoftwareGl}
              vrModeActive={vrModeActive}
              vrStatus={vrStatus}
              vrHeadYawDeg={vrTelemetry.yawDeg}
              vrHeadPitchDeg={vrTelemetry.pitchDeg}
              vrTerrainSse={vrTelemetry.terrainSse}
            />
          )}
          <VehicleSimulatorHUD
            vehicle={selectedVehicle}
            vehicles={vehicles}
            remotePlayers={remotePlayers}
            missiles={missiles}
            waypoints={waypoints}
            tacticalAnalysis={tacticalAnalysis}
            input={pilotInput}
            environment={environment}
            audioMuted={audioMuted}
            ambientEnabled={ambientEnabled}
            gyroStatus={gyroStatus}
            gyroNotice={gyroNotice}
            proficiency={proficiency}
            pilotCallsign={pilotCallsign}
            atcMessage={atcMessage}
            atcEnabled={atcEnabled}
            ttsEnabled={ttsEnabled}
            speechState={speechState}
            blackboxEvent={blackboxEvent}
            copilotCaption={copilotCaption}
            vrModeActive={vrModeActive}
            vrStatus={vrStatus}
            mpSessionCode={mpSession?.code ?? null}
            mpPlayerCount={remotePlayers.length + 1}
            bookmarks={bookmarks}
            artificialHorizonEnabled={artificialHorizonEnabled}
            hudTheme={hudTheme}
            activeMission={activeMission}
            missionDistanceM={missionDistanceM}
            latestDebriefGrade={
              activeDebrief && activeMission?.completed && activeDebrief.missionId === activeMission.mission.id
                ? activeDebrief.grade
                : null
            }
            liveMetar={liveMetar}
            syncingMetar={syncingMetar}
            adaptiveQuality={adaptiveQuality}
            gamepadConnected={gamepadStatus.connected}
            gamepadName={gamepadStatus.name}
            touchControlsEnabled={touchControlsEnabled}
            photoModeActive={photoMode.active}
            photoHideHud={photoMode.hideHud}
            terrainSampler={terrainSamplerCallback}
            onChangeHudTheme={handleChangeHudTheme}
            onSelectVariant={handleSelectVariant}
            onSelectLivery={handleSelectLivery}
            onSelectPaintFinish={handleSelectPaintFinish}
            onUpdateEnvironment={handleUpdateEnvironment}
            onDeployFlares={handleDeployFlares}
            onToggleAutopilot={handleToggleAutopilot}
            onCycleFlaps={handleCycleFlaps}
            onToggleAirbrake={handleToggleAirbrake}
            onToggleReverser={handleToggleReverser}
            onAdjustTrim={handleAdjustTrim}
            onRepairVehicle={handleRepairVehicle}
            onCargoDrop={handleCargoDrop}
            onOpenMissions={handleOpenMissionsModal}
            onOpenLatestDebrief={activeDebrief ? handleOpenDebriefModal : undefined}
            onOpenFlightPlan={handleOpenFlightPlanModal}
            onTogglePhotoMode={handleTogglePhotoMode}
            onSyncLiveMetar={handleSyncLiveMetarClick}
            onToggleAdaptiveQuality={handleToggleAdaptiveQuality}
            onToggleTouchControls={handleToggleTouchControls}
            onTouchStickChange={handleTouchStickChange}
            onToggleBrakeInput={handleToggleBrakeInput}
            onExitPilot={handleExitPilot}
            onSwitchVehicleType={handleSwitchPilotVehicleType}
            onSetControl={handleSetControl}
            onSetThrottle={handleSetThrottle}
            onToggleArtificialHorizon={handleToggleArtificialHorizon}
            onToggleHoverLock={handleToggleHoverLock}
            onToggleOnRoadMode={handleToggleOnRoadMode}
            onSelectPilotCameraView={handleSelectPilotCameraView}
            onToggleAudioMuted={handleToggleAudioMuted}
            onToggleAmbient={handleToggleAmbient}
            onToggleGyroscope={() => void handleToggleGyroscope()}
            onRecenterGyroscope={handleRecenterGyroscope}
            onToggleAtc={handleToggleAtc}
            onToggleTts={handleToggleTts}
            onTestVoice={handleTestVoice}
            onChangePilotCallsign={handleChangePilotCallsign}
            onOpenSkills={handleOpenSkillsModal}
            onOpenBlackbox={handleOpenBlackbox}
            onOpenManual={handleOpenManualModal}
            onRefuelVehicle={handleRefuelVehicle}
            onRecoverCrashedVehicle={handleRecoverCrashedVehicle}
            onToggleLandingGear={handleToggleLandingGear}
            onToggleVrMode={handleToggleVrMode}
            onResetVrHead={handleResetVrHead}
            onOpenMultiplayer={handleOpenMpLobby}
            onSaveBookmark={handleSaveBookmark}
            onRecallBookmark={handleRecallBookmark}
            onDeleteBookmark={handleDeleteBookmark}
            lastTouchdown={lastTouchdown}
            touchdownCardOpen={touchdownCardOpen}
            onDismissTouchdownCard={handleDismissTouchdownCard}
            onPracticeRunwayLanding={handlePracticeRunwayLanding}
            onStartDailyChallenge={handleStartDailyChallenge}
            onImportChallenge={handleImportChallenge}
            onShareChallenge={handleShareChallenge}
            canWatchLastReplay={Boolean(lastTouchdown && loadApproachReplay(lastTouchdown.id))}
            onWatchReplay={handleWatchLandingReplay}
            activeEmergency={activeEmergency}
            onTriggerEmergency={handleTriggerEmergency}
            onClearEmergency={handleClearEmergency}
            onCarrierApproach={handleCarrierApproach}
            onCatapultLaunch={handleCatapultLaunch}
            wingman={wingman}
            onToggleWingman={handleToggleWingman}
            onSetWingmanFormation={handleSetWingmanFormation}
            inputBindings={inputBindings}
            onChangeInputBindings={handleChangeInputBindings}
            onResetInputBindings={handleResetInputBindings}
          />
          <PilotProficiencyModal
            open={skillsModalOpen}
            proficiency={proficiency}
            blackboxReportsCount={blackboxHistory.length + (blackboxEvent ? 1 : 0)}
            onUpgradeSkill={handleUpgradeSkill}
            onExportMissionJson={handleExportMissionJson}
            onClose={() => setSkillsModalOpen(false)}
          />
          <FlightManualModal open={flightManualOpen} onClose={handleCloseFlightManual} />
          <CockpitWeatherOverlay
            active={appMode === 'pilot' && environment.pilotCameraView === 'cockpit' && !replaySamples}
            weather={environment.weather}
            vehicle={selectedVehicle}
            lightning={lightningState}
            emergencyActive={Boolean(activeEmergency)}
          />
          {appMode === 'pilot' &&
            environment.pilotCameraView !== 'cockpit' &&
            !replaySamples &&
            lightningState.flashIntensity > 0.06 && (
              <div
                aria-hidden="true"
                className="fixed inset-0 z-20 pointer-events-none"
                style={{
                  background: `radial-gradient(ellipse at ${Math.round(lightningState.boltX * 100)}% 14%, rgba(226,242,255,${(lightningState.flashIntensity * 0.42).toFixed(3)}) 0%, rgba(186,230,253,${(lightningState.flashIntensity * 0.14).toFixed(3)}) 45%, transparent 80%)`,
                }}
              />
            )}
          {appMode === 'pilot' && activeEmergency && !replaySamples && (
            <div
              data-testid="emergency-warning-banner"
              role="alert"
              className={`fixed top-[60px] left-1/2 -translate-x-1/2 z-40 max-w-[min(560px,calc(100vw-24px))] hud-glass-elevated rounded-xl px-3.5 py-2 flex items-center gap-3 pointer-events-auto border ${
                activeEmergency.severity === 'warning'
                  ? 'border-rose-400/70 bg-rose-950/88 text-rose-100'
                  : 'border-amber-400/70 bg-amber-950/88 text-amber-100'
              }`}
            >
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${
                  activeEmergency.severity === 'warning' ? 'text-rose-300' : 'text-amber-300'
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-[11px] font-bold tracking-wider uppercase">
                    {activeEmergency.shortCode}
                  </span>
                  <span className="text-[11px] font-semibold text-white truncate">
                    {activeEmergency.label}
                  </span>
                </div>
                <p className="text-[10.5px] leading-snug opacity-90 truncate sm:whitespace-normal">
                  {activeEmergency.checklistHint}
                </p>
              </div>
              <button
                type="button"
                onClick={handleClearEmergency}
                data-testid="emergency-clear-btn"
                className="shrink-0 px-2.5 py-1 rounded-lg bg-white/12 hover:bg-white/22 border border-white/20 text-[11px] font-semibold text-white cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}
          {appMode === 'pilot' && carrierNotice && !replaySamples && (
            <div
              data-testid="carrier-trap-banner"
              className="fixed top-[108px] left-1/2 -translate-x-1/2 z-40 hud-glass-elevated rounded-xl px-4 py-1.5 border border-cyan-400/60 bg-slate-950/90 text-cyan-100 font-mono-tabular text-xs font-bold tracking-wider uppercase pointer-events-none"
            >
              CVN-78 · {carrierNotice.label}
            </div>
          )}
          {appMode === 'pilot' && liveMeatball?.active && !replaySamples && (
            <CarrierMeatballHud meatball={liveMeatball} deckPose={liveDeckPose} />
          )}
          {appMode === 'pilot' && selectedVehicle && !replaySamples && (
            <WeatherRadarWidget
              active={environment.weather !== 'clear'}
              lat={selectedVehicle.lat}
              lng={selectedVehicle.lng}
              headingDeg={selectedVehicle.headingDeg}
              weather={environment.weather}
              simTimeSec={simTimeRef.current}
            />
          )}
        </>
      )}

      {/* 3D Approach Camera Replay Control Bar */}
      {replaySamples && replaySamples.length > 1 && activeReplayPose && (
        <ApproachReplayBar
          sample={activeReplayPose}
          currentIndex={replayIndex}
          maxIndex={replaySamples.length - 1}
          durationSec={Math.max(
            0,
            replaySamples[replaySamples.length - 1].tSec - replaySamples[0].tSec,
          )}
          elapsedSec={Math.max(0, activeReplayPose.tSec - replaySamples[0].tSec)}
          playing={replayPlaying}
          speed={replaySpeed}
          cameraMode={replayCameraMode}
          label={replayLabel}
          hasGhostOverlay={Boolean(replayGhostRecord)}
          ghostOverlayEnabled={showBestGhost}
          ghostLabel={
            replayGhostRecord
              ? `${replayGhostRecord.grade} ${replayGhostRecord.score}`
              : 'Best'
          }
          onToggleGhostOverlay={() => setShowBestGhost((g) => !g)}
          onShareReplay={handleShareReplay}
          isRecordingClip={isRecordingClip}
          onToggleRecordClip={handleToggleRecordClip}
          onTogglePlay={() => {
            if (replayIndex >= replaySamples.length - 1) setReplayIndex(0);
            setReplayPlaying((p) => !p);
          }}
          onScrub={(nextIdx) => {
            setReplayPlaying(false);
            setReplayIndex(nextIdx);
          }}
          onChangeSpeed={setReplaySpeed}
          onChangeCamera={setReplayCameraMode}
          onExit={() => {
            setReplaySamples(null);
            setReplayPlaying(false);
            setReplayGhostRecord(null);
          }}
        />
      )}

      {/* Live Ghost Approach Delta Timer & Surface Grip Readout */}
      {appMode === 'pilot' && !replaySamples && liveGhostDelta && liveGhostRecord && (
        <div
          data-testid="live-ghost-delta-bar"
          className="fixed top-[68px] left-1/2 -translate-x-1/2 z-30 hud-glass rounded-md border border-cyan-400/35 px-3 py-1 flex items-center gap-3 text-[11px] font-mono-tabular pointer-events-none"
        >
          <span className="text-cyan-300 font-semibold uppercase tracking-wide">
            Ghost {liveGhostRecord.airportIcao}
          </span>
          <span
            className={
              liveGhostDelta.timeDeltaSec <= 0
                ? 'text-emerald-300 font-bold'
                : 'text-amber-300 font-bold'
            }
          >
            {liveGhostDelta.timeDeltaSec > 0 ? '+' : ''}
            {liveGhostDelta.timeDeltaSec.toFixed(1)}s
          </span>
          <span className="text-slate-300">
            ALT {liveGhostDelta.altDeltaM >= 0 ? '+' : ''}
            {liveGhostDelta.altDeltaM}m
          </span>
          <span className="text-slate-300">
            SPD {liveGhostDelta.speedDeltaKt >= 0 ? '+' : ''}
            {liveGhostDelta.speedDeltaKt}kt
          </span>
        </div>
      )}

      {appMode === 'pilot' &&
        !replaySamples &&
        liveSurfaceGrip &&
        selectedVehicle &&
        selectedVehicle.aglM <= 2.9 &&
        selectedVehicle.type !== 'boat' &&
        selectedVehicle.type !== 'balloon' && (
          <div
            data-testid="surface-grip-badge"
            className="fixed bottom-4 left-4 z-30 hud-glass rounded-md border border-white/15 px-2.5 py-1 flex items-center gap-2 text-[11px] font-mono-tabular pointer-events-none"
          >
            <span className="text-slate-400 uppercase">Surface</span>
            <span className="text-white font-semibold">{liveSurfaceGrip.label}</span>
            <span className="text-cyan-300">μ {liveSurfaceGrip.frictionCoeff.toFixed(2)}</span>
            {liveThermals && (
              <span
                className={
                  liveThermals.brakeFadeFactor < 0.94
                    ? 'text-rose-300 font-semibold'
                    : 'text-slate-300'
                }
              >
                BRK {liveThermals.brakeTempC}°C
              </span>
            )}
            {liveThermals && liveThermals.brakeFadeFactor < 0.94 && (
              <span className="text-rose-300 font-bold uppercase">Fade</span>
            )}
            {liveThermals?.aquaplaneActive && (
              <span className="text-amber-300 font-bold uppercase">Aquaplane</span>
            )}
          </div>
        )}

      {/* Active Multiplayer Spectator Camera Banner */}
      {spectatorMode !== 'off' && spectatingPlayer && (
        <div
          data-testid="spectator-banner"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-40 hud-glass-elevated rounded-xl px-3.5 py-1.5 flex items-center gap-3 text-xs pointer-events-auto"
        >
          <span className="font-mono-tabular text-emerald-300 font-semibold">
            SPECTATING {spectatingPlayer.callsign} ({spectatorMode.toUpperCase()} CAM)
          </span>
          <button
            type="button"
            onClick={() =>
              setSpectatorMode((m) => (m === 'follow' ? 'tower' : 'follow'))
            }
            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/18 text-slate-200 cursor-pointer"
          >
            Switch Cam
          </button>
          <button
            type="button"
            onClick={() => {
              setSpectatingPlayerId(null);
              setSpectatorMode('off');
            }}
            className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 cursor-pointer"
          >
            Stop
          </button>
        </div>
      )}

      <BlackboxModal
        open={blackboxModalOpen}
        event={blackboxEvent}
        onExportJson={handleExportMissionJson}
        onStart3DReplay={handleStart3DReplay}
        onClose={() => setBlackboxModalOpen(false)}
      />

      <MissionsModal
        open={missionsModalOpen}
        activeMission={activeMission}
        bestTimesSec={missionBestTimes}
        missionRecords={missionRecords}
        recentDebriefs={recentDebriefs}
        customMissions={customMissions}
        activeRegionId={activeRegionId}
        cameraTelemetry={{
          lat: telemetry.lat,
          lng: telemetry.lng,
          terrainElevationM: telemetry.terrainElevationM,
          cameraAltitudeM: telemetry.cameraAltitudeM,
        }}
        terrainSampler={terrainSamplerCallback}
        onSaveCustomMission={handleSaveCustomMission}
        onDeleteCustomMission={handleDeleteCustomMission}
        onStartMission={handleStartMission}
        onAbortMission={handleAbortMission}
        onOpenDebrief={(d) => {
          setActiveDebrief(d);
          setMissionsModalOpen(false);
          setDebriefModalOpen(true);
        }}
        onClose={() => setMissionsModalOpen(false)}
      />

      <MissionDebriefModal
        open={debriefModalOpen}
        debrief={activeDebrief}
        onLaunch3DReplay={(samples) => {
          setDebriefModalOpen(false);
          setMissionsModalOpen(false);
          handleStart3DReplay(samples);
        }}
        onRetryMission={(missionId) => {
          const found = [...customMissions, ...MISSION_CATALOG].find(
            (m) => m.id === missionId,
          );
          if (found) handleStartMission(found);
        }}
        onOpenMissions={() => setMissionsModalOpen(true)}
        onClose={() => setDebriefModalOpen(false)}
      />

      <FlightPlanModal
        open={flightPlanModalOpen}
        waypoints={waypoints}
        activeVehicle={selectedVehicle}
        terrainSampler={terrainSamplerCallback}
        inMultiplayer={Boolean(mpSession)}
        onReplaceWaypoints={setWaypoints}
        onApplyWaypointsToVehicle={handleApplyWaypointsToVehicle}
        onShareWithRoom={handleShareWaypoints}
        onClose={() => setFlightPlanModalOpen(false)}
      />

      <PhotoModeBar
        settings={photoMode}
        isRecordingClip={isRecordingClip}
        onChange={(patch) => setPhotoMode((prev) => ({ ...prev, ...patch }))}
        onCapturePng={handleCapturePhotoPng}
        onToggleRecordClip={handleToggleRecordClip}
        onExit={() =>
          setPhotoMode((prev) => ({ ...prev, active: false, hideHud: false }))
        }
      />

      {/* Global Multiplayer Private Session Lobby */}
      <MultiplayerLobbyModal
        open={mpLobbyOpen}
        connectionState={mpConnectionState}
        session={mpSession}
        selfPilotId={mpPilotId}
        pilotCallsign={pilotCallsign}
        remotePlayers={remotePlayers}
        chatMessages={mpChatMessages}
        leaderboard={mpLeaderboard}
        roomMode={mpRoomMode}
        errorMessage={mpError}
        onChangeCallsign={handleChangePilotCallsign}
        onCreateSession={handleCreateMpSession}
        onJoinSession={handleJoinMpSession}
        onLeaveSession={handleLeaveMpSession}
        onSendChat={handleSendMpChat}
        onSendRadioCallout={handleSendMpRadioCallout}
        onShareWaypoints={handleShareWaypoints}
        onLocatePlayer={handleLocateRemotePlayer}
        onSpectatePlayer={handleSpectatePlayer}
        onLaunchPilotInSession={() => {
          setMpLobbyOpen(false);
          handleLaunchPilot();
        }}
        onClose={() => setMpLobbyOpen(false)}
      />
    </main>
  );
}
