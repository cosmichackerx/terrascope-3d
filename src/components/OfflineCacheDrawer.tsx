import { Download, HardDrive, Trash2, Wifi, WifiOff, X } from 'lucide-react';
import { formatBytes } from '../geo/geodesy';
import type { CacheStats, ImageryMode } from '../geo/types';

interface OfflineCacheDrawerProps {
  open: boolean;
  stats: CacheStats;
  imageryMode: ImageryMode;
  activeRegionName: string;
  onClose: () => void;
  onToggleOffline: (offline: boolean) => void;
  onCacheVisibleRegion: () => void;
  onClearCache: () => void;
}

export function OfflineCacheDrawer({
  open,
  stats,
  imageryMode,
  activeRegionName,
  onClose,
  onToggleOffline,
  onCacheVisibleRegion,
  onClearCache,
}: OfflineCacheDrawerProps) {
  if (!open) return null;

  return (
    <aside
      aria-label="Offline Tile Cache Manager"
      data-testid="offline-cache-drawer"
      className="fixed top-[68px] right-3 bottom-[44px] w-[340px] max-w-[calc(100vw-24px)] z-30 hud-glass-elevated rounded-2xl flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-white">Offline Tile Cache</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Browser Cache API · Satellite + Terrarium DEM
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Offline Cache Manager"
          className="hud-btn p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Stats & Mode Toggle */}
      <div className="p-4 space-y-4 border-b border-white/10">
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-3">
            <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">Cached Tiles</div>
            <div
              data-testid="cached-tile-count"
              className="text-xl font-semibold text-white font-mono-tabular mt-0.5"
            >
              {stats.tileCount.toLocaleString('en-US')}
            </div>
          </div>
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-3">
            <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">Storage Used</div>
            <div className="text-xl font-semibold text-white font-mono-tabular mt-0.5">
              {formatBytes(stats.estimatedBytes)}
            </div>
          </div>
        </div>

        {/* Network / Offline Toggle */}
        <div className="flex items-center justify-between gap-3 bg-white/[0.04] border border-white/10 rounded-xl p-3">
          <div className="flex items-center gap-2.5">
            {stats.offlineMode ? (
              <WifiOff className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            ) : (
              <Wifi className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <div>
              <div className="text-xs font-medium text-white">
                {stats.offlineMode ? 'Offline Mode Active' : 'Online Streaming'}
              </div>
              <div className="text-[11px] text-slate-400">
                {stats.offlineMode
                  ? 'Serving local cache & procedural terrain'
                  : 'Auto-caching imagery & DEM tiles'}
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={stats.offlineMode}
            aria-label="Toggle Offline Mode"
            onClick={() => onToggleOffline(!stats.offlineMode)}
            className={`hud-btn px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              stats.offlineMode
                ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                : 'bg-white/10 text-slate-200 hover:bg-white/16 border border-white/10'
            }`}
          >
            {stats.offlineMode ? 'Go Online' : 'Go Offline'}
          </button>
        </div>

        {/* Pre-cache CTA */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={stats.isCaching}
            onClick={onCacheVisibleRegion}
            className="hud-btn w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-b from-sky-400 to-sky-500 hover:from-sky-300 hover:to-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-xs cursor-pointer whitespace-nowrap shadow-[0_4px_16px_rgba(56,189,248,0.28)]"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>
              {stats.isCaching
                ? `Caching Region (${stats.progress}%)`
                : `Cache Visible Region (${imageryMode})`}
            </span>
          </button>

          {stats.isCaching && (
            <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-150"
                style={{ width: `${stats.progress}%` }}
              />
            </div>
          )}

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Pre-downloads imagery and 3D elevation heightmaps around{' '}
            <span className="text-slate-200">{activeRegionName}</span> into local browser cache.
          </p>
        </div>
      </div>

      {/* Cached Regions List */}
      <div className="flex-1 overflow-y-auto terra-scroll p-4">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-xs font-semibold text-slate-200">Saved Offline Regions</h3>
          {stats.tileCount > 0 && (
            <button
              type="button"
              onClick={onClearCache}
              className="hud-btn inline-flex items-center gap-1 text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              <span>Clear Cache</span>
            </button>
          )}
        </div>

        {stats.cachedRegions.length === 0 ? (
          <div className="border border-dashed border-white/12 rounded-xl px-4 py-8 text-center">
            <HardDrive className="w-5 h-5 text-slate-500 mx-auto mb-2" aria-hidden="true" />
            <p className="text-xs font-medium text-slate-300">No regions pre-cached yet</p>
            <p className="text-[11px] text-slate-500 mt-1">
              Click “Cache Visible Region” above to store tiles for offline 3D exploration.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {stats.cachedRegions.map((reg) => (
              <div
                key={reg.id}
                className="bg-white/[0.04] border border-white/10 rounded-xl px-3 py-2.5"
              >
                <div className="text-xs font-medium text-white truncate">{reg.name}</div>
                <div className="text-[11px] text-slate-400 font-mono-tabular mt-1">
                  {reg.tileCount} tiles · Z{reg.minZoom}–Z{reg.maxZoom} ·{' '}
                  {formatBytes(reg.estimatedBytes)} · {reg.cachedAt}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
