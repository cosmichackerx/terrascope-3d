import React, { memo, useEffect, useRef, useState } from 'react';
import { clamp } from '../geo/geodesy';
import { resolveVehicleGForceReading } from '../geo/gForceMath';
import type { TrackedVehicle } from '../geo/types';

export interface GForceAccelerometerGaugeProps {
  vehicle: TrackedVehicle;
  nvgMode?: boolean;
  accentTextClass: string;
  borderClass: string;
}

interface GHistoryPoint {
  x: number;
  y: number;
}

const MAX_PLOT_RADIUS = 38;
const MAX_HISTORY_SAMPLES = 7;

export const GForceAccelerometerGauge: React.FC<GForceAccelerometerGaugeProps> = memo(({
  vehicle,
  nvgMode = false,
  accentTextClass,
  borderClass,
}) => {
  const reading = resolveVehicleGForceReading(vehicle);
  const { verticalG, lateralG, totalG, maxScaleG, severity, statusLabel } = reading;

  const [peakPosG, setPeakPosG] = useState<number>(1.0);
  const [peakMinG, setPeakMinG] = useState<number>(1.0);
  const [peakLatG, setPeakLatG] = useState<number>(0.0);
  const historyRef = useRef<GHistoryPoint[]>([]);

  // Reset session G envelope when switching vehicle
  useEffect(() => {
    setPeakPosG(Math.max(1.0, verticalG));
    setPeakMinG(Math.min(1.0, verticalG));
    setPeakLatG(Math.abs(lateralG));
    historyRef.current = [];
  }, [vehicle.id, vehicle.type]);

  useEffect(() => {
    if (verticalG > peakPosG) setPeakPosG(verticalG);
    if (verticalG < peakMinG) setPeakMinG(verticalG);
    if (Math.abs(lateralG) > peakLatG) setPeakLatG(Math.abs(lateralG));
  }, [verticalG, lateralG, peakPosG, peakMinG, peakLatG]);

  // Map Lateral (Ny: L negative -> -X, R positive -> +X) and Vertical (Nz: +G upward -> -Y, -G downward -> +Y)
  const lateralLimit = maxScaleG >= 6 ? 2.4 : 1.8;
  const normX = clamp(lateralG / lateralLimit, -1, 1);
  // Center of reticle = +1.0G level flight; upper rim = +maxScaleG; lower rim = -2.5G
  const vertOffset =
    verticalG >= 1.0
      ? (verticalG - 1.0) / Math.max(1.5, maxScaleG - 1.0)
      : (verticalG - 1.0) / 3.5;
  const normY = clamp(-vertOffset, -1, 1);

  // Clamp radial puck smoothly inside outer circle
  const rawMag = Math.hypot(normX, normY);
  const clampedScale = rawMag > 1 ? 1 / rawMag : 1;
  const puckX = Number((normX * clampedScale * MAX_PLOT_RADIUS).toFixed(2));
  const puckY = Number((normY * clampedScale * MAX_PLOT_RADIUS).toFixed(2));

  const lastPt = historyRef.current[historyRef.current.length - 1];
  if (!lastPt || Math.hypot(puckX - lastPt.x, puckY - lastPt.y) > 1.2) {
    historyRef.current.push({ x: puckX, y: puckY });
    if (historyRef.current.length > MAX_HISTORY_SAMPLES) {
      historyRef.current.shift();
    }
  }

  const ring1Y = Math.round(((1.0 - 1.0) / Math.max(1.5, maxScaleG - 1.0)) * MAX_PLOT_RADIUS);
  const midRingG = maxScaleG >= 9 ? 5 : maxScaleG >= 6 ? 3 : 2;
  const midRingRadius = Number(
    (
      ((midRingG - 1.0) / Math.max(1.5, maxScaleG - 1.0)) *
      MAX_PLOT_RADIUS
    ).toFixed(1),
  );

  const severityBadgeClass = nvgMode
    ? severity === 'critical'
      ? 'bg-emerald-400/30 text-emerald-100 border-emerald-300 animate-pulse'
      : severity === 'high'
        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/70'
        : 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
    : severity === 'critical'
      ? 'bg-rose-500/25 text-rose-200 border-rose-400/80 animate-pulse'
      : severity === 'high'
        ? 'bg-amber-500/20 text-amber-200 border-amber-400/75'
        : severity === 'maneuver'
          ? 'bg-sky-500/20 text-sky-200 border-sky-400/60'
          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';

  const puckStrokeColor = nvgMode
    ? '#4ade80'
    : severity === 'critical'
      ? '#fb7185'
      : severity === 'high'
        ? '#fbbf24'
        : '#38bdf8';

  const handleResetPeaks = () => {
    setPeakPosG(Math.max(1.0, verticalG));
    setPeakMinG(Math.min(1.0, verticalG));
    setPeakLatG(Math.abs(lateralG));
    historyRef.current = [{ x: puckX, y: puckY }];
  };

  return (
    <div
      data-testid="hud-gforce-meter"
      data-g-severity={severity}
      data-vertical-g={verticalG.toFixed(2)}
      data-lateral-g={lateralG.toFixed(2)}
      className={`hud-glass hud-enter-left hud-stagger-3 rounded-xl px-2.5 py-2 flex flex-col gap-1.5 border w-[178px] pointer-events-auto select-none ${
        severity === 'critical'
          ? 'border-rose-400/80 shadow-[0_0_16px_rgba(244,63,94,0.3)]'
          : severity === 'high'
            ? 'border-amber-400/65'
            : borderClass
      }`}
      role="region"
      aria-label={`G-Force Accelerometer vertical ${verticalG.toFixed(1)}G lateral ${lateralG.toFixed(1)}G`}
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`text-[10px] font-mono-tabular font-semibold uppercase tracking-wider ${accentTextClass}`}>
            G-METER
          </span>
          <span
            data-testid="hud-gforce-status"
            className={`text-[9px] font-mono-tabular font-bold px-1.5 py-0.5 rounded border leading-none whitespace-nowrap ${severityBadgeClass}`}
          >
            {statusLabel}
          </span>
        </div>
        <button
          type="button"
          data-testid="hud-gforce-reset"
          onClick={handleResetPeaks}
          className="text-[9px] font-mono-tabular px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/15 border border-white/15 text-slate-300 hover:text-white transition-colors cursor-pointer"
          title="Reset peak G-load envelope"
        >
          RST
        </button>
      </div>

      {/* 2-Axis XY Vector Target Reticle + Live Digital Nz/Ny Side Readouts */}
      <div className="flex items-center justify-between gap-2">
        <svg
          viewBox="-48 -48 96 96"
          className="w-[82px] h-[82px] shrink-0"
          aria-hidden="true"
        >
          {/* Outer frame */}
          <circle
            cx="0"
            cy="0"
            r={MAX_PLOT_RADIUS}
            fill="rgba(6, 10, 18, 0.78)"
            stroke={nvgMode ? 'rgba(74, 222, 128, 0.4)' : 'rgba(148, 163, 184, 0.35)'}
            strokeWidth="1.2"
          />
          {/* High-G danger outer arc (top hemisphere) */}
          <path
            d={`M ${-MAX_PLOT_RADIUS * 0.866} ${-MAX_PLOT_RADIUS * 0.5} A ${MAX_PLOT_RADIUS} ${MAX_PLOT_RADIUS} 0 0 1 ${MAX_PLOT_RADIUS * 0.866} ${-MAX_PLOT_RADIUS * 0.5}`}
            fill="none"
            stroke={nvgMode ? 'rgba(74, 222, 128, 0.7)' : 'rgba(244, 63, 94, 0.6)'}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          {/* Mid G ring */}
          <circle
            cx="0"
            cy="0"
            r={Math.max(12, midRingRadius)}
            fill="none"
            stroke="rgba(148, 163, 184, 0.22)"
            strokeWidth="0.9"
            strokeDasharray="2.5 2.5"
          />
          {/* Crosshair axes: Ny horizontal, Nz vertical */}
          <line
            x1={-MAX_PLOT_RADIUS}
            y1={ring1Y}
            x2={MAX_PLOT_RADIUS}
            y2={ring1Y}
            stroke="rgba(148, 163, 184, 0.28)"
            strokeWidth="0.8"
          />
          <line
            x1="0"
            y1={-MAX_PLOT_RADIUS}
            x2="0"
            y2={MAX_PLOT_RADIUS}
            stroke="rgba(148, 163, 184, 0.28)"
            strokeWidth="0.8"
          />

          {/* Axis Labels */}
          <text
            x="0"
            y="-40.5"
            textAnchor="middle"
            fontSize="6.5"
            fontFamily="JetBrains Mono, monospace"
            fill="rgba(226, 232, 240, 0.7)"
          >
            +{maxScaleG}G
          </text>
          <text
            x="0"
            y="45"
            textAnchor="middle"
            fontSize="6.5"
            fontFamily="JetBrains Mono, monospace"
            fill="rgba(226, 232, 240, 0.65)"
          >
            -2G
          </text>
          <text
            x="-43.5"
            y="2.2"
            textAnchor="middle"
            fontSize="6.5"
            fontFamily="JetBrains Mono, monospace"
            fill="rgba(148, 163, 184, 0.75)"
          >
            L
          </text>
          <text
            x="43.5"
            y="2.2"
            textAnchor="middle"
            fontSize="6.5"
            fontFamily="JetBrains Mono, monospace"
            fill="rgba(148, 163, 184, 0.75)"
          >
            R
          </text>

          {/* 1G center reference pip */}
          <circle cx="0" cy={ring1Y} r="2.2" fill="rgba(148, 163, 184, 0.5)" />

          {/* Recent G-vector trail dots */}
          {historyRef.current.map((pt, idx) => (
            <circle
              key={idx}
              cx={pt.x}
              cy={pt.y}
              r={1.1 + (idx / MAX_HISTORY_SAMPLES) * 1.1}
              fill={puckStrokeColor}
              fillOpacity={0.14 + (idx / MAX_HISTORY_SAMPLES) * 0.35}
            />
          ))}

          {/* Centrifugal Load Vector */}
          <line
            x1="0"
            y1="0"
            x2={puckX}
            y2={puckY}
            stroke={puckStrokeColor}
            strokeWidth="1.6"
            strokeLinecap="round"
            className="transition-all duration-75"
          />

          {/* Active Centrifugal Load Puck */}
          <circle
            data-testid="hud-gforce-puck"
            cx={puckX}
            cy={puckY}
            r="4.2"
            fill={puckStrokeColor}
            stroke="#f8fafc"
            strokeWidth="1.1"
            className="transition-all duration-75"
          />
        </svg>

        {/* Tabular Readout Column */}
        <div className="flex flex-col justify-between gap-1 flex-1 min-w-0 font-mono-tabular">
          <div className="flex flex-col">
            <span className="text-[9px] uppercase tracking-wider text-slate-400 leading-none">
              VERT Nz
            </span>
            <span
              data-testid="hud-gforce-vertical"
              className={`text-sm font-bold leading-tight whitespace-nowrap ${
                severity === 'critical'
                  ? 'text-rose-300'
                  : severity === 'high'
                    ? 'text-amber-300'
                    : accentTextClass
              }`}
            >
              {verticalG >= 0 ? '+' : ''}
              {verticalG.toFixed(1)}G
            </span>
          </div>

          <div className="flex flex-col">
            <span className="text-[9px] uppercase tracking-wider text-slate-400 leading-none">
              LAT Ny
            </span>
            <span
              data-testid="hud-gforce-lateral"
              className={`text-xs font-semibold leading-tight whitespace-nowrap ${
                Math.abs(lateralG) >= 0.9
                  ? 'text-amber-300'
                  : 'text-slate-100'
              }`}
            >
              {lateralG > 0.05 ? 'R ' : lateralG < -0.05 ? 'L ' : ''}
              {Math.abs(lateralG).toFixed(1)}G
            </span>
          </div>

          <div className="flex items-center justify-between text-[9px] text-slate-400 pt-0.5 border-t border-white/10">
            <span>TOT</span>
            <span className="text-slate-200 font-semibold">{totalG.toFixed(1)}G</span>
          </div>
        </div>
      </div>

      {/* Session Peak Envelope Footer */}
      <div
        data-testid="hud-gforce-peak"
        className="flex items-center justify-between text-[9px] font-mono-tabular text-slate-400 border-t border-white/10 pt-1 whitespace-nowrap"
      >
        <span>
          PK <strong className="text-slate-200">+{peakPosG.toFixed(1)}</strong>
        </span>
        <span>
          MIN <strong className="text-slate-200">{peakMinG >= 0 ? '+' : ''}{peakMinG.toFixed(1)}</strong>
        </span>
        <span>
          LAT <strong className="text-slate-200">{peakLatG.toFixed(1)}</strong>
        </span>
      </div>
    </div>
  );
});
