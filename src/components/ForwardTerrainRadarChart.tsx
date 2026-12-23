import { memo, useId, useState, type PointerEvent } from 'react';
import { AlertTriangle, Mountain } from 'lucide-react';
import type { EgpwsProfile } from '../geo/egpws';
import type { HudColorPalette } from '../geo/hudThemes';

export type TerrainRadarHorizonKm = 5 | 10 | 20;

interface ForwardTerrainRadarChartProps {
  profile: EgpwsProfile;
  palette: HudColorPalette;
  nvgMode?: boolean;
  useImperial?: boolean;
  horizonKm: TerrainRadarHorizonKm;
  onChangeHorizonKm?: (km: TerrainRadarHorizonKm) => void;
}

const HORIZON_OPTIONS: readonly TerrainRadarHorizonKm[] = [5, 10, 20];

export const ForwardTerrainRadarChart = memo(function ForwardTerrainRadarChart({
  profile,
  palette,
  nvgMode = false,
  useImperial = false,
  horizonKm,
  onChangeHorizonKm,
}: ForwardTerrainRadarChartProps) {
  const gradId = useId();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const { samples, minClearanceM, maxTerrainElevM, peakDistanceKm, timeToImpactSec, alertLevel, statusText } =
    profile;
  if (samples.length < 2) return null;

  const svgW = 220;
  const svgH = 88;
  const padL = 26;
  const padR = 6;
  const padT = 8;
  const padB = 14;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const allAlts = samples.flatMap((s) => [s.terrainElevM, s.corridorPeakElevM, s.projectedAltM, s.cautionFloorM]);
  const rawMin = Math.min(...allAlts);
  const rawMax = Math.max(...allAlts);
  const minVal = Math.max(0, Math.floor((rawMin - 120) / 100) * 100);
  const maxVal = Math.max(minVal + 600, Math.ceil((rawMax + 180) / 100) * 100);
  const altSpan = Math.max(100, maxVal - minVal);

  const toX = (idx: number) => padL + (idx / (samples.length - 1)) * plotW;
  const toY = (altM: number) => padT + (1 - (altM - minVal) / altSpan) * plotH;

  const fmtAlt = (meters: number, signed = false) => {
    const val = useImperial ? Math.round(meters * 3.28084) : Math.round(meters);
    const unit = useImperial ? 'FT' : 'M';
    const prefix = signed && val >= 0 ? '+' : '';
    return `${prefix}${val.toLocaleString()}${unit}`;
  };

  const fmtCompactAxis = (meters: number) => {
    const val = useImperial ? Math.round(meters * 3.28084) : Math.round(meters);
    return val >= 1000 ? `${(val / 1000).toFixed(1)}k` : String(val);
  };

  const terrainPolygonPts = [
    `${padL},${padT + plotH}`,
    ...samples.map((s, i) => `${toX(i).toFixed(1)},${toY(s.terrainElevM).toFixed(1)}`),
    `${padL + plotW},${padT + plotH}`,
  ].join(' ');

  const corridorPeakPts = samples
    .map((s, i) => `${toX(i).toFixed(1)},${toY(s.corridorPeakElevM).toFixed(1)}`)
    .join(' ');

  const warningLinePts = samples
    .map((s, i) => `${toX(i).toFixed(1)},${toY(s.warningFloorM).toFixed(1)}`)
    .join(' ');

  const cautionLinePts = samples
    .map((s, i) => `${toX(i).toFixed(1)},${toY(s.cautionFloorM).toFixed(1)}`)
    .join(' ');

  const flightPathPts = samples
    .map((s, i) => `${toX(i).toFixed(1)},${toY(s.projectedAltM).toFixed(1)}`)
    .join(' ');

  const ownshipY = toY(samples[0].projectedAltM);
  const midAltM = (minVal + maxVal) / 2;

  const impactIdx = samples.findIndex((s, i) => i > 0 && s.clearanceM <= 0);
  const peakIdx = samples.reduce(
    (best, s, i) => (s.corridorPeakElevM >= samples[best].corridorPeakElevM ? i : best),
    0,
  );

  const isLandingMode = Boolean(profile.landingMode);

  const terrainColor = nvgMode
    ? '#4ade80'
    : isLandingMode
      ? '#38bdf8'
      : alertLevel === 'warning'
        ? '#fb7185'
        : alertLevel === 'caution'
          ? '#fbbf24'
          : '#34d399';

  const statusToneClass = nvgMode
    ? 'text-emerald-300'
    : isLandingMode
      ? 'text-cyan-300 font-semibold'
      : alertLevel === 'warning'
        ? 'text-rose-300 font-bold'
        : alertLevel === 'caution'
          ? 'text-amber-300 font-semibold'
          : 'text-emerald-300';

  const borderAlertClass = nvgMode
    ? ''
    : isLandingMode
      ? 'border-cyan-400/50'
      : alertLevel === 'warning'
        ? 'border-rose-400/75 shadow-[0_0_16px_rgba(244,63,94,0.28)]'
        : alertLevel === 'caution'
          ? 'border-amber-400/60'
          : '';

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgCoordX = ((e.clientX - rect.left) / rect.width) * svgW;
    const norm = Math.max(0, Math.min(1, (svgCoordX - padL) / plotW));
    const idx = Math.round(norm * (samples.length - 1));
    setHoverIdx(idx);
  };

  const activeSample = hoverIdx !== null ? samples[hoverIdx] : null;

  return (
    <section
      data-testid="forward-terrain-radar-chart"
      aria-label="Forward-Looking Terrain Profile Radar"
      className={`hud-glass rounded-xl p-2 pointer-events-auto select-none w-[232px] ${borderAlertClass} ${
        nvgMode ? 'nvg-efis-active' : ''
      }`}
    >
      {/* Hidden compatibility attribute container / primary testid wrapper */}
      <div
        data-testid="egpws-vsd-strip"
        data-egpws-alert={alertLevel}
        data-landing-mode={isLandingMode ? 'true' : 'false'}
        data-horizon-km={horizonKm}
        className="space-y-1"
      >
        {/* Header Row: Title + Range Buttons */}
        <div className="flex items-center justify-between gap-1.5">
          <div className={`inline-flex items-center gap-1 text-[10px] font-semibold tracking-wide ${palette.text}`}>
            {alertLevel === 'warning' ? (
              <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" aria-hidden="true" />
            ) : (
              <Mountain className="w-3 h-3 shrink-0" aria-hidden="true" />
            )}
            <span className="whitespace-nowrap">TERRAIN RADAR</span>
          </div>

          {onChangeHorizonKm && (
            <div className="flex items-center gap-0.5 bg-slate-950/75 border border-white/10 rounded-md p-0.5">
              {HORIZON_OPTIONS.map((km) => {
                const active = horizonKm === km;
                return (
                  <button
                    key={km}
                    type="button"
                    data-testid={`terrain-radar-range-${km}`}
                    aria-pressed={active}
                    onClick={() => onChangeHorizonKm(km)}
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono-tabular font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {km}K
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Collision Avoidance Status & Minimum Clearance Readout */}
        <div
          data-testid="terrain-radar-status"
          className="flex items-center justify-between text-[9.5px] font-mono-tabular"
        >
          <span className={statusToneClass}>
            {statusText}
            {timeToImpactSec !== null ? ` · ${timeToImpactSec}s` : ''}
          </span>
          <span className="text-slate-300">
            CLR{' '}
            <strong className={statusToneClass}>
              {fmtAlt(minClearanceM, true)}
            </strong>
          </span>
        </div>

        {/* Forward Elevation Profile SVG Radar */}
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full h-[86px] rounded-md bg-slate-950/80 border border-white/10 cursor-crosshair block"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverIdx(null)}
          role="img"
          aria-label={`Terrain elevation radar ahead out to ${horizonKm} km. ${statusText}, minimum clearance ${minClearanceM} meters.`}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={terrainColor} stopOpacity="0.52" />
              <stop offset="100%" stopColor={terrainColor} stopOpacity="0.08" />
            </linearGradient>
          </defs>

          {/* Horizontal Elevation Reference Grid */}
          {[maxVal, midAltM, minVal].map((val, idx) => {
            const y = toY(val);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke="rgba(148,163,184,0.16)"
                  strokeWidth="0.6"
                  strokeDasharray="2 2"
                />
                <text
                  x={padL - 3}
                  y={y + 2.5}
                  textAnchor="end"
                  fill="rgba(148,163,184,0.75)"
                  fontSize="6.5"
                  fontFamily="monospace"
                >
                  {fmtCompactAxis(val)}
                </text>
              </g>
            );
          })}

          {/* Vertical Range Gates (0, 50%, 100%) */}
          {[0, 0.5, 1].map((frac) => {
            const x = padL + frac * plotW;
            const kmLabel = frac === 0 ? '0' : `${Math.round(horizonKm * frac)}KM`;
            return (
              <g key={frac}>
                <line
                  x1={x}
                  y1={padT}
                  x2={x}
                  y2={padT + plotH}
                  stroke="rgba(148,163,184,0.16)"
                  strokeWidth="0.6"
                />
                <text
                  x={frac === 1 ? x - 1 : x}
                  y={svgH - 3}
                  textAnchor={frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle'}
                  fill="rgba(148,163,184,0.75)"
                  fontSize="6.5"
                  fontFamily="monospace"
                >
                  {kmLabel}
                </text>
              </g>
            );
          })}

          {/* 320m Amber Caution & 120m Red Warning TAWS Envelopes */}
          <polyline
            points={cautionLinePts}
            fill="none"
            stroke={nvgMode ? 'rgba(74,222,128,0.35)' : 'rgba(251,191,36,0.45)'}
            strokeWidth="0.8"
            strokeDasharray="2 2"
          />
          <polyline
            points={warningLinePts}
            fill="none"
            stroke={nvgMode ? 'rgba(134,239,172,0.5)' : 'rgba(251,113,133,0.65)'}
            strokeWidth="0.9"
            strokeDasharray="3 1.5"
          />

          {/* Centerline Terrain Elevation Fill & Corridor Flank Crest */}
          <polygon
            points={terrainPolygonPts}
            fill={`url(#${gradId})`}
            stroke={terrainColor}
            strokeWidth="1.35"
          />
          <polyline
            points={corridorPeakPts}
            fill="none"
            stroke={terrainColor}
            strokeOpacity="0.65"
            strokeWidth="0.9"
            strokeDasharray="1.5 1.5"
          />

          {/* Peak Terrain Marker */}
          {maxTerrainElevM > 0 && (
            <circle
              cx={toX(peakIdx)}
              cy={toY(samples[peakIdx].corridorPeakElevM)}
              r="2.1"
              fill={terrainColor}
            />
          )}

          {/* Projected Aircraft Flight Trajectory Vector */}
          <polyline
            points={flightPathPts}
            fill="none"
            stroke={palette.stroke}
            strokeWidth="1.5"
            strokeDasharray="4 2"
          />

          {/* Ownship Nose Marker */}
          <polygon
            points={`${padL - 2},${ownshipY - 2.8} ${padL + 3.5},${ownshipY} ${padL - 2},${ownshipY + 2.8}`}
            fill={palette.stroke}
          />

          {/* Collision Intersection Reticle when trajectory enters terrain (suppressed in Landing Mode) */}
          {impactIdx > 0 && !isLandingMode && (
            <g data-testid="terrain-radar-impact-marker">
              <circle
                cx={toX(impactIdx)}
                cy={toY(samples[impactIdx].corridorPeakElevM)}
                r="4.5"
                fill="rgba(244,63,94,0.28)"
                stroke="#fb7185"
                strokeWidth="1"
              />
              <line
                x1={toX(impactIdx) - 3}
                y1={toY(samples[impactIdx].corridorPeakElevM) - 3}
                x2={toX(impactIdx) + 3}
                y2={toY(samples[impactIdx].corridorPeakElevM) + 3}
                stroke="#fda4af"
                strokeWidth="1.2"
              />
              <line
                x1={toX(impactIdx) + 3}
                y1={toY(samples[impactIdx].corridorPeakElevM) - 3}
                x2={toX(impactIdx) - 3}
                y2={toY(samples[impactIdx].corridorPeakElevM) + 3}
                stroke="#fda4af"
                strokeWidth="1.2"
              />
            </g>
          )}

          {/* Interactive Hover Crosshair Probe */}
          {activeSample && hoverIdx !== null && (
            <g>
              <line
                x1={toX(hoverIdx)}
                y1={padT}
                x2={toX(hoverIdx)}
                y2={padT + plotH}
                stroke="#38bdf8"
                strokeWidth="0.8"
                strokeDasharray="2 1"
              />
              <circle
                cx={toX(hoverIdx)}
                cy={toY(activeSample.corridorPeakElevM)}
                r="2.4"
                fill="#38bdf8"
                stroke="#0f172a"
                strokeWidth="0.8"
              />
            </g>
          )}
        </svg>

        {/* Bottom Peak / Interactive Probe Summary */}
        <div className="flex items-center justify-between text-[9px] font-mono-tabular text-slate-400">
          {activeSample ? (
            <>
              <span className="text-sky-300">@ {activeSample.distanceKm.toFixed(1)} KM</span>
              <span>TERR {fmtAlt(activeSample.corridorPeakElevM)}</span>
              <span
                className={
                  activeSample.severity === 'warning'
                    ? 'text-rose-300 font-semibold'
                    : activeSample.severity === 'caution'
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                }
              >
                {fmtAlt(activeSample.clearanceM, true)}
              </span>
            </>
          ) : (
            <>
              <span>PEAK {fmtAlt(maxTerrainElevM)}</span>
              <span>@ {peakDistanceKm.toFixed(1)} KM</span>
            </>
          )}
        </div>
      </div>
    </section>
  );
});
