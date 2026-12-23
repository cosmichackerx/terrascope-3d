import { clamp } from './geodesy';

export interface PitchLadderRung {
  deg: number;
  yOffsetPx: number;
  halfWidthPx: number;
  dashed: boolean;
  label: string;
}

export interface ArtificialHorizonGeometry {
  rollTransformDeg: number;
  pitchTranslatePx: number;
  pxPerPitchDeg: number;
  rungs: PitchLadderRung[];
  bankScaleDeg: number[];
  slipOffsetPx: number;
}

export type ThrottleZone = 'idle' | 'cruise' | 'high' | 'afterburner';

export interface ThrottleLeverVisualState {
  pct: number;
  travelBottomPct: number;
  zone: ThrottleZone;
  trend: 'increasing' | 'decreasing' | 'steady';
  statusLabel: string;
}

/**
 * Pure instrument geometry for the Pilot HUD Artificial Horizon & Pitch Ladder.
 * Maps pitch (-45..+45 deg), roll (-180..+180 deg), and rudder/turn rate
 * into SVG transforms and pitch-rung coordinates.
 */
export function computeArtificialHorizonGeometry(
  pitchDeg: number,
  rollDeg: number,
  rudderDeg = 0,
  pxPerPitchDeg = 3.2,
): ArtificialHorizonGeometry {
  const safePitch = clamp(pitchDeg, -60, 60);
  const rollTransformDeg = Number((-clamp(rollDeg, -180, 180)).toFixed(2));
  const pitchTranslatePx = Number((safePitch * pxPerPitchDeg).toFixed(2));

  const pitchAngles = [30, 20, 15, 10, 5, 0, -5, -10, -15, -20, -30];
  const rungs: PitchLadderRung[] = pitchAngles.map((deg) => {
    const isMajor = deg % 10 === 0;
    const halfWidthPx = deg === 0 ? 112 : isMajor ? 46 : 26;
    return {
      deg,
      yOffsetPx: Number((-deg * pxPerPitchDeg).toFixed(2)),
      halfWidthPx,
      dashed: deg < 0,
      label: deg === 0 ? '' : deg > 0 ? `+${deg}` : `${deg}`,
    };
  });

  const bankScaleDeg = [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60];
  const slipOffsetPx = Number(clamp(rudderDeg * 0.65, -18, 18).toFixed(2));

  return {
    rollTransformDeg,
    pitchTranslatePx,
    pxPerPitchDeg,
    rungs,
    bankScaleDeg,
    slipOffsetPx,
  };
}

/**
 * Maps current throttle percentage and active pilot thrust inputs into
 * lever travel coordinates, power zone classification, and visual feedback labels.
 */
export function computeThrottleLeverState(
  throttlePct: number,
  options: {
    increasing?: boolean;
    decreasing?: boolean;
    braking?: boolean;
    engineFailed?: boolean;
  } = {},
): ThrottleLeverVisualState {
  const pct = clamp(Math.round(throttlePct), 0, 100);
  const travelBottomPct = Number(clamp(pct, 0, 100).toFixed(1));

  let trend: ThrottleLeverVisualState['trend'] = 'steady';
  if (options.increasing && !options.decreasing) {
    trend = 'increasing';
  } else if (options.decreasing || options.braking) {
    trend = 'decreasing';
  }

  let zone: ThrottleZone = 'cruise';
  if (pct <= 12) {
    zone = 'idle';
  } else if (pct >= 88) {
    zone = 'afterburner';
  } else if (pct >= 68) {
    zone = 'high';
  }

  let statusLabel = `${pct}%`;
  if (options.engineFailed) {
    statusLabel = 'CUT';
  } else if (trend === 'increasing') {
    statusLabel = `+THR ${pct}%`;
  } else if (trend === 'decreasing') {
    statusLabel = `-THR ${pct}%`;
  } else if (zone === 'afterburner') {
    statusLabel = `MAX ${pct}%`;
  } else if (zone === 'idle') {
    statusLabel = `IDLE ${pct}%`;
  }

  return {
    pct,
    travelBottomPct,
    zone,
    trend,
    statusLabel,
  };
}
