import { memo, useMemo, useState } from 'react';
import { area, curveMonotoneX, extent, line, scaleLinear } from 'd3';
import { Activity } from 'lucide-react';
import type { TrackedVehicle, UnitSystem, VehicleTelemetrySample } from '../geo/types';

export type TelemetryChartMetric = 'altitude' | 'speed';

interface VehicleTelemetryChartProps {
  vehicle: TrackedVehicle | null;
  history: VehicleTelemetrySample[];
  unitSystem: UnitSystem;
}

const CHART_W = 248;
const CHART_H = 82;
const MARGIN = { top: 8, right: 8, bottom: 14, left: 36 };
const INNER_W = CHART_W - MARGIN.left - MARGIN.right;
const INNER_H = CHART_H - MARGIN.top - MARGIN.bottom;

export const VehicleTelemetryChart = memo(function VehicleTelemetryChart({
  vehicle,
  history,
  unitSystem,
}: VehicleTelemetryChartProps) {
  const [metric, setMetric] = useState<TelemetryChartMetric>('altitude');
  const [collapsed, setCollapsed] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const isGround = vehicle?.type === 'car' || vehicle?.type === 'bike';
  const useImperial = unitSystem === 'imperial';

  const metricMeta = useMemo(() => {
    if (metric === 'altitude') {
      return {
        label: 'Altitude',
        unit: useImperial ? 'ft' : 'm',
        accent: vehicle?.color ?? '#38bdf8',
        extract: (s: VehicleTelemetrySample) =>
          useImperial ? s.altitudeM * 3.28084 : s.altitudeM,
      };
    }
    return {
      label: 'Speed',
      unit: isGround ? (useImperial ? 'mph' : 'km/h') : useImperial ? 'mph' : 'kt',
      accent: '#38bdf8',
      extract: (s: VehicleTelemetrySample) =>
        isGround
          ? useImperial
            ? s.speedKmh * 0.621371
            : s.speedKmh
          : useImperial
            ? s.speedKnots * 1.15078
            : s.speedKnots,
    };
  }, [metric, isGround, useImperial, vehicle?.color]);

  const series = useMemo(() => {
    if (history.length > 0) {
      return history.map((s, idx) => ({
        idx,
        elapsedSec: s.elapsedSec,
        value: metricMeta.extract(s),
      }));
    }
    if (!vehicle) return [];
    const fallbackSample: VehicleTelemetrySample = {
      t: 0,
      elapsedSec: 0,
      altitudeM: vehicle.altitudeM,
      speedKnots: vehicle.speedKnots,
      speedKmh: vehicle.speedKmh,
    };
    const val = metricMeta.extract(fallbackSample);
    return [
      { idx: 0, elapsedSec: 0, value: val },
      { idx: 1, elapsedSec: 1, value: val },
    ];
  }, [history, metricMeta, vehicle]);

  const d3Geometry = useMemo(() => {
    if (series.length < 2) {
      return null;
    }

    const xScale = scaleLinear()
      .domain([0, Math.max(1, series.length - 1)])
      .range([0, INNER_W]);

    const [rawMin, rawMax] = extent(series, (d) => d.value);
    const minVal = rawMin ?? 0;
    const maxVal = rawMax ?? 100;
    const span = maxVal - minVal;
    const pad = span < 4 ? Math.max(4, Math.abs(maxVal) * 0.08 + 2) : span * 0.16;
    const domainMin = Math.max(0, minVal - pad);
    const domainMax = maxVal + pad;

    const yScale = scaleLinear().domain([domainMin, domainMax]).range([INNER_H, 0]).nice(3);

    const lineGenerator = line<{ idx: number; value: number }>()
      .x((d) => xScale(d.idx))
      .y((d) => yScale(d.value))
      .curve(curveMonotoneX);

    const areaGenerator = area<{ idx: number; value: number }>()
      .x((d) => xScale(d.idx))
      .y0(INNER_H)
      .y1((d) => yScale(d.value))
      .curve(curveMonotoneX);

    const linePath = lineGenerator(series) ?? '';
    const areaPath = areaGenerator(series) ?? '';
    const yTicks = yScale.ticks(3);
    const lastPt = series[series.length - 1];

    return {
      xScale,
      yScale,
      linePath,
      areaPath,
      yTicks,
      lastX: xScale(lastPt.idx),
      lastY: yScale(lastPt.value),
    };
  }, [series]);

  if (!vehicle) return null;

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        data-testid="telemetry-chart-expand"
        className="hud-btn hud-glass px-2.5 py-1.5 rounded-xl text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
      >
        <Activity className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
        <span>Telemetry</span>
      </button>
    );
  }

  const latestVal = series[series.length - 1]?.value ?? 0;
  const hoveredPoint =
    hoverIdx !== null && series[hoverIdx] ? series[hoverIdx] : null;
  const displayVal = hoveredPoint ? hoveredPoint.value : latestVal;
  const firstVal = series[0]?.value ?? latestVal;
  const deltaVal = latestVal - firstVal;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!d3Geometry || series.length < 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * CHART_W - MARGIN.left;
    const clampedX = Math.max(0, Math.min(INNER_W, relX));
    const approxIdx = Math.round(d3Geometry.xScale.invert(clampedX));
    setHoverIdx(Math.max(0, Math.min(series.length - 1, approxIdx)));
  };

  const gradientId = `terra-telemetry-grad-${metric}`;

  return (
    <section
      aria-label="Live Vehicle Telemetry Chart"
      data-testid="vehicle-telemetry-chart"
      data-chart-metric={metric}
      className="w-[264px] hud-glass rounded-xl overflow-hidden"
    >
      {/* Header: Callsign + Altitude/Speed Toggle + Hide */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-white/10">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-1.5 h-3 rounded-xs shrink-0"
            style={{ backgroundColor: vehicle.color }}
            aria-hidden="true"
          />
          <span className="text-[11px] font-mono-tabular font-semibold text-white truncate">
            {vehicle.callsign}
          </span>
          <span className="text-[10px] text-slate-400 capitalize hidden sm:inline">
            {vehicle.type}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div
            role="group"
            aria-label="Telemetry chart metric"
            className="flex items-center bg-white/8 rounded-md p-0.5 text-[10px]"
          >
            <button
              type="button"
              onClick={() => setMetric('altitude')}
              data-testid="telemetry-metric-altitude"
              aria-pressed={metric === 'altitude'}
              className={`hud-btn px-1.5 py-0.5 rounded cursor-pointer ${
                metric === 'altitude'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Alt
            </button>
            <button
              type="button"
              onClick={() => setMetric('speed')}
              data-testid="telemetry-metric-speed"
              aria-pressed={metric === 'speed'}
              className={`hud-btn px-1.5 py-0.5 rounded cursor-pointer ${
                metric === 'speed'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Speed
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="Hide telemetry chart"
            className="text-[10px] text-slate-400 hover:text-white cursor-pointer pl-1"
          >
            Hide
          </button>
        </div>
      </div>

      {/* Live Numeric Readout */}
      <div className="flex items-baseline justify-between px-2.5 pt-1.5 pb-0.5 font-mono-tabular">
        <div className="flex items-baseline gap-1">
          <span
            data-testid="telemetry-chart-value"
            className="text-sm font-bold text-slate-100"
          >
            {Math.round(displayVal).toLocaleString('en-US')}
          </span>
          <span className="text-[10px] text-slate-400 uppercase">{metricMeta.unit}</span>
        </div>
        <span className="text-[10px] text-slate-400">
          {hoveredPoint
            ? `T-${Math.max(0, Math.round((series[series.length - 1]?.elapsedSec ?? 0) - hoveredPoint.elapsedSec))}s`
            : `${deltaVal >= 0 ? '+' : ''}${Math.round(deltaVal)} ${metricMeta.unit}`}
        </span>
      </div>

      {/* D3-Powered SVG Line & Area Chart */}
      <div className="px-2 pb-1.5">
        <svg
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          className="w-full h-[82px] block select-none"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverIdx(null)}
          role="img"
          aria-label={`${vehicle.callsign} real-time ${metricMeta.label} chart`}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={metricMeta.accent} stopOpacity="0.34" />
              <stop offset="100%" stopColor={metricMeta.accent} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          <g transform={`translate(${MARGIN.left}, ${MARGIN.top})`}>
            {/* Horizontal Y-Axis Gridlines & Labels */}
            {d3Geometry?.yTicks.map((tick) => {
              const y = d3Geometry.yScale(tick);
              return (
                <g key={tick}>
                  <line
                    x1={0}
                    y1={y}
                    x2={INNER_W}
                    y2={y}
                    stroke="rgba(148,163,184,0.14)"
                    strokeWidth="0.7"
                    strokeDasharray="2 3"
                  />
                  <text
                    x={-5}
                    y={y + 3}
                    textAnchor="end"
                    fill="#94a3b8"
                    fontSize="8.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {tick >= 1000 ? `${(tick / 1000).toFixed(1)}k` : Math.round(tick)}
                  </text>
                </g>
              );
            })}

            {/* Baseline Axis */}
            <line
              x1={0}
              y1={INNER_H}
              x2={INNER_W}
              y2={INNER_H}
              stroke="rgba(148,163,184,0.22)"
              strokeWidth="0.8"
            />

            {/* D3 Area Fill & Line Stroke */}
            {d3Geometry && (
              <>
                <path d={d3Geometry.areaPath} fill={`url(#${gradientId})`} />
                <path
                  d={d3Geometry.linePath}
                  fill="none"
                  stroke={metricMeta.accent}
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  data-testid="telemetry-d3-line"
                />

                {/* Current Endpoint Marker */}
                <circle
                  cx={d3Geometry.lastX}
                  cy={d3Geometry.lastY}
                  r="2.8"
                  fill={metricMeta.accent}
                  stroke="#090d14"
                  strokeWidth="1.2"
                />

                {/* Hover Crosshair */}
                {hoveredPoint && (
                  <g>
                    <line
                      x1={d3Geometry.xScale(hoveredPoint.idx)}
                      y1={0}
                      x2={d3Geometry.xScale(hoveredPoint.idx)}
                      y2={INNER_H}
                      stroke="rgba(226,232,240,0.45)"
                      strokeWidth="0.9"
                      strokeDasharray="2 2"
                    />
                    <circle
                      cx={d3Geometry.xScale(hoveredPoint.idx)}
                      cy={d3Geometry.yScale(hoveredPoint.value)}
                      r="3.2"
                      fill="#ffffff"
                      stroke={metricMeta.accent}
                      strokeWidth="1.5"
                    />
                  </g>
                )}
              </>
            )}

            {/* Subtle Time Span Axis Labels */}
            <text
              x={0}
              y={INNER_H + 11}
              textAnchor="start"
              fill="#64748b"
              fontSize="8"
              fontFamily="JetBrains Mono, monospace"
            >
              {series.length > 1
                ? `-${Math.max(1, Math.round((series[series.length - 1].elapsedSec - series[0].elapsedSec)))}s`
                : '0s'}
            </text>
            <text
              x={INNER_W}
              y={INNER_H + 11}
              textAnchor="end"
              fill="#64748b"
              fontSize="8"
              fontFamily="JetBrains Mono, monospace"
            >
              NOW
            </text>
          </g>
        </svg>
      </div>
    </section>
  );
});
