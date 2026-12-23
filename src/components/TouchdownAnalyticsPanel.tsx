import { useMemo, useState } from 'react';
import {
  computeGlideSlopeChartMetrics,
  computeTouchdownMapCoords,
  type TouchdownScorecard,
} from '../geo/runwayLanding';

interface TouchdownAnalyticsPanelProps {
  scorecard: TouchdownScorecard;
  /** Optional historical touchdowns at the same airport to show comparison dots on the runway map */
  comparisonLandings?: readonly TouchdownScorecard[];
  compact?: boolean;
}

function markerColorForGrade(grade: TouchdownScorecard['grade']): string {
  switch (grade) {
    case 'BUTTER':
      return '#22d3ee';
    case 'S':
      return '#34d399';
    case 'A':
      return '#38bdf8';
    case 'B':
      return '#fbbf24';
    case 'C':
      return '#fb923c';
    default:
      return '#fb7185';
  }
}

export function TouchdownAnalyticsPanel({
  scorecard,
  comparisonLandings = [],
  compact = false,
}: TouchdownAnalyticsPanelProps) {
  const [hoveredDotId, setHoveredDotId] = useState<string | null>(null);
  const [hoverTraceIdx, setHoverTraceIdx] = useState<number | null>(null);

  const mapCoords = useMemo(() => computeTouchdownMapCoords(scorecard), [scorecard]);
  const gsMetrics = useMemo(
    () =>
      computeGlideSlopeChartMetrics(
        scorecard.approachTrace ?? [],
        scorecard.glideSlopeDeg ?? 3.0,
      ),
    [scorecard.approachTrace, scorecard.glideSlopeDeg],
  );

  const peers = useMemo(
    () =>
      comparisonLandings
        .filter((item) => item.id !== scorecard.id && item.airportIcao === scorecard.airportIcao)
        .slice(0, 6)
        .map((item) => ({ item, coords: computeTouchdownMapCoords(item) })),
    [comparisonLandings, scorecard.id, scorecard.airportIcao],
  );

  const activeDot = hoveredDotId
    ? peers.find((p) => p.item.id === hoveredDotId)?.item ?? scorecard
    : scorecard;
  const activeDotOffset =
    typeof activeDot.crossOffsetM === 'number'
      ? activeDot.crossOffsetM
      : activeDot.centerlineErrorM;
  const activeDotSide =
    Math.abs(activeDotOffset) < 1 ? 'ON CL' : activeDotOffset < 0 ? `${Math.abs(activeDotOffset).toFixed(0)}m L` : `${activeDotOffset.toFixed(0)}m R`;

  const mapW = 360;
  const mapH = compact ? 74 : 86;
  const padX = 16;
  const padY = 12;
  const rwyW = mapW - padX * 2;
  const rwyH = mapH - padY * 2;
  const edgeInsetY = rwyH * 0.16;
  const stripTop = padY + edgeInsetY;
  const stripH = rwyH - edgeInsetY * 2;

  const dotX = padX + mapCoords.xPct * rwyW;
  const dotY = padY + mapCoords.yPct * rwyH;
  const dotColor = markerColorForGrade(scorecard.grade);

  const gsW = 360;
  const gsH = compact ? 84 : 98;
  const gsPadL = 30;
  const gsPadR = 12;
  const gsPadT = 10;
  const gsPadB = 18;
  const plotW = gsW - gsPadL - gsPadR;
  const plotH = gsH - gsPadT - gsPadB;

  const idealLineY1 = gsPadT + plotH * (1 - Math.min(1, (Math.tan((gsMetrics.glideSlopeDeg * Math.PI) / 180) * gsMetrics.maxDistM + 12) / gsMetrics.maxAltM));
  const idealLineY2 = gsPadT + plotH * (1 - Math.min(1, 12 / gsMetrics.maxAltM));

  const actualPolyline = gsMetrics.points
    .map((p) => `${(gsPadL + p.xPct * plotW).toFixed(1)},${(gsPadT + (1 - p.yPct) * plotH).toFixed(1)}`)
    .join(' ');

  const deviationAreaPath =
    gsMetrics.points.length >= 2
      ? [
          ...gsMetrics.points.map(
            (p, idx) =>
              `${idx === 0 ? 'M' : 'L'} ${(gsPadL + p.xPct * plotW).toFixed(1)} ${(gsPadT + (1 - p.yPct) * plotH).toFixed(1)}`,
          ),
          ...[...gsMetrics.points]
            .reverse()
            .map(
              (p) =>
                `L ${(gsPadL + p.xPct * plotW).toFixed(1)} ${(gsPadT + (1 - p.idealYPct) * plotH).toFixed(1)}`,
            ),
          'Z',
        ].join(' ')
      : '';

  const activePoint =
    hoverTraceIdx !== null && gsMetrics.points[hoverTraceIdx]
      ? gsMetrics.points[hoverTraceIdx]
      : gsMetrics.points.length > 0
        ? gsMetrics.points[gsMetrics.points.length - 1]
        : null;

  return (
    <div
      data-testid="touchdown-analytics-panel"
      className={`space-y-2 ${compact ? 'pt-1.5' : 'pt-2 mt-2 border-t border-white/10'}`}
    >
      {/* 1. Interactive Runway Touchdown Footprint Map */}
      <div className="rounded-xl bg-black/35 border border-white/10 p-2">
        <div className="flex items-center justify-between gap-2 mb-1 text-[9.5px] font-mono-tabular">
          <span className="uppercase tracking-wider text-slate-400 font-semibold">
            Touchdown Map {scorecard.runwayLabel ? `· RWY ${scorecard.runwayLabel}` : ''}
          </span>
          <span className="text-cyan-200">
            {activeDot.touchdownZoneM}m TDZ · {activeDotSide}
            {hoveredDotId && activeDot.id !== scorecard.id ? ` (${activeDot.grade})` : ''}
          </span>
        </div>

        <svg
          data-testid="touchdown-footprint-svg"
          viewBox={`0 0 ${mapW} ${mapH}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label={`Runway touchdown map showing contact ${scorecard.touchdownZoneM} meters past threshold`}
        >
          {/* Runway shoulder / grass surround */}
          <rect
            x={padX - 4}
            y={padY - 2}
            width={rwyW + 8}
            height={rwyH + 4}
            rx={5}
            fill="#0b1220"
            stroke="rgba(148,163,184,0.22)"
            strokeWidth={1}
          />
          {/* Asphalt strip */}
          <rect
            x={padX}
            y={stripTop}
            width={rwyW}
            height={stripH}
            rx={2}
            fill="#1e293b"
            stroke="rgba(226,232,240,0.45)"
            strokeWidth={0.9}
          />
          {/* Ideal touchdown aiming zone bracket */}
          <rect
            x={padX + mapCoords.aimStartPct * rwyW}
            y={stripTop + 1}
            width={(mapCoords.aimEndPct - mapCoords.aimStartPct) * rwyW}
            height={stripH - 2}
            fill="rgba(16,185,129,0.16)"
            stroke="rgba(52,211,153,0.5)"
            strokeDasharray="3 2"
            strokeWidth={0.8}
          />
          {/* Piano key threshold stripes */}
          {[0.18, 0.34, 0.66, 0.82].map((frac) => (
            <rect
              key={`pk-l-${frac}`}
              x={padX + 4}
              y={stripTop + stripH * frac - 1.5}
              width={11}
              height={3}
              fill="rgba(248,250,252,0.78)"
              rx={0.5}
            />
          ))}
          {[0.18, 0.34, 0.66, 0.82].map((frac) => (
            <rect
              key={`pk-r-${frac}`}
              x={padX + rwyW - 15}
              y={stripTop + stripH * frac - 1.5}
              width={11}
              height={3}
              fill="rgba(248,250,252,0.78)"
              rx={0.5}
            />
          ))}
          {/* Centerline dashes */}
          <line
            x1={padX + 20}
            y1={stripTop + stripH / 2}
            x2={padX + rwyW - 20}
            y2={stripTop + stripH / 2}
            stroke="rgba(248,250,252,0.52)"
            strokeDasharray="7 6"
            strokeWidth={1}
          />
          {/* Direction arrow near threshold */}
          <text
            x={padX + 22}
            y={stripTop + 9}
            fill="rgba(56,189,248,0.85)"
            fontSize="7"
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
          >
            THR →
          </text>
          <text
            x={padX + rwyW - 22}
            y={stripTop + stripH - 3}
            textAnchor="end"
            fill="rgba(148,163,184,0.8)"
            fontSize="6.5"
            fontFamily="ui-monospace, monospace"
          >
            {Math.round(mapCoords.runwayLengthM)}m
          </text>

          {/* Historical comparison touchdown dots at same airport */}
          {peers.map(({ item, coords }) => {
            const px = padX + coords.xPct * rwyW;
            const py = padY + coords.yPct * rwyH;
            return (
              <circle
                key={item.id}
                cx={px}
                cy={py}
                r={hoveredDotId === item.id ? 4.2 : 2.8}
                fill={markerColorForGrade(item.grade)}
                fillOpacity={hoveredDotId === item.id ? 0.95 : 0.48}
                stroke="#020617"
                strokeWidth={0.8}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredDotId(item.id)}
                onMouseLeave={() => setHoveredDotId(null)}
              />
            );
          })}

          {/* Primary touchdown reticle */}
          <g
            className="cursor-pointer"
            onMouseEnter={() => setHoveredDotId(scorecard.id)}
            onMouseLeave={() => setHoveredDotId(null)}
          >
            <circle cx={dotX} cy={dotY} r={8.5} fill={dotColor} fillOpacity={0.2} />
            <circle
              cx={dotX}
              cy={dotY}
              r={4.5}
              fill={dotColor}
              stroke="#020617"
              strokeWidth={1.2}
            />
            <line x1={dotX - 7} y1={dotY} x2={dotX + 7} y2={dotY} stroke={dotColor} strokeWidth={0.8} />
            <line x1={dotX} y1={dotY - 7} x2={dotX} y2={dotY + 7} stroke={dotColor} strokeWidth={0.8} />
          </g>
        </svg>
        <div className="flex items-center justify-between text-[9px] font-mono-tabular text-slate-400 mt-0.5">
          <span className="text-emerald-300/80">■ Ideal Aim Zone</span>
          <span>
            {mapCoords.clampedOutside ? 'Off-surface marker clamped' : `RWY W ${Math.round(mapCoords.runwayWidthM)}m`}
            {peers.length > 0 ? ` · ${peers.length} prev dot${peers.length > 1 ? 's' : ''}` : ''}
          </span>
        </div>
      </div>

      {/* 2. Interactive Glide-Slope Profile Graph */}
      <div className="rounded-xl bg-black/35 border border-white/10 p-2">
        <div className="flex items-center justify-between gap-2 mb-1 text-[9.5px] font-mono-tabular">
          <span className="uppercase tracking-wider text-slate-400 font-semibold">
            Glide-Slope · {gsMetrics.glideSlopeDeg.toFixed(1)}°
          </span>
          {activePoint ? (
            <span
              className={
                Math.abs(activePoint.deviationM) <= 18
                  ? 'text-emerald-300'
                  : Math.abs(activePoint.deviationM) <= 45
                    ? 'text-amber-300'
                    : 'text-rose-300'
              }
            >
              {(Math.max(0, activePoint.distToThresholdM) / 1000).toFixed(1)}km ·{' '}
              {activePoint.deviationM >= 0 ? '+' : ''}
              {activePoint.deviationM.toFixed(0)}m · {activePoint.speedKnots}KT
            </span>
          ) : (
            <span className="text-slate-500">No approach trace</span>
          )}
        </div>

        <svg
          data-testid="glide-slope-graph-svg"
          viewBox={`0 0 ${gsW} ${gsH}`}
          className="w-full h-auto block select-none cursor-crosshair"
          role="img"
          aria-label={`Glide-slope profile chart for ${gsMetrics.glideSlopeDeg.toFixed(1)} degree approach`}
          onMouseMove={(e) => {
            if (gsMetrics.points.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * gsW;
            const targetPct = Math.max(0, Math.min(1, (relX - gsPadL) / plotW));
            let nearest = 0;
            let bestDiff = Infinity;
            gsMetrics.points.forEach((p, idx) => {
              const d = Math.abs(p.xPct - targetPct);
              if (d < bestDiff) {
                bestDiff = d;
                nearest = idx;
              }
            });
            setHoverTraceIdx(nearest);
          }}
          onMouseLeave={() => setHoverTraceIdx(null)}
        >
          {/* Horizontal grid lines */}
          {[0.25, 0.5, 0.75, 1].map((f) => {
            const y = gsPadT + plotH * (1 - f);
            return (
              <g key={f}>
                <line
                  x1={gsPadL}
                  y1={y}
                  x2={gsPadL + plotW}
                  y2={y}
                  stroke="rgba(148,163,184,0.14)"
                  strokeWidth={0.8}
                />
                {f === 0.5 || f === 1 ? (
                  <text
                    x={gsPadL - 4}
                    y={y + 2.5}
                    textAnchor="end"
                    fill="rgba(148,163,184,0.75)"
                    fontSize="7"
                    fontFamily="ui-monospace, monospace"
                  >
                    {Math.round(gsMetrics.maxAltM * f)}m
                  </text>
                ) : null}
              </g>
            );
          })}
          {/* Ground axis */}
          <line
            x1={gsPadL}
            y1={gsPadT + plotH}
            x2={gsPadL + plotW}
            y2={gsPadT + plotH}
            stroke="rgba(148,163,184,0.4)"
            strokeWidth={1}
          />
          {/* Target ideal glide slope dashed cyan line */}
          <line
            x1={gsPadL}
            y1={idealLineY1}
            x2={gsPadL + plotW}
            y2={idealLineY2}
            stroke="#22d3ee"
            strokeDasharray="4 3"
            strokeWidth={1.3}
            strokeOpacity={0.85}
          />
          {/* Deviation fill between flown path and ideal glide slope */}
          {deviationAreaPath && (
            <path d={deviationAreaPath} fill="rgba(56,189,248,0.16)" />
          )}
          {/* Actual approach descent curve */}
          {gsMetrics.points.length >= 2 ? (
            <polyline
              points={actualPolyline}
              fill="none"
              stroke={dotColor}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : (
            <text
              x={gsPadL + plotW / 2}
              y={gsPadT + plotH * 0.58}
              textAnchor="middle"
              fill="rgba(148,163,184,0.7)"
              fontSize="8.5"
              fontFamily="ui-monospace, monospace"
            >
              Fly a final approach to capture live glide-slope telemetry
            </text>
          )}
          {/* Hover scrub marker */}
          {activePoint && gsMetrics.points.length > 0 && (
            <g>
              <line
                x1={gsPadL + activePoint.xPct * plotW}
                y1={gsPadT}
                x2={gsPadL + activePoint.xPct * plotW}
                y2={gsPadT + plotH}
                stroke="rgba(226,232,240,0.4)"
                strokeDasharray="2 2"
                strokeWidth={0.9}
              />
              <circle
                cx={gsPadL + activePoint.xPct * plotW}
                cy={gsPadT + (1 - activePoint.yPct) * plotH}
                r={3.5}
                fill={dotColor}
                stroke="#020617"
                strokeWidth={1}
              />
            </g>
          )}
          {/* X-axis distance labels */}
          <text
            x={gsPadL}
            y={gsH - 4}
            fill="rgba(148,163,184,0.8)"
            fontSize="7"
            fontFamily="ui-monospace, monospace"
          >
            {(gsMetrics.maxDistM / 1000).toFixed(1)} km
          </text>
          <text
            x={gsPadL + plotW * 0.5}
            y={gsH - 4}
            textAnchor="middle"
            fill="rgba(148,163,184,0.7)"
            fontSize="7"
            fontFamily="ui-monospace, monospace"
          >
            {((gsMetrics.maxDistM * 0.5) / 1000).toFixed(1)} km
          </text>
          <text
            x={gsPadL + plotW}
            y={gsH - 4}
            textAnchor="end"
            fill="rgba(52,211,153,0.9)"
            fontSize="7"
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
          >
            THR
          </text>
        </svg>
        <div className="flex items-center justify-between text-[9px] font-mono-tabular text-slate-400 mt-0.5">
          <span className="text-cyan-300/85">┄ Ideal {gsMetrics.glideSlopeDeg.toFixed(1)}° GS</span>
          <span>
            {gsMetrics.points.length > 0
              ? `Avg err ±${gsMetrics.avgDeviationM.toFixed(0)}m · Max ±${gsMetrics.maxDeviationM.toFixed(0)}m`
              : 'Hover after landing to scrub'}
          </span>
        </div>
      </div>
    </div>
  );
}
