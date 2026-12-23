import type { MeatballGlideInfo, MovingCarrierDeckPose } from '../geo/carrierOps';

interface CarrierMeatballHudProps {
  meatball: MeatballGlideInfo;
  deckPose: MovingCarrierDeckPose;
}

/**
 * Optical Landing System (IFLOLS "Meatball") HUD displayed during final approach
 * to USS Horizon (CVN-78). Green horizontal datum lights frame an amber/red ball
 * that rises when high and drops when low, alongside live deck pitch/roll.
 */
export function CarrierMeatballHud({ meatball, deckPose }: CarrierMeatballHudProps) {
  if (!meatball.active) return null;

  const isLowDanger = meatball.status === 'DANGER LOW';
  const ballY = 44 - meatball.ballOffsetNorm * 32; // px from top inside 88px box
  const ballColor = isLowDanger
    ? '#f43f5e'
    : meatball.status === 'ON GLIDE'
      ? '#f59e0b'
      : '#fbbf24';

  const lineupPct = Math.max(-1, Math.min(1, meatball.lineupOffsetM / 60));

  return (
    <div
      data-testid="carrier-meatball-hud"
      aria-label="Carrier Optical Landing System Meatball"
      className="fixed left-4 top-1/2 -translate-y-1/2 z-30 hud-glass-elevated rounded-xl border border-emerald-400/35 bg-slate-950/82 p-2.5 flex flex-col items-center gap-2 pointer-events-none select-none"
    >
      <div className="text-[9px] font-mono-tabular font-bold tracking-[0.14em] text-emerald-300 uppercase">
        IFLOLS · CVN-78
      </div>

      {/* Meatball optical box */}
      <div className="relative w-24 h-[88px] rounded-lg bg-black/75 border border-white/12 overflow-hidden">
        {/* Green datum wing lights */}
        <div
          className="absolute left-2 top-1/2 -translate-y-1/2 w-6 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]"
          aria-hidden="true"
        />
        <div
          className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]"
          aria-hidden="true"
        />

        {/* Amber/Red Meatball */}
        <div
          style={{
            top: `${ballY}px`,
            backgroundColor: ballColor,
            boxShadow: `0 0 14px ${ballColor}`,
          }}
          className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full transition-[top] duration-75"
          aria-hidden="true"
        />

        {/* Subtle low-waveoff horizontal rail */}
        <div className="absolute inset-x-3 bottom-2.5 h-[1px] bg-rose-500/45" aria-hidden="true" />
      </div>

      {/* Centerline lineup indicator */}
      <div className="w-24">
        <div className="relative h-2 rounded-full bg-white/10 overflow-hidden">
          <div className="absolute left-1/2 top-0 bottom-0 w-[1.5px] -translate-x-1/2 bg-emerald-400/70" />
          <div
            style={{ left: `${50 + lineupPct * 44}%` }}
            className="absolute top-0.5 bottom-0.5 w-2 -translate-x-1/2 rounded-full bg-cyan-300"
          />
        </div>
      </div>

      <div className="w-full text-[9.5px] font-mono-tabular leading-tight text-center space-y-0.5">
        <div
          className={`font-bold uppercase ${
            isLowDanger
              ? 'text-rose-300'
              : meatball.status === 'ON GLIDE'
                ? 'text-emerald-300'
                : 'text-amber-300'
          }`}
        >
          {meatball.status}
        </div>
        <div className="text-slate-300">
          {meatball.glideSlopeDeg.toFixed(1)}° · {(meatball.distM / 1852).toFixed(2)} nm
        </div>
        <div className="text-slate-400">
          DK {deckPose.deckPitchDeg >= 0 ? '+' : ''}
          {deckPose.deckPitchDeg.toFixed(1)}° / {deckPose.deckRollDeg >= 0 ? '+' : ''}
          {deckPose.deckRollDeg.toFixed(1)}°
        </div>
      </div>
    </div>
  );
}
