import { memo, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Activity,
  AlertTriangle,
  Anchor,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  BatteryCharging,
  Bike,
  Bookmark,
  BookOpen,
  Camera,
  Car,
  Compass,
  Crosshair,
  Eye,
  Flag,
  Flame,
  Fuel,
  Gamepad2,
  Gauge,
  Glasses,
  Lightbulb,
  Medal,
  Music,
  Navigation,
  PackageOpen,
  Plane,
  PlaneLanding,
  Radar,
  Radio,
  RefreshCw,
  RotateCcw,
  Route,
  Ship,
  SlidersHorizontal,
  Smartphone,
  Snowflake,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  Wrench,
  X,
} from 'lucide-react';
import { WORLD_AIRPORTS } from '../geo/airports';
import type { CockpitSpeechSnapshot } from '../geo/cockpitSpeech';
import { computeEgpwsProfile } from '../geo/egpws';
import {
  computeApproachGuidance,
  computeIlsGuidance,
} from '../geo/flightControlSystems';
import { formatDMS, haversineMeters } from '../geo/geodesy';
import { HUD_THEME_LIST, resolveEffectiveHudPalette } from '../geo/hudThemes';
import {
  evaluateConsolidatedPilotAlerts,
  getHudDensityConfig,
  HUD_DENSITY_PRESETS,
  loadHudDensityMode,
  saveHudDensityMode,
} from '../geo/hudDensity';
import {
  computeArtificialHorizonGeometry,
  computeThrottleLeverState,
} from '../geo/instrumentHorizonMath';
import {
  computeInstrumentNeonStatus,
  unwrapCompassHeadingDeg,
} from '../geo/instrumentDynamics';
import { computeRankProgress } from '../geo/proficiency';
import { evaluateTcasConflicts } from '../geo/tcas';
import {
  getVariantsForVehicleType,
  LIVERY_SWATCHES,
  PAINT_FINISH_PRESETS,
} from '../geo/vehicleVariants';
import { computeTurbulenceHudState } from '../geo/weatherHazards';
import { resolveWindAltitudeBandSpec } from '../geo/windParticles';
import type {
  ActiveMissionState,
  AdaptiveQualityProfile,
  AtcMessage,
  BlackboxEvent,
  EnvironmentState,
  GlobeBookmark,
  GyroscopeStatus,
  HudDensityMode,
  HudThemeId,
  InterceptorMissileState,
  LiveMetarReport,
  PaintFinishId,
  PilotCameraView,
  PilotInput,
  PilotProficiencyState,
  RemotePlayerState,
  TacticalAnalysisResult,
  TerrainWaypoint,
  TrackedVehicle,
  VehicleType,
  VehicleVariantId,
  VrModeStatus,
  WindAltitudeLayer,
} from '../geo/types';
import { AnimatedTelemetryNumber } from './AnimatedTelemetryNumber';
import { CockpitGlassDisplay } from './CockpitGlassDisplay';
import { ForwardTerrainRadarChart, type TerrainRadarHorizonKm } from './ForwardTerrainRadarChart';
import { SpringAirspeedTape, SpringAltimeterTape } from './FlightInstrumentTapes';
import { GForceAccelerometerGauge } from './GForceAccelerometerGauge';
import { MobileFlightControls } from './MobileFlightControls';
import { PilotTacticalRadar } from './PilotTacticalRadar';
import { PilotToolsDrawer } from './PilotToolsDrawer';
import { TouchdownScorecardCard } from './TouchdownScorecardCard';
import {
  loadLandingLog,
  type ApproachWeatherPresetId,
  type TouchdownScorecard,
} from '../geo/runwayLanding';
import type { RunwayEnd } from '../geo/airports';

interface VehicleSimulatorHUDProps {
  vehicle: TrackedVehicle;
  vehicles?: TrackedVehicle[];
  remotePlayers?: RemotePlayerState[];
  missiles?: InterceptorMissileState[];
  waypoints?: TerrainWaypoint[];
  tacticalAnalysis?: TacticalAnalysisResult | null;
  input: PilotInput;
  environment: EnvironmentState;
  audioMuted: boolean;
  ambientEnabled?: boolean;
  gyroStatus: GyroscopeStatus;
  gyroNotice: string | null;
  proficiency: PilotProficiencyState;
  pilotCallsign: string;
  atcMessage: AtcMessage | null;
  atcEnabled: boolean;
  ttsEnabled?: boolean;
  speechState?: CockpitSpeechSnapshot;
  blackboxEvent: BlackboxEvent | null;
  copilotCaption?: string | null;
  vrModeActive?: boolean;
  vrStatus?: VrModeStatus;
  mpSessionCode?: string | null;
  mpPlayerCount?: number;
  bookmarks?: GlobeBookmark[];
  artificialHorizonEnabled?: boolean;
  hudTheme?: HudThemeId;
  activeMission?: ActiveMissionState | null;
  missionDistanceM?: number;
  latestDebriefGrade?: string | null;
  liveMetar?: LiveMetarReport | null;
  syncingMetar?: boolean;
  adaptiveQuality?: AdaptiveQualityProfile;
  gamepadConnected?: boolean;
  gamepadName?: string | null;
  touchControlsEnabled?: boolean;
  photoModeActive?: boolean;
  photoHideHud?: boolean;
  terrainSampler?: (lat: number, lng: number) => number;
  onChangeHudTheme?: (theme: HudThemeId) => void;
  onSelectVariant?: (variantId: VehicleVariantId) => void;
  onSelectLivery?: (colorHex: string) => void;
  onSelectPaintFinish?: (finish: PaintFinishId) => void;
  onUpdateEnvironment?: (patch: Partial<EnvironmentState>) => void;
  onDeployFlares?: () => void;
  onToggleAutopilot?: (mode?: 'enabled' | 'navMode' | 'approachMode') => void;
  onCycleFlaps?: (dir?: 1 | -1) => void;
  onToggleAirbrake?: () => void;
  onToggleReverser?: () => void;
  onAdjustTrim?: (deltaDeg: number | 'reset') => void;
  onRepairVehicle?: () => void;
  onCargoDrop?: () => void;
  onOpenMissions?: () => void;
  onOpenLatestDebrief?: () => void;
  onOpenFlightPlan?: () => void;
  onTogglePhotoMode?: () => void;
  onSyncLiveMetar?: () => void;
  onToggleAdaptiveQuality?: () => void;
  onToggleTouchControls?: () => void;
  onTouchStickChange?: (roll: number, pitch: number) => void;
  onToggleBrakeInput?: () => void;
  onExitPilot: () => void;
  onSwitchVehicleType: (type: VehicleType) => void;
  onSetControl: (key: keyof PilotInput, active: boolean) => void;
  onSetThrottle?: (pct: number) => void;
  onToggleArtificialHorizon?: () => void;
  onToggleHoverLock: () => void;
  onToggleOnRoadMode: () => void;
  onSelectPilotCameraView: (view: PilotCameraView) => void;
  onToggleAudioMuted: () => void;
  onToggleAmbient?: () => void;
  onToggleGyroscope: () => void;
  onRecenterGyroscope: () => void;
  onToggleAtc: () => void;
  onToggleTts?: () => void;
  onTestVoice?: () => void;
  onChangePilotCallsign: (callsign: string) => void;
  onOpenSkills: () => void;
  onOpenBlackbox: () => void;
  onOpenManual: () => void;
  onRefuelVehicle: () => void;
  onRecoverCrashedVehicle?: () => void;
  onToggleLandingGear: () => void;
  onToggleVrMode?: () => void;
  onResetVrHead?: () => void;
  onOpenMultiplayer?: () => void;
  onSaveBookmark?: (name: string) => void;
  onRecallBookmark?: (bookmark: GlobeBookmark) => void;
  onDeleteBookmark?: (id: string) => void;
  lastTouchdown?: TouchdownScorecard | null;
  touchdownCardOpen?: boolean;
  onDismissTouchdownCard?: () => void;
  onPracticeRunwayLanding?: (
    icao?: string,
    runwayEnd?: RunwayEnd,
    weatherPresetId?: ApproachWeatherPresetId,
  ) => void;
  onStartDailyChallenge?: (challenge: import('../geo/dailyChallenge').DailyApproachChallenge) => void;
  onImportChallenge?: (challenge: import('../geo/challengeShare').SharedApproachChallenge) => void;
  onShareChallenge?: (scorecard: TouchdownScorecard) => string | null;
  canWatchLastReplay?: boolean;
  onWatchReplay?: (landingId: string) => void;
  activeEmergency?: import('../geo/emergencies').ActiveEmergencyState | null;
  onTriggerEmergency?: (type: import('../geo/emergencies').EmergencyFailureType) => void;
  onClearEmergency?: () => void;
  onCarrierApproach?: () => void;
  onCatapultLaunch?: () => void;
  wingman?: import('../geo/wingman').WingmanState | null;
  onToggleWingman?: () => void;
  onSetWingmanFormation?: (formation: import('../geo/wingman').WingmanFormation) => void;
  inputBindings?: import('../geo/inputBindings').InputBindingConfig;
  onChangeInputBindings?: (next: import('../geo/inputBindings').InputBindingConfig) => void;
  onResetInputBindings?: () => void;
}

const CARDINALS: Record<number, string> = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

export const VehicleSimulatorHUD = memo(function VehicleSimulatorHUD({
  vehicle,
  vehicles = [],
  remotePlayers = [],
  missiles = [],
  waypoints = [],
  tacticalAnalysis = null,
  input,
  environment,
  audioMuted,
  ambientEnabled = false,
  gyroStatus,
  gyroNotice,
  proficiency,
  pilotCallsign,
  atcMessage,
  atcEnabled,
  ttsEnabled = true,
  speechState,
  blackboxEvent,
  copilotCaption = null,
  vrModeActive = false,
  vrStatus = 'off',
  mpSessionCode = null,
  mpPlayerCount = 0,
  bookmarks = [],
  artificialHorizonEnabled = false,
  hudTheme = 'green',
  activeMission = null,
  missionDistanceM = 0,
  latestDebriefGrade = null,
  liveMetar = null,
  syncingMetar = false,
  adaptiveQuality,
  gamepadConnected = false,
  gamepadName = null,
  touchControlsEnabled = false,
  photoModeActive = false,
  photoHideHud = false,
  terrainSampler,
  onChangeHudTheme,
  onSelectVariant,
  onSelectLivery,
  onSelectPaintFinish,
  onUpdateEnvironment,
  onDeployFlares,
  onToggleAutopilot,
  onCycleFlaps,
  onToggleAirbrake,
  onToggleReverser,
  onAdjustTrim,
  onRepairVehicle,
  onCargoDrop,
  onOpenMissions,
  onOpenLatestDebrief,
  onOpenFlightPlan,
  onTogglePhotoMode,
  onSyncLiveMetar,
  onToggleAdaptiveQuality,
  onToggleTouchControls,
  onTouchStickChange,
  onToggleBrakeInput,
  onExitPilot,
  onSwitchVehicleType,
  onSetControl,
  onSetThrottle,
  onToggleArtificialHorizon,
  onToggleHoverLock,
  onToggleOnRoadMode,
  onSelectPilotCameraView,
  onToggleAudioMuted,
  onToggleAmbient,
  onToggleGyroscope,
  onRecenterGyroscope,
  onToggleAtc,
  onToggleTts,
  onTestVoice,
  onChangePilotCallsign,
  onOpenSkills,
  onOpenBlackbox,
  onOpenManual,
  onRefuelVehicle,
  onRecoverCrashedVehicle,
  onToggleLandingGear,
  onToggleVrMode,
  onResetVrHead,
  onOpenMultiplayer,
  onSaveBookmark,
  onRecallBookmark,
  onDeleteBookmark,
  lastTouchdown = null,
  touchdownCardOpen = false,
  onDismissTouchdownCard,
  onPracticeRunwayLanding,
  onStartDailyChallenge,
  onImportChallenge,
  onShareChallenge,
  canWatchLastReplay = false,
  onWatchReplay,
  activeEmergency = null,
  onTriggerEmergency,
  onClearEmergency,
  onCarrierApproach,
  onCatapultLaunch,
  wingman = null,
  onToggleWingman,
  onSetWingmanFormation,
  inputBindings,
  onChangeInputBindings,
  onResetInputBindings,
}: VehicleSimulatorHUDProps) {
  const [hudBookmarksOpen, setHudBookmarksOpen] = useState(false);
  const [hudSettingsOpen, setHudSettingsOpen] = useState(false);
  const [pilotToolsOpen, setPilotToolsOpen] = useState(false);
  const [vehicleMenuOpen, setVehicleMenuOpen] = useState(false);
  const [hudBookmarkName, setHudBookmarkName] = useState('');
  const [hudDensity, setHudDensity] = useState<HudDensityMode>(() => loadHudDensityMode());
  const [radarOverride, setRadarOverride] = useState<boolean | null>(null);
  const [masterCautionExpanded, setMasterCautionExpanded] = useState(false);
  const [terrainRadarHorizonKm, setTerrainRadarHorizonKm] = useState<TerrainRadarHorizonKm>(10);
  const densityConfig = getHudDensityConfig(hudDensity);
  const showTacticalRadar = radarOverride ?? densityConfig.showTacticalRadarByDefault;
  const handleSelectHudDensity = (mode: HudDensityMode) => {
    setHudDensity(mode);
    saveHudDensityMode(mode);
    setRadarOverride(null);
    setMasterCautionExpanded(false);
  };
  const nvgActive = Boolean(environment.nvgMode);
  const activePilotToolsCount =
    (nvgActive ? 1 : 0) +
    (vrModeActive ? 1 : 0) +
    (ambientEnabled ? 1 : 0) +
    (gyroStatus === 'active' ? 1 : 0) +
    (mpSessionCode ? 1 : 0) +
    (activeMission && !activeMission.completed ? 1 : 0);
  const palette = resolveEffectiveHudPalette(hudTheme, vehicle.type, nvgActive);
  const headingRounded = Math.round(vehicle.headingDeg) % 360;
  const altFeet = Math.round(vehicle.altitudeM * 3.28084);
  const aglFeet = Math.round(vehicle.aglM * 3.28084);

  const isGround = vehicle.type === 'car' || vehicle.type === 'bike';
  const isAircraft =
    vehicle.type === 'aeroplane' || vehicle.type === 'helicopter' || vehicle.type === 'fighter';
  const isAirborne = isAircraft || vehicle.type === 'balloon';

  const qLatIls = Math.round(vehicle.lat * 2000);
  const qLngIls = Math.round(vehicle.lng * 2000);
  const qAltIls = Math.round(vehicle.altitudeM / 5);
  const qHdgIls = Math.round(vehicle.headingDeg / 2);
  const ilsGuidance = useMemo(
    () => (isAircraft ? computeIlsGuidance(vehicle, WORLD_AIRPORTS) : null),
    // Quantized spatial/heading keys avoid 10Hz ILS recalculation jitter while parked or cruising steadily
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAircraft, vehicle.type, qLatIls, qLngIls, qAltIls, qHdgIls],
  );
  const qSpdIls = Math.round(vehicle.speedKnots / 5);
  const approachGuidance = useMemo(
    () =>
      isAircraft
        ? computeApproachGuidance(
            vehicle,
            WORLD_AIRPORTS,
            tacticalAnalysis?.landingZones ?? [],
            waypoints,
            environment.approachMode,
          )
        : null,
    // Quantized spatial/heading keys avoid 10Hz approach recalculation jitter
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      isAircraft,
      vehicle.type,
      vehicle.aglM < 650,
      qLatIls,
      qLngIls,
      qAltIls,
      qHdgIls,
      qSpdIls,
      environment.approachMode,
      tacticalAnalysis?.landingZones,
      waypoints,
    ],
  );
  const tcasAlert = useMemo(
    () => evaluateTcasConflicts(vehicle, vehicles, remotePlayers),
    [vehicle, vehicles, remotePlayers],
  );
  const qLatEgpws = Math.round(vehicle.lat * 4000);
  const qLngEgpws = Math.round(vehicle.lng * 4000);
  const qAltEgpws = Math.round(vehicle.altitudeM / 10);
  const qSpdEgpws = Math.round(vehicle.speedKnots / 4);
  const qVsEgpws = Math.round(vehicle.verticalSpeedFpm / 80);
  const isLandingApproach =
    isAircraft &&
    vehicle.landingGearState === 'down' &&
    Boolean(
      ilsGuidance &&
        ilsGuidance.distanceKm <= 14 &&
        Math.abs(ilsGuidance.localizerDots) <= 2.2 &&
        Math.abs(ilsGuidance.glideSlopeDots) <= 2.2,
    ) &&
    vehicle.verticalSpeedFpm > -1400 &&
    vehicle.verticalSpeedFpm < 250;
  const egpwsProfile = useMemo(
    () =>
      isAirborne
        ? computeEgpwsProfile(vehicle, terrainSampler, terrainRadarHorizonKm, 20, {
            landingMode: isLandingApproach,
          })
        : null,
    // Quantized coordinates keep forward terrain radar sampling smooth and low-overhead
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      isAirborne,
      isLandingApproach,
      qLatEgpws,
      qLngEgpws,
      qAltEgpws,
      qHdgIls,
      qSpdEgpws,
      qVsEgpws,
      terrainRadarHorizonKm,
      terrainSampler,
    ],
  );
  const useImperial = environment.unitSystem === 'imperial';

  const speedPrimary = isGround
    ? Math.round(useImperial ? vehicle.speedKmh * 0.621371 : vehicle.speedKmh)
    : Math.round(useImperial ? vehicle.speedKnots * 1.15078 : vehicle.speedKnots);
  const speedUnit = isGround ? (useImperial ? 'MPH' : 'KM/H') : useImperial ? 'MPH' : 'KT';

  // Unwrapped continuous heading & fixed-world-position ticks so CSS transition springs glide smoothly across 359° <-> 001°
  const unwrappedHeadingRef = useRef<number | null>(null);
  const unwrappedHeadingDeg = useMemo(() => {
    const next = unwrapCompassHeadingDeg(unwrappedHeadingRef.current, vehicle.headingDeg);
    unwrappedHeadingRef.current = next;
    return next;
  }, [vehicle.headingDeg]);
  const compassPxPerDeg = 4.6;
  const headingQuant = Math.round(unwrappedHeadingDeg * 2) / 2;
  const headingTicks = useMemo(() => {
    const ticks: Array<{ deg: number; worldPx: number; label: string; major: boolean }> = [];
    const startDeg = Math.floor((headingQuant - 55) / 5) * 5;
    for (let d = startDeg; d <= headingQuant + 55; d += 5) {
      const norm = ((d % 360) + 360) % 360;
      const major = norm % 10 === 0;
      const label = CARDINALS[norm] ?? (norm % 10 === 0 ? String(norm).padStart(3, '0') : '');
      ticks.push({
        deg: d,
        worldPx: d * compassPxPerDeg,
        label,
        major,
      });
    }
    return ticks;
  }, [headingQuant]);

  const apHeadingBugOffsetPx = useMemo(() => {
    if (!vehicle.autopilot?.enabled || vehicle.autopilot.hdgHoldDeg === null) {
      return null;
    }
    const targetMod = ((vehicle.autopilot.hdgHoldDeg % 360) + 360) % 360;
    const curMod = ((vehicle.headingDeg % 360) + 360) % 360;
    let diff = targetMod - curMod;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    return Math.max(-185, Math.min(185, diff * compassPxPerDeg));
  }, [vehicle.autopilot?.enabled, vehicle.autopilot?.hdgHoldDeg, vehicle.headingDeg]);

  const speedStep = vehicle.type === 'boat' ? 5 : vehicle.type === 'balloon' ? 5 : vehicle.type === 'fighter' ? 40 : 20;
  const altStep = vehicle.type === 'aeroplane' || vehicle.type === 'fighter' ? 500 : 200;

  const vehicleTabs: Array<{
    type: VehicleType;
    label: string;
    shortLabel: string;
    icon: typeof Plane;
  }> = [
    { type: 'aeroplane', label: 'Aeroplane', shortLabel: 'Plane', icon: Plane },
    { type: 'fighter', label: 'Fighter', shortLabel: 'Jet', icon: Flame },
    { type: 'helicopter', label: 'Helicopter', shortLabel: 'Heli', icon: Navigation },
    { type: 'balloon', label: 'Balloon', shortLabel: 'Balloon', icon: Wind },
    { type: 'boat', label: 'Boat', shortLabel: 'Boat', icon: Ship },
    { type: 'car', label: 'Car', shortLabel: 'Car', icon: Car },
    { type: 'bike', label: 'Bike', shortLabel: 'Bike', icon: Bike },
  ];

  const holdButtonProps = (key: keyof PilotInput) => ({
    onMouseDown: () => onSetControl(key, true),
    onMouseUp: () => onSetControl(key, false),
    onMouseLeave: () => onSetControl(key, false),
    onTouchStart: () => onSetControl(key, true),
    onTouchEnd: () => onSetControl(key, false),
  });

  const maxRpm = vehicle.type === 'bike' ? 11500 : vehicle.type === 'fighter' ? 10500 : 6500;
  const rpmPct = Math.min(100, Math.max(8, Math.round((vehicle.engineRpm / maxRpm) * 100)));

  const camView = environment.pilotCameraView;
  const isShowcaseView = camView === 'showcase' || camView === 'cinematic';
  const isRoadView = camView === 'road';
  const isCompactBottomCluster =
    camView === 'chase' || camView === 'showcase' || camView === 'road' || camView === 'cinematic';

  const cameraModes: Array<{ view: PilotCameraView; label: string; title: string }> = [
    { view: 'chase', label: '3D Chase', title: 'Trailing 3D chase camera behind vehicle' },
    { view: 'showcase', label: '3D Model', title: 'Close 3/4 exterior view showing full 3D model' },
    { view: 'road', label: 'Ground-Level', title: 'Street-level ground road driving view (~2.1m AGL)' },
    { view: 'cockpit', label: 'Cockpit', title: 'First-person cockpit / helm perspective (model hidden)' },
    { view: 'cinematic', label: 'Cinematic', title: 'Sweeping orbital airshow camera' },
  ];

  const lowFuel = vehicle.fuelPct < 10;
  const overheatThreshold = 102 + proficiency.skills.enhancedHud * 2;
  const engineOverheat = vehicle.engineTempC > overheatThreshold;
  const engineLoadPct = Math.round(
    Math.max(5, Math.min(100, ((vehicle.engineTempC - 55) / (118 - 55)) * 100)),
  );
  const engineTempWarning = engineLoadPct > 85 || vehicle.engineFailed;
  const engineBarColor =
    engineLoadPct > 85
      ? 'bg-rose-500'
      : engineLoadPct >= 62
        ? 'bg-amber-400'
        : 'bg-emerald-400';
  const showIcing = vehicle.icingLevel > 0.2;
  const showGeofence = vehicle.geofenceBreach || vehicle.geofenceProximity > 0.35;
  const needsService = lowFuel || engineOverheat || vehicle.engineFailed;
  const rankProgress = computeRankProgress(proficiency);

  const activeBank = vehicle.type === 'bike' ? vehicle.leanDeg : vehicle.rollDeg;
  const hudTiltDeg = Math.max(-5.5, Math.min(5.5, -activeBank * 0.14));
  const hudPitchPx = Math.max(-9, Math.min(9, vehicle.pitchDeg * 0.4));

  const throttleState = computeThrottleLeverState(vehicle.throttle, {
    increasing: input.throttleUp,
    decreasing: input.throttleDown,
    braking: input.brake,
    engineFailed: vehicle.engineFailed,
  });

  const horizonGeom = computeArtificialHorizonGeometry(
    vehicle.pitchDeg,
    vehicle.type === 'bike' ? vehicle.leanDeg : vehicle.rollDeg,
    vehicle.rudderDeg,
  );

  const sensorDegraded = vehicle.sensorEffectiveness < 0.88;
  const sensorNoiseWave = Math.sin(vehicle.headingDeg * 0.37 + vehicle.altitudeM * 0.09);
  const displaySpeedPrimary = Math.max(
    0,
    Math.round(speedPrimary + (sensorDegraded ? sensorNoiseWave * (1 - vehicle.sensorEffectiveness) * 8 : 0)),
  );
  const displayAltFeet = Math.max(
    0,
    Math.round(altFeet + (sensorDegraded ? sensorNoiseWave * (1 - vehicle.sensorEffectiveness) * 65 : 0)),
  );

  const turbulenceHud = computeTurbulenceHudState(
    vehicle.turbulenceIntensity,
    vehicle.gustCrosswindKnots,
    vehicle.downdraftFpm,
    vehicle.altitudeM,
    vehicle.aglM,
  );

  if (photoModeActive && photoHideHud) {
    return null;
  }

  const variantChoices = getVariantsForVehicleType(vehicle.type);
  const damagePct = vehicle.airframeDamagePct ?? 0;
  const needsRepair = damagePct > 5 || Boolean(vehicle.engineFlameout) || Boolean(vehicle.gearDamaged);
  const activeGate = activeMission?.mission.checkpoints[activeMission.currentIndex] ?? null;
  const trackingMissiles = missiles.filter((m) => m.status === 'tracking');
  const closestMissileKm =
    trackingMissiles.length > 0
      ? Math.min(
          ...trackingMissiles.map((m) =>
            haversineMeters(vehicle.lat, vehicle.lng, m.lat, m.lng),
          ),
        ) / 1000
      : null;
  const hasWindshearAlert = Boolean(
    vehicle.microburstActive || (vehicle.windshearAlert && vehicle.windshearAlert !== 'none'),
  );
  const hasMissileOrRwr = trackingMissiles.length > 0 || (vehicle.rwrLockPct ?? 0) > 0.15;
  const compassNeon = useMemo(
    () =>
      computeInstrumentNeonStatus({
        instrument: 'compass',
        crashed: Boolean(vehicle.crashed),
        sensorDegraded,
        autopilotEnabled: Boolean(vehicle.autopilot?.enabled),
        autopilotNavMode: Boolean(vehicle.autopilot?.navMode),
        gyroActive: gyroStatus === 'active',
        hudAccentHex: palette.stroke,
      }),
    [
      vehicle.crashed,
      sensorDegraded,
      vehicle.autopilot?.enabled,
      vehicle.autopilot?.navMode,
      gyroStatus,
      palette.stroke,
    ],
  );
  const groundAltNeon = useMemo(
    () =>
      computeInstrumentNeonStatus({
        instrument: 'altimeter',
        crashed: Boolean(vehicle.crashed),
        sensorDegraded,
        autopilotEnabled: Boolean(vehicle.autopilot?.enabled),
        verticalSpeedFpm: vehicle.verticalSpeedFpm,
        hudAccentHex: palette.stroke,
      }),
    [vehicle.crashed, sensorDegraded, vehicle.autopilot?.enabled, vehicle.verticalSpeedFpm, palette.stroke],
  );

  const consolidatedAlerts = useMemo(
    () =>
      evaluateConsolidatedPilotAlerts({
        hasMissileLaunch: trackingMissiles.length > 0,
        rwrLockPct: vehicle.rwrLockPct ?? 0,
        closestMissileKm,
        terrainPullUp: Boolean(vehicle.terrainPullUp),
        isStalling: Boolean(vehicle.isStalling),
        stallWarning: Boolean(vehicle.stallWarning),
        isFixedWing: vehicle.type === 'aeroplane' || vehicle.type === 'fighter',
        aoaDeg: vehicle.aoaDeg,
        microburstActive: Boolean(vehicle.microburstActive),
        windshearAlert: vehicle.windshearAlert,
        downdraftFpm: vehicle.downdraftFpm,
        tcasMessage: tcasAlert?.message ?? null,
        tcasIsRa:
          tcasAlert?.level === 'RA_CLIMB' || tcasAlert?.level === 'RA_DESCEND',
        geofenceBreach: Boolean(vehicle.geofenceBreach),
        geofenceProximity: vehicle.geofenceProximity > 0.35,
        geofenceZoneName: vehicle.geofenceZoneName ?? undefined,
        engineFailed: Boolean(vehicle.engineFailed),
        lowFuel,
        fuelPct: vehicle.fuelPct,
        isGround,
        engineOverheat: engineOverheat || engineTempWarning,
        engineLoadPct,
        engineTempC: vehicle.engineTempC,
        icingLevel: vehicle.icingLevel,
        sensorEffectiveness: vehicle.sensorEffectiveness,
        ifrRestricted: Boolean(vehicle.ifrRestricted),
        gustCrosswindKnots: vehicle.gustCrosswindKnots,
        needsService,
        needsRepair,
        damagePct,
      }),
    [
      trackingMissiles.length,
      vehicle.rwrLockPct,
      closestMissileKm,
      vehicle.terrainPullUp,
      vehicle.isStalling,
      vehicle.stallWarning,
      vehicle.type,
      vehicle.aoaDeg,
      vehicle.microburstActive,
      vehicle.windshearAlert,
      vehicle.downdraftFpm,
      tcasAlert,
      vehicle.geofenceBreach,
      vehicle.geofenceProximity,
      vehicle.geofenceZoneName,
      vehicle.engineFailed,
      lowFuel,
      vehicle.fuelPct,
      isGround,
      engineOverheat,
      engineTempWarning,
      engineLoadPct,
      vehicle.engineTempC,
      vehicle.icingLevel,
      vehicle.sensorEffectiveness,
      vehicle.ifrRestricted,
      vehicle.gustCrosswindKnots,
      needsService,
      needsRepair,
      damagePct,
    ],
  );

  return (
    <div
      data-testid="vehicle-simulator-hud"
      data-vehicle-type={vehicle.type}
      data-camera-view={camView}
      data-hud-theme={hudTheme}
      data-hud-density={hudDensity}
      data-autopilot={vehicle.autopilot?.enabled ? 'on' : 'off'}
      data-flaps-deg={vehicle.flapsDeg ?? 0}
      data-horizon-enabled={artificialHorizonEnabled ? 'true' : 'false'}
      data-throttle-pct={throttleState.pct}
      data-throttle-zone={throttleState.zone}
      data-gear-state={vehicle.landingGearState}
      data-stall-warning={vehicle.stallWarning ? 'true' : 'false'}
      data-stalling={vehicle.isStalling ? 'true' : 'false'}
      data-low-fuel={lowFuel ? 'true' : 'false'}
      data-engine-overheat={engineOverheat ? 'true' : 'false'}
      data-engine-load-pct={engineLoadPct}
      data-ifr={vehicle.ifrRestricted ? 'true' : 'false'}
      data-icing={showIcing ? 'true' : 'false'}
      data-oat-c={Math.round(vehicle.outsideAirTempC)}
      data-sensor-effectiveness={vehicle.sensorEffectiveness.toFixed(2)}
      data-pullup={vehicle.terrainPullUp ? 'true' : 'false'}
      data-geofence-breach={vehicle.geofenceBreach ? 'true' : 'false'}
      data-turbulence-level={turbulenceHud.level}
      data-mountain-shear={turbulenceHud.mountainPocketAlert ? 'true' : 'false'}
      data-vr-active={vrModeActive ? 'true' : 'false'}
      data-vr-status={vrStatus}
      data-crashed={vehicle.crashed ? 'true' : 'false'}
      data-tactical-radar={showTacticalRadar ? 'open' : 'closed'}
      data-tts-enabled={ttsEnabled ? 'true' : 'false'}
      data-tts-speaking={speechState?.speaking ? 'true' : 'false'}
      data-tts-channel={speechState?.channel ?? 'none'}
      data-paint-finish={vehicle.paintFinish ?? 'gloss'}
      data-approach-mode={approachGuidance?.mode ?? 'none'}
      data-heli-etl={vehicle.etlActive ? 'true' : 'false'}
      data-heli-ige={vehicle.groundEffectActive ? 'true' : 'false'}
      data-heli-vrs={vehicle.vrsWarning ? 'true' : 'false'}
      data-nvg-mode={nvgActive ? 'true' : 'false'}
      data-windshear-alert={vehicle.windshearAlert ?? 'none'}
      data-missiles={trackingMissiles.length}
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between"
    >
      {/* Top Bar: Core Flight Controls + Collapsible Pilot Tools Drawer + Vehicle Switcher */}
      <div className="hud-enter-top relative z-30 shrink-0 flex items-center justify-between gap-1.5 px-2 sm:px-3 pt-2.5 pointer-events-none">
        <div className="hud-glass flex items-center gap-1 rounded-xl px-1.5 py-1 min-w-0 max-w-full pointer-events-auto">
          <button
            type="button"
            onClick={onExitPilot}
            aria-label="Exit Pilot Simulator"
            className="hud-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/8 hover:bg-white/16 text-slate-100 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Exit</span>
          </button>

          <div className="hidden md:block h-4 w-px bg-white/15 shrink-0" aria-hidden="true" />

          {/* Custom Pilot Callsign Input (desktop/tablet) */}
          <label className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-400 shrink-0">
            <span className="sr-only">Pilot callsign</span>
            <input
              type="text"
              value={pilotCallsign}
              maxLength={14}
              onChange={(e) => onChangePilotCallsign(e.target.value.toUpperCase())}
              data-testid="hud-callsign-input"
              aria-label="Pilot callsign"
              title="Customize your pilot callsign for HUD & Blackbox logs"
              className="w-[74px] lg:w-[92px] bg-white/6 hover:bg-white/10 focus:bg-white/12 border border-white/15 focus:border-sky-400/70 rounded-lg px-1.5 py-0.5 font-mono-tabular text-[11px] font-semibold text-sky-300 uppercase outline-none transition-colors"
            />
          </label>

          <div className="hidden sm:block h-4 w-px bg-white/15 shrink-0" aria-hidden="true" />

          {/* Camera Perspective Selector (compact on mobile via cycle button) */}
          <div
            role="group"
            aria-label="Pilot camera view"
            className="hidden sm:inline-flex items-center gap-0.5 bg-white/6 border border-white/10 rounded-lg p-0.5 shrink-0"
          >
            <Eye className="w-3.5 h-3.5 text-sky-400 mx-1 shrink-0 hidden xl:block" aria-hidden="true" />
            {cameraModes.map((mode) => {
              const active = camView === mode.view;
              const shortLabel =
                mode.view === 'road'
                  ? 'Road'
                  : mode.view === 'showcase'
                    ? 'Model'
                    : mode.view === 'chase'
                      ? 'Chase'
                      : mode.view === 'cinematic'
                        ? 'Cine'
                        : mode.label;
              return (
                <button
                  key={mode.view}
                  type="button"
                  onClick={() => onSelectPilotCameraView(mode.view)}
                  data-testid={`hud-cam-${mode.view}`}
                  aria-pressed={active}
                  title={mode.title}
                  className={`hud-btn px-1.5 py-0.5 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-sky-500 text-slate-950 font-semibold shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <span className="hidden xl:inline">{mode.label}</span>
                  <span className="xl:hidden">{shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Mobile quick camera cycler */}
          <button
            type="button"
            onClick={() => {
              const idx = cameraModes.findIndex((m) => m.view === camView);
              const next = cameraModes[(idx + 1) % cameraModes.length];
              onSelectPilotCameraView(next.view);
            }}
            aria-label="Cycle pilot camera view"
            className="sm:hidden hud-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/8 text-sky-200 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="capitalize">
              {camView === 'showcase' ? 'Model' : camView === 'cinematic' ? 'Cine' : camView}
            </span>
          </button>

          {/* Segmented Pilot HUD Density Presets (Minimal / Tactical / Full) */}
          <div
            role="group"
            aria-label="HUD density preset"
            data-testid="hud-density-selector"
            className="inline-flex items-center gap-0.5 bg-white/6 border border-white/12 rounded-lg p-0.5 shrink-0"
          >
            {HUD_DENSITY_PRESETS.map((preset) => {
              const active = hudDensity === preset.mode;
              return (
                <button
                  key={preset.mode}
                  type="button"
                  onClick={() => handleSelectHudDensity(preset.mode)}
                  data-testid={`hud-density-${preset.mode}`}
                  aria-pressed={active}
                  title={preset.description}
                  className={`hud-btn px-1.5 py-0.5 rounded-md text-[10.5px] font-mono-tabular cursor-pointer whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-emerald-400 text-slate-950 font-bold shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <span className="hidden lg:inline">{preset.label}</span>
                  <span className="lg:hidden">{preset.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleAudioMuted}
            data-testid="hud-audio-toggle"
            aria-pressed={!audioMuted}
            aria-label={audioMuted ? 'Unmute wind audio' : 'Mute wind audio'}
            className={`hidden sm:inline-flex hud-btn items-center justify-center p-1.5 rounded-lg text-[11px] font-medium cursor-pointer shrink-0 ${
              audioMuted
                ? 'bg-white/6 text-slate-400 hover:bg-white/14 hover:text-slate-200'
                : 'bg-sky-500/20 text-sky-300 border border-sky-400/35 hover:bg-sky-500/30'
            }`}
            title="Toggle real-time pitch-shifted wind & vehicle engine audio"
          >
            {audioMuted ? (
              <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>

          {/* Collapsible Pilot Tools Drawer Toggle */}
          <button
            type="button"
            onClick={() => {
              setPilotToolsOpen((v) => !v);
              setHudSettingsOpen(false);
              setHudBookmarksOpen(false);
              setVehicleMenuOpen(false);
            }}
            data-testid="pilot-tools-toggle"
            aria-expanded={pilotToolsOpen}
            aria-label="Open Pilot Tools Drawer"
            className={`hud-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 border ${
              pilotToolsOpen
                ? 'bg-sky-500 border-sky-300 text-slate-950'
                : activePilotToolsCount > 0
                  ? 'bg-sky-500/18 border-sky-400/45 text-sky-200 hover:bg-sky-500/28'
                  : 'bg-white/8 border-white/12 text-slate-100 hover:bg-white/15'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Tools</span>
            {activePilotToolsCount > 0 && (
              <span
                className={`px-1 rounded text-[9.5px] font-mono-tabular ${
                  pilotToolsOpen ? 'bg-slate-950/20 text-slate-950' : 'bg-sky-400/25 text-sky-200'
                }`}
              >
                {activePilotToolsCount}
              </span>
            )}
          </button>

          {onPracticeRunwayLanding && isAircraft && (
            <button
              type="button"
              onClick={() => onPracticeRunwayLanding(ilsGuidance?.runwayIcao)}
              data-testid="hud-quick-final-btn"
              title="Position aircraft on 3° stabilized final approach to nearest runway"
              className="hidden lg:inline-flex hud-btn items-center gap-1 px-2 py-1 rounded-lg bg-cyan-500/18 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <PlaneLanding className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Fly Final</span>
            </button>
          )}
        </div>

        {/* Desktop Vehicle Switcher Tabs (all 7 vehicles) */}
        <div
          role="tablist"
          aria-label="Vehicle simulator mode"
          className="hidden md:flex hud-glass items-center gap-0.5 rounded-xl p-1 shrink-0 ml-auto pointer-events-auto"
        >
          {vehicleTabs.map(({ type, label, shortLabel, icon: Icon }) => {
            const active = vehicle.type === type;
            return (
              <button
                key={type}
                type="button"
                role="tab"
                data-testid={`hud-vehicle-tab-${type}`}
                aria-selected={active}
                title={label}
                onClick={() => onSwitchVehicleType(type)}
                className={`hud-btn inline-flex items-center gap-1 px-1.5 xl:px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-sky-500 text-slate-950 font-semibold shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline">{shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Mobile Compact Vehicle Dropdown Trigger */}
        <div className="relative md:hidden shrink-0 ml-auto pointer-events-auto">
          <button
            type="button"
            onClick={() => {
              setVehicleMenuOpen((v) => !v);
              setPilotToolsOpen(false);
            }}
            data-testid="mobile-vehicle-menu-btn"
            aria-expanded={vehicleMenuOpen}
            aria-label="Switch vehicle type"
            className="hud-btn hud-glass inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-sky-300 cursor-pointer whitespace-nowrap"
          >
            {(() => {
              const ActiveIcon = vehicleTabs.find((t) => t.type === vehicle.type)?.icon ?? Plane;
              return <ActiveIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
            })()}
            <span>{vehicleTabs.find((t) => t.type === vehicle.type)?.shortLabel ?? 'Plane'}</span>
          </button>
          {vehicleMenuOpen && (
            <div className="absolute top-10 right-0 w-44 hud-glass-elevated !bg-[#080d17]/98 rounded-xl p-1.5 z-50 space-y-0.5">
              {vehicleTabs.map(({ type, label, icon: Icon }) => {
                const active = vehicle.type === type;
                return (
                  <button
                    key={type}
                    type="button"
                    data-testid={`hud-vehicle-mobile-${type}`}
                    onClick={() => {
                      onSwitchVehicleType(type);
                      setVehicleMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                      active
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Pilot Tools Drawer */}
      <PilotToolsDrawer
        open={pilotToolsOpen}
        audioMuted={audioMuted}
        ambientEnabled={ambientEnabled}
        artificialHorizonEnabled={artificialHorizonEnabled}
        showTacticalRadar={showTacticalRadar}
        nvgActive={nvgActive}
        vrModeActive={vrModeActive}
        atcEnabled={atcEnabled}
        gyroStatus={gyroStatus}
        proficiency={proficiency}
        blackboxEvent={blackboxEvent}
        mpSessionCode={mpSessionCode}
        mpPlayerCount={mpPlayerCount}
        activeMission={activeMission}
        photoModeActive={photoModeActive}
        hudBookmarksOpen={hudBookmarksOpen}
        hudSettingsOpen={hudSettingsOpen}
        nearestRunwayIcao={ilsGuidance?.runwayIcao ?? null}
        lastTouchdown={lastTouchdown}
        onClose={() => setPilotToolsOpen(false)}
        onToggleAudioMuted={onToggleAudioMuted}
        onToggleAmbient={onToggleAmbient}
        onToggleArtificialHorizon={onToggleArtificialHorizon}
        onToggleRadar={() => setRadarOverride(!showTacticalRadar)}
        onToggleNvg={
          onUpdateEnvironment ? () => onUpdateEnvironment({ nvgMode: !nvgActive }) : undefined
        }
        onToggleVrMode={onToggleVrMode}
        onResetVrHead={onResetVrHead}
        onToggleAtc={onToggleAtc}
        onToggleGyroscope={onToggleGyroscope}
        onRecenterGyroscope={onRecenterGyroscope}
        onOpenSkills={onOpenSkills}
        onOpenBlackbox={onOpenBlackbox}
        onOpenManual={onOpenManual}
        onOpenMultiplayer={onOpenMultiplayer}
        onOpenMissions={onOpenMissions}
        onOpenFlightPlan={onOpenFlightPlan}
        onTogglePhotoMode={onTogglePhotoMode}
        onToggleBookmarks={
          onSaveBookmark && onRecallBookmark
            ? () => {
                setHudBookmarksOpen((v) => !v);
                setHudSettingsOpen(false);
              }
            : undefined
        }
        onToggleSettings={() => {
          setHudSettingsOpen((v) => !v);
          setHudBookmarksOpen(false);
        }}
        onPracticeRunwayLanding={
          onPracticeRunwayLanding && isAircraft
            ? (icao?: string, runwayEnd?: RunwayEnd, weatherPresetId?: ApproachWeatherPresetId) =>
                onPracticeRunwayLanding(icao ?? ilsGuidance?.runwayIcao, runwayEnd, weatherPresetId)
            : undefined
        }
        onWatchReplay={onWatchReplay}
        onImportChallenge={onImportChallenge}
        activeEmergency={activeEmergency}
        onTriggerEmergency={onTriggerEmergency}
        onClearEmergency={onClearEmergency}
        onCarrierApproach={onCarrierApproach}
        onCatapultLaunch={onCatapultLaunch}
        wingman={wingman}
        onToggleWingman={onToggleWingman}
        onSetWingmanFormation={onSetWingmanFormation}
        inputBindings={inputBindings}
        onChangeInputBindings={onChangeInputBindings}
        onResetInputBindings={onResetInputBindings}
      />

      {/* Interactive Runway Touchdown Scorecard Overlay */}
      {touchdownCardOpen && lastTouchdown && onDismissTouchdownCard && (
        <TouchdownScorecardCard
          scorecard={lastTouchdown}
          comparisonLandings={loadLandingLog()}
          canWatchReplay={canWatchLastReplay}
          onWatchReplay={
            onWatchReplay ? () => onWatchReplay(lastTouchdown.id) : undefined
          }
          onShareChallenge={onShareChallenge}
          onDismiss={onDismissTouchdownCard}
          onOpenBlackbox={() => {
            onDismissTouchdownCard();
            onOpenBlackbox();
          }}
          onFlyAnotherFinal={() => {
            onDismissTouchdownCard();
            onPracticeRunwayLanding?.(
              lastTouchdown.airportIcao ?? undefined,
              lastTouchdown.runwayEnd,
              lastTouchdown.weatherPresetId,
            );
          }}
        />
      )}

      {/* Fixed Quick GPS Bookmarks Popover */}
      {hudBookmarksOpen && onSaveBookmark && onRecallBookmark && (
        <div
          data-testid="hud-bookmarks-popover"
          className="hud-glass-elevated hud-enter-pop fixed top-[96px] 2xl:top-[56px] right-3 w-80 max-w-[calc(100vw-24px)] rounded-xl p-3 z-50 pointer-events-auto"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
              Quick GPS Bookmarks
            </span>
            <button
              type="button"
              onClick={() => setHudBookmarksOpen(false)}
              aria-label="Close pilot bookmarks"
              className="hud-btn p-1 rounded text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSaveBookmark(hudBookmarkName);
              setHudBookmarkName('');
            }}
            className="flex items-center gap-1.5 mb-2"
          >
            <input
              type="text"
              value={hudBookmarkName}
              onChange={(e) => setHudBookmarkName(e.target.value)}
              data-testid="hud-bookmark-name-input"
              placeholder="Save current GPS spot..."
              maxLength={48}
              className="flex-1 h-7 px-2 rounded-lg bg-white/8 border border-white/12 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              data-testid="hud-bookmark-save-btn"
              className="hud-btn h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px] cursor-pointer whitespace-nowrap"
            >
              Pin
            </button>
          </form>
          <div className="max-h-52 overflow-y-auto terra-scroll divide-y divide-white/8">
            {bookmarks.map((bm) => (
              <div key={bm.id} className="py-1.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onRecallBookmark(bm);
                    setHudBookmarksOpen(false);
                  }}
                  data-testid={`hud-bookmark-recall-${bm.id}`}
                  className="flex-1 text-left min-w-0 cursor-pointer hover:text-amber-300"
                >
                  <div className="text-[11px] font-medium text-slate-100 truncate">
                    {bm.name}
                  </div>
                  <div className="text-[10px] font-mono-tabular text-slate-400 truncate">
                    {bm.lat.toFixed(3)}°, {bm.lng.toFixed(3)}° · {bm.altitudeM}m
                  </div>
                </button>
                {onDeleteBookmark && (
                  <button
                    type="button"
                    onClick={() => onDeleteBookmark(bm.id)}
                    aria-label={`Delete ${bm.name}`}
                    className="p-1 text-slate-500 hover:text-rose-300 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fixed Pilot Simulator Settings Popover (HUD Color Theme, Variants, Liveries, 3D Layers, METAR, Controls) */}
      {hudSettingsOpen && (
        <div
          data-testid="hud-settings-popover"
          className="hud-glass-elevated hud-enter-pop fixed top-[96px] 2xl:top-[56px] right-3 w-[340px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-110px)] overflow-y-auto terra-scroll rounded-2xl p-3.5 z-50 pointer-events-auto space-y-3"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              <span>Simulator Settings &amp; Theme</span>
            </span>
            <button
              type="button"
              onClick={() => setHudSettingsOpen(false)}
              aria-label="Close simulator settings"
              className="hud-btn p-1 rounded text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* HUD Color Theme Selector */}
          {onChangeHudTheme && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400">
                HUD Color Theme
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {HUD_THEME_LIST.map((theme) => {
                  const active = hudTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => onChangeHudTheme(theme.id)}
                      data-testid={`hud-theme-${theme.id}`}
                      aria-pressed={active}
                      className={`hud-btn flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer text-left ${
                        active
                          ? 'bg-white/16 border-white/45 text-white font-semibold'
                          : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-white/40"
                        style={{ backgroundColor: theme.swatchHex }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{theme.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Vehicle Class Variants & Livery Swatches */}
          {(onSelectVariant || onSelectLivery) && (
            <div className="space-y-1.5 pt-1 border-t border-white/10">
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400">
                Aircraft / Vehicle Variant &amp; Livery
              </div>
              {onSelectVariant && (
                <div className="flex flex-wrap gap-1">
                  {variantChoices.map((spec) => {
                    const active = (vehicle.variantId ?? 'standard') === spec.id;
                    return (
                      <button
                        key={spec.id}
                        type="button"
                        onClick={() => onSelectVariant(spec.id)}
                        data-testid={`hud-variant-${spec.id}`}
                        title={spec.summary}
                        className={`hud-btn px-2 py-1 rounded-lg text-[10.5px] border cursor-pointer ${
                          active
                            ? 'bg-sky-500 text-slate-950 border-sky-300 font-semibold'
                            : 'bg-white/6 border-white/10 text-slate-200 hover:bg-white/12'
                        }`}
                      >
                        {spec.label}
                      </button>
                    );
                  })}
                </div>
              )}
              {onSelectLivery && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-[10px] text-slate-400">Paint:</span>
                  {LIVERY_SWATCHES.map((sw) => {
                    const active = (vehicle.liveryColor ?? vehicle.color) === sw.hex;
                    return (
                      <button
                        key={sw.id}
                        type="button"
                        onClick={() => onSelectLivery(sw.hex)}
                        aria-label={`Paint livery ${sw.label}`}
                        title={sw.label}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
                          active ? 'border-white scale-110' : 'border-white/25 hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    );
                  })}
                </div>
              )}
              {onSelectPaintFinish && (
                <div className="space-y-1 pt-1">
                  <div className="text-[10px] text-slate-400">Finish Coat (Zero-Texture PBR):</div>
                  <div className="grid grid-cols-5 gap-1">
                    {PAINT_FINISH_PRESETS.map((preset) => {
                      const active = (vehicle.paintFinish ?? 'gloss') === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onSelectPaintFinish(preset.id)}
                          data-testid={`hud-paint-finish-${preset.id}`}
                          aria-pressed={active}
                          className={`hud-btn px-1 py-1 rounded-md text-[10px] border cursor-pointer transition-colors ${
                            active
                              ? 'bg-sky-500 text-slate-950 border-sky-300 font-semibold'
                              : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3D Environmental & Lighting Layers */}
          {onUpdateEnvironment && (
            <div className="space-y-1.5 pt-1 border-t border-white/10">
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400">
                3D Atmosphere &amp; Visuals
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEnvironment({
                      windParticlesEnabled: environment.windParticlesEnabled === false,
                    })
                  }
                  data-testid="hud-toggle-wind-particles"
                  className={`hud-btn flex items-center gap-1.5 px-2 py-1.5 rounded-lg border cursor-pointer ${
                    environment.windParticlesEnabled !== false
                      ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200 font-medium'
                      : 'bg-white/6 border-white/10 text-slate-300'
                  }`}
                >
                  <Wind className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>3D Wind Flow</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEnvironment({
                      volumetricCloudsEnabled: environment.volumetricCloudsEnabled === false,
                    })
                  }
                  className={`hud-btn flex items-center gap-1.5 px-2 py-1.5 rounded-lg border cursor-pointer ${
                    environment.volumetricCloudsEnabled !== false
                      ? 'bg-sky-500/20 border-sky-400/45 text-sky-200 font-medium'
                      : 'bg-white/6 border-white/10 text-slate-300'
                  }`}
                >
                  <span>3D Clouds</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEnvironment({
                      contrailsEnabled: environment.contrailsEnabled === false,
                    })
                  }
                  className={`hud-btn flex items-center gap-1.5 px-2 py-1.5 rounded-lg border cursor-pointer ${
                    environment.contrailsEnabled !== false
                      ? 'bg-indigo-500/20 border-indigo-400/45 text-indigo-200 font-medium'
                      : 'bg-white/6 border-white/10 text-slate-300'
                  }`}
                >
                  <span>Contrails / Wake</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEnvironment({
                      searchlightEnabled: !environment.searchlightEnabled,
                    })
                  }
                  className={`hud-btn flex items-center gap-1.5 px-2 py-1.5 rounded-lg border cursor-pointer ${
                    environment.searchlightEnabled
                      ? 'bg-amber-500/22 border-amber-400/50 text-amber-200 font-medium'
                      : 'bg-white/6 border-white/10 text-slate-300'
                  }`}
                >
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Searchlight (L)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEnvironment({
                      nvgMode: !nvgActive,
                    })
                  }
                  data-testid="hud-settings-nvg-toggle"
                  aria-pressed={nvgActive}
                  className={`col-span-2 hud-btn flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                    nvgActive
                      ? 'bg-emerald-500/24 border-emerald-400/65 text-emerald-200 font-semibold'
                      : 'bg-white/6 border-white/10 text-slate-300'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Glasses className="w-3.5 h-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                    <span>NVG Night-Vision EFIS (N)</span>
                  </span>
                  <span className="text-[10px] font-mono-tabular">
                    {nvgActive ? 'ACTIVE' : 'OFF'}
                  </span>
                </button>
              </div>
              {environment.windParticlesEnabled !== false && (
                <div className="pt-1.5 space-y-1.5 border-t border-white/10">
                  <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-300">
                    <span>Wind Stratum</span>
                    <span className="text-cyan-300">
                      {
                        resolveWindAltitudeBandSpec(
                          environment.windAltitudeLayer,
                          0,
                          vehicle.altitudeM,
                          true,
                        ).altitudeBandText
                      }
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 text-[10px]">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'low', label: 'Low' },
                        { id: 'mid', label: 'Mid' },
                        { id: 'jetstream', label: 'Jet' },
                      ] as Array<{ id: WindAltitudeLayer; label: string }>
                    ).map((opt) => {
                      const active = (environment.windAltitudeLayer ?? 'all') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`hud-wind-layer-${opt.id}`}
                          onClick={() => onUpdateEnvironment({ windAltitudeLayer: opt.id })}
                          className={`py-1 rounded-md border font-mono-tabular cursor-pointer ${
                            active
                              ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200 font-semibold'
                              : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-300">
                    <span>Turbulence Shear</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateEnvironment({
                          turbulenceOverride: null,
                          windSpeedOverrideKnots: null,
                        })
                      }
                      className="text-sky-300 hover:text-sky-200 cursor-pointer"
                    >
                      {environment.turbulenceOverride != null
                        ? `${Math.round(environment.turbulenceOverride * 100)}% (Auto)`
                        : 'Auto'}
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    aria-label="Pilot turbulence shear vector intensity"
                    value={Math.round(
                      (environment.turbulenceOverride ?? vehicle.turbulenceIntensity) * 100,
                    )}
                    onChange={(e) =>
                      onUpdateEnvironment({ turbulenceOverride: Number(e.target.value) / 100 })
                    }
                    className="w-full accent-cyan-400 cursor-pointer h-1.5"
                  />
                </div>
              )}
            </div>
          )}

          {/* Live METAR Weather Sync */}
          {onSyncLiveMetar && (
            <div className="space-y-1.5 pt-1 border-t border-white/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400">
                  Live Aviation METAR
                </span>
                <button
                  type="button"
                  onClick={onSyncLiveMetar}
                  disabled={syncingMetar}
                  data-testid="hud-sync-metar-btn"
                  className="hud-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/32 border border-sky-400/45 text-sky-200 text-[10.5px] font-medium cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${syncingMetar ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{syncingMetar ? 'Syncing…' : 'Sync METAR'}</span>
                </button>
              </div>
              {liveMetar && (
                <div className="rounded-lg bg-slate-950/75 border border-white/10 px-2.5 py-1.5 text-[10px] font-mono-tabular text-emerald-300">
                  {liveMetar.rawMetar}
                </div>
              )}
            </div>
          )}

          {/* Voice Comms (Web Speech TTS) */}
          {onToggleTts && (
            <div className="space-y-1.5 pt-1 border-t border-white/10">
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400">
                ATC &amp; Co-Pilot Voice Comms
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleTts}
                  data-testid="hud-tts-toggle"
                  aria-pressed={ttsEnabled}
                  className={`hud-btn flex-1 px-2 py-1.5 rounded-lg border text-[11px] inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    ttsEnabled
                      ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200 font-semibold'
                      : 'bg-white/6 border-white/10 text-slate-300'
                  }`}
                >
                  <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{ttsEnabled ? 'Speech TTS: ON' : 'Speech TTS: OFF'}</span>
                </button>
                {onTestVoice && (
                  <button
                    type="button"
                    onClick={onTestVoice}
                    data-testid="hud-tts-test-btn"
                    className="hud-btn px-2.5 py-1.5 rounded-lg border border-sky-400/40 bg-sky-500/18 hover:bg-sky-500/30 text-sky-200 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                    title="Trigger a live ATC / Co-Pilot voice synthesis sample"
                  >
                    Test Voice
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Touch Controls, Gamepad & Adaptive FPS Quality */}
          <div className="space-y-1.5 pt-1 border-t border-white/10">
            <div className="flex items-center justify-between text-[10.5px]">
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <Gamepad2 className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                <span>{gamepadConnected ? `HOTAS: ${gamepadName ?? 'Connected'}` : 'Gamepad / HOTAS Ready'}</span>
              </span>
              {gamepadConnected && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9.5px] font-mono-tabular">
                  ACTIVE
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {onToggleTouchControls && (
                <button
                  type="button"
                  onClick={onToggleTouchControls}
                  data-testid="hud-touch-yoke-toggle"
                  className={`hud-btn flex-1 px-2 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                    touchControlsEnabled
                      ? 'bg-sky-500/25 border-sky-400/50 text-sky-200 font-semibold'
                      : 'bg-white/6 border-white/10 text-slate-300'
                  }`}
                >
                  {touchControlsEnabled ? 'Touch Yoke: ON' : 'Touch Twin-Stick'}
                </button>
              )}
              {adaptiveQuality && onToggleAdaptiveQuality && (
                <button
                  type="button"
                  onClick={onToggleAdaptiveQuality}
                  className={`hud-btn flex-1 px-2 py-1.5 rounded-lg border text-[10.5px] font-mono-tabular cursor-pointer ${
                    adaptiveQuality.enabled
                      ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                      : 'bg-white/6 border-white/10 text-slate-300'
                  }`}
                >
                  {adaptiveQuality.tierLabel} · {adaptiveQuality.currentFps} FPS
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Non-blocking Gyroscope Status Notice (when sensor unavailable or calibrated) */}
      {gyroNotice && (
        <div
          data-testid="hud-gyro-notice"
          className="mx-auto mt-1.5 px-3 py-1 rounded-md bg-[#0c1118]/92 border border-white/14 text-[11px] text-slate-200 pointer-events-none"
        >
          {gyroNotice}
        </div>
      )}

      {/* Center Instrument & Overlay Stage (anchored cleanly below Top Bar so overlays never intercept top controls) */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {(showTacticalRadar || activeMission || (ilsGuidance && !isShowcaseView)) && (
          <div className="absolute top-1.5 left-2.5 right-2.5 xl:left-3 xl:right-3 z-25 flex items-start justify-between gap-2 pointer-events-none">
            {/* Top-Left Tactical Minimap Radar */}
            <div className="hidden sm:block pointer-events-none">
              {showTacticalRadar && (
                <PilotTacticalRadar
                  vehicle={vehicle}
                  vehicles={vehicles}
                  remotePlayers={remotePlayers}
                  missiles={missiles}
                  waypoints={waypoints}
                  tacticalAnalysis={tacticalAnalysis}
                  hudTheme={hudTheme}
                  nvgMode={nvgActive}
                  tcasAlert={tcasAlert}
                  onHide={() => setRadarOverride(false)}
                />
              )}
            </div>

            {/* Top-Right Compact Mission Gate & Dual-Altitude Approach / Descent Director */}
            {(activeMission || ((approachGuidance || ilsGuidance) && !isShowcaseView)) && (
              <div className="ml-auto mt-[46px] sm:mt-0 flex flex-col items-end gap-1.5 pointer-events-auto max-w-[225px] sm:max-w-[278px]">
                {activeMission && (
                  <div
                    data-testid="hud-mission-banner"
                    className="hud-glass-elevated rounded-xl px-3 py-2 border border-amber-400/45 text-[11px] font-mono-tabular w-full"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-amber-300 inline-flex items-center gap-1 truncate">
                        <Flag className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{activeMission.mission.title}</span>
                      </span>
                      <span className="text-slate-200 shrink-0">{activeMission.elapsedSec.toFixed(1)}s</span>
                    </div>
                    {activeMission.completed ? (
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="text-emerald-300 font-semibold">
                          COMPLETE (+{activeMission.mission.rewardXp} XP)
                        </span>
                        {onOpenLatestDebrief && (
                          <button
                            type="button"
                            data-testid="hud-open-debrief-btn"
                            onClick={onOpenLatestDebrief}
                            className="px-2 py-0.5 rounded bg-amber-400/20 border border-amber-300/40 text-amber-200 hover:bg-amber-400/30 font-semibold text-[10px] cursor-pointer shrink-0"
                          >
                            {latestDebriefGrade ? `Rank ${latestDebriefGrade} · Debrief` : 'Debrief'}
                          </button>
                        )}
                      </div>
                    ) : activeGate ? (
                      <div className="mt-1 space-y-1">
                        <div className="flex items-center justify-between text-[10px] text-slate-300">
                          <span className="truncate">
                            Gate {activeMission.currentIndex + 1}/{activeMission.mission.checkpoints.length}:{' '}
                            {activeGate.label}
                          </span>
                          <span className="text-sky-300 shrink-0 ml-1">
                            {missionDistanceM >= 1000
                              ? `${(missionDistanceM / 1000).toFixed(1)}km`
                              : `${missionDistanceM}m`}
                          </span>
                        </div>
                        {activeGate.kind === 'cargo-drop' && !activeMission.cargoDropped && onCargoDrop && (
                          <button
                            type="button"
                            onClick={onCargoDrop}
                            data-testid="hud-cargo-drop-btn"
                            className="hud-btn w-full py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[10.5px] inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <PackageOpen className="w-3 h-3" aria-hidden="true" />
                            <span>Release Supply Drop</span>
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                )}

                {(approachGuidance || ilsGuidance) && !isShowcaseView && (
                  <div
                    data-testid="hud-ils-indicator"
                    className={`hud-glass rounded-xl px-2.5 py-2 border border-cyan-400/35 text-[10px] font-mono-tabular w-full space-y-1 ${
                      hudDensity === 'full' ? '' : 'hidden sm:block'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-cyan-300 font-semibold truncate">
                        {approachGuidance
                          ? `${approachGuidance.mode === 'low-alt-tactical' ? 'TAC 6°' : 'ILS 3°'} · ${approachGuidance.targetLabel}`
                          : `ILS ${ilsGuidance!.runwayIcao} · RWY ${String(ilsGuidance!.runwayHeadingDeg).padStart(3, '0')}°`}
                      </span>
                      <span className="text-slate-200 shrink-0">
                        {(approachGuidance?.distanceKm ?? ilsGuidance!.distanceKm)} km
                      </span>
                    </div>

                    {approachGuidance && (
                      <div className="flex items-center justify-between gap-2 text-[9.5px] text-slate-300">
                        <span className="truncate">
                          REQ VS {approachGuidance.targetVerticalSpeedFpm} FPM · TOD {approachGuidance.todDistanceKm}km
                        </span>
                        <span className="text-sky-300 shrink-0">
                          TGT {approachGuidance.targetApproachSpeedKt}KT
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      {(() => {
                        const loc = approachGuidance?.localizerDots ?? ilsGuidance!.localizerDots;
                        const gs = approachGuidance?.glideSlopeDots ?? ilsGuidance!.glideSlopeDots;
                        const onPath = approachGuidance?.onGlidePath ?? ilsGuidance!.onGlidePath;
                        const papi = approachGuidance?.papiLights ?? ilsGuidance!.papiLights;
                        return (
                          <>
                            <span className={onPath ? 'text-emerald-300 font-semibold' : 'text-amber-300'}>
                              LOC {loc >= 0 ? '+' : ''}
                              {loc.toFixed(1)} · GS {gs >= 0 ? '+' : ''}
                              {gs.toFixed(1)}
                            </span>
                            <div className="flex items-center gap-1" title="4-Light PAPI Approach Slope">
                              {papi.map((color, idx) => (
                                <span
                                  key={idx}
                                  className={`w-2 h-2 rounded-full border border-white/25 ${
                                    color === 'white'
                                      ? 'bg-slate-100 shadow-[0_0_5px_#fff]'
                                      : 'bg-rose-500 shadow-[0_0_5px_#f43f5e]'
                                  }`}
                                />
                              ))}
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    {approachGuidance && (
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                        <span className="text-[9.5px] font-semibold text-slate-200 truncate">
                          {approachGuidance.phaseCue}
                        </span>
                        {onUpdateEnvironment && (
                          <div className="inline-flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onUpdateEnvironment({ approachMode: 'high-alt-ils' })}
                              data-testid="hud-approach-high"
                              aria-pressed={approachGuidance.mode === 'high-alt-ils'}
                              className={`px-1.5 py-0.5 rounded text-[9px] cursor-pointer transition-colors ${
                                approachGuidance.mode === 'high-alt-ils'
                                  ? 'bg-sky-500 text-slate-950 font-bold'
                                  : 'bg-white/8 text-slate-300 hover:bg-white/15'
                              }`}
                            >
                              HIGH 3°
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateEnvironment({ approachMode: 'low-alt-tactical' })}
                              data-testid="hud-approach-low"
                              aria-pressed={approachGuidance.mode === 'low-alt-tactical'}
                              className={`px-1.5 py-0.5 rounded text-[9px] cursor-pointer transition-colors ${
                                approachGuidance.mode === 'low-alt-tactical'
                                  ? 'bg-emerald-400 text-slate-950 font-bold'
                                  : 'bg-white/8 text-slate-300 hover:bg-white/15'
                              }`}
                            >
                              LOW 6°
                            </button>
                            {onPracticeRunwayLanding && (
                              <button
                                type="button"
                                onClick={() => onPracticeRunwayLanding(ilsGuidance?.runwayIcao)}
                                data-testid="hud-ils-fly-final-btn"
                                className="px-1.5 py-0.5 rounded bg-cyan-500/25 hover:bg-cyan-500/40 border border-cyan-400/50 text-cyan-200 text-[9px] font-semibold cursor-pointer"
                              >
                                Final
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

      {/* Central Vector Instrument HUD (with subtle roll/pitch inertia tilt) */}
      <div
        data-testid="hud-tilt-layer"
        style={{
          transform: `rotate(${hudTiltDeg.toFixed(2)}deg) translateY(${hudPitchPx.toFixed(1)}px)`,
          transition: 'transform 90ms ease-out',
        }}
        className={`relative flex-1 min-h-0 flex items-center justify-center overflow-hidden px-4 ${
          nvgActive ? 'nvg-efis-active' : ''
        }`}
      >
        {/* Top Compass Heading Tape with CSS Transition Springs & Glowing Neon Status Indicator */}
        <div
          data-testid="hud-compass-tape"
          data-neon-tone={compassNeon.tone}
          className="hud-enter-top hud-stagger-1 absolute top-1.5 sm:top-2 left-1/2 -translate-x-1/2 w-[270px] sm:w-[436px] flex flex-col items-center pointer-events-none select-none"
        >
          <div
            className="hud-spring-bezel w-full h-[46px] sm:h-[52px] overflow-hidden rounded-xl border bg-[#060b14]/65"
            style={{
              borderColor: compassNeon.glowRgba.replace(/0\.[0-9]+\)/, '0.34)'),
              boxShadow: `0 0 18px ${compassNeon.glowRgba.replace(/0\.[0-9]+\)/, '0.14)')}`,
            }}
          >
            <svg
              viewBox="-210 0 420 56"
              className="w-full h-full drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
              aria-label={`Heading ${headingRounded} degrees`}
            >
              <defs>
                <clipPath id="hud-compass-ribbon-clip">
                  <rect x="-198" y="0" width="396" height="33" />
                </clipPath>
              </defs>
              <line
                x1="-195"
                y1="30"
                x2="195"
                y2="30"
                stroke={palette.stroke}
                strokeWidth="1.4"
                opacity="0.85"
              />
              <g clipPath="url(#hud-compass-ribbon-clip)">
                <g
                  className="hud-spring-tape"
                  style={{
                    transform: `translate3d(${(-unwrappedHeadingDeg * compassPxPerDeg).toFixed(2)}px, 0, 0)`,
                  }}
                >
                  {headingTicks.map((t) => (
                    <g key={t.deg} transform={`translate(${t.worldPx}, 0)`}>
                      <line
                        x1="0"
                        y1={t.major ? 22 : 26}
                        x2="0"
                        y2="30"
                        stroke={palette.stroke}
                        strokeWidth={t.major ? '1.6' : '1'}
                      />
                      {t.label && (
                        <text
                          x="0"
                          y="16"
                          textAnchor="middle"
                          fill={palette.stroke}
                          fontSize="11"
                          fontFamily="JetBrains Mono, monospace"
                          fontWeight="600"
                        >
                          {t.label}
                        </text>
                      )}
                    </g>
                  ))}
                </g>
              </g>
              {/* Autopilot Heading Bug with smooth CSS transition spring */}
              {apHeadingBugOffsetPx !== null && (
                <g
                  className="hud-spring-needle"
                  style={{
                    transform: `translate3d(${apHeadingBugOffsetPx.toFixed(2)}px, 0, 0)`,
                  }}
                >
                  <path
                    d="M -6,23 L -2,23 L 0,27 L 2,23 L 6,23 L 6,30 L -6,30 Z"
                    fill="none"
                    stroke="#34d399"
                    strokeWidth="1.4"
                  />
                </g>
              )}
              <polygon points="0,33 -5,40 5,40" fill={palette.stroke} />
              <rect
                x="-24"
                y="40"
                width="48"
                height="15"
                rx="2"
                fill="rgba(9,13,20,0.9)"
                stroke={palette.stroke}
                strokeWidth="1.2"
              />
              <text
                x="0"
                y="51"
                textAnchor="middle"
                fill={palette.stroke}
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
              >
                {String(headingRounded).padStart(3, '0')}°
              </text>
            </svg>
          </div>

          {/* Glowing Neon Compass Status Indicator */}
          <div
            data-testid="hud-compass-neon-status"
            data-neon-tone={compassNeon.tone}
            style={
              {
                '--hud-neon-color': compassNeon.accentHex,
                '--hud-neon-glow': compassNeon.glowRgba,
              } as CSSProperties
            }
            className={`hud-neon-indicator ${
              compassNeon.pulsing ? 'hud-neon-indicator--pulse' : ''
            } mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full`}
          >
            <span className="hud-neon-dot w-1.5 h-1.5 rounded-full shrink-0" aria-hidden="true" />
            <span
              className="text-[9px] font-mono-tabular font-bold tracking-wider uppercase leading-none whitespace-nowrap"
              style={{ color: compassNeon.accentHex }}
            >
              {compassNeon.label}
              {vehicle.autopilot?.enabled && vehicle.autopilot.hdgHoldDeg !== null
                ? ` ${String(Math.round(vehicle.autopilot.hdgHoldDeg) % 360).padStart(3, '0')}°`
                : ''}
            </span>
          </div>
        </div>

        {/* Terrain Impact Crash Recovery Overlay */}
        {vehicle.crashed && (
          <div
            data-testid="hud-crash-overlay"
            className="hud-glass-elevated hud-enter-pop bg-[#090e1a]/92 border-rose-500/65 rounded-2xl px-6 py-5 max-w-md w-[90vw] pointer-events-auto text-center shadow-[0_0_52px_rgba(244,63,94,0.42)] absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-40"
          >
            <div className="mx-auto w-11 h-11 rounded-xl bg-rose-500/20 border border-rose-400/50 flex items-center justify-center mb-3">
              <AlertTriangle className="w-6 h-6 text-rose-400 animate-pulse" aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold tracking-wide text-white">
              TERRAIN IMPACT CRASH
            </h2>
            <p className="text-xs font-mono-tabular text-rose-200 mt-1">
              {vehicle.crashReason ?? 'High-energy ground collision recorded'}
            </p>
            <p className="text-[11px] text-slate-300 mt-2">
              Ground Elev {Math.round(vehicle.altitudeM)}m MSL · Impact Load {vehicle.gForce.toFixed(1)}G · Blackbox Saved
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {onRecoverCrashedVehicle && (
                <button
                  type="button"
                  onClick={onRecoverCrashedVehicle}
                  data-testid="hud-recover-btn"
                  className="hud-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer shadow-lg"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Recover Aircraft (R)</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenBlackbox}
                className="hud-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-slate-100 font-medium text-xs cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                <span>Inspect Blackbox</span>
              </button>
            </div>
          </div>
        )}

        {/* Active Hazard / Master Caution Strip (Consolidated in Minimal/Tactical, Expanded in Full) */}
        {!vehicle.crashed && consolidatedAlerts.totalCount > 0 && (
          <div
            data-testid="hud-alert-strip"
            className={`hud-alert-strip absolute left-1/2 -translate-x-1/2 z-15 pointer-events-auto flex flex-col items-center gap-1.5 max-w-[68vw] sm:max-w-[78vw] ${
              activeMission || ((approachGuidance || ilsGuidance) && !isShowcaseView)
                ? 'top-[182px] sm:top-[84px]'
                : 'top-[68px] sm:top-[84px]'
            }`}
          >
            {densityConfig.consolidateAlerts ? (
              <>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {hasMissileOrRwr && (
                    <div
                      data-testid="hud-missile-alert"
                      className={`inline-flex items-center gap-2 px-3 py-1 rounded-lg border text-xs font-mono-tabular font-bold shadow-lg ${
                        trackingMissiles.length > 0
                          ? 'bg-rose-600/95 border-rose-200 text-white windshear-alert-pulse'
                          : 'bg-amber-950/94 border-amber-400 text-amber-200 animate-pulse'
                      }`}
                    >
                      <Crosshair className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {trackingMissiles.length > 0
                          ? `MISSILE LAUNCH · ${trackingMissiles.length} SAM (${closestMissileKm?.toFixed(1)} KM)`
                          : `RWR SAM LOCK ${Math.round((vehicle.rwrLockPct ?? 0) * 100)}%`}
                      </span>
                      {onDeployFlares && (
                        <button
                          type="button"
                          onClick={onDeployFlares}
                          data-testid="hud-flare-btn"
                          className="hud-btn px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10.5px] font-extrabold cursor-pointer whitespace-nowrap"
                        >
                          FLARES ({vehicle.flaresRemaining ?? 0}) [X]
                        </button>
                      )}
                    </div>
                  )}

                  {consolidatedAlerts.criticalAlerts
                    .filter((a) => a.id !== 'missile')
                    .map((alert) => (
                      <div
                        key={alert.id}
                        data-testid={`hud-critical-${alert.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-600/95 border border-rose-200/85 text-xs font-mono-tabular font-bold text-white animate-pulse shadow-lg"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{alert.label}</span>
                      </div>
                    ))}

                  {consolidatedAlerts.cautionAlerts.length > 0 && (
                    <button
                      type="button"
                      data-testid="hud-master-caution"
                      aria-expanded={masterCautionExpanded}
                      onClick={() => setMasterCautionExpanded((v) => !v)}
                      className={`hud-btn inline-flex items-center gap-1.5 max-w-[calc(100vw-24px)] px-2.5 sm:px-3 py-1 rounded-lg border text-[10px] sm:text-[11px] font-mono-tabular font-semibold cursor-pointer shadow-md ${
                        consolidatedAlerts.highestNonCriticalSeverity === 'caution'
                          ? 'bg-amber-950/94 border-amber-400/75 text-amber-200 hover:bg-amber-900/95'
                          : 'bg-[#090d14]/90 border-sky-400/50 text-sky-200 hover:bg-slate-900'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{consolidatedAlerts.headlineLabel}</span>
                      <span className="text-[9.5px] opacity-75 shrink-0">
                        {masterCautionExpanded ? '▲' : '▼'}
                      </span>
                    </button>
                  )}

                  {needsService && (
                    <button
                      type="button"
                      onClick={onRefuelVehicle}
                      data-testid="hud-refuel-btn"
                      className="hud-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-semibold cursor-pointer shadow-md"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>{isGround ? 'Recharge' : 'Refuel / Cool'}</span>
                    </button>
                  )}
                  {needsRepair && onRepairVehicle && (
                    <button
                      type="button"
                      onClick={onRepairVehicle}
                      data-testid="hud-repair-btn"
                      className="hud-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold cursor-pointer shadow-md"
                    >
                      <Wrench className="w-3 h-3" aria-hidden="true" />
                      <span>Repair ({Math.round(damagePct)}%)</span>
                    </button>
                  )}
                </div>

                {masterCautionExpanded && consolidatedAlerts.cautionAlerts.length > 0 && (
                  <div
                    data-testid="hud-master-caution-drawer"
                    className="hud-glass-elevated rounded-xl px-3 py-2 border border-amber-400/45 flex flex-col gap-1 text-[11px] font-mono-tabular min-w-[230px]"
                  >
                    {consolidatedAlerts.cautionAlerts.map((c) => (
                      <div
                        key={c.id}
                        className={`flex items-center gap-1.5 ${
                          c.severity === 'caution' ? 'text-amber-200' : 'text-sky-200'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{c.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
            {hasMissileOrRwr && (
              <div
                data-testid="hud-missile-alert"
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-lg border text-xs font-mono-tabular font-bold shadow-lg ${
                  trackingMissiles.length > 0
                    ? 'bg-rose-600/95 border-rose-200 text-white windshear-alert-pulse'
                    : 'bg-amber-950/94 border-amber-400 text-amber-200 animate-pulse'
                }`}
              >
                <Crosshair className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {trackingMissiles.length > 0
                    ? `MISSILE LAUNCH · ${trackingMissiles.length} SAM (${closestMissileKm?.toFixed(1)} KM)`
                    : `RWR SAM LOCK ${Math.round((vehicle.rwrLockPct ?? 0) * 100)}%`}
                </span>
                {onDeployFlares && (
                  <button
                    type="button"
                    onClick={onDeployFlares}
                    data-testid="hud-flare-btn"
                    className="hud-btn px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10.5px] font-extrabold cursor-pointer whitespace-nowrap"
                    title="Release Chaff & IR Decoy Flares (X)"
                  >
                    FLARES ({vehicle.flaresRemaining ?? 0}) [X]
                  </button>
                )}
              </div>
            )}
            {hasWindshearAlert && (
              <div
                data-testid="hud-windshear-alert"
                data-windshear-alert={vehicle.windshearAlert ?? 'windshear'}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-mono-tabular font-bold shadow-lg ${
                  vehicle.microburstActive || vehicle.windshearAlert === 'microburst'
                    ? 'bg-rose-600/95 border-amber-200 text-white windshear-alert-pulse'
                    : 'bg-amber-950/94 border-amber-400 text-amber-200'
                }`}
              >
                <Wind className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {vehicle.microburstActive || vehicle.windshearAlert === 'microburst'
                    ? `MICROBURST — MAX THRUST · GO AROUND (${vehicle.downdraftFpm} FPM)`
                    : `WINDSHEAR ALERT — STRONG SHEAR (${vehicle.downdraftFpm} FPM)`}
                </span>
              </div>
            )}
            {tcasAlert && (
              <div
                data-testid="hud-tcas-alert"
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg border text-[10px] sm:text-xs font-mono-tabular font-bold shadow-lg ${
                  tcasAlert.level === 'RA_CLIMB' || tcasAlert.level === 'RA_DESCEND'
                    ? 'bg-rose-600/95 border-rose-200 text-white animate-pulse'
                    : 'bg-amber-950/94 border-amber-400 text-amber-200'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{tcasAlert.message}</span>
              </div>
            )}
            {vehicle.terrainPullUp && (
              <div
                data-testid="hud-pullup-warning"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-600/95 border border-rose-200/80 text-xs font-mono-tabular font-bold text-white animate-pulse shadow-lg"
              >
                <AlertTriangle className="w-4 h-4 text-white" aria-hidden="true" />
                <span>PULL UP — TERRAIN PROXIMITY</span>
              </div>
            )}
            {(vehicle.stallWarning || vehicle.isStalling) &&
              (vehicle.type === 'aeroplane' || vehicle.type === 'fighter') && (
              <div
                data-testid="hud-stall-warning"
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-mono-tabular font-bold animate-pulse shadow-lg ${
                  vehicle.isStalling
                    ? 'bg-rose-600/95 border-rose-200 text-white'
                    : 'bg-rose-950/94 border-rose-400 text-rose-100'
                }`}
              >
                <AlertTriangle className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
                <span>
                  STALL · {vehicle.isStalling ? 'NOSE DOWN' : 'LOW AIRSPEED'} (AoA{' '}
                  {vehicle.aoaDeg.toFixed(1)}°)
                </span>
              </div>
            )}
            {showGeofence && vehicle.geofenceZoneName && (
              <div
                data-testid="hud-geofence-alert"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono-tabular font-semibold ${
                  vehicle.geofenceBreach
                    ? 'bg-rose-950/94 border-rose-400 text-rose-100 animate-pulse'
                    : 'bg-amber-950/94 border-amber-400/70 text-amber-200'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                <span>
                  {vehicle.geofenceBreach ? 'RESTRICTED ZONE BREACH' : 'AIRSPACE PROXIMITY'}:{' '}
                  {vehicle.geofenceZoneName} (
                  {vehicle.geofenceClassification === 'verified-airspace'
                    ? 'Verified Airspace'
                    : 'Simulation Zone'}
                  )
                </span>
              </div>
            )}
            {vehicle.engineFailed && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-950/94 border border-rose-400/70 text-[11px] font-mono-tabular font-semibold text-rose-200 animate-pulse">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                <span>ENGINE CUT — SERVICE REQUIRED</span>
              </div>
            )}
            {lowFuel && (
              <div
                data-testid="hud-low-fuel-alert"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-950/94 border border-rose-400/70 text-[11px] font-mono-tabular font-semibold text-rose-200 animate-pulse"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                <span>
                  LOW {isGround ? 'BATTERY' : 'FUEL'} ({vehicle.fuelPct.toFixed(1)}%)
                </span>
              </div>
            )}
            {(engineOverheat || engineTempWarning) && !vehicle.engineFailed && (
              <div
                data-testid="hud-overheat-alert"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-950/94 border border-amber-400/70 text-[11px] font-mono-tabular font-semibold text-amber-200"
              >
                <Flame className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>
                  ENGINE WARNING ({engineLoadPct}% · {Math.round(vehicle.engineTempC)}°C)
                </span>
              </div>
            )}
            {showIcing && (
              <div
                data-testid="hud-icing-alert"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-950/94 border border-cyan-300/70 text-[11px] font-mono-tabular font-semibold text-cyan-200 shadow-[0_0_16px_rgba(165,243,252,0.22)]"
              >
                <Snowflake className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                <span>
                  AIRFRAME ICING ({Math.round(vehicle.icingLevel * 100)}% · SENS{' '}
                  {Math.round(vehicle.sensorEffectiveness * 100)}%)
                </span>
              </div>
            )}
            {vehicle.ifrRestricted && (
              <div
                data-testid="hud-ifr-alert"
                className="hud-glass inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border-sky-400/55 text-[11px] font-mono-tabular font-semibold text-sky-200"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                <span>IFR INSTRUMENTS ONLY</span>
              </div>
            )}
            {vehicle.downdraftFpm < -250 && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-950/94 border border-amber-400/55 text-[11px] font-mono-tabular font-semibold text-amber-200">
                <Wind className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                <span>DOWNDRAFT {vehicle.downdraftFpm} FPM</span>
              </div>
            )}
            {Math.abs(vehicle.gustCrosswindKnots) >= 12 && (
              <div className="hud-glass inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono-tabular text-slate-200">
                <Wind className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                <span>
                  X-WIND {vehicle.gustCrosswindKnots >= 0 ? '+' : ''}
                  {Math.round(vehicle.gustCrosswindKnots)} KT
                </span>
              </div>
            )}
            {needsService && (
              <button
                type="button"
                onClick={onRefuelVehicle}
                data-testid="hud-refuel-btn"
                className="hud-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-semibold cursor-pointer shadow-md"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>{isGround ? 'Recharge' : 'Refuel / Cool'}</span>
              </button>
            )}
            {needsRepair && onRepairVehicle && (
              <button
                type="button"
                onClick={onRepairVehicle}
                data-testid="hud-repair-btn"
                className="hud-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold cursor-pointer shadow-md"
              >
                <Wrench className="w-3 h-3" aria-hidden="true" />
                <span>
                  Repair ({Math.round(damagePct)}% DMG
                  {vehicle.engineFlameout ? ' · FLAMEOUT' : ''}
                  {vehicle.gearDamaged ? ' · GEAR' : ''})
                </span>
              </button>
            )}
              </div>
            )}
          </div>
        )}

        {/* Context Bar: Active Road (Car/Bike) or Water Basin & Shoreline Alert (Boat) */}
        {isGround && (
          <div className="absolute top-[116px] left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-2.5 bg-[#0c1118]/90 border border-white/14 rounded-lg px-3 py-1 text-xs">
            <Route className={`w-3.5 h-3.5 ${palette.text}`} aria-hidden="true" />
            <span className="text-slate-100 font-medium whitespace-nowrap">
              {vehicle.roadName ?? 'Paved Corridor'}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={onToggleOnRoadMode}
              data-testid="hud-onroad-toggle"
              className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                environment.onRoadMode
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
              }`}
            >
              {environment.onRoadMode ? 'On-Road Lock: ON' : 'Off-Road Free Roam'}
            </button>
          </div>
        )}

        {vehicle.type === 'boat' && (
          <div
            data-testid="boat-water-banner"
            className={`absolute top-[116px] left-1/2 -translate-x-1/2 flex items-center gap-2.5 rounded-lg px-3.5 py-1 text-xs border ${
              vehicle.shorelineWarning
                ? 'bg-amber-950/90 border-amber-400/60 text-amber-200'
                : 'bg-[#0c1118]/90 border-blue-400/35 text-slate-100'
            }`}
          >
            <Waves className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
            <span className="font-medium whitespace-nowrap">
              {vehicle.waterBodyName ?? 'Navigable Water Basin'}
            </span>
            <span className="text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-tabular text-blue-300 whitespace-nowrap">
              {vehicle.shorelineWarning
                ? 'SHORELINE BOUNDARY — WATER ONLY'
                : `Depth ${vehicle.waterDepthM.toFixed(1)}m · Swell ${vehicle.waveHeightM.toFixed(1)}m`}
            </span>
          </div>
        )}

        {/* Left Tape Stack: Fuel/Battery + Throttle + Speed + Dynamic 2-Axis G-Force Meter */}
        <div
          className={`absolute left-2.5 sm:left-6 -translate-y-1/2 flex flex-col items-start gap-2 transition-[top] duration-150 ${
            showTacticalRadar
              ? 'top-[64%] sm:top-[67%] xl:top-[62%] scale-[0.86] xl:scale-95 origin-left'
              : 'top-[54%] scale-90 xl:scale-100 origin-left'
          }`}
        >
          <div className="flex items-center gap-2 sm:gap-3">
          {/* Fuel / Battery Bar */}
          <div
            data-testid="hud-fuel-gauge"
            className="hud-glass hud-enter-left hud-stagger-1 rounded-xl px-2 py-2 flex flex-col items-center gap-1.5"
            title={isGround ? 'Battery Charge' : 'Fuel Reserve'}
          >
            <span
              className={`text-[10px] leading-none font-mono-tabular font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                lowFuel ? 'text-rose-400 animate-pulse' : 'text-emerald-300'
              }`}
            >
              {isGround ? (
                <BatteryCharging className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : (
                <Fuel className="w-3 h-3 shrink-0" aria-hidden="true" />
              )}
              <span>{isGround ? 'BAT' : 'FUEL'}</span>
            </span>
            <div
              className={`w-3.5 h-32 rounded-sm bg-[#090d14]/75 border relative overflow-hidden ${
                lowFuel ? 'border-rose-400/80' : 'border-emerald-500/40'
              }`}
            >
              <div
                className={`absolute bottom-0 inset-x-0 transition-all duration-150 ${
                  lowFuel
                    ? 'bg-rose-500'
                    : vehicle.fuelPct < 25
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                }`}
                style={{ height: `${Math.max(2, Math.round(vehicle.fuelPct))}%` }}
              />
            </div>
            <span
              className={`text-[10px] leading-none font-mono-tabular inline-flex items-baseline ${
                lowFuel ? 'text-rose-400 font-bold' : 'text-emerald-300'
              }`}
            >
              <AnimatedTelemetryNumber value={`${Math.round(vehicle.fuelPct)}%`} />
            </span>
          </div>

          {/* Interactive Smooth Throttle Quadrant Lever with Zone & Trend Feedback */}
          <div
            data-testid="hud-throttle-quadrant"
            data-throttle-zone={throttleState.zone}
            data-throttle-trend={throttleState.trend}
            className="hud-glass hud-enter-left hud-stagger-2 rounded-xl px-2 py-2 flex flex-col items-center gap-1.5 pointer-events-auto select-none"
            title="Drag or click throttle rail (or use PageUp/PageDown) to modulate thrust"
          >
            <span
              className={`text-[10px] leading-none font-mono-tabular font-semibold inline-flex items-center gap-0.5 transition-colors duration-150 ${
                throttleState.zone === 'afterburner'
                  ? 'text-amber-300'
                  : throttleState.trend === 'increasing'
                    ? 'text-emerald-300'
                    : throttleState.trend === 'decreasing'
                      ? 'text-rose-300'
                      : palette.text
              }`}
            >
              {throttleState.trend === 'increasing' ? '▲' : throttleState.trend === 'decreasing' ? '▼' : ''} THR
            </span>
            <div
              role="slider"
              aria-label="Throttle control lever"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={throttleState.pct}
              tabIndex={0}
              onKeyDown={(e) => {
                if (!onSetThrottle) return;
                if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
                  e.preventDefault();
                  onSetThrottle(throttleState.pct + 5);
                } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
                  e.preventDefault();
                  onSetThrottle(throttleState.pct - 5);
                }
              }}
              onPointerDown={(e) => {
                if (!onSetThrottle) return;
                const el = e.currentTarget;
                el.setPointerCapture?.(e.pointerId);
                const updateFromClientY = (clientY: number) => {
                  const rect = el.getBoundingClientRect();
                  const ratio = 1 - (clientY - rect.top) / Math.max(1, rect.height);
                  onSetThrottle(Math.round(Math.max(0, Math.min(100, ratio * 100))));
                };
                updateFromClientY(e.clientY);
                const onMove = (ev: PointerEvent) => updateFromClientY(ev.clientY);
                const onUp = () => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              }}
              className={`w-7 h-40 rounded-md bg-[#090d14]/82 border relative cursor-ns-resize overflow-visible transition-shadow duration-200 ${
                throttleState.zone === 'afterburner'
                  ? 'border-amber-400/75 shadow-[0_0_16px_rgba(245,158,11,0.32)]'
                  : throttleState.trend === 'increasing'
                    ? 'border-emerald-400/70 shadow-[0_0_12px_rgba(52,211,153,0.28)]'
                    : throttleState.trend === 'decreasing'
                      ? 'border-rose-400/65 shadow-[0_0_10px_rgba(251,113,133,0.22)]'
                      : palette.border
              }`}
            >
              {/* Illuminated thrust column */}
              <div className="absolute inset-x-1.5 bottom-1 top-1 rounded-sm bg-white/6 overflow-hidden">
                <div
                  className={`absolute bottom-0 inset-x-0 transition-all duration-150 ease-out ${
                    throttleState.zone === 'afterburner'
                      ? 'bg-gradient-to-t from-emerald-400 via-amber-400 to-rose-500'
                      : throttleState.zone === 'high'
                        ? 'bg-gradient-to-t from-sky-400 to-amber-400'
                        : throttleState.zone === 'idle'
                          ? 'bg-slate-400/70'
                          : palette.accentBg
                  }`}
                  style={{ height: `${throttleState.pct}%` }}
                />
              </div>

              {/* Detent notches (25%, 50%, 75%, MAX) */}
              {[25, 50, 75, 90].map((tick) => (
                <span
                  key={tick}
                  aria-hidden="true"
                  className="absolute left-0.5 right-0.5 h-px bg-white/25 pointer-events-none"
                  style={{ bottom: `${tick}%` }}
                />
              ))}

              {/* Animated physical T-bar lever knob */}
              <div
                data-testid="hud-throttle-lever"
                className={`absolute -left-1 -right-1 h-3 rounded-sm border flex items-center justify-center pointer-events-none transition-[bottom,transform,box-shadow,background-color] duration-150 ease-out ${
                  throttleState.trend === 'increasing'
                    ? 'bg-emerald-400 border-white shadow-[0_0_12px_rgba(52,211,153,0.7)] scale-105'
                    : throttleState.trend === 'decreasing'
                      ? 'bg-rose-400 border-white shadow-[0_0_10px_rgba(251,113,133,0.65)] scale-95'
                      : throttleState.zone === 'afterburner'
                        ? 'bg-amber-400 border-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.7)]'
                        : 'bg-slate-100 border-slate-400 shadow-md'
                }`}
                style={{
                  bottom: `calc(${Math.max(4, Math.min(96, throttleState.travelBottomPct))}% - 6px)`,
                }}
              >
                <span className="w-4 h-0.5 rounded-full bg-slate-900/80" aria-hidden="true" />
              </div>
            </div>
            <span
              data-testid="hud-throttle-readout"
              className={`text-[10px] font-mono-tabular whitespace-nowrap px-1 rounded ${
                throttleState.zone === 'afterburner'
                  ? 'text-amber-300 font-bold bg-amber-500/15'
                  : throttleState.trend === 'increasing'
                    ? 'text-emerald-300 font-bold'
                    : throttleState.trend === 'decreasing'
                      ? 'text-rose-300 font-bold'
                      : palette.text
              }`}
            >
              <AnimatedTelemetryNumber value={throttleState.statusLabel} />
            </span>
          </div>

          <SpringAirspeedTape
            vehicleKey={`${vehicle.id}:${vehicle.type}`}
            targetSpeed={speedPrimary}
            displaySpeed={displaySpeedPrimary}
            speedStep={speedStep}
            speedUnit={speedUnit}
            sensorEffectiveness={vehicle.sensorEffectiveness}
            sensorDegraded={sensorDegraded}
            stallWarning={Boolean(vehicle.stallWarning)}
            crashed={Boolean(vehicle.crashed)}
            palette={palette}
          />
          </div>

          {densityConfig.showGForceMeter && (
            <div className="hidden sm:block">
              <GForceAccelerometerGauge
                vehicle={vehicle}
                nvgMode={nvgActive}
                accentTextClass={palette.text}
                borderClass={palette.border}
              />
            </div>
          )}
        </div>

        {/* Optional Full Artificial Horizon & Pitch Ladder Instrument (ADI) */}
        {artificialHorizonEnabled && (
          <div
            data-testid="hud-artificial-horizon"
            className="flex flex-col items-center pointer-events-none select-none"
          >
            <svg
              viewBox="-175 -165 350 330"
              className="w-[270px] sm:w-[340px] h-[250px] sm:h-[310px] drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
              aria-label={`Artificial Horizon Pitch ${vehicle.pitchDeg.toFixed(1)} degrees Roll ${vehicle.rollDeg.toFixed(1)} degrees`}
            >
              <defs>
                <clipPath id="adi-sphere-clip">
                  <circle cx="0" cy="0" r="126" />
                </clipPath>
              </defs>

              {/* Outer Instrument Bezel Ring */}
              <circle
                cx="0"
                cy="0"
                r="134"
                fill="rgba(8, 12, 20, 0.34)"
                stroke="rgba(148, 163, 184, 0.35)"
                strokeWidth="1.5"
              />

              {/* Clipped Rotating Sky / Ground Sphere & Pitch Ladder */}
              <g clipPath="url(#adi-sphere-clip)">
                <g transform={`rotate(${horizonGeom.rollTransformDeg})`}>
                  <g transform={`translate(0, ${horizonGeom.pitchTranslatePx})`}>
                    {/* Sky Hemisphere */}
                    <rect
                      x="-260"
                      y="-380"
                      width="520"
                      height="380"
                      fill="rgba(14, 116, 144, 0.28)"
                    />
                    {/* Ground Hemisphere */}
                    <rect
                      x="-260"
                      y="0"
                      width="520"
                      height="380"
                      fill="rgba(146, 64, 14, 0.32)"
                    />
                    {/* Horizon Reference Line */}
                    <line
                      x1="-220"
                      y1="0"
                      x2="220"
                      y2="0"
                      stroke="#f8fafc"
                      strokeWidth="2.2"
                      opacity="0.92"
                    />

                    {/* Pitch Ladder (-30° to +30°) */}
                    {horizonGeom.rungs.map((rung) => {
                      if (rung.deg === 0) return null;
                      const strokeColor = rung.deg > 0 ? '#7dd3fc' : '#fcd34d';
                      const tickEndY = rung.deg > 0 ? rung.yOffsetPx + 5 : rung.yOffsetPx - 5;
                      return (
                        <g key={rung.deg}>
                          <line
                            x1={-rung.halfWidthPx}
                            y1={rung.yOffsetPx}
                            x2={-16}
                            y2={rung.yOffsetPx}
                            stroke={strokeColor}
                            strokeWidth={rung.deg % 10 === 0 ? '1.8' : '1.2'}
                            strokeDasharray={rung.dashed ? '5 4' : undefined}
                          />
                          <line
                            x1={-rung.halfWidthPx}
                            y1={rung.yOffsetPx}
                            x2={-rung.halfWidthPx}
                            y2={tickEndY}
                            stroke={strokeColor}
                            strokeWidth="1.4"
                          />
                          <line
                            x1={16}
                            y1={rung.yOffsetPx}
                            x2={rung.halfWidthPx}
                            y2={rung.yOffsetPx}
                            stroke={strokeColor}
                            strokeWidth={rung.deg % 10 === 0 ? '1.8' : '1.2'}
                            strokeDasharray={rung.dashed ? '5 4' : undefined}
                          />
                          <line
                            x1={rung.halfWidthPx}
                            y1={rung.yOffsetPx}
                            x2={rung.halfWidthPx}
                            y2={tickEndY}
                            stroke={strokeColor}
                            strokeWidth="1.4"
                          />
                          {rung.deg % 10 === 0 && (
                            <>
                              <text
                                x={-rung.halfWidthPx - 6}
                                y={rung.yOffsetPx + 3.5}
                                textAnchor="end"
                                fill={strokeColor}
                                fontSize="9.5"
                                fontFamily="JetBrains Mono, monospace"
                                fontWeight="600"
                              >
                                {rung.label}
                              </text>
                              <text
                                x={rung.halfWidthPx + 6}
                                y={rung.yOffsetPx + 3.5}
                                textAnchor="start"
                                fill={strokeColor}
                                fontSize="9.5"
                                fontFamily="JetBrains Mono, monospace"
                                fontWeight="600"
                              >
                                {rung.label}
                              </text>
                            </>
                          )}
                        </g>
                      );
                    })}
                  </g>
                </g>
              </g>

              {/* Fixed Top Bank Angle Arc (-60° to +60°) */}
              <path
                d="M -114 -59 A 128 128 0 0 1 114 -59"
                fill="none"
                stroke="#cbd5e1"
                strokeWidth="1.3"
                opacity="0.75"
              />
              {horizonGeom.bankScaleDeg.map((ang) => {
                const rad = ((ang - 90) * Math.PI) / 180;
                const rInner = 128;
                const rOuter = ang === 0 || Math.abs(ang) === 30 || Math.abs(ang) === 60 ? 139 : 134;
                return (
                  <line
                    key={ang}
                    x1={Math.cos(rad) * rInner}
                    y1={Math.sin(rad) * rInner}
                    x2={Math.cos(rad) * rOuter}
                    y2={Math.sin(rad) * rOuter}
                    stroke={ang === 0 ? '#fbbf24' : '#e2e8f0'}
                    strokeWidth={ang === 0 ? '2.2' : '1.3'}
                  />
                );
              })}

              {/* Rotating Roll Pointer & Slip Trapezoid */}
              <g transform={`rotate(${horizonGeom.rollTransformDeg})`}>
                <polygon points="0,-126 -6,-114 6,-114" fill="#fbbf24" />
                <rect
                  x={-7 + horizonGeom.slipOffsetPx}
                  y="-112"
                  width="14"
                  height="4"
                  rx="1"
                  fill="#f8fafc"
                  opacity="0.9"
                />
              </g>

              {/* Fixed Center Aircraft Watermark / Boresight Datum */}
              <path
                d="M -36 0 L -11 0 L -5 7 L 0 0 L 5 7 L 11 0 L 36 0"
                fill="none"
                stroke="#fbbf24"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="0" cy="0" r="2.6" fill="#fbbf24" />

              {/* Bottom Attitude Telemetry Pill */}
              <rect
                x="-98"
                y="138"
                width="196"
                height="20"
                rx="4"
                fill="rgba(9,13,20,0.88)"
                stroke="rgba(56,189,248,0.45)"
                strokeWidth="1"
              />
              <text
                x="0"
                y="151.5"
                textAnchor="middle"
                fill="#e2e8f0"
                fontSize="9.8"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="600"
              >
                PITCH {vehicle.pitchDeg >= 0 ? '+' : ''}
                {vehicle.pitchDeg.toFixed(1)}° · BANK{' '}
                {Math.abs(vehicle.type === 'bike' ? vehicle.leanDeg : vehicle.rollDeg).toFixed(1)}°
              </text>
            </svg>
          </div>
        )}

        {/* Center Vehicle-Specific Instruments (hidden in 3D Model showcase or when Full ADI is active) */}
        {!artificialHorizonEnabled &&
          !isShowcaseView &&
          (vehicle.type === 'aeroplane' || vehicle.type === 'fighter') && (
          <div className="relative flex flex-col items-center">
            {vehicle.type === 'fighter' && (
              <div
                data-testid="hud-fighter-badge"
                className="hud-glass mb-1.5 px-2.5 py-0.5 rounded-md border border-cyan-400/45 text-[10px] font-mono-tabular flex items-center gap-2 text-cyan-200"
              >
                <span className="font-bold">M {(vehicle.speedKnots / 661.5).toFixed(2)}</span>
                <span className={vehicle.afterburnerActive ? 'text-amber-300 font-bold animate-pulse' : 'text-slate-300'}>
                  {vehicle.afterburnerActive ? 'A/B ON' : 'MIL'}
                </span>
                <span>{vehicle.gForce.toFixed(1)}G</span>
                <span>FLR {vehicle.flaresRemaining ?? 12}</span>
              </div>
            )}
            <svg
              viewBox="-170 -140 340 280"
              className="w-[260px] sm:w-[340px] h-[220px] sm:h-[280px] opacity-90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
              aria-label="Flight attitude indicator"
            >
            <path
              d="M -115 0 A 115 115 0 0 1 115 0"
              fill="none"
              stroke={palette.stroke}
              strokeWidth="1.4"
              opacity="0.8"
            />
            {[-45, -30, -20, -10, 0, 10, 20, 30, 45].map((ang) => {
              const rad = ((ang - 90) * Math.PI) / 180;
              const x1 = Math.cos(rad) * 115;
              const y1 = Math.sin(rad) * 115;
              const x2 = Math.cos(rad) * (ang % 30 === 0 ? 126 : 122);
              const y2 = Math.sin(rad) * (ang % 30 === 0 ? 126 : 122);
              return (
                <line
                  key={ang}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={palette.stroke}
                  strokeWidth={ang === 0 ? '2' : '1.3'}
                />
              );
            })}
            <g transform={`rotate(${-vehicle.rollDeg})`}>
              <polygon points="0,-113 -5,-103 5,-103" fill={palette.stroke} />
              <g transform={`translate(0, ${vehicle.pitchDeg * 3.2})`}>
                {[-20, -10, 0, 10, 20].map((p) => {
                  const y = -p * 3.2;
                  const halfW = p === 0 ? 74 : 42;
                  return (
                    <g key={p}>
                      <line
                        x1={-halfW}
                        y1={y}
                        x2={-16}
                        y2={y}
                        stroke={palette.stroke}
                        strokeWidth={p === 0 ? '1.8' : '1.3'}
                        strokeDasharray={p < 0 ? '5 4' : undefined}
                      />
                      <line
                        x1={16}
                        y1={y}
                        x2={halfW}
                        y2={y}
                        stroke={palette.stroke}
                        strokeWidth={p === 0 ? '1.8' : '1.3'}
                        strokeDasharray={p < 0 ? '5 4' : undefined}
                      />
                      {p !== 0 && (
                        <>
                          <text
                            x={-halfW - 8}
                            y={y + 3.5}
                            textAnchor="end"
                            fill={palette.stroke}
                            fontSize="9.5"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {p > 0 ? `+${p}` : p}
                          </text>
                          <text
                            x={halfW + 8}
                            y={y + 3.5}
                            textAnchor="start"
                            fill={palette.stroke}
                            fontSize="9.5"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {p > 0 ? `+${p}` : p}
                          </text>
                        </>
                      )}
                    </g>
                  );
                })}
              </g>
            </g>
            <path
              d="M -24 0 L -8 0 L -4 6 L 0 0 L 4 6 L 8 0 L 24 0"
              fill="none"
              stroke={palette.stroke}
              strokeWidth="2"
            />
            <circle cx="0" cy="0" r="2.2" fill={palette.stroke} />
          </svg>
          </div>
        )}

        {!artificialHorizonEnabled && !isShowcaseView && vehicle.type === 'balloon' && (
          <div
            data-testid="hud-balloon-compass"
            className="hud-glass px-3.5 py-2 rounded-xl border border-amber-400/45 font-mono-tabular text-[11px] flex flex-col items-center gap-1"
          >
            <span className="text-[10px] text-amber-300 font-semibold tracking-wider">
              HOT AIR ENVELOPE · FREE DRIFT
            </span>
            <div className="flex items-center gap-3 text-slate-100">
              <span>BURN {Math.round(vehicle.burnerTempC ?? 78)}°C</span>
              <span className="text-slate-500">·</span>
              <span>WIND {String(vehicle.windDirectionDeg).padStart(3, '0')}°/{vehicle.windSpeedKnots}KT</span>
            </div>
          </div>
        )}

        {!artificialHorizonEnabled && !isShowcaseView && vehicle.type === 'helicopter' && (
          <svg
            viewBox="-150 -120 300 240"
            className="w-[240px] sm:w-[300px] h-[200px] sm:h-[240px] opacity-90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
            aria-label="Helicopter hover reticle"
          >
            <circle
              cx="0"
              cy="0"
              r="78"
              fill="none"
              stroke={palette.stroke}
              strokeWidth="1.2"
              strokeDasharray="6 6"
              opacity="0.7"
            />
            <line x1="-95" y1="0" x2="-22" y2="0" stroke={palette.stroke} strokeWidth="1.5" />
            <line x1="22" y1="0" x2="95" y2="0" stroke={palette.stroke} strokeWidth="1.5" />
            <line x1="0" y1="-65" x2="0" y2="-18" stroke={palette.stroke} strokeWidth="1.5" />
            <line x1="0" y1="18" x2="0" y2="65" stroke={palette.stroke} strokeWidth="1.5" />
            <circle cx="0" cy="0" r="6" fill="none" stroke={palette.stroke} strokeWidth="2" />
            <text
              x="0"
              y="98"
              textAnchor="middle"
              fill={palette.stroke}
              stroke="#060a12"
              strokeWidth="3.2"
              paintOrder="stroke"
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="600"
            >
              ROTOR {Math.round(vehicle.rotorRpm)}% · {vehicle.gearLabel}
            </text>
          </svg>
        )}

        {!artificialHorizonEnabled && !isShowcaseView && vehicle.type === 'boat' && (
          <svg
            viewBox="-165 -95 330 190"
            className="w-[270px] sm:w-[330px] h-[175px] opacity-92 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
            aria-label="Marine helm rudder and wave horizon indicator"
          >
            {/* Dynamic wave horizon line rolling with ocean swell */}
            <g transform={`rotate(${-vehicle.rollDeg * 0.9})`}>
              <line
                x1="-90"
                y1="-30"
                x2="90"
                y2="-30"
                stroke={palette.stroke}
                strokeWidth="1.2"
                strokeDasharray="6 5"
                opacity="0.65"
              />
            </g>
            <path
              d="M -110 25 A 110 110 0 0 0 110 25"
              fill="none"
              stroke={palette.stroke}
              strokeWidth="1.5"
              opacity="0.78"
            />
            <line x1="0" y1="25" x2="0" y2="42" stroke={palette.stroke} strokeWidth="1.5" />
            <g transform={`translate(0, 25) rotate(${vehicle.rudderDeg})`}>
              <line x1="0" y1="0" x2="0" y2="75" stroke={palette.stroke} strokeWidth="2.5" />
              <polygon points="0,82 -5,72 5,72" fill={palette.stroke} />
            </g>
            <text
              x="-115"
              y="22"
              textAnchor="end"
              fill={palette.stroke}
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              PORT
            </text>
            <text
              x="115"
              y="22"
              textAnchor="start"
              fill={palette.stroke}
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              STBD
            </text>
            <text
              x="0"
              y="-10"
              textAnchor="middle"
              fill={palette.stroke}
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="600"
            >
              RUDDER {Math.round(vehicle.rudderDeg)}° · ROLL {vehicle.rollDeg.toFixed(1)}° · {vehicle.gearLabel}
            </text>
          </svg>
        )}

        {isRoadView && isGround && (
          <svg
            data-testid="road-drive-reticle"
            viewBox="-220 -110 440 160"
            className="absolute bottom-24 left-1/2 -translate-x-1/2 w-[340px] sm:w-[440px] h-[150px] opacity-60 pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
            aria-label="Street-level road drive windshield guide"
          >
            <line x1="-185" y1="36" x2="-48" y2="-32" stroke="#fbbf24" strokeWidth="1.4" strokeDasharray="7 6" />
            <line x1="185" y1="36" x2="48" y2="-32" stroke="#fbbf24" strokeWidth="1.4" strokeDasharray="7 6" />
            <line x1="0" y1="36" x2="0" y2="-28" stroke="#f8fafc" strokeWidth="1.1" strokeDasharray="4 7" opacity="0.55" />
            <text
              x="0"
              y="-38"
              textAnchor="middle"
              fill="#e2e8f0"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="600"
            >
              ROAD DRIVE · 2.1M EYE LEVEL · {vehicle.roadName ?? 'PAVED CORRIDOR'}
            </text>
          </svg>
        )}

        {vehicle.type === 'bike' && (
          <div
            className={
              isCompactBottomCluster
                ? 'absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2'
                : 'flex flex-col items-center gap-3'
            }
          >
            {/* Lean Angle Arc Indicator */}
            <svg
              viewBox="-140 -90 280 120"
              className="w-[240px] sm:w-[280px] h-[105px] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
              aria-label={`Motorcycle lean angle ${Math.round(vehicle.leanDeg)} degrees`}
            >
              <path
                d="M -95 10 A 95 95 0 0 1 95 10"
                fill="none"
                stroke={palette.stroke}
                strokeWidth="1.6"
                opacity="0.75"
              />
              {[-35, -20, 0, 20, 35].map((ang) => {
                const rad = ((ang - 90) * Math.PI) / 180;
                return (
                  <line
                    key={ang}
                    x1={Math.cos(rad) * 95}
                    y1={10 + Math.sin(rad) * 95}
                    x2={Math.cos(rad) * 105}
                    y2={10 + Math.sin(rad) * 105}
                    stroke={palette.stroke}
                    strokeWidth={ang === 0 ? '2' : '1.3'}
                  />
                );
              })}
              <g transform={`translate(0, 10) rotate(${vehicle.leanDeg})`}>
                <line x1="0" y1="0" x2="0" y2="-84" stroke={palette.stroke} strokeWidth="2.5" />
                <polygon points="0,-92 -5,-80 5,-80" fill={palette.stroke} />
              </g>
              <text
                x="0"
                y="24"
                textAnchor="middle"
                fill={palette.stroke}
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="600"
              >
                LEAN {Math.abs(Math.round(vehicle.leanDeg))}°{' '}
                {vehicle.leanDeg < -2 ? 'L' : vehicle.leanDeg > 2 ? 'R' : 'CTR'}
              </text>
            </svg>

            {/* Sport Bike Cluster */}
            <div className="hud-glass hud-enter-bottom border-rose-500/40 rounded-2xl px-5 py-3 flex flex-col gap-2 font-mono-tabular min-w-[260px]">
              <div className="flex items-center justify-between gap-5">
                <div className="text-center">
                  <div className="text-[10px] text-rose-300/80">GEAR</div>
                  <div className="text-2xl font-bold text-rose-400">{vehicle.gearLabel}</div>
                </div>
                <div className="h-9 w-px bg-rose-500/25" aria-hidden="true" />
                <div className="text-center">
                  <div className="text-[10px] text-rose-300/80">SPEED</div>
                  <div className="text-2xl font-bold text-rose-400 inline-flex items-baseline gap-1">
                    <AnimatedTelemetryNumber value={speedPrimary} />
                    <span className="text-xs font-normal">{speedUnit}</span>
                  </div>
                </div>
                <div className="h-9 w-px bg-rose-500/25" aria-hidden="true" />
                <div className="text-center">
                  <div className="text-[10px] text-rose-300/80">RPM</div>
                  <div className="text-lg font-bold text-slate-100">
                    <AnimatedTelemetryNumber value={`${(vehicle.engineRpm / 1000).toFixed(1)}k`} />
                  </div>
                </div>
              </div>
              {/* RPM Bar */}
              <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-rose-500 transition-all duration-100"
                  style={{ width: `${rpmPct}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {vehicle.type === 'car' && (
          <div
            className={`hud-glass hud-enter-bottom border-amber-500/40 rounded-2xl px-5 py-2.5 flex flex-col gap-1.5 font-mono-tabular min-w-[290px] ${
              isCompactBottomCluster ? 'absolute bottom-3 left-1/2 -translate-x-1/2' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-5">
              <div className="text-center">
                <div className="text-[10px] text-amber-300/80">GEAR</div>
                <div className="text-2xl font-bold text-amber-400">{vehicle.gearLabel}</div>
              </div>
              <div className="h-9 w-px bg-amber-500/25" aria-hidden="true" />
              <div className="text-center">
                <div className="text-[10px] text-amber-300/80">SPEED</div>
                <div className="text-2xl font-bold text-amber-400 inline-flex items-baseline gap-1">
                  <AnimatedTelemetryNumber value={speedPrimary} />
                  <span className="text-xs font-normal">{speedUnit}</span>
                </div>
              </div>
              <div className="h-9 w-px bg-amber-500/25" aria-hidden="true" />
              <div className="text-center">
                <div className="text-[10px] text-amber-300/80">GRADE</div>
                <div className="text-xl font-bold text-amber-400">
                  <AnimatedTelemetryNumber
                    value={`${vehicle.gradePct >= 0 ? '+' : ''}${vehicle.gradePct.toFixed(1)}%`}
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span className="inline-flex items-baseline gap-1">
                <span>RPM</span>
                <AnimatedTelemetryNumber value={vehicle.engineRpm.toLocaleString('en-US')} />
              </span>
              <span>
                LANE {vehicle.laneOffsetM < -1 ? 'LEFT' : vehicle.laneOffsetM > 1 ? 'RIGHT' : 'CENTER'}
              </span>
            </div>
            <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-100"
                style={{ width: `${rpmPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Right Tape: Altitude / Elevation / Marine Depth */}
        <div className="absolute right-4 sm:right-10 top-1/2 -translate-y-1/2 flex items-center gap-3">
          {isAirborne ? (
            <div className="hidden sm:flex flex-col items-center">
              <SpringAltimeterTape
                vehicleKey={`${vehicle.id}:${vehicle.type}`}
                targetAltFt={altFeet}
                displayAltFt={displayAltFeet}
                altStep={altStep}
                sensorEffectiveness={vehicle.sensorEffectiveness}
                sensorDegraded={sensorDegraded}
                crashed={Boolean(vehicle.crashed)}
                autopilotEnabled={Boolean(vehicle.autopilot?.enabled)}
                verticalSpeedFpm={vehicle.verticalSpeedFpm}
                palette={palette}
              />
              <div className="hud-glass hud-enter-right hud-stagger-2 mt-1 px-2.5 py-0.5 rounded-lg text-[10px] font-mono-tabular text-slate-200 whitespace-nowrap inline-flex items-baseline gap-1">
                <span>VSI</span>
                <AnimatedTelemetryNumber
                  value={`${vehicle.verticalSpeedFpm >= 0 ? '+' : ''}${vehicle.verticalSpeedFpm}`}
                  className={palette.text}
                />
                <span>FPM</span>
              </div>
              {densityConfig.showSecondaryAirData && (vehicle.type === 'aeroplane' || vehicle.type === 'fighter') && (
                <div
                  data-testid="hud-aoa-readout"
                  className={`hud-glass hud-enter-right hud-stagger-3 mt-1 px-2.5 py-0.5 rounded-lg text-[10px] font-mono-tabular whitespace-nowrap inline-flex items-baseline gap-1 ${
                    vehicle.stallWarning
                      ? 'border-rose-400/75 text-rose-300 font-semibold'
                      : 'text-slate-300'
                  }`}
                >
                  <span>AoA</span>
                  <AnimatedTelemetryNumber value={`${vehicle.aoaDeg.toFixed(1)}°`} />
                  <span>· Vs</span>
                  <AnimatedTelemetryNumber value={Math.round(vehicle.stallSpeedKnots)} />
                </div>
              )}
              {vehicle.type === 'balloon' && (
                <div
                  data-testid="hud-balloon-aero"
                  className="hud-glass hud-enter-right hud-stagger-3 mt-1 px-2.5 py-0.5 rounded-lg text-[10px] font-mono-tabular whitespace-nowrap inline-flex items-baseline gap-1 text-amber-200"
                >
                  <span>BURN</span>
                  <AnimatedTelemetryNumber value={`${Math.round(vehicle.burnerTempC ?? 78)}°C`} />
                  <span>· DRIFT</span>
                  <span>{vehicle.windSpeedKnots}KT</span>
                </div>
              )}
              {vehicle.type === 'helicopter' && (
                <div
                  data-testid="hud-heli-aero"
                  className={`hud-glass hud-enter-right hud-stagger-3 mt-1 px-2.5 py-0.5 rounded-lg text-[10px] font-mono-tabular whitespace-nowrap inline-flex items-baseline gap-1.5 ${
                    vehicle.vrsWarning
                      ? 'border-rose-400/75 text-rose-300 font-semibold'
                      : vehicle.etlActive
                        ? 'text-emerald-300'
                        : vehicle.groundEffectActive
                          ? 'text-cyan-300'
                          : 'text-slate-300'
                  }`}
                  title="Helicopter Collective, Rotor RPM & Ground-Effect / ETL / Vortex Ring State"
                >
                  <span>COLL</span>
                  <AnimatedTelemetryNumber value={`${Math.round(vehicle.collectivePct ?? vehicle.throttle)}%`} />
                  <span>· RPM</span>
                  <AnimatedTelemetryNumber value={`${Math.round(vehicle.rotorRpm)}%`} />
                  {(vehicle.vrsWarning || vehicle.etlActive || vehicle.groundEffectActive) && (
                    <span>
                      · {vehicle.vrsWarning ? 'VRS!' : vehicle.etlActive ? 'ETL' : 'IGE'}
                    </span>
                  )}
                </div>
              )}
              {densityConfig.showSecondaryAirData && (
                <div
                  data-testid="hud-sensor-readout"
                  className={`hud-glass hud-enter-right hud-stagger-4 mt-1 px-2.5 py-0.5 rounded-lg text-[10px] font-mono-tabular whitespace-nowrap inline-flex items-baseline gap-1 ${
                    sensorDegraded
                      ? 'border-cyan-300/65 text-cyan-200 font-semibold'
                      : 'text-slate-300'
                  }`}
                  title="Outside Air Temperature and Pitot/Sensor Effectiveness"
                >
                  <span>OAT</span>
                  <AnimatedTelemetryNumber value={`${Math.round(vehicle.outsideAirTempC)}°C`} />
                  <span>· SENS</span>
                  <AnimatedTelemetryNumber value={`${Math.round(vehicle.sensorEffectiveness * 100)}%`} />
                </div>
              )}

              {/* Dedicated Wind Shear & Turbulence Intensity Indicator */}
              {densityConfig.showShearWidget && (
              <div
                data-testid="hud-turbulence-indicator"
                data-turbulence-level={turbulenceHud.level}
                data-mountain-shear={turbulenceHud.mountainPocketAlert ? 'true' : 'false'}
                className={`hud-glass hud-enter-right hud-stagger-4 mt-1.5 px-2.5 py-1.5 rounded-xl text-[10px] font-mono-tabular min-w-[144px] ${
                  turbulenceHud.level === 'SEVERE' || turbulenceHud.mountainPocketAlert
                    ? 'border-rose-400/75 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.28)]'
                    : turbulenceHud.level === 'MODERATE'
                      ? 'border-amber-400/65 text-amber-200'
                      : 'text-slate-300'
                }`}
                title="Live atmospheric turbulence intensity & mountainous terrain wind shear monitor"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <Wind className="w-3 h-3 text-sky-400" aria-hidden="true" />
                    <span>SHEAR</span>
                  </span>
                  <span
                    className={`font-bold ${
                      turbulenceHud.level === 'SEVERE'
                        ? 'text-rose-400 animate-pulse'
                        : turbulenceHud.level === 'MODERATE'
                          ? 'text-amber-300'
                          : turbulenceHud.level === 'LIGHT'
                            ? 'text-sky-300'
                            : 'text-emerald-300'
                    }`}
                  >
                    {turbulenceHud.level}
                  </span>
                </div>
                <div className="flex items-center gap-1 mt-1" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((idx) => {
                    const active = idx <= turbulenceHud.barsActive;
                    const barCls = !active
                      ? 'bg-white/10'
                      : idx >= 5
                        ? 'bg-rose-500'
                        : idx >= 4
                          ? 'bg-amber-400'
                          : idx >= 3
                            ? 'bg-sky-400'
                            : 'bg-emerald-400';
                    return <span key={idx} className={`h-1.5 flex-1 rounded-xs ${barCls}`} />;
                  })}
                </div>
                <div className="flex items-center justify-between text-[9.5px] mt-1 opacity-90">
                  <span className="inline-flex items-baseline gap-0.5">
                    <span>±</span>
                    <AnimatedTelemetryNumber value={turbulenceHud.shearKnots} />
                    <span>KT</span>
                  </span>
                  <span className="inline-flex items-baseline gap-0.5">
                    {turbulenceHud.downdraftFpm < 0 ? (
                      <>
                        <AnimatedTelemetryNumber value={turbulenceHud.downdraftFpm} />
                        <span>FPM</span>
                      </>
                    ) : (
                      <>
                        <AnimatedTelemetryNumber value={`${turbulenceHud.pct}%`} />
                        <span>CHOP</span>
                      </>
                    )}
                  </span>
                </div>
                {turbulenceHud.mountainPocketAlert && (
                  <div className="mt-1 text-[9px] font-bold text-amber-300 truncate">
                    {turbulenceHud.pocketLabel}
                  </div>
                )}
              </div>
              )}

              {densityConfig.showForwardTerrainRadar && egpwsProfile && (
                <div className="hud-enter-right hud-stagger-4 mt-1.5 hidden md:block">
                  <ForwardTerrainRadarChart
                    profile={egpwsProfile}
                    palette={palette}
                    nvgMode={nvgActive}
                    useImperial={useImperial}
                    horizonKm={terrainRadarHorizonKm}
                    onChangeHorizonKm={setTerrainRadarHorizonKm}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-end gap-1.5 hidden sm:flex">
              <div className="hud-glass hud-enter-right hud-stagger-1 hud-spring-bezel rounded-xl px-3.5 py-2.5 text-right font-mono-tabular">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div
                    data-testid="hud-altimeter-neon-status"
                    data-neon-tone={groundAltNeon.tone}
                    style={
                      {
                        '--hud-neon-color': groundAltNeon.accentHex,
                        '--hud-neon-glow': groundAltNeon.glowRgba,
                      } as CSSProperties
                    }
                    className={`hud-neon-indicator ${
                      groundAltNeon.pulsing ? 'hud-neon-indicator--pulse' : ''
                    } inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full`}
                  >
                    <span className="hud-neon-dot w-1.5 h-1.5 rounded-full shrink-0" aria-hidden="true" />
                    <span
                      className="text-[8.5px] font-bold uppercase tracking-wider leading-none"
                      style={{ color: groundAltNeon.accentHex }}
                    >
                      {vehicle.type === 'boat' ? 'DEPTH' : 'ELEV'}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {vehicle.type === 'boat' ? 'WATER DEPTH' : 'ELEVATION'}
                  </div>
                </div>
                <div className={`text-lg font-bold ${palette.text}`}>
                  <AnimatedTelemetryNumber
                    testId="hud-altimeter-drum"
                    variant="drum"
                    value={
                      vehicle.type === 'boat'
                        ? `${vehicle.waterDepthM.toFixed(1)} m`
                        : `${Math.round(vehicle.altitudeM)} m`
                    }
                  />
                </div>
                <div className="text-[10px] text-slate-400 mt-1">
                  {formatDMS(vehicle.lat, true)}
                </div>
                <div className="text-[10px] text-slate-400">{formatDMS(vehicle.lng, false)}</div>
              </div>

              {densityConfig.showShearWidget && (
              <div
                data-testid="hud-turbulence-indicator"
                data-turbulence-level={turbulenceHud.level}
                data-mountain-shear={turbulenceHud.mountainPocketAlert ? 'true' : 'false'}
                className={`hud-glass hud-enter-right hud-stagger-2 px-2.5 py-1.5 rounded-xl text-[10px] font-mono-tabular min-w-[144px] ${
                  turbulenceHud.level === 'SEVERE' || turbulenceHud.mountainPocketAlert
                    ? 'border-rose-400/75 text-rose-200'
                    : turbulenceHud.level === 'MODERATE'
                      ? 'border-amber-400/65 text-amber-200'
                      : 'text-slate-300'
                }`}
                title="Live atmospheric turbulence intensity & wind shear monitor"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <Wind className="w-3 h-3 text-sky-400" aria-hidden="true" />
                    <span>SHEAR</span>
                  </span>
                  <span
                    className={`font-bold ${
                      turbulenceHud.level === 'SEVERE'
                        ? 'text-rose-400 animate-pulse'
                        : turbulenceHud.level === 'MODERATE'
                          ? 'text-amber-300'
                          : turbulenceHud.level === 'LIGHT'
                            ? 'text-sky-300'
                            : 'text-emerald-300'
                    }`}
                  >
                    {turbulenceHud.level}
                  </span>
                </div>
                <div className="flex items-center gap-1 mt-1" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((idx) => {
                    const active = idx <= turbulenceHud.barsActive;
                    const barCls = !active
                      ? 'bg-white/10'
                      : idx >= 5
                        ? 'bg-rose-500'
                        : idx >= 4
                          ? 'bg-amber-400'
                          : idx >= 3
                            ? 'bg-sky-400'
                            : 'bg-emerald-400';
                    return <span key={idx} className={`h-1.5 flex-1 rounded-xs ${barCls}`} />;
                  })}
                </div>
                <div className="flex items-center justify-between text-[9.5px] mt-1 opacity-90">
                  <span>±{turbulenceHud.shearKnots} KT</span>
                  <span>{turbulenceHud.pct}% CHOP</span>
                </div>
              </div>
              )}
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Interactive Cockpit Glass Displays (PFD / MFD) in Cockpit View */}
      {camView === 'cockpit' &&
        !vehicle.crashed &&
        onToggleAutopilot &&
        onCycleFlaps &&
        onToggleAirbrake &&
        onUpdateEnvironment && (
          <CockpitGlassDisplay
            vehicle={vehicle}
            palette={palette}
            environment={environment}
            ils={
              ilsGuidance ??
              (approachGuidance
                ? {
                    runwayIcao: approachGuidance.targetLabel,
                    runwayName: approachGuidance.targetLabel,
                    distanceKm: approachGuidance.distanceKm,
                    bearingToRunwayDeg: approachGuidance.bearingDeg,
                    runwayHeadingDeg: approachGuidance.alignedHeadingDeg,
                    localizerDots: approachGuidance.localizerDots,
                    glideSlopeDots: approachGuidance.glideSlopeDots,
                    papiLights: approachGuidance.papiLights,
                    onGlidePath: approachGuidance.onGlidePath,
                  }
                : null)
            }
            egpws={egpwsProfile}
            onToggleAutopilot={() => onToggleAutopilot('enabled')}
            onToggleApproachHold={() => onToggleAutopilot('approachMode')}
            onCycleFlaps={() => onCycleFlaps(1)}
            onToggleAirbrake={onToggleAirbrake}
            onToggleReverser={onToggleReverser}
            onToggleGear={onToggleLandingGear}
            onToggleSearchlight={() =>
              onUpdateEnvironment({ searchlightEnabled: !environment.searchlightEnabled })
            }
            onToggleWindParticles={() =>
              onUpdateEnvironment({
                windParticlesEnabled: environment.windParticlesEnabled === false,
              })
            }
            onToggleNvg={() => onUpdateEnvironment({ nvgMode: !nvgActive })}
          />
        )}

      {/* Autopilot / Flaps / Speedbrake / Pitch Trim Avionics Bar (outside Cockpit view) */}
      {densityConfig.showAvionicsStrip &&
        isAircraft &&
        camView !== 'cockpit' &&
        !vehicle.crashed &&
        (onToggleAutopilot || onCycleFlaps || onToggleAirbrake || onAdjustTrim) && (
          <div className="mx-auto mb-1 hidden sm:flex items-center gap-1 pointer-events-auto">
            <div
              data-testid="hud-avionics-strip"
              className={`hud-glass rounded-xl px-2.5 py-1 border ${palette.border} flex items-center gap-1.5 text-[10.5px] font-mono-tabular`}
            >
              {onToggleAutopilot && (
                <>
                  <button
                    type="button"
                    onClick={() => onToggleAutopilot('enabled')}
                    data-testid="hud-ap-toggle"
                    aria-pressed={Boolean(vehicle.autopilot?.enabled)}
                    className={`hud-btn px-2 py-0.5 rounded-md border cursor-pointer ${
                      vehicle.autopilot?.enabled
                        ? 'bg-emerald-500/25 border-emerald-400/55 text-emerald-200 font-bold'
                        : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
                    }`}
                    title="Toggle Autopilot HDG + ALT Hold (P)"
                  >
                    AP {vehicle.autopilot?.enabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleAutopilot('navMode')}
                    data-testid="hud-ap-nav-toggle"
                    aria-pressed={Boolean(vehicle.autopilot?.navMode)}
                    className={`hud-btn px-2 py-0.5 rounded-md border cursor-pointer ${
                      vehicle.autopilot?.navMode
                        ? 'bg-sky-500/25 border-sky-400/55 text-sky-200 font-semibold'
                        : 'bg-white/6 border-white/10 text-slate-400 hover:bg-white/12'
                    }`}
                    title="Autopilot Waypoint / Route NAV Tracking"
                  >
                    NAV
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleAutopilot('approachMode')}
                    data-testid="hud-appr-btn"
                    aria-pressed={Boolean(vehicle.autopilot?.approachMode)}
                    className={`hud-btn px-2 py-0.5 rounded-md border cursor-pointer ${
                      vehicle.autopilot?.approachMode
                        ? 'bg-cyan-500/30 border-cyan-400/65 text-cyan-100 font-bold'
                        : 'bg-white/6 border-white/10 text-slate-300 hover:bg-cyan-500/18'
                    }`}
                    title="One-Button ILS Localizer & 3° Glide-Slope Auto-Capture Hold"
                  >
                    APPR{vehicle.autopilot?.approachMode ? ' ON' : ''}
                  </button>
                </>
              )}
              {onCycleFlaps && (
                <button
                  type="button"
                  onClick={() => onCycleFlaps(1)}
                  data-testid="hud-flaps-btn"
                  className={`hud-btn px-2 py-0.5 rounded-md border cursor-pointer ${
                    (vehicle.flapsDeg ?? 0) > 0
                      ? 'bg-sky-500/20 border-sky-400/45 text-sky-200 font-semibold'
                      : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
                  }`}
                  title="Cycle Flaps 0° / 10° / 25° / 40° ([ / ])"
                >
                  FLAPS {vehicle.flapsDeg ?? 0}°
                </button>
              )}
              {onToggleAirbrake && (
                <button
                  type="button"
                  onClick={onToggleAirbrake}
                  data-testid="hud-airbrake-btn"
                  aria-pressed={Boolean(vehicle.airbrakeActive)}
                  className={`hud-btn px-2 py-0.5 rounded-md border cursor-pointer ${
                    vehicle.airbrakeActive
                      ? 'bg-amber-500/25 border-amber-400/55 text-amber-200 font-semibold'
                      : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
                  }`}
                  title="Toggle Speedbrake / Spoilers (B)"
                >
                  SPD BRK
                </button>
              )}
              {onToggleReverser && (
                <button
                  type="button"
                  onClick={onToggleReverser}
                  data-testid="hud-reverser-btn"
                  aria-pressed={Boolean(vehicle.reverserActive)}
                  className={`hud-btn px-2 py-0.5 rounded-md border cursor-pointer ${
                    vehicle.reverserActive
                      ? 'bg-orange-500/30 border-orange-400/70 text-orange-100 font-semibold'
                      : vehicle.aglM <= 4.5 && vehicle.speedKnots >= 8
                        ? 'bg-white/10 border-orange-300/35 text-orange-200 hover:bg-orange-500/20'
                        : 'bg-white/6 border-white/10 text-slate-400 hover:bg-white/12'
                  }`}
                  title="Toggle Thrust Reverser during runway rollout (R)"
                >
                  REV{vehicle.reverserActive ? ' ON' : ''}
                </button>
              )}
              {onAdjustTrim && (
                <div className="inline-flex items-center gap-0.5 bg-white/5 border border-white/10 rounded-md px-1 py-0.5">
                  <button
                    type="button"
                    onClick={() => onAdjustTrim(-1)}
                    aria-label="Trim nose down"
                    className="px-1 text-slate-300 hover:text-white cursor-pointer"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdjustTrim('reset')}
                    title="Reset elevator pitch trim"
                    className="text-slate-200 px-1 cursor-pointer"
                  >
                    TRIM {(vehicle.trimDeg ?? 0) >= 0 ? '+' : ''}
                    {(vehicle.trimDeg ?? 0).toFixed(0)}°
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdjustTrim(1)}
                    aria-label="Trim nose up"
                    className="px-1 text-slate-300 hover:text-white cursor-pointer"
                  >
                    +
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

      {/* Mobile Touch Twin-Stick Virtual Yoke Overlay */}
      {touchControlsEnabled &&
        !vehicle.crashed &&
        onTouchStickChange &&
        onSetThrottle &&
        onToggleAutopilot &&
        onCycleFlaps &&
        onToggleBrakeInput && (
          <MobileFlightControls
            palette={palette}
            throttle={vehicle.throttle}
            gearDown={vehicle.landingGearTarget === 'down'}
            flapsDeg={vehicle.flapsDeg ?? 0}
            autopilotOn={Boolean(vehicle.autopilot?.enabled)}
            onStickChange={onTouchStickChange}
            onThrottleChange={onSetThrottle}
            onToggleGear={onToggleLandingGear}
            onCycleFlaps={() => onCycleFlaps(1)}
            onToggleAutopilot={() => onToggleAutopilot('enabled')}
            onToggleBrake={onToggleBrakeInput}
          />
        )}

      {/* ATC Radio Transcript & Co-pilot Alert Caption */}
      {(atcEnabled && atcMessage) || copilotCaption ? (
        <div className="mx-3 sm:mx-4 mb-1.5 flex flex-wrap items-center gap-2">
          {atcEnabled && atcMessage && (
            <div
              data-testid="hud-atc-banner"
              className={`hud-glass border-emerald-500/35 rounded-xl px-3 py-1 flex items-center gap-2 text-[11px] font-mono-tabular max-w-[calc(100vw-24px)] sm:max-w-xl ${
                speechState?.speaking && speechState.channel === 'atc'
                  ? 'ring-1 ring-emerald-400/65 shadow-[0_0_16px_rgba(52,211,153,0.22)]'
                  : ''
              }`}
            >
              <Radio
                className={`w-3.5 h-3.5 shrink-0 ${
                  speechState?.speaking && speechState.channel === 'atc'
                    ? 'text-emerald-300 animate-pulse'
                    : 'text-emerald-400'
                }`}
                aria-hidden="true"
              />
              {speechState?.speaking && speechState.channel === 'atc' && (
                <span
                  data-testid="hud-atc-tx-badge"
                  className="px-1 py-0.2 rounded bg-emerald-500/25 text-emerald-200 text-[9px] font-bold tracking-wider"
                >
                  TX
                </span>
              )}
              <span className="text-emerald-300 font-semibold whitespace-nowrap">
                {atcMessage.facility} ({atcMessage.frequencyMhz}):
              </span>
              <span className="text-slate-200 truncate">{atcMessage.text}</span>
            </div>
          )}
          {copilotCaption && (() => {
            const isAlert =
              /pull up|stall|terrain|warn|alert|breach|flameout|crash|sink|empty|windshear|microburst|missile|lock|sam|danger|damage|fire/i.test(
                copilotCaption,
              );
            return (
              <div
                data-testid="hud-copilot-caption"
                className={`${
                  isAlert
                    ? 'bg-rose-950/94 border-rose-400/55 text-rose-100'
                    : 'bg-sky-950/92 border-cyan-400/45 text-cyan-100'
                } border rounded-xl px-3 py-1 flex items-center gap-1.5 text-[11px] font-mono-tabular shadow-lg ${
                  speechState?.speaking && speechState.channel === 'copilot'
                    ? isAlert
                      ? 'ring-1 ring-rose-300/75'
                      : 'ring-1 ring-cyan-300/70'
                    : ''
                }`}
              >
                <Volume2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isAlert ? 'text-rose-300' : 'text-cyan-300'
                  } ${
                    speechState?.speaking && speechState.channel === 'copilot' ? 'animate-pulse' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>CO-PILOT: &ldquo;{copilotCaption}&rdquo;</span>
              </div>
            );
          })()}
        </div>
      ) : null}

      {/* Bottom Interactive Pilot Controls & Telemetry Ribbon */}
      <div
        className={`hud-enter-bottom hud-stagger-1 px-2.5 sm:px-3 pb-2.5 flex flex-col sm:flex-row items-center justify-between gap-1.5 pointer-events-auto ${
          nvgActive ? 'nvg-efis-active' : ''
        }`}
      >
        <div
          data-testid="hud-bottom-telemetry-ribbon"
          className="hud-glass rounded-xl px-3 py-1.5 flex flex-wrap lg:flex-nowrap items-center gap-1.5 text-[11px] font-mono-tabular text-slate-200 whitespace-nowrap"
        >
          <span className="inline-flex items-baseline gap-1">
            <AnimatedTelemetryNumber
              testId="hud-ticker-speed"
              variant="drum"
              value={speedPrimary}
              className={`font-bold ${palette.text}`}
            />
            <span>{speedUnit}</span>
          </span>
          <span className="text-slate-500" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-baseline gap-1">
            <strong className={palette.text}>
              {isAirborne ? (
                <AnimatedTelemetryNumber
                  testId="hud-ticker-alt"
                  variant="drum"
                  value={`${altFeet} FT`}
                />
              ) : vehicle.type === 'boat' ? (
                <AnimatedTelemetryNumber
                  testId="hud-ticker-alt"
                  variant="drum"
                  value={`SWELL ${vehicle.waveHeightM.toFixed(1)}M`}
                />
              ) : (
                <AnimatedTelemetryNumber
                  testId="hud-ticker-alt"
                  variant="drum"
                  value={`${Math.round(vehicle.altitudeM)} M`}
                />
              )}
            </strong>
            {isAirborne ? (
              <span className="hidden xl:inline-flex items-baseline gap-0.5">
                <span>(</span>
                <AnimatedTelemetryNumber variant="drum" value={aglFeet} />
                <span>AGL)</span>
              </span>
            ) : null}
          </span>
          <span className="text-slate-500" aria-hidden="true">
            ·
          </span>

          {/* Engine Health Color-Coded Bar (Green/Yellow/Red) + >85% Warning Pulse */}
          <div
            data-testid="hud-engine-health"
            data-engine-load-pct={engineLoadPct}
            className="inline-flex items-center gap-1"
            title={`Engine Health & Thermal Load (${engineLoadPct}%, ${Math.round(vehicle.engineTempC)}°C)`}
          >
            <Flame
              className={`w-3.5 h-3.5 ${
                engineTempWarning ? 'text-rose-400 animate-pulse' : 'text-slate-400'
              }`}
              aria-hidden="true"
            />
            <div className="w-12 xl:w-16 h-2 rounded-sm bg-white/10 overflow-hidden border border-white/12">
              <div
                className={`h-full transition-all duration-150 ${engineBarColor} ${
                  engineTempWarning ? 'animate-pulse' : ''
                }`}
                style={{ width: `${engineLoadPct}%` }}
              />
            </div>
            <span
              data-testid="hud-temp-gauge"
              className={`inline-flex items-baseline gap-0.5 ${
                engineTempWarning
                  ? 'text-rose-400 font-bold animate-pulse'
                  : engineLoadPct >= 62
                    ? 'text-amber-300'
                    : 'text-emerald-300'
              }`}
            >
              <AnimatedTelemetryNumber value={`${Math.round(vehicle.engineTempC)}°C`} />
              {engineTempWarning ? <span>WARN</span> : null}
            </span>
          </div>

          <span className="text-slate-500" aria-hidden="true">
            ·
          </span>
          <span className={vehicle.gForce > 2.6 ? 'text-amber-300 font-semibold' : 'text-slate-200'}>
            <AnimatedTelemetryNumber value={`${vehicle.gForce.toFixed(1)}G`} />
          </span>

          {isAircraft && (
            <>
              <span className="text-slate-500" aria-hidden="true">
                ·
              </span>
              {/* Landing Gear 3-Light Status Indicator (Locked Down / Up / Transitioning) */}
              <div
                data-testid="hud-gear-indicator"
                data-gear-state={vehicle.landingGearState}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10.5px] font-mono-tabular whitespace-nowrap ${
                  vehicle.landingGearState === 'down'
                    ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                    : vehicle.landingGearState === 'transitioning'
                      ? 'bg-amber-500/18 border-amber-400/60 text-amber-200'
                      : 'bg-white/5 border-white/15 text-slate-300'
                }`}
                title="Landing Gear Status (Press G to Deploy / Retract)"
              >
                <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                  {(['N', 'L', 'R'] as const).map((wheel) => (
                    <span
                      key={wheel}
                      className={`w-1.5 h-1.5 rounded-full ${
                        vehicle.landingGearState === 'down'
                          ? 'bg-emerald-400'
                          : vehicle.landingGearState === 'transitioning'
                            ? 'bg-amber-400 animate-pulse'
                            : 'bg-slate-600'
                      }`}
                    />
                  ))}
                </span>
                <span className="font-semibold">
                  {vehicle.landingGearState === 'down'
                    ? 'GEAR DN'
                    : vehicle.landingGearState === 'transitioning'
                      ? `TRANSIT ${Math.round(vehicle.landingGearProgress * 100)}%`
                      : 'GEAR UP'}
                </span>
              </div>
            </>
          )}

          <span className="text-slate-500 hidden md:inline" aria-hidden="true">
            ·
          </span>
          {/* Dynamic Wind Direction & Speed Readout */}
          <span
            data-testid="hud-wind-readout"
            className="hidden md:inline-flex items-center gap-1 text-sky-300"
            title="Live local wind vector"
          >
            <Wind className="w-3 h-3" aria-hidden="true" />
            <span>
              {String(vehicle.windDirectionDeg).padStart(3, '0')}°/{vehicle.windSpeedKnots}KT
            </span>
          </span>

          {densityConfig.showProficiencyStrip && (
            <>
              <span className="text-slate-500 hidden 2xl:inline" aria-hidden="true">
                ·
              </span>
              {/* Compact Pilot Proficiency Strip (Progression Bar + Distance + Stickers) */}
              <button
                type="button"
                onClick={onOpenSkills}
                data-testid="hud-proficiency-strip"
                className="hidden 2xl:inline-flex items-center gap-2 px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer"
                title="Open Pilot Proficiency, Distance, Rank & Achievement Stickers"
              >
                <span className="text-[10px] text-amber-300 font-semibold">
                  {proficiency.rank.toUpperCase()}
                </span>
                <span className="w-12 h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <span
                    className="block h-full bg-sky-400"
                    style={{ width: `${rankProgress.progressPct}%` }}
                  />
                </span>
                <span className="text-[10px] text-cyan-300">
                  {proficiency.totalDistanceKm.toFixed(1)}km
                </span>
                <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
                  <Medal className="w-3 h-3" aria-hidden="true" />
                  {proficiency.achievements.length}
                </span>
              </button>
            </>
          )}

          <span className="text-slate-500 hidden 2xl:inline" aria-hidden="true">
            ·
          </span>
          <span className="hidden 2xl:inline text-slate-300">
            {formatDMS(vehicle.lat, true)} {formatDMS(vehicle.lng, false)}
          </span>
        </div>

        {/* Click/Touch + Keyboard Pilot Controls (Arrows: Left/Right/Up/Down · PgUp/PgDn: Thrust) */}
        <div
          data-testid="pilot-controls-bar"
          className={`hud-glass flex-wrap sm:flex-nowrap items-center justify-center gap-1 rounded-xl p-1 max-w-full shrink-0 ${
            touchControlsEnabled ? 'hidden sm:flex' : 'flex'
          }`}
        >
          <button
            type="button"
            aria-label="Left (Left Arrow or A)"
            {...holdButtonProps('turnLeft')}
            className={`px-1.5 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
              input.turnLeft
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'bg-white/8 hover:bg-white/15 text-slate-200'
            }`}
            title="Turn / Bank Left (← / A)"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden 2xl:inline">Left</span>
          </button>

          <button
            type="button"
            aria-label="Right (Right Arrow or D)"
            {...holdButtonProps('turnRight')}
            className={`px-1.5 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
              input.turnRight
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'bg-white/8 hover:bg-white/15 text-slate-200'
            }`}
            title="Turn / Bank Right (→ / D)"
          >
            <span className="hidden 2xl:inline">Right</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label={
              vehicle.type === 'helicopter'
                ? 'Up / Ascend (Up Arrow or W)'
                : vehicle.type === 'balloon'
                  ? 'Burner Heat / Climb (Up Arrow or W)'
                  : vehicle.type === 'aeroplane' || vehicle.type === 'fighter'
                    ? 'Pitch Up / Climb (Up Arrow or W)'
                    : 'Accelerate Up (Up Arrow or W)'
            }
            {...holdButtonProps(vehicle.type === 'helicopter' ? 'ascend' : 'pitchUp')}
            className={`px-1.5 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
              (vehicle.type === 'helicopter' ? input.ascend : input.pitchUp)
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'bg-white/8 hover:bg-white/15 text-slate-200'
            }`}
            title="Up (↑ / W)"
          >
            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden 2xl:inline">
              {vehicle.type === 'balloon' ? 'Burn+' : isAircraft ? 'Up' : 'Fwd'}
            </span>
          </button>

          <button
            type="button"
            aria-label={
              vehicle.type === 'helicopter'
                ? 'Down / Descend (Down Arrow or S)'
                : vehicle.type === 'balloon'
                  ? 'Vent / Cool Descent (Down Arrow or S)'
                  : vehicle.type === 'aeroplane' || vehicle.type === 'fighter'
                    ? 'Pitch Down / Descend (Down Arrow or S)'
                    : 'Slow Down (Down Arrow or S)'
            }
            {...holdButtonProps(vehicle.type === 'helicopter' ? 'descend' : 'pitchDown')}
            className={`px-1.5 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
              (vehicle.type === 'helicopter' ? input.descend : input.pitchDown)
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'bg-white/8 hover:bg-white/15 text-slate-200'
            }`}
            title="Down (↓ / S)"
          >
            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden 2xl:inline">
              {vehicle.type === 'balloon' ? 'Cool-' : isAircraft ? 'Down' : 'Slow'}
            </span>
          </button>

          <div className="h-4 w-px bg-white/12 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            aria-label="Thrust Down (Page Down)"
            {...holdButtonProps('throttleDown')}
            className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap font-mono-tabular ${
              input.throttleDown
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'bg-white/8 hover:bg-white/15 text-slate-200'
            }`}
            title="Thrust Down (PageDown / -)"
          >
            <span className="hidden xl:inline">PgDn </span>
            <span className="text-slate-300">Thr-</span>
          </button>

          <button
            type="button"
            aria-label="Thrust Up (Page Up)"
            {...holdButtonProps('throttleUp')}
            className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap font-mono-tabular ${
              input.throttleUp
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'bg-white/8 hover:bg-white/15 text-slate-200'
            }`}
            title="Thrust Up (PageUp / +)"
          >
            <span className="hidden xl:inline">PgUp </span>
            <span className="text-slate-300">Thr+</span>
          </button>

          {isAircraft && (
            <button
              type="button"
              onClick={onToggleLandingGear}
              data-testid="hud-gear-toggle"
              aria-pressed={vehicle.landingGearTarget === 'down'}
              aria-label="Toggle Landing Gear (G)"
              title="Deploy or retract landing gear (G)"
              className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap font-mono-tabular transition-colors ${
                vehicle.landingGearState === 'down'
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : vehicle.landingGearState === 'transitioning'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'bg-white/8 hover:bg-white/15 text-slate-200'
              }`}
            >
              <span>G</span>
              <span className="text-[10.5px]">
                {vehicle.landingGearState === 'down'
                  ? 'Gear DN'
                  : vehicle.landingGearState === 'transitioning'
                    ? 'Transit'
                    : 'Gear UP'}
              </span>
            </button>
          )}

          {vehicle.type === 'helicopter' && (
            <button
              type="button"
              onClick={onToggleHoverLock}
              aria-pressed={input.hoverLock}
              className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                input.hoverLock
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'bg-white/8 hover:bg-white/15 text-slate-200'
              }`}
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hover</span>
            </button>
          )}

          {(isGround || vehicle.type === 'boat') && (
            <button
              type="button"
              aria-label={vehicle.type === 'boat' ? 'Hold idle' : 'Brake'}
              {...holdButtonProps('brake')}
              className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                input.brake
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'bg-white/8 hover:bg-white/15 text-slate-200'
              }`}
            >
              <Anchor className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{vehicle.type === 'boat' ? 'Idle' : 'Brake'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
