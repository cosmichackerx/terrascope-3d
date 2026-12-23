import { Camera, Eye, EyeOff, Film, Square, X } from 'lucide-react';
import type { PhotoModeSettings } from '../geo/types';

interface PhotoModeBarProps {
  settings: PhotoModeSettings;
  isRecordingClip: boolean;
  onChange: (patch: Partial<PhotoModeSettings>) => void;
  onCapturePng: () => void;
  onToggleRecordClip: () => void;
  onExit: () => void;
}

export function PhotoModeBar({
  settings,
  isRecordingClip,
  onChange,
  onCapturePng,
  onToggleRecordClip,
  onExit,
}: PhotoModeBarProps) {
  if (!settings.active) return null;

  return (
    <>
      {/* Optional cinematic vignette */}
      {settings.vignettePct > 0 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-10 pointer-events-none"
          style={{
            background: `radial-gradient(circle, transparent 52%, rgba(4,8,16,${(settings.vignettePct / 100) * 0.85}) 100%)`,
          }}
        />
      )}

      <div
        data-testid="photo-mode-bar"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 hud-glass-elevated rounded-2xl px-3.5 py-2 flex flex-wrap items-center gap-3 text-xs pointer-events-auto max-w-[calc(100vw-24px)]"
      >
        <span className="font-semibold text-sky-300 flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Photo Mode</span>
        </span>

        <label className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-slate-300">
          <span>FOV {settings.fovDeg}°</span>
          <input
            type="range"
            min={25}
            max={98}
            value={settings.fovDeg}
            onChange={(e) => onChange({ fovDeg: Number(e.target.value) })}
            className="w-20 accent-sky-400 cursor-pointer"
          />
        </label>

        <label className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-slate-300">
          <span>Vignette</span>
          <input
            type="range"
            min={0}
            max={75}
            value={settings.vignettePct}
            onChange={(e) => onChange({ vignettePct: Number(e.target.value) })}
            className="w-16 accent-sky-400 cursor-pointer"
          />
        </label>

        <button
          type="button"
          onClick={() => onChange({ hideHud: !settings.hideHud })}
          data-testid="photo-hide-hud-btn"
          className={`hud-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer ${
            settings.hideHud
              ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
              : 'bg-white/8 border-white/10 text-slate-200'
          }`}
        >
          {settings.hideHud ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>{settings.hideHud ? 'Show HUD' : 'Clean View'}</span>
        </button>

        <button
          type="button"
          onClick={onCapturePng}
          data-testid="photo-capture-png-btn"
          className="hud-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Snap PNG</span>
        </button>

        <button
          type="button"
          onClick={onToggleRecordClip}
          data-testid="photo-record-clip-btn"
          className={`hud-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer ${
            isRecordingClip
              ? 'bg-rose-500 border-rose-300 text-white font-semibold animate-pulse'
              : 'bg-white/8 hover:bg-white/15 border-white/15 text-slate-200'
          }`}
        >
          {isRecordingClip ? (
            <>
              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>Stop Clip</span>
            </>
          ) : (
            <>
              <Film className="w-3.5 h-3.5 text-rose-300" aria-hidden="true" />
              <span>Record WebM</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onExit}
          data-testid="photo-exit-btn"
          aria-label="Exit photo mode"
          className="hud-btn p-1 rounded-lg bg-white/8 hover:bg-white/16 text-slate-300 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
