import { Crosshair, MapPin, ShieldCheck, X } from 'lucide-react';
import type { LandingZoneCandidate, TacticalAnalysisResult } from '../geo/types';

interface TacticalOverlayProps {
  analysis: TacticalAnalysisResult;
  hasWaypointsBar: boolean;
  onFocusLandingZone: (lz: LandingZoneCandidate) => void;
  onClose: () => void;
}

export function TacticalOverlay({
  analysis,
  hasWaypointsBar,
  onFocusLandingZone,
  onClose,
}: TacticalOverlayProps) {
  const { centerSlope, landingZones } = analysis;

  const slopeStatusColor =
    centerSlope.category === 'flat'
      ? 'text-emerald-400'
      : centerSlope.category === 'moderate'
        ? 'text-amber-400'
        : 'text-rose-400';

  const slopeClassification =
    centerSlope.category === 'flat'
      ? 'Safe Flat'
      : centerSlope.category === 'moderate'
        ? 'Moderate Grade'
        : 'Steep Terrain';

  return (
    <aside
      aria-label="Tactical Slope & Landing Zone Analysis"
      data-testid="tactical-overlay-panel"
      className={`fixed ${
        hasWaypointsBar ? 'top-[106px]' : 'top-[62px]'
      } right-3 z-20 w-[290px] sm:w-[310px] max-h-[calc(100vh-290px)] overflow-y-auto terra-scroll hud-glass-elevated rounded-2xl p-3.5 space-y-3`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold tracking-tight text-white flex items-center gap-1.5">
            <Crosshair className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            <span>Tactical Overlay</span>
          </div>
          <div className="text-[11px] text-slate-400">
            Live slope gradient &amp; landing zone scan
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Tactical Overlay"
          className="hud-btn p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Live Center Terrain Slope Readout */}
      <div className="pt-2.5 border-t border-white/10 space-y-1.5">
        <div className="flex items-baseline justify-between">
          <span className="text-[11px] text-slate-400">Center Terrain Slope</span>
          <span
            data-testid="tactical-center-slope"
            className={`text-xs font-mono-tabular font-semibold ${slopeStatusColor}`}
          >
            {centerSlope.slopeDeg.toFixed(1)}° · {slopeClassification}
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-300">
          <span>Grade {centerSlope.gradePct.toFixed(1)}%</span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span>Aspect {centerSlope.aspectLabel}</span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span>{Math.round(centerSlope.elevM)} m MSL</span>
        </div>
      </div>

      {/* 3-Band Slope Gradient Legend */}
      <div className="pt-2.5 border-t border-white/10 space-y-1.5">
        <div className="text-[11px] text-slate-400">Slope Gradient Scale</div>
        <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono-tabular">
          <div className="flex items-center gap-1.5 text-emerald-300">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/80 shrink-0" />
            <span>&lt; 6° LZ</span>
          </div>
          <div className="flex items-center gap-1.5 text-amber-300">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500/80 shrink-0" />
            <span>6–14° Mod</span>
          </div>
          <div className="flex items-center gap-1.5 text-rose-300">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/80 shrink-0" />
            <span>14°+ Steep</span>
          </div>
        </div>
      </div>

      {/* Candidate Landing Zones List */}
      <div className="pt-2.5 border-t border-white/10 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-300 font-medium flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span>Potential Landing Zones</span>
          </span>
          <span className="font-mono-tabular text-slate-400">
            {landingZones.filter((l) => l.status === 'SUITABLE').length}/{landingZones.length} Clear
          </span>
        </div>

        <div className="divide-y divide-white/8" data-testid="tactical-lz-list">
          {landingZones.map((lz) => {
            const scoreColor =
              lz.status === 'SUITABLE'
                ? 'text-emerald-400'
                : lz.status === 'CAUTION'
                  ? 'text-amber-400'
                  : 'text-rose-400';

            return (
              <button
                key={lz.id}
                type="button"
                data-testid={`tactical-lz-btn-${lz.id}`}
                onClick={() => onFocusLandingZone(lz)}
                className="w-full py-2 px-1.5 text-left hover:bg-white/6 rounded-md transition-colors cursor-pointer flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono-tabular font-semibold text-white">{lz.label}</span>
                    <span className="text-slate-500" aria-hidden="true">
                      ·
                    </span>
                    <span className={`font-mono-tabular font-semibold ${scoreColor}`}>
                      {lz.suitabilityPct}%
                    </span>
                    <span className="text-slate-500" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[11px] text-slate-300">{lz.status}</span>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-400 mt-0.5">
                    Slope {lz.slopeDeg.toFixed(1)}° · {lz.elevM} m · {lz.radiusM} m pad
                  </div>
                </div>
                <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
