import { useEffect } from 'react';
import { AlertTriangle, BookOpen, Camera, Compass, Keyboard, Smartphone, X } from 'lucide-react';

interface FlightManualModalProps {
  open: boolean;
  onClose: () => void;
}

export function FlightManualModal({ open, onClose }: FlightManualModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      data-testid="flight-manual-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Pilot Flight Manual and Controls"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/72 backdrop-blur-sm px-4 py-6 pointer-events-auto overflow-y-auto"
    >
      <div className="w-full max-w-2xl hud-glass-elevated !border-sky-400/28 rounded-2xl p-5 text-slate-100">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <div className="flex items-center gap-2 text-sky-400 text-xs font-semibold uppercase tracking-wider">
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              <span>Pilot Quick-Start Flight Manual</span>
            </div>
            <h2 className="text-lg font-semibold tracking-tight text-white mt-0.5">
              Controls, Camera Perspectives & Safety Advisories
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close flight manual"
            className="hud-btn p-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 mt-4 text-xs">
          {/* Keyboard & Mouse */}
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-sky-300 font-semibold uppercase tracking-wider text-[11px]">
              <Keyboard className="w-4 h-4" aria-hidden="true" />
              <span>Flight & Drive Controls</span>
            </div>
            <div className="space-y-1.5 font-mono-tabular text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Steer / Bank</span>
                <span className="text-white">← → or A / D</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Pitch / Climb / Drive</span>
                <span className="text-white">↑ ↓ or W / S</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Throttle / Power</span>
                <span className="text-white">PgUp / PgDn (+ / -)</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Landing Gear (Aircraft)</span>
                <span className="text-white">G</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Heli Lift / Balloon Burner</span>
                <span className="text-white">Q / E · W / PgUp</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Countermeasure Flares</span>
                <span className="text-white">X</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">NVG Night-Vision EFIS</span>
                <span className="text-white">N</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Wheel Brake / Marine Idle</span>
                <span className="text-white">Spacebar</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Exit Simulator</span>
                <span className="text-white">Esc</span>
              </div>
            </div>
          </div>

          {/* Camera Perspectives & Sensors */}
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-emerald-300 font-semibold uppercase tracking-wider text-[11px]">
              <Camera className="w-4 h-4" aria-hidden="true" />
              <span>Camera Views & Touch / Gyro</span>
            </div>
            <ul className="space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
              <li>
                <strong className="text-white">Cockpit &amp; NVG EFIS:</strong> Press <strong>N</strong> or switch to Cockpit for green phosphor AN/AVS-9 Night-Vision EFIS glass displays &amp; VR head-tracking.
              </li>
              <li>
                <strong className="text-white">Fighter &amp; Hot Air Balloon:</strong> Engage full afterburner past 85% throttle on Supersonic Fighters or modulate burner temperature &amp; wind drift on Hot Air Balloons.
              </li>
              <li>
                <strong className="text-white">Multiplayer Lobby:</strong> Click <strong>Online</strong> to host a private 6-char session or join friends live on the 3D globe.
              </li>
              <li className="flex items-center gap-1.5 pt-0.5 text-sky-200">
                <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Enable <strong>Gyro</strong> on mobile to bank &amp; pitch by tilting your device.</span>
              </li>
            </ul>
          </div>

          {/* Safety Alerts & Hazards */}
          <div className="bg-rose-950/25 border border-rose-500/25 rounded-xl p-3.5 space-y-1.5 md:col-span-2">
            <div className="flex items-center gap-2 text-rose-300 font-semibold uppercase tracking-wider text-[11px]">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              <span>Microbursts, Restricted Airspace Interceptors &amp; Engine Health</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-300">
              <div className="flex items-start gap-1.5">
                <Compass className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong className="text-white">SAM Interceptors &amp; Flares:</strong> Breaching red restricted airspace triggers RWR lock and missile launches — press <strong>X</strong> to pop flares or break hard.
                </span>
              </div>
              <div className="flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong className="text-white">Microbursts, Thermal &amp; Icing:</strong> Watch convective wind shear alerts (apply max thrust), keep engine load below 85%, and avoid freezing cloud icing.
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 pt-3 border-t border-white/10">
          <span className="text-[11px] text-slate-400">
            Reopen anytime via the <strong className="text-slate-200">Manual</strong> button in the HUD bar.
          </span>
          <button
            type="button"
            onClick={onClose}
            data-testid="flight-manual-close-btn"
            className="hud-btn px-4 py-1.5 rounded-xl bg-gradient-to-b from-sky-400 to-sky-500 hover:from-sky-300 hover:to-sky-400 text-slate-950 text-xs font-semibold cursor-pointer shadow-[0_4px_16px_rgba(56,189,248,0.28)]"
          >
            Got It · Start Flying
          </button>
        </div>
      </div>
    </div>
  );
}
