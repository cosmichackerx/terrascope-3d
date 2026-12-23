import { clamp } from './geodesy';

export type RemappableAction =
  | 'pitchUp'
  | 'pitchDown'
  | 'turnLeft'
  | 'turnRight'
  | 'throttleUp'
  | 'throttleDown'
  | 'brake'
  | 'gearToggle'
  | 'flapsUp'
  | 'flapsDown'
  | 'flares'
  | 'searchlight'
  | 'nvg';

export interface InputBindingConfig {
  keys: Record<RemappableAction, string>;
  hotasDeadzone: number;
  hotasSensitivity: number;
  hotasInvertPitch: boolean;
  hotasInvertRoll: boolean;
}

export const INPUT_BINDINGS_STORAGE_KEY = 'terrascope_input_bindings_v1';

export const ACTION_LABELS: Record<RemappableAction, string> = {
  pitchUp: 'Pitch Up / Climb',
  pitchDown: 'Pitch Down / Dive',
  turnLeft: 'Roll / Turn Left',
  turnRight: 'Roll / Turn Right',
  throttleUp: 'Throttle Up',
  throttleDown: 'Throttle Down',
  brake: 'Air / Wheel Brake',
  gearToggle: 'Landing Gear',
  flapsUp: 'Flaps Extend',
  flapsDown: 'Flaps Retract',
  flares: 'Deploy Flares',
  searchlight: 'Searchlight',
  nvg: 'Night Vision (NVG)',
};

export const DEFAULT_INPUT_BINDINGS: InputBindingConfig = {
  keys: {
    pitchUp: 'KeyW',
    pitchDown: 'KeyS',
    turnLeft: 'KeyA',
    turnRight: 'KeyD',
    throttleUp: 'Equal',
    throttleDown: 'Minus',
    brake: 'Space',
    gearToggle: 'KeyG',
    flapsUp: 'BracketRight',
    flapsDown: 'BracketLeft',
    flares: 'KeyX',
    searchlight: 'KeyL',
    nvg: 'KeyN',
  },
  hotasDeadzone: 0.12,
  hotasSensitivity: 1.0,
  hotasInvertPitch: false,
  hotasInvertRoll: false,
};

export function formatKeyCodeLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Equal') return '=';
  if (code === 'Minus') return '-';
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  if (code === 'Space') return 'SPACE';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'PageUp') return 'PGUP';
  if (code === 'PageDown') return 'PGDN';
  return code;
}

export function findActionForKey(
  code: string,
  bindings: InputBindingConfig,
): RemappableAction | null {
  for (const [action, bound] of Object.entries(bindings.keys) as [RemappableAction, string][]) {
    if (bound === code) return action;
  }
  return null;
}

export function loadInputBindings(): InputBindingConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return DEFAULT_INPUT_BINDINGS;
  }
  try {
    const raw = window.localStorage.getItem(INPUT_BINDINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_INPUT_BINDINGS;
    const parsed = JSON.parse(raw) as Partial<InputBindingConfig>;
    return {
      keys: {
        ...DEFAULT_INPUT_BINDINGS.keys,
        ...(parsed.keys ?? {}),
      },
      hotasDeadzone: clamp(Number(parsed.hotasDeadzone ?? 0.12), 0, 0.4),
      hotasSensitivity: clamp(Number(parsed.hotasSensitivity ?? 1.0), 0.4, 2.0),
      hotasInvertPitch: Boolean(parsed.hotasInvertPitch),
      hotasInvertRoll: Boolean(parsed.hotasInvertRoll),
    };
  } catch {
    return DEFAULT_INPUT_BINDINGS;
  }
}

export function saveInputBindings(cfg: InputBindingConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(INPUT_BINDINGS_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetInputBindings(): InputBindingConfig {
  saveInputBindings(DEFAULT_INPUT_BINDINGS);
  return DEFAULT_INPUT_BINDINGS;
}
