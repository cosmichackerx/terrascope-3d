import { memo, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Compass,
  Crosshair,
  Globe2,
  Layers,
  MapPin,
  Minus,
  Moon,
  Navigation,
  Pause,
  Plane,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  Sunrise,
  Sunset,
  Tag,
  Trash2,
  Wind,
  Wrench,
  X,
} from 'lucide-react';
import { getImageryFilterSpec, IMAGERY_FILTER_OPTIONS } from '../geo/imageryFilters';
import { formatDistance, formatDMS, parseCoordinateQuery } from '../geo/geodesy';
import {
  geocodePlaceOnline,
  REGION_PRESETS,
  searchLocations,
  type LocationSearchResult,
} from '../geo/regions';
import { computeSolarLighting, formatTimeOfDay } from '../geo/waterAndRoads';
import { computeRealTimeSolarPosition } from '../geo/solarPosition';
import {
  computeTerrainShadowParams,
  getHazeConditionLabel,
} from '../geo/atmosphereMath';
import { computeWaypointPathStats, formatEtaSeconds } from '../geo/waypoints';
import { resolveWindAltitudeBandSpec } from '../geo/windParticles';
import type {
  AdaptiveQualityProfile,
  CacheStats,
  CameraTelemetry,
  EnvironmentState,
  GlobeBookmark,
  ImageryFilterMode,
  ImageryMode,
  LandingZoneCandidate,
  LiveMetarReport,
  PilotCameraView,
  RegionPreset,
  RemotePlayerState,
  TacticalAnalysisResult,
  TerrainExaggeration,
  TerrainWaypoint,
  TrackedVehicle,
  VehicleTelemetrySample,
  WeatherMode,
  WindAltitudeLayer,
} from '../geo/types';
import type { PerfTelemetrySample } from '../geo/adaptiveQuality';
import { CircularRadarMinimap } from './CircularRadarMinimap';
import { ExplorerToolDrawer } from './ExplorerToolDrawer';
import { PerfMonitorPanel } from './PerfMonitorPanel';
import { TacticalOverlay } from './TacticalOverlay';
import { VehicleTelemetryChart } from './VehicleTelemetryChart';

interface ExplorerOverlaysProps {
  imageryMode: ImageryMode;
  showLabels: boolean;
  terrainExaggeration: TerrainExaggeration;
  environment: EnvironmentState;
  telemetry: CameraTelemetry;
  cacheStats: CacheStats;
  vehicles: TrackedVehicle[];
  activeRegionId: string;
  followVehicle: boolean;
  selectedVehicle: TrackedVehicle | null;
  telemetryHistory: VehicleTelemetrySample[];
  tacticalAnalysis: TacticalAnalysisResult | null;
  waypoints: TerrainWaypoint[];
  waypointMode: boolean;
  fleetOpen: boolean;
  cacheOpen: boolean;
  remotePlayers?: RemotePlayerState[];
  mpSessionCode?: string | null;
  liveMetar?: LiveMetarReport | null;
  syncingMetar?: boolean;
  adaptiveQuality?: AdaptiveQualityProfile;
  isSoftwareGl?: boolean;
  perfMonitorOpen?: boolean;
  perfSample?: PerfTelemetrySample | null;
  perfHistoryMs?: number[];
  onTogglePerfMonitor?: () => void;
  onToggleAdaptiveQuality?: () => void;
  onSyncLiveMetar?: () => void;
  onOpenMissions?: () => void;
  onOpenFlightPlan?: () => void;
  onTogglePhotoMode?: () => void;
  onToggleDefaultSatellite: () => void;
  onSelectImageryMode: (mode: ImageryMode) => void;
  onToggleLabels: () => void;
  onCycleTerrainExaggeration: () => void;
  onToggleWeatherQuick: () => void;
  onUpdateEnvironment: (patch: Partial<EnvironmentState>) => void;
  onSelectRegion: (region: RegionPreset) => void;
  onFlyToCoordinates: (lat: number, lng: number, altM: number, label: string) => void;
  onToggleWaypointMode: () => void;
  onUndoWaypoint: () => void;
  onClearWaypoints: () => void;
  onApplyWaypointsToVehicle: () => void;
  onTrackVehicle: (vehicle: TrackedVehicle) => void;
  onSelectRemotePlayer?: (player: RemotePlayerState) => void;
  onToggleFleet: () => void;
  onToggleCache: () => void;
  onOpenMultiplayer?: () => void;
  onLaunchPilot: () => void;
  onStopFollow: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetNorth: () => void;
  onTogglePitch3D: () => void;
  bookmarks: GlobeBookmark[];
  onSaveBookmark: (name: string) => void;
  onRecallBookmark: (bookmark: GlobeBookmark) => void;
  onDeleteBookmark: (id: string) => void;
}

const IMAGERY_OPTIONS: Array<{ mode: ImageryMode; label: string; desc: string }> = [
  { mode: 'satellite', label: 'Satellite', desc: 'Esri World Imagery' },
  { mode: 'default', label: 'Default Map', desc: 'OpenStreetMap Streets' },
  { mode: 'topo', label: 'Topographic', desc: 'OpenTopoMap Contours' },
  { mode: 'night', label: 'Night Tactical', desc: 'CARTO Dark Matter' },
];

const WEATHER_OPTIONS: Array<{ mode: WeatherMode; label: string; icon: typeof Sun }> = [
  { mode: 'clear', label: 'Clear', icon: Sun },
  { mode: 'clouds', label: 'Clouds', icon: Cloud },
  { mode: 'rain', label: 'Rain', icon: CloudRain },
  { mode: 'storm', label: 'Storm', icon: CloudLightning },
  { mode: 'snow', label: 'Snow', icon: CloudSnow },
];

const TIME_PRESETS: Array<{ label: string; hours: number; icon: typeof Sun }> = [
  { label: 'Dawn', hours: 6.0, icon: Sunrise },
  { label: 'Noon', hours: 12.5, icon: Sun },
  { label: 'Sunset', hours: 18.25, icon: Sunset },
  { label: 'Night', hours: 22.5, icon: Moon },
];

function WeatherIcon({ mode, className }: { mode: WeatherMode; className?: string }) {
  switch (mode) {
    case 'clear':
      return <Sun className={className} aria-hidden="true" />;
    case 'clouds':
      return <Cloud className={className} aria-hidden="true" />;
    case 'rain':
      return <CloudRain className={className} aria-hidden="true" />;
    case 'storm':
      return <CloudLightning className={className} aria-hidden="true" />;
    case 'snow':
      return <CloudSnow className={className} aria-hidden="true" />;
  }
}

export const ExplorerOverlays = memo(function ExplorerOverlays({
  imageryMode,
  showLabels,
  terrainExaggeration,
  environment,
  telemetry,
  cacheStats,
  vehicles,
  activeRegionId,
  followVehicle,
  selectedVehicle,
  telemetryHistory,
  tacticalAnalysis,
  waypoints,
  waypointMode,
  fleetOpen,
  cacheOpen,
  remotePlayers = [],
  mpSessionCode = null,
  liveMetar = null,
  syncingMetar = false,
  adaptiveQuality,
  isSoftwareGl = false,
  perfMonitorOpen = false,
  perfSample = null,
  perfHistoryMs = [],
  onTogglePerfMonitor,
  onToggleAdaptiveQuality,
  onSyncLiveMetar,
  onOpenMissions,
  onOpenFlightPlan,
  onTogglePhotoMode,
  onToggleDefaultSatellite,
  onSelectImageryMode,
  onToggleLabels,
  onCycleTerrainExaggeration,
  onToggleWeatherQuick,
  onUpdateEnvironment,
  onSelectRegion,
  onFlyToCoordinates,
  onToggleWaypointMode,
  onUndoWaypoint,
  onClearWaypoints,
  onApplyWaypointsToVehicle,
  onTrackVehicle,
  onSelectRemotePlayer,
  onToggleFleet,
  onToggleCache,
  onOpenMultiplayer,
  onLaunchPilot,
  onStopFollow,
  onZoomIn,
  onZoomOut,
  onResetNorth,
  onTogglePitch3D,
  bookmarks,
  onSaveBookmark,
  onRecallBookmark,
  onDeleteBookmark,
}: ExplorerOverlaysProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [globalResults, setGlobalResults] = useState<LocationSearchResult[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);
  const [regionMenuOpen, setRegionMenuOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [envOpen, setEnvOpen] = useState(false);
  const [envTab, setEnvTab] = useState<'weather' | 'wind'>('weather');
  const [toolsDrawerOpen, setToolsDrawerOpen] = useState(false);
  const [telemetryChartOpen, setTelemetryChartOpen] = useState(false);

  const activeRegionShortName = useMemo(() => {
    const found = REGION_PRESETS.find((r) => r.id === activeRegionId) ?? REGION_PRESETS[0];
    return found.name.split(' — ')[0].replace(' & Margalla Hills', '');
  }, [activeRegionId]);

  const activeToolsCount = useMemo(() => {
    let count = 0;
    if (waypointMode || waypoints.length > 0) count += 1;
    if (environment.tacticalOverlay) count += 1;
    if (perfMonitorOpen) count += 1;
    if (cacheStats.offlineMode) count += 1;
    if (mpSessionCode) count += 1;
    return count;
  }, [
    waypointMode,
    waypoints.length,
    environment.tacticalOverlay,
    perfMonitorOpen,
    cacheStats.offlineMode,
    mpSessionCode,
  ]);

  const windLayer: WindAltitudeLayer = environment.windAltitudeLayer ?? 'all';
  const windBandSpec = useMemo(
    () =>
      resolveWindAltitudeBandSpec(
        windLayer,
        telemetry.terrainElevationM,
        telemetry.cameraAltitudeM,
        false,
      ),
    [windLayer, telemetry.terrainElevationM, telemetry.cameraAltitudeM],
  );
  const windSpeedDisplay = Math.round(
    environment.windSpeedOverrideKnots ?? selectedVehicle?.windSpeedKnots ?? 24,
  );
  const windDirDisplay = Math.round(
    environment.windDirectionOverrideDeg ?? selectedVehicle?.windDirectionDeg ?? 235,
  );
  const windTurbPctDisplay = Math.round(
    (environment.turbulenceOverride ?? selectedVehicle?.turbulenceIntensity ?? 0.25) * 100,
  );

  const activeFilterMode: ImageryFilterMode = environment.imageryFilter ?? 'none';
  const activeFilterSpec = useMemo(
    () => getImageryFilterSpec(activeFilterMode),
    [activeFilterMode],
  );

  const waypointStats = useMemo(
    () => computeWaypointPathStats(selectedVehicle, waypoints),
    [selectedVehicle, waypoints],
  );

  const localResults = useMemo(() => searchLocations(searchQuery), [searchQuery]);
  const parsedCoords = useMemo(() => parseCoordinateQuery(searchQuery), [searchQuery]);

  // Live zero-API-key OpenStreetMap Nominatim global geocoding fallback when searching custom places
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3 || parsedCoords || cacheStats.offlineMode || localResults.length >= 3) {
      setGlobalResults([]);
      setSearchingGlobal(false);
      return;
    }

    const controller = new AbortController();
    setSearchingGlobal(true);
    const timer = window.setTimeout(() => {
      void geocodePlaceOnline(trimmed, controller.signal).then((res) => {
        if (!controller.signal.aborted) {
          setGlobalResults(res);
          setSearchingGlobal(false);
        }
      });
    }, 340);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, parsedCoords, cacheStats.offlineMode, localResults.length]);

  const searchResults = useMemo(() => {
    if (globalResults.length === 0) return localResults;
    const seen = new Set(localResults.map((r) => r.title.toLowerCase()));
    const extra = globalResults.filter((g) => !seen.has(g.title.toLowerCase()));
    return [...localResults, ...extra].slice(0, 10);
  }, [localResults, globalResults]);

  const solarLatBucket = Math.round(telemetry.lat * 2) * 0.5;
  const solarLngBucket = Math.round(telemetry.lng * 2) * 0.5;
  const liveSolarPosition = useMemo(
    () =>
      environment.realtimeSun
        ? computeRealTimeSolarPosition(new Date(), solarLatBucket, solarLngBucket)
        : null,
    [environment.realtimeSun, environment.timeOfDayHours, solarLatBucket, solarLngBucket],
  );

  const solar = useMemo(
    () => computeSolarLighting(environment.timeOfDayHours),
    [environment.timeOfDayHours],
  );

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedCoords) {
      onFlyToCoordinates(
        parsedCoords.lat,
        parsedCoords.lng,
        6200,
        `${parsedCoords.lat.toFixed(4)}, ${parsedCoords.lng.toFixed(4)}`,
      );
      setSearchFocused(false);
      return;
    }
    if (searchResults.length > 0) {
      const first = searchResults[0];
      const preset = REGION_PRESETS.find((r) => `region-${r.id}` === first.id);
      if (preset) {
        onSelectRegion(preset);
      } else {
        onFlyToCoordinates(first.lat, first.lng, first.cameraAlt, first.title);
      }
      setSearchQuery(first.title);
      setSearchFocused(false);
      return;
    }
    if (searchQuery.trim().length >= 3 && !cacheStats.offlineMode) {
      setSearchingGlobal(true);
      const fetched = await geocodePlaceOnline(searchQuery.trim());
      setSearchingGlobal(false);
      setGlobalResults(fetched);
      if (fetched.length > 0) {
        const first = fetched[0];
        onFlyToCoordinates(first.lat, first.lng, first.cameraAlt, first.title);
        setSearchQuery(first.title);
        setSearchFocused(false);
      }
    }
  };

  return (
    <>
      {/* Top Floating Explorer Toolbar */}
      <header className="fixed top-2.5 inset-x-2.5 sm:inset-x-3 z-30 flex items-center justify-between gap-2 pointer-events-none">
        {/* Left Zone: Brand + Search */}
        <div className="flex items-center gap-1.5 pointer-events-auto min-w-0 shrink">
          <div className="flex items-center gap-2 hud-glass rounded-xl px-2 sm:px-2.5 h-9 sm:h-10 shrink-0">
            <img
              src="/terrascope-icon.png"
              alt="TerraScope 3D"
              referrerPolicy="no-referrer"
              className="w-6 h-6 rounded-lg object-cover shrink-0 border border-sky-400/30 shadow-[0_0_12px_rgba(56,189,248,0.2)]"
            />
            <span className="text-[13px] font-semibold tracking-tight text-white whitespace-nowrap hidden md:inline">
              TerraScope <span className="text-sky-400">3D</span>
            </span>
          </div>

          {/* Mobile compact search toggle */}
          <button
            type="button"
            onClick={() => {
              setMobileSearchOpen((o) => !o);
              setSearchFocused(true);
            }}
            aria-label="Search places or coordinates"
            aria-expanded={mobileSearchOpen}
            className={`sm:hidden hud-btn inline-flex items-center justify-center w-9 h-9 rounded-xl cursor-pointer shrink-0 ${
              mobileSearchOpen
                ? 'bg-sky-500 border border-sky-300 text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.3)]'
                : 'hud-glass text-slate-200 hover:text-white'
            }`}
          >
            <Search className="w-4 h-4" aria-hidden="true" />
          </button>

          {/* Desktop / Tablet inline search */}
          <div className="relative hidden sm:block sm:w-[150px] md:w-[160px] lg:w-[200px] xl:w-[250px] 2xl:w-[290px] shrink">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search places or lat, lng"
                aria-label="Search places or coordinates"
                className="w-full h-9 sm:h-10 pl-8 pr-7 rounded-xl hud-glass text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-400/70 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer p-0.5"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </form>

            {searchFocused && (
              <div className="absolute top-12 left-0 right-0 sm:min-w-[270px] hud-glass-elevated rounded-xl overflow-hidden z-40">
                <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 text-[11px] text-slate-400">
                  <span className="font-medium tracking-wide uppercase text-[10px]">Regions & Landmarks</span>
                  <button
                    type="button"
                    onClick={() => setSearchFocused(false)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                {parsedCoords && (
                  <button
                    type="button"
                    onClick={() => {
                      onFlyToCoordinates(
                        parsedCoords.lat,
                        parsedCoords.lng,
                        6200,
                        `${parsedCoords.lat.toFixed(4)}, ${parsedCoords.lng.toFixed(4)}`,
                      );
                      setSearchFocused(false);
                    }}
                    className="w-full px-3 py-2.5 text-left hover:bg-sky-500/15 flex items-center gap-2.5 border-b border-white/8 cursor-pointer"
                  >
                    <MapPin className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                    <div>
                      <div className="text-xs font-medium text-white font-mono-tabular">
                        Fly to {parsedCoords.lat.toFixed(4)}, {parsedCoords.lng.toFixed(4)}
                      </div>
                      <div className="text-[11px] text-slate-400">Direct coordinate navigation</div>
                    </div>
                  </button>
                )}

                <div className="max-h-64 overflow-y-auto terra-scroll divide-y divide-white/6">
                  {searchingGlobal && searchResults.length === 0 ? (
                    <div className="px-3 py-5 text-center text-xs text-slate-400">
                      Searching global places…
                    </div>
                  ) : searchResults.length === 0 && !parsedCoords ? (
                    <div className="px-3 py-5 text-center text-xs text-slate-400">
                      No matching places. Try “Burj Khalifa”, “Matterhorn”, or coordinates like “33.74, 73.05”.
                    </div>
                  ) : (
                    searchResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          const preset = REGION_PRESETS.find((r) => `region-${r.id}` === item.id);
                          if (preset) {
                            onSelectRegion(preset);
                          } else {
                            onFlyToCoordinates(item.lat, item.lng, item.cameraAlt, item.title);
                          }
                          setSearchQuery(item.title);
                          setSearchFocused(false);
                        }}
                        className="w-full px-3 py-2.5 text-left hover:bg-white/8 transition-colors flex items-center gap-2.5 cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-100 truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">{item.subtitle}</div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
                {/* Compact Region Switcher */}
                <div className="relative hidden md:block">
                  <button
                    type="button"
                    data-testid="region-selector-btn"
                    aria-expanded={regionMenuOpen}
                    onClick={() => {
                      setRegionMenuOpen((o) => !o);
                      setLayersOpen(false);
                      setEnvOpen(false);
                      setToolsDrawerOpen(false);
                    }}
                    className={`hud-btn inline-flex items-center gap-1.5 h-9 sm:h-10 px-2.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                      regionMenuOpen
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'hud-glass text-slate-100 hover:border-white/25'
                    }`}
                    title="Jump to a global 3D terrain region"
                  >
                    <Globe2 className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                    <span className="max-w-[110px] truncate">{activeRegionShortName}</span>
                    <ChevronDown className="w-3 h-3 opacity-70" aria-hidden="true" />
                  </button>

                  {regionMenuOpen && (
                    <div
                      data-testid="region-selector-menu"
                      className="absolute top-12 left-0 w-56 hud-glass-elevated rounded-xl p-1.5 z-40 space-y-0.5"
                    >
                      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Global 3D Regions
                      </div>
                      {REGION_PRESETS.map((r) => {
                        const active = activeRegionId === r.id;
                        const label = r.name.split(' — ')[0].replace(' & Margalla Hills', '');
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => {
                              onSelectRegion(r);
                              setRegionMenuOpen(false);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between cursor-pointer ${
                              active
                                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                                : 'text-slate-200 hover:bg-white/8 border border-transparent'
                            }`}
                          >
                            <span className="truncate">{label}</span>
                            {active && <Check className="w-3.5 h-3.5 text-sky-300 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Zone: Imagery/Layers, Atmosphere & Wind, Tools Drawer, Fleet, Pilot CTA */}
              <div className="flex items-center gap-1.5 pointer-events-auto shrink-0">
                {/* Primary Default / Satellite Quick Toggle + Layers & Spectral Menu */}
                <div className="relative flex items-center hud-glass rounded-xl p-0.5 sm:p-1 h-9 sm:h-10">
                  <button
                    type="button"
                    onClick={onToggleDefaultSatellite}
                    data-testid="toggle-imagery-btn"
                    className="hud-btn px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-medium bg-white/10 hover:bg-white/16 text-white cursor-pointer whitespace-nowrap shrink-0"
                    title="Switch between Satellite and Default map imagery"
                  >
                    <span className="xl:hidden">
                      {imageryMode === 'satellite'
                        ? 'Sat'
                        : imageryMode === 'default'
                          ? 'Map'
                          : imageryMode === 'topo'
                            ? 'Topo'
                            : 'Dark'}
                    </span>
                    <span className="hidden xl:inline">
                      {imageryMode === 'satellite'
                        ? 'Satellite'
                        : imageryMode === 'default'
                          ? 'Default Map'
                          : imageryMode === 'topo'
                            ? 'Topographic'
                            : 'Night'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLayersOpen((o) => !o);
                      setEnvOpen(false);
                      setRegionMenuOpen(false);
                      setToolsDrawerOpen(false);
                    }}
                    data-testid="open-layers-menu-btn"
                    aria-label="Open map layers and spectral filters menu"
                    aria-expanded={layersOpen}
                    className={`hud-btn p-1.5 ml-0.5 rounded-lg cursor-pointer inline-flex items-center gap-1 ${
                      layersOpen
                        ? 'bg-sky-500 text-slate-950'
                        : activeFilterMode !== 'none'
                          ? 'text-cyan-300 bg-cyan-500/15'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                  </button>

                  {layersOpen && (
                    <div
                      data-testid="imagery-filter-menu"
                      className="fixed top-[54px] left-3 right-3 sm:absolute sm:top-12 sm:left-auto sm:right-0 sm:w-68 hud-glass-elevated rounded-xl p-2 z-40 space-y-1 max-h-[calc(100vh-80px)] overflow-y-auto terra-scroll"
                    >
                      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Base Imagery Layer
                      </div>
                      {IMAGERY_OPTIONS.map((opt) => {
                        const active = imageryMode === opt.mode;
                        return (
                          <button
                            key={opt.mode}
                            type="button"
                            onClick={() => {
                              onSelectImageryMode(opt.mode);
                              setLayersOpen(false);
                            }}
                            className={`w-full px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer flex items-center justify-between ${
                              active
                                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                                : 'hover:bg-white/8 text-slate-200 border border-transparent'
                            }`}
                          >
                            <div>
                              <div className="text-xs font-medium">{opt.label}</div>
                              <div className="text-[11px] text-slate-400">{opt.desc}</div>
                            </div>
                            {active && <span className="text-[11px] font-semibold">Active</span>}
                          </button>
                        );
                      })}
                      <div className="h-px bg-white/10 my-1" />
                      <div className="px-2 pt-0.5 pb-1">
                        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                          <span>Spectral &amp; Night Filter</span>
                          {activeFilterMode !== 'none' && (
                            <button
                              type="button"
                              data-testid="imagery-filter-reset-btn"
                              onClick={() => {
                                onUpdateEnvironment({ imageryFilter: 'none' });
                                setLayersOpen(false);
                              }}
                              className="text-sky-300 hover:text-sky-200 cursor-pointer normal-case"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {IMAGERY_FILTER_OPTIONS.map((opt) => {
                            const active = activeFilterMode === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                data-testid={`imagery-filter-opt-${opt.id}`}
                                aria-pressed={active}
                                onClick={() => {
                                  onUpdateEnvironment({ imageryFilter: opt.id });
                                  setLayersOpen(false);
                                }}
                                className={`py-1 px-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                  active
                                    ? 'bg-cyan-500 text-slate-950'
                                    : 'bg-white/8 text-slate-200 hover:bg-white/14'
                                }`}
                              >
                                {opt.id === 'none' ? 'Std' : opt.badgeText}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                <div className="h-px bg-white/10 my-1" />
                <button
                  type="button"
                  onClick={onToggleLabels}
                  className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-white/8 text-xs text-slate-200 flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    <span>Place Labels</span>
                  </span>
                  <span className="font-mono-tabular text-[11px] text-sky-400">
                    {showLabels ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="layers-vehicle-labels-toggle"
                  onClick={() =>
                    onUpdateEnvironment({ showVehicleLabels: !environment.showVehicleLabels })
                  }
                  className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-white/8 text-xs text-slate-200 flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    <span>Vehicle Labels</span>
                  </span>
                  <span className="font-mono-tabular text-[11px] text-sky-400">
                    {environment.showVehicleLabels ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="layers-tactical-toggle"
                  onClick={() =>
                    onUpdateEnvironment({ tacticalOverlay: !environment.tacticalOverlay })
                  }
                  className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-white/8 text-xs text-slate-200 flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Crosshair className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    <span>Tactical Slope &amp; LZs</span>
                  </span>
                  <span className="font-mono-tabular text-[11px] text-emerald-400">
                    {environment.tacticalOverlay ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="layers-wind-particles-toggle"
                  onClick={() =>
                    onUpdateEnvironment({
                      windParticlesEnabled: environment.windParticlesEnabled === false,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-white/8 text-xs text-slate-200 flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Wind className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                    <span>3D Wind Streams</span>
                  </span>
                  <span className="font-mono-tabular text-[11px] text-cyan-300">
                    {environment.windParticlesEnabled !== false ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="layers-volumetric-clouds-toggle"
                  onClick={() =>
                    onUpdateEnvironment({
                      volumetricCloudsEnabled: environment.volumetricCloudsEnabled === false,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-white/8 text-xs text-slate-200 flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Cloud className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />
                    <span>Volumetric Clouds</span>
                  </span>
                  <span className="font-mono-tabular text-[11px] text-sky-300">
                    {environment.volumetricCloudsEnabled !== false ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Unified Weather, Sun Lighting & 3D Wind Shear Popover */}
          <div className="relative flex items-center hud-glass rounded-xl p-0.5 sm:p-1 h-9 sm:h-10">
            <button
              type="button"
              onClick={onToggleWeatherQuick}
              data-testid="toggle-weather-btn"
              aria-label={`Toggle weather overlay, currently ${environment.weather}`}
              className={`hidden sm:inline-flex hud-btn items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                environment.weather !== 'clear'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
              title={`Weather: ${environment.weather} (click to cycle)`}
            >
              <WeatherIcon mode={environment.weather} className="w-3.5 h-3.5" />
              <span className="hidden xl:inline capitalize">{environment.weather}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEnvOpen((o) => !o);
                setLayersOpen(false);
                setRegionMenuOpen(false);
                setToolsDrawerOpen(false);
              }}
              data-testid="open-environment-btn"
              aria-label="Open atmosphere, weather, time of day, and 3D wind options"
              aria-expanded={envOpen}
              title="Atmosphere, Weather, Sun Time & 3D Wind Currents"
              className={`hud-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                envOpen
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : environment.weather !== 'clear'
                    ? 'text-sky-300 hover:bg-white/10'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden xl:inline font-mono-tabular">
                {formatTimeOfDay(environment.timeOfDayHours)}
              </span>
            </button>

            {/* Unified Environment Popover: Weather & Sun | 3D Wind Shear */}
            {envOpen && (
              <div
                data-testid="environment-popover"
                className="fixed top-[54px] left-3 right-3 sm:absolute sm:top-12 sm:left-auto sm:right-0 sm:w-[330px] max-h-[calc(100vh-88px)] overflow-y-auto terra-scroll hud-glass-elevated rounded-xl p-3.5 z-40 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white/8">
                    <button
                      type="button"
                      onClick={() => setEnvTab('weather')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        envTab === 'weather'
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Weather &amp; Sun
                    </button>
                    <button
                      type="button"
                      data-testid="wind-currents-tab"
                      onClick={() => setEnvTab('wind')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        envTab === 'wind'
                          ? 'bg-cyan-500 text-slate-950'
                          : 'text-cyan-200 hover:text-white'
                      }`}
                    >
                      <Wind className="w-3 h-3" aria-hidden="true" />
                      <span>3D Wind</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEnvOpen(false)}
                    aria-label="Close Atmosphere & Options"
                    className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                {envTab === 'wind' ? (
                  <div data-testid="wind-currents-popover" className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-white">
                          3D Wind Currents &amp; Shear
                        </div>
                        <div className="text-[10.5px] font-mono-tabular text-cyan-300">
                          {windBandSpec.label} · {windBandSpec.altitudeBandText}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={environment.windParticlesEnabled !== false}
                        data-testid="wind-enabled-switch"
                        onClick={() =>
                          onUpdateEnvironment({
                            windParticlesEnabled: environment.windParticlesEnabled === false,
                          })
                        }
                        className={`px-2 py-1 rounded-md text-[10px] font-mono-tabular font-semibold border cursor-pointer ${
                          environment.windParticlesEnabled !== false
                            ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200'
                            : 'bg-white/8 border-white/15 text-slate-300'
                        }`}
                      >
                        {environment.windParticlesEnabled !== false ? 'ACTIVE' : 'OFF'}
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Altitude Stratum
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            { id: 'all', label: 'All' },
                            { id: 'low', label: 'Low <2km' },
                            { id: 'mid', label: 'Mid 5km' },
                            { id: 'jetstream', label: 'Jet 10km' },
                          ] as Array<{ id: WindAltitudeLayer; label: string }>
                        ).map((opt) => {
                          const active = windLayer === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              data-testid={`wind-layer-${opt.id}`}
                              aria-pressed={active}
                              onClick={() =>
                                onUpdateEnvironment({
                                  windParticlesEnabled: true,
                                  windAltitudeLayer: opt.id,
                                })
                              }
                              className={`py-1.5 px-1 rounded-lg text-[10px] font-mono-tabular font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                                active
                                  ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                                  : 'bg-white/6 text-slate-200 border-white/10 hover:bg-white/12'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-white/10">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <label htmlFor="wind-speed-slider" className="text-slate-300 font-medium">
                            Stream Speed
                          </label>
                          <span className="font-mono-tabular text-cyan-300 font-semibold">
                            {Math.round(windSpeedDisplay * windBandSpec.speedMultiplier)} KT
                            {environment.windSpeedOverrideKnots == null ? ' (Auto)' : ''}
                          </span>
                        </div>
                        <input
                          id="wind-speed-slider"
                          data-testid="wind-speed-slider"
                          type="range"
                          min={10}
                          max={140}
                          step={5}
                          value={windSpeedDisplay}
                          onChange={(e) =>
                            onUpdateEnvironment({
                              windParticlesEnabled: true,
                              windSpeedOverrideKnots: Number(e.target.value),
                            })
                          }
                          className="w-full accent-cyan-400 cursor-pointer"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <label htmlFor="wind-dir-slider" className="text-slate-300 font-medium">
                            Flow Vector Heading
                          </label>
                          <span className="font-mono-tabular text-sky-300 font-semibold">
                            {String(windDirDisplay).padStart(3, '0')}°
                          </span>
                        </div>
                        <input
                          id="wind-dir-slider"
                          data-testid="wind-dir-slider"
                          type="range"
                          min={0}
                          max={355}
                          step={5}
                          value={windDirDisplay}
                          onChange={(e) =>
                            onUpdateEnvironment({
                              windParticlesEnabled: true,
                              windDirectionOverrideDeg: Number(e.target.value),
                            })
                          }
                          className="w-full accent-sky-400 cursor-pointer"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <label htmlFor="wind-turb-slider" className="text-slate-300 font-medium">
                            Turbulence Eddy Shear
                          </label>
                          <span
                            className={`font-mono-tabular font-semibold ${
                              windTurbPctDisplay >= 65 ? 'text-amber-300' : 'text-emerald-300'
                            }`}
                          >
                            {windTurbPctDisplay}%
                          </span>
                        </div>
                        <input
                          id="wind-turb-slider"
                          data-testid="wind-turb-slider"
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={windTurbPctDisplay}
                          onChange={(e) =>
                            onUpdateEnvironment({
                              windParticlesEnabled: true,
                              turbulenceOverride: Number(e.target.value) / 100,
                            })
                          }
                          className="w-full accent-amber-400 cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-white/10 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className="uppercase tracking-wider font-semibold">Global Currents</span>
                        <button
                          type="button"
                          data-testid="wind-auto-reset-btn"
                          onClick={() =>
                            onUpdateEnvironment({
                              windAltitudeLayer: 'all',
                              windSpeedOverrideKnots: null,
                              windDirectionOverrideDeg: null,
                              turbulenceOverride: null,
                            })
                          }
                          className="text-sky-300 hover:text-sky-200 font-medium cursor-pointer"
                        >
                          Reset Auto
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          data-testid="wind-preset-trade"
                          onClick={() =>
                            onUpdateEnvironment({
                              windParticlesEnabled: true,
                              windAltitudeLayer: 'low',
                              windSpeedOverrideKnots: 25,
                              windDirectionOverrideDeg: 75,
                              turbulenceOverride: 0.15,
                            })
                          }
                          className="py-1.5 px-1 rounded-lg bg-white/6 hover:bg-white/12 border border-white/10 text-[10px] font-medium text-slate-200 cursor-pointer whitespace-nowrap"
                        >
                          Trade Winds
                        </button>
                        <button
                          type="button"
                          data-testid="wind-preset-wave"
                          onClick={() =>
                            onUpdateEnvironment({
                              windParticlesEnabled: true,
                              windAltitudeLayer: 'mid',
                              windSpeedOverrideKnots: 55,
                              windDirectionOverrideDeg: 285,
                              turbulenceOverride: 0.68,
                            })
                          }
                          className="py-1.5 px-1 rounded-lg bg-white/6 hover:bg-white/12 border border-white/10 text-[10px] font-medium text-amber-200 cursor-pointer whitespace-nowrap"
                        >
                          Mtn Wave
                        </button>
                        <button
                          type="button"
                          data-testid="wind-preset-jet"
                          onClick={() =>
                            onUpdateEnvironment({
                              windParticlesEnabled: true,
                              windAltitudeLayer: 'jetstream',
                              windSpeedOverrideKnots: 125,
                              windDirectionOverrideDeg: 265,
                              turbulenceOverride: 0.85,
                            })
                          }
                          className="py-1.5 px-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-[10px] font-semibold text-indigo-200 cursor-pointer whitespace-nowrap"
                        >
                          Polar Jet
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                {/* Weather Overlay Selector + Live Region METAR Sync */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] font-medium text-slate-300">Weather Overlay</div>
                    {onSyncLiveMetar && (
                      <button
                        type="button"
                        data-testid="sync-live-metar-btn"
                        disabled={syncingMetar}
                        onClick={onSyncLiveMetar}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-[10px] font-medium text-cyan-200 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-2.5 h-2.5 ${syncingMetar ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>{syncingMetar ? 'Syncing…' : 'Live METAR'}</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {WEATHER_OPTIONS.map(({ mode, label, icon: Icon }) => {
                      const active = environment.weather === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => onUpdateEnvironment({ weather: mode })}
                          aria-pressed={active}
                          className={`flex flex-col items-center gap-1 py-1.5 px-1 rounded-lg text-[10px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-sky-500 text-slate-950 font-semibold'
                              : 'bg-white/6 text-slate-300 hover:bg-white/12 hover:text-white'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {liveMetar && (
                    <div
                      data-testid="live-metar-readout"
                      className="px-2 py-1 rounded bg-slate-950/75 border border-white/10 text-[9.5px] font-mono-tabular text-cyan-200 truncate"
                      title={liveMetar.rawMetar}
                    >
                      {liveMetar.rawMetar}
                    </div>
                  )}
                </div>

                {/* Time-of-Day Lighting Slider + 24h Timelapse + Real-time UTC Toggle */}
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <label htmlFor="time-of-day-slider" className="font-medium text-slate-300">
                      Time of Day
                    </label>
                    <span
                      data-testid="time-of-day-readout"
                      className="font-mono-tabular text-sky-300 font-semibold"
                    >
                      {formatTimeOfDay(environment.timeOfDayHours)} ·{' '}
                      {liveSolarPosition ? liveSolarPosition.phaseLabel : solar.phaseLabel}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={environment.sunTimelapse}
                      data-testid="sun-timelapse-toggle"
                      onClick={() =>
                        onUpdateEnvironment({
                          sunTimelapse: !environment.sunTimelapse,
                          realtimeSun: !environment.sunTimelapse ? false : environment.realtimeSun,
                        })
                      }
                      title="Animate 24-hour sun cycle timelapse"
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                        environment.sunTimelapse
                          ? 'bg-sky-500/25 text-sky-300 border border-sky-400/50'
                          : 'bg-white/8 text-slate-300 hover:bg-white/14 border border-white/10'
                      }`}
                    >
                      {environment.sunTimelapse ? (
                        <Pause className="w-2.5 h-2.5" aria-hidden="true" />
                      ) : (
                        <Play className="w-2.5 h-2.5" aria-hidden="true" />
                      )}
                      <span>24h Timelapse</span>
                    </button>

                    {environment.sunTimelapse && (
                      <button
                        type="button"
                        data-testid="sun-timelapse-speed"
                        onClick={() =>
                          onUpdateEnvironment({
                            sunTimelapseSpeed:
                              environment.sunTimelapseSpeed === 1
                                ? 2
                                : environment.sunTimelapseSpeed === 2
                                  ? 4
                                  : 1,
                          })
                        }
                        className="px-1.5 py-1 rounded text-[10px] font-mono-tabular font-semibold bg-white/8 hover:bg-white/15 text-sky-300 border border-white/10 cursor-pointer"
                        title="Cycle timelapse speed"
                      >
                        {environment.sunTimelapseSpeed}x
                      </button>
                    )}

                    <button
                      type="button"
                      role="switch"
                      aria-checked={environment.realtimeSun}
                      data-testid="realtime-sun-toggle"
                      onClick={() =>
                        onUpdateEnvironment({
                          realtimeSun: !environment.realtimeSun,
                          sunTimelapse: !environment.realtimeSun ? false : environment.sunTimelapse,
                        })
                      }
                      title="Sync sun position automatically using global UTC time and coordinates"
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold transition-colors cursor-pointer ml-auto ${
                        environment.realtimeSun
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/45'
                          : 'bg-white/8 text-slate-300 hover:bg-white/14 border border-white/10'
                      }`}
                    >
                      <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                      <span>Real-time</span>
                    </button>
                  </div>

                  <input
                    id="time-of-day-slider"
                    data-testid="time-of-day-slider"
                    type="range"
                    min={0}
                    max={23.75}
                    step={0.25}
                    value={environment.timeOfDayHours}
                    onChange={(e) =>
                      onUpdateEnvironment({
                        realtimeSun: false,
                        sunTimelapse: false,
                        timeOfDayHours: Number(e.target.value),
                      })
                    }
                    className="w-full accent-sky-400 cursor-pointer"
                  />

                  {liveSolarPosition && (
                    <div
                      data-testid="realtime-sun-readout"
                      className="flex items-center justify-between px-2 py-1 rounded bg-emerald-500/10 border border-emerald-400/25 text-[10px] font-mono-tabular text-emerald-200"
                    >
                      <span>{liveSolarPosition.utcTimeLabel}</span>
                      <span>
                        Sun {liveSolarPosition.elevationDeg > 0 ? '+' : ''}
                        {Math.round(liveSolarPosition.elevationDeg)}° · Az{' '}
                        {Math.round(liveSolarPosition.azimuthDeg)}°
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-4 gap-1">
                    {TIME_PRESETS.map(({ label, hours, icon: Icon }) => {
                      const active =
                        !environment.realtimeSun &&
                        !environment.sunTimelapse &&
                        Math.abs(environment.timeOfDayHours - hours) < 0.6;
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() =>
                            onUpdateEnvironment({
                              realtimeSun: false,
                              sunTimelapse: false,
                              timeOfDayHours: hours,
                            })
                          }
                          className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-sky-500/25 text-sky-300 border border-sky-400/40'
                              : 'bg-white/6 text-slate-300 hover:bg-white/12 border border-transparent'
                          }`}
                        >
                          <Icon className="w-3 h-3" aria-hidden="true" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Rayleigh Atmospheric Haze Density Slider (Clear / Misty / Heavy Fog) */}
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="haze-density-slider" className="font-medium text-slate-300">
                      Rayleigh Haze
                    </label>
                    <span
                      data-testid="haze-density-readout"
                      className="font-mono-tabular text-sky-300 font-semibold"
                    >
                      {getHazeConditionLabel(environment.hazeDensity)} ·{' '}
                      {Math.round(environment.hazeDensity * 100)}%
                    </span>
                  </div>

                  <input
                    id="haze-density-slider"
                    data-testid="haze-density-slider"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={environment.hazeDensity}
                    onChange={(e) =>
                      onUpdateEnvironment({ hazeDensity: Number(e.target.value) })
                    }
                    className="w-full accent-sky-400 cursor-pointer"
                  />

                  <div className="grid grid-cols-3 gap-1">
                    {[
                      { label: 'Clear', value: 0.15 },
                      { label: 'Misty', value: 0.55 },
                      { label: 'Heavy Fog', value: 0.95 },
                    ].map((preset) => {
                      const active =
                        getHazeConditionLabel(environment.hazeDensity) === preset.label;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          data-testid={`haze-preset-${preset.label.toLowerCase().replace(/\s+/g, '-')}`}
                          onClick={() => onUpdateEnvironment({ hazeDensity: preset.value })}
                          className={`py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-sky-500/25 text-sky-300 border border-sky-400/40'
                              : 'bg-white/6 text-slate-300 hover:bg-white/12 border border-transparent'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Global Terrain Shadow Intensity Slider */}
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="shadow-intensity-slider" className="font-medium text-slate-300">
                      Terrain Shadows
                    </label>
                    <span
                      data-testid="shadow-intensity-readout"
                      className="font-mono-tabular text-sky-300 font-semibold"
                    >
                      {
                        computeTerrainShadowParams(
                          environment.shadowIntensity,
                          environment.timeOfDayHours,
                          environment.weather,
                        ).label
                      }{' '}
                      · {Math.round(environment.shadowIntensity * 100)}%
                    </span>
                  </div>

                  <input
                    id="shadow-intensity-slider"
                    data-testid="shadow-intensity-slider"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={environment.shadowIntensity}
                    onChange={(e) =>
                      onUpdateEnvironment({ shadowIntensity: Number(e.target.value) })
                    }
                    className="w-full accent-sky-400 cursor-pointer"
                  />

                  <div className="grid grid-cols-4 gap-1">
                    {[
                      { label: 'Off', value: 0 },
                      { label: 'Soft', value: 0.25 },
                      { label: 'Balanced', value: 0.6 },
                      { label: 'Sharp', value: 0.95 },
                    ].map((preset) => {
                      const active =
                        computeTerrainShadowParams(
                          environment.shadowIntensity,
                          environment.timeOfDayHours,
                          environment.weather,
                        ).label === preset.label;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          data-testid={`shadow-preset-${preset.label.toLowerCase()}`}
                          onClick={() => onUpdateEnvironment({ shadowIntensity: preset.value })}
                          className={`py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-sky-500/25 text-sky-300 border border-sky-400/40'
                              : 'bg-white/6 text-slate-300 hover:bg-white/12 border border-transparent'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Additional Simulation & Map Options */}
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="text-[11px] font-medium text-slate-300">
                    Simulation & Navigation Options
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Car & Bike On-Road Mode</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={environment.onRoadMode}
                      onClick={() =>
                        onUpdateEnvironment({ onRoadMode: !environment.onRoadMode })
                      }
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        environment.onRoadMode
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-white/8 text-slate-300 border border-white/10'
                      }`}
                    >
                      {environment.onRoadMode ? 'On-Road' : 'Off-Road'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Vehicle Floating Labels</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={environment.showVehicleLabels}
                      data-testid="toggle-vehicle-labels-switch"
                      onClick={() =>
                        onUpdateEnvironment({
                          showVehicleLabels: !environment.showVehicleLabels,
                        })
                      }
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        environment.showVehicleLabels
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                          : 'bg-white/8 text-slate-300 border border-white/10'
                      }`}
                    >
                      {environment.showVehicleLabels ? 'Shown' : 'Hidden'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Road & Water Zone Guides</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={environment.showCorridors}
                      onClick={() =>
                        onUpdateEnvironment({ showCorridors: !environment.showCorridors })
                      }
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        environment.showCorridors
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                          : 'bg-white/8 text-slate-300 border border-white/10'
                      }`}
                    >
                      {environment.showCorridors ? 'Visible' : 'Hidden'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Pilot Camera Perspective</span>
                    <button
                      type="button"
                      onClick={() => {
                        const order: PilotCameraView[] = ['chase', 'showcase', 'road', 'cockpit'];
                        const next =
                          order[(order.indexOf(environment.pilotCameraView) + 1) % order.length];
                        onUpdateEnvironment({ pilotCameraView: next });
                      }}
                      className="px-2.5 py-1 rounded text-[11px] font-semibold bg-white/8 hover:bg-white/14 text-slate-200 border border-white/10 cursor-pointer"
                    >
                      {environment.pilotCameraView === 'chase'
                        ? '3D Chase'
                        : environment.pilotCameraView === 'showcase'
                          ? '3D Model'
                          : environment.pilotCameraView === 'road'
                            ? 'Road Drive'
                            : 'Cockpit'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Speed Units</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateEnvironment({
                          unitSystem:
                            environment.unitSystem === 'standard' ? 'imperial' : 'standard',
                        })
                      }
                      className="px-2.5 py-1 rounded text-[11px] font-semibold bg-white/8 hover:bg-white/14 text-slate-200 border border-white/10 cursor-pointer"
                    >
                      {environment.unitSystem === 'standard' ? 'KT / KM/H' : 'MPH'}
                    </button>
                  </div>
                </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Collapsible Explorer Tool Drawer Toggle */}
          <button
            type="button"
            onClick={() => {
              setToolsDrawerOpen((o) => !o);
              setLayersOpen(false);
              setEnvOpen(false);
              setRegionMenuOpen(false);
            }}
            data-testid="explorer-tools-drawer-btn"
            aria-expanded={toolsDrawerOpen}
            aria-label="Open Explorer Tools Drawer"
            title="Open Regions, Bookmarks, Planning, Missions, Terrain Scale, Cache & Perf Tools"
            className={`hud-btn inline-flex items-center gap-1.5 h-9 sm:h-10 px-2.5 rounded-xl text-[11px] sm:text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
              toolsDrawerOpen
                ? 'bg-sky-500 border border-sky-300 text-slate-950 font-semibold shadow-[0_0_16px_rgba(56,189,248,0.28)]'
                : 'hud-glass text-slate-100 hover:border-white/25'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Tools</span>
            {activeToolsCount > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono-tabular font-semibold ${
                  toolsDrawerOpen ? 'bg-slate-950/25 text-slate-950' : 'bg-sky-500/25 text-sky-300'
                }`}
              >
                {activeToolsCount}
              </span>
            )}
          </button>

          {/* Fleet Tracker Toggle */}
          <button
            type="button"
            onClick={onToggleFleet}
            aria-pressed={fleetOpen}
            title="Open Multi-Vehicle Live Fleet Tracker"
            className={`hud-btn inline-flex items-center gap-1 h-9 sm:h-10 px-2 sm:px-2.5 rounded-xl text-[11px] sm:text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
              fleetOpen
                ? 'bg-sky-500 border border-sky-300 text-slate-950 font-semibold shadow-[0_0_16px_rgba(56,189,248,0.3)]'
                : 'hud-glass text-slate-100 hover:border-white/25'
            }`}
          >
            <Radio className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
            <span className="hidden xl:inline">Fleet</span>
            <span className="font-mono-tabular">({vehicles.length})</span>
          </button>

          {/* Pilot Mode CTA */}
          <button
            type="button"
            onClick={onLaunchPilot}
            aria-label="Launch Pilot Mode"
            className="hud-btn inline-flex items-center gap-1.5 h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl bg-gradient-to-b from-sky-400 to-sky-500 hover:from-sky-300 hover:to-sky-400 text-slate-950 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 shadow-[0_4px_18px_rgba(56,189,248,0.3)]"
          >
            <Plane className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline xl:hidden">Pilot</span>
            <span className="hidden xl:inline">Pilot Mode</span>
          </button>
        </div>
      </header>

      {/* Collapsible Explorer Tool Drawer */}
      <ExplorerToolDrawer
        open={toolsDrawerOpen && !fleetOpen && !cacheOpen}
        activeRegionId={activeRegionId}
        terrainExaggeration={terrainExaggeration}
        environment={environment}
        telemetry={telemetry}
        cacheStats={cacheStats}
        waypoints={waypoints}
        waypointMode={waypointMode}
        remotePlayers={remotePlayers}
        mpSessionCode={mpSessionCode}
        perfMonitorOpen={perfMonitorOpen}
        perfSample={perfSample}
        adaptiveQuality={adaptiveQuality}
        bookmarks={bookmarks}
        onClose={() => setToolsDrawerOpen(false)}
        onSelectRegion={onSelectRegion}
        onCycleTerrainExaggeration={onCycleTerrainExaggeration}
        onUpdateEnvironment={onUpdateEnvironment}
        onToggleWaypointMode={onToggleWaypointMode}
        onOpenMissions={onOpenMissions}
        onOpenFlightPlan={onOpenFlightPlan}
        onTogglePhotoMode={onTogglePhotoMode}
        onOpenMultiplayer={onOpenMultiplayer}
        onToggleCache={onToggleCache}
        onTogglePerfMonitor={onTogglePerfMonitor}
        onSaveBookmark={onSaveBookmark}
        onRecallBookmark={onRecallBookmark}
        onDeleteBookmark={onDeleteBookmark}
      />

      {/* Mobile Expandable Search Panel */}
      {mobileSearchOpen && (
        <div className="sm:hidden fixed top-15 inset-x-3 z-30 hud-glass-elevated rounded-xl p-2">
          <form
            onSubmit={(e) => {
              handleSearchSubmit(e);
              setMobileSearchOpen(false);
            }}
            className="relative"
          >
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search places or lat, lng"
              aria-label="Mobile search places or coordinates"
              className="w-full h-10 pl-9 pr-8 rounded-lg bg-[#151c28] border border-white/10 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
            />
            <button
              type="button"
              onClick={() => setMobileSearchOpen(false)}
              aria-label="Close mobile search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
          <div className="mt-2 max-h-52 overflow-y-auto terra-scroll divide-y divide-white/8">
            {searchResults.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  const preset = REGION_PRESETS.find((r) => `region-${r.id}` === item.id);
                  if (preset) {
                    onSelectRegion(preset);
                  } else {
                    onFlyToCoordinates(item.lat, item.lng, item.cameraAlt, item.title);
                  }
                  setSearchQuery(item.title);
                  setMobileSearchOpen(false);
                }}
                className="w-full px-2 py-2 text-left text-xs text-slate-200 hover:bg-white/8 flex items-center gap-2 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Active Spectral Filter Legend Badge (only shown when a spectral layer is enabled) */}
      {!fleetOpen && !toolsDrawerOpen && activeFilterMode !== 'none' && (
        <div
          data-testid="active-filter-legend-pill"
          className="fixed top-[54px] left-3 z-20 hud-glass rounded-xl px-2.5 py-1 flex items-center gap-2 text-[10.5px] text-slate-100 whitespace-nowrap"
        >
          <span className="font-semibold text-sky-300">{activeFilterSpec.label}</span>
          <span className="text-slate-400 font-mono-tabular hidden sm:inline">
            {activeFilterSpec.legendLow}
          </span>
          <span
            className="w-12 h-1.5 rounded-full border border-white/15"
            style={{ background: activeFilterSpec.swatchGradient }}
            aria-hidden="true"
          />
          <span className="text-slate-400 font-mono-tabular hidden sm:inline">
            {activeFilterSpec.legendHigh}
          </span>
          <button
            type="button"
            onClick={() => onUpdateEnvironment({ imageryFilter: 'none' })}
            aria-label="Reset imagery filter"
            className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Active Follow Banner */}
      {followVehicle && selectedVehicle && (
        <div
          data-testid="active-follow-banner"
          className="fixed top-[54px] sm:top-[62px] left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 sm:gap-3 hud-glass border-sky-400/35 rounded-xl px-3 sm:px-3.5 py-1.5 text-[11px] sm:text-xs whitespace-nowrap max-w-[calc(100vw-24px)]"
        >
          <span className="text-slate-300 truncate">
            <span className="hidden sm:inline">Tracking </span>
            <strong className="text-white">{selectedVehicle.callsign}</strong> ·{' '}
            <span className="font-mono-tabular text-sky-300">
              {selectedVehicle.type === 'car' || selectedVehicle.type === 'bike'
                ? `${Math.round(selectedVehicle.speedKmh)} km/h`
                : `${Math.round(selectedVehicle.speedKnots)} kt`}
            </span>
          </span>
          <button
            type="button"
            onClick={onLaunchPilot}
            className="hud-btn px-2.5 py-0.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Pilot
          </button>
          <button
            type="button"
            onClick={onStopFollow}
            className="text-slate-400 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            Unlock
          </button>
        </div>
      )}

      {/* Waypoint Marking Mission Bar (when marking or active waypoints exist) */}
      {!fleetOpen && (waypointMode || waypoints.length > 0) && (
        <div
          data-testid="waypoint-toolbar"
          className={`fixed ${
            followVehicle && selectedVehicle
              ? 'top-[92px] sm:top-[102px] xl:top-[62px]'
              : 'top-[54px] md:top-[62px]'
          } right-3 z-20 flex flex-wrap items-center gap-2 hud-glass-elevated ${
            waypointMode ? '!border-sky-400/50' : ''
          } rounded-xl px-3 py-1.5 text-xs max-w-[calc(100vw-24px)]`}
        >
          <div className="flex items-center gap-2 text-slate-200">
            <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
            {waypoints.length === 0 ? (
              <span>
                Click 3D terrain to mark waypoint for{' '}
                <strong className="text-white font-mono-tabular">
                  {selectedVehicle?.callsign ?? 'vehicle'}
                </strong>
              </span>
            ) : (
              <span className="font-mono-tabular">
                <strong className="text-sky-300">{waypoints.length} WP</strong>
                <span className="text-slate-500 mx-1.5">·</span>
                <span>{formatDistance(waypointStats.totalDistanceM)}</span>
                <span className="text-slate-500 mx-1.5">·</span>
                <span className="text-slate-300">ETA {formatEtaSeconds(waypointStats.etaSec)}</span>
              </span>
            )}
          </div>

          {waypoints.length > 0 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onApplyWaypointsToVehicle}
                data-testid="waypoint-apply-btn"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-[11px] cursor-pointer whitespace-nowrap"
                title="Dispatch tracked vehicle along these waypoints"
              >
                <Navigation className="w-3 h-3" aria-hidden="true" />
                <span>Fly Path</span>
              </button>
              <button
                type="button"
                onClick={onUndoWaypoint}
                data-testid="waypoint-undo-btn"
                aria-label="Undo last waypoint"
                className="p-1 rounded bg-white/8 hover:bg-white/15 text-slate-200 cursor-pointer"
                title="Remove last waypoint"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onClearWaypoints}
                data-testid="waypoint-clear-btn"
                aria-label="Clear all waypoints"
                className="p-1 rounded bg-white/8 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 cursor-pointer"
                title="Clear all temporary waypoints"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {waypointMode && (
            <button
              type="button"
              onClick={onToggleWaypointMode}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/8 hover:bg-white/15 text-slate-200 text-[11px] cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
              <span>Done</span>
            </button>
          )}
        </div>
      )}

      {/* Tactical Slope & Landing Zone Analysis Panel */}
      {environment.tacticalOverlay && tacticalAnalysis && !fleetOpen && !cacheOpen && !envOpen && (
        <TacticalOverlay
          analysis={tacticalAnalysis}
          hasWaypointsBar={waypointMode || waypoints.length > 0}
          onFocusLandingZone={(lz: LandingZoneCandidate) =>
            onFlyToCoordinates(lz.lat, lz.lng, Math.max(1800, lz.elevM + 1300), lz.label)
          }
          onClose={() => onUpdateEnvironment({ tacticalOverlay: false })}
        />
      )}

      {/* Lightweight Live FPS, Frame-Time & Terrain LOD Performance Monitor */}
      {perfMonitorOpen && !fleetOpen && !cacheOpen && onTogglePerfMonitor && (
        <PerfMonitorPanel
          sample={perfSample}
          historyMs={perfHistoryMs}
          isSoftwareGl={isSoftwareGl}
          adaptiveEnabled={adaptiveQuality?.enabled ?? true}
          onToggleAdaptive={onToggleAdaptiveQuality}
          onClose={onTogglePerfMonitor}
        />
      )}

      {/* Bottom-Left Circular Translucent Radar Minimap HUD + Collapsible Telemetry Strip */}
      {!fleetOpen && (
        <div className="fixed left-3 bottom-11 z-20 flex items-end gap-2.5">
          <CircularRadarMinimap
            selectedVehicle={selectedVehicle}
            vehicles={vehicles}
            remotePlayers={remotePlayers}
            waypoints={waypoints}
            telemetry={telemetry}
            onSelectVehicle={onTrackVehicle}
            onSelectRemotePlayer={onSelectRemotePlayer}
          />

          {selectedVehicle && (
            <div className="hidden md:block mb-6">
              {telemetryChartOpen ? (
                <div className="space-y-1">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="telemetry-chart-toggle"
                      onClick={() => setTelemetryChartOpen(false)}
                      className="px-2 py-0.5 rounded-md hud-glass text-[10px] font-mono-tabular text-slate-300 hover:text-white cursor-pointer"
                    >
                      Collapse Chart
                    </button>
                  </div>
                  <VehicleTelemetryChart
                    vehicle={selectedVehicle}
                    history={telemetryHistory}
                    unitSystem={environment.unitSystem}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="telemetry-chart-toggle"
                  onClick={() => setTelemetryChartOpen(true)}
                  aria-expanded={false}
                  title="Expand live vehicle altitude and speed telemetry chart"
                  className="hud-btn hud-glass rounded-xl px-3 py-1.5 flex items-center gap-2.5 text-[11px] font-mono-tabular text-slate-200 hover:border-sky-400/40 cursor-pointer"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <span className="font-semibold text-white">{selectedVehicle.callsign}</span>
                  <span className="text-sky-300">
                    {Math.round(selectedVehicle.altitudeM).toLocaleString('en-US')} m
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-emerald-300">
                    {selectedVehicle.type === 'car' || selectedVehicle.type === 'bike'
                      ? `${Math.round(selectedVehicle.speedKmh)} km/h`
                      : `${Math.round(selectedVehicle.speedKnots)} kt`}
                  </span>
                  <ChevronDown className="w-3 h-3 text-slate-400 rotate-180" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Bottom-Right Camera Controls Cluster */}
      {!cacheOpen && (
        <div className="fixed right-3 bottom-12 z-20 flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePitch3D}
            aria-label="Toggle 2D or 3D camera pitch"
            className="hud-btn hud-glass w-10 h-10 rounded-full hover:border-white/30 text-xs font-semibold text-slate-100 flex items-center justify-center cursor-pointer"
            title="Toggle 3D tilt / 2D top-down"
          >
            {telemetry.pitchDeg > -65 ? '2D' : '3D'}
          </button>

          <button
            type="button"
            onClick={onResetNorth}
            aria-label="Reset heading to North"
            className="hud-btn hud-glass w-10 h-10 rounded-full hover:border-white/30 text-slate-100 flex items-center justify-center cursor-pointer"
            title={`Heading ${Math.round(telemetry.headingDeg)}° — Click to align North`}
          >
            <Compass
              className="w-4 h-4 text-sky-400 transition-transform duration-150"
              style={{ transform: `rotate(${-telemetry.headingDeg}deg)` }}
              aria-hidden="true"
            />
          </button>

          <div className="flex flex-col hud-glass rounded-full overflow-hidden">
            <button
              type="button"
              onClick={onZoomIn}
              aria-label="Zoom in"
              className="w-10 h-9 hover:bg-white/12 text-slate-100 flex items-center justify-center transition-colors cursor-pointer border-b border-white/10"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onZoomOut}
              aria-label="Zoom out"
              className="w-10 h-9 hover:bg-white/12 text-slate-100 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Minus className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Bottom Precision Geospatial Footer */}
      <footer className="fixed bottom-0 inset-x-0 h-8 z-20 bg-[#080d16]/94 border-t border-white/10 px-3 flex items-center justify-between text-[11px] font-mono-tabular text-slate-300">
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <span
              className="inline-block w-14 h-2 border-x border-b border-slate-300"
              aria-hidden="true"
            />
            <span>{formatDistance(telemetry.scaleMeters)}</span>
          </div>
          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline text-slate-300">
            {formatTimeOfDay(environment.timeOfDayHours)}{' '}
            {liveSolarPosition
              ? `${liveSolarPosition.phaseLabel} · Live UTC`
              : environment.sunTimelapse
                ? `${solar.phaseLabel} · Timelapse`
                : solar.phaseLabel}
          </span>
          {environment.weather !== 'clear' && (
            <>
              <span className="text-slate-600 hidden md:inline" aria-hidden="true">
                ·
              </span>
              <span className="hidden md:inline text-sky-300 capitalize">
                {environment.weather}
              </span>
            </>
          )}
          {cacheStats.offlineMode && (
            <>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-amber-400">Offline Cache</span>
            </>
          )}
        </div>

        <div
          data-testid="telemetry-coordinates"
          className="flex items-center gap-3 overflow-hidden whitespace-nowrap"
        >
          <span className="hidden sm:inline">
            Camera: {formatDistance(telemetry.cameraAltitudeM)}
          </span>
          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-100">
            {formatDMS(telemetry.lat, true)} {formatDMS(telemetry.lng, false)}
          </span>
          <span className="text-slate-600 hidden md:inline" aria-hidden="true">
            ·
          </span>
          <span className="hidden md:inline">
            Elev: {Math.round(telemetry.terrainElevationM).toLocaleString('en-US')} m
          </span>
        </div>
      </footer>
    </>
  );
});
