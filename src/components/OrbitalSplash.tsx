import { useEffect, useRef, useState } from 'react';
import { Anchor, ArrowRight, CloudLightning, Compass, Layers, Navigation, Radio, Sparkles, Zap } from 'lucide-react';

export type LaunchScenarioId =
  | 'carrier-trap'
  | 'storm-approach'
  | 'night-aurora'
  | 'mach-freeflight';

const QUICK_SCENARIOS: ReadonlyArray<{
  id: LaunchScenarioId;
  title: string;
  subtitle: string;
  icon: typeof Anchor;
  accent: string;
}> = [
  {
    id: 'carrier-trap',
    title: 'Carrier Trap',
    subtitle: 'CVN-78 final & wires',
    icon: Anchor,
    accent: 'text-sky-300 border-sky-400/35 hover:border-sky-300/65',
  },
  {
    id: 'storm-approach',
    title: 'Storm Approach',
    subtitle: 'Lightning & radar sweep',
    icon: CloudLightning,
    accent: 'text-amber-300 border-amber-400/35 hover:border-amber-300/65',
  },
  {
    id: 'night-aurora',
    title: 'Aurora Night',
    subtitle: 'Northern lights & stars',
    icon: Sparkles,
    accent: 'text-emerald-300 border-emerald-400/35 hover:border-emerald-300/65',
  },
  {
    id: 'mach-freeflight',
    title: 'Mach 1 Jet',
    subtitle: 'F-16 + AI wingman',
    icon: Zap,
    accent: 'text-violet-300 border-violet-400/35 hover:border-violet-300/65',
  },
];

interface OrbitalSplashProps {
  ready: boolean;
  onLaunchStart?: () => void;
  onEnter: () => void;
  onSelectScenario?: (scenario: LaunchScenarioId) => void;
}

const READINESS_STAGES = [
  'Elevation DEM',
  'Satellite Imagery',
  'Scattering Shader',
  'Live Fleet & Labels',
];

interface StarPoint {
  x: number;
  y: number;
  r: number;
  alpha: number;
  twinklePhase: number;
  twinkleSpeed: number;
}

interface OrbitSpec {
  p0: [number, number];
  p1: [number, number];
  p2: [number, number];
  color: string;
  glow: string;
  speed: number;
  phase: number;
  radius: number;
  dashed: boolean;
}

function quadBezier(
  t: number,
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
): [number, number] {
  const inv = 1 - t;
  return [
    inv * inv * p0[0] + 2 * inv * t * p1[0] + t * t * p2[0],
    inv * inv * p0[1] + 2 * inv * t * p1[1] + t * t * p2[1],
  ];
}

/**
 * High-FPS hardware-accelerated Orbital Launch Screen.
 * Uses a single lightweight DPR-capped 2D canvas + GPU-only CSS transform/opacity
 * transitions (zero CPU-heavy SVG stroke-dashoffset or SMIL animateMotion repaints).
 */
export function OrbitalSplash({
  ready,
  onLaunchStart,
  onEnter,
  onSelectScenario,
}: OrbitalSplashProps) {
  const [progress, setProgress] = useState(28);
  const [launching, setLaunching] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const launchingRef = useRef(false);
  launchingRef.current = launching;

  useEffect(() => {
    if (ready) {
      setProgress(100);
      return;
    }
    const timer = window.setInterval(() => {
      setProgress((prev) => (prev < 90 ? Math.min(90, prev + 10) : prev));
    }, 220);
    return () => window.clearInterval(timer);
  }, [ready]);

  const handleLaunch = (scenario?: LaunchScenarioId) => {
    if (launchingRef.current) return;
    launchingRef.current = true;
    setLaunching(true);
    onLaunchStart?.();
    window.setTimeout(() => {
      if (scenario && onSelectScenario) {
        onSelectScenario(scenario);
      } else {
        onEnter();
      }
    }, 520);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        handleLaunch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Locked 60fps Canvas2D orbital motion graphics renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;

    // Deterministic lightweight starfield (normalized 0..1)
    const stars: StarPoint[] = Array.from({ length: 64 }, (_, i) => {
      const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
      const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
      const s3 = Math.sin(i * 419.2 + 97.1) * 43758.5453;
      const rx = s1 - Math.floor(s1);
      const ry = (s2 - Math.floor(s2)) * 0.68;
      const rr = s3 - Math.floor(s3);
      return {
        x: rx,
        y: ry,
        r: 0.7 + rr * 1.15,
        alpha: 0.35 + rr * 0.55,
        twinklePhase: i * 1.37,
        twinkleSpeed: 0.9 + rr * 1.6,
      };
    });

    // Cached static background layer (deep space + Rayleigh horizon halo + Earth body)
    // so only lightweight dynamic vectors are redrawn each frame (<1ms GPU/CPU cost).
    const backdropCanvas = document.createElement('canvas');
    const bctx = backdropCanvas.getContext('2d', { alpha: false });

    const rebuildStaticBackdrop = () => {
      width = window.innerWidth || canvas.clientWidth || 0;
      height = window.innerHeight || canvas.clientHeight || 0;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      backdropCanvas.width = canvas.width;
      backdropCanvas.height = canvas.height;

      if (!bctx) return;
      if (width < 2 || height < 2) {
        bctx.setTransform(1, 0, 0, 1, 0, 0);
        bctx.fillStyle = '#03060c';
        bctx.fillRect(0, 0, backdropCanvas.width, backdropCanvas.height);
        return;
      }

      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Deep space background
      bctx.fillStyle = '#03060c';
      bctx.fillRect(0, 0, width, height);

      const cx = width * 0.5;
      const horizonY = height * 0.73;
      const R = Math.max(4, width * 1.15, height * 1.45);
      const sphereCy = horizonY + R;

      // 1. Spherical Rayleigh atmospheric scattering halo hugging the Earth limb
      const haloGrad = bctx.createRadialGradient(
        cx,
        sphereCy,
        R * 0.985,
        cx,
        sphereCy,
        R * 1.22,
      );
      haloGrad.addColorStop(0, 'rgba(125, 211, 252, 0.62)');
      haloGrad.addColorStop(0.14, 'rgba(56, 189, 248, 0.42)');
      haloGrad.addColorStop(0.36, 'rgba(37, 99, 235, 0.22)');
      haloGrad.addColorStop(0.68, 'rgba(15, 38, 84, 0.08)');
      haloGrad.addColorStop(1, 'rgba(3, 6, 12, 0)');
      bctx.fillStyle = haloGrad;
      bctx.fillRect(0, 0, width, height);

      // 2. Subtle warm solar dawn terminator scatter on the upper-right horizon
      const dawnGrad = bctx.createRadialGradient(
        cx + width * 0.22,
        horizonY + 12,
        10,
        cx + width * 0.22,
        horizonY + 12,
        Math.max(width * 0.44, 340),
      );
      dawnGrad.addColorStop(0, 'rgba(251, 146, 60, 0.2)');
      dawnGrad.addColorStop(0.45, 'rgba(245, 158, 11, 0.06)');
      dawnGrad.addColorStop(1, 'rgba(3, 6, 12, 0)');
      bctx.fillStyle = dawnGrad;
      bctx.fillRect(0, 0, width, height);

      // 3. True spherical curved Earth body
      bctx.save();
      bctx.beginPath();
      bctx.arc(cx, sphereCy, R, 0, Math.PI * 2);
      bctx.closePath();

      const bodyGrad = bctx.createRadialGradient(
        cx,
        sphereCy,
        R * 0.86,
        cx,
        sphereCy,
        R,
      );
      bodyGrad.addColorStop(0, '#02050c');
      bodyGrad.addColorStop(0.62, '#040b1a');
      bodyGrad.addColorStop(0.86, '#0a1f47');
      bodyGrad.addColorStop(0.955, '#1d4ed8');
      bodyGrad.addColorStop(0.99, '#60a5fa');
      bodyGrad.addColorStop(1, '#bae6fd');
      bctx.fillStyle = bodyGrad;
      bctx.fill();

      // 4. Crisp solar terminator horizon rim highlight
      const rimGrad = bctx.createLinearGradient(width * 0.04, 0, width * 0.96, 0);
      rimGrad.addColorStop(0, 'rgba(56, 189, 248, 0.05)');
      rimGrad.addColorStop(0.28, 'rgba(56, 189, 248, 0.65)');
      rimGrad.addColorStop(0.52, 'rgba(224, 242, 254, 0.95)');
      rimGrad.addColorStop(0.76, 'rgba(251, 146, 60, 0.72)');
      rimGrad.addColorStop(1, 'rgba(251, 146, 60, 0.05)');

      bctx.beginPath();
      bctx.arc(cx, sphereCy, R, Math.PI * 1.15, Math.PI * 1.85);
      bctx.strokeStyle = rimGrad;
      bctx.lineWidth = 2.4;
      bctx.stroke();
      bctx.restore();
    };

    rebuildStaticBackdrop();
    window.addEventListener('resize', rebuildStaticBackdrop);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            const nextW = window.innerWidth || canvas.clientWidth || 0;
            const nextH = window.innerHeight || canvas.clientHeight || 0;
            if (nextW !== width || nextH !== height) {
              rebuildStaticBackdrop();
            }
          })
        : null;
    resizeObserver?.observe(canvas);

    let rafId = 0;
    const startTime = performance.now();

    const drawFrame = (now: number) => {
      if (width < 2 || height < 2 || backdropCanvas.width < 1 || backdropCanvas.height < 1) {
        if (!prefersReducedMotion && !launchingRef.current) {
          rafId = window.requestAnimationFrame(drawFrame);
        }
        return;
      }

      const elapsedSec = prefersReducedMotion ? 1.5 : (now - startTime) * 0.001;

      // Blit pre-rendered static Earth & atmosphere in a single fast GPU texture copy
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(backdropCanvas, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const cx = width * 0.5;
      const horizonY = height * 0.73;
      const R = Math.max(4, width * 1.15, height * 1.45);
      const sphereCy = horizonY + R;

      // 1. Smooth drifting & twinkling starfield (only above Earth horizon)
      const driftX = Math.sin(elapsedSec * 0.14) * 14;
      const driftY = Math.cos(elapsedSec * 0.11) * 7;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const sx = s.x * width + driftX;
        const sy = s.y * height + driftY;
        const dx = sx - cx;
        const dy = sy - sphereCy;
        if (dx * dx + dy * dy < (R + 6) * (R + 6)) continue;
        const twinkle = 0.72 + 0.28 * Math.sin(elapsedSec * s.twinkleSpeed + s.twinklePhase);
        ctx.fillStyle = `rgba(226, 232, 240, ${(s.alpha * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.1, s.r), 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Smooth orbital scan cone sweeping gently across the limb
      const scanAngle = Math.sin(elapsedSec * 0.42) * 0.2;
      ctx.save();
      ctx.translate(cx, sphereCy);
      ctx.rotate(scanAngle);
      const scanGrad = ctx.createLinearGradient(0, -R * 0.96, 0, -R - height * 0.5);
      scanGrad.addColorStop(0, 'rgba(56, 189, 248, 0.15)');
      scanGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.04)');
      scanGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = scanGrad;
      ctx.beginPath();
      ctx.moveTo(0, -R * 0.98);
      ctx.lineTo(-width * 0.15, -R - height * 0.55);
      ctx.lineTo(width * 0.15, -R - height * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 3. Subtle rotating planetary latitude/longitude wireframe inside Earth sphere
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, sphereCy, Math.max(1, R - 2), 0, Math.PI * 2);
      ctx.clip();

      ctx.strokeStyle = 'rgba(96, 165, 250, 0.18)';
      ctx.lineWidth = 1;
      // Latitude arcs concentric to Earth curvature (only when sphere radius is large enough)
      if (R > 58) {
        ctx.setLineDash([6, 12]);
        ctx.lineDashOffset = -elapsedSec * 14;
        ctx.beginPath();
        ctx.arc(cx, sphereCy, Math.max(1, R - 54), Math.PI * 1.2, Math.PI * 1.8);
        ctx.stroke();
      }

      if (R > 122) {
        ctx.setLineDash([4, 10]);
        ctx.lineDashOffset = elapsedSec * 9;
        ctx.beginPath();
        ctx.arc(cx, sphereCy, Math.max(1, R - 118), Math.PI * 1.22, Math.PI * 1.78);
        ctx.stroke();
      }

      // Smoothly drifting meridian longitude curves (rotational planet feel)
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.15)';
      const merShift = ((elapsedSec * 0.045) % 1) * 2 - 1;
      for (let m = -4; m <= 4; m++) {
        const norm = (m + merShift * 0.5) / 4.2;
        if (Math.abs(norm) > 1.05) continue;
        const angle = -Math.PI / 2 + norm * 0.36;
        const rimX = cx + Math.cos(angle) * R;
        const rimY = sphereCy + Math.sin(angle) * R;
        const midX = cx + Math.cos(angle) * (R - 140) * 0.82;
        const midY = sphereCy + Math.sin(angle) * (R - 140);
        const endX = cx + norm * width * 0.22;
        const endY = height + 80;
        ctx.beginPath();
        ctx.moveTo(rimX, rimY);
        ctx.quadraticCurveTo(midX, midY, endX, endY);
        ctx.stroke();
      }
      ctx.restore();

      // 4. Outer atmospheric telemetry ring
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 11]);
      ctx.lineDashOffset = -elapsedSec * 16;
      ctx.beginPath();
      ctx.arc(cx, sphereCy, Math.max(1, R + 34), Math.PI * 1.2, Math.PI * 1.8);
      ctx.stroke();
      ctx.restore();

      // 5. Three silky-smooth orbital satellite trajectories with luminous trailing comets
      const orbits: OrbitSpec[] = [
        {
          p0: [-width * 0.05, height * 0.74],
          p1: [width * 0.5, height * 0.3],
          p2: [width * 1.05, height * 0.74],
          color: '#7dd3fc',
          glow: 'rgba(56, 189, 248, 0.32)',
          speed: 0.105,
          phase: 0.12,
          radius: 3.4,
          dashed: false,
        },
        {
          p0: [width * 1.05, height * 0.6],
          p1: [width * 0.5, height * 0.19],
          p2: [-width * 0.05, height * 0.65],
          color: '#fbbf24',
          glow: 'rgba(251, 191, 36, 0.26)',
          speed: 0.072,
          phase: 0.56,
          radius: 2.8,
          dashed: true,
        },
        {
          p0: [width * 0.06, height * 0.82],
          p1: [width * 0.5, height * 0.48],
          p2: [width * 0.94, height * 0.82],
          color: '#6ee7b7',
          glow: 'rgba(52, 211, 153, 0.28)',
          speed: 0.088,
          phase: 0.34,
          radius: 2.5,
          dashed: false,
        },
      ];

      for (const orb of orbits) {
        // Orbit path hairline
        ctx.save();
        ctx.strokeStyle = orb.glow;
        ctx.lineWidth = 1;
        if (orb.dashed) ctx.setLineDash([4, 8]);
        ctx.beginPath();
        ctx.moveTo(orb.p0[0], orb.p0[1]);
        ctx.quadraticCurveTo(orb.p1[0], orb.p1[1], orb.p2[0], orb.p2[1]);
        ctx.stroke();
        ctx.restore();

        const t = (elapsedSec * orb.speed + orb.phase) % 1;
        const [sx, sy] = quadBezier(t, orb.p0, orb.p1, orb.p2);

        // Luminous trailing wake along the bezier curve
        ctx.save();
        ctx.lineCap = 'round';
        for (let seg = 1; seg <= 6; seg++) {
          const tA = Math.max(0, t - (seg - 1) * 0.012);
          const tB = Math.max(0, t - seg * 0.012);
          if (tA <= tB) continue;
          const [ax, ay] = quadBezier(tA, orb.p0, orb.p1, orb.p2);
          const [bx, by] = quadBezier(tB, orb.p0, orb.p1, orb.p2);
          ctx.strokeStyle = orb.color;
          ctx.globalAlpha = (1 - seg / 7) * 0.55;
          ctx.lineWidth = orb.radius * (1 - seg / 8);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
        ctx.restore();

        // Outer soft halo + crisp satellite core
        ctx.fillStyle = orb.glow;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.5, orb.radius * 2.8), 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = orb.color;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.5, orb.radius), 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReducedMotion && !launchingRef.current) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', rebuildStaticBackdrop);
      resizeObserver?.disconnect();
    };
  }, []);

  const activeStageIdx = Math.min(
    READINESS_STAGES.length - 1,
    Math.floor((progress / 100) * READINESS_STAGES.length),
  );

  return (
    <div
      data-testid="orbital-splash"
      data-launching={launching ? 'true' : 'false'}
      style={{
        opacity: launching ? 0 : 1,
        transition: 'opacity 580ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#03060c] overflow-hidden select-none will-change-[opacity]"
    >
      {/* Hardware-Accelerated 60fps Canvas Motion Graphics Layer */}
      <div
        aria-hidden="true"
        style={{
          transform: launching ? 'scale3d(1.38, 1.38, 1) translate3d(0, 110px, 0)' : 'scale3d(1, 1, 1)',
          opacity: launching ? 0.15 : 1,
          transition:
            'transform 640ms cubic-bezier(0.16, 1, 0.3, 1), opacity 580ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="absolute inset-0 pointer-events-none will-change-transform"
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>

      {/* Subtle Corner Geodetic Frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-5 sm:inset-8 border border-white/[0.06] rounded-2xl"
      />

      {/* Centered Hero & Launch Control (GPU transform-only transitions) */}
      <div
        style={{
          transform: launching ? 'translate3d(0, -28px, 0) scale3d(0.96, 0.96, 1)' : 'translate3d(0, 0, 0)',
          opacity: launching ? 0 : 1,
          transition:
            'transform 520ms cubic-bezier(0.16, 1, 0.3, 1), opacity 480ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="relative z-10 flex flex-col items-center text-center px-6 max-w-2xl will-change-transform"
      >
        {/* GPU-Only Rotating Orbital Emblem with App Icon */}
        <div className="relative w-24 h-24 mb-5 flex items-center justify-center">
          <svg aria-hidden="true" viewBox="0 0 96 96" className="absolute inset-0 w-full h-full">
            <g className="animate-orbital-slow">
              <circle
                cx="48"
                cy="48"
                r="45"
                fill="none"
                stroke="#38bdf8"
                strokeOpacity="0.4"
                strokeWidth="1.2"
                strokeDasharray="10 6 2 6"
              />
            </g>
          </svg>
          <img
            src="/terrascope-icon.png"
            alt="TerraScope 3D emblem"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover border border-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.28)]"
          />
        </div>

        {/* Wordmark */}
        <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight text-white text-balance mb-3.5">
          TerraScope 3D
        </h1>

        {/* Concise Mission Description */}
        <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-lg text-balance mb-6">
          Real-time 3D satellite terrain with atmospheric scattering, live multi-vehicle fleet
          simulation, dynamic weather, and offline tile caching.
        </p>

        {/* Clean Unboxed Capability Strip */}
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-slate-400 mb-8">
          <span className="inline-flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span>3D World Terrain</span>
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span>Atmospheric Scattering</span>
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span>5-Mode Vehicle Sim</span>
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Navigation className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span>Offline Cache</span>
          </span>
        </div>

        {/* Primary Launch Action + Moving Orbital Progress */}
        <div className="flex flex-col items-center gap-5 w-full max-w-xs">
          <button
            type="button"
            onClick={() => handleLaunch()}
            disabled={launching}
            data-testid="launch-explorer-btn"
            className="group relative inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 active:bg-sky-600 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shadow-[0_0_28px_rgba(56,189,248,0.28)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
          >
            <span>{launching ? 'Entering 3D Terrain...' : 'Launch 3D Explorer'}</span>
            <ArrowRight
              className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1"
              aria-hidden="true"
            />
          </button>

          {/* Hairline Pre-Flight Initialization Bar (GPU scaleX only) */}
          <div className="w-full space-y-2">
            <div className="h-[2px] w-full bg-white/10 rounded-full overflow-hidden">
              <div
                style={{
                  transform: `scaleX(${launching ? 1 : progress / 100})`,
                  transformOrigin: 'left center',
                  transition: 'transform 280ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                className="h-full w-full bg-gradient-to-r from-sky-500 via-cyan-300 to-sky-400 will-change-transform"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400">
              <span>
                {launching
                  ? 'Descending to Margalla Hills'
                  : ready
                    ? '3D Terrain Ready · Zero API Keys'
                    : `Loading ${READINESS_STAGES[activeStageIdx]}`}
              </span>
              <span className="text-sky-300">{progress}%</span>
            </div>
          </div>
        </div>

        {onSelectScenario && (
          <div
            data-testid="launch-scenarios-grid"
            className="mt-7 w-full max-w-xl grid grid-cols-2 sm:grid-cols-4 gap-2"
          >
            {QUICK_SCENARIOS.map((sc) => {
              const Icon = sc.icon;
              return (
                <button
                  key={sc.id}
                  type="button"
                  disabled={launching}
                  onClick={() => handleLaunch(sc.id)}
                  data-testid={`scenario-card-${sc.id}`}
                  className={`group flex flex-col items-start gap-1 px-3 py-2.5 rounded-xl bg-slate-950/65 hover:bg-slate-900/85 border transition-colors text-left cursor-pointer backdrop-blur-md ${sc.accent}`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <div className="text-xs font-semibold text-white leading-tight">{sc.title}</div>
                  <div className="text-[10px] text-slate-400 leading-tight">{sc.subtitle}</div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
