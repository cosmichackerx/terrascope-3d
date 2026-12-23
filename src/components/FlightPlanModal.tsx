import { useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Download, Navigation, Route, Share2, Upload, X } from 'lucide-react';
import { WORLD_AIRPORTS } from '../geo/airports';
import {
  applyProcedurePresetToWaypoints,
  buildWaypointsFromPreset,
  computeFlightPlanMetrics,
  exportFlightPlanToGpx,
  exportFlightPlanToKml,
  parseRouteXmlToWaypoints,
  SCENIC_FLIGHT_PLAN_PRESETS,
  type ScenicFlightPlanPreset,
} from '../geo/flightPlan';
import type { FlightPlanDocument, TerrainWaypoint, TrackedVehicle } from '../geo/types';

interface FlightPlanModalProps {
  open: boolean;
  waypoints: TerrainWaypoint[];
  activeVehicle: TrackedVehicle | null;
  terrainSampler: (lat: number, lng: number) => number;
  inMultiplayer: boolean;
  onReplaceWaypoints: (waypoints: TerrainWaypoint[]) => void;
  onApplyWaypointsToVehicle: () => void;
  onShareWithRoom?: () => void;
  onClose: () => void;
}

export function FlightPlanModal({
  open,
  waypoints,
  activeVehicle,
  terrainSampler,
  inMultiplayer,
  onReplaceWaypoints,
  onApplyWaypointsToVehicle,
  onShareWithRoom,
  onClose,
}: FlightPlanModalProps) {
  const [planName, setPlanName] = useState('Tactical Corridor Plan');
  const [originIcao, setOriginIcao] = useState(WORLD_AIRPORTS[0].icao);
  const [destinationIcao, setDestinationIcao] = useState(WORLD_AIRPORTS[0].icao);
  const [cruiseAltFt, setCruiseAltFt] = useState(8500);
  const [procedurePreset, setProcedurePreset] =
    useState<FlightPlanDocument['procedurePreset']>('DIRECT');
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const metrics = useMemo(
    () =>
      computeFlightPlanMetrics(
        waypoints,
        Math.max(85, activeVehicle?.speedKnots ?? 160),
        activeVehicle?.type ?? 'aeroplane',
      ),
    [waypoints, activeVehicle?.speedKnots, activeVehicle?.type],
  );

  if (!open) return null;

  const doc: FlightPlanDocument = {
    id: 'fp-active',
    name: planName,
    originIcao,
    destinationIcao,
    cruiseAltFt,
    procedurePreset,
    waypoints,
  };

  const handleLoadScenicPreset = (preset: ScenicFlightPlanPreset) => {
    const built = buildWaypointsFromPreset(preset, terrainSampler);
    setActivePresetId(preset.id);
    setPlanName(preset.name);
    setOriginIcao(preset.originIcao);
    setDestinationIcao(preset.destinationIcao);
    setCruiseAltFt(preset.cruiseAltFt);
    setProcedurePreset(preset.procedurePreset);
    onReplaceWaypoints(built);
    setImportFeedback(`Loaded ${preset.name} · ${built.length} waypoints ready`);
  };

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      data-testid="flight-plan-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Multi-Leg Flight Plan Builder"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm px-4 py-6 pointer-events-auto overflow-y-auto"
    >
      <div className="w-full max-w-2xl hud-glass-elevated rounded-2xl p-5 text-slate-100 my-auto">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
              <Route className="w-4 h-4" aria-hidden="true" />
              <span>FMS Flight Plan Builder &amp; GPX/KML Nav</span>
            </div>
            <h2 className="text-lg font-semibold tracking-tight text-white mt-0.5">
              Route Legs, SID/STAR Profiles &amp; Fuel Estimate
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="flight-plan-close"
            aria-label="Close flight plan builder"
            className="hud-btn p-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Curated Scenic Global Presets */}
        <section className="mt-3.5" aria-label="Scenic Global Flight Plan Presets">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
              <Compass className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
              <span>Scenic Global Route Presets</span>
            </div>
            <span className="text-[11px] text-slate-400 font-mono-tabular">
              Click to load 4-leg corridor
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {SCENIC_FLIGHT_PLAN_PRESETS.map((preset) => {
              const selected = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`fp-preset-${preset.id}`}
                  aria-pressed={selected}
                  onClick={() => handleLoadScenicPreset(preset)}
                  className={`text-left rounded-xl px-3 py-2 border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-sky-500/18 border-sky-400/55 text-white'
                      : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/10 text-slate-200'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{preset.name}</div>
                  <div className="mt-0.5 text-[10.5px] text-slate-400 font-mono-tabular truncate">
                    {preset.regionLabel} · {preset.originIcao} · {preset.cruiseAltFt.toLocaleString()} ft
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Route Header Inputs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-3.5 text-xs">
          <label className="space-y-1 col-span-2 sm:col-span-1">
            <span className="text-[10.5px] text-slate-400">Origin ICAO</span>
            <select
              value={originIcao}
              onChange={(e) => setOriginIcao(e.target.value)}
              className="w-full bg-[#131b26] border border-white/15 rounded-lg px-2 py-1.5 text-xs font-mono-tabular text-white"
            >
              {WORLD_AIRPORTS.map((ap) => (
                <option key={ap.icao} value={ap.icao}>
                  {ap.icao}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 col-span-2 sm:col-span-1">
            <span className="text-[10.5px] text-slate-400">Destination</span>
            <select
              value={destinationIcao}
              onChange={(e) => setDestinationIcao(e.target.value)}
              className="w-full bg-[#131b26] border border-white/15 rounded-lg px-2 py-1.5 text-xs font-mono-tabular text-white"
            >
              {WORLD_AIRPORTS.map((ap) => (
                <option key={ap.icao} value={ap.icao}>
                  {ap.icao}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[10.5px] text-slate-400">Cruise Alt (ft)</span>
            <input
              type="number"
              min={1500}
              max={38000}
              step={500}
              value={cruiseAltFt}
              onChange={(e) => setCruiseAltFt(Number(e.target.value) || 8500)}
              className="w-full bg-[#131b26] border border-white/15 rounded-lg px-2 py-1.5 text-xs font-mono-tabular text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[10.5px] text-slate-400">Procedure</span>
            <select
              value={procedurePreset}
              onChange={(e) =>
                setProcedurePreset(e.target.value as FlightPlanDocument['procedurePreset'])
              }
              className="w-full bg-[#131b26] border border-white/15 rounded-lg px-2 py-1.5 text-xs font-mono-tabular text-white"
            >
              <option value="DIRECT">DIRECT</option>
              <option value="SID-MOUNTAIN">SID Mountain Climb</option>
              <option value="STAR-ILS">STAR ILS Descent</option>
            </select>
          </label>
        </div>

        {/* Summary Metrics */}
        <div
          data-testid="flight-plan-metrics"
          className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 font-mono-tabular"
        >
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">LEGS / WAYPOINTS</div>
            <div className="text-xs font-bold text-white mt-0.5">{waypoints.length} WP</div>
          </div>
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">TOTAL DISTANCE</div>
            <div className="text-xs font-bold text-sky-300 mt-0.5">
              {metrics.totalDistanceKm.toFixed(1)} km ({metrics.totalDistanceNm.toFixed(1)} NM)
            </div>
          </div>
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">ETE TIME</div>
            <div className="text-xs font-bold text-emerald-300 mt-0.5">{metrics.eteMinutes} min</div>
          </div>
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">EST FUEL BURN</div>
            <div className="text-xs font-bold text-amber-300 mt-0.5">
              {metrics.estimatedFuelPct}%
            </div>
          </div>
        </div>

        {/* Waypoint Leg Table */}
        <div className="mt-3 max-h-44 overflow-y-auto terra-scroll border border-white/10 rounded-xl divide-y divide-white/8 bg-[#070b12]/70">
          {waypoints.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400 px-4">
              No waypoints in active route. Mark terrain waypoints in Explorer or import a GPX/KML file below.
            </div>
          ) : (
            waypoints.map((wp, idx) => (
              <div
                key={wp.id}
                className="px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono-tabular"
              >
                <div className="min-w-0">
                  <span className="text-sky-300 font-semibold mr-2">#{wp.index}</span>
                  <span className="text-white">{wp.label}</span>
                  <span className="text-slate-500 ml-2 text-[10.5px]">
                    {wp.lat.toFixed(3)}, {wp.lng.toFixed(3)}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 text-[11px]">
                  {idx > 0 && (
                    <span className="text-slate-400">+{metrics.legDistancesKm[idx - 1] ?? 0} km</span>
                  )}
                  <span className="text-emerald-300">{Math.round(wp.targetAltM)}m</span>
                </div>
              </div>
            ))
          )}
        </div>

        {importFeedback && (
          <div className="mt-2 text-xs text-emerald-300 font-mono-tabular">{importFeedback}</div>
        )}

        {/* Action Buttons */}
        <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".gpx,.kml,.xml"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  const text = String(reader.result || '');
                  const parsed = parseRouteXmlToWaypoints(text, terrainSampler);
                  if (parsed.length > 0) {
                    onReplaceWaypoints(parsed);
                    setImportFeedback(`Imported ${parsed.length} waypoints from ${file.name}`);
                  } else {
                    setImportFeedback('No valid GPX/KML waypoints found in file.');
                  }
                };
                reader.readAsText(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              data-testid="fp-import-btn"
              className="hud-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/12 text-xs text-slate-200 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
              <span>Import GPX/KML</span>
            </button>
            <button
              type="button"
              disabled={waypoints.length === 0}
              onClick={() =>
                triggerDownload(
                  exportFlightPlanToGpx(doc),
                  `${planName.toLowerCase().replace(/\s+/g, '-')}.gpx`,
                  'application/gpx+xml',
                )
              }
              data-testid="fp-export-gpx-btn"
              className="hud-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 disabled:opacity-40 border border-white/12 text-xs text-slate-200 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
              <span>GPX</span>
            </button>
            <button
              type="button"
              disabled={waypoints.length === 0}
              onClick={() =>
                triggerDownload(
                  exportFlightPlanToKml(doc),
                  `${planName.toLowerCase().replace(/\s+/g, '-')}.kml`,
                  'application/vnd.google-earth.kml+xml',
                )
              }
              data-testid="fp-export-kml-btn"
              className="hud-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 disabled:opacity-40 border border-white/12 text-xs text-slate-200 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span>KML</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {waypoints.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const updated = applyProcedurePresetToWaypoints(
                    waypoints,
                    procedurePreset,
                    cruiseAltFt,
                  );
                  onReplaceWaypoints(updated);
                  setImportFeedback(`Applied ${procedurePreset} @ ${cruiseAltFt} ft`);
                }}
                className="hud-btn px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-xs text-white cursor-pointer"
              >
                Apply Profile
              </button>
            )}
            {inMultiplayer && onShareWithRoom && waypoints.length > 0 && (
              <button
                type="button"
                onClick={onShareWithRoom}
                className="hud-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/32 border border-emerald-400/45 text-emerald-200 text-xs font-medium cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Share Wing</span>
              </button>
            )}
            <button
              type="button"
              disabled={waypoints.length === 0}
              onClick={() => {
                onApplyWaypointsToVehicle();
                onClose();
              }}
              data-testid="fp-fly-route-btn"
              className="hud-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Activate Nav Route</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
