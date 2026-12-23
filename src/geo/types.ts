export type ImageryMode = 'satellite' | 'default' | 'topo' | 'night';

export type ImageryFilterMode = 'none' | 'infrared' | 'ndvi' | 'night-lights';

export type VehicleType =
  | 'car'
  | 'bike'
  | 'helicopter'
  | 'boat'
  | 'aeroplane'
  | 'fighter'
  | 'balloon';

export type WeatherMode = 'clear' | 'clouds' | 'rain' | 'storm' | 'snow';

export type PilotCameraView = 'chase' | 'showcase' | 'road' | 'cockpit' | 'cinematic';

export type UnitSystem = 'standard' | 'imperial';

export type AppMode = 'explore' | 'pilot';

export type TerrainExaggeration = 0 | 1 | 1.5 | 2.5;

export interface Landmark {
  id: string;
  name: string;
  regionId: string;
  category: 'peak' | 'water' | 'city' | 'airport' | 'monument';
  lat: number;
  lng: number;
  cameraAlt: number;
  pitch: number;
  heading: number;
}

export interface RegionPreset {
  id: string;
  name: string;
  subtitle: string;
  country: string;
  lat: number;
  lng: number;
  cameraAlt: number;
  pitch: number;
  heading: number;
  baseElevationM: number;
}

export interface RouteWaypoint {
  lng: number;
  lat: number;
  altM: number;
}

export interface WaterPolygon {
  id: string;
  name: string;
  regionId: string;
  surfaceElevM: number;
  avgDepthM: number;
  /** Closed polygon ring of [lng, lat] points */
  polygon: Array<[number, number]>;
}

export interface RoadCorridor {
  id: string;
  name: string;
  regionId: string;
  speedLimitKmh: number;
  /** Polyline of [lng, lat] coordinates tracing a real road */
  points: Array<[number, number]>;
  loop: boolean;
}

export type LandingGearState = 'up' | 'down' | 'transitioning';

export type HudThemeId = 'amber' | 'green' | 'cyber' | 'white';

export type PaintFinishId = 'gloss' | 'metallic' | 'matte' | 'stealth' | 'racing';

export type ApproachProfileMode = 'high-alt-ils' | 'low-alt-tactical';

export type FlapSetting = 0 | 10 | 25 | 40;

export type VehicleVariantId =
  | 'standard'
  | 'bush-stol'
  | 'supersonic-jet'
  | 'stealth-raptor'
  | 'delta-interceptor'
  | 'rescue-chopper'
  | 'hydrofoil-racer'
  | 'rally-awd'
  | 'superbike'
  | 'scenic-montgolfier'
  | 'alpine-explorer';

export interface AutopilotState {
  enabled: boolean;
  hdgHoldDeg: number | null;
  altHoldFt: number | null;
  vsHoldFpm: number | null;
  navMode: boolean;
  approachMode?: boolean;
}

export interface InterceptorMissileState {
  id: string;
  zoneId: string;
  zoneName: string;
  lat: number;
  lng: number;
  altitudeM: number;
  headingDeg: number;
  pitchDeg: number;
  speedKnots: number;
  targetVehicleId: string;
  fuelSec: number;
  status: 'tracking' | 'evaded' | 'impact';
  trail: Array<[number, number, number]>;
  launchedAtSec: number;
}

export interface TrackedVehicle {
  id: string;
  callsign: string;
  name: string;
  type: VehicleType;
  variantId?: VehicleVariantId;
  liveryColor?: string;
  paintFinish?: PaintFinishId;
  regionId: string;
  lat: number;
  lng: number;
  altitudeM: number;
  aglM: number;
  speedKnots: number;
  speedKmh: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  throttle: number; // 0-100
  verticalSpeedFpm: number;
  rudderDeg: number;
  rotorRpm: number; // percentage 0-105
  engineRpm: number; // car/bike RPM (800 - 11500)
  leanDeg: number; // motorcycle lean angle (-40 to +40)
  gradePct: number;
  gearLabel: string;
  /** Retractable landing gear telemetry (aircraft) */
  landingGearState: LandingGearState;
  landingGearTarget: 'up' | 'down';
  landingGearProgress: number; // 0 (retracted/up) .. 1 (extended/down)
  /** Flaps, airbrakes, thrust reverser & elevator trim */
  flapsDeg?: FlapSetting;
  airbrakeActive?: boolean;
  reverserActive?: boolean;
  trimDeg?: number; // -8 .. +8 deg
  autopilot?: AutopilotState;
  /** Aircraft stall & Angle-of-Attack monitoring */
  aoaDeg: number;
  stallSpeedKnots: number;
  stallWarning: boolean;
  isStalling: boolean;
  /** Boat hydrodynamics */
  waveHeightM: number;
  waterDepthM: number;
  waterBodyName: string | null;
  shorelineWarning: boolean;
  /** Ground on-road tracking */
  roadName: string | null;
  laneOffsetM: number;
  onRoadLocked: boolean;
  /** Game-feel telemetry: fuel/battery, engine thermals, G-load & weather hazards */
  fuelPct: number; // 0-100
  engineTempC: number; // 55-130 C
  engineFailed: boolean;
  engineFlameout?: boolean;
  airframeDamagePct?: number; // 0-100
  gearDamaged?: boolean;
  absActive?: boolean;
  groundEffectActive?: boolean;
  etlActive?: boolean;
  vrsWarning?: boolean;
  collectivePct?: number;
  gForce: number; // 0.5-9.5 G total load factor
  verticalG?: number; // signed Nz normal G-load (-2.5 .. +9.5 G)
  lateralG?: number; // signed Ny lateral centrifugal G-load (-2.5 .. +2.5 G)
  turbulenceIntensity: number; // 0-1
  gustCrosswindKnots: number;
  windDirectionDeg: number; // 0-359
  windSpeedKnots: number;
  downdraftFpm: number;
  /** Severe wind shear or convective microburst hazard level */
  windshearAlert?: 'none' | 'windshear' | 'microburst';
  /** True during an active severe microburst downdraft shaft */
  microburstActive?: boolean;
  ifrRestricted: boolean;
  icingLevel: number; // 0-1
  outsideAirTempC: number;
  sensorEffectiveness: number; // 0.35-1.0
  terrainPullUp: boolean;
  geofenceBreach: boolean;
  geofenceZoneName: string | null;
  geofenceProximity: number; // 0 (far) .. 1 (center of restricted zone)
  geofenceClassification: 'verified-airspace' | 'simulation-zone' | null;
  /** Hot Air Balloon burner envelope temperature in Celsius (45..135) */
  burnerTempC?: number;
  /** True when Supersonic Jet Fighter afterburner stage is lit */
  afterburnerActive?: boolean;
  /** Countermeasure decoy flares remaining for restricted-zone missile evasion */
  flaresRemaining?: number;
  /** Radar Warning Receiver lock buildup (0..1) inside restricted airspace before SAM launch */
  rwrLockPct?: number;
  /** Crash & recovery state */
  crashed?: boolean;
  crashReason?: string | null;
  route: RouteWaypoint[];
  routeIndex: number;
  routeProgress: number; // 0-1 along current segment
  trail: Array<[number, number, number]>; // [lng, lat, altM]
  color: string;
  status: string;
}

export interface InterpolatedVehiclePose {
  lat: number;
  lng: number;
  altitudeM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  leanDeg: number;
  speedKnots: number;
  speedKmh: number;
}

export interface PilotInput {
  pitchUp: boolean;
  pitchDown: boolean;
  turnLeft: boolean;
  turnRight: boolean;
  throttleUp: boolean;
  throttleDown: boolean;
  ascend: boolean;
  descend: boolean;
  brake: boolean;
  hoverLock: boolean;
  gearToggle?: boolean;
  analogRoll?: number; // -1..+1 from Gamepad or virtual touch yoke
  analogPitch?: number; // -1..+1
  analogThrottle?: number; // 0..100 override
}

export type WindAltitudeLayer = 'all' | 'low' | 'mid' | 'jetstream';

export interface EnvironmentState {
  weather: WeatherMode;
  timeOfDayHours: number; // 0.0 to 24.0
  /** When true, day-night cycle tracks real-world global UTC sun position for the active coordinates */
  realtimeSun: boolean;
  /** When true, animates timeOfDayHours continuously in a 24-hour sun cycle timelapse */
  sunTimelapse: boolean;
  /** Speed multiplier for the 24-hour sun cycle timelapse (1, 2, or 4) */
  sunTimelapseSpeed: number;
  /** Toggle live Tactical Overlay showing terrain slope gradients & landing zones in Explorer mode */
  tacticalOverlay: boolean;
  /** Toggle floating 3D labels (ID & live altitude) above tracked vehicles */
  showVehicleLabels: boolean;
  /** Rayleigh atmospheric haze density multiplier: 0 = Clear, 0.5 = Misty, 1.0 = Heavy Fog */
  hazeDensity: number;
  /** Global terrain shadow intensity: 0 = Off/Soft, 0.6 = Balanced, 1.0 = Deep Sharp */
  shadowIntensity: number;
  onRoadMode: boolean;
  pilotCameraView: PilotCameraView;
  unitSystem: UnitSystem;
  showCorridors: boolean;
  /** Visual layers & realism toggles */
  windParticlesEnabled?: boolean;
  windAltitudeLayer?: WindAltitudeLayer;
  windSpeedOverrideKnots?: number | null;
  windDirectionOverrideDeg?: number | null;
  turbulenceOverride?: number | null;
  windDensityScale?: number;
  volumetricCloudsEnabled?: boolean;
  contrailsEnabled?: boolean;
  runwayLightsEnabled?: boolean;
  searchlightEnabled?: boolean;
  approachMode?: ApproachProfileMode;
  /** Dedicated Night-Vision (NVG) green phosphor monochrome EFIS/HUD filter */
  nvgMode?: boolean;
  /** Composite spectral / thermal / NDVI / nighttime lights imagery filter layer */
  imageryFilter?: ImageryFilterMode;
}

export type SlopeCategory = 'flat' | 'moderate' | 'steep';

export interface SlopeSample {
  lat: number;
  lng: number;
  elevM: number;
  slopeDeg: number;
  gradePct: number;
  aspectDeg: number;
  aspectLabel: string;
  category: SlopeCategory;
  colorHex: string;
}

export interface LandingZoneCandidate {
  id: string;
  label: string;
  lat: number;
  lng: number;
  elevM: number;
  slopeDeg: number;
  maxNeighborSlopeDeg: number;
  suitabilityPct: number;
  radiusM: number;
  status: 'SUITABLE' | 'CAUTION' | 'HAZARD';
  distanceFromCenterM: number;
}

export interface TacticalAnalysisResult {
  centerLat: number;
  centerLng: number;
  centerSlope: SlopeSample;
  gridCells: Array<
    SlopeSample & {
      halfSpanLat: number;
      halfSpanLng: number;
    }
  >;
  landingZones: LandingZoneCandidate[];
}

export interface CachedRegionRecord {
  id: string;
  name: string;
  tileCount: number;
  estimatedBytes: number;
  minZoom: number;
  maxZoom: number;
  cachedAt: string;
}

export interface CacheStats {
  tileCount: number;
  estimatedBytes: number;
  cachedRegions: CachedRegionRecord[];
  isCaching: boolean;
  progress: number;
  offlineMode: boolean;
  lastError: string | null;
}

export interface CameraTelemetry {
  lat: number;
  lng: number;
  cameraAltitudeM: number;
  terrainElevationM: number;
  headingDeg: number;
  pitchDeg: number;
  scaleMeters: number;
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface VehicleTelemetrySample {
  /** Timestamp in ms (performance.now or Date.now) */
  t: number;
  /** Elapsed seconds label for chart inspection */
  elapsedSec: number;
  altitudeM: number;
  speedKnots: number;
  speedKmh: number;
}

export type GyroscopeStatus = 'off' | 'active' | 'denied' | 'unsupported';

export interface TerrainWaypoint {
  id: string;
  index: number;
  label: string;
  lat: number;
  lng: number;
  /** Raw un-exaggerated terrain elevation at this point (m) */
  elevationM: number;
  /** Target 3D flight/drive/sail altitude (m) for the tracked vehicle */
  targetAltM: number;
}

export type SkillId = 'advancedStability' | 'fuelEfficiency' | 'enhancedHud';

export interface PilotSkills {
  advancedStability: number; // 0..3
  fuelEfficiency: number; // 0..3
  enhancedHud: number; // 0..3
}

export interface PilotProficiencyState {
  xp: number;
  flightHours: number;
  totalDistanceKm: number;
  landingsCount: number;
  avgLandingPrecisionPct: number;
  lastLandingScorePct: number | null;
  rank: 'Cadet' | 'Navigator' | 'Captain' | 'Ace';
  skills: PilotSkills;
  achievements: string[];
}

export interface BlackboxSample {
  tSec: number;
  lat: number;
  lng: number;
  altitudeM: number;
  aglM: number;
  speedKnots: number;
  speedKmh: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  throttle: number;
  gForce: number;
  engineTempC: number;
  fuelPct: number;
  verticalSpeedFpm: number;
  input: PilotInput;
}

export interface BlackboxSessionReport {
  durationSec: number;
  maxSpeedKnots: number;
  maxSpeedKmh: number;
  maxAltitudeM: number;
  distanceKm: number;
}

export interface BlackboxEvent {
  id: string;
  type: 'landing' | 'crash' | 'overheat' | 'manual';
  title: string;
  summary: string;
  pilotCallsign: string;
  vehicleCallsign: string;
  vehicleType: VehicleType;
  recordedAt: string;
  samples: BlackboxSample[];
  report: BlackboxSessionReport;
}

export interface AirportRunway {
  icao: string;
  name: string;
  regionId: string;
  lat: number;
  lng: number;
  headingDeg: number;
  lengthM: number;
  widthM: number;
  elevationM: number;
  ilsFreqMhz?: string;
  ilsIdent?: string;
  approachSystem?: string;
  glideSlopeDeg?: number;
  runwayPrimaryLabel?: string;
  runwayReciprocalLabel?: string;
  challengeTag?: 'EXTREME' | 'STEEP' | 'SHORT' | 'CROSSWIND' | 'TERRAIN';
}

export interface RestrictedZone {
  id: string;
  name: string;
  regionId: string;
  lat: number;
  lng: number;
  radiusM: number;
  maxAltM: number;
  severity: 'restricted' | 'prohibited';
  classification: 'verified-airspace' | 'simulation-zone';
}

export interface AtcMessage {
  id: string;
  icao: string;
  facility: string;
  frequencyMhz: string;
  text: string;
  timestamp: string;
}

export type VrModeStatus = 'off' | 'preview-stereo' | 'webxr-active' | 'error';

export type MultiplayerRoomMode = 'freeflight' | 'race' | 'formation';

export interface RaceLeaderboardEntry {
  pilotId: string;
  callsign: string;
  checkpointIdx: number;
  elapsedMs: number;
  finished: boolean;
  formationBonusXp: number;
}

export interface MultiplayerSessionInfo {
  code: string;
  sessionName: string;
  hostCallsign: string;
  regionId: string;
  isPrivate: boolean;
  roomMode?: MultiplayerRoomMode;
  createdAt: number;
  playerCount: number;
}

export interface RemotePlayerState {
  pilotId: string;
  callsign: string;
  vehicleType: VehicleType;
  lat: number;
  lng: number;
  altitudeM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  speedKnots: number;
  color: string;
  regionId: string;
  updatedAt: number;
}

export interface SessionChatMessage {
  id: string;
  pilotId: string;
  callsign: string;
  text: string;
  sentAt: number;
}

export interface GlobeBookmark {
  id: string;
  name: string;
  lat: number;
  lng: number;
  altitudeM: number;
  headingDeg: number;
  pitchDeg: number;
  createdAt: string;
}

export interface MissionCheckpoint {
  id: string;
  index: number;
  label: string;
  lat: number;
  lng: number;
  targetAltM: number;
  radiusM: number;
  kind: 'gate' | 'landing-zone' | 'intercept' | 'cargo-drop';
}

export type HudDensityMode = 'minimal' | 'tactical' | 'full';

export interface MissionDefinition {
  id: string;
  title: string;
  category: 'slalom-race' | 'rescue-medevac' | 'ils-training' | 'maritime-intercept' | 'rally-trial';
  regionId: string;
  vehicleType: VehicleType;
  difficulty: 'Cadet' | 'Tactical' | 'Ace';
  briefing: string;
  weatherOverride?: WeatherMode;
  timeOverrideHours?: number;
  rewardXp: number;
  parTimeSec: number;
  checkpoints: MissionCheckpoint[];
  isCustom?: boolean;
}

export interface ActiveMissionState {
  mission: MissionDefinition;
  currentIndex: number;
  startedAtMs: number;
  elapsedSec: number;
  splitTimesSec: number[];
  completed: boolean;
  bestTimesSec: Record<string, number>;
  lastDropAccuracyPct: number | null;
  cargoDropped: boolean;
}

export interface FlightPlanDocument {
  id: string;
  name: string;
  originIcao: string;
  destinationIcao: string;
  cruiseAltFt: number;
  procedurePreset: 'DIRECT' | 'SID-MOUNTAIN' | 'STAR-ILS';
  waypoints: TerrainWaypoint[];
}

export interface LiveMetarReport {
  regionId: string;
  stationLabel: string;
  rawMetar: string;
  temperatureC: number;
  windDirectionDeg: number;
  windSpeedKnots: number;
  visibilityKm: number;
  cloudCoverPct: number;
  weatherMode: WeatherMode;
  fetchedAt: string;
  source: 'live-open-meteo' | 'offline-sim';
}

export interface PhotoModeSettings {
  active: boolean;
  fovDeg: number;
  vignettePct: number;
  hideHud: boolean;
}

export interface AdaptiveQualityProfile {
  enabled: boolean;
  targetFps: 30 | 60;
  currentFps: number;
  terrainSse: number;
  particleDensity: number; // 0.35 .. 1.0
  tierLabel: 'Ultra' | 'Balanced' | 'Performance';
}

