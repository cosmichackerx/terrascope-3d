import { memo } from 'react';
import { Compass, Eye, Gauge, Navigation, Power, Wind } from 'lucide-react';
import type { HudColorPalette } from '../geo/hudThemes';
import type { IlsGuidance } from '../geo/flightControlSystems';
import type { EgpwsProfile } from '../geo/egpws';
import type { EnvironmentState, TrackedVehicle } from '../geo/types';
import { AnimatedTelemetryNumber } from './AnimatedTelemetryNumber';

interface CockpitGlassDisplayProps {
  vehicle: TrackedVehicle;
  palette: HudColorPalette;
  environment: EnvironmentState;
  ils: IlsGuidance | null;
  egpws: EgpwsProfile | null;
  onToggleAutopilot: () => void;
  onToggleApproachHold?: () => void;
  onCycleFlaps: () => void;
  onToggleAirbrake: () => void;
  onToggleReverser?: () => void;
  onToggleGear: () => void;
  onToggleSearchlight: () => void;
  onToggleWindParticles: () => void;
  onToggleNvg?: () => void;
}

export const CockpitGlassDisplay = memo(function CockpitGlassDisplay({
  vehicle,
  palette,
  environment,
  ils,
  egpws,
  onToggleAutopilot,
  onToggleApproachHold,
  onCycleFlaps,
  onToggleAirbrake,
  onToggleReverser,
  onToggleGear,
  onToggleSearchlight,
  onToggleWindParticles,
  onToggleNvg,
}: CockpitGlassDisplayProps) {
  const apActive = Boolean(vehicle.autopilot?.enabled);
  const apprActive = Boolean(vehicle.autopilot?.approachMode);
  const flapsDeg = vehicle.flapsDeg ?? 0;
  const airbrake = Boolean(vehicle.airbrakeActive);
  const reverser = Boolean(vehicle.reverserActive);
  const gearDown = vehicle.landingGearTarget === 'down';
  const searchlight = Boolean(environment.searchlightEnabled);
  const windVis = environment.windParticlesEnabled !== false;
  const nvgActive = Boolean(environment.nvgMode);
  const pitchClamped = Math.max(-25, Math.min(25, vehicle.pitchDeg));
  const rollClamped = Math.max(-45, Math.min(45, vehicle.rollDeg));
  const machNumber = (vehicle.speedKnots / 661.5).toFixed(2);

  return (
    <section
      data-testid="cockpit-glass-displays"
      data-nvg-efis={nvgActive ? 'true' : 'false'}
      aria-label="Interactive 3D Cockpit Glass Displays (PFD / MFD)"
      className={`fixed bottom-[64px] left-1/2 -translate-x-1/2 z-20 hidden md:flex items-stretch gap-2.5 pointer-events-auto ${
        nvgActive ? 'nvg-efis-active' : ''
      }`}
    >
      {/* Left PFD — Synthetic Terrain Attitude & ILS */}
      <div className={`hud-glass-elevated rounded-xl px-3 py-2 border ${palette.border} w-[244px]`}>
        <div className="flex items-center justify-between text-[9px] font-mono-tabular mb-1.5">
          <span className={`font-bold ${palette.text}`}>
            {nvgActive ? 'PFD · NVG EFIS' : 'PFD · SYNTHETIC VISION'}
          </span>
          <span className="text-slate-400">{Math.round(vehicle.headingDeg).toString().padStart(3, '0')}°</span>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Synthetic Horizon Sphere */}
          <div className="relative w-20 h-16 rounded-lg overflow-hidden border border-white/15 bg-slate-950 shrink-0">
            <div
              className="absolute inset-[-16px] transition-transform duration-75"
              style={{
                transform: `rotate(${-rollClamped}deg) translateY(${pitchClamped * 1.1}px)`,
              }}
            >
              <div className="h-1/2 bg-gradient-to-b from-sky-600/55 to-sky-400/35 border-b border-white/70" />
              <div className="h-1/2 bg-gradient-to-b from-amber-900/65 to-stone-950/90" />
            </div>
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-8 h-[1.5px] bg-amber-300 shadow" />
            </div>
          </div>

          <div className="flex-1 text-[10px] font-mono-tabular space-y-1">
            <div className="flex justify-between items-baseline">
              <span className="text-slate-400">IAS</span>
              <span className="text-white font-semibold inline-flex items-baseline gap-1">
                <AnimatedTelemetryNumber
                  testId="cockpit-pfd-ias"
                  variant="drum"
                  value={Math.round(vehicle.speedKnots)}
                />
                <span>KT</span>
              </span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-400">ALT</span>
              <span className={`${palette.text} font-semibold inline-flex items-baseline gap-1`}>
                <AnimatedTelemetryNumber
                  testId="cockpit-pfd-alt"
                  variant="drum"
                  value={Math.round(vehicle.altitudeM * 3.28084)}
                />
                <span>FT</span>
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">
                {vehicle.type === 'fighter' ? 'MACH' : vehicle.type === 'balloon' ? 'ENV' : 'VS'}
              </span>
              <span className="text-slate-200">
                {vehicle.type === 'fighter'
                  ? `M ${machNumber}${vehicle.afterburnerActive ? ' A/B' : ''}`
                  : vehicle.type === 'balloon'
                    ? `${Math.round(vehicle.burnerTempC ?? 78)}°C`
                    : `${vehicle.verticalSpeedFpm >= 0 ? '+' : ''}${Math.round(vehicle.verticalSpeedFpm)}`}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">TERR</span>
              <span
                className={
                  egpws?.alertLevel === 'warning'
                    ? 'text-rose-400 font-bold'
                    : egpws?.alertLevel === 'caution'
                      ? 'text-amber-300 font-semibold'
                      : 'text-emerald-300'
                }
              >
                {egpws ? `${egpws.minClearanceM}m CLR` : `${Math.round(vehicle.aglM)}m AGL`}
              </span>
            </div>
          </div>
        </div>

        {ils && (
          <div className="mt-1.5 pt-1 border-t border-white/10 flex items-center justify-between text-[9px] font-mono-tabular">
            <span className="text-cyan-300">
              ILS {ils.runwayIcao} · {ils.distanceKm}km
            </span>
            <span className={ils.onGlidePath ? 'text-emerald-300 font-bold' : 'text-amber-300'}>
              LOC {ils.localizerDots >= 0 ? '+' : ''}
              {ils.localizerDots.toFixed(1)} · GS {ils.glideSlopeDots >= 0 ? '+' : ''}
              {ils.glideSlopeDots.toFixed(1)}
            </span>
          </div>
        )}
      </div>

      {/* Right MFD — Engine Diagnostics & Clickable Overhead/Console Switches */}
      <div className={`hud-glass-elevated rounded-xl px-3 py-2 border ${palette.border} w-[278px]`}>
        <div className="flex items-center justify-between text-[9px] font-mono-tabular mb-1.5">
          <span className={`font-bold ${palette.text} inline-flex items-center gap-1`}>
            <Gauge className="w-3 h-3" aria-hidden="true" />
            <span>MFD · SYSTEMS &amp; SWITCHES</span>
          </span>
          <span className="text-slate-400">
            {vehicle.type === 'fighter'
              ? `${vehicle.gForce.toFixed(1)}G · ${Math.round(vehicle.engineTempC)}°C`
              : vehicle.type === 'balloon'
                ? `BURN ${Math.round(vehicle.burnerTempC ?? 78)}°C`
                : `${Math.round(vehicle.engineTempC)}°C`}
          </span>
        </div>

        {/* Engine & Fuel Bars */}
        <div className="grid grid-cols-2 gap-2 text-[9.5px] font-mono-tabular mb-2">
          <div>
            <div className="flex justify-between text-slate-400 mb-0.5">
              <span>{vehicle.type === 'balloon' ? 'BURNER' : 'THRUST'}</span>
              <span className="text-white">{Math.round(vehicle.throttle)}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full ${palette.accentBg}`}
                style={{ width: `${Math.min(100, Math.max(0, vehicle.throttle))}%` }}
              />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-slate-400 mb-0.5">
              <span>{vehicle.type === 'balloon' ? 'PROPANE' : 'FUEL'}</span>
              <span className={vehicle.fuelPct < 20 ? 'text-rose-400' : 'text-emerald-300'}>
                {Math.round(vehicle.fuelPct)}%
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full ${vehicle.fuelPct < 20 ? 'bg-rose-500' : 'bg-emerald-400'}`}
                style={{ width: `${Math.min(100, Math.max(0, vehicle.fuelPct))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Interactive Cockpit Console Switches */}
        <div className="grid grid-cols-4 gap-1 text-[9px] font-mono-tabular">
          <button
            type="button"
            onClick={onToggleAutopilot}
            data-testid="cockpit-sw-ap"
            className={`hud-btn px-1 py-1 rounded flex items-center justify-center gap-0.5 cursor-pointer border ${
              apActive
                ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200 font-bold'
                : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
            }`}
          >
            <Compass className="w-2.5 h-2.5" aria-hidden="true" />
            <span>AP {apActive ? 'ON' : 'OFF'}</span>
          </button>

          {onToggleApproachHold && (
            <button
              type="button"
              onClick={onToggleApproachHold}
              data-testid="cockpit-sw-appr"
              aria-pressed={apprActive}
              className={`hud-btn px-1 py-1 rounded cursor-pointer border ${
                apprActive
                  ? 'bg-cyan-500/28 border-cyan-400/65 text-cyan-100 font-bold'
                  : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
              }`}
              title="One-Button ILS LOC & Glide-Slope Auto-Capture Hold"
            >
              APR
            </button>
          )}

          <button
            type="button"
            onClick={onCycleFlaps}
            data-testid="cockpit-sw-flaps"
            className={`hud-btn px-1 py-1 rounded cursor-pointer border ${
              flapsDeg > 0
                ? 'bg-sky-500/25 border-sky-400/60 text-sky-200 font-bold'
                : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
            }`}
          >
            FLP {flapsDeg}°
          </button>

          <button
            type="button"
            onClick={onToggleAirbrake}
            data-testid="cockpit-sw-brake"
            className={`hud-btn px-1 py-1 rounded cursor-pointer border ${
              airbrake
                ? 'bg-amber-500/28 border-amber-400/60 text-amber-200 font-bold'
                : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
            }`}
          >
            BRK
          </button>

          {onToggleReverser && (
            <button
              type="button"
              onClick={onToggleReverser}
              data-testid="cockpit-sw-reverser"
              aria-pressed={reverser}
              className={`hud-btn px-1 py-1 rounded cursor-pointer border ${
                reverser
                  ? 'bg-orange-500/30 border-orange-400/70 text-orange-200 font-bold'
                  : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
              }`}
              title="Toggle Thrust Reverser on Rollout (R)"
            >
              REV
            </button>
          )}

          <button
            type="button"
            onClick={onToggleGear}
            data-testid="cockpit-sw-gear"
            className={`hud-btn px-1 py-1 rounded flex items-center justify-center gap-0.5 cursor-pointer border ${
              gearDown
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 font-semibold'
                : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
            }`}
          >
            <Navigation className="w-2.5 h-2.5" aria-hidden="true" />
            <span>{gearDown ? 'DN' : 'UP'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSearchlight}
            data-testid="cockpit-sw-light"
            className={`hud-btn px-1 py-1 rounded flex items-center justify-center gap-0.5 cursor-pointer border ${
              searchlight
                ? 'bg-amber-500/25 border-amber-300/60 text-amber-200 font-semibold'
                : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
            }`}
          >
            <Power className="w-2.5 h-2.5" aria-hidden="true" />
            <span>BEAM</span>
          </button>

          <button
            type="button"
            onClick={onToggleWindParticles}
            data-testid="cockpit-sw-wind"
            className={`hud-btn px-1 py-1 rounded flex items-center justify-center gap-0.5 cursor-pointer border ${
              windVis
                ? 'bg-cyan-500/22 border-cyan-400/55 text-cyan-200 font-semibold'
                : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
            }`}
          >
            <Wind className="w-2.5 h-2.5" aria-hidden="true" />
            <span>FLOW</span>
          </button>

          {onToggleNvg && (
            <button
              type="button"
              onClick={onToggleNvg}
              data-testid="cockpit-sw-nvg"
              aria-pressed={nvgActive}
              className={`hud-btn col-span-2 px-1 py-1 rounded flex items-center justify-center gap-1 cursor-pointer border ${
                nvgActive
                  ? 'bg-emerald-500/30 border-emerald-300 text-emerald-200 font-bold'
                  : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
              }`}
              title="Toggle Night-Vision NVG Phosphor EFIS Filter (N)"
            >
              <Eye className="w-2.5 h-2.5" aria-hidden="true" />
              <span>NVG {nvgActive ? 'ON' : 'OFF'}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
});
