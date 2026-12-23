import { memo } from 'react';
import { Activity, Cpu, Gauge, X } from 'lucide-react';
import { classifyPerfStatus, type PerfTelemetrySample } from '../geo/adaptiveQuality';

interface PerfMonitorPanelProps {
  sample: PerfTelemetrySample | null;
  historyMs: number[];
  isSoftwareGl: boolean;
  adaptiveEnabled: boolean;
  onToggleAdaptive?: () => void;
  onClose: () => void;
}

export const PerfMonitorPanel = memo(function PerfMonitorPanel({
  sample,
  historyMs,
  isSoftwareGl,
  adaptiveEnabled,
  onToggleAdaptive,
  onClose,
}: PerfMonitorPanelProps) {
  const effectiveSample: PerfTelemetrySample = sample ?? {
    fps: isSoftwareGl ? 30 : 60,
    renderRateHz: isSoftwareGl ? 10 : 60,
    frameTimeMs: isSoftwareGl ? 24.0 : 8.5,
    maxFrameTimeMs: isSoftwareGl ? 28.0 : 12.0,
    terrainSse: isSoftwareGl ? 10.5 : 4.1,
    fogSseFactor: isSoftwareGl ? 4.8 : 2.8,
    loadingDescendantLimit: isSoftwareGl ? 7 : 10,
    maxDemZoom: isSoftwareGl ? 11 : 13,
    resolutionScale: isSoftwareGl ? 0.54 : 1.0,
    queuedTiles: 0,
    idleRenderMode: false,
    tierLabel: isSoftwareGl ? 'Performance' : 'Balanced',
    isSoftwareGl,
    stutterReliefActive: false,
    timestampMs: 0,
  };

  const health = classifyPerfStatus(effectiveSample);
  const budgetMs = effectiveSample.isSoftwareGl ? 33.3 : 16.7;

  const statusTone =
    health.status === 'SMOOTH'
      ? 'bg-emerald-500/18 text-emerald-300 border-emerald-400/40'
      : health.status === 'MODERATE'
        ? 'bg-amber-500/18 text-amber-300 border-amber-400/40'
        : 'bg-rose-500/20 text-rose-300 border-rose-400/45';

  const fpsColor =
    health.status === 'SMOOTH'
      ? 'text-emerald-300'
      : health.status === 'MODERATE'
        ? 'text-amber-300'
        : 'text-rose-300';

  const sparkValues = historyMs.length > 0 ? historyMs : [effectiveSample.frameTimeMs];
  const chartW = 248;
  const chartH = 42;
  const maxY = Math.max(budgetMs * 1.4, ...sparkValues, 24);
  const budgetY = Math.max(4, Math.min(chartH - 4, chartH - (budgetMs / maxY) * (chartH - 6) - 3));

  const pointsAttr =
    sparkValues.length === 1
      ? `0,${(chartH - (sparkValues[0] / maxY) * (chartH - 6) - 3).toFixed(1)} ${chartW},${(chartH - (sparkValues[0] / maxY) * (chartH - 6) - 3).toFixed(1)}`
      : sparkValues
          .map((val, idx) => {
            const x = (idx / (sparkValues.length - 1)) * chartW;
            const y = chartH - (Math.min(maxY, Math.max(0, val)) / maxY) * (chartH - 6) - 3;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ');

  const areaAttr = `0,${chartH} ${pointsAttr} ${chartW},${chartH}`;
  const strokeColor =
    health.status === 'SMOOTH'
      ? '#34d399'
      : health.status === 'MODERATE'
        ? '#fbbf24'
        : '#fb7185';

  return (
    <aside
      data-testid="perf-monitor-panel"
      aria-label="Live Performance and Terrain LOD Monitor"
      className="fixed top-[56px] md:top-[108px] left-3 z-25 w-[276px] hud-glass-elevated rounded-2xl p-3 text-slate-100 space-y-2.5 hud-enter-pop"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Activity className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold tracking-tight text-white truncate">
            Perf Monitor
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            data-testid="perf-status-badge"
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold border ${statusTone}`}
          >
            {health.status}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Performance Monitor"
            className="hud-btn p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Primary FPS & Frame-Time Readouts */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-white/[0.04] border border-white/10 px-2.5 py-2">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
            <span>Frame Rate</span>
            <Gauge className="w-3 h-3 text-slate-500" aria-hidden="true" />
          </div>
          <div className="mt-0.5 flex items-baseline gap-1.5">
            <span
              data-testid="perf-fps-value"
              className={`text-xl font-bold font-mono-tabular leading-none ${fpsColor}`}
            >
              {effectiveSample.fps}
            </span>
            <span className="text-[11px] font-mono-tabular text-slate-400">FPS</span>
          </div>
          <div className="mt-1 text-[10px] font-mono-tabular text-slate-400 truncate">
            {effectiveSample.idleRenderMode
              ? 'On-demand idle'
              : effectiveSample.renderRateHz < effectiveSample.fps * 0.8
                ? `${effectiveSample.renderRateHz} WebGL draws/s`
                : 'Active 1:1 WebGL'}
          </div>
        </div>

        <div className="rounded-xl bg-white/[0.04] border border-white/10 px-2.5 py-2">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
            <span>Frame Time</span>
            <Cpu className="w-3 h-3 text-slate-500" aria-hidden="true" />
          </div>
          <div className="mt-0.5 flex items-baseline gap-1">
            <span
              data-testid="perf-frametime-value"
              className="text-xl font-bold font-mono-tabular leading-none text-slate-100"
            >
              {effectiveSample.frameTimeMs.toFixed(1)}
            </span>
            <span className="text-[11px] font-mono-tabular text-slate-400">ms</span>
          </div>
          <div className="mt-1 text-[10px] font-mono-tabular text-slate-400 truncate">
            Peak {effectiveSample.maxFrameTimeMs.toFixed(1)} ms
          </div>
        </div>
      </div>

      {/* Frame-Time History Sparkline + Target Budget Line */}
      <div className="rounded-xl bg-[#070b13]/90 border border-white/10 px-2 py-1.5">
        <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-400 mb-1">
          <span>Frame Time Trace</span>
          <span>Target ≤ {budgetMs} ms</span>
        </div>
        <svg
          width={chartW}
          height={chartH}
          viewBox={`0 0 ${chartW} ${chartH}`}
          className="w-full h-[42px] overflow-visible block"
          aria-hidden="true"
        >
          <line
            x1={0}
            y1={budgetY}
            x2={chartW}
            y2={budgetY}
            stroke="rgba(148, 163, 184, 0.35)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <polygon points={areaAttr} fill={strokeColor} fillOpacity="0.14" />
          <polyline
            fill="none"
            stroke={strokeColor}
            strokeWidth="1.75"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={pointsAttr}
          />
        </svg>
      </div>

      {/* Cesium Terrain LOD & Queue Diagnostics */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-1 border-t border-white/10 text-[10.5px] font-mono-tabular">
        <div className="flex items-center justify-between whitespace-nowrap gap-1">
          <span className="text-slate-400">Tier</span>
          <span className="text-slate-100 font-semibold">
            {effectiveSample.tierLabel === 'Performance' ? 'Perf' : effectiveSample.tierLabel}
            {effectiveSample.isSoftwareGl ? '·SW' : ''}
          </span>
        </div>
        <div className="flex items-center justify-between whitespace-nowrap gap-1">
          <span className="text-slate-400">Terrain SSE</span>
          <span data-testid="perf-terrain-sse" className="text-sky-300 font-semibold">
            {effectiveSample.terrainSse.toFixed(1)}
          </span>
        </div>
        <div className="flex items-center justify-between whitespace-nowrap gap-1">
          <span className="text-slate-400">Fog SSE ×</span>
          <span className="text-slate-200">{effectiveSample.fogSseFactor.toFixed(1)}</span>
        </div>
        <div className="flex items-center justify-between whitespace-nowrap gap-1">
          <span className="text-slate-400">Desc / DEM</span>
          <span className="text-slate-200">
            {effectiveSample.loadingDescendantLimit} · Z{effectiveSample.maxDemZoom}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400">Tile Queue</span>
          <span
            className={
              effectiveSample.queuedTiles > 6 ? 'text-amber-300 font-semibold' : 'text-slate-200'
            }
          >
            {effectiveSample.queuedTiles}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400">Res Scale</span>
          <span className="text-slate-200">{effectiveSample.resolutionScale.toFixed(2)}×</span>
        </div>
      </div>

      {/* Bottleneck Diagnostic Footer + Auto LOD Toggle */}
      <div className="pt-1.5 border-t border-white/10 flex items-center justify-between gap-2 text-[10.5px]">
        <span data-testid="perf-bottleneck-hint" className="text-slate-300 truncate">
          {health.bottleneck}
        </span>
        {onToggleAdaptive && (
          <button
            type="button"
            onClick={onToggleAdaptive}
            data-testid="perf-auto-lod-btn"
            className={`hud-btn px-2 py-0.5 rounded-md font-mono-tabular text-[10px] font-semibold cursor-pointer shrink-0 border ${
              adaptiveEnabled
                ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                : 'bg-white/6 text-slate-400 border-white/12'
            }`}
            title="Toggle Adaptive Terrain LOD scaling"
          >
            Auto {adaptiveEnabled ? 'ON' : 'OFF'}
          </button>
        )}
      </div>
    </aside>
  );
});
