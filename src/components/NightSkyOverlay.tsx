import { useEffect, useRef } from 'react';

interface NightSkyOverlayProps {
  /** Current local solar time hour 0..24 */
  timeOfDayHours: number;
  /** Latitude governs aurora brilliance (still gently visible at dusk/night for delight) */
  lat: number;
  /** Active in pilot or explore mode */
  active: boolean;
}

/**
 * Renders luminous swaying aurora borealis curtains and periodic shooting-star
 * meteor streaks across the upper sky during night/twilight hours.
 */
export function NightSkyOverlay({ timeOfDayHours, lat, active }: NightSkyOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isNight = timeOfDayHours >= 19.2 || timeOfDayHours <= 5.6;

  useEffect(() => {
    if (!active || !isNight) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const startTs = performance.now();
    // Boost intensity at high latitudes while remaining softly visible at mid-latitude nights
    const latBoost = Math.min(1, 0.35 + Math.max(0, Math.abs(lat) - 25) / 40);

    const draw = (now: number) => {
      const t = (now - startTs) * 0.001;
      const w = canvas.clientWidth || 1280;
      const h = canvas.clientHeight || 720;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.clearRect(0, 0, w, h);

      // 1. Swaying Aurora Borealis ribbons across upper 38% of sky
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const bands = 3;
      for (let b = 0; b < bands; b++) {
        const yBase = h * (0.08 + b * 0.055);
        const grad = ctx.createLinearGradient(0, yBase - 40, 0, yBase + 130);
        if (b === 1) {
          grad.addColorStop(0, `rgba(167,139,250,0)`);
          grad.addColorStop(0.45, `rgba(139,92,246,${(0.14 * latBoost).toFixed(3)})`);
          grad.addColorStop(0.75, `rgba(52,211,153,${(0.2 * latBoost).toFixed(3)})`);
          grad.addColorStop(1, `rgba(16,185,129,0)`);
        } else {
          grad.addColorStop(0, `rgba(52,211,153,0)`);
          grad.addColorStop(0.5, `rgba(52,211,153,${(0.22 * latBoost).toFixed(3)})`);
          grad.addColorStop(0.8, `rgba(34,211,238,${(0.16 * latBoost).toFixed(3)})`);
          grad.addColorStop(1, `rgba(34,211,238,0)`);
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, yBase + 130);
        for (let x = 0; x <= w; x += 48) {
          const wave =
            Math.sin(x * 0.0045 + t * (0.28 + b * 0.08) + b * 1.4) * 28 +
            Math.cos(x * 0.009 - t * 0.19) * 14;
          ctx.lineTo(x, yBase + wave);
        }
        ctx.lineTo(w, yBase + 130);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // 2. Periodic shooting-star meteor streaks
      const period = 5.4;
      const phase = t % period;
      if (phase < 0.72) {
        const p = phase / 0.72;
        const idx = Math.floor(t / period);
        const startX = w * (0.2 + ((idx * 0.37) % 0.65));
        const startY = h * (0.04 + ((idx * 0.19) % 0.18));
        const x2 = startX - p * 260;
        const y2 = startY + p * 125;
        const x1 = x2 + 65;
        const y1 = y2 - 31;
        const alpha = Math.sin(p * Math.PI) * 0.85;
        const mg = ctx.createLinearGradient(x1, y1, x2, y2);
        mg.addColorStop(0, `rgba(224,242,254,0)`);
        mg.addColorStop(1, `rgba(224,242,254,${alpha.toFixed(3)})`);
        ctx.strokeStyle = mg;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [active, isNight, lat]);

  if (!active || !isNight) return null;

  return (
    <canvas
      ref={canvasRef}
      data-testid="night-sky-overlay"
      aria-hidden="true"
      className="fixed inset-x-0 top-0 h-[44vh] w-full z-10 pointer-events-none"
    />
  );
}
