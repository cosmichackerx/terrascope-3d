import { useEffect, useState } from 'react';
import { Activity, Check, Download, Eye, Pause, Play, RotateCcw, X } from 'lucide-react';
import type { BlackboxEvent, BlackboxSample } from '../geo/types';

interface BlackboxModalProps {
  open: boolean;
  event: BlackboxEvent | null;
  onExportJson?: () => void;
  onStart3DReplay?: (samples: BlackboxSample[]) => void;
  onClose: () => void;
}

export function BlackboxModal({
  open,
  event,
  onExportJson,
  onStart3DReplay,
  onClose,
}: BlackboxModalProps) {
  const [cursorIndex, setCursorIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 2>(1);
  const [exported, setExported] = useState(false);

  const samples = event?.samples ?? [];

  useEffect(() => {
    if (!open) {
      setPlaying(false);
      return;
    }
    setCursorIndex(0);
    setPlaying(samples.length > 1);
  }, [open, event?.id, samples.length]);

  useEffect(() => {
    if (!open || !playing || samples.length <= 1) return;
    const timer = window.setInterval(() => {
      setCursorIndex((prev) => {
        if (prev >= samples.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, speedMultiplier === 2 ? 110 : 220);
    return () => window.clearInterval(timer);
  }, [open, playing, samples.length, speedMultiplier]);

  if (!open || !event) return null;

  const safeIdx = Math.min(samples.length - 1, Math.max(0, cursorIndex));
  const current = samples[safeIdx];

  // Build SVG polyline traces for Altitude and G-Force
  const width = 460;
  const height = 104;
  const alts = samples.map((s) => s.altitudeM);
  const minAlt = alts.length > 0 ? Math.min(...alts) : 0;
  const maxAlt = alts.length > 0 ? Math.max(...alts, minAlt + 20) : 100;

  const altPoints = samples
    .map((s, i) => {
      const x = samples.length > 1 ? (i / (samples.length - 1)) * width : width / 2;
      const y = height - 10 - ((s.altitudeM - minAlt) / (maxAlt - minAlt)) * (height - 20);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const gPoints = samples
    .map((s, i) => {
      const x = samples.length > 1 ? (i / (samples.length - 1)) * width : width / 2;
      const y = height - 10 - (Math.min(5, Math.max(0.5, s.gForce)) / 5) * (height - 20);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const cursorX =
    samples.length > 1 ? (safeIdx / (samples.length - 1)) * width : width / 2;

  const badgeClass =
    event.type === 'crash'
      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
      : event.type === 'overheat'
        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
        : event.type === 'landing'
          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
          : 'bg-sky-500/20 text-sky-300 border-sky-500/40';

  return (
    <div
      data-testid="blackbox-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Flight data recorder blackbox playback"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/72 backdrop-blur-sm px-4 pointer-events-auto"
    >
      <div className="w-full max-w-2xl hud-glass-elevated rounded-2xl p-5 text-slate-100">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-mono-tabular font-semibold uppercase border ${badgeClass}`}
              >
                {event.type}
              </span>
              <span className="text-xs font-mono-tabular text-slate-400">
                {event.vehicleCallsign} · {event.recordedAt} · {samples.length} samples
              </span>
            </div>
            <h2 className="text-lg font-semibold tracking-tight text-white mt-1 flex items-center gap-2">
              <Activity className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <span>{event.title}</span>
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">{event.summary}</p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onStart3DReplay && samples.length > 1 && (
              <button
                type="button"
                data-testid="blackbox-3d-replay-btn"
                onClick={() => {
                  onStart3DReplay(samples);
                  onClose();
                }}
                className="hud-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500/22 hover:bg-cyan-500/32 border border-cyan-400/45 text-cyan-200 cursor-pointer whitespace-nowrap"
                title="Replay this flight in 3D on the Cesium globe with a ghost aircraft"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>3D Replay</span>
              </button>
            )}
            {onExportJson && (
              <button
                type="button"
                data-testid="blackbox-export-json-btn"
                onClick={() => {
                  onExportJson();
                  setExported(true);
                  window.setTimeout(() => setExported(false), 2200);
                }}
                title="Download pilot stats, flight hours, and blackbox mission reports as JSON"
                className={`hud-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  exported
                    ? 'bg-emerald-500/22 border border-emerald-400/50 text-emerald-200'
                    : 'bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200'
                }`}
              >
                {exported ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                ) : (
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{exported ? 'Exported JSON' : 'Export JSON'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close blackbox playback modal"
              className="hud-btn p-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Post-Flight Session Summary Report */}
        <div
          data-testid="blackbox-summary-report"
          className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-3.5 font-mono-tabular"
        >
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">PILOT</div>
            <div className="text-xs font-bold text-sky-300 mt-0.5 truncate">
              {event.pilotCallsign}
            </div>
          </div>
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">DURATION</div>
            <div className="text-xs font-bold text-white mt-0.5">
              {event.report.durationSec.toFixed(1)} s
            </div>
          </div>
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">MAX SPEED</div>
            <div className="text-xs font-bold text-emerald-300 mt-0.5">
              {event.report.maxSpeedKnots} kt ({event.report.maxSpeedKmh} km/h)
            </div>
          </div>
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">MAX ALTITUDE</div>
            <div className="text-xs font-bold text-amber-300 mt-0.5">
              {event.report.maxAltitudeM.toLocaleString('en-US')} m
            </div>
          </div>
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2 col-span-2 sm:col-span-1">
            <div className="text-[10px] text-slate-400">DISTANCE</div>
            <div className="text-xs font-bold text-cyan-300 mt-0.5">
              {event.report.distanceKm.toFixed(2)} km
            </div>
          </div>
        </div>

        {samples.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            No telemetry samples recorded yet. Fly or drive in Pilot Mode to populate the 60s
            flight data recorder.
          </div>
        ) : (
          <>
            {/* Dual-trace Telemetry Graph */}
            <div className="mt-4 bg-[#070b11]/85 border border-white/10 rounded-xl p-3">
              <div className="flex items-center justify-between text-[11px] font-mono-tabular mb-2">
                <span className="text-sky-400">ALTITUDE TRACE (M)</span>
                <span className="text-amber-400">G-FORCE LOAD (G)</span>
              </div>
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="w-full h-28 overflow-visible"
                aria-label="Blackbox altitude and G-force timeline"
              >
                <line x1="0" y1={height - 10} x2={width} y2={height - 10} stroke="rgba(255,255,255,0.1)" />
                {samples.length > 1 && (
                  <>
                    <polyline
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="2"
                      points={altPoints}
                    />
                    <polyline
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth="1.6"
                      strokeDasharray="4 3"
                      points={gPoints}
                    />
                  </>
                )}
                <line
                  x1={cursorX}
                  y1="0"
                  x2={cursorX}
                  y2={height}
                  stroke="#f8fafc"
                  strokeWidth="1.4"
                  opacity="0.85"
                />
              </svg>

              {/* Playback Scrubber Bar */}
              <div className="flex items-center gap-2.5 mt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (safeIdx >= samples.length - 1) setCursorIndex(0);
                    setPlaying((p) => !p);
                  }}
                  aria-label={playing ? 'Pause blackbox playback' : 'Play blackbox playback'}
                  className="hud-btn p-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer"
                >
                  {playing ? (
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setCursorIndex(0);
                  }}
                  aria-label="Reset blackbox playback to start"
                  className="hud-btn p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, samples.length - 1)}
                  value={safeIdx}
                  onChange={(e) => {
                    setPlaying(false);
                    setCursorIndex(Number(e.target.value));
                  }}
                  aria-label="Scrub blackbox timeline"
                  className="flex-1 accent-sky-400 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => setSpeedMultiplier((s) => (s === 1 ? 2 : 1))}
                  className="hud-btn px-2 py-1 rounded bg-white/8 hover:bg-white/15 text-[11px] font-mono-tabular text-sky-300 cursor-pointer"
                >
                  {speedMultiplier}x
                </button>
                <span className="text-[11px] font-mono-tabular text-slate-300 w-14 text-right">
                  {current ? `${current.tSec.toFixed(1)}s` : '0.0s'}
                </span>
              </div>
            </div>

            {/* Frame Telemetry Readout */}
            {current && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mt-3 font-mono-tabular">
                <div className="bg-white/5 border border-white/10 rounded-md p-2">
                  <div className="text-[10px] text-slate-400">ALT / AGL</div>
                  <div className="text-xs font-bold text-sky-300 mt-0.5">
                    {current.altitudeM}m ({current.aglM}m)
                  </div>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-md p-2">
                  <div className="text-[10px] text-slate-400">SPEED</div>
                  <div className="text-xs font-bold text-white mt-0.5">
                    {current.speedKnots} kt / {current.speedKmh} km/h
                  </div>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-md p-2">
                  <div className="text-[10px] text-slate-400">G-LOAD</div>
                  <div className="text-xs font-bold text-amber-300 mt-0.5">
                    {current.gForce.toFixed(2)} G
                  </div>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-md p-2">
                  <div className="text-[10px] text-slate-400">VSI</div>
                  <div className="text-xs font-bold text-slate-100 mt-0.5">
                    {current.verticalSpeedFpm >= 0 ? '+' : ''}
                    {current.verticalSpeedFpm} fpm
                  </div>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-md p-2">
                  <div className="text-[10px] text-slate-400">ENG TEMP</div>
                  <div
                    className={`text-xs font-bold mt-0.5 ${
                      current.engineTempC > 102 ? 'text-rose-400' : 'text-emerald-300'
                    }`}
                  >
                    {Math.round(current.engineTempC)}°C
                  </div>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-md p-2">
                  <div className="text-[10px] text-slate-400">FUEL / THR</div>
                  <div className="text-xs font-bold text-slate-100 mt-0.5">
                    {Math.round(current.fuelPct)}% / {current.throttle}%
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
