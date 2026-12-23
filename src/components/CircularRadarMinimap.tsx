import { memo, useMemo, useState } from 'react';
import { Compass, Radar } from 'lucide-react';
import { projectRelativeToVehicle } from '../geo/minimapMath';
import { TERRAIN_FEATURES } from '../geo/terrainFeatures';
import type {
  CameraTelemetry,
  RemotePlayerState,
  TerrainWaypoint,
  TrackedVehicle,
} from '../geo/types';

interface CircularRadarMinimapProps {
  selectedVehicle: TrackedVehicle | null;
  vehicles: TrackedVehicle[];
  remotePlayers?: RemotePlayerState[];
  waypoints: TerrainWaypoint[];
  telemetry: CameraTelemetry;
  onSelectVehicle?: (vehicle: TrackedVehicle) => void;
  onSelectRemotePlayer?: (player: RemotePlayerState) => void;
}

const RANGE_PRESETS_M = [12_000, 28_000, 65_000];
const RADAR_SIZE = 166;
const CENTER = RADAR_SIZE / 2;
const INNER_RADIUS = 66;

export const CircularRadarMinimap = memo(function CircularRadarMinimap({
  selectedVehicle,
  vehicles,
  remotePlayers = [],
  waypoints,
  telemetry,
  onSelectVehicle,
  onSelectRemotePlayer,
}: CircularRadarMinimapProps) {
  const [rangeIdx, setRangeIdx] = useState(0);
  const [northUp, setNorthUp] = useState(true);
  const [collapsed, setCollapsed] = useState(false);

  const rangeMeters = RANGE_PRESETS_M[rangeIdx];
  const originLat = selectedVehicle?.lat ?? telemetry.lat;
  const originLng = selectedVehicle?.lng ?? telemetry.lng;
  const originHeading = selectedVehicle?.headingDeg ?? telemetry.headingDeg;
  const accentColor = selectedVehicle?.color ?? '#38bdf8';

  const projectedVehicles = useMemo(() => {
    return vehicles
      .filter((v) => v.id !== selectedVehicle?.id)
      .map((v) => ({
        vehicle: v,
        pt: projectRelativeToVehicle(
          originLat,
          originLng,
          v.lat,
          v.lng,
          rangeMeters,
          INNER_RADIUS,
          northUp,
          originHeading,
        ),
      }))
      .filter((item) => item.pt.distanceM <= rangeMeters * 1.45);
  }, [vehicles, selectedVehicle?.id, originLat, originLng, rangeMeters, northUp, originHeading]);

  const projectedRemotePlayers = useMemo(() => {
    return remotePlayers.map((rp) => ({
      player: rp,
      pt: projectRelativeToVehicle(
        originLat,
        originLng,
        rp.lat,
        rp.lng,
        rangeMeters,
        INNER_RADIUS,
        northUp,
        originHeading,
      ),
    }));
  }, [remotePlayers, originLat, originLng, rangeMeters, northUp, originHeading]);

  const qFeatLat = Math.round(originLat * 500) / 500;
  const qFeatLng = Math.round(originLng * 500) / 500;
  const projectedFeatures = useMemo(() => {
    return TERRAIN_FEATURES.map((f) => ({
      feature: f,
      pt: projectRelativeToVehicle(
        qFeatLat,
        qFeatLng,
        f.lat,
        f.lng,
        rangeMeters,
        INNER_RADIUS,
        northUp,
        originHeading,
      ),
    }))
      .filter((item) => !item.pt.clamped)
      .slice(0, 12);
  }, [qFeatLat, qFeatLng, rangeMeters, northUp, originHeading]);

  const projectedWaypoints = useMemo(() => {
    return waypoints.map((wp) => ({
      wp,
      pt: projectRelativeToVehicle(
        originLat,
        originLng,
        wp.lat,
        wp.lng,
        rangeMeters,
        INNER_RADIUS,
        northUp,
        originHeading,
      ),
    }));
  }, [waypoints, originLat, originLng, rangeMeters, northUp, originHeading]);

  const projectedTrail = useMemo(() => {
    if (!selectedVehicle || selectedVehicle.trail.length < 2) return '';
    const coords = selectedVehicle.trail.slice(-16).map(([lng, lat]) => {
      const p = projectRelativeToVehicle(
        originLat,
        originLng,
        lat,
        lng,
        rangeMeters,
        INNER_RADIUS,
        northUp,
        originHeading,
      );
      return `${(CENTER + p.x).toFixed(1)},${(CENTER + p.y).toFixed(1)}`;
    });
    coords.push(`${CENTER},${CENTER}`);
    return coords.join(' ');
  }, [selectedVehicle, originLat, originLng, rangeMeters, northUp, originHeading]);

  const cameraDot = useMemo(() => {
    return projectRelativeToVehicle(
      originLat,
      originLng,
      telemetry.lat,
      telemetry.lng,
      rangeMeters,
      INNER_RADIUS,
      northUp,
      originHeading,
    );
  }, [originLat, originLng, telemetry.lat, telemetry.lng, rangeMeters, northUp, originHeading]);

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        data-testid="minimap-expand-btn"
        className="hud-btn hud-glass px-2.5 py-1.5 rounded-full !border-sky-400/30 text-[11px] text-slate-200 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
      >
        <Radar className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
        <span>Radar</span>
      </button>
    );
  }

  const compassRotation = northUp ? 0 : -originHeading;
  const chevronRotation = northUp ? originHeading : 0;

  // Build SVG polyline points connecting tracked vehicle (center) -> WP1 -> WP2 -> ...
  const waypointPolyline =
    projectedWaypoints.length > 0
      ? [
          `${CENTER},${CENTER}`,
          ...projectedWaypoints.map(
            ({ pt }) => `${(CENTER + pt.x).toFixed(1)},${(CENTER + pt.y).toFixed(1)}`,
          ),
        ].join(' ')
      : '';

  return (
    <section
      aria-label="Circular Vehicle Radar Minimap"
      data-testid="circular-radar-minimap"
      data-range-m={rangeMeters}
      data-orientation={northUp ? 'north-up' : 'heading-up'}
      className="flex flex-col items-center gap-1.5 select-none"
    >
      {/* Circular Translucent Radar Dial */}
      <div className="relative w-[144px] h-[144px] sm:w-[166px] sm:h-[166px] rounded-full bg-[#07101d]/92 border border-sky-400/30 shadow-[0_10px_28px_rgba(0,0,0,0.62)] overflow-hidden">
        {/* Inner Specular Rim Ring */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[3px] rounded-full border border-white/10"
        />

        <svg
          viewBox={`0 0 ${RADAR_SIZE} ${RADAR_SIZE}`}
          className="w-full h-full block"
          role="img"
          aria-label={`Radar minimap centered on ${selectedVehicle?.callsign ?? 'camera'}, range ${rangeMeters / 1000} km`}
        >
          <defs>
            <radialGradient id="radarTranslucentBg" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#0f2544" stopOpacity="0.45" />
              <stop offset="68%" stopColor="#091526" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#040914" stopOpacity="0.58" />
            </radialGradient>
            <linearGradient id="radarSweepGrad" x1="50%" y1="0%" x2="100%" y2="50%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
            </linearGradient>
            <clipPath id="radarDiscClip">
              <circle cx={CENTER} cy={CENTER} r={INNER_RADIUS + 10} />
            </clipPath>
          </defs>

          <circle cx={CENTER} cy={CENTER} r={CENTER} fill="url(#radarTranslucentBg)" />

          {/* GPU-Composited Subtle Translucent Radar Sweep Sector */}
          <g clipPath="url(#radarDiscClip)">
            <g className="animate-radar-sweep">
              <path
                d={`M ${CENTER} ${CENTER} L ${CENTER} ${CENTER - INNER_RADIUS - 6} A ${INNER_RADIUS + 6} ${INNER_RADIUS + 6} 0 0 1 ${CENTER + (INNER_RADIUS + 6) * 0.72} ${CENTER - (INNER_RADIUS + 6) * 0.69} Z`}
                fill="url(#radarSweepGrad)"
              />
            </g>
          </g>

          {/* Concentric Distance Rings & Crosshairs */}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={INNER_RADIUS * 0.34}
            fill="none"
            stroke="rgba(148,163,184,0.18)"
            strokeWidth="0.7"
          />
          <circle
            cx={CENTER}
            cy={CENTER}
            r={INNER_RADIUS * 0.67}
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
            stroke="rgba(56,189,248,0.28)"
            strokeWidth="0.85"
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

          {/* Rotating Cardinal Compass Markers (N / E / S / W) */}
          <g transform={`rotate(${compassRotation} ${CENTER} ${CENTER})`}>
            {[
              { label: 'N', x: CENTER, y: 12, color: '#38bdf8' },
              { label: 'E', x: RADAR_SIZE - 10, y: CENTER + 3, color: '#94a3b8' },
              { label: 'S', x: CENTER, y: RADAR_SIZE - 6, color: '#94a3b8' },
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

          {/* Surrounding Terrain Peaks & Landmarks */}
          {projectedFeatures.map(({ feature, pt }) => {
            const fx = CENTER + pt.x;
            const fy = CENTER + pt.y;
            if (feature.category === 'peak') {
              return (
                <polygon
                  key={feature.id}
                  points={`${fx},${fy - 3} ${fx - 2.6},${fy + 2.2} ${fx + 2.6},${fy + 2.2}`}
                  fill="#fbbf24"
                  opacity="0.72"
                >
                  <title>{feature.name}</title>
                </polygon>
              );
            }
            return (
              <circle
                key={feature.id}
                cx={fx}
                cy={fy}
                r={feature.category === 'city' ? 2.1 : 1.5}
                fill={feature.category === 'city' ? '#e2e8f0' : '#7dd3fc'}
                opacity="0.58"
              >
                <title>{feature.name}</title>
              </circle>
            );
          })}

          {/* Selected Vehicle Recent Breadcrumb Trail */}
          {projectedTrail && (
            <polyline
              points={projectedTrail}
              fill="none"
              stroke={accentColor}
              strokeWidth="1.2"
              strokeOpacity="0.45"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Temporary Waypoints & Active Path-Line */}
          {waypointPolyline && (
            <polyline
              points={waypointPolyline}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="1.5"
              strokeDasharray="3 2.5"
              strokeOpacity="0.92"
              data-testid="minimap-waypoint-path"
            />
          )}
          {projectedWaypoints.map(({ wp, pt }) => {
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
                  y={wy + 2.4}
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
          {projectedVehicles.map(({ vehicle: v, pt }) => {
            const vx = CENTER + pt.x;
            const vy = CENTER + pt.y;
            return (
              <g
                key={v.id}
                onClick={() => onSelectVehicle?.(v)}
                className="cursor-pointer"
              >
                <circle
                  cx={vx}
                  cy={vy}
                  r={pt.clamped ? 2.1 : 2.9}
                  fill={v.color}
                  stroke="#08101c"
                  strokeWidth="0.9"
                  opacity={pt.clamped ? 0.62 : 0.95}
                >
                  <title>
                    {v.callsign} ({v.name}) · {(pt.distanceM / 1000).toFixed(1)} km
                  </title>
                </circle>
              </g>
            );
          })}

          {/* Multiplayer Session Remote Pilots */}
          {projectedRemotePlayers.map(({ player: rp, pt }) => {
            const rx = CENTER + pt.x;
            const ry = CENTER + pt.y;
            return (
              <g
                key={`mp-blip-${rp.pilotId}`}
                onClick={() => onSelectRemotePlayer?.(rp)}
                className="cursor-pointer"
              >
                <polygon
                  points={`${rx},${ry - 4} ${rx + 3.6},${ry} ${rx},${ry + 4} ${rx - 3.6},${ry}`}
                  fill={rp.color}
                  stroke="#ffffff"
                  strokeWidth="0.9"
                >
                  <title>
                    [MP] {rp.callsign} ({rp.vehicleType}) · {(pt.distanceM / 1000).toFixed(1)} km
                  </title>
                </polygon>
              </g>
            );
          })}

          {/* Camera Reticle Indicator (when camera pans away from tracked vehicle) */}
          {selectedVehicle && cameraDot.distanceM > 300 && (
            <rect
              x={CENTER + cameraDot.x - 2.5}
              y={CENTER + cameraDot.y - 2.5}
              width="5"
              height="5"
              fill="none"
              stroke="#ffffff"
              strokeWidth="0.9"
              opacity="0.7"
            >
              <title>Current Camera Position</title>
            </rect>
          )}

          {/* Selected Vehicle Center Heading Cone & Directional Chevron */}
          <g transform={`translate(${CENTER}, ${CENTER}) rotate(${chevronRotation})`}>
            <path
              d="M 0 0 L -15 -34 A 37 37 0 0 1 15 -34 Z"
              fill={accentColor}
              fillOpacity="0.16"
            />
            <polygon
              points="0,-7.5 -5,5.5 0,2.6 5,5.5"
              fill={accentColor}
              stroke="#ffffff"
              strokeWidth="0.9"
            />
          </g>
        </svg>

        {/* Bottom Translucent Readout Pill inside Rim */}
        <div className="pointer-events-none absolute bottom-2.5 inset-x-0 flex justify-center">
          <span className="px-2 py-0.5 rounded-full bg-[#060c16]/80 border border-white/10 text-[9.5px] font-mono-tabular text-slate-200 tracking-tight">
            {selectedVehicle?.callsign ?? 'CAM'} · {Math.round(rangeMeters / 1000)}km
          </span>
        </div>
      </div>

      {/* Compact Controls Strip under Circular Radar */}
      <div className="flex items-center gap-1 hud-glass rounded-full px-2.5 py-0.5 text-[10px] font-mono-tabular text-slate-300">
        <button
          type="button"
          onClick={() => setRangeIdx((i) => (i + 1) % RANGE_PRESETS_M.length)}
          data-testid="minimap-range-btn"
          className="hover:text-sky-300 cursor-pointer px-1"
          title="Cycle radar range (12 km / 28 km / 65 km)"
        >
          {Math.round(rangeMeters / 1000)}km
        </button>
        <span className="text-slate-600" aria-hidden="true">
          ·
        </span>
        <button
          type="button"
          onClick={() => setNorthUp((n) => !n)}
          data-testid="minimap-orient-btn"
          className="inline-flex items-center gap-0.5 hover:text-sky-300 cursor-pointer px-1"
          title="Toggle North-Up or Heading-Up radar orientation"
        >
          <Compass className="w-2.5 h-2.5 text-sky-400" aria-hidden="true" />
          <span>{northUp ? 'N-UP' : 'HDG'}</span>
        </button>
        <span className="text-slate-600" aria-hidden="true">
          ·
        </span>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label="Hide radar minimap"
          className="hover:text-white cursor-pointer px-1"
        >
          Hide
        </button>
      </div>
    </section>
  );
});
