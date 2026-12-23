import * as Cesium from 'cesium';
import { renderNightLightsTileCanvas } from './imageryFilters';
import { proceduralElevationAt } from './geodesy';
import {
  applyImageryTileSeamFeather,
  TERRAIN_HEIGHTMAP_SIZE,
  type TileEdgeLumaStats,
  upscaleParentHeightmapSubquadrant,
} from './terrainBlending';
import {
  computeNearbyTileRing,
  terrainWorkerPool,
} from './terrainWorkerPool';
import {
  fetchTileWithCache,
  getCachedTileBlob,
  getCachedTileBlobSync,
  getImageryTileUrl,
  getReferenceLabelsUrl,
  getTerrariumDemUrl,
  renderProceduralImageryCanvas,
} from './tileCache';
import type { ImageryMode } from './types';

function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

async function decodeTileDrawable(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      // Fallback to HTMLImageElement decoding below
    }
  }
  return blobToImage(blob);
}

let sharedEmptyOverlayCanvas: HTMLCanvasElement | null = null;
function getEmptyOverlayCanvas(): HTMLCanvasElement {
  if (!sharedEmptyOverlayCanvas) {
    sharedEmptyOverlayCanvas = document.createElement('canvas');
    sharedEmptyOverlayCanvas.width = 1;
    sharedEmptyOverlayCanvas.height = 1;
  }
  return sharedEmptyOverlayCanvas;
}

async function renderUpscaledAncestorBlob(
  blob: Blob,
  x: number,
  y: number,
  px: number,
  py: number,
  scale: number,
): Promise<HTMLCanvasElement | null> {
  let drawable: ImageBitmap | HTMLImageElement | null = null;
  try {
    drawable = await decodeTileDrawable(blob);
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const subX = x - px * scale;
    const subY = y - py * scale;
    const srcW =
      drawable instanceof HTMLImageElement ? drawable.naturalWidth || 256 : drawable.width || 256;
    const srcH =
      drawable instanceof HTMLImageElement ? drawable.naturalHeight || 256 : drawable.height || 256;
    const srcSizeX = srcW / scale;
    const srcSizeY = srcH / scale;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (typeof ctx.filter === 'string' && scale >= 2) {
      ctx.filter = 'contrast(1.05) saturate(1.03)';
    }
    ctx.drawImage(
      drawable,
      subX * srcSizeX,
      subY * srcSizeY,
      srcSizeX,
      srcSizeY,
      0,
      0,
      256,
      256,
    );
    if (typeof ctx.filter === 'string') {
      ctx.filter = 'none';
    }
    return canvas;
  } catch {
    return null;
  } finally {
    if (drawable && typeof ImageBitmap !== 'undefined' && drawable instanceof ImageBitmap) {
      drawable.close();
    }
  }
}

const MAX_TILE_EDGE_STATS = 360;
const tileEdgeStatsCache = new Map<string, TileEdgeLumaStats>();

function recordTileEdgeStats(key: string, stats: TileEdgeLumaStats): void {
  if (tileEdgeStatsCache.has(key)) {
    tileEdgeStatsCache.delete(key);
  } else if (tileEdgeStatsCache.size >= MAX_TILE_EDGE_STATS) {
    const oldest = tileEdgeStatsCache.keys().next().value;
    if (oldest) tileEdgeStatsCache.delete(oldest);
  }
  tileEdgeStatsCache.set(key, stats);
}

function getNeighborTargetRgb(
  mode: ImageryMode,
  level: number,
  x: number,
  y: number,
): { meanR: number; meanG: number; meanB: number } | null {
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;
  const offsets: Array<[number, number]> = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [dx, dy] of offsets) {
    const hit = tileEdgeStatsCache.get(`${mode}:${level}/${x + dx}/${y + dy}`);
    if (hit) {
      sumR += hit.meanR;
      sumG += hit.meanG;
      sumB += hit.meanB;
      count += 1;
    }
  }
  if (count === 0) return null;
  return { meanR: sumR / count, meanG: sumG / count, meanB: sumB / count };
}

let scratchStatsCanvas: HTMLCanvasElement | null = null;
let scratchStatsCtx: CanvasRenderingContext2D | null = null;

function getScratchStatsContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!scratchStatsCanvas) {
    scratchStatsCanvas = document.createElement('canvas');
    scratchStatsCanvas.width = 256;
    scratchStatsCanvas.height = 256;
    scratchStatsCtx = scratchStatsCanvas.getContext('2d', { willReadFrequently: true });
  }
  return scratchStatsCtx;
}

function sampleFourEdgeStats(ctx: CanvasRenderingContext2D, step = 6): TileEdgeLumaStats {
  const top = ctx.getImageData(0, 0, 256, 1).data;
  const bot = ctx.getImageData(0, 255, 256, 1).data;
  const left = ctx.getImageData(0, 1, 1, 254).data;
  const right = ctx.getImageData(255, 1, 1, 254).data;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;
  for (let x = 0; x < 256; x += step) {
    const i = x * 4;
    if (top[i + 3] >= 200) {
      sumR += top[i];
      sumG += top[i + 1];
      sumB += top[i + 2];
      count += 1;
    }
    if (bot[i + 3] >= 200) {
      sumR += bot[i];
      sumG += bot[i + 1];
      sumB += bot[i + 2];
      count += 1;
    }
  }
  for (let y = 0; y < 254; y += step) {
    const i = y * 4;
    if (left[i + 3] >= 200) {
      sumR += left[i];
      sumG += left[i + 1];
      sumB += left[i + 2];
      count += 1;
    }
    if (right[i + 3] >= 200) {
      sumR += right[i];
      sumG += right[i + 1];
      sumB += right[i + 2];
      count += 1;
    }
  }
  if (count === 0) return { meanR: 128, meanG: 128, meanB: 128, meanLuma: 128 };
  const meanR = sumR / count;
  const meanG = sumG / count;
  const meanB = sumB / count;
  return {
    meanR,
    meanG,
    meanB,
    meanLuma: 0.299 * meanR + 0.587 * meanG + 0.114 * meanB,
  };
}

/**
 * Harmonizes satellite imagery tile border luminance toward neighboring cached tiles
 * to reduce visible rectangular mosaic seams while keeping non-seamed tiles as zero-copy ImageBitmaps.
 */
function harmonizeSatelliteTileDrawable(
  drawable: ImageBitmap | HTMLImageElement,
  mode: ImageryMode,
  level: number,
  x: number,
  y: number,
): ImageBitmap | HTMLImageElement | HTMLCanvasElement {
  if (mode !== 'satellite' || level < 7) return drawable;
  try {
    const statsCtx = getScratchStatsContext();
    if (!statsCtx) return drawable;
    statsCtx.drawImage(drawable, 0, 0, 256, 256);
    // Read only 4x1px outer border strips (1,024 px vs 65,536 px full readback!)
    const ownStats = sampleFourEdgeStats(statsCtx, 6);
    const neighborMean = getNeighborTargetRgb(mode, level, x, y);
    recordTileEdgeStats(`${mode}:${level}/${x}/${y}`, ownStats);

    if (!neighborMean) {
      // Zero-copy GPU-accelerated ImageBitmap fast path
      return drawable;
    }

    const maxDelta = Math.max(
      Math.abs(neighborMean.meanR - ownStats.meanR),
      Math.abs(neighborMean.meanG - ownStats.meanG),
      Math.abs(neighborMean.meanB - ownStats.meanB),
    );
    if (maxDelta < 4) {
      return drawable;
    }

    const imgData = statsCtx.getImageData(0, 0, 256, 256);
    applyImageryTileSeamFeather(imgData.data, 256, 256, neighborMean, 12, 0.36, ownStats);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = 256;
    outCanvas.height = 256;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return drawable;
    outCtx.putImageData(imgData, 0, 0);
    if (typeof ImageBitmap !== 'undefined' && drawable instanceof ImageBitmap) {
      drawable.close();
    }
    return outCanvas;
  } catch {
    return drawable;
  }
}

async function tryUpscaleCachedAncestor(
  mode: ImageryMode,
  x: number,
  y: number,
  level: number,
): Promise<HTMLCanvasElement | null> {
  const maxDz = Math.min(4, level);
  // Fast RAM LRU check first to avoid 7 sequential async Cache API awaits
  for (let dz = 1; dz <= maxDz; dz++) {
    const pz = level - dz;
    const scale = 1 << dz;
    const px = Math.floor(x / scale);
    const py = Math.floor(y / scale);
    const parentUrl = getImageryTileUrl(mode, pz, px, py);
    const syncBlob = getCachedTileBlobSync(parentUrl);
    if (syncBlob) {
      const canvas = await renderUpscaledAncestorBlob(syncBlob, x, y, px, py, scale);
      if (canvas) return canvas;
    }
  }

  for (let dz = 1; dz <= maxDz; dz++) {
    const pz = level - dz;
    const scale = 1 << dz;
    const px = Math.floor(x / scale);
    const py = Math.floor(y / scale);
    const parentUrl = getImageryTileUrl(mode, pz, px, py);
    const blob = await getCachedTileBlob(parentUrl);
    if (!blob) continue;
    const canvas = await renderUpscaledAncestorBlob(blob, x, y, px, py, scale);
    if (canvas) return canvas;
  }
  return null;
}

/**
 * Custom zero-API-key Cesium ImageryProvider backed by Browser Cache API,
 * parent-pyramid seamless upscaling fallback, and smooth procedural earth tiles when offline.
 */
export class CachedImageryProvider {
  readonly tilingScheme = new Cesium.WebMercatorTilingScheme();
  readonly tileWidth = 256;
  readonly tileHeight = 256;
  readonly baseMaximumLevel: number;
  readonly minimumLevel = 0;
  readonly rectangle = this.tilingScheme.rectangle;
  readonly tileDiscardPolicy = undefined;
  readonly errorEvent = new Cesium.Event();
  readonly credit: Cesium.Credit;
  readonly hasAlphaChannel: boolean;
  readonly proxy = undefined;
  readonly ready = true;
  readonly readyPromise = Promise.resolve(true);

  private readonly mode: ImageryMode;
  private readonly isLabelsOverlay: boolean;
  private dynamicMaxLevel: number;

  constructor(mode: ImageryMode, isLabelsOverlay = false) {
    this.mode = mode;
    this.isLabelsOverlay = isLabelsOverlay;
    this.baseMaximumLevel = isLabelsOverlay ? 15 : mode === 'topo' ? 15 : 17;
    this.dynamicMaxLevel = this.baseMaximumLevel;
    this.hasAlphaChannel = isLabelsOverlay;
    this.credit = new Cesium.Credit(
      isLabelsOverlay
        ? 'Esri Reference Labels'
        : mode === 'satellite'
          ? 'Esri World Imagery'
          : mode === 'default'
            ? 'OpenStreetMap'
            : mode === 'topo'
              ? 'OpenTopoMap'
              : 'CARTO Dark Matter',
    );
  }

  get maximumLevel(): number {
    return this.dynamicMaxLevel;
  }

  setDynamicMaxLevel(maxLevel: number): void {
    const clamped = Math.max(11, Math.min(this.baseMaximumLevel, Math.round(maxLevel)));
    this.dynamicMaxLevel = clamped;
  }

  getTileCredits(): Cesium.Credit[] {
    return [this.credit];
  }

  requestImage(
    x: number,
    y: number,
    level: number,
  ): Promise<Cesium.ImageryTypes> | undefined {
    // During rapid high-speed sprints, avoid queueing fine Z15-Z17 imagery fetches and serve cached ancestor/procedural smoothly
    if (!this.isLabelsOverlay && level > this.dynamicMaxLevel) {
      return tryUpscaleCachedAncestor(this.mode, x, y, level).then(
        (upscaled) => upscaled ?? renderProceduralImageryCanvas(this.mode, level, x, y),
      );
    }

    const url = this.isLabelsOverlay
      ? getReferenceLabelsUrl(level, x, y)
      : getImageryTileUrl(this.mode, level, x, y);

    return fetchTileWithCache(url, 7500)
      .then(async (result) => {
        if (result) {
          try {
            const decoded = await decodeTileDrawable(result.blob);
            return this.isLabelsOverlay
              ? decoded
              : harmonizeSatelliteTileDrawable(decoded, this.mode, level, x, y);
          } catch {
            // Fall through to ancestor / procedural canvas
          }
        }
        if (this.isLabelsOverlay) {
          return getEmptyOverlayCanvas();
        }
        const upscaled = await tryUpscaleCachedAncestor(this.mode, x, y, level);
        if (upscaled) return upscaled;
        return renderProceduralImageryCanvas(this.mode, level, x, y);
      })
      .catch(async () => {
        if (this.isLabelsOverlay) {
          return getEmptyOverlayCanvas();
        }
        const upscaled = await tryUpscaleCachedAncestor(this.mode, x, y, level);
        if (upscaled) return upscaled;
        return renderProceduralImageryCanvas(this.mode, level, x, y);
      });
  }

  pickFeatures(): undefined {
    return undefined;
  }
}

/**
 * Transparent composite ImageryProvider rendering glowing VIIRS-style city lights & urban
 * highway corridors over Cesium globe tiles without external API keys.
 */
export class NightLightsCompositeImageryProvider {
  readonly tilingScheme = new Cesium.WebMercatorTilingScheme();
  readonly tileWidth = 256;
  readonly tileHeight = 256;
  readonly maximumLevel = 14;
  readonly minimumLevel = 0;
  readonly rectangle = this.tilingScheme.rectangle;
  readonly tileDiscardPolicy = undefined;
  readonly errorEvent = new Cesium.Event();
  readonly credit = new Cesium.Credit('TerraScope Nighttime Lights Composite');
  readonly hasAlphaChannel = true;
  readonly proxy = undefined;
  readonly ready = true;
  readonly readyPromise = Promise.resolve(true);

  getTileCredits(): Cesium.Credit[] {
    return [this.credit];
  }

  requestImage(
    x: number,
    y: number,
    level: number,
  ): Promise<Cesium.ImageryTypes> {
    return Promise.resolve(renderNightLightsTileCanvas(level, x, y));
  }

  pickFeatures(): undefined {
    return undefined;
  }
}

const MAX_DECODED_HEIGHTMAPS = 240;
const DEM_SOURCE_WIDTH = 256;
const HEIGHTMAP_STRUCTURE = {
  heightScale: 1.0,
  heightOffset: 0.0,
  elementsPerHeight: 1,
  stride: 1,
  elementMultiplier: 256.0,
  isBigEndian: false,
} as const;

/**
 * Custom zero-API-key World Terrain Provider for CesiumJS powered by
 * open AWS Elevation Terrarium DEM tiles (cached via Cache API) with
 * 33x33 boundary-aligned bilinear sampling, cached ancestor DEM upscaling,
 * LRU heightmap caching, and smooth procedural elevation fallback when offline.
 */
export class TerrariumWorldTerrainProvider {
  readonly tilingScheme = new Cesium.WebMercatorTilingScheme();
  readonly errorEvent = new Cesium.Event();
  readonly credit = new Cesium.Credit('AWS Open Elevation Terrarium World Terrain');
  readonly hasWaterMask = false;
  readonly hasVertexNormals = false;
  readonly availability = undefined;
  readonly ready = true;
  readonly readyPromise = Promise.resolve(true);

  private readonly heightmapWidth = TERRAIN_HEIGHTMAP_SIZE;
  private readonly baseMaxDemZoom = 13;
  private dynamicMaxDemZoom = 13;
  private readonly levelZeroGeometricError: number;
  private readonly scratchCanvas: HTMLCanvasElement;
  private readonly scratchCtx: CanvasRenderingContext2D | null;
  private readonly decodedCache = new Map<string, Float32Array>();

  constructor() {
    this.levelZeroGeometricError =
      Cesium.TerrainProvider.getEstimatedLevelZeroGeometricErrorForAHeightmap(
        this.tilingScheme.ellipsoid,
        this.heightmapWidth,
        this.tilingScheme.getNumberOfXTilesAtLevel(0),
      );
    this.scratchCanvas = document.createElement('canvas');
    this.scratchCanvas.width = DEM_SOURCE_WIDTH;
    this.scratchCanvas.height = DEM_SOURCE_WIDTH;
    this.scratchCtx = this.scratchCanvas.getContext('2d', { willReadFrequently: true });
    if (this.scratchCtx) {
      this.scratchCtx.imageSmoothingEnabled = false;
    }
  }

  setDynamicMaxDemZoom(maxZoom: number): void {
    this.dynamicMaxDemZoom = Math.max(9, Math.min(this.baseMaxDemZoom, Math.round(maxZoom)));
  }

  /**
   * Silently pre-fetches and WASM-decodes nearby DEM tiles in the Web Worker pool
   * so camera pans and runway final approaches hit warm heightmap buffers immediately.
   */
  predecodeNearbyTiles(lat: number, lng: number, level = 11, radius = 1): void {
    const safeLevel = Math.min(this.dynamicMaxDemZoom, Math.max(6, Math.round(level)));
    const ring = computeNearbyTileRing(lat, lng, safeLevel, radius);
    for (const coord of ring) {
      const key = `${coord.z}/${coord.x}/${coord.y}`;
      if (this.decodedCache.has(key)) continue;
      void this.requestTileGeometry(coord.x, coord.y, coord.z);
    }
  }

  getLevelMaximumGeometricError(level: number): number {
    return this.levelZeroGeometricError / (1 << level);
  }

  getTileDataAvailable(_x: number, _y: number, level: number): boolean {
    return level <= this.dynamicMaxDemZoom;
  }

  loadTileDataAvailability(): undefined {
    return undefined;
  }

  private createTerrainData(buffer: Float32Array, level: number): Cesium.HeightmapTerrainData {
    return new Cesium.HeightmapTerrainData({
      buffer,
      width: this.heightmapWidth,
      height: this.heightmapWidth,
      childTileMask: level < this.dynamicMaxDemZoom ? 15 : 0,
      structure: HEIGHTMAP_STRUCTURE,
    });
  }

  private getCachedHeightmap(key: string): Float32Array | null {
    const hit = this.decodedCache.get(key);
    if (!hit) return null;
    this.decodedCache.delete(key);
    this.decodedCache.set(key, hit);
    return hit;
  }

  private storeCachedHeightmap(key: string, buffer: Float32Array): void {
    if (this.decodedCache.has(key)) {
      this.decodedCache.delete(key);
    } else if (this.decodedCache.size >= MAX_DECODED_HEIGHTMAPS) {
      const oldest = this.decodedCache.keys().next().value;
      if (oldest) this.decodedCache.delete(oldest);
    }
    this.decodedCache.set(key, buffer);
  }

  private tryUpscaleCachedAncestorHeightmap(
    x: number,
    y: number,
    level: number,
  ): Float32Array | null {
    const maxDz = Math.min(4, level);
    for (let dz = 1; dz <= maxDz; dz++) {
      const pz = level - dz;
      const scale = 1 << dz;
      const px = Math.floor(x / scale);
      const py = Math.floor(y / scale);
      const parentBuf = this.getCachedHeightmap(`${pz}/${px}/${py}`);
      if (parentBuf) {
        return upscaleParentHeightmapSubquadrant(
          parentBuf,
          this.heightmapWidth,
          x,
          y,
          px,
          py,
          scale,
        );
      }
    }
    return null;
  }

  requestTileGeometry(
    x: number,
    y: number,
    level: number,
  ): Promise<Cesium.TerrainData> | undefined {
    const width = this.heightmapWidth;
    const cacheKey = `${level}/${x}/${y}`;
    const cached = this.getCachedHeightmap(cacheKey);
    if (cached) {
      return Promise.resolve(this.createTerrainData(new Float32Array(cached), level));
    }

    const rect = this.tilingScheme.tileXYToRectangle(x, y, level);

    // At coarse orbital zoom levels (0-4), return fast cached procedural relief
    if (level < 5) {
      const buf = this.buildProceduralHeightBuffer(rect, width);
      this.storeCachedHeightmap(cacheKey, buf);
      return Promise.resolve(this.createTerrainData(new Float32Array(buf), level));
    }

    // If capped above current dynamic DEM zoom, seamlessly upscale from cached parent DEM
    if (level > this.dynamicMaxDemZoom) {
      const upscaled = this.tryUpscaleCachedAncestorHeightmap(x, y, level);
      if (upscaled) {
        return Promise.resolve(this.createTerrainData(upscaled, level));
      }
    }

    const url = getTerrariumDemUrl(level, x, y);
    return fetchTileWithCache(url, 7500)
      .then(async (res) => {
        if (!res || !this.scratchCtx) {
          const upscaled = this.tryUpscaleCachedAncestorHeightmap(x, y, level);
          return this.createTerrainData(upscaled ?? this.buildProceduralHeightBuffer(rect, width), level);
        }
        let drawable: ImageBitmap | HTMLImageElement | null = null;
        try {
          drawable = await decodeTileDrawable(res.blob);
          this.scratchCtx.imageSmoothingEnabled = false;
          this.scratchCtx.clearRect(0, 0, DEM_SOURCE_WIDTH, DEM_SOURCE_WIDTH);
          this.scratchCtx.drawImage(drawable, 0, 0, DEM_SOURCE_WIDTH, DEM_SOURCE_WIDTH);
          const pixels = this.scratchCtx.getImageData(0, 0, DEM_SOURCE_WIDTH, DEM_SOURCE_WIDTH).data;
          const buffer = await terrainWorkerPool.decodeTerrariumDemAsync(
            pixels,
            DEM_SOURCE_WIDTH,
            DEM_SOURCE_WIDTH,
            width,
          );

          this.storeCachedHeightmap(cacheKey, buffer);
          return this.createTerrainData(new Float32Array(buffer), level);
        } catch {
          const upscaled = this.tryUpscaleCachedAncestorHeightmap(x, y, level);
          return this.createTerrainData(upscaled ?? this.buildProceduralHeightBuffer(rect, width), level);
        } finally {
          if (drawable && typeof ImageBitmap !== 'undefined' && drawable instanceof ImageBitmap) {
            drawable.close();
          }
        }
      })
      .catch(() => {
        const upscaled = this.tryUpscaleCachedAncestorHeightmap(x, y, level);
        return this.createTerrainData(upscaled ?? this.buildProceduralHeightBuffer(rect, width), level);
      });
  }

  private buildProceduralHeightBuffer(
    rect: Cesium.Rectangle,
    width: number,
  ): Float32Array {
    const buffer = new Float32Array(width * width);
    const west = Cesium.Math.toDegrees(rect.west);
    const east = Cesium.Math.toDegrees(rect.east);
    const north = Cesium.Math.toDegrees(rect.north);
    const south = Cesium.Math.toDegrees(rect.south);
    const invSpan = 1 / (width - 1);
    const latStep = (north - south) * invSpan;
    const lngStep = (east - west) * invSpan;

    for (let row = 0; row < width; row++) {
      const lat = north - row * latStep;
      const outRow = row * width;
      for (let col = 0; col < width; col++) {
        buffer[outRow + col] = proceduralElevationAt(lat, west + col * lngStep);
      }
    }

    return buffer;
  }
}

const iconCache = new Map<string, string>();

/**
 * Generates and memoizes crisp SVG vehicle billboards for CesiumJS 3D entities.
 */
export function createVehicleIconSvg(
  type: 'aeroplane' | 'fighter' | 'balloon' | 'helicopter' | 'boat' | 'car' | 'bike',
  color: string,
  selected: boolean,
): string {
  const key = `${type}-${color}-${selected ? '1' : '0'}`;
  const cached = iconCache.get(key);
  if (cached) return cached;

  const ring = selected
    ? `<circle cx="24" cy="24" r="21" fill="rgba(9,13,20,0.72)" stroke="${color}" stroke-width="2.5"/>`
    : `<circle cx="24" cy="24" r="18" fill="rgba(9,13,20,0.68)" stroke="${color}" stroke-width="1.6"/>`;

  let glyph = '';
  if (type === 'fighter') {
    glyph = `
      <path d="M24 7 L26.5 16 L37.5 28.5 L37.5 31.2 L27.2 28.5 L29.8 36.5 L26 36.5 L24 32.5 L22 36.5 L18.2 36.5 L20.8 28.5 L10.5 31.2 L10.5 28.5 L21.5 16 Z" fill="${color}"/>
      <ellipse cx="24" cy="17.5" rx="1.6" ry="4" fill="#090d14"/>
    `;
  } else if (type === 'balloon') {
    glyph = `
      <path d="M24 9 C30.5 9 34 14 34 19.5 C34 24.5 28.5 28.5 26.2 31 L21.8 31 C19.5 28.5 14 24.5 14 19.5 C14 14 17.5 9 24 9 Z" fill="${color}"/>
      <path d="M24 9 C26.5 9 28.2 14 28.2 19.5 C28.2 24.5 26 28.5 25 31 L23 31 C22 28.5 19.8 24.5 19.8 19.5 C19.8 14 21.5 9 24 9 Z" fill="rgba(9,13,20,0.34)"/>
      <rect x="21.5" y="33.5" width="5" height="4.2" rx="1" fill="${color}"/>
    `;
  } else if (type === 'aeroplane') {
    glyph = `<path d="M24 9 L26.6 19 L37 24.5 L37 27.2 L26.4 24.4 L26 32.5 L30.2 35.5 L30.2 37.5 L24 35.6 L17.8 37.5 L17.8 35.5 L22 32.5 L21.6 24.4 L11 27.2 L11 24.5 L21.4 19 Z" fill="${color}"/>`;
  } else if (type === 'helicopter') {
    glyph = `
      <line x1="13" y1="15" x2="35" y2="33" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
      <line x1="35" y1="15" x2="13" y2="33" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
      <ellipse cx="24" cy="23" rx="4.5" ry="7.5" fill="${color}"/>
      <rect x="22.8" y="30" width="2.4" height="7" rx="1" fill="${color}"/>
      <rect x="19" y="35.5" width="10" height="2" rx="1" fill="${color}"/>
    `;
  } else if (type === 'boat') {
    glyph = `
      <path d="M24 10 C28.5 15 30 22 29.2 34 L24 36.5 L18.8 34 C18 22 19.5 15 24 10 Z" fill="${color}"/>
      <path d="M24 15 L26.5 22 L24 21 L21.5 22 Z" fill="#090d14"/>
    `;
  } else if (type === 'bike') {
    glyph = `
      <rect x="22" y="10" width="4" height="28" rx="2" fill="${color}"/>
      <line x1="16" y1="17" x2="32" y2="17" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>
      <ellipse cx="24" cy="24" rx="3.4" ry="5.2" fill="${color}"/>
      <circle cx="24" cy="14" r="1.4" fill="#090d14"/>
    `;
  } else {
    glyph = `
      <rect x="18" y="12" width="12" height="24" rx="4" fill="${color}"/>
      <rect x="20" y="16" width="8" height="5" rx="1.2" fill="#090d14"/>
      <rect x="20" y="27" width="8" height="4" rx="1" fill="#090d14"/>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">${ring}${glyph}</svg>`;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  iconCache.set(key, uri);
  return uri;
}
