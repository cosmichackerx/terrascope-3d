import { memo, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import {
  computeInstrumentNeonStatus,
  computeMechanicalShutterState,
  stepInstrumentSpring,
  type InstrumentSpringState,
} from '../geo/instrumentDynamics';
import { AnimatedTelemetryNumber } from './AnimatedTelemetryNumber';

interface InstrumentPalette {
  stroke: string;
  text: string;
}

interface AirspeedTapeProps {
  vehicleKey: string;
  targetSpeed: number;
  displaySpeed: number;
  speedStep: number;
  speedUnit: string;
  sensorEffectiveness: number;
  sensorDegraded: boolean;
  stallWarning: boolean;
  crashed: boolean;
  palette: InstrumentPalette;
}

interface AltimeterTapeProps {
  vehicleKey: string;
  targetAltFt: number;
  displayAltFt: number;
  altStep: number;
  sensorEffectiveness: number;
  sensorDegraded: boolean;
  crashed: boolean;
  autopilotEnabled?: boolean;
  verticalSpeedFpm?: number;
  palette: InstrumentPalette;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * High-precision Airspeed Tape Instrument driven by 2nd-order damped spring physics
 * and split-blade mechanical shutter doors at 60fps via direct DOM transform updates.
 */
export const SpringAirspeedTape = memo(function SpringAirspeedTape({
  vehicleKey,
  targetSpeed,
  displaySpeed,
  speedStep,
  speedUnit,
  sensorEffectiveness,
  sensorDegraded,
  stallWarning,
  crashed,
  palette,
}: AirspeedTapeProps) {
  const pxPerUnit = 160 / (speedStep * 5);
  const subStep = Math.max(5, Math.round(speedStep / 2));
  const tapeGroupRef = useRef<SVGGElement | null>(null);
  const bezelGroupRef = useRef<HTMLDivElement | null>(null);
  const trendBarRef = useRef<SVGRectElement | null>(null);
  const pointerRef = useRef<SVGGElement | null>(null);
  const upperShutterRef = useRef<HTMLDivElement | null>(null);
  const lowerShutterRef = useRef<HTMLDivElement | null>(null);
  const warningFlagRef = useRef<HTMLDivElement | null>(null);

  const springRef = useRef<InstrumentSpringState>({ value: targetSpeed, velocity: 0 });
  const bootStartRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : 0);
  const lastVehicleKeyRef = useRef<string>(vehicleKey);
  const livePropsRef = useRef({
    targetSpeed,
    sensorEffectiveness,
    stallWarning,
    crashed,
    pxPerUnit,
  });
  livePropsRef.current = {
    targetSpeed,
    sensorEffectiveness,
    stallWarning,
    crashed,
    pxPerUnit,
  };

  useEffect(() => {
    if (lastVehicleKeyRef.current !== vehicleKey) {
      lastVehicleKeyRef.current = vehicleKey;
      springRef.current = { value: targetSpeed, velocity: 0 };
      bootStartRef.current = typeof performance !== 'undefined' ? performance.now() : 0;
    }
  }, [vehicleKey, targetSpeed]);

  // Pre-rendered wider tick window (±6 steps around quantized anchor) so SVG structure stays stable while tape translates smoothly at 60fps
  const anchorVal = Math.floor(targetSpeed / speedStep) * speedStep;
  const ticks = useMemo(() => {
    const out: Array<{ val: number; major: boolean }> = [];
    for (let i = -12; i <= 12; i++) {
      const val = anchorVal + i * subStep;
      if (val < 0) continue;
      out.push({ val, major: val % speedStep === 0 });
    }
    return out;
  }, [anchorVal, speedStep, subStep]);

  const anchorRef = useRef(anchorVal);
  anchorRef.current = anchorVal;

  const wakeRafRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const reduced = prefersReducedMotion();
    let rafId = 0;
    let lastTs = performance.now();

    const applyFrame = (now: number) => {
      rafId = 0;
      const dt = Math.max(0.004, Math.min(0.06, (now - lastTs) / 1000));
      lastTs = now;
      const p = livePropsRef.current;

      if (reduced) {
        springRef.current = { value: p.targetSpeed, velocity: 0 };
      } else {
        springRef.current = stepInstrumentSpring(springRef.current, p.targetSpeed, dt, {
          stiffness: 92,
          dampingRatio: 0.7,
          maxVelocity: 240,
          snapDistance: 220,
        });
      }

      const bootProgress = reduced ? 1 : Math.min(1, (now - bootStartRef.current) / 480);
      const shutter = computeMechanicalShutterState({
        instrument: 'airspeed',
        sensorEffectiveness: p.sensorEffectiveness,
        crashed: p.crashed,
        bootProgress,
        altitudeFt: 0,
        speedKnots: springRef.current.value,
        stallWarning: p.stallWarning,
        springVelocity: springRef.current.velocity,
      });

      const tapeShiftPx = (springRef.current.value - anchorRef.current) * p.pxPerUnit;
      if (tapeGroupRef.current) {
        tapeGroupRef.current.setAttribute('transform', `translate(0, ${tapeShiftPx.toFixed(2)})`);
      }

      if (trendBarRef.current) {
        const len = Math.abs(shutter.trendBarPx);
        const y = shutter.trendBarPx >= 0 ? 112 - len : 112;
        trendBarRef.current.setAttribute('y', y.toFixed(1));
        trendBarRef.current.setAttribute('height', Math.max(0.5, len).toFixed(1));
        trendBarRef.current.setAttribute(
          'fill',
          shutter.trendBarPx >= 0 ? '#34d399' : '#fbbf24',
        );
        trendBarRef.current.style.opacity = len > 1.8 ? '0.9' : '0.15';
      }

      // Rotate ONLY the SVG pointer tip subtly around x=78,y=112 while keeping the digital drum box crisp & level
      if (pointerRef.current) {
        pointerRef.current.setAttribute(
          'transform',
          `rotate(${(shutter.pointerTiltDeg * 0.32).toFixed(2)}, 78, 112)`,
        );
      }

      if (upperShutterRef.current) {
        upperShutterRef.current.style.transform = `translate3d(0, ${shutter.upperBladeY}%, 0)`;
      }
      if (lowerShutterRef.current) {
        lowerShutterRef.current.style.transform = `translate3d(0, ${shutter.lowerBladeY}%, 0)`;
      }
      if (warningFlagRef.current) {
        warningFlagRef.current.style.opacity = shutter.warningFlagRatio > 0.08 ? '1' : '0';
        warningFlagRef.current.style.transform = `translate3d(${((1 - shutter.warningFlagRatio) * -105).toFixed(1)}%, 0, 0)`;
      }

      const settled =
        bootProgress >= 1 &&
        Math.abs(p.targetSpeed - springRef.current.value) < 0.015 &&
        Math.abs(springRef.current.velocity) < 0.03;

      if (!reduced && !settled && document.visibilityState === 'visible') {
        rafId = window.requestAnimationFrame(applyFrame);
      }
    };

    const scheduleFrame = () => {
      if (reduced) {
        applyFrame(performance.now());
        return;
      }
      if (!rafId && document.visibilityState === 'visible') {
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(applyFrame);
      }
    };
    wakeRafRef.current = scheduleFrame;

    scheduleFrame();
    return () => {
      wakeRafRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [vehicleKey, speedStep]);

  useEffect(() => {
    wakeRafRef.current?.();
  }, [targetSpeed, sensorEffectiveness, crashed, stallWarning]);

  return (
    <div
      ref={bezelGroupRef}
      data-testid="hud-airspeed-instrument"
      data-sensor-degraded={sensorDegraded ? 'true' : 'false'}
      className="hud-enter-left hud-stagger-3 w-24 h-56 relative hidden sm:block select-none"
    >
      <svg
        viewBox="0 0 96 224"
        className="w-full h-full drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
        aria-label={`Airspeed ${displaySpeed} ${speedUnit}`}
      >
        <defs>
          <clipPath id="ias-tape-clip">
            <rect x="0" y="14" width="84" height="194" rx="2" />
          </clipPath>
        </defs>

        {/* Tape Track Rail */}
        <line x1="78" y1="12" x2="78" y2="212" stroke={palette.stroke} strokeWidth="1.5" opacity="0.9" />

        {/* Clipped 60fps Spring-Interpolated Moving Scale */}
        <g clipPath="url(#ias-tape-clip)">
          <g ref={tapeGroupRef}>
            {ticks.map(({ val, major }) => {
              const y = 112 - (val - anchorVal) * pxPerUnit;
              return (
                <g key={val}>
                  <line
                    x1={major ? 67 : 72}
                    y1={y}
                    x2="78"
                    y2={y}
                    stroke={palette.stroke}
                    strokeWidth={major ? '1.5' : '1'}
                    opacity={major ? 0.95 : 0.65}
                  />
                  {major && (
                    <text
                      x="62"
                      y={y + 4}
                      textAnchor="end"
                      fill={palette.stroke}
                      fontSize="11"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {val}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </g>

        {/* Live Acceleration / Spring Velocity Trend Vector */}
        <rect
          ref={trendBarRef}
          x="80.5"
          y="112"
          width="3.2"
          height="1"
          rx="1.5"
          fill="#34d399"
          opacity="0.15"
        />

        {/* Spring-Damped Pointer Tip */}
        <g ref={pointerRef}>
          <polygon
            points="78,112 69,104 69,120"
            fill="rgba(9,13,20,0.94)"
            stroke={stallWarning || crashed ? '#fb7185' : palette.stroke}
            strokeWidth="1.4"
          />
        </g>

        <text
          x="44"
          y="222"
          textAnchor="middle"
          fill={palette.stroke}
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="600"
        >
          {speedUnit}
        </text>
      </svg>

      {/* Rolling Vertical CSS Digit Drum + Split-Blade Mechanical Shutter Aperture */}
      <div
        className={`ticker-drum-window absolute flex items-center justify-center pointer-events-none rounded-sm px-1 overflow-hidden border ${
          stallWarning || crashed ? 'border-rose-400/80' : 'border-white/25'
        }`}
        style={{ left: '5%', top: '44.6%', width: '67.5%', height: '10.8%' }}
      >
        <AnimatedTelemetryNumber
          testId="hud-airspeed-drum"
          variant="drum"
          value={displaySpeed}
          className={`text-[12.5px] font-bold leading-none ${
            crashed ? 'text-rose-400' : sensorDegraded ? 'text-cyan-300' : palette.text
          }`}
        />

        {/* Mechanical Split-Blade Shutter Doors & Compact Status Tab */}
        <div
          data-testid="hud-airspeed-shutter"
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none overflow-hidden"
        >
          <div
            ref={upperShutterRef}
            className="ticker-shutter-blade ticker-shutter-blade-top"
            style={{ transform: 'translate3d(0, -100%, 0)' }}
          />
          <div
            ref={lowerShutterRef}
            className="ticker-shutter-blade ticker-shutter-blade-bottom"
            style={{ transform: 'translate3d(0, 100%, 0)' }}
          />
          <div
            ref={warningFlagRef}
            className="ticker-shutter-flag justify-end pr-0.5"
            style={{ opacity: 0, transform: 'translate3d(-105%, 0, 0)' }}
          >
            <span className="text-[7px] font-mono-tabular font-bold leading-none tracking-tight text-amber-950 bg-amber-400/95 px-1 py-0.5 rounded-xs">
              {crashed ? 'INOP' : sensorDegraded ? 'ICE' : stallWarning ? 'STL' : 'CAL'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});

/**
 * High-precision Altimeter Tape Instrument driven by 2nd-order damped spring physics,
 * 10,000ft hatched barber-pole shutter, and split-blade mechanical shutter doors.
 */
export const SpringAltimeterTape = memo(function SpringAltimeterTape({
  vehicleKey,
  targetAltFt,
  displayAltFt,
  altStep,
  sensorEffectiveness,
  sensorDegraded,
  crashed,
  autopilotEnabled = false,
  verticalSpeedFpm = 0,
  palette,
}: AltimeterTapeProps) {
  const pxPerUnit = 160 / (altStep * 5);
  const subStep = Math.max(50, Math.round(altStep / 2));
  const tapeGroupRef = useRef<SVGGElement | null>(null);
  const trendBarRef = useRef<SVGRectElement | null>(null);
  const pointerRef = useRef<SVGGElement | null>(null);
  const needleArmRef = useRef<SVGGElement | null>(null);
  const upperShutterRef = useRef<HTMLDivElement | null>(null);
  const lowerShutterRef = useRef<HTMLDivElement | null>(null);
  const barberShutterRef = useRef<HTMLDivElement | null>(null);
  const warningFlagRef = useRef<HTMLDivElement | null>(null);

  const springRef = useRef<InstrumentSpringState>({ value: targetAltFt, velocity: 0 });
  const bootStartRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : 0);
  const lastVehicleKeyRef = useRef<string>(vehicleKey);
  const livePropsRef = useRef({
    targetAltFt,
    sensorEffectiveness,
    crashed,
    pxPerUnit,
  });
  livePropsRef.current = {
    targetAltFt,
    sensorEffectiveness,
    crashed,
    pxPerUnit,
  };

  useEffect(() => {
    if (lastVehicleKeyRef.current !== vehicleKey) {
      lastVehicleKeyRef.current = vehicleKey;
      springRef.current = { value: targetAltFt, velocity: 0 };
      bootStartRef.current = typeof performance !== 'undefined' ? performance.now() : 0;
    }
  }, [vehicleKey, targetAltFt]);

  const anchorVal = Math.floor(targetAltFt / altStep) * altStep;
  const ticks = useMemo(() => {
    const out: Array<{ val: number; major: boolean }> = [];
    for (let i = -12; i <= 12; i++) {
      const val = anchorVal + i * subStep;
      if (val < 0) continue;
      out.push({ val, major: val % altStep === 0 });
    }
    return out;
  }, [anchorVal, altStep, subStep]);

  const anchorRef = useRef(anchorVal);
  anchorRef.current = anchorVal;

  const wakeAltRafRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const reduced = prefersReducedMotion();
    let rafId = 0;
    let lastTs = performance.now();

    const applyFrame = (now: number) => {
      rafId = 0;
      const dt = Math.max(0.004, Math.min(0.06, (now - lastTs) / 1000));
      lastTs = now;
      const p = livePropsRef.current;

      if (reduced) {
        springRef.current = { value: p.targetAltFt, velocity: 0 };
      } else {
        springRef.current = stepInstrumentSpring(springRef.current, p.targetAltFt, dt, {
          stiffness: 84,
          dampingRatio: 0.74,
          maxVelocity: 1800,
          snapDistance: 1500,
        });
      }

      const bootProgress = reduced ? 1 : Math.min(1, (now - bootStartRef.current) / 520);
      const shutter = computeMechanicalShutterState({
        instrument: 'altimeter',
        sensorEffectiveness: p.sensorEffectiveness,
        crashed: p.crashed,
        bootProgress,
        altitudeFt: springRef.current.value,
        speedKnots: 0,
        stallWarning: false,
        springVelocity: springRef.current.velocity,
      });

      const tapeShiftPx = (springRef.current.value - anchorRef.current) * p.pxPerUnit;
      if (tapeGroupRef.current) {
        tapeGroupRef.current.setAttribute('transform', `translate(0, ${tapeShiftPx.toFixed(2)})`);
      }

      if (trendBarRef.current) {
        const len = Math.abs(shutter.trendBarPx);
        const y = shutter.trendBarPx >= 0 ? 112 - len : 112;
        trendBarRef.current.setAttribute('y', y.toFixed(1));
        trendBarRef.current.setAttribute('height', Math.max(0.5, len).toFixed(1));
        trendBarRef.current.setAttribute(
          'fill',
          shutter.trendBarPx >= 0 ? '#38bdf8' : '#fbbf24',
        );
        trendBarRef.current.style.opacity = len > 1.8 ? '0.9' : '0.15';
      }

      if (pointerRef.current) {
        pointerRef.current.setAttribute(
          'transform',
          `rotate(${(shutter.pointerTiltDeg * 0.32).toFixed(2)}, 18, 112)`,
        );
      }

      if (needleArmRef.current) {
        // 100-ft vernier clock needle (full 360° rotation per 1,000 ft) driven by spring value
        const deg = ((springRef.current.value % 1000) / 1000) * 360;
        needleArmRef.current.setAttribute('transform', `rotate(${deg.toFixed(1)}, 122, 112)`);
      }

      if (upperShutterRef.current) {
        upperShutterRef.current.style.transform = `translate3d(0, ${shutter.upperBladeY}%, 0)`;
      }
      if (lowerShutterRef.current) {
        lowerShutterRef.current.style.transform = `translate3d(0, ${shutter.lowerBladeY}%, 0)`;
      }
      if (barberShutterRef.current) {
        barberShutterRef.current.style.transform = `translate3d(0, ${((1 - shutter.tenThousandHatchedRatio) * -105).toFixed(1)}%, 0)`;
      }
      if (warningFlagRef.current) {
        warningFlagRef.current.style.opacity = shutter.warningFlagRatio > 0.08 ? '1' : '0';
        warningFlagRef.current.style.transform = `translate3d(${((1 - shutter.warningFlagRatio) * 105).toFixed(1)}%, 0, 0)`;
      }

      const settled =
        bootProgress >= 1 &&
        Math.abs(p.targetAltFt - springRef.current.value) < 0.08 &&
        Math.abs(springRef.current.velocity) < 0.15;

      if (!reduced && !settled && document.visibilityState === 'visible') {
        rafId = window.requestAnimationFrame(applyFrame);
      }
    };

    const scheduleFrame = () => {
      if (reduced) {
        applyFrame(performance.now());
        return;
      }
      if (!rafId && document.visibilityState === 'visible') {
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(applyFrame);
      }
    };
    wakeAltRafRef.current = scheduleFrame;

    scheduleFrame();
    return () => {
      wakeAltRafRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [vehicleKey, altStep]);

  useEffect(() => {
    wakeAltRafRef.current?.();
  }, [targetAltFt, sensorEffectiveness, crashed]);

  const altNeon = useMemo(
    () =>
      computeInstrumentNeonStatus({
        instrument: 'altimeter',
        crashed,
        sensorDegraded,
        autopilotEnabled,
        verticalSpeedFpm,
        hudAccentHex: palette.stroke,
      }),
    [crashed, sensorDegraded, autopilotEnabled, verticalSpeedFpm, palette.stroke],
  );

  const bezelSpringStyle = useMemo(
    () =>
      ({
        transform:
          verticalSpeedFpm >= 260
            ? 'translate3d(0, -1.5px, 0) scale(1.01)'
            : verticalSpeedFpm <= -260
              ? 'translate3d(0, 1.5px, 0) scale(1.01)'
              : autopilotEnabled
                ? 'translate3d(0, 0, 0) scale(1.015)'
                : 'translate3d(0, 0, 0) scale(1)',
        boxShadow: `0 0 18px ${altNeon.glowRgba.replace(/0\.[0-9]+\)/, '0.16)')}`,
        borderColor: altNeon.glowRgba.replace(/0\.[0-9]+\)/, '0.42)'),
      }) as CSSProperties,
    [verticalSpeedFpm, autopilotEnabled, altNeon.glowRgba],
  );

  const neonBadgeStyle = useMemo(
    () =>
      ({
        '--hud-neon-color': altNeon.accentHex,
        '--hud-neon-glow': altNeon.glowRgba,
      }) as CSSProperties,
    [altNeon.accentHex, altNeon.glowRgba],
  );

  return (
    <div
      data-testid="hud-altimeter-instrument"
      data-sensor-degraded={sensorDegraded ? 'true' : 'false'}
      data-neon-tone={altNeon.tone}
      style={bezelSpringStyle}
      className="hud-enter-right hud-stagger-1 hud-spring-bezel w-36 h-56 relative hidden sm:block select-none rounded-xl border bg-[#060b14]/55"
    >
      {/* Glowing Neon Altimeter Status Indicator */}
      <div
        data-testid="hud-altimeter-neon-status"
        data-neon-tone={altNeon.tone}
        style={neonBadgeStyle}
        className={`hud-neon-indicator ${
          altNeon.pulsing ? 'hud-neon-indicator--pulse' : ''
        } absolute -top-3 right-1.5 z-10 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full pointer-events-none`}
      >
        <span className="hud-neon-dot w-1.5 h-1.5 rounded-full shrink-0" aria-hidden="true" />
        <span
          className="text-[9px] font-mono-tabular font-bold tracking-wider uppercase leading-none whitespace-nowrap"
          style={{ color: altNeon.accentHex }}
        >
          {altNeon.label}
        </span>
      </div>

      <svg
        viewBox="0 0 136 228"
        className="w-full h-full drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
        aria-label={`Altitude ${displayAltFt} feet MSL`}
      >
        <defs>
          <clipPath id="alt-tape-clip">
            <rect x="14" y="14" width="110" height="194" rx="2" />
          </clipPath>
        </defs>

        {/* Tape Track Rail */}
        <line x1="18" y1="12" x2="18" y2="210" stroke={palette.stroke} strokeWidth="1.5" opacity="0.9" />

        {/* Clipped 60fps Spring-Interpolated Altitude Scale */}
        <g clipPath="url(#alt-tape-clip)">
          <g ref={tapeGroupRef}>
            {ticks.map(({ val, major }) => {
              const y = 112 - (val - anchorVal) * pxPerUnit;
              return (
                <g key={val}>
                  <line
                    x1="18"
                    y1={y}
                    x2={major ? 29 : 24}
                    y2={y}
                    stroke={palette.stroke}
                    strokeWidth={major ? '1.5' : '1'}
                    opacity={major ? 0.95 : 0.65}
                  />
                  {major && (
                    <text
                      x="34"
                      y={y + 4}
                      textAnchor="start"
                      fill={palette.stroke}
                      fontSize="11"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {val}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </g>

        {/* Climb / Descent Spring Trend Vector */}
        <rect
          ref={trendBarRef}
          x="12.5"
          y="112"
          width="3.2"
          height="1"
          rx="1.5"
          fill="#38bdf8"
          opacity="0.15"
        />

        {/* Spring-Damped Pointer Tip */}
        <g ref={pointerRef}>
          <polygon
            points="18,112 27,104 27,120"
            fill="rgba(9,13,20,0.94)"
            stroke={crashed ? '#fb7185' : palette.stroke}
            strokeWidth="1.4"
          />
        </g>

        {/* Compact 100-ft Analog Vernier Needle Dial cleanly seated beside Pointer */}
        <circle
          cx="122"
          cy="112"
          r="9"
          fill="rgba(9,13,20,0.95)"
          stroke={palette.stroke}
          strokeWidth="1.2"
          opacity="0.94"
        />
        <g ref={needleArmRef}>
          <line x1="122" y1="112" x2="122" y2="104.5" stroke={palette.stroke} strokeWidth="1.6" strokeLinecap="round" />
        </g>
        <circle cx="122" cy="112" r="1.6" fill={palette.stroke} />

        <text
          x="64"
          y="224"
          textAnchor="middle"
          fill={palette.stroke}
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="600"
        >
          FT MSL
        </text>
      </svg>

      {/* Rolling Vertical CSS Digit Drum + 10k Barber-Pole + Split-Blade Mechanical Shutters */}
      <div
        className={`ticker-drum-window hud-spring-bezel absolute flex items-center justify-center pointer-events-none rounded-sm px-1 overflow-hidden border ${
          crashed
            ? 'border-rose-400/80 shadow-[0_0_12px_rgba(251,113,133,0.45)]'
            : autopilotEnabled
              ? 'border-emerald-400/75 shadow-[0_0_12px_rgba(52,211,153,0.35)]'
              : 'border-white/25'
        }`}
        style={{ left: '20%', top: '44.2%', width: '58.5%', height: '10.6%' }}
      >
        {/* Classic Boeing/EFIS 10,000ft Left-Edge Hatched Mechanical Flag */}
        <div
          ref={barberShutterRef}
          aria-hidden="true"
          className="ticker-barber-shutter"
          style={{ transform: 'translate3d(0, 0%, 0)' }}
        />

        <AnimatedTelemetryNumber
          testId="hud-altimeter-drum"
          variant="drum"
          value={displayAltFt}
          className={`text-[12px] font-bold leading-none pl-1.5 ${
            crashed ? 'text-rose-400' : sensorDegraded ? 'text-cyan-300' : palette.text
          }`}
        />

        {/* Split-Blade Mechanical Shutter Doors */}
        <div
          data-testid="hud-altimeter-shutter"
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none overflow-hidden"
        >
          <div
            ref={upperShutterRef}
            className="ticker-shutter-blade ticker-shutter-blade-top"
            style={{ transform: 'translate3d(0, -100%, 0)' }}
          />
          <div
            ref={lowerShutterRef}
            className="ticker-shutter-blade ticker-shutter-blade-bottom"
            style={{ transform: 'translate3d(0, 100%, 0)' }}
          />
          <div
            ref={warningFlagRef}
            className="ticker-shutter-flag justify-start pl-1"
            style={{ opacity: 0, transform: 'translate3d(105%, 0, 0)' }}
          >
            <span className="text-[7px] font-mono-tabular font-bold leading-none tracking-tight text-amber-950 bg-amber-400/95 px-1 py-0.5 rounded-xs">
              {crashed ? 'INOP' : 'ALT'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});
