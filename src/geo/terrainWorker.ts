/// <reference lib="webworker" />
import {
  applyImageryTileSeamFeather,
  bilinearSampleTerrariumRgba,
} from './terrainBlending';
import type { ImageryMode } from './types';
import {
  isWasmActive,
  wasmComputeSlopeHillshadeRgba,
} from './wasmKernels';

export type TerrainWorkerRequest =
  | {
      id: number;
      kind: 'bilinear-dem';
      rgbaBuffer: ArrayBuffer;
      srcWidth: number;
      srcHeight: number;
      outSize: number;
      minHeightM: number;
    }
  | {
      id: number;
      kind: 'seam-feather';
      rgbaBuffer: ArrayBuffer;
      width: number;
      height: number;
      targetRgb: { meanR: number; meanG: number; meanB: number };
      featherPx: number;
      blendStrength: number;
      ownStats?: { meanR: number; meanG: number; meanB: number; meanLuma: number };
    }
  | {
      id: number;
      kind: 'hillshade';
      elevBuffer: ArrayBuffer;
      gridSize: number;
      cellMeters: number;
      mode: ImageryMode;
    };

export type TerrainWorkerResponse =
  | {
      id: number;
      ok: true;
      wasmActive: boolean;
      buffer: ArrayBuffer;
      kind: TerrainWorkerRequest['kind'];
    }
  | {
      id: number;
      ok: false;
      error: string;
    };

const workerScope = self as unknown as DedicatedWorkerGlobalScope;

workerScope.onmessage = (event: MessageEvent<TerrainWorkerRequest>) => {
  const req = event.data;
  try {
    if (req.kind === 'bilinear-dem') {
      const rgba = new Uint8ClampedArray(req.rgbaBuffer);
      const out = bilinearSampleTerrariumRgba(
        rgba,
        req.srcWidth,
        req.srcHeight,
        req.outSize,
        req.minHeightM,
      );
      const outBuf = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
      const res: TerrainWorkerResponse = {
        id: req.id,
        ok: true,
        wasmActive: isWasmActive(),
        kind: req.kind,
        buffer: outBuf,
      };
      workerScope.postMessage(res, [outBuf]);
      return;
    }

    if (req.kind === 'seam-feather') {
      const rgba = new Uint8ClampedArray(req.rgbaBuffer);
      applyImageryTileSeamFeather(
        rgba,
        req.width,
        req.height,
        req.targetRgb,
        req.featherPx,
        req.blendStrength,
        req.ownStats,
      );
      const outBuf = rgba.buffer as ArrayBuffer;
      const res: TerrainWorkerResponse = {
        id: req.id,
        ok: true,
        wasmActive: isWasmActive(),
        kind: req.kind,
        buffer: outBuf,
      };
      workerScope.postMessage(res, [outBuf]);
      return;
    }

    if (req.kind === 'hillshade') {
      const elevGrid = new Float32Array(req.elevBuffer);
      const out = new Uint8ClampedArray(req.gridSize * req.gridSize * 4);
      const ranWasm = wasmComputeSlopeHillshadeRgba(
        elevGrid,
        req.gridSize,
        req.cellMeters,
        req.mode,
        out,
      );
      if (!ranWasm) {
        const stride = req.gridSize + 2;
        let pOff = 0;
        for (let py = 1; py <= req.gridSize; py++) {
          const rowOff = py * stride;
          for (let px = 1; px <= req.gridSize; px++) {
            const elev = elevGrid[rowOff + px];
            const dx =
              (elevGrid[rowOff + px + 1] - elevGrid[rowOff + px - 1]) / (2 * req.cellMeters);
            const dy =
              (elevGrid[rowOff + stride + px] - elevGrid[rowOff - stride + px]) /
              (2 * req.cellMeters);
            const shade = elev < 30 ? 1 : Math.max(0.68, Math.min(1.26, 0.96 - dx * 0.42 + dy * 0.36));
            let r = 22;
            let g = 53;
            let b = 77;
            if (elev >= 2700) {
              r = 207; g = 214; b = 220;
            } else if (elev >= 1650) {
              r = 102; g = 99; b = 88;
            } else if (elev >= 900) {
              r = 79; g = 90; b = 68;
            } else if (elev >= 420) {
              r = 59; g = 82; b = 57;
            } else if (elev >= 30) {
              r = 45; g = 71; b = 57;
            }
            out[pOff] = Math.min(255, Math.max(0, Math.round(r * shade)));
            out[pOff + 1] = Math.min(255, Math.max(0, Math.round(g * shade)));
            out[pOff + 2] = Math.min(255, Math.max(0, Math.round(b * shade)));
            out[pOff + 3] = 255;
            pOff += 4;
          }
        }
      }
      const outBuf = out.buffer as ArrayBuffer;
      const res: TerrainWorkerResponse = {
        id: req.id,
        ok: true,
        wasmActive: ranWasm,
        kind: req.kind,
        buffer: outBuf,
      };
      workerScope.postMessage(res, [outBuf]);
    }
  } catch (err) {
    const res: TerrainWorkerResponse = {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    workerScope.postMessage(res);
  }
};
