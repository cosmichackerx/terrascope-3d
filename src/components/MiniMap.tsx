import { memo, useEffect, useRef, useState } from 'react';
import { ChevronDown, Map as MapIcon } from 'lucide-react';
import { formatDistance, proceduralElevationAt } from '../geo/geodesy';
import {
  chooseGraticuleStepDeg,
  computeMiniMapSpanDeg,
  elevationToHypsometricRgb,
  projectLatLngToMiniMap,
  unprojectMiniMapToLatLng,
} from '../geo/miniMapCanvasMath';
import { TERRAIN_FEATURES } from '../geo/terrainFeatures';
import { ROAD_CORRIDORS, WATER_POLYGONS } from '../geo/waterAndRoads';
import type {
  ImageryMode,
  TerrainWaypoint,
  TrackedVehicle,
} from '../geo/types';

export interface MiniMapProps {
  /** Main Cesium camera ground/center latitude in degrees */
  latitude: number;
  /** Main Cesium camera ground/center longitude in degrees */
  longitude: number;
  /** Main camera altitude in meters */
  cameraAltitudeM: number;
  /** Main camera heading in degrees (0 = North) */
  headingDeg: number;
  /** Visible viewport bounds from Cesium camera */
  west: number;
  south: number;
  east: number;
  north: number;
  imageryMode: ImageryMode;
  vehicles?: TrackedVehicle[];
  selectedVehicleId?: string | null;
  waypoints?: TerrainWaypoint[];
  onFlyTo?: (lat: number, lng: number) => void;
}

const CANVAS_W = 204;
const CANVAS_H = 136;
const GRID_COLS = 44;
const GRID_ROWS = 30;

export const MiniMap = memo(function MiniMap({
  latitude,
  longitude,
  cameraAltitudeM,
  headingDeg,
  west,
  south,
  east,
  north,
  imageryMode,
  vehicles = [],
  selectedVehicleId = null,
  waypoints = [],
  onFlyTo,
}: MiniMapProps) {
  const [collapsed, setCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const terrainBufferRef = useRef<HTMLCanvasElement | null>(null);
  const staticLayerBufferRef = useRef<HTMLCanvasElement | null>(null);
  const lastTerrainKeyRef = useRef<string>('');
  const lastStaticLayerKeyRef = useRef<string>('');

  useEffect(() => {
    const onResize = () => {
      const mobileNow = window.innerWidth < 640;
      setIsMobile(mobileNow);
      if (mobileNow) {
        setCollapsed(true);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const spanLatDeg = computeMiniMapSpanDeg(cameraAltitudeM);

  useEffect(() => {
    if (collapsed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(CANVAS_W * dpr);
    const targetH = Math.round(CANVAS_H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    // 1. Update cached procedural hypsometric terrain layer when camera pans or zooms meaningfully
    const quantLat = Math.round(latitude / Math.max(0.002, spanLatDeg * 0.04)) * Math.max(0.002, spanLatDeg * 0.04);
    const quantLng = Math.round(longitude / Math.max(0.002, spanLatDeg * 0.04)) * Math.max(0.002, spanLatDeg * 0.04);
    const quantSpan = Number(spanLatDeg.toFixed(3));
    const terrainKey = `${quantLat.toFixed(4)}|${quantLng.toFixed(4)}|${quantSpan}|${imageryMode}`;

    if (!terrainBufferRef.current) {
      terrainBufferRef.current = document.createElement('canvas');
      terrainBufferRef.current.width = GRID_COLS;
      terrainBufferRef.current.height = GRID_ROWS;
    }

    const tCanvas = terrainBufferRef.current;
    const tCtx = tCanvas.getContext('2d');
    if (tCtx && terrainKey !== lastTerrainKeyRef.current) {
      lastTerrainKeyRef.current = terrainKey;
      const imgData = tCtx.createImageData(GRID_COLS, GRID_ROWS);
      const data = imgData.data;

      for (let row = 0; row < GRID_ROWS; row++) {
        for (let col = 0; col < GRID_COLS; col++) {
          const px = ((col + 0.5) / GRID_COLS) * CANVAS_W;
          const py = ((row + 0.5) / GRID_ROWS) * CANVAS_H;
          const pt = unprojectMiniMapToLatLng(
            px,
            py,
            latitude,
            longitude,
            spanLatDeg,
            CANVAS_W,
            CANVAS_H,
          );
          const elev = proceduralElevationAt(pt.lat, pt.lng);
          const [r, g, b] = elevationToHypsometricRgb(elev, imageryMode);
          const idx = (row * GRID_COLS + col) * 4;
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          data[idx + 3] = 255;
        }
      }
      tCtx.putImageData(imgData, 0, 0);
    }

    // 1.5 Static backdrop layer cache (terrain + vignette + water + roads + graticule + viewport + landmarks + waypoints)
    const wpSig =
      waypoints.length === 0
        ? '0'
        : `${waypoints.length}:${waypoints[0].lat.toFixed(3)},${waypoints[0].lng.toFixed(3)}:${waypoints[waypoints.length - 1].lat.toFixed(3)},${waypoints[waypoints.length - 1].lng.toFixed(3)}`;
    const staticKey = `${latitude.toFixed(4)}|${longitude.toFixed(4)}|${quantSpan}|${imageryMode}|${west.toFixed(3)}|${south.toFixed(3)}|${east.toFixed(3)}|${north.toFixed(3)}|${dpr}|${wpSig}`;

    if (!staticLayerBufferRef.current) {
      staticLayerBufferRef.current = document.createElement('canvas');
    }
    const staticCanvas = staticLayerBufferRef.current;
    if (staticCanvas.width !== targetW || staticCanvas.height !== targetH) {
      staticCanvas.width = targetW;
      staticCanvas.height = targetH;
      lastStaticLayerKeyRef.current = '';
    }

    if (staticKey !== lastStaticLayerKeyRef.current) {
      lastStaticLayerKeyRef.current = staticKey;
      const sCtx = staticCanvas.getContext('2d');
      if (sCtx) {
        sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        sCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
        sCtx.imageSmoothingEnabled = true;
        sCtx.drawImage(tCanvas, 0, 0, CANVAS_W, CANVAS_H);

        // Subtle dark vignette for crisp HUD vector contrast
        const vig = sCtx.createRadialGradient(
          CANVAS_W * 0.5,
          CANVAS_H * 0.5,
          CANVAS_H * 0.25,
          CANVAS_W * 0.5,
          CANVAS_H * 0.5,
          CANVAS_W * 0.72,
        );
        vig.addColorStop(0, 'rgba(6, 11, 20, 0.08)');
        vig.addColorStop(1, 'rgba(4, 8, 16, 0.44)');
        sCtx.fillStyle = vig;
        sCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // 2. Water polygons (lakes / reservoirs / bays)
        for (const water of WATER_POLYGONS) {
          let anyInside = false;
          const pts = water.polygon.map(([lng, lat]) => {
            const p = projectLatLngToMiniMap(
              lat,
              lng,
              latitude,
              longitude,
              spanLatDeg,
              CANVAS_W,
              CANVAS_H,
            );
            if (p.inside) anyInside = true;
            return p;
          });
          if (!anyInside || pts.length < 3) continue;
          sCtx.beginPath();
          sCtx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) {
            sCtx.lineTo(pts[i].x, pts[i].y);
          }
          sCtx.closePath();
          sCtx.fillStyle = 'rgba(14, 116, 174, 0.58)';
          sCtx.fill();
          sCtx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
          sCtx.lineWidth = 1;
          sCtx.stroke();
        }

        // 3. Road corridors
        sCtx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
        sCtx.lineWidth = 1;
        for (const road of ROAD_CORRIDORS) {
          let anyInside = false;
          const pts = (road.loop ? [...road.points, road.points[0]] : road.points).map(
            ([lng, lat]) => {
              const p = projectLatLngToMiniMap(
                lat,
                lng,
                latitude,
                longitude,
                spanLatDeg,
                CANVAS_W,
                CANVAS_H,
              );
              if (p.inside) anyInside = true;
              return p;
            },
          );
          if (!anyInside || pts.length < 2) continue;
          sCtx.beginPath();
          sCtx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) {
            sCtx.lineTo(pts[i].x, pts[i].y);
          }
          sCtx.stroke();
        }

        // 4. Lat / Lng Coordinate Graticule Gridlines
        const stepDeg = chooseGraticuleStepDeg(spanLatDeg);
        const cosLat = Math.max(0.25, Math.cos((latitude * Math.PI) / 180));
        const spanLngDeg = (spanLatDeg * (CANVAS_W / CANVAS_H)) / cosLat;

        const minLat = latitude - spanLatDeg * 0.52;
        const maxLat = latitude + spanLatDeg * 0.52;
        const minLng = longitude - spanLngDeg * 0.52;
        const maxLng = longitude + spanLngDeg * 0.52;

        sCtx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
        sCtx.lineWidth = 0.65;
        sCtx.fillStyle = 'rgba(148, 163, 184, 0.72)';
        sCtx.font = '500 8px "JetBrains Mono", monospace';

        const firstLat = Math.ceil(minLat / stepDeg) * stepDeg;
        let lastLatLabelY = -100;
        for (let gLat = firstLat; gLat <= maxLat; gLat += stepDeg) {
          const p = projectLatLngToMiniMap(
            gLat,
            longitude,
            latitude,
            longitude,
            spanLatDeg,
            CANVAS_W,
            CANVAS_H,
          );
          sCtx.beginPath();
          sCtx.moveTo(0, p.y);
          sCtx.lineTo(CANVAS_W, p.y);
          sCtx.stroke();
          if (p.y > 18 && p.y < CANVAS_H - 10 && Math.abs(p.y - lastLatLabelY) >= 22) {
            lastLatLabelY = p.y;
            sCtx.fillText(
              `${Math.abs(gLat).toFixed(stepDeg < 0.1 ? 2 : 1)}°${gLat >= 0 ? 'N' : 'S'}`,
              4,
              p.y - 2,
            );
          }
        }

        const firstLng = Math.ceil(minLng / stepDeg) * stepDeg;
        let lastLngLabelX = -100;
        for (let gLng = firstLng; gLng <= maxLng; gLng += stepDeg) {
          const p = projectLatLngToMiniMap(
            latitude,
            gLng,
            latitude,
            longitude,
            spanLatDeg,
            CANVAS_W,
            CANVAS_H,
          );
          sCtx.beginPath();
          sCtx.moveTo(p.x, 0);
          sCtx.lineTo(p.x, CANVAS_H);
          sCtx.stroke();
          if (p.x > 34 && p.x < CANVAS_W - 44 && p.x - lastLngLabelX >= 42) {
            lastLngLabelX = p.x;
            sCtx.fillText(
              `${Math.abs(gLng).toFixed(stepDeg < 0.1 ? 2 : 1)}°${gLng >= 0 ? 'E' : 'W'}`,
              p.x + 2,
              10,
            );
          }
        }

        // 5. Camera Viewport Footprint Box (from main Cesium camera view rectangle)
        if (
          Number.isFinite(west) &&
          Number.isFinite(east) &&
          Number.isFinite(south) &&
          Number.isFinite(north) &&
          east > west &&
          north > south
        ) {
          const nw = projectLatLngToMiniMap(
            north,
            west,
            latitude,
            longitude,
            spanLatDeg,
            CANVAS_W,
            CANVAS_H,
          );
          const se = projectLatLngToMiniMap(
            south,
            east,
            latitude,
            longitude,
            spanLatDeg,
            CANVAS_W,
            CANVAS_H,
          );
          const boxW = Math.max(8, Math.min(CANVAS_W - 8, se.x - nw.x));
          const boxH = Math.max(8, Math.min(CANVAS_H - 8, se.y - nw.y));
          const boxX = Math.max(4, Math.min(CANVAS_W - boxW - 4, nw.x));
          const boxY = Math.max(4, Math.min(CANVAS_H - boxH - 4, nw.y));
          sCtx.save();
          sCtx.setLineDash([3, 3]);
          sCtx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
          sCtx.lineWidth = 1;
          sCtx.strokeRect(boxX, boxY, boxW, boxH);
          sCtx.restore();
        }

        // 6. Nearby Terrain Peaks & Landmarks
        for (const feat of TERRAIN_FEATURES) {
          const p = projectLatLngToMiniMap(
            feat.lat,
            feat.lng,
            latitude,
            longitude,
            spanLatDeg,
            CANVAS_W,
            CANVAS_H,
          );
          if (!p.inside) continue;
          if (feat.category === 'peak') {
            sCtx.fillStyle = '#fbbf24';
            sCtx.beginPath();
            sCtx.moveTo(p.x, p.y - 3);
            sCtx.lineTo(p.x + 2.8, p.y + 2);
            sCtx.lineTo(p.x - 2.8, p.y + 2);
            sCtx.closePath();
            sCtx.fill();
          } else {
            sCtx.fillStyle =
              feat.category === 'city' ? 'rgba(226,232,240,0.85)' : 'rgba(56,189,248,0.85)';
            sCtx.beginPath();
            sCtx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
            sCtx.fill();
          }
        }

        // 7. Temporary Waypoints & Active Path
        if (waypoints.length > 0) {
          sCtx.save();
          sCtx.setLineDash([3, 2]);
          sCtx.strokeStyle = '#38bdf8';
          sCtx.lineWidth = 1.3;
          sCtx.beginPath();
          waypoints.forEach((wp, idx) => {
            const p = projectLatLngToMiniMap(
              wp.lat,
              wp.lng,
              latitude,
              longitude,
              spanLatDeg,
              CANVAS_W,
              CANVAS_H,
            );
            if (idx === 0) sCtx.moveTo(p.x, p.y);
            else sCtx.lineTo(p.x, p.y);
          });
          sCtx.stroke();
          sCtx.restore();

          for (const wp of waypoints) {
            const p = projectLatLngToMiniMap(
              wp.lat,
              wp.lng,
              latitude,
              longitude,
              spanLatDeg,
              CANVAS_W,
              CANVAS_H,
            );
            if (!p.inside) continue;
            sCtx.fillStyle = '#38bdf8';
            sCtx.beginPath();
            sCtx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
            sCtx.fill();
            sCtx.strokeStyle = '#07111e';
            sCtx.lineWidth = 1;
            sCtx.stroke();
          }
        }
      }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.drawImage(staticCanvas, 0, 0, CANVAS_W, CANVAS_H);

    // Dynamic foreground layers: vehicles + camera FOV cone (static layers are cached in staticLayerBufferRef)

    // 8. Live Fleet Vehicle Dots
    for (const v of vehicles) {
      const p = projectLatLngToMiniMap(
        v.lat,
        v.lng,
        latitude,
        longitude,
        spanLatDeg,
        CANVAS_W,
        CANVAS_H,
      );
      if (!p.inside) continue;
      const isSelected = v.id === selectedVehicleId;
      ctx.fillStyle = v.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isSelected ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();
      if (isSelected) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // 9. Synced Main Camera Position Reticle & Heading Cone at Center
    const cx = CANVAS_W * 0.5;
    const cy = CANVAS_H * 0.5;
    const hRad = ((headingDeg - 90) * Math.PI) / 180;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(hRad);
    const fovGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
    fovGrad.addColorStop(0, 'rgba(56, 189, 248, 0.36)');
    fovGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = fovGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 30, -0.42, 0.42);
    ctx.closePath();
    ctx.fill();

    // Directional camera arrow
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-4, -4);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.stroke();
  }, [
    collapsed,
    latitude,
    longitude,
    cameraAltitudeM,
    headingDeg,
    west,
    south,
    east,
    north,
    imageryMode,
    spanLatDeg,
    vehicles,
    selectedVehicleId,
    waypoints,
  ]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onFlyTo) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const target = unprojectMiniMapToLatLng(
      x,
      y,
      latitude,
      longitude,
      spanLatDeg,
      rect.width || CANVAS_W,
      rect.height || CANVAS_H,
    );
    onFlyTo(target.lat, target.lng);
  };

  if (collapsed) {
    return (
      <div
        data-testid="globe-minimap"
        data-collapsed="true"
        className="pointer-events-auto"
      >
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          data-testid="minimap-toggle-btn"
          aria-label="Open 2D camera MiniMap"
          className="hud-btn hud-glass inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl !border-sky-400/30 text-[11px] font-medium text-slate-200 hover:text-white cursor-pointer"
        >
          <MapIcon className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
          <span>MiniMap</span>
        </button>
      </div>
    );
  }

  const latDir = latitude >= 0 ? 'N' : 'S';
  const lngDir = longitude >= 0 ? 'E' : 'W';

  return (
    <section
      aria-label="2D Top-Down Camera MiniMap"
      data-testid="globe-minimap"
      data-collapsed="false"
      className={`pointer-events-auto w-[204px] rounded-xl hud-glass-elevated !border-sky-400/28 overflow-hidden select-none ${
        isMobile ? 'fixed right-3 bottom-[226px] z-20' : ''
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-white/10 text-[10px]">
        <div className="flex items-center gap-1.5 font-medium text-slate-200">
          <MapIcon className="w-3 h-3 text-sky-400" aria-hidden="true" />
          <span>2D MiniMap</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-mono-tabular text-sky-300">
            {formatDistance(cameraAltitudeM)}
          </span>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            data-testid="minimap-toggle-btn"
            aria-label="Minimize 2D MiniMap"
            className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Top-Down 2D Canvas */}
      <div className="relative">
        <canvas
          ref={canvasRef}
          data-testid="minimap-canvas"
          onClick={handleCanvasClick}
          style={{ width: `${CANVAS_W}px`, height: `${CANVAS_H}px` }}
          className="block cursor-crosshair"
          title="Click anywhere on the 2D MiniMap to fly the 3D camera there"
        />
        <div className="pointer-events-none absolute right-1.5 top-1 text-[9px] font-mono-tabular font-semibold text-sky-300/90 bg-[#070d16]/75 px-1 rounded">
          N ↑
        </div>
      </div>

      {/* Live Synced Lat / Lng Footer */}
      <div
        data-testid="minimap-coords"
        className="flex items-center justify-between px-2.5 py-1 border-t border-white/10 text-[10px] font-mono-tabular text-slate-300 bg-[#070c14]/70"
      >
        <span>
          {Math.abs(latitude).toFixed(3)}°{latDir}
        </span>
        <span>
          {Math.abs(longitude).toFixed(3)}°{lngDir}
        </span>
      </div>
    </section>
  );
});
