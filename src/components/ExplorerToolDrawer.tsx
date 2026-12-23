import { useState } from 'react';
import {
  Activity,
  Bookmark,
  Camera,
  Crosshair,
  Flag,
  Globe2,
  HardDrive,
  MapPin,
  Mountain,
  Radio,
  Route,
  Trash2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { formatDMS } from '../geo/geodesy';
import { REGION_PRESETS } from '../geo/regions';
import type {
  AdaptiveQualityProfile,
  CacheStats,
  CameraTelemetry,
  EnvironmentState,
  GlobeBookmark,
  RegionPreset,
  RemotePlayerState,
  TerrainExaggeration,
  TerrainWaypoint,
} from '../geo/types';
import type { PerfTelemetrySample } from '../geo/adaptiveQuality';

interface ExplorerToolDrawerProps {
  open: boolean;
  activeRegionId: string;
  terrainExaggeration: TerrainExaggeration;
  environment: EnvironmentState;
  telemetry: CameraTelemetry;
  cacheStats: CacheStats;
  waypoints: TerrainWaypoint[];
  waypointMode: boolean;
  remotePlayers: RemotePlayerState[];
  mpSessionCode: string | null;
  perfMonitorOpen: boolean;
  perfSample: PerfTelemetrySample | null;
  adaptiveQuality?: AdaptiveQualityProfile;
  bookmarks: GlobeBookmark[];
  onClose: () => void;
  onSelectRegion: (region: RegionPreset) => void;
  onCycleTerrainExaggeration: () => void;
  onSetTerrainExaggeration?: (exag: TerrainExaggeration) => void;
  onUpdateEnvironment: (patch: Partial<EnvironmentState>) => void;
  onToggleWaypointMode: () => void;
  onOpenMissions?: () => void;
  onOpenFlightPlan?: () => void;
  onTogglePhotoMode?: () => void;
  onOpenMultiplayer?: () => void;
  onToggleCache: () => void;
  onTogglePerfMonitor?: () => void;
  onSaveBookmark: (name: string) => void;
  onRecallBookmark: (bookmark: GlobeBookmark) => void;
  onDeleteBookmark: (id: string) => void;
}

const EXAG_CHOICES: Array<{ value: TerrainExaggeration; label: string }> = [
  { value: 0, label: 'Flat' },
  { value: 1, label: '1x' },
  { value: 1.5, label: '1.5x' },
  { value: 2.5, label: '2.5x' },
];

export function ExplorerToolDrawer({
  open,
  activeRegionId,
  terrainExaggeration,
  environment,
  telemetry,
  cacheStats,
  waypoints,
  waypointMode,
  remotePlayers,
  mpSessionCode,
  perfMonitorOpen,
  perfSample,
  adaptiveQuality,
  bookmarks,
  onClose,
  onSelectRegion,
  onCycleTerrainExaggeration,
  onSetTerrainExaggeration,
  onUpdateEnvironment,
  onToggleWaypointMode,
  onOpenMissions,
  onOpenFlightPlan,
  onTogglePhotoMode,
  onOpenMultiplayer,
  onToggleCache,
  onTogglePerfMonitor,
  onSaveBookmark,
  onRecallBookmark,
  onDeleteBookmark,
}: ExplorerToolDrawerProps) {
  const [bookmarkNameInput, setBookmarkNameInput] = useState('');

  if (!open) return null;

  return (
    <aside
      data-testid="explorer-tools-drawer"
      aria-label="Explorer tools and workspace drawer"
      className="fixed top-[56px] right-2.5 sm:right-3 z-40 w-[min(360px,calc(100vw-20px))] max-h-[calc(100vh-108px)] hud-glass-elevated !bg-[#080d17]/98 rounded-2xl p-3 text-slate-100 flex flex-col gap-2.5 overflow-y-auto terra-scroll pointer-events-auto"
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
        <div>
          <div className="text-xs font-semibold tracking-tight text-white">Explorer Tools</div>
          <div className="text-[10.5px] text-slate-400">
            Navigation, planning, terrain overlays &amp; utilities
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          data-testid="explorer-tools-drawer-close"
          aria-label="Close Explorer Tools Drawer"
          className="p-1 rounded-lg bg-white/6 hover:bg-white/14 text-slate-300 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* 1. Flight Planning, Missions & Tactical Overlays */}
      <section className="space-y-1.5">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Planning &amp; Tactical Analysis
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {onOpenMissions && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMissions();
              }}
              data-testid="explorer-missions-btn"
              className="hud-btn flex items-center gap-2 px-2.5 py-2 rounded-xl bg-amber-500/12 hover:bg-amber-500/20 border border-amber-400/35 text-xs font-medium text-amber-200 cursor-pointer text-left"
            >
              <Flag className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <span className="truncate">Missions</span>
            </button>
          )}

          {onOpenFlightPlan && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFlightPlan();
              }}
              data-testid="explorer-flightplan-btn"
              className="hud-btn flex items-center gap-2 px-2.5 py-2 rounded-xl bg-sky-500/12 hover:bg-sky-500/20 border border-sky-400/35 text-xs font-medium text-sky-200 cursor-pointer text-left"
            >
              <Route className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
              <span className="truncate">FMS Plan</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onToggleWaypointMode();
              onClose();
            }}
            data-testid="toggle-waypoint-mode-btn"
            aria-pressed={waypointMode}
            className={`hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
              waypointMode
                ? 'bg-sky-500 border-sky-300 text-slate-950 font-semibold'
                : waypoints.length > 0
                  ? 'bg-[#0c233a]/90 border-sky-400/45 text-sky-200'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Waypoints</span>
            </span>
            {waypoints.length > 0 && (
              <span className="font-mono-tabular text-[10px]">({waypoints.length})</span>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateEnvironment({ tacticalOverlay: !environment.tacticalOverlay })
            }
            data-testid="tactical-overlay-toggle"
            aria-pressed={environment.tacticalOverlay}
            className={`hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
              environment.tacticalOverlay
                ? 'bg-emerald-500 border-emerald-300 text-slate-950 font-semibold'
                : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Tactical LZs</span>
            </span>
            <span className="font-mono-tabular text-[10px]">
              {environment.tacticalOverlay ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>
      </section>

      {/* 2. Terrain Relief Scale */}
      <section className="space-y-1.5 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Mountain className="w-3 h-3 text-sky-400" aria-hidden="true" />
            <span>Terrain Exaggeration</span>
          </span>
          <span className="font-mono-tabular text-sky-300">
            {terrainExaggeration === 0 ? 'Flat' : `${terrainExaggeration}x`}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {EXAG_CHOICES.map((opt) => {
            const active = terrainExaggeration === opt.value;
            return (
              <button
                key={opt.label}
                type="button"
                data-testid={`terrain-exag-${opt.value}`}
                onClick={() => {
                  if (onSetTerrainExaggeration) {
                    onSetTerrainExaggeration(opt.value);
                  } else {
                    onCycleTerrainExaggeration();
                  }
                }}
                aria-pressed={active}
                className={`py-1.5 rounded-lg text-[11px] font-mono-tabular font-semibold border cursor-pointer transition-colors ${
                  active
                    ? 'bg-sky-500 text-slate-950 border-sky-300'
                    : 'bg-white/[0.05] text-slate-200 border-white/10 hover:bg-white/12'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Global 3D Region Teleport */}
      <section className="space-y-1.5 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Globe2 className="w-3 h-3 text-sky-400" aria-hidden="true" />
            <span>Global 3D Regions</span>
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1">
          {REGION_PRESETS.map((r) => {
            const active = activeRegionId === r.id;
            const shortLabel = r.name.split(' — ')[0].replace(' & Margalla Hills', '');
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  onSelectRegion(r);
                  onClose();
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-left truncate border transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : 'bg-white/[0.04] border-white/8 text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                {shortLabel}
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Local GPS & Camera Bookmarks */}
      <section className="space-y-2 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <Bookmark className="w-3 h-3 text-amber-400" aria-hidden="true" />
            <span>GPS Bookmarks ({bookmarks.length})</span>
          </span>
          <span className="text-[10px] font-mono-tabular text-slate-400">
            {formatDMS(telemetry.lat, true)} {formatDMS(telemetry.lng, false)}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSaveBookmark(bookmarkNameInput);
            setBookmarkNameInput('');
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="text"
            value={bookmarkNameInput}
            onChange={(e) => setBookmarkNameInput(e.target.value)}
            data-testid="bookmark-name-input"
            placeholder="Save camera angle (e.g. Ridge Dive)"
            maxLength={48}
            className="flex-1 h-8 px-2.5 rounded-lg bg-[#151c28] border border-white/12 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
          />
          <button
            type="submit"
            data-testid="bookmark-save-btn"
            className="h-8 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer whitespace-nowrap"
          >
            Save
          </button>
        </form>

        {bookmarks.length > 0 && (
          <div className="max-h-32 overflow-y-auto terra-scroll divide-y divide-white/8">
            {bookmarks.map((bm) => (
              <div key={bm.id} className="py-1.5 flex items-center justify-between gap-2 group">
                <button
                  type="button"
                  onClick={() => {
                    onRecallBookmark(bm);
                    onClose();
                  }}
                  data-testid={`bookmark-recall-${bm.id}`}
                  className="flex-1 text-left min-w-0 cursor-pointer hover:text-amber-300 transition-colors"
                >
                  <div className="text-[11.5px] font-medium text-slate-100 group-hover:text-amber-200 truncate">
                    {bm.name}
                  </div>
                  <div className="text-[9.5px] font-mono-tabular text-slate-400 truncate">
                    {bm.lat.toFixed(3)}°, {bm.lng.toFixed(3)}° · {bm.altitudeM}m · HDG {bm.headingDeg}°
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteBookmark(bm.id)}
                  data-testid={`bookmark-delete-${bm.id}`}
                  aria-label={`Delete bookmark ${bm.name}`}
                  className="p-1 rounded-md text-slate-500 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Capture, Multiplayer, Cache & Telemetry Utilities */}
      <section className="space-y-1.5 pt-2 border-t border-white/10">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Capture, Network &amp; Diagnostics
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {onTogglePhotoMode && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onTogglePhotoMode();
              }}
              data-testid="explorer-photo-btn"
              className="hud-btn flex items-center gap-2 px-2.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 cursor-pointer text-left"
            >
              <Camera className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
              <span className="truncate">Photo Mode</span>
            </button>
          )}

          {onOpenMultiplayer && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMultiplayer();
              }}
              data-testid="open-multiplayer-btn"
              className={`hud-btn flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
                mpSessionCode
                  ? 'bg-[#0b2b23]/90 border-emerald-400/45 text-emerald-200'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="truncate font-mono-tabular">
                {mpSessionCode ? `${mpSessionCode} (${remotePlayers.length + 1})` : 'Online Room'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onToggleCache();
            }}
            data-testid="explorer-cache-btn"
            className={`hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
              cacheStats.offlineMode
                ? 'bg-[#2a1c08]/90 border-amber-400/50 text-amber-300'
                : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              {cacheStats.offlineMode ? (
                <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              ) : (
                <HardDrive className="w-3.5 h-3.5 text-slate-300 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                {cacheStats.offlineMode ? 'Offline' : 'Tile Cache'}
              </span>
            </span>
            <span className="font-mono-tabular text-[10px] text-slate-400">
              {cacheStats.tileCount}
            </span>
          </button>

          {onTogglePerfMonitor && (
            <button
              type="button"
              onClick={() => {
                onTogglePerfMonitor();
                onClose();
              }}
              data-testid="perf-monitor-toggle"
              aria-pressed={perfMonitorOpen}
              className={`hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
                perfMonitorOpen
                  ? 'bg-emerald-500 border-emerald-300 text-slate-950 font-semibold'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Activity className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Perf FPS</span>
              </span>
              {(perfSample || adaptiveQuality) && (
                <span className="font-mono-tabular text-[10px]">
                  {perfSample?.fps ?? adaptiveQuality?.currentFps}
                </span>
              )}
            </button>
          )}
        </div>
      </section>
    </aside>
  );
}
