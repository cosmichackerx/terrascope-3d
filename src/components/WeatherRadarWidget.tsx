import { useMemo } from 'react';
import {
  computeRadarSweepAngleDeg,
  sampleWeatherRadarCells,
  type WeatherRadarCell,
} from '../geo/weatherRadar';
import type { WeatherMode } from '../geo/types';

interface WeatherRadarWidgetProps {
  active: boolean;
  lat: number;
  lng: number;
  headingDeg: number;
  weather: WeatherMode;
  simTimeSec: number;
}

function cellColor(severity: WeatherRadarCell['severity']): string {
  switch (severity) {
    case 'severe':
      return 'rgba(217, 70, 239, 0.78)';
    case 'heavy':
      return 'rgba(244, 63, 94, 0.72)';
    case 'moderate':
      return 'rgba(245, 158, 11, 0.65)';
    default:
      return 'rgba(16, 185, 129, 0.56)';
  }
}

/**
 * Compact circular cockpit weather radar sweep displaying live storm cells
 * rotated heading-up around the aircraft out to 16 nm.
 */
export function WeatherRadarWidget({
  active,
  lat,
  lng,
  headingDeg,
  weather,
  simTimeSec,
}: WeatherRadarWidgetProps) {
  const cells = useMemo(
    () => sampleWeatherRadarCells(lat, lng, weather, Math.floor(simTimeSec * 2) * 0.5),
    [lat, lng, weather, Math.floor(simTimeSec * 2)],
  );

  if (!active || weather === 'clear') return null;

  const sweepDeg = computeRadarSweepAngleDeg(simTimeSec, 90);
  const hRad = (headingDeg * Math.PI) / 180;
  const maxRangeNm = 16;

  return (
    <div
      data-testid="weather-radar-widget"
      aria-label="Live cockpit weather radar sweep"
      className="fixed bottom-14 right-4 z-30 w-[132px] h-[132px] rounded-full hud-glass-elevated border border-emerald-400/35 bg-slate-950/88 p-1.5 pointer-events-none select-none shadow-[0_0_24px_rgba(16,185,129,0.16)]"
    >
      <svg viewBox="0 0 100 100" className="w-full h-full rounded-full bg-[#03110d]/95">
        {/* Range rings */}
        <circle cx="50" cy="50" r="16" fill="none" stroke="rgba(52,211,153,0.2)" strokeWidth="0.6" />
        <circle cx="50" cy="50" r="32" fill="none" stroke="rgba(52,211,153,0.2)" strokeWidth="0.6" />
        <circle cx="50" cy="50" r="47" fill="none" stroke="rgba(52,211,153,0.32)" strokeWidth="0.8" />
        <line x1="50" y1="3" x2="50" y2="97" stroke="rgba(52,211,153,0.14)" strokeWidth="0.5" />
        <line x1="3" y1="50" x2="97" y2="50" stroke="rgba(52,211,153,0.14)" strokeWidth="0.5" />

        {/* Storm cells rotated heading-up */}
        {cells.map((c) => {
          const rx = c.dxNm * Math.cos(hRad) - c.dyNm * Math.sin(hRad);
          const ry = c.dxNm * Math.sin(hRad) + c.dyNm * Math.cos(hRad);
          const sx = 50 + (rx / maxRangeNm) * 44;
          const sy = 50 - (ry / maxRangeNm) * 44;
          const sr = Math.max(4, (c.radiusNm / maxRangeNm) * 44);
          return (
            <circle
              key={c.id}
              cx={sx}
              cy={sy}
              r={sr}
              fill={cellColor(c.severity)}
              style={{ filter: 'blur(2px)' }}
            />
          );
        })}

        {/* Rotating radar sweep beam */}
        <g transform={`rotate(${sweepDeg.toFixed(1)} 50 50)`}>
          <path d="M 50 50 L 50 3 A 47 47 0 0 0 28 8 Z" fill="rgba(52,211,153,0.22)" />
          <line x1="50" y1="50" x2="50" y2="3" stroke="#34d399" strokeWidth="1.2" />
        </g>

        {/* Center aircraft glyph */}
        <circle cx="50" cy="50" r="2.2" fill="#e2e8f0" />
      </svg>

      <div className="absolute inset-x-0 -top-4 text-center text-[9px] font-mono-tabular font-semibold tracking-wider text-emerald-300 uppercase">
        WXR · 16 NM
      </div>
    </div>
  );
}
