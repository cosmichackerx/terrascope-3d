import type { PilotInput } from './types';

export interface GamepadSnapshot {
  connected: boolean;
  id: string | null;
  rollAxis: number;
  pitchAxis: number;
  throttlePct: number | null;
  gearPressedEdge: boolean;
  flapUpEdge: boolean;
  flapDownEdge: boolean;
  apToggleEdge: boolean;
}

export function applyAxisDeadzone(raw: number, deadzone = 0.12): number {
  if (!Number.isFinite(raw)) return 0;
  const abs = Math.abs(raw);
  if (abs <= deadzone) return 0;
  const scaled = (abs - deadzone) / (1 - deadzone);
  return Math.max(-1, Math.min(1, Math.sign(raw) * scaled));
}

export interface GamepadAxisOptions {
  deadzone?: number;
  sensitivity?: number;
  invertPitch?: boolean;
  invertRoll?: boolean;
}

export class GamepadFlightController {
  private prevButtons: boolean[] = [];

  poll(opts: number | GamepadAxisOptions = 0.12): GamepadSnapshot {
    const deadzone = typeof opts === 'number' ? opts : opts.deadzone ?? 0.12;
    const sensitivity = typeof opts === 'number' ? 1.0 : opts.sensitivity ?? 1.0;
    const invertPitch = typeof opts === 'number' ? false : Boolean(opts.invertPitch);
    const invertRoll = typeof opts === 'number' ? false : Boolean(opts.invertRoll);
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return {
        connected: false,
        id: null,
        rollAxis: 0,
        pitchAxis: 0,
        throttlePct: null,
        gearPressedEdge: false,
        flapUpEdge: false,
        flapDownEdge: false,
        apToggleEdge: false,
      };
    }

    const pads = navigator.getGamepads();
    const pad = Array.from(pads).find((p): p is Gamepad => Boolean(p && p.connected));
    if (!pad) {
      this.prevButtons = [];
      return {
        connected: false,
        id: null,
        rollAxis: 0,
        pitchAxis: 0,
        throttlePct: null,
        gearPressedEdge: false,
        flapUpEdge: false,
        flapDownEdge: false,
        apToggleEdge: false,
      };
    }

    const rawRoll = applyAxisDeadzone(pad.axes[0] ?? 0, deadzone) * sensitivity * (invertRoll ? -1 : 1);
    const rawPitch =
      applyAxisDeadzone(-(pad.axes[1] ?? 0), deadzone) * sensitivity * (invertPitch ? -1 : 1);
    const rollAxis = Math.max(-1, Math.min(1, rawRoll));
    const pitchAxis = Math.max(-1, Math.min(1, rawPitch));
    const sliderAxis = pad.axes[3] ?? pad.axes[2];
    const throttlePct =
      typeof sliderAxis === 'number' && Math.abs(sliderAxis) > 0.02
        ? Math.round(((1 - Math.max(-1, Math.min(1, sliderAxis))) / 2) * 100)
        : null;

    const btn = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
    const edge = (idx: number) => btn(idx) && !this.prevButtons[idx];

    const snap: GamepadSnapshot = {
      connected: true,
      id: pad.id.slice(0, 32),
      rollAxis,
      pitchAxis,
      throttlePct,
      gearPressedEdge: edge(0), // A / Cross
      apToggleEdge: edge(3), // Y / Triangle
      flapDownEdge: edge(4), // LB
      flapUpEdge: edge(5), // RB
    };

    this.prevButtons = pad.buttons.map((b) => Boolean(b.pressed));
    return snap;
  }

  triggerHapticRumble(intensity = 0.5, durationMs = 140): void {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
    const pads = navigator.getGamepads();
    const pad = Array.from(pads).find((p): p is Gamepad => Boolean(p && p.connected));
    const actuator = (pad as unknown as {
      vibrationActuator?: { playEffect?: (type: string, params: Record<string, number>) => Promise<unknown> };
    })?.vibrationActuator;
    if (actuator?.playEffect) {
      void actuator
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: Math.min(1, intensity * 0.65),
          strongMagnitude: Math.min(1, intensity),
        })
        .catch(() => {});
    }
  }
}

export function mergeGamepadIntoPilotInput(
  base: PilotInput,
  snap: GamepadSnapshot,
): PilotInput {
  if (!snap.connected) return base;
  return {
    ...base,
    analogRoll: snap.rollAxis !== 0 ? snap.rollAxis : base.analogRoll,
    analogPitch: snap.pitchAxis !== 0 ? snap.pitchAxis : base.analogPitch,
    analogThrottle: snap.throttlePct ?? base.analogThrottle,
  };
}
