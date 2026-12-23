import { memo, useMemo, useState } from 'react';
import { AlertTriangle, Compass, EyeOff, Radar } from 'lucide-react';
import { computeBearingDeg, haversineMeters } from '../geo/geodesy';
import { computePilotTacticalRadarEntities } from '../geo/minimapMath';
import { resolveEffectiveHudPalette } from '../geo/hudThemes';
import type { TcasAdvisory } from '../geo/tcas';
import type {
  HudThemeId,
  InterceptorMissileState,
  RemotePlayerState,
  TacticalAnalysisResult,
  TerrainWaypoint,
  TrackedVehicle,
} from '../geo/types';
import { AnimatedTelemetryNumber } from './AnimatedTelemetryNumber';

interface PilotTacticalRadarProps {
  vehicle: TrackedVehicle;
  vehicles: TrackedVehicle[];
  remotePlayers?: RemotePlayerState[];
  waypoints?: TerrainWaypoint[];
  missiles?: InterceptorMissileState[];
  tacticalAnalysis?: TacticalAnalysisResult | null;
  hudTheme?: HudThemeId;
  nvgMode?: boolean;
  tcasAlert?: TcasAdvisory | null;
  onSelectTargetVehicle?: (vehicle: TrackedVehicle) => void;
  onHide: () => void;
}

const PILOT_RADAR_RANGES_M = [8_000, 18_000, 40_000];
const SVG_SIZE = 160;
const CENTER = SVG_SIZE / 2;
const INNER_RADIUS = 64;

export const PilotTacticalRadar = memo(function PilotTacticalRadar({
  vehicle,
  vehicles,
  remotePlayers = [],
  waypoints = [],
  missiles = [],
  tacticalAnalysis = null,
  hudTheme = 'green',
  nvgMode = false,
  tcasAlert = null,
  onSelectTargetVehicle,
  onHide,
}: PilotTacticalRadarProps) {
  const [rangeIdx, setRangeIdx] = useState(1); // Default 18 km tactical sweep
  const [northUp, setNorthUp] = useState(false); // Heading-Up default in Pilot cockpit
  const [inspectedLabel, setInspectedLabel] = useState<string | null>(null);
  const palette = resolveEffectiveHudPalette(hudTheme, vehicle.type, nvgMode);

  const rangeMeters = PILOT_RADAR_RANGES_M[rangeIdx];
  const radarData = useMemo(
    () =>
      computePilotTacticalRadarEntities({
        originVehicle: vehicle,
        vehicles,
        remotePlayers,
        waypoints,
        tacticalAnalysis,
        rangeMeters,
        radiusPx: INNER_RADIUS,
        centerPx: CENTER,
        northUp,
      }),
    [vehicle, vehicles, remotePlayers, waypoints, tacticalAnalysis, rangeMeters, northUp],
  );

  const compassRotation = northUp ? 0 : -vehicle.headingDeg;
  const chevronRotation = northUp ? vehicle.headingDeg : 0;
  const activeBreach =
    vehicle.geofenceBreach || radarData.hazards.some((h) => h.inside && h.kind === 'restricted-zone');
  const hazardAlertCount = radarData.hazards.length;
  const trafficCount = radarData.vehicles.length + radarData.remotePlayers.length;

  const trackingMissiles = useMemo(
    () =>
      missiles
        .filter((m) => m.status === 'tracking')
        .map((m) => {
          const dist = haversineMeters(vehicle.lat, vehicle.lng, m.lat, m.lng);
          const bearing = computeBearingDeg(vehicle.lat, vehicle.lng, m.lat, m.lng);
          const relDeg = northUp ? bearing : bearing - vehicle.headingDeg;
          const relRad = (relDeg * Math.PI) / 180;
          const normR = Math.min(1, dist / rangeMeters) * INNER_RADIUS;
          return {
            m,
            dist,
            x: CENTER + Math.sin(relRad) * normR,
            y: CENTER - Math.cos(relRad) * normR,
          };
        }),
    [missiles, vehicle.lat, vehicle.lng, vehicle.headingDeg, northUp, rangeMeters],
  );

  return (
    <aside
      aria-label="Pilot tactical minimap radar"
      data-testid="pilot-tactical-radar"
      data-range-m={rangeMeters}
      data-orientation={northUp ? 'north-up' : 'heading-up'}
      data-hazard-count={hazardAlertCount}
      data-traffic-count={trafficCount}
      data-missile-count={trackingMissiles.length}
      data-waypoint-count={radarData.waypoints.length}
      className={`hud-glass hud-enter-left hud-stagger-1 pointer-events-auto rounded-2xl p-2 flex flex-col items-center gap-1.5 w-[156px] xl:w-[174px] select-none ${
        nvgMode ? 'nvg-efis-active' : ''
      }`}
    >
      {/* Top Compact Controls Row */}
      <div className="w-full flex items-center justify-between gap-1 px-0.5 text-[10px] font-mono-tabular">
        <span className={`inline-flex items-center gap-1 font-semibold ${palette.text}`}>
          <Radar className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>TAC RADAR</span>
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setRangeIdx((i) => (i + 1) % PILOT_RADAR_RANGES_M.length)}
            data-testid="pilot-radar-range-btn"
            className="hud-btn px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/16 text-slate-200 cursor-pointer"
            title="Cycle tactical radar sweep radius (8 km / 18 km / 40 km)"
          >
            {Math.round(rangeMeters / 1000)}km
          </button>
          <button
            type="button"
            onClick={() => setNorthUp((n) => !n)}
            data-testid="pilot-radar-orient-btn"
            className={`hud-btn inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/16 ${palette.text} cursor-pointer`}
            title="Toggle Heading-Up vs North-Up radar display"
          >
            <Compass className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
            <span>{northUp ? 'N' : 'HDG'}</span>
          </button>
          <button
            type="button"
            onClick={onHide}
            data-testid="pilot-radar-hide-btn"
            aria-label="Hide tactical radar"
            className="hud-btn p-0.5 rounded text-slate-400 hover:text-white hover:bg-white/12 cursor-pointer"
            title="Collapse tactical radar overlay"
          >
            <EyeOff className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Circular Tactical Radar Scope */}
      <div
        className={`relative w-[132px] h-[132px] xl:w-[148px] xl:h-[148px] rounded-full bg-[#060c16]/85 border overflow-hidden transition-colors ${
          activeBreach || tcasAlert?.level === 'RA_CLIMB' || tcasAlert?.level === 'RA_DESCEND'
            ? 'border-rose-400/80 shadow-[0_0_16px_rgba(244,63,94,0.35)]'
            : palette.border
        }`}
      >
        <svg
          viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}
          className="w-full h-full block"
          role="img"
          aria-label={`Tactical radar showing ${trafficCount} vehicles, ${radarData.waypoints.length} waypoints, and ${hazardAlertCount} hazards`}
        >
          <defs>
            <radialGradient id="pilotTacBg" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#0f2544" stopOpacity="0.48" />
              <stop offset="70%" stopColor="#091526" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#030712" stopOpacity="0.65" />
            </radialGradient>
            <linearGradient id="pilotTacSweep" x1="50%" y1="0%" x2="100%" y2="50%">
              <stop offset="0%" stopColor={palette.stroke} stopOpacity="0.28" />
              <stop offset="100%" stopColor={palette.stroke} stopOpacity="0" />
            </linearGradient>
            <clipPath id="pilotTacClip">
              <circle cx={CENTER} cy={CENTER} r={INNER_RADIUS + 8} />
            </clipPath>
          </defs>

          <circle cx={CENTER} cy={CENTER} r={CENTER} fill="url(#pilotTacBg)" />

          <g clipPath="url(#pilotTacClip)">
            <g className="animate-radar-sweep">
              <path
                d={`M ${CENTER} ${CENTER} L ${CENTER} ${CENTER - INNER_RADIUS - 4} A ${INNER_RADIUS + 4} ${INNER_RADIUS + 4} 0 0 1 ${CENTER + (INNER_RADIUS + 4) * 0.7} ${CENTER - (INNER_RADIUS + 4) * 0.71} Z`}
                fill="url(#pilotTacSweep)"
              />
            </g>

            {/* Restricted Airspace Hazard Circles */}
            {radarData.hazards
              .filter((h) => h.kind === 'restricted-zone')
              .map((h) => {
                const hx = CENTER + h.x;
                const hy = CENTER + h.y;
                const isProhibited = h.severity === 'prohibited';
                return (
                  <g key={h.id}>
                    <circle
                      cx={hx}
                      cy={hy}
                      r={h.radiusPx}
                      fill={isProhibited ? 'rgba(244,63,94,0.18)' : 'rgba(245,158,11,0.14)'}
                      stroke={isProhibited ? '#fb7185' : '#fbbf24'}
                      strokeWidth="1"
                      strokeDasharray="2.5 2"
                    >
                      <title>
                        {h.label} ({(h.distanceM / 1000).toFixed(1)} km)
                      </title>
                    </circle>
                  </g>
                );
              })}
          </g>

          {/* Concentric Range Rings & Crosshairs */}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={INNER_RADIUS * 0.38}
            fill="none"
            stroke="rgba(148,163,184,0.18)"
            strokeWidth="0.7"
          />
          <circle
            cx={CENTER}
            cy={CENTER}
            r={INNER_RADIUS * 0.72}
            fill="none"
            stroke="rgba(148,163,184,0.18)"
            strokeWidth="0.7"
            strokeDasharray="2 3"
          />
          <circle
            cx={CENTER}
            cy={CENTER}
            r={INNER_RADIUS}
            fill="none"
            stroke="rgba(56,189,248,0.3)"
            strokeWidth="0.9"
          />
          <line
            x1={CENTER - INNER_RADIUS}
            y1={CENTER}
            x2={CENTER + INNER_RADIUS}
            y2={CENTER}
            stroke="rgba(148,163,184,0.14)"
            strokeWidth="0.6"
          />
          <line
            x1={CENTER}
            y1={CENTER - INNER_RADIUS}
            x2={CENTER}
            y2={CENTER + INNER_RADIUS}
            stroke="rgba(148,163,184,0.14)"
            strokeWidth="0.6"
          />

          {/* Compass Cardinals */}
          <g transform={`rotate(${compassRotation} ${CENTER} ${CENTER})`}>
            {[
              { label: 'N', x: CENTER, y: 12, color: '#38bdf8' },
              { label: 'E', x: SVG_SIZE - 10, y: CENTER + 3, color: '#94a3b8' },
              { label: 'S', x: CENTER, y: SVG_SIZE - 6, color: '#94a3b8' },
              { label: 'W', x: 10, y: CENTER + 3, color: '#94a3b8' },
            ].map((c) => (
              <text
                key={c.label}
                x={c.x}
                y={c.y}
                textAnchor="middle"
                fill={c.color}
                fontSize="8.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight={c.label === 'N' ? '700' : '500'}
              >
                {c.label}
              </text>
            ))}
          </g>

          {/* Candidate Landing Zones (Flat Green Diamonds) */}
          {radarData.landingZones.map(({ lz, pt }) => {
            const lx = CENTER + pt.x;
            const ly = CENTER + pt.y;
            return (
              <rect
                key={lz.label}
                x={lx - 2.3}
                y={ly - 2.3}
                width="4.6"
                height="4.6"
                transform={`rotate(45 ${lx} ${ly})`}
                fill="#34d399"
                stroke="#064e3b"
                strokeWidth="0.7"
              >
                <title>
                  {lz.label} · {lz.suitabilityPct}% suitable ({(pt.distanceM / 1000).toFixed(1)} km)
                </title>
              </rect>
            );
          })}

          {/* Steep Ridge & Peak Terrain Hazards */}
          {radarData.hazards
            .filter((h) => h.kind !== 'restricted-zone')
            .map((h) => {
              const hx = CENTER + h.x;
              const hy = CENTER + h.y;
              const fill = h.kind === 'steep-ridge' ? '#f87171' : '#fbbf24';
              return (
                <polygon
                  key={h.id}
                  points={`${hx},${hy - 3.4} ${hx - 3},${hy + 2.4} ${hx + 3},${hy + 2.4}`}
                  fill={fill}
                  opacity="0.88"
                >
                  <title>
                    {h.label} · {(h.distanceM / 1000).toFixed(1)} km
                  </title>
                </polygon>
              );
            })}

          {/* Breadcrumb Trail */}
          {radarData.trailPolyline && (
            <polyline
              points={radarData.trailPolyline}
              fill="none"
              stroke={vehicle.color}
              strokeWidth="1.2"
              strokeOpacity="0.45"
            />
          )}

          {/* Waypoint Path + Markers */}
          {radarData.waypointPolyline && (
            <polyline
              points={radarData.waypointPolyline}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="1.4"
              strokeDasharray="3 2"
              strokeOpacity="0.92"
              data-testid="pilot-radar-waypoint-path"
            />
          )}
          {radarData.waypoints.map(({ wp, pt }) => {
            const wx = CENTER + pt.x;
            const wy = CENTER + pt.y;
            return (
              <g key={wp.id}>
                <circle
                  cx={wx}
                  cy={wy}
                  r="4.2"
                  fill="#09111e"
                  stroke="#38bdf8"
                  strokeWidth="1.2"
                />
                <text
                  x={wx}
                  y={wy + 2.3}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="6.5"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                >
                  {wp.index}
                </text>
              </g>
            );
          })}

          {/* Nearby Fleet Vehicles */}
          {radarData.vehicles.map(({ vehicle: other, pt, altDiffM }) => {
            const vx = CENTER + pt.x;
            const vy = CENTER + pt.y;
            return (
              <g
                key={other.id}
                role="button"
                tabIndex={0}
                data-testid={`pilot-radar-blip-${other.id}`}
                aria-label={`Inspect ${other.callsign}`}
                onClick={() => {
                  setInspectedLabel(
                    `${other.callsign} ${(pt.distanceM / 1000).toFixed(1)}km ${altDiffM >= 0 ? '+' : ''}${altDiffM}m`,
                  );
                  onSelectTargetVehicle?.(other);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setInspectedLabel(
                      `${other.callsign} ${(pt.distanceM / 1000).toFixed(1)}km ${altDiffM >= 0 ? '+' : ''}${altDiffM}m`,
                    );
                    onSelectTargetVehicle?.(other);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                <circle cx={vx} cy={vy} r={7} fill="transparent" />
                <circle
                  cx={vx}
                  cy={vy}
                  r={pt.clamped ? 2.2 : 3.1}
                  fill={other.color}
                  stroke="#050912"
                  strokeWidth="0.9"
                  opacity={pt.clamped ? 0.65 : 0.96}
                >
                  <title>
                    {other.callsign} ({other.type}) · {(pt.distanceM / 1000).toFixed(1)} km · Δ
                    {altDiffM >= 0 ? '+' : ''}
                    {altDiffM}m
                  </title>
                </circle>
              </g>
            );
          })}

          {/* Multiplayer Remote Pilots */}
          {radarData.remotePlayers.map(({ player, pt }) => {
            const rx = CENTER + pt.x;
            const ry = CENTER + pt.y;
            return (
              <polygon
                key={`mp-${player.pilotId}`}
                points={`${rx},${ry - 4} ${rx + 3.6},${ry} ${rx},${ry + 4} ${rx - 3.6},${ry}`}
                fill={player.color}
                stroke="#ffffff"
                strokeWidth="0.9"
              >
                <title>
                  [MP] {player.callsign} · {(pt.distanceM / 1000).toFixed(1)} km
                </title>
              </polygon>
            );
          })}

          {/* Active Restricted-Zone Interceptor Missiles */}
          {trackingMissiles.map(({ m, dist, x, y }) => (
            <g key={m.id} data-testid="pilot-radar-missile-blip">
              <circle cx={x} cy={y} r="6.5" fill="rgba(244,63,94,0.28)" />
              <polygon
                points={`${x},${y - 4.4} ${x + 4.4},${y} ${x},${y + 4.4} ${x - 4.4},${y}`}
                fill="#fb7185"
                stroke="#ffffff"
                strokeWidth="1"
              >
                <title>
                  INTERCEPTOR {m.id} · {(dist / 1000).toFixed(1)} km · {Math.round(m.speedKnots)} KT
                </title>
              </polygon>
            </g>
          ))}

          {/* Ownship Directional Cone & Chevron */}
          <g transform={`translate(${CENTER}, ${CENTER}) rotate(${chevronRotation})`} pointerEvents="none">
            <path
              d="M 0 0 L -14 -32 A 35 35 0 0 1 14 -32 Z"
              fill={vehicle.color}
              fillOpacity="0.16"
            />
            <polygon
              points="0,-7.5 -4.8,5 0,2.2 4.8,5"
              fill={vehicle.color}
              stroke="#ffffff"
              strokeWidth="0.9"
            />
          </g>
        </svg>
      </div>

      {/* Live Unboxed Metadata Telemetry Summary */}
      <div className="w-full flex items-center justify-between text-[9.5px] font-mono-tabular text-slate-300 px-0.5">
        <span className="inline-flex items-center gap-1">
          <span className="text-slate-400">TRK</span>
          <AnimatedTelemetryNumber value={trafficCount} className="text-sky-300 font-semibold" />
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-400">WP</span>
          <AnimatedTelemetryNumber
            value={radarData.waypoints.length}
            className="text-cyan-300 font-semibold"
          />
        </span>
        <span
          className={`inline-flex items-center gap-0.5 font-semibold ${
            activeBreach
              ? 'text-rose-400 animate-pulse'
              : hazardAlertCount > 0
                ? 'text-amber-300'
                : 'text-emerald-300'
          }`}
          title={
            radarData.nearestHazard
              ? `${radarData.nearestHazard.label} (${(radarData.nearestHazard.distanceM / 1000).toFixed(1)} km)`
              : 'No terrain or airspace hazards within radar sweep'
          }
        >
          {hazardAlertCount > 0 && <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />}
          <span>HAZ</span>
          <AnimatedTelemetryNumber value={hazardAlertCount} />
        </span>
      </div>

      {tcasAlert && (
        <div
          data-testid="pilot-radar-tcas-alert"
          className={`w-full text-center text-[9px] font-mono-tabular font-bold truncate border-t border-white/10 pt-1 ${
            tcasAlert.level === 'TA' ? 'text-amber-300' : 'text-rose-300 animate-pulse'
          }`}
        >
          {tcasAlert.level.replace('_', ' ')} · {tcasAlert.intruderCallsign}
        </div>
      )}

      {inspectedLabel && (
        <div
          data-testid="pilot-radar-inspected"
          className={`w-full text-center text-[9.5px] font-mono-tabular ${palette.text} truncate border-t border-white/10 pt-1`}
        >
          {inspectedLabel}
        </div>
      )}
    </aside>
  );
});
