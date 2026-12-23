import { memo } from 'react';
import { Mountain } from 'lucide-react';
import type { EgpwsProfile } from '../geo/egpws';
import type { HudColorPalette } from '../geo/hudThemes';

interface EgpwsProfileStripProps {
  profile: EgpwsProfile;
  palette: HudColorPalette;
  nvgMode?: boolean;
}

export const EgpwsProfileStrip = memo(function EgpwsProfileStrip({
  profile,
  palette,
  nvgMode = false,
}: EgpwsProfileStripProps) {
  const { samples, minClearanceM, alertLevel } = profile;
  if (samples.length < 2) return null;

  const w = 180;
  const h = 48;
  const allElevs = samples.flatMap((s) => [s.terrainElevM, s.projectedAltM]);
  const minVal = Math.max(0, Math.min(...allElevs) - 120);
  const maxVal = Math.max(minVal + 500, Math.max(...allElevs) + 180);

  const toY = (altM: number) => h - 4 - ((altM - minVal) / (maxVal - minVal)) * (h - 8);
  const toX = (idx: number) => (idx / (samples.length - 1)) * w;

  const terrainPts = [
    `0,${h}`,
    ...samples.map((s, i) => `${toX(i).toFixed(1)},${toY(s.terrainElevM).toFixed(1)}`),
    `${w},${h}`,
  ].join(' ');

  const pathPts = samples
    .map((s, i) => `${toX(i).toFixed(1)},${toY(s.projectedAltM).toFixed(1)}`)
    .join(' ');

  const terrainFill =
    alertLevel === 'warning'
      ? 'rgba(244,63,94,0.45)'
      : alertLevel === 'caution'
        ? 'rgba(245,158,11,0.38)'
        : 'rgba(52,211,153,0.28)';

  const terrainStroke =
    alertLevel === 'warning'
      ? '#fb7185'
      : alertLevel === 'caution'
        ? '#fbbf24'
        : palette.stroke;

  return (
    <div
      data-testid="egpws-vsd-strip"
      data-egpws-alert={alertLevel}
      className={`hud-glass rounded-xl px-2.5 py-1.5 pointer-events-none select-none w-[196px] ${
        nvgMode ? 'nvg-efis-active' : ''
      }`}
    >
      <div className="flex items-center justify-between text-[9px] font-mono-tabular mb-1">
        <span className={`inline-flex items-center gap-1 font-semibold ${palette.text}`}>
          <Mountain className="w-2.5 h-2.5" aria-hidden="true" />
          <span>EGPWS VSD 10KM</span>
        </span>
        <span
          className={
            alertLevel === 'warning'
              ? 'text-rose-300 font-bold'
              : alertLevel === 'caution'
                ? 'text-amber-300 font-semibold'
                : 'text-emerald-300'
          }
        >
          {minClearanceM >= 0 ? `+${minClearanceM}m` : `${minClearanceM}m`}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-11 overflow-hidden rounded bg-slate-950/65">
        <polygon points={terrainPts} fill={terrainFill} stroke={terrainStroke} strokeWidth="1.2" />
        <polyline
          points={pathPts}
          fill="none"
          stroke={palette.stroke}
          strokeWidth="1.5"
          strokeDasharray="3 2"
        />
      </svg>
    </div>
  );
});
