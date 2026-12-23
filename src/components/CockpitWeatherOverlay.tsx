import { useEffect, useRef, useState } from 'react';
import {
  computeCockpitHeadMotion,
  type StormLightningState,
} from '../geo/stormLightning';
import type { TrackedVehicle, WeatherMode } from '../geo/types';

export type WiperMode = 'off' | 'int' | 'high';

interface CockpitWeatherOverlayProps {
  active: boolean;
  weather: WeatherMode;
  vehicle: TrackedVehicle | null;
  lightning?: StormLightningState | null;
  emergencyActive?: boolean;
}

/**
 * Cockpit-only atmospheric & flight-control overlay:
 * - Dynamic rain / snow windshield streaks slanted by airspeed
 * - Dual animated sweeping windshield wipers (auto-engaged in rain/storm)
 * - G-force head bob, bank lean, stall/turbulence shake & blackout/redout vignette
 * - Storm lightning bolt & volumetric sky illumination flash
 * - Perspective moving control yoke + throttle lever responding to pitch, roll, and throttle
 */
export function CockpitWeatherOverlay({
  active,
  weather,
  vehicle,
  lightning = null,
  emergencyActive = false,
}: CockpitWeatherOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [manualWiper, setManualWiper] = useState<WiperMode | null>(null);

  const isWet = weather === 'rain' || weather === 'storm';
  const isSnow = weather === 'snow';
  const autoWiper: WiperMode = weather === 'storm' ? 'high' : weather === 'rain' ? 'int' : 'off';
  const wiperMode: WiperMode = manualWiper ?? autoWiper;

  const rollDeg = vehicle?.rollDeg ?? 0;
  const pitchDeg = vehicle?.pitchDeg ?? 0;
  const throttle = vehicle?.throttle ?? 50;
  const speedKnots = vehicle?.speedKnots ?? 0;
  const isAircraft = vehicle?.type === 'aeroplane' || vehicle?.type === 'fighter';

  useEffect(() => {
    if (!active || (!isWet && !isSnow && wiperMode === 'off')) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    let wiperPhase = 0;

    const streaks = Array.from({ length: weather === 'storm' ? 96 : isWet ? 62 : 54 }, (_, i) => ({
      x: ((i * 73) % 1000) / 1000,
      y: ((i * 197) % 1000) / 1000,
      len: isSnow ? 3 + (i % 4) : 14 + (i % 22),
      speed: isSnow ? 0.25 + (i % 5) * 0.08 : 1.05 + (i % 7) * 0.16,
      alpha: 0.22 + (i % 6) * 0.08,
    }));

    const draw = (now: number) => {
      const dt = Math.min(0.08, Math.max(0.008, (now - lastTs) / 1000));
      lastTs = now;

      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      ctx.clearRect(0, 0, w, h);

      if (isWet || isSnow) {
        const speedBoost = 1 + Math.min(2.2, speedKnots / 130);
        const slantX = (isWet ? -0.35 : 0.18) * (0.7 + Math.min(1.1, speedKnots / 180));
        ctx.lineCap = 'round';
        for (const s of streaks) {
          s.y += s.speed * speedBoost * dt;
          s.x += slantX * s.speed * dt;
          if (s.y > 1.06) {
            s.y = -0.06;
            s.x = Math.random();
          }
          if (s.x < -0.05) s.x = 1.05;
          if (s.x > 1.05) s.x = -0.05;

          const px = s.x * w;
          const py = s.y * h;
          if (isSnow) {
            ctx.fillStyle = `rgba(241, 245, 249, ${s.alpha * 0.9})`;
            ctx.beginPath();
            ctx.arc(px, py, s.len * 0.55, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.strokeStyle = `rgba(203, 230, 255, ${s.alpha})`;
            ctx.lineWidth = weather === 'storm' ? 1.5 : 1.1;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + slantX * s.len * 1.4, py + s.len * speedBoost * 0.95);
            ctx.stroke();
          }
        }
      }

      if (wiperMode !== 'off') {
        const freq = wiperMode === 'high' ? 4.4 : 1.85;
        wiperPhase += dt * freq;
        const sweep =
          wiperMode === 'high'
            ? Math.sin(wiperPhase)
            : Math.max(-1, Math.min(1, Math.sin(wiperPhase) * 1.6));
        const bladeLen = Math.min(w * 0.34, 340);
        const pivotY = h + 16;

        for (const pivotX of [w * 0.28, w * 0.72]) {
          const baseAngle = -Math.PI / 2 - 0.12 + sweep * 0.88;
          const tipX = pivotX + Math.cos(baseAngle) * bladeLen;
          const tipY = pivotY + Math.sin(baseAngle) * bladeLen;

          ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
          ctx.lineWidth = 6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pivotX, pivotY);
          ctx.lineTo(tipX, tipY);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(
            pivotX + Math.cos(baseAngle) * (bladeLen * 0.4),
            pivotY + Math.sin(baseAngle) * (bladeLen * 0.4),
          );
          ctx.lineTo(tipX, tipY);
          ctx.stroke();
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [active, isWet, isSnow, weather, wiperMode, speedKnots]);

  if (!active || !vehicle) return null;

  const head = computeCockpitHeadMotion({
    gForce: vehicle.gForce ?? 1,
    verticalG: vehicle.verticalG ?? vehicle.gForce ?? 1,
    rollDeg,
    speedKnots,
    isStalling: Boolean(vehicle.isStalling),
    turbulence: vehicle.turbulenceIntensity ?? 0,
    grounded: vehicle.aglM <= 2.9,
    emergencyActive,
    simTimeSec: typeof performance !== 'undefined' ? performance.now() / 1000 : 0,
  });

  const yokeRotateDeg = Math.max(-42, Math.min(42, rollDeg * 1.4));
  const yokePitchY = Math.max(-14, Math.min(14, -pitchDeg * 0.9));
  const yokeScale = Math.max(0.88, Math.min(1.12, 1 + pitchDeg * 0.008));
  const throttlePct = Math.max(0, Math.min(100, throttle));
  const flashAlpha = lightning?.flashIntensity ?? 0;

  return (
    <div
      data-testid="cockpit-weather-overlay"
      className="fixed inset-0 z-[18] pointer-events-none overflow-hidden"
    >
      {/* Volumetric Storm Lightning Illumination & Jagged Bolt */}
      {flashAlpha > 0.04 && (
        <div
          data-testid="storm-lightning-flash"
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at ${(lightning?.boltX ?? 0.5) * 100}% 12%, rgba(224,242,254,${(flashAlpha * 0.55).toFixed(3)}), rgba(147,197,253,${(flashAlpha * 0.16).toFixed(3)}) 45%, transparent 78%)`,
          }}
        >
          {lightning?.boltPath && (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
              <polyline
                points={lightning.boltPath}
                fill="none"
                stroke="#f0f9ff"
                strokeWidth="0.6"
                strokeOpacity={Math.min(1, flashAlpha * 1.1)}
                filter="drop-shadow(0 0 6px #7dd3fc)"
              />
            </svg>
          )}
        </div>
      )}

      {/* High-G Blackout / Negative-G Redout Tunnel Vignette */}
      {head.blackoutOpacity > 0.02 && (
        <div
          data-testid="cockpit-g-blackout"
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle, transparent 28%, rgba(2, 6, 23, ${head.blackoutOpacity}) 95%)`,
          }}
        />
      )}
      {head.redoutOpacity > 0.02 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle, transparent 32%, rgba(185, 28, 28, ${head.redoutOpacity}) 95%)`,
          }}
        />
      )}

      {/* Dynamic rain / snow streaks and dual sweeping wipers canvas */}
      {(isWet || isSnow || wiperMode !== 'off') && (
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
      )}

      {/* Compact Wiper Mode toggle (interactive corner button) */}
      <button
        type="button"
        data-testid="cockpit-wipers-btn"
        onClick={() =>
          setManualWiper((prev) => {
            const cur = prev ?? autoWiper;
            return cur === 'off' ? 'int' : cur === 'int' ? 'high' : 'off';
          })
        }
        className="fixed bottom-16 right-4 z-30 pointer-events-auto hud-glass rounded-md border border-white/15 px-2.5 py-1 text-[10.5px] font-mono-tabular text-slate-200 hover:text-white hover:border-cyan-400/50 cursor-pointer"
        title="Toggle cockpit windshield wipers"
      >
        Wipers <span className="text-cyan-300 uppercase font-semibold">{wiperMode}</span>
      </button>

      {/* Moving 3D-style Control Yoke & Throttle Quadrant with G-force head bob & shake */}
      {isAircraft && (
        <div
          data-testid="cockpit-yoke-rig"
          className="fixed bottom-[-14px] left-1/2 flex items-end gap-5 pointer-events-none select-none opacity-85"
          style={{
            transform: `translate(calc(-50% + ${head.offsetX + head.shakeX}px), ${head.offsetY + head.shakeY}px)`,
            transition: 'transform 65ms linear',
          }}
        >
          {/* Perspective Yoke */}
          <div
            style={{
              transform: `translateY(${yokePitchY}px) scale(${yokeScale}) rotate(${yokeRotateDeg}deg)`,
              transition: 'transform 70ms linear',
            }}
          >
            <svg width="168" height="92" viewBox="0 0 168 92" fill="none" aria-hidden="true">
              <rect x="74" y="48" width="20" height="44" rx="5" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
              <path d="M18 32 Q84 56 150 32" stroke="#0f172a" strokeWidth="16" strokeLinecap="round" />
              <path d="M18 32 Q84 56 150 32" stroke="#334155" strokeWidth="11" strokeLinecap="round" />
              <path d="M18 34 L12 8 Q12 2 20 6 L28 24" fill="#1e293b" stroke="#64748b" strokeWidth="1.5" />
              <path d="M150 34 L156 8 Q156 2 148 6 L140 24" fill="#1e293b" stroke="#64748b" strokeWidth="1.5" />
              <circle cx="84" cy="44" r="13" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
              <circle cx="84" cy="44" r="4" fill="#38bdf8" opacity="0.7" />
            </svg>
          </div>

          {/* Mini Throttle Quadrant Lever */}
          <div className="mb-3 flex flex-col items-center gap-1">
            <div className="relative w-7 h-16 rounded-md bg-slate-950/90 border border-slate-600/60 flex justify-center">
              <div className="w-1 h-full bg-slate-800 rounded" />
              <div
                className="absolute left-1/2 -translate-x-1/2 w-6 h-3 rounded-sm bg-cyan-400/90 border border-white/60 shadow"
                style={{
                  bottom: `${Math.round(throttlePct * 0.78)}%`,
                  transition: 'bottom 80ms linear',
                }}
              />
            </div>
            <span className="font-mono-tabular text-[9px] text-slate-300">
              THR {Math.round(throttlePct)}%
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
