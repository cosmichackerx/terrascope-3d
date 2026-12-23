import { useEffect, useState } from 'react';
import { Keyboard, RotateCcw } from 'lucide-react';
import {
  ACTION_LABELS,
  formatKeyCodeLabel,
  type InputBindingConfig,
  type RemappableAction,
} from '../geo/inputBindings';

interface InputBindingsPanelProps {
  bindings: InputBindingConfig;
  onChange: (next: InputBindingConfig) => void;
  onReset: () => void;
}

const ORDERED_ACTIONS: RemappableAction[] = [
  'pitchUp',
  'pitchDown',
  'turnLeft',
  'turnRight',
  'throttleUp',
  'throttleDown',
  'brake',
  'gearToggle',
  'flapsUp',
  'flapsDown',
  'flares',
  'searchlight',
  'nvg',
];

export function InputBindingsPanel({ bindings, onChange, onReset }: InputBindingsPanelProps) {
  const [capturing, setCapturing] = useState<RemappableAction | null>(null);

  useEffect(() => {
    if (!capturing) return;
    const handleKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturing(null);
        return;
      }
      onChange({
        ...bindings,
        keys: { ...bindings.keys, [capturing]: e.code },
      });
      setCapturing(null);
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [capturing, bindings, onChange]);

  return (
    <div data-testid="input-bindings-panel" className="mt-2 pt-2 border-t border-white/10 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-cyan-300/90">
          <Keyboard className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Keys & HOTAS Axes</span>
        </div>
        <button
          type="button"
          onClick={onReset}
          data-testid="bindings-reset-btn"
          className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-white cursor-pointer"
        >
          <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
          Reset
        </button>
      </div>

      <div className="grid grid-cols-1 gap-1 max-h-[168px] overflow-y-auto pr-0.5 terra-scroll">
        {ORDERED_ACTIONS.map((action) => {
          const isCap = capturing === action;
          return (
            <div
              key={action}
              className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white/[0.03] border border-white/8"
            >
              <span className="text-[10.5px] text-slate-300 truncate">{ACTION_LABELS[action]}</span>
              <button
                type="button"
                onClick={() => setCapturing(isCap ? null : action)}
                data-testid={`bind-btn-${action}`}
                className={`px-2 py-0.5 rounded font-mono-tabular text-[10px] font-semibold border cursor-pointer shrink-0 ${
                  isCap
                    ? 'bg-cyan-500/30 border-cyan-300 text-cyan-100'
                    : 'bg-white/[0.07] hover:bg-white/14 border-white/15 text-white'
                }`}
              >
                {isCap ? 'Press key…' : formatKeyCodeLabel(bindings.keys[action])}
              </button>
            </div>
          );
        })}
      </div>

      <div className="space-y-1.5 pt-1 border-t border-white/8 text-[10.5px]">
        <label className="flex items-center justify-between gap-2 text-slate-300">
          <span>HOTAS Deadzone</span>
          <span className="font-mono-tabular text-cyan-300 w-9 text-right">
            {Math.round(bindings.hotasDeadzone * 100)}%
          </span>
        </label>
        <input
          type="range"
          min={0}
          max={0.35}
          step={0.01}
          value={bindings.hotasDeadzone}
          onChange={(e) => onChange({ ...bindings, hotasDeadzone: Number(e.target.value) })}
          className="w-full accent-cyan-400 cursor-pointer"
        />

        <label className="flex items-center justify-between gap-2 text-slate-300">
          <span>HOTAS Sensitivity</span>
          <span className="font-mono-tabular text-cyan-300 w-9 text-right">
            {bindings.hotasSensitivity.toFixed(1)}×
          </span>
        </label>
        <input
          type="range"
          min={0.5}
          max={1.8}
          step={0.1}
          value={bindings.hotasSensitivity}
          onChange={(e) => onChange({ ...bindings, hotasSensitivity: Number(e.target.value) })}
          className="w-full accent-cyan-400 cursor-pointer"
        />

        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => onChange({ ...bindings, hotasInvertPitch: !bindings.hotasInvertPitch })}
            className={`px-2 py-1 rounded-lg border text-[10px] font-medium cursor-pointer ${
              bindings.hotasInvertPitch
                ? 'bg-cyan-500/24 border-cyan-400/60 text-cyan-100'
                : 'bg-white/[0.04] border-white/10 text-slate-300'
            }`}
          >
            Invert Pitch: {bindings.hotasInvertPitch ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...bindings, hotasInvertRoll: !bindings.hotasInvertRoll })}
            className={`px-2 py-1 rounded-lg border text-[10px] font-medium cursor-pointer ${
              bindings.hotasInvertRoll
                ? 'bg-cyan-500/24 border-cyan-400/60 text-cyan-100'
                : 'bg-white/[0.04] border-white/10 text-slate-300'
            }`}
          >
            Invert Roll: {bindings.hotasInvertRoll ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>
    </div>
  );
}
