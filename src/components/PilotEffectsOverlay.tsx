import { memo, useEffect, useRef } from 'react';
import type { PilotCameraView, TrackedVehicle, VrModeStatus } from '../geo/types';

interface PilotEffectsOverlayProps {
  vehicle: TrackedVehicle;
  cameraView?: PilotCameraView;
  weather?: string;
  nvgMode?: boolean;
  isSoftwareGl?: boolean;
  vrModeActive?: boolean;
  vrStatus?: VrModeStatus;
  vrHeadYawDeg?: number;
  vrHeadPitchDeg?: number;
  vrTerrainSse?: number;
}

interface StreakParticle {
  angle: number;
  dist: number;
  speed: number;
  length: number;
  alpha: number;
}

function getSpeedRatio(v: TrackedVehicle): number {
  const maxRef =
    v.type === 'fighter'
      ? 920
      : v.type === 'aeroplane'
        ? 260
        : v.type === 'helicopter'
          ? 150
          : v.type === 'balloon'
            ? 38
            : v.type === 'boat'
              ? 52
              : v.type === 'bike'
                ? 155
                : 135;
  const spd = v.type === 'car' || v.type === 'bike' ? v.speedKmh : v.speedKnots;
  return Math.max(0, Math.min(1, spd / maxRef));
}

export const PilotEffectsOverlay = memo(function PilotEffectsOverlay({
  vehicle,
  cameraView = 'chase',
  weather = 'clear',
  nvgMode = false,
  isSoftwareGl = false,
  vrModeActive = false,
  vrStatus = 'off',
  vrHeadYawDeg = 0,
  vrHeadPitchDeg = 0,
  vrTerrainSse = 6.5,
}: PilotEffectsOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedRatio = getSpeedRatio(vehicle);
  const speedRatioRef = useRef(speedRatio);
  speedRatioRef.current = speedRatio;

  const isGround = vehicle.type === 'car' || vehicle.type === 'bike';

  const wakeRafRef = useRef<(() => void) | null>(null);

  // High-speed radial wind-streak particle system (suspends rAF completely when below 38% speed)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || isSoftwareGl) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let canvasDirty = false;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      canvasDirty = false;
    };
    resize();
    window.addEventListener('resize', resize);

    const particles: StreakParticle[] = Array.from({ length: 42 }, () => ({
      angle: Math.random() * Math.PI * 2,
      dist: 120 + Math.random() * 480,
      speed: 7 + Math.random() * 14,
      length: 26 + Math.random() * 54,
      alpha: 0.14 + Math.random() * 0.28,
    }));

    const frame = () => {
      rafId = 0;
      const ratio = speedRatioRef.current;
      if (ratio <= 0.38) {
        if (canvasDirty) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          canvasDirty = false;
        }
        return;
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvasDirty = true;

      const intensity = Math.min(1, (ratio - 0.38) / 0.55);
      const cx = canvas.width * 0.5;
      const cy = canvas.height * 0.48;
      const maxR = Math.hypot(cx, cy);

      ctx.lineCap = 'round';
      for (const p of particles) {
        p.dist += p.speed * (0.7 + intensity * 1.9);
        if (p.dist > maxR + 60) {
          p.dist = 130 + Math.random() * 180;
          p.angle = Math.random() * Math.PI * 2;
        }
        const innerR = Math.max(110, p.dist);
        const outerR = innerR + p.length * (0.5 + intensity * 1.15);
        const cos = Math.cos(p.angle);
        const sin = Math.sin(p.angle);

        ctx.strokeStyle = isGround
          ? `rgba(226, 232, 240, ${(p.alpha * intensity * 0.72).toFixed(3)})`
          : `rgba(186, 230, 253, ${(p.alpha * intensity * 0.85).toFixed(3)})`;
        ctx.lineWidth = 1.1 + intensity * 0.9;
        ctx.beginPath();
        ctx.moveTo(cx + cos * innerR, cy + sin * innerR);
        ctx.lineTo(cx + cos * outerR, cy + sin * outerR);
        ctx.stroke();
      }

      rafId = window.requestAnimationFrame(frame);
    };

    const wake = () => {
      if (!rafId && speedRatioRef.current > 0.38) {
        rafId = window.requestAnimationFrame(frame);
      }
    };
    wakeRafRef.current = wake;
    wake();

    return () => {
      wakeRafRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [isGround, isSoftwareGl]);

  useEffect(() => {
    if (speedRatio > 0.38) {
      wakeRafRef.current?.();
    }
  }, [speedRatio]);

  // G-Force black-out / high-G edge vignette
  const gExcess = Math.max(0, vehicle.gForce - 1.45);
  const vignetteOpacity = Math.min(0.66, gExcess * 0.24);
  const redShift = vehicle.gForce > 3.2;

  return (
    <div
      data-testid="pilot-effects-overlay"
      data-gforce={vehicle.gForce.toFixed(2)}
      data-wind-ratio={speedRatio.toFixed(2)}
      data-icing-level={vehicle.icingLevel.toFixed(2)}
      data-sensor-effectiveness={vehicle.sensorEffectiveness.toFixed(2)}
      className="fixed inset-0 z-15 pointer-events-none overflow-hidden"
    >
      {/* Wind Streak Canvas */}
      <canvas
        ref={canvasRef}
        data-testid="wind-streaks-canvas"
        aria-hidden="true"
        className="w-full h-full block"
      />

      {/* High-G Edge Darkening / Tunnel Vignette */}
      <div
        data-testid="gforce-vignette"
        aria-hidden="true"
        className="fixed inset-0 transition-opacity duration-150"
        style={{
          opacity: vignetteOpacity,
          background: redShift
            ? 'radial-gradient(circle at 50% 50%, transparent 40%, rgba(127,29,29,0.52) 78%, rgba(2,6,14,0.92) 100%)'
            : 'radial-gradient(circle at 50% 50%, transparent 45%, rgba(6,10,18,0.68) 82%, rgba(2,6,14,0.94) 100%)',
        }}
      />

      {/* Localized Fog / IFR Veil when inside low-visibility mountain cloud/fog */}
      {vehicle.ifrRestricted && (
        <div
          data-testid="ifr-fog-veil"
          aria-hidden="true"
          className="fixed inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(148,163,184,0.14) 0%, rgba(100,116,139,0.28) 70%, rgba(51,65,85,0.42) 100%)',
          }}
        />
      )}

      {/* High-Altitude Airframe & HUD / Cockpit Window Frost Accumulation */}
      {vehicle.icingLevel > 0.05 && (
        <div
          data-testid="icing-frost-overlay"
          aria-hidden="true"
          className="fixed inset-0 transition-opacity duration-300"
          style={{
            opacity: Math.min(0.92, 0.25 + vehicle.icingLevel * 0.72),
            background:
              'radial-gradient(circle at 50% 50%, transparent 48%, rgba(186,230,253,0.18) 76%, rgba(224,242,254,0.52) 100%)',
            boxShadow: `inset 0 0 ${Math.round(48 + vehicle.icingLevel * 62)}px rgba(186,230,253,0.48)`,
          }}
        >
          {/* Corner Ice Crystal Veins Framing the HUD & Glass */}
          <svg
            viewBox="0 0 1000 600"
            preserveAspectRatio="none"
            className="w-full h-full opacity-75"
          >
            <g stroke="rgba(224,242,254,0.65)" strokeWidth="1.3" fill="none" strokeLinecap="round">
              <path d="M 0 0 L 95 45 M 32 15 L 44 48 M 64 30 L 92 22 M 0 65 L 54 78 L 82 115" />
              <path d="M 1000 0 L 905 45 M 968 15 L 956 48 M 936 30 L 908 22 M 1000 65 L 946 78 L 918 115" />
              <path d="M 0 600 L 105 552 M 36 584 L 46 546 M 74 566 L 108 574 M 0 532 L 58 518 L 92 482" />
              <path d="M 1000 600 L 895 552 M 964 584 L 954 546 M 926 566 L 892 574 M 1000 532 L 942 518 L 908 482" />
            </g>
          </svg>
        </div>
      )}

      {/* Cockpit Windshield Canopy Frame Frost (accentuated in Cockpit view) */}
      {cameraView === 'cockpit' && vehicle.icingLevel > 0.05 && (
        <div
          data-testid="cockpit-window-frost"
          aria-hidden="true"
          className="fixed inset-4 rounded-3xl border-2 border-cyan-100/45 transition-opacity duration-300"
          style={{
            opacity: Math.min(0.95, 0.3 + vehicle.icingLevel * 0.7),
            boxShadow: `inset 0 0 ${Math.round(36 + vehicle.icingLevel * 54)}px rgba(224,242,254,0.42)`,
          }}
        />
      )}

      {/* Night-Vision (NVG AN/AVS-9) Green Phosphor Optical Vignette & Scanline Overlay */}
      {nvgMode && (
        <div
          data-testid="nvg-phosphor-overlay"
          aria-hidden="true"
          className="fixed inset-0 z-14 nvg-phosphor-vignette pointer-events-none"
        />
      )}

      {/* Flashing Red Geofence Breach Perimeter Frame */}
      {vehicle.geofenceBreach && (
        <div
          data-testid="geofence-breach-border"
          aria-hidden="true"
          className="fixed inset-0 border-4 border-rose-500/85 animate-pulse"
          style={{
            boxShadow: 'inset 0 0 42px rgba(244,63,94,0.42)',
          }}
        />
      )}

      {/* Active Convective Microburst / Severe Windshear Warning Border */}
      {(vehicle.microburstActive || vehicle.windshearAlert === 'microburst') && !vehicle.crashed && (
        <div
          data-testid="microburst-edge-alert"
          aria-hidden="true"
          className="fixed inset-0 border-4 border-amber-500/80 windshear-alert-pulse"
          style={{
            boxShadow: 'inset 0 0 56px rgba(239,68,68,0.36)',
          }}
        />
      )}

      {/* Structural Damage / Engine Flameout Stress Edge Pulse */}
      {((vehicle.airframeDamagePct ?? 0) > 40 || vehicle.engineFlameout) && !vehicle.crashed && (
        <div
          data-testid="damage-stress-border"
          aria-hidden="true"
          className="fixed inset-0 border-2 border-amber-500/60"
          style={{
            boxShadow: 'inset 0 0 36px rgba(245,158,11,0.28)',
          }}
        />
      )}

      {/* Occasional Storm Lightning Flash Ambient Sheen */}
      {weather === 'storm' && Math.abs(Math.sin(vehicle.lat * 190 + vehicle.lng * 240)) > 0.96 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-sky-100/18 pointer-events-none"
        />
      )}

      {/* Stereoscopic WebXR / Cockpit VR Lens Optics & Head-Tracking Status */}
      {vrModeActive && (
        <div
          data-testid="vr-stereo-overlay"
          data-vr-status={vrStatus}
          data-terrain-sse={vrTerrainSse.toFixed(1)}
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none"
        >
          {/* Left & Right Binocular Optical Frames */}
          <div className="w-full h-full grid grid-cols-2">
            <div
              className="relative h-full border-r border-cyan-300/20"
              style={{
                boxShadow: 'inset 0 0 85px rgba(2,6,14,0.86)',
                borderRadius: '44px',
              }}
            />
            <div
              className="relative h-full border-l border-cyan-300/20"
              style={{
                boxShadow: 'inset 0 0 85px rgba(2,6,14,0.86)',
                borderRadius: '44px',
              }}
            />
          </div>

          {/* VR Head-Tracking & Terrain LOD Telemetry Pill */}
          <div className="fixed top-14 right-3 flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#090d14]/88 border border-cyan-400/35 text-[10.5px] font-mono-tabular text-cyan-200">
            <span className="font-semibold text-cyan-300">
              {vrStatus === 'webxr-active' ? 'WEBXR HMD' : 'STEREO VR'}
            </span>
            <span className="text-slate-400">·</span>
            <span>
              HEAD {vrHeadYawDeg >= 0 ? '+' : ''}
              {Math.round(vrHeadYawDeg)}° / {vrHeadPitchDeg >= 0 ? '+' : ''}
              {Math.round(vrHeadPitchDeg)}°
            </span>
            <span className="text-slate-400">·</span>
            <span className="text-emerald-300">TERRAIN LOD SSE {vrTerrainSse.toFixed(1)}</span>
          </div>
        </div>
      )}
    </div>
  );
});
