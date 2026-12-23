import { destinationPoint, getTilesForBounds, proceduralElevationAt } from './geodesy';
import type { CachedRegionRecord, CacheStats, ImageryMode } from './types';
import { wasmComputeSlopeHillshadeRgba } from './wasmKernels';

const CACHE_NAME = 'terrascope-tiles-v1';
const REGIONS_STORAGE_KEY = 'terrascope_cached_regions_v1';
const MAX_MEMORY_TILES = 520;
const MAX_CONCURRENT_NETWORK_FETCHES = 16;

let cacheOpenPromise: Promise<Cache | null> | null = null;
function getTileCacheHandle(): Promise<Cache | null> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return Promise.resolve(null);
  }
  if (!cacheOpenPromise) {
    cacheOpenPromise = window.caches.open(CACHE_NAME).catch(() => {
      cacheOpenPromise = null;
      return null;
    });
  }
  return cacheOpenPromise;
}

// In-memory LRU mirror so counts remain fast and work even if Cache API is restricted
const memoryCache = new Map<string, Blob>();
const inflightRequests = new Map<string, Promise<{ blob: Blob; fromCache: boolean } | null>>();
const failedTileCooldown = new Map<string, number>();
const NEGATIVE_CACHE_MS = 15_000;

let activeNetworkFetches = 0;
const pendingFetchQueue: Array<() => void> = [];

function acquireFetchSlot(): Promise<void> {
  if (activeNetworkFetches < MAX_CONCURRENT_NETWORK_FETCHES) {
    activeNetworkFetches += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    pendingFetchQueue.push(() => {
      activeNetworkFetches += 1;
      resolve();
    });
  });
}

function releaseFetchSlot(): void {
  activeNetworkFetches = Math.max(0, activeNetworkFetches - 1);
  const next = pendingFetchQueue.shift();
  if (next) next();
}

let offlineModeFlag = false;
let currentTileCount = 0;
let currentEstimatedBytes = 0;
let cachedRegions: CachedRegionRecord[] = loadStoredRegions();
let isCachingActive = false;
let cachingProgress = 0;
let lastCacheError: string | null = null;

type StatsListener = (stats: CacheStats) => void;
const listeners = new Set<StatsListener>();

function loadStoredRegions(): CachedRegionRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(REGIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStoredRegions(regions: CachedRegionRecord[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(REGIONS_STORAGE_KEY, JSON.stringify(regions));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function emitStats(): void {
  const snapshot = getCacheStatsSnapshot();
  listeners.forEach((fn) => fn(snapshot));
}

export function getCacheStatsSnapshot(): CacheStats {
  return {
    tileCount: currentTileCount,
    estimatedBytes: currentEstimatedBytes,
    cachedRegions: [...cachedRegions],
    isCaching: isCachingActive,
    progress: cachingProgress,
    offlineMode: offlineModeFlag,
    lastError: lastCacheError,
  };
}

export function subscribeCacheStats(listener: StatsListener): () => void {
  listeners.add(listener);
  listener(getCacheStatsSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function setOfflineMode(enabled: boolean): void {
  offlineModeFlag = enabled;
  if (!enabled) {
    failedTileCooldown.clear();
  }
  emitStats();
}

export function getOfflineMode(): boolean {
  return offlineModeFlag;
}

export async function refreshCacheStats(): Promise<CacheStats> {
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const cache = await window.caches.open(CACHE_NAME);
      const keys = await cache.keys();
      currentTileCount = Math.max(keys.length, memoryCache.size);
      // Average satellite/terrain PNG/JPG tile is ~24 KB when exact size isn't tracked in memory
      let memBytes = 0;
      memoryCache.forEach((blob) => {
        memBytes += blob.size;
      });
      const extraKeys = Math.max(0, keys.length - memoryCache.size);
      currentEstimatedBytes = memBytes + extraKeys * 24576;
    } else {
      currentTileCount = memoryCache.size;
      let bytes = 0;
      memoryCache.forEach((b) => {
        bytes += b.size;
      });
      currentEstimatedBytes = bytes;
    }
  } catch {
    currentTileCount = memoryCache.size;
  }
  emitStats();
  return getCacheStatsSnapshot();
}

async function putInCache(url: string, blob: Blob): Promise<void> {
  const existed = memoryCache.has(url);
  if (existed) {
    memoryCache.delete(url);
  } else if (memoryCache.size >= MAX_MEMORY_TILES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) {
      const oldestBlob = memoryCache.get(oldestKey);
      memoryCache.delete(oldestKey);
      currentTileCount = Math.max(0, currentTileCount - 1);
      currentEstimatedBytes = Math.max(0, currentEstimatedBytes - (oldestBlob?.size ?? 0));
    }
  }
  memoryCache.set(url, blob);
  if (!existed) {
    currentTileCount += 1;
    currentEstimatedBytes += blob.size;
  }
  try {
    const cache = await getTileCacheHandle();
    if (cache) {
      const response = new Response(blob, {
        status: 200,
        headers: { 'Content-Type': blob.type || 'image/png' },
      });
      await cache.put(url, response);
    }
  } catch {
    // Fallback to memory cache silently
  }
}

export function getCachedTileBlobSync(url: string): Blob | null {
  const mem = memoryCache.get(url);
  if (mem) {
    // Promote recently accessed tile to tail of LRU Map
    memoryCache.delete(url);
    memoryCache.set(url, mem);
    return mem;
  }
  return null;
}

export async function getCachedTileBlob(url: string): Promise<Blob | null> {
  const mem = getCachedTileBlobSync(url);
  if (mem) {
    return mem;
  }

  try {
    const cache = await getTileCacheHandle();
    if (cache) {
      const match = await cache.match(url);
      if (match) {
        const blob = await match.blob();
        if (memoryCache.size >= MAX_MEMORY_TILES) {
          const oldestKey = memoryCache.keys().next().value;
          if (oldestKey) memoryCache.delete(oldestKey);
        }
        memoryCache.set(url, blob);
        return blob;
      }
    }
  } catch {
    // Ignore cache read failure
  }
  return null;
}

export async function fetchTileWithCache(
  url: string,
  timeoutMs = 8500,
): Promise<{ blob: Blob; fromCache: boolean } | null> {
  const memHit = getCachedTileBlobSync(url);
  if (memHit) {
    return { blob: memHit, fromCache: true };
  }

  const cached = await getCachedTileBlob(url);
  if (cached) {
    return { blob: cached, fromCache: true };
  }

  if (offlineModeFlag) {
    return null;
  }

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const failedAt = failedTileCooldown.get(url);
  if (failedAt !== undefined) {
    if (nowMs - failedAt < NEGATIVE_CACHE_MS) {
      return null;
    }
    failedTileCooldown.delete(url);
  }

  const existing = inflightRequests.get(url);
  if (existing) {
    return existing;
  }

  const requestPromise = (async () => {
    const attemptFetch = async (ms: number): Promise<{ blob: Blob | null; permanent404: boolean }> => {
      await acquireFetchSlot();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ms);
      try {
        const res = await fetch(url, { mode: 'cors', signal: controller.signal });
        clearTimeout(timer);
        if (res.status === 404 || res.status === 400 || res.status === 403) {
          return { blob: null, permanent404: true };
        }
        if (!res.ok) return { blob: null, permanent404: false };
        const blob = await res.blob();
        return { blob: blob && blob.size >= 64 ? blob : null, permanent404: false };
      } catch {
        clearTimeout(timer);
        return { blob: null, permanent404: false };
      } finally {
        releaseFetchSlot();
      }
    };

    try {
      let attempt = await attemptFetch(timeoutMs);
      if (!attempt.blob && !attempt.permanent404 && !offlineModeFlag) {
        await new Promise((r) => setTimeout(r, 110 + Math.round(Math.random() * 80)));
        if (!offlineModeFlag) {
          attempt = await attemptFetch(timeoutMs);
        }
      }
      if (!attempt.blob) {
        failedTileCooldown.set(url, typeof performance !== 'undefined' ? performance.now() : Date.now());
        if (failedTileCooldown.size > 320) {
          const firstKey = failedTileCooldown.keys().next().value;
          if (firstKey) failedTileCooldown.delete(firstKey);
        }
        return null;
      }
      await putInCache(url, attempt.blob);
      if (currentTileCount % 16 === 0 || currentTileCount < 6) {
        emitStats();
      }
      return { blob: attempt.blob, fromCache: false };
    } catch {
      return null;
    } finally {
      inflightRequests.delete(url);
    }
  })();

  inflightRequests.set(url, requestPromise);
  return requestPromise;
}

let lastPrestreamAt = 0;

/**
 * Silently pre-streams ahead-of-camera/vehicle imagery & terrain tiles so fast motion stays smooth.
 */
export function prestreamForwardCorridor(
  lat: number,
  lng: number,
  headingDeg: number,
  altitudeM: number,
  imageryMode: ImageryMode,
): void {
  if (offlineModeFlag) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - lastPrestreamAt < 3400) return;
  lastPrestreamAt = now;

  const lookAheadDistM = Math.max(1200, Math.min(18000, altitudeM * 1.4));
  const ahead = destinationPoint(lat, lng, headingDeg, lookAheadDistM);
  const halfSpanDeg = altitudeM < 600 ? 0.016 : altitudeM < 3000 ? 0.036 : 0.075;
  const zoom = altitudeM < 600 ? 14 : altitudeM < 3000 ? 12 : 10;

  const coords = getTilesForBounds(
    ahead.lng - halfSpanDeg,
    ahead.lat - halfSpanDeg * 0.75,
    ahead.lng + halfSpanDeg,
    ahead.lat + halfSpanDeg * 0.75,
    zoom,
    zoom,
    6,
  );

  // Also ensure coarser parent tiles exist in cache for instant ancestor upscaling
  if (coords.length > 0 && zoom >= 8) {
    const first = coords[0];
    const pz = zoom - 2;
    const px = first.x >> 2;
    const py = first.y >> 2;
    void fetchTileWithCache(getImageryTileUrl(imageryMode, pz, px, py), 6500);
  }

  for (const c of coords) {
    void fetchTileWithCache(getImageryTileUrl(imageryMode, c.z, c.x, c.y), 6500);
    void fetchTileWithCache(getTerrariumDemUrl(c.z, c.x, c.y), 6500);
  }
}

export function getImageryTileUrl(mode: ImageryMode, z: number, x: number, y: number): string {
  switch (mode) {
    case 'satellite':
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    case 'default':
      return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
    case 'topo':
      return `https://tile.opentopomap.org/${z}/${x}/${y}.png`;
    case 'night':
      return `https://a.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png`;
  }
}

export function getReferenceLabelsUrl(z: number, x: number, y: number): string {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;
}

export function getTerrariumDemUrl(z: number, x: number, y: number): string {
  return `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
}

const PROCEDURAL_SAMPLE_GRID = 48;
const proceduralElevGrid = new Float32Array(
  (PROCEDURAL_SAMPLE_GRID + 2) * (PROCEDURAL_SAMPLE_GRID + 2),
);
let proceduralSampleCanvas: HTMLCanvasElement | null = null;
let proceduralSampleCtx: CanvasRenderingContext2D | null = null;
let proceduralSampleImageData: ImageData | null = null;

function ensureProceduralSampleSurface(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  imageData: ImageData;
} | null {
  if (typeof document === 'undefined') return null;
  if (!proceduralSampleCanvas) {
    proceduralSampleCanvas = document.createElement('canvas');
    proceduralSampleCanvas.width = PROCEDURAL_SAMPLE_GRID;
    proceduralSampleCanvas.height = PROCEDURAL_SAMPLE_GRID;
    proceduralSampleCtx = proceduralSampleCanvas.getContext('2d');
    if (proceduralSampleCtx) {
      proceduralSampleImageData = proceduralSampleCtx.createImageData(
        PROCEDURAL_SAMPLE_GRID,
        PROCEDURAL_SAMPLE_GRID,
      );
    }
  }
  if (!proceduralSampleCtx || !proceduralSampleImageData) return null;
  return {
    canvas: proceduralSampleCanvas,
    ctx: proceduralSampleCtx,
    imageData: proceduralSampleImageData,
  };
}

/**
 * Generates a smooth directional-hillshaded terrain fallback tile canvas when offline or network is unavailable.
 * Reuses pooled 48x48 ImageData and Float32Array elevation buffers (zero intermediate allocations).
 */
export function renderProceduralImageryCanvas(
  mode: ImageryMode,
  z: number,
  x: number,
  y: number,
): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const n = Math.pow(2, z);
  const lng0 = (x / n) * 360 - 180;
  const lng1 = ((x + 1) / n) * 360 - 180;
  const lat0 = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const lat1 = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180) / Math.PI;

  const sampleSurface = ensureProceduralSampleSurface();
  if (sampleSurface) {
    const { canvas: sampleCanvas, ctx: sCtx, imageData } = sampleSurface;
    const pixels = imageData.data;
    const stride = PROCEDURAL_SAMPLE_GRID + 2;
    const dLat = (lat1 - lat0) / PROCEDURAL_SAMPLE_GRID;
    const dLng = (lng1 - lng0) / PROCEDURAL_SAMPLE_GRID;
    const cellMeters = Math.max(12, Math.abs(dLat) * 111_320);

    for (let py = 0; py < stride; py++) {
      const lat = lat0 + (py - 0.5) * dLat;
      const rowOff = py * stride;
      for (let px = 0; px < stride; px++) {
        const lng = lng0 + (px - 0.5) * dLng;
        proceduralElevGrid[rowOff + px] = proceduralElevationAt(lat, lng);
      }
    }

    if (
      !wasmComputeSlopeHillshadeRgba(
        proceduralElevGrid,
        PROCEDURAL_SAMPLE_GRID,
        cellMeters,
        mode,
        pixels,
      )
    ) {
      let pOff = 0;
      for (let py = 1; py <= PROCEDURAL_SAMPLE_GRID; py++) {
        const rowOff = py * stride;
        for (let px = 1; px <= PROCEDURAL_SAMPLE_GRID; px++) {
          const elev = proceduralElevGrid[rowOff + px];
          const dx = (proceduralElevGrid[rowOff + px + 1] - proceduralElevGrid[rowOff + px - 1]) / (2 * cellMeters);
          const dy = (proceduralElevGrid[rowOff + stride + px] - proceduralElevGrid[rowOff - stride + px]) / (2 * cellMeters);
          const slopeShade = Math.max(0.68, Math.min(1.26, 0.96 - dx * 0.42 + dy * 0.36));
          writeElevationRgba(mode, elev, slopeShade, pixels, pOff);
          pOff += 4;
        }
      }
    }
    sCtx.putImageData(imageData, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sampleCanvas, 0, 0, size, size);
  }

  return canvas;
}

function writeElevationRgba(
  mode: ImageryMode,
  elevM: number,
  shade: number,
  out: Uint8ClampedArray,
  off: number,
): void {
  let r = 22;
  let g = 53;
  let b = 77;
  if (mode === 'night') {
    const v = Math.min(52, Math.max(14, Math.round(14 + elevM * 0.012)));
    r = v;
    g = v + 8;
    b = v + 20;
  } else if (mode === 'default') {
    if (elevM < 40) {
      r = 182; g = 213; b = 232;
    } else if (elevM < 450) {
      r = 216; g = 226; b = 213;
    } else if (elevM < 1100) {
      r = 207; g = 216; b = 199;
    } else if (elevM < 2200) {
      r = 200; g = 195; b = 184;
    } else {
      r = 229; g = 231; b = 235;
    }
  } else if (mode === 'topo') {
    if (elevM < 40) {
      r = 158; g = 199; b = 226;
    } else if (elevM < 500) {
      r = 184; g = 212; b = 163;
    } else if (elevM < 1200) {
      r = 215; g = 214; b = 161;
    } else if (elevM < 2400) {
      r = 197; g = 173; b = 139;
    } else {
      r = 234; g = 236; b = 239;
    }
  } else {
    if (elevM < 30) {
      r = 22; g = 53; b = 77;
    } else if (elevM < 420) {
      r = 45; g = 71; b = 57;
    } else if (elevM < 900) {
      r = 59; g = 82; b = 57;
    } else if (elevM < 1650) {
      r = 79; g = 90; b = 68;
    } else if (elevM < 2700) {
      r = 102; g = 99; b = 88;
    } else {
      r = 207; g = 214; b = 220;
    }
  }
  const s = elevM < 30 ? 1 : shade;
  out[off] = Math.min(255, Math.max(0, Math.round(r * s)));
  out[off + 1] = Math.min(255, Math.max(0, Math.round(g * s)));
  out[off + 2] = Math.min(255, Math.max(0, Math.round(b * s)));
  out[off + 3] = 255;
}

async function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      resolve(blob ?? new Blob([], { type: 'image/png' }));
    }, 'image/png');
  });
}

export async function precacheViewportRegion(
  regionName: string,
  bounds: { west: number; south: number; east: number; north: number },
  imageryMode: ImageryMode,
  baseZoom = 11,
): Promise<CachedRegionRecord> {
  if (isCachingActive) {
    throw new Error('A region download is already in progress.');
  }

  isCachingActive = true;
  cachingProgress = 0;
  lastCacheError = null;
  emitStats();

  const minZoom = Math.max(7, Math.min(baseZoom - 1, 11));
  const maxZoom = Math.max(minZoom + 1, Math.min(baseZoom + 1, 13));
  const coords = getTilesForBounds(
    bounds.west,
    bounds.south,
    bounds.east,
    bounds.north,
    minZoom,
    maxZoom,
    36,
  );

  // Pair imagery + terrain DEM URLs
  const urls: Array<{ url: string; z: number; x: number; y: number; kind: 'img' | 'dem' }> = [];
  for (const c of coords) {
    urls.push({ url: getImageryTileUrl(imageryMode, c.z, c.x, c.y), ...c, kind: 'img' });
    urls.push({ url: getTerrariumDemUrl(c.z, c.x, c.y), ...c, kind: 'dem' });
  }

  let completed = 0;
  let regionBytes = 0;
  let storedCount = 0;

  const concurrency = 6;
  const queue = [...urls];

  async function worker() {
    while (queue.length > 0) {
      const item = queue.shift();
      if (!item) break;
      try {
        const res = await fetchTileWithCache(item.url, 3200);
        if (res) {
          regionBytes += res.blob.size;
          storedCount += 1;
        } else if (item.kind === 'img') {
          // Persist synthesized procedural offline tile so offline mode always renders
          const canvas = renderProceduralImageryCanvas(imageryMode, item.z, item.x, item.y);
          const blob = await canvasToBlob(canvas);
          await putInCache(item.url, blob);
          regionBytes += blob.size;
          storedCount += 1;
        }
      } catch {
        // Continue with remaining tiles
      } finally {
        completed += 1;
        cachingProgress = Math.min(100, Math.round((completed / Math.max(1, urls.length)) * 100));
        emitStats();
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const record: CachedRegionRecord = {
    id: `reg-${Date.now()}`,
    name: regionName,
    tileCount: storedCount,
    estimatedBytes: regionBytes,
    minZoom,
    maxZoom,
    cachedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };

  cachedRegions = [record, ...cachedRegions.slice(0, 9)];
  saveStoredRegions(cachedRegions);
  isCachingActive = false;
  cachingProgress = 100;
  await refreshCacheStats();
  return record;
}

export async function clearTileCache(): Promise<void> {
  memoryCache.clear();
  failedTileCooldown.clear();
  cachedRegions = [];
  saveStoredRegions([]);
  currentTileCount = 0;
  currentEstimatedBytes = 0;
  cachingProgress = 0;
  lastCacheError = null;
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      await window.caches.delete(CACHE_NAME);
    }
  } catch {
    // Ignore cache delete error
  }
  emitStats();
}
