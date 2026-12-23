import { useState } from 'react';
import { Activity, Award, Check, PlaneLanding, RotateCcw, Share2, Video, X } from 'lucide-react';
import { TouchdownAnalyticsPanel } from './TouchdownAnalyticsPanel';
import { getApproachWeatherPreset, type TouchdownScorecard } from '../geo/runwayLanding';

interface TouchdownScorecardCardProps {
  scorecard: TouchdownScorecard;
  comparisonLandings?: readonly TouchdownScorecard[];
  canWatchReplay?: boolean;
  onWatchReplay?: () => void;
  onShareChallenge?: (scorecard: TouchdownScorecard) => string | null;
  onDismiss: () => void;
  onFlyAnotherFinal: () => void;
  onOpenBlackbox: () => void;
}

export function TouchdownScorecardCard({
  scorecard,
  comparisonLandings,
  canWatchReplay = false,
  onWatchReplay,
  onShareChallenge,
  onDismiss,
  onFlyAnotherFinal,
  onOpenBlackbox,
}: TouchdownScorecardCardProps) {
  const [sharedUrl, setSharedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleShare = () => {
    if (!onShareChallenge) return;
    const url = onShareChallenge(scorecard);
    if (!url) return;
    setSharedUrl(url);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).then(
        () => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2400);
        },
        () => setCopied(false),
      );
    }
  };
  const gradeColor =
    scorecard.grade === 'BUTTER'
      ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-200'
      : scorecard.grade === 'S'
        ? 'bg-sky-500/25 border-sky-400/70 text-sky-200'
        : scorecard.grade === 'A'
          ? 'bg-cyan-500/22 border-cyan-400/60 text-cyan-200'
          : scorecard.grade === 'B'
            ? 'bg-amber-500/22 border-amber-400/60 text-amber-200'
            : 'bg-rose-500/25 border-rose-400/65 text-rose-200';
  const weatherPreset = scorecard.weatherPresetId
    ? getApproachWeatherPreset(scorecard.weatherPresetId)
    : null;

  return (
    <div
      data-testid="touchdown-scorecard-card"
      role="status"
      aria-live="polite"
      className="fixed top-[66px] sm:top-[70px] left-1/2 -translate-x-1/2 z-40 w-[min(436px,calc(100vw-24px))] max-h-[calc(100vh-92px)] overflow-y-auto terra-scroll hud-glass-elevated !bg-[#080d17]/96 border border-sky-400/40 rounded-2xl p-3.5 text-slate-100 pointer-events-auto shadow-2xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`px-2.5 py-1.5 rounded-xl border font-mono-tabular font-extrabold text-sm leading-none shrink-0 ${gradeColor}`}
          >
            {scorecard.grade}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono-tabular text-sky-300 uppercase font-semibold">
              <PlaneLanding className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {scorecard.surface === 'runway'
                  ? `${scorecard.airportIcao}${scorecard.runwayLabel ? ` RWY ${scorecard.runwayLabel}` : ''} Touchdown`
                  : scorecard.surface === 'overrun'
                    ? `${scorecard.airportIcao}${scorecard.runwayLabel ? ` RWY ${scorecard.runwayLabel}` : ''} Overrun`
                    : 'Off-Airport Arrival'}
              </span>
              {weatherPreset && weatherPreset.id !== 'calm-vfr' && (
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200">
                  {weatherPreset.shortLabel}
                </span>
              )}
            </div>
            <div className="text-xs font-semibold text-white truncate mt-0.5">
              Score {scorecard.score}/100{' '}
              <span className="inline-flex items-center gap-0.5 text-amber-300 font-mono-tabular ml-1">
                <Award className="w-3 h-3" aria-hidden="true" />+{scorecard.bonusXp} XP
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          data-testid="touchdown-scorecard-dismiss"
          aria-label="Dismiss touchdown scorecard"
          className="p-1 rounded-lg bg-white/6 hover:bg-white/14 text-slate-300 hover:text-white cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <p className="text-[11px] text-slate-300 mt-2 leading-snug">{scorecard.summary}</p>

      <div className="grid grid-cols-4 gap-1.5 mt-2.5 font-mono-tabular text-[10px]">
        <div className="rounded-lg bg-black/35 border border-white/10 px-2 py-1">
          <div className="text-slate-400">VS</div>
          <div className="text-white font-semibold">{scorecard.verticalSpeedFpm} FPM</div>
        </div>
        <div className="rounded-lg bg-black/35 border border-white/10 px-2 py-1">
          <div className="text-slate-400">CL ERR</div>
          <div className="text-cyan-300 font-semibold">{scorecard.centerlineErrorM}m</div>
        </div>
        <div className="rounded-lg bg-black/35 border border-white/10 px-2 py-1">
          <div className="text-slate-400">ALIGN</div>
          <div className="text-sky-300 font-semibold">{scorecard.headingErrorDeg}°</div>
        </div>
        <div className="rounded-lg bg-black/35 border border-white/10 px-2 py-1">
          <div className="text-slate-400">GEAR</div>
          <div
            className={`font-semibold ${
              scorecard.gearDown ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {scorecard.gearDown ? 'DOWN' : 'UP!'}
          </div>
        </div>
      </div>

      <TouchdownAnalyticsPanel
        scorecard={scorecard}
        comparisonLandings={comparisonLandings}
      />

      {sharedUrl && (
        <div className="mt-2 flex items-center gap-1.5">
          <input
            type="text"
            readOnly
            value={sharedUrl}
            aria-label="Shareable challenge link"
            data-testid="touchdown-scorecard-share-url"
            onFocus={(e) => e.currentTarget.select()}
            className="flex-1 min-w-0 bg-black/50 border border-emerald-400/35 rounded-md px-2 py-1 text-[9.5px] font-mono-tabular text-emerald-200 focus:outline-none"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-1.5 mt-2.5 pt-2 border-t border-white/10">
        {canWatchReplay && onWatchReplay && (
          <button
            type="button"
            onClick={onWatchReplay}
            data-testid="touchdown-scorecard-replay"
            className="hud-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-[11px] text-cyan-200 font-semibold cursor-pointer mr-auto"
          >
            <Video className="w-3 h-3" aria-hidden="true" />
            <span>Replay</span>
          </button>
        )}
        {onShareChallenge && scorecard.surface === 'runway' && (
          <button
            type="button"
            onClick={handleShare}
            data-testid="touchdown-scorecard-share"
            className="hud-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/45 text-[11px] text-emerald-200 font-semibold cursor-pointer"
          >
            {copied ? (
              <Check className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Share2 className="w-3 h-3" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied' : 'Share'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenBlackbox}
          className="hud-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/16 border border-white/15 text-[11px] text-slate-200 font-medium cursor-pointer"
        >
          <Activity className="w-3 h-3 text-sky-300" aria-hidden="true" />
          <span>Review</span>
        </button>
        <button
          type="button"
          onClick={onFlyAnotherFinal}
          data-testid="touchdown-scorecard-retry"
          className="hud-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-semibold cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>Fly Final Again</span>
        </button>
      </div>
    </div>
  );
}

