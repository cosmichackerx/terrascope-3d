import { useMemo, useState } from 'react';
import { Bike, Car, Crosshair, Flame, Navigation, Plane, Search, Ship, Tag, Wind, X } from 'lucide-react';
import { VEHICLE_LABELS } from '../geo/fleet';
import { REGION_PRESETS } from '../geo/regions';
import type { TrackedVehicle, VehicleType } from '../geo/types';

interface FleetTrackerDrawerProps {
  open: boolean;
  vehicles: TrackedVehicle[];
  selectedVehicleId: string | null;
  followVehicle: boolean;
  showVehicleLabels: boolean;
  onToggleVehicleLabels: () => void;
  onClose: () => void;
  onTrackVehicle: (vehicle: TrackedVehicle) => void;
  onPilotVehicle: (vehicle: TrackedVehicle) => void;
}

const FILTERS: Array<{ key: 'all' | VehicleType; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'aeroplane', label: 'Aeroplane' },
  { key: 'fighter', label: 'Fighter' },
  { key: 'helicopter', label: 'Helicopter' },
  { key: 'balloon', label: 'Balloon' },
  { key: 'boat', label: 'Boat' },
  { key: 'car', label: 'Car' },
  { key: 'bike', label: 'Bike' },
];

function VehicleIcon({ type, color }: { type: VehicleType; color: string }) {
  const style = { color };
  switch (type) {
    case 'fighter':
      return <Flame className="w-4 h-4 shrink-0" style={style} aria-hidden="true" />;
    case 'aeroplane':
      return <Plane className="w-4 h-4 shrink-0" style={style} aria-hidden="true" />;
    case 'helicopter':
      return <Navigation className="w-4 h-4 shrink-0" style={style} aria-hidden="true" />;
    case 'balloon':
      return <Wind className="w-4 h-4 shrink-0" style={style} aria-hidden="true" />;
    case 'boat':
      return <Ship className="w-4 h-4 shrink-0" style={style} aria-hidden="true" />;
    case 'bike':
      return <Bike className="w-4 h-4 shrink-0" style={style} aria-hidden="true" />;
    case 'car':
      return <Car className="w-4 h-4 shrink-0" style={style} aria-hidden="true" />;
  }
}

export function FleetTrackerDrawer({
  open,
  vehicles,
  selectedVehicleId,
  followVehicle,
  showVehicleLabels,
  onToggleVehicleLabels,
  onClose,
  onTrackVehicle,
  onPilotVehicle,
}: FleetTrackerDrawerProps) {
  const [filter, setFilter] = useState<'all' | VehicleType>('all');
  const [query, setQuery] = useState('');

  const regionNameMap = useMemo(() => {
    const map = new Map<string, string>();
    REGION_PRESETS.forEach((r) => map.set(r.id, r.name));
    return map;
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (filter !== 'all' && v.type !== filter) return false;
      if (!q) return true;
      const regName = regionNameMap.get(v.regionId)?.toLowerCase() ?? '';
      return (
        v.name.toLowerCase().includes(q) ||
        v.callsign.toLowerCase().includes(q) ||
        v.type.toLowerCase().includes(q) ||
        regName.includes(q)
      );
    });
  }, [vehicles, filter, query, regionNameMap]);

  if (!open) return null;

  return (
    <aside
      aria-label="Real-Time Fleet Tracker"
      data-testid="fleet-tracker-drawer"
      className="fixed top-[68px] left-3 bottom-[44px] w-[340px] max-w-[calc(100vw-24px)] z-30 hud-glass-elevated rounded-2xl flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-white">Real-Time Fleet Tracker</h2>
          <p className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
            {vehicles.length} active vehicles · Global telemetry
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            role="switch"
            aria-checked={showVehicleLabels}
            onClick={onToggleVehicleLabels}
            data-testid="fleet-vehicle-labels-toggle"
            title="Toggle floating ID & altitude labels over tracked vehicles"
            className={`hud-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
              showVehicleLabels
                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                : 'bg-white/8 text-slate-400 border border-white/10 hover:text-white'
            }`}
          >
            <Tag className="w-3 h-3" aria-hidden="true" />
            <span>Labels</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Fleet Tracker"
            className="hud-btn p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Filter tabs + search */}
      <div className="px-4 py-3 space-y-2.5 border-b border-white/10">
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by callsign, model, or region"
            aria-label="Filter tracked vehicles"
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/70"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5" role="tablist" aria-label="Filter by vehicle type">
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.key)}
                className={`hud-btn px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-sky-500 text-slate-950 font-semibold shadow-sm'
                    : 'bg-white/[0.06] text-slate-300 hover:bg-white/12 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Vehicle list */}
      <div className="flex-1 overflow-y-auto terra-scroll divide-y divide-white/8">
        {filtered.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-sm font-medium text-slate-300">No matching vehicles</p>
            <p className="text-xs text-slate-500 mt-1">
              Clear the search query or switch the vehicle type filter.
            </p>
          </div>
        ) : (
          filtered.map((v) => {
            const isSelected = v.id === selectedVehicleId;
            const speedText =
              v.type === 'car' || v.type === 'bike'
                ? `${Math.round(v.speedKmh)} km/h`
                : `${Math.round(v.speedKnots)} kt`;
            const altText =
              v.type === 'aeroplane' ||
              v.type === 'fighter' ||
              v.type === 'helicopter' ||
              v.type === 'balloon'
                ? `${Math.round(v.altitudeM * 3.28084)} ft`
                : `${Math.round(v.altitudeM)} m`;
            const regionLabel = regionNameMap.get(v.regionId) ?? v.regionId;

            return (
              <div
                key={v.id}
                className={`px-4 py-3 transition-colors ${
                  isSelected ? 'bg-sky-500/10' : 'hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <VehicleIcon type={v.type} color={v.color} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-white truncate">{v.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        <span className="font-mono-tabular text-slate-300">{v.callsign}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{VEHICLE_LABELS[v.type]}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{regionLabel}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Telemetry row */}
                <div className="mt-2 flex items-center justify-between text-[11px] font-mono-tabular text-slate-300">
                  <span>{speedText}</span>
                  <span className="text-slate-500" aria-hidden="true">
                    ·
                  </span>
                  <span>ALT {altText}</span>
                  <span className="text-slate-500" aria-hidden="true">
                    ·
                  </span>
                  <span>HDG {String(Math.round(v.headingDeg)).padStart(3, '0')}°</span>
                </div>

                {/* Actions */}
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onTrackVehicle(v)}
                    className={`hud-btn flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                      isSelected && followVehicle
                        ? 'bg-white/18 text-white border border-white/15'
                        : 'bg-white/8 hover:bg-white/14 text-slate-200 border border-white/8'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isSelected && followVehicle ? 'Tracking' : 'Track'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPilotVehicle(v)}
                    className="hud-btn flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gradient-to-b from-sky-400 to-sky-500 hover:from-sky-300 hover:to-sky-400 text-slate-950 text-xs font-semibold cursor-pointer whitespace-nowrap shadow-sm"
                  >
                    <span>Pilot</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
