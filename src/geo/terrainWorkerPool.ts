import { lngLatToTile } from './geodesy';
import {
  bilinearSampleTerrariumRgba,
  TERRAIN_HEIGHTMAP_SIZE,
} from './terrainBlending';
import type {
  TerrainWorkerRequest,
  TerrainWorkerResponse,
} from './terrainWorker';

interface PendingJob {
  resolve: (buffer: ArrayBuffer) => void;
  reject: (err: Error) => void;
  workerIdx: number;
}

export interface TerrainWorkerPoolStatus {
  enabled: boolean;
  workerCount: number;
  inFlightJobs: number;
  completedJobs: number;
  wasmActive: boolean;
  lastError: string | null;
}

export interface DemTileCoord {
  z: number;
  x: number;
  y: number;
}

/**
 * Pure helper computing a ring of nearby Web Mercator tile coordinates around (lat, lng)
 * ordered closest-first so off-main-thread pre-decoding warms tiles in the viewer's path.
 */
export function computeNearbyTileRing(
  lat: number,
  lng: number,
  zoom: number,
  radius = 1,
): DemTileCoord[] {
  const safeZ = Math.max(5, Math.min(13, Math.round(zoom)));
  const safeRadius = Math.max(0, Math.min(2, Math.round(radius)));
  const center = lngLatToTile(lng, lat, safeZ);
  const maxTile = (1 << safeZ) - 1;
  const coords: Array<DemTileCoord & { distSq: number }> = [];

  for (let dy = -safeRadius; dy <= safeRadius; dy++) {
    const ty = center.y + dy;
    if (ty < 0 || ty > maxTile) continue;
    for (let dx = -safeRadius; dx <= safeRadius; dx++) {
      const tx = (center.x + dx + (1 << safeZ)) & maxTile;
      coords.push({ z: safeZ, x: tx, y: ty, distSq: dx * dx + dy * dy });
    }
  }

  coords.sort((a, b) => a.distSq - b.distSq);
  return coords.map(({ z, x, y }) => ({ z, x, y }));
}

class TerrainWasmWorkerPool {
  private workers: Worker[] = [];
  private initAttempted = false;
  private nextJobId = 1;
  private nextWorkerIdx = 0;
  private pending = new Map<number, PendingJob>();
  private completedCount = 0;
  private lastWasmActive = false;
  private lastError: string | null = null;

  private ensureWorkers(): Worker[] {
    if (this.initAttempted) return this.workers;
    this.initAttempted = true;
    if (typeof Worker === 'undefined' || typeof window === 'undefined') {
      this.lastError = 'Web Workers unavailable in runtime';
      return [];
    }
    const hw = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
    const targetCount = hw >= 6 ? 2 : 1;
    try {
      for (let i = 0; i < targetCount; i++) {
        const w = new Worker(new URL('./terrainWorker.ts', import.meta.url), {
          type: 'module',
        });
        const idx = i;
        w.onmessage = (event: MessageEvent<TerrainWorkerResponse>) => {
          const msg = event.data;
          const job = this.pending.get(msg.id);
          if (!job) return;
          this.pending.delete(msg.id);
          if (msg.ok) {
            this.completedCount += 1;
            this.lastWasmActive = msg.wasmActive;
            job.resolve(msg.buffer);
          } else {
            this.lastError = msg.error;
            job.reject(new Error(msg.error));
          }
        };
        w.onerror = (err) => {
          this.lastError = err.message || 'Terrain worker runtime error';
          for (const [id, job] of this.pending.entries()) {
            if (job.workerIdx === idx) {
              this.pending.delete(id);
              job.reject(new Error(this.lastError));
            }
          }
        };
        this.workers.push(w);
      }
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.dispose();
    }
    return this.workers;
  }

  public getStatus(): TerrainWorkerPoolStatus {
    return {
      enabled: this.workers.length > 0,
      workerCount: this.workers.length,
      inFlightJobs: this.pending.size,
      completedJobs: this.completedCount,
      wasmActive: this.lastWasmActive,
      lastError: this.lastError,
    };
  }

  private dispatch(req: TerrainWorkerRequest, transfer: Transferable[]): Promise<ArrayBuffer> {
    const pool = this.ensureWorkers();
    if (pool.length === 0) {
      return Promise.reject(new Error('No terrain workers available'));
    }
    const workerIdx = this.nextWorkerIdx % pool.length;
    this.nextWorkerIdx += 1;
    const worker = pool[workerIdx];
    return new Promise<ArrayBuffer>((resolve, reject) => {
      this.pending.set(req.id, { resolve, reject, workerIdx });
      try {
        worker.postMessage(req, transfer);
      } catch (err) {
        this.pending.delete(req.id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  public async decodeTerrariumDemAsync(
    rgba: Uint8ClampedArray,
    srcWidth: number,
    srcHeight: number,
    outSize = TERRAIN_HEIGHTMAP_SIZE,
    minHeightM = -420,
  ): Promise<Float32Array> {
    const pool = this.ensureWorkers();
    if (pool.length === 0) {
      return bilinearSampleTerrariumRgba(rgba, srcWidth, srcHeight, outSize, minHeightM);
    }
    try {
      const byteLen = srcWidth * srcHeight * 4;
      const copy = new ArrayBuffer(byteLen);
      new Uint8Array(copy).set(
        rgba.length === byteLen ? rgba : rgba.subarray(0, byteLen),
      );
      const id = this.nextJobId++;
      const outBuf = await this.dispatch(
        {
          id,
          kind: 'bilinear-dem',
          rgbaBuffer: copy,
          srcWidth,
          srcHeight,
          outSize,
          minHeightM,
        },
        [copy],
      );
      return new Float32Array(outBuf);
    } catch {
      return bilinearSampleTerrariumRgba(rgba, srcWidth, srcHeight, outSize, minHeightM);
    }
  }

  public dispose(): void {
    for (const w of this.workers) {
      w.terminate();
    }
    this.workers = [];
    this.pending.forEach((job) => job.reject(new Error('Worker pool disposed')));
    this.pending.clear();
  }
}

export const terrainWorkerPool = new TerrainWasmWorkerPool();

export function getTerrainWorkerPoolStatus(): TerrainWorkerPoolStatus {
  return terrainWorkerPool.getStatus();
}
