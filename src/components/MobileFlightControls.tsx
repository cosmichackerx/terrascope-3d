import { memo, useRef, useState } from 'react';
import { clamp } from '../geo/geodesy';
import type { HudColorPalette } from '../geo/hudThemes';

interface MobileFlightControlsProps {
  palette: HudColorPalette;
  throttle: number;
  gearDown: boolean;
  flapsDeg: number;
  autopilotOn: boolean;
  onStickChange: (roll: number, pitch: number) => void;
  onThrottleChange: (throttlePct: number) => void;
  onToggleGear: () => void;
  onCycleFlaps: () => void;
  onToggleAutopilot: () => void;
  onToggleBrake: () => void;
}

export const MobileFlightControls = memo(function MobileFlightControls({
  palette,
  throttle,
  gearDown,
  flapsDeg,
  autopilotOn,
  onStickChange,
  onThrottleChange,
  onToggleGear,
  onCycleFlaps,
  onToggleAutopilot,
  onToggleBrake,
}: MobileFlightControlsProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.4;
    const dx = clamp((clientX - cx) / maxR, -1, 1);
    const dy = clamp((clientY - cy) / maxR, -1, 1);
    setKnob({ x: dx, y: dy, active: true });
    // Pushing stick up (dy < 0) pitches nose down or forward; pulling down pitches up
    onStickChange(dx, dy);
  };

  return (
    <div
      data-testid="mobile-flight-controls"
      className="relative z-30 w-full px-3 pb-1.5 flex items-end justify-between gap-2 pointer-events-none select-none shrink-0"
    >
      {/* Left Virtual Twin-Stick Yoke */}
      <div
        ref={padRef}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          updateStickFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!knob.active) return;
          updateStickFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          setKnob({ x: 0, y: 0, active: false });
          onStickChange(0, 0);
        }}
        onPointerCancel={() => {
          setKnob({ x: 0, y: 0, active: false });
          onStickChange(0, 0);
        }}
        aria-label="Touch virtual flight yoke"
        className={`pointer-events-auto relative w-24 h-24 rounded-full hud-glass border ${palette.border} flex items-center justify-center touch-none cursor-grab active:cursor-grabbing shrink-0`}
      >
        <div className="w-12 h-12 rounded-full border border-white/10 pointer-events-none" />
        <div
          className={`absolute w-8 h-8 rounded-full ${palette.accentBg} opacity-85 border-2 border-white shadow-md pointer-events-none transition-transform duration-75`}
          style={{
            transform: `translate(${knob.x * 28}px, ${knob.y * 28}px)`,
          }}
        />
        <span className="absolute bottom-1 text-[8px] font-mono-tabular text-slate-400 pointer-events-none">
          YOKE
        </span>
      </div>

      {/* Right Touch Throttle + Quick Taps */}
      <div className="pointer-events-auto flex items-end gap-2">
        <div className="grid grid-cols-2 gap-1 text-[9.5px] font-mono-tabular">
          <button
            type="button"
            onClick={onToggleGear}
            className={`hud-btn px-2 py-1.5 rounded-lg border cursor-pointer ${
              gearDown
                ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                : 'hud-glass text-slate-200'
            }`}
          >
            {gearDown ? 'GEAR DN' : 'GEAR UP'}
          </button>
          <button
            type="button"
            onClick={onCycleFlaps}
            className="hud-btn hud-glass px-2 py-1.5 rounded-lg text-slate-200 cursor-pointer"
          >
            FLAP {flapsDeg}°
          </button>
          <button
            type="button"
            onClick={onToggleAutopilot}
            className={`hud-btn px-2 py-1.5 rounded-lg border cursor-pointer ${
              autopilotOn
                ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                : 'hud-glass text-slate-200'
            }`}
          >
            AP
          </button>
          <button
            type="button"
            onClick={onToggleBrake}
            className="hud-btn hud-glass px-2 py-1.5 rounded-lg text-amber-200 cursor-pointer"
          >
            BRK
          </button>
        </div>

        <div className={`hud-glass rounded-xl p-2 border ${palette.border} flex flex-col items-center gap-1`}>
          <span className="text-[9px] font-mono-tabular text-slate-300">{Math.round(throttle)}%</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(throttle)}
            onChange={(e) => onThrottleChange(Number(e.target.value))}
            aria-label="Touch throttle slider"
            className="w-20 accent-sky-400 cursor-pointer"
          />
          <span className="text-[8px] font-mono-tabular text-slate-400">THRUST</span>
        </div>
      </div>
    </div>
  );
});
