import { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Eye,
  Flag,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type { MissionDebriefRecord } from '../geo/missionScoring';
import type { BlackboxSample } from '../geo/types';

interface MissionDebriefModalProps {
  open: boolean;
  debrief: MissionDebriefRecord | null;
  onLaunch3DReplay: (samples: BlackboxSample[], debrief: MissionDebriefRecord) => void;
  onRetryMission: (missionId: string) => void;
  onOpenMissions: () => void;
  onClose: () => void;
}

const GRADE_STYLE: Record<string, string> = {
  S: 'from-amber-300 via-yellow-400 to-amber-500 text-slate-950 border-amber-200 shadow-[0_0_28px_rgba(251,191,36,0.45)]',
  A: 'from-emerald-400 to-cyan-400 text-slate-950 border-emerald-200 shadow-[0_0_24px_rgba(16,185,129,0.35)]',
  B: 'from-sky-400 to-blue-500 text-slate-950 border-sky-200',
  C: 'from-slate-300 to-slate-400 text-slate-950 border-slate-200',
  D: 'from-rose-400 to-rose-500 text-white border-rose-300',
};

export function MissionDebriefModal({
  open,
  debrief,
  onLaunch3DReplay,
  onRetryMission,
  onOpenMissions,
  onClose,
}: MissionDebriefModalProps) {
  const [cursorIdx, setCursorIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMult, setSpeedMult] = useState<1 | 2>(1);

  const samples = debrief?.samples ?? [];

  useEffect(() => {
    if (!open) {
      setPlaying(false);
      return;
    }
    setCursorIdx(0);
    setPlaying(samples.length > 1);
  }, [open, debrief?.id, samples.length]);

  useEffect(() => {
    if (!open || !playing || samples.length <= 1) return;
    const timer = window.setInterval(() => {
      setCursorIdx((prev) => {
        if (prev >= samples.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, speedMult === 2 ? 90 : 180);
    return () => window.clearInterval(timer);
  }, [open, playing, samples.length, speedMult]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open || !debrief) return null;

  const safeIdx = Math.min(Math.max(0, cursorIdx), Math.max(0, samples.length - 1));
  const currentSample = samples[safeIdx];

  const chartW = 480;
  const chartH = 96;
  const alts = samples.map((s) => s.altitudeM);
  const minAlt = alts.length > 0 ? Math.min(...alts) : 0;
  const maxAlt = alts.length > 0 ? Math.max(...alts, minAlt + 40) : 100;

  const altPoints = samples
    .map((s, i) => {
      const x = samples.length > 1 ? (i / (samples.length - 1)) * chartW : chartW / 2;
      const y = chartH - 10 - ((s.altitudeM - minAlt) / (maxAlt - minAlt)) * (chartH - 20);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const speeds = samples.map((s) => s.speedKnots);
  const minSpd = speeds.length > 0 ? Math.min(...speeds) : 0;
  const maxSpd = speeds.length > 0 ? Math.max(...speeds, minSpd + 20) : 200;
  const spdPoints = samples
    .map((s, i) => {
      const x = samples.length > 1 ? (i / (samples.length - 1)) * chartW : chartW / 2;
      const y = chartH - 10 - ((s.speedKnots - minSpd) / (maxSpd - minSpd)) * (chartH - 20);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const cursorX = samples.length > 1 ? (safeIdx / (samples.length - 1)) * chartW : chartW / 2;
  const parDelta = Number((debrief.elapsedSec - debrief.parTimeSec).toFixed(1));

  return (
    <div
      data-testid="mission-debrief-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`Mission Debrief: ${debrief.missionTitle}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 px-4 py-6 pointer-events-auto overflow-y-auto"
    >
      <div className="w-full max-w-3xl hud-glass-elevated rounded-2xl p-5 text-slate-100 space-y-4">
        {/* Header with Grade Stamp */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-3.5">
            <div
              data-testid="debrief-grade-badge"
              className={`w-14 h-14 rounded-2xl bg-gradient-to-br border flex flex-col items-center justify-center shrink-0 ${
                GRADE_STYLE[debrief.grade] ?? GRADE_STYLE.B
              }`}
            >
              <span className="text-[9px] font-mono-tabular font-bold uppercase tracking-wider opacity-80">
                RANK
              </span>
              <span className="text-2xl font-black leading-none">{debrief.grade}</span>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular">
                <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  MISSION COMPLETE
                </span>
                <span className="text-slate-500">·</span>
                <span className="text-slate-300">{debrief.vehicleCallsign}</span>
                {debrief.isNewBestTime && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[10px] font-semibold">
                    NEW BEST TIME
                  </span>
                )}
                {debrief.isNewBestScore && (
                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-[10px] font-semibold">
                    HIGH SCORE
                  </span>
                )}
              </div>
              <h2 className="text-lg font-semibold tracking-tight text-white mt-0.5">
                {debrief.missionTitle}
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono-tabular text-slate-300 mt-1">
                <span>
                  Score: <strong className="text-white">{debrief.totalScore}</strong> / 1000
                </span>
                <span>
                  Time: <strong className="text-sky-300">{debrief.elapsedSec.toFixed(1)}s</strong>{' '}
                  <span className={parDelta <= 0 ? 'text-emerald-300' : 'text-amber-300'}>
                    ({parDelta <= 0 ? `${parDelta.toFixed(1)}s` : `+${parDelta.toFixed(1)}s`} vs Par{' '}
                    {debrief.parTimeSec}s)
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Award className="w-3.5 h-3.5" aria-hidden="true" />+{debrief.rewardXp + debrief.bonusXp} XP
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            data-testid="debrief-close-btn"
            aria-label="Close mission debrief modal"
            className="hud-btn p-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Score Breakdown Bars + Telemetry Highlights */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-2.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Performance Score Breakdown
            </div>
            {[
              {
                label: 'Pace vs Par Time',
                value: debrief.breakdown.speedScore,
                max: 450,
                color: 'bg-sky-400',
                icon: Clock,
              },
              {
                label: 'Airframe & G-Envelope Safety',
                value: debrief.breakdown.safetyScore,
                max: 300,
                color: 'bg-emerald-400',
                icon: ShieldCheck,
              },
              {
                label: 'Gate & Approach Precision',
                value: debrief.breakdown.precisionScore,
                max: 250,
                color: 'bg-amber-400',
                icon: Sparkles,
              },
            ].map(({ label, value, max, color, icon: Icon }) => (
              <div key={label} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-slate-200">
                    <Icon className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    <span>{label}</span>
                  </span>
                  <span className="font-mono-tabular text-slate-200 font-semibold">
                    {value} / {max}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${color}`}
                    style={{ width: `${Math.min(100, Math.round((value / max) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Gate-by-Gate Split Times */}
          <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-2">
            <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              <span>Gate-by-Gate Split Telemetry</span>
              <span className="font-mono-tabular text-slate-400">
                Max {debrief.metrics.maxSpeedKnots} kt · {debrief.metrics.maxGForce}G
              </span>
            </div>
            <div className="max-h-32 overflow-y-auto terra-scroll divide-y divide-white/8 text-[11px] font-mono-tabular">
              {debrief.gateSplits.map((split) => (
                <div key={split.index} className="py-1.5 flex items-center justify-between gap-2">
                  <span className="text-slate-200 truncate">{split.label}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-slate-400">+{split.legDurationSec.toFixed(1)}s</span>
                    <span className="text-white font-semibold">{split.elapsedSec.toFixed(1)}s</span>
                    <span
                      className={
                        split.deltaSec <= 0 ? 'text-emerald-300 w-12 text-right' : 'text-amber-300 w-12 text-right'
                      }
                    >
                      {split.deltaSec <= 0 ? split.deltaSec.toFixed(1) : `+${split.deltaSec.toFixed(1)}`}s
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Interactive Telemetry Timeline Scrubber */}
        {samples.length > 1 && (
          <div className="rounded-xl bg-[#070b11]/85 border border-white/10 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular">
              <div className="flex items-center gap-3">
                <span className="text-sky-400">ALTITUDE (M)</span>
                <span className="text-emerald-400">AIRSPEED (KT)</span>
              </div>
              {currentSample && (
                <div className="flex items-center gap-3 text-slate-200">
                  <span>T+{currentSample.tSec.toFixed(1)}s</span>
                  <span className="text-sky-300">{Math.round(currentSample.altitudeM)} m</span>
                  <span className="text-emerald-300">{Math.round(currentSample.speedKnots)} kt</span>
                  <span className="text-amber-300">{currentSample.gForce.toFixed(2)} G</span>
                </div>
              )}
            </div>

            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full h-24 overflow-visible"
              aria-label="Mission debrief altitude and airspeed trace"
            >
              <line x1="0" y1={chartH - 10} x2={chartW} y2={chartH - 10} stroke="rgba(255,255,255,0.1)" />
              <polyline fill="none" stroke="#38bdf8" strokeWidth="2" points={altPoints} />
              <polyline
                fill="none"
                stroke="#34d399"
                strokeWidth="1.6"
                strokeDasharray="4 3"
                points={spdPoints}
              />
              <line
                x1={cursorX}
                y1="0"
                x2={cursorX}
                y2={chartH}
                stroke="#f8fafc"
                strokeWidth="1.5"
                opacity="0.85"
              />
            </svg>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (safeIdx >= samples.length - 1) setCursorIdx(0);
                  setPlaying((p) => !p);
                }}
                aria-label={playing ? 'Pause debrief timeline' : 'Play debrief timeline'}
                className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{playing ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSpeedMult((m) => (m === 1 ? 2 : 1))}
                className="px-2 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-mono-tabular text-slate-200 cursor-pointer"
              >
                {speedMult}x
              </button>
              <input
                type="range"
                min={0}
                max={samples.length - 1}
                value={safeIdx}
                aria-label="Scrub mission debrief telemetry"
                onChange={(e) => {
                  setPlaying(false);
                  setCursorIdx(Number(e.target.value));
                }}
                className="flex-1 accent-sky-400 cursor-pointer"
              />
            </div>
          </div>
        )}

        {/* Primary Debrief Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMissions();
              }}
              className="hud-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-medium text-slate-200 cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>All Missions</span>
            </button>
            <button
              type="button"
              data-testid="debrief-retry-btn"
              onClick={() => {
                onClose();
                onRetryMission(debrief.missionId);
              }}
              className="hud-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-medium text-slate-200 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
              <span>Fly Again</span>
            </button>
          </div>

          {samples.length > 1 && (
            <button
              type="button"
              data-testid="debrief-3d-replay-btn"
              onClick={() => {
                onClose();
                onLaunch3DReplay(samples, debrief);
              }}
              className="hud-btn inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-b from-cyan-400 to-sky-500 hover:from-cyan-300 hover:to-sky-400 text-slate-950 font-semibold text-xs cursor-pointer shadow-[0_4px_18px_rgba(56,189,248,0.3)]"
            >
              <Eye className="w-4 h-4" aria-hidden="true" />
              <span>Launch 3D Debrief Replay</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
