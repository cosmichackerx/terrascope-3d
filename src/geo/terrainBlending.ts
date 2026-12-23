import {
  wasmApplyImageryTileSeamFeather,
  wasmBilinearSampleTerrarium,
  wasmComputeTileEdgeLumaStats,
  wasmUpscaleParentSubquadrant,
} from './wasmKernels';

export const TERRAIN_HEIGHTMAP_SIZE = 33;

/**
 * Decodes an AWS Terrarium RGB triplet to elevation in meters.
 */
export function decodeTerrariumPixel(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/**
 * Bilinearly samples a 256x256 (or arbitrary srcWidth x srcHeight) RGBA Terrarium DEM image
 * onto a boundary-aligned square heightmap grid of size `outSize x outSize` (default 33x33).
 *
 * Aligning sample coordinates to exact [0 .. srcSize - 1] endpoints ensures adjacent tiles
 * share identical edge vertices and eliminates nearest-neighbor stair-stepping seams.
 */
export function bilinearSampleTerrariumRgba(
  rgba: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  outSize = TERRAIN_HEIGHTMAP_SIZE,
  minHeightM = -420,
): Float32Array {
  const safeOut = Math.max(2, outSize);
  if (srcWidth < 1 || srcHeight < 1 || rgba.length < srcWidth * srcHeight * 4) {
    return new Float32Array(safeOut * safeOut);
  }
  const wasmOut = wasmBilinearSampleTerrarium(rgba, srcWidth, srcHeight, safeOut, minHeightM);
  if (wasmOut) return wasmOut;
  return bilinearSampleTerrariumRgbaJs(rgba, srcWidth, srcHeight, safeOut, minHeightM);
}

/** Pure TypeScript reference implementation for bilinear Terrarium DEM sampling. */
export function bilinearSampleTerrariumRgbaJs(
  rgba: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  outSize = TERRAIN_HEIGHTMAP_SIZE,
  minHeightM = -420,
): Float32Array {
  const safeOut = Math.max(2, outSize);
  const buffer = new Float32Array(safeOut * safeOut);
  if (srcWidth < 1 || srcHeight < 1 || rgba.length < srcWidth * srcHeight * 4) {
    return buffer;
  }

  const maxSrcX = srcWidth - 1;
  const maxSrcY = srcHeight - 1;
  const invOut = 1 / (safeOut - 1);

  const sampleAt = (px: number, py: number): number => {
    const idx = (py * srcWidth + px) * 4;
    const h = decodeTerrariumPixel(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
    return Number.isFinite(h) ? Math.max(minHeightM, h) : 0;
  };

  for (let row = 0; row < safeOut; row++) {
    const v = row * invOut * maxSrcY;
    const y0 = Math.floor(v);
    const y1 = Math.min(maxSrcY, y0 + 1);
    const fy = v - y0;
    const outRow = row * safeOut;

    for (let col = 0; col < safeOut; col++) {
      const u = col * invOut * maxSrcX;
      const x0 = Math.floor(u);
      const x1 = Math.min(maxSrcX, x0 + 1);
      const fx = u - x0;

      const h00 = sampleAt(x0, y0);
      const h10 = sampleAt(x1, y0);
      const h01 = sampleAt(x0, y1);
      const h11 = sampleAt(x1, y1);

      const top = h00 + (h10 - h00) * fx;
      const bottom = h01 + (h11 - h01) * fx;
      buffer[outRow + col] = top + (bottom - top) * fy;
    }
  }

  return buffer;
}

/**
 * Smoothly extracts and bilinearly upscales a child sub-quadrant from a cached ancestor DEM heightmap
 * when a requested zoom level is capped or temporarily unavailable offline.
 * This prevents jarring cliff seams between real DEM tiles and synthetic fallback terrain.
 */
export function upscaleParentHeightmapSubquadrant(
  parentBuffer: Float32Array,
  gridSize: number,
  tileX: number,
  tileY: number,
  parentX: number,
  parentY: number,
  scale: number,
): Float32Array {
  const safeSize = Math.max(2, gridSize);
  if (parentBuffer.length < safeSize * safeSize || scale < 1) {
    return new Float32Array(safeSize * safeSize);
  }
  // Benchmark threshold: for 33x33 grids, V8 avoids WASM round-trip copy overhead
  if (safeSize >= 97) {
    const subX = tileX - parentX * scale;
    const subY = tileY - parentY * scale;
    const wasmOut = wasmUpscaleParentSubquadrant(
      parentBuffer,
      safeSize,
      subX,
      subY,
      1 / scale,
    );
    if (wasmOut) return wasmOut;
  }
  return upscaleParentHeightmapSubquadrantJs(
    parentBuffer,
    safeSize,
    tileX,
    tileY,
    parentX,
    parentY,
    scale,
  );
}

/** Pure TypeScript reference implementation for ancestor DEM sub-quadrant upscaling. */
export function upscaleParentHeightmapSubquadrantJs(
  parentBuffer: Float32Array,
  gridSize: number,
  tileX: number,
  tileY: number,
  parentX: number,
  parentY: number,
  scale: number,
): Float32Array {
  const safeSize = Math.max(2, gridSize);
  const out = new Float32Array(safeSize * safeSize);
  if (parentBuffer.length < safeSize * safeSize || scale < 1) {
    return out;
  }

  const subX = tileX - parentX * scale;
  const subY = tileY - parentY * scale;
  const maxIdx = safeSize - 1;
  const invSpan = 1 / maxIdx;
  const invScale = 1 / scale;

  for (let row = 0; row < safeSize; row++) {
    const normY = (subY + row * invSpan) * invScale;
    const py = Math.max(0, Math.min(1, normY)) * maxIdx;
    const y0 = Math.floor(py);
    const y1 = Math.min(maxIdx, y0 + 1);
    const fy = py - y0;
    const outRow = row * safeSize;

    for (let col = 0; col < safeSize; col++) {
      const normX = (subX + col * invSpan) * invScale;
      const px = Math.max(0, Math.min(1, normX)) * maxIdx;
      const x0 = Math.floor(px);
      const x1 = Math.min(maxIdx, x0 + 1);
      const fx = px - x0;

      const h00 = parentBuffer[y0 * safeSize + x0];
      const h10 = parentBuffer[y0 * safeSize + x1];
      const h01 = parentBuffer[y1 * safeSize + x0];
      const h11 = parentBuffer[y1 * safeSize + x1];

      const top = h00 + (h10 - h00) * fx;
      const bottom = h01 + (h11 - h01) * fx;
      out[outRow + col] = top + (bottom - top) * fy;
    }
  }

  return out;
}

export interface TileEdgeLumaStats {
  meanR: number;
  meanG: number;
  meanB: number;
  meanLuma: number;
}

export interface CloseRangeImageryPolish {
  contrast: number;
  saturation: number;
  gamma: number;
  sharpenStrength: number;
}

/**
 * Samples outer-ring border pixels of an RGBA imagery tile to estimate mean edge color & luminance
 * for cross-tile mosaic seam harmonization.
 */
export function computeTileEdgeLumaStats(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  sampleStep = 4,
): TileEdgeLumaStats {
  if (width < 2 || height < 2 || rgba.length < width * height * 4) {
    return { meanR: 128, meanG: 128, meanB: 128, meanLuma: 128 };
  }
  const step = Math.max(1, Math.round(sampleStep));
  // Sparse border read only samples ~170 px; avoid copying full 262 KB RGBA tile into WASM
  if (step === 1 && width * height >= 256 * 256) {
    const wasmStats = wasmComputeTileEdgeLumaStats(rgba, width, height, step);
    if (wasmStats) return wasmStats;
  }
  return computeTileEdgeLumaStatsJs(rgba, width, height, step);
}

/** Pure TypeScript reference implementation for tile border RGB/luma estimation. */
export function computeTileEdgeLumaStatsJs(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  sampleStep = 4,
): TileEdgeLumaStats {
  if (width < 2 || height < 2 || rgba.length < width * height * 4) {
    return { meanR: 128, meanG: 128, meanB: 128, meanLuma: 128 };
  }
  const step = Math.max(1, Math.round(sampleStep));
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;

  const push = (px: number, py: number) => {
    const idx = (py * width + px) * 4;
    if (rgba[idx + 3] < 200) return;
    sumR += rgba[idx];
    sumG += rgba[idx + 1];
    sumB += rgba[idx + 2];
    count += 1;
  };

  for (let x = 0; x < width; x += step) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = step; y < height - 1; y += step) {
    push(0, y);
    push(width - 1, y);
  }

  if (count === 0) {
    return { meanR: 128, meanG: 128, meanB: 128, meanLuma: 128 };
  }
  const meanR = sumR / count;
  const meanG = sumG / count;
  const meanB = sumB / count;
  const meanLuma = 0.299 * meanR + 0.587 * meanG + 0.114 * meanB;
  return { meanR, meanG, meanB, meanLuma };
}

/**
 * Softly feathers tile perimeter pixels toward a neighboring/regional RGB mean so adjacent
 * satellite mosaic captures blend cleanly without harsh straight rectangular brightness seams.
 */
export function applyImageryTileSeamFeather(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  targetRgb: { meanR: number; meanG: number; meanB: number },
  featherPx = 10,
  blendStrength = 0.34,
  precomputedOwnStats?: TileEdgeLumaStats,
): Uint8ClampedArray {
  if (width < 4 || height < 4 || rgba.length < width * height * 4) return rgba;
  const own = precomputedOwnStats ?? computeTileEdgeLumaStats(rgba, width, height, 6);
  const deltaR = targetRgb.meanR - own.meanR;
  const deltaG = targetRgb.meanG - own.meanG;
  const deltaB = targetRgb.meanB - own.meanB;
  const maxDelta = Math.max(Math.abs(deltaR), Math.abs(deltaG), Math.abs(deltaB));
  // Skip negligible seams to avoid needless tinting
  if (maxDelta < 4) return rgba;

  // Clamp per-channel shift to keep natural terrain hues intact
  const clampedR = Math.max(-28, Math.min(28, deltaR)) * blendStrength;
  const clampedG = Math.max(-28, Math.min(28, deltaG)) * blendStrength;
  const clampedB = Math.max(-28, Math.min(28, deltaB)) * blendStrength;

  const band = Math.max(2, Math.min(Math.floor(Math.min(width, height) / 4), Math.round(featherPx)));

  // Precompute cosine falloff LUT once per band (eliminates ~12k Math.cos calls per tile)
  const falloffLut = new Float32Array(band);
  for (let d = 0; d < band; d++) {
    falloffLut[d] = 0.5 * (1 + Math.cos((d / band) * Math.PI));
  }

  if (
    wasmApplyImageryTileSeamFeather(
      rgba,
      width,
      height,
      clampedR,
      clampedG,
      clampedB,
      falloffLut,
      band,
    )
  ) {
    return rgba;
  }

  return applyImageryTileSeamFeatherWithLutJs(
    rgba,
    width,
    height,
    clampedR,
    clampedG,
    clampedB,
    falloffLut,
    band,
  );
}

/** Pure TypeScript reference implementation for cosine tile-perimeter seam feathering. */
export function applyImageryTileSeamFeatherWithLutJs(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  clampedR: number,
  clampedG: number,
  clampedB: number,
  falloffLut: Float32Array,
  band: number,
): Uint8ClampedArray {
  const blendPixel = (idx: number, t: number) => {
    if (rgba[idx + 3] < 200) return;
    rgba[idx] = Math.max(0, Math.min(255, Math.round(rgba[idx] + clampedR * t)));
    rgba[idx + 1] = Math.max(0, Math.min(255, Math.round(rgba[idx + 1] + clampedG * t)));
    rgba[idx + 2] = Math.max(0, Math.min(255, Math.round(rgba[idx + 2] + clampedB * t)));
  };

  // Top & bottom full-width feather strips
  for (let y = 0; y < band; y++) {
    const topRow = y * width;
    const botRow = (height - 1 - y) * width;
    for (let x = 0; x < width; x++) {
      const dx = x < width - 1 - x ? x : width - 1 - x;
      const edgeDist = dx < y ? dx : y;
      const t = falloffLut[edgeDist];
      blendPixel((topRow + x) * 4, t);
      blendPixel((botRow + x) * 4, t);
    }
  }

  // Left & right interior feather strips (excluding rows already processed above)
  const innerEndY = height - band;
  for (let y = band; y < innerEndY; y++) {
    const rowOff = y * width;
    for (let d = 0; d < band; d++) {
      const t = falloffLut[d];
      blendPixel((rowOff + d) * 4, t);
      blendPixel((rowOff + (width - 1 - d)) * 4, t);
    }
  }

  return rgba;
}

/**
 * Returns refined Cesium ImageryLayer contrast, saturation, and gamma tuning for close-up
 * mountain & runway readability while avoiding harsh highlights on orbital views.
 */
export function computeCloseRangeImageryPolish(
  aglM: number,
  speedKnots: number,
  isSoftwareGl: boolean,
): CloseRangeImageryPolish {
  const safeAgl = Math.max(0, aglM);
  const closeFactor = safeAgl < 2400 ? Math.max(0, Math.min(1, (2400 - safeAgl) / 2400)) : 0;
  const slowFactor = speedKnots < 220 ? Math.max(0, Math.min(1, (220 - speedKnots) / 220)) : 0;
  const lift = closeFactor * (0.55 + slowFactor * 0.45);
  return {
    contrast: Number((1.05 + lift * 0.06).toFixed(3)),
    saturation: Number((1.04 + lift * 0.05).toFixed(3)),
    gamma: Number((0.97 - lift * 0.03).toFixed(3)),
    sharpenStrength: isSoftwareGl ? 0.12 : Number((0.16 + lift * 0.14).toFixed(3)),
  };
}

