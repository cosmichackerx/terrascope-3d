import { useState } from 'react';
import { Check, Pause, Play, Share2, Video, X } from 'lucide-react';
import type { ReplayCameraMode } from '../geo/approachReplay';
import type { BlackboxSample } from '../geo/types';

interface ApproachReplayBarProps {
  sample: BlackboxSample;
  currentIndex: number;
  maxIndex: number;
  durationSec: number;
  elapsedSec: number;
  playing: boolean;
  speed: 0.5 | 1 | 2;
  cameraMode: ReplayCameraMode;
  label?: string;
  hasGhostOverlay?: boolean;
  ghostOverlayEnabled?: boolean;
  ghostLabel?: string;
  onToggleGhostOverlay?: () => void;
  onShareReplay?: () => string | null;
  isRecordingClip?: boolean;
  onToggleRecordClip?: () => void;
  onTogglePlay: () => void;
  onScrub: (nextIndex: number) => void;
  onChangeSpeed: (speed: 0.5 | 1 | 2) => void;
  onChangeCamera: (mode: ReplayCameraMode) => void;
  onExit: () => void;
}

const CAMERA_MODES: readonly { id: ReplayCameraMode; label: string }[] = [
  { id: 'chase', label: 'Chase' },
  { id: 'tower', label: 'Tower' },
  { id: 'side', label: 'Side' },
];

const SPEEDS: readonly (0.5 | 1 | 2)[] = [0.5, 1, 2];

export function ApproachReplayBar({
  sample,
  currentIndex,
  maxIndex,
  durationSec,
  elapsedSec,
  playing,
  speed,
  cameraMode,
  label = 'Approach Replay',
  hasGhostOverlay = false,
  ghostOverlayEnabled = true,
  ghostLabel = 'Best Ghost',
  onToggleGhostOverlay,
  onShareReplay,
  isRecordingClip = false,
  onToggleRecordClip,
  onTogglePlay,
  onScrub,
  onChangeSpeed,
  onChangeCamera,
  onExit,
}: ApproachReplayBarProps) {
  const [shareCopied, setShareCopied] = useState(false);

  const handleShare = () => {
    if (!onShareReplay) return;
    const url = onShareReplay();
    if (!url) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).then(
        () => {
          setShareCopied(true);
          window.setTimeout(() => setShareCopied(false), 2400);
        },
        () => setShareCopied(false),
      );
    }
  };
  return (
    <div
      data-testid="replay-control-bar"
      role="region"
      aria-label="Approach camera replay controls"
      className="fixed bottom-14 left-1/2 -translate-x-1/2 z-40 w-[min(640px,calc(100vw-24px))] hud-glass-elevated !bg-[#080d17]/95 border border-cyan-400/35 rounded-2xl px-3.5 py-2.5 text-slate-100 pointer-events-auto shadow-2xl space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <Video className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-cyan-200 truncate">{label}</span>
          <span className="font-mono-tabular text-[10px] text-slate-300 hidden sm:inline">
            {Math.round(sample.altitudeM)}m ALT · {Math.round(sample.speedKnots)} KT ·{' '}
            {Math.round(sample.verticalSpeedFpm)} FPM
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            role="group"
            aria-label="Replay camera angle"
            className="flex items-center rounded-lg bg-black/40 border border-white/10 p-0.5"
          >
            {CAMERA_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={cameraMode === m.id}
                data-testid={`replay-cam-${m.id}`}
                onClick={() => onChangeCamera(m.id)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-medium cursor-pointer transition-colors ${
                  cameraMode === m.id
                    ? 'bg-cyan-400/25 text-cyan-200 border border-cyan-400/45'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {hasGhostOverlay && onToggleGhostOverlay && (
            <button
              type="button"
              aria-pressed={ghostOverlayEnabled}
              data-testid="replay-ghost-toggle"
              onClick={onToggleGhostOverlay}
              className={`px-2 py-1 rounded-lg border text-[10px] font-medium cursor-pointer transition-colors ${
                ghostOverlayEnabled
                  ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                  : 'bg-black/35 border-white/10 text-slate-400 hover:text-white'
              }`}
              title={`Toggle 3D overlay for ${ghostLabel}`}
            >
              {ghostOverlayEnabled ? `Ghost · ${ghostLabel}` : 'Ghost Off'}
            </button>
          )}

          {onShareReplay && (
            <button
              type="button"
              data-testid="replay-share-btn"
              onClick={handleShare}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-[10px] font-medium cursor-pointer"
              title="Copy shareable challenge link with this ghost path"
            >
              {shareCopied ? (
                <Check className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Share2 className="w-3 h-3" aria-hidden="true" />
              )}
              <span>{shareCopied ? 'Copied' : 'Share'}</span>
            </button>
          )}

          {onToggleRecordClip && (
            <button
              type="button"
              data-testid="replay-export-webm-btn"
              onClick={onToggleRecordClip}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-medium cursor-pointer transition-colors ${
                isRecordingClip
                  ? 'bg-rose-500/35 border-rose-400/70 text-rose-100 animate-pulse'
                  : 'bg-sky-500/20 hover:bg-sky-500/30 border-sky-400/45 text-sky-200'
              }`}
              title={isRecordingClip ? 'Stop and download WebM replay clip' : 'Record replay to downloadable WebM video'}
            >
              <Video className="w-3 h-3" aria-hidden="true" />
              <span>{isRecordingClip ? 'Stop WebM' : 'Clip WebM'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            data-testid="replay-exit-btn"
            aria-label="Exit approach replay"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-[10.5px] font-medium cursor-pointer"
          >
            <X className="w-3 h-3" aria-hidden="true" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onTogglePlay}
          data-testid="replay-play-btn"
          aria-label={playing ? 'Pause replay' : 'Play replay'}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-semibold cursor-pointer shrink-0"
        >
          {playing ? (
            <>
              <Pause className="w-3 h-3" aria-hidden="true" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="w-3 h-3" aria-hidden="true" />
              <span>Play</span>
            </>
          )}
        </button>

        <input
          type="range"
          min={0}
          max={maxIndex}
          step={0.1}
          value={currentIndex}
          aria-label="Approach replay timeline"
          data-testid="replay-timeline-scrubber"
          onChange={(e) => onScrub(Number(e.target.value))}
          className="flex-1 min-w-[100px] accent-cyan-400 cursor-pointer"
        />

        <span className="font-mono-tabular text-[10.5px] text-slate-200 shrink-0 w-[76px] text-right">
          {elapsedSec.toFixed(1)}s / {durationSec.toFixed(1)}s
        </span>

        <div
          role="group"
          aria-label="Replay playback speed"
          className="flex items-center rounded-lg bg-black/40 border border-white/10 p-0.5 shrink-0"
        >
          {SPEEDS.map((sp) => (
            <button
              key={sp}
              type="button"
              aria-pressed={speed === sp}
              onClick={() => onChangeSpeed(sp)}
              className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-tabular font-semibold cursor-pointer ${
                speed === sp
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {sp}×
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
