import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyImageryTileSeamFeather,
  applyImageryTileSeamFeatherWithLutJs,
  bilinearSampleTerrariumRgba,
  bilinearSampleTerrariumRgbaJs,
  computeTileEdgeLumaStats,
  computeTileEdgeLumaStatsJs,
  TERRAIN_HEIGHTMAP_SIZE,
  upscaleParentHeightmapSubquadrant,
  upscaleParentHeightmapSubquadrantJs,
} from './terrainBlending';
import type { ImageryMode } from './types';
import {
  getWasmKernelStatus,
  getWasmModuleBytes,
  isWasmActive,
  wasmComputeSlopeHillshadeRgba,
  wasmComputeTileEdgeLumaStats,
  wasmEvaluateWindFieldBatch,
  wasmUpscaleParentSubquadrant,
} from './wasmKernels';

function buildTerrariumTile(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Mix deep ocean trench below minHeightM, flat valleys, and steep alpine peaks
      const elev =
        -520 +
        x * 16 +
        y * 12 +
        Math.sin(x * 0.14) * 320 +
        Math.cos(y * 0.11) * 280;
      const raw = Math.max(0, Math.min(16777215, Math.round((elev + 32768) * 256)));
      const idx = (y * width + x) * 4;
      rgba[idx] = (raw >> 16) & 255;
      rgba[idx + 1] = (raw >> 8) & 255;
      rgba[idx + 2] = raw & 255;
      rgba[idx + 3] = 255;
    }
  }
  return rgba;
}

function buildTexturedRgbaTile(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      rgba[idx] = (x * 7 + y * 3 + 40) & 255;
      rgba[idx + 1] = (x * 5 + y * 11 + 80) & 255;
      rgba[idx + 2] = (x * 13 + y * 2 + 110) & 255;
      // Leave a few transparent pixels to verify alpha >= 200 gating parity
      rgba[idx + 3] = (x + y) % 17 === 0 ? 120 : 255;
    }
  }
  return rgba;
}

function jsHillshadeTile(
  elevGrid: Float32Array,
  gridSize: number,
  cellMeters: number,
  mode: ImageryMode,
): Uint8ClampedArray {
  const stride = gridSize + 2;
  const out = new Uint8ClampedArray(gridSize * gridSize * 4);
  let pOff = 0;
  for (let py = 1; py <= gridSize; py++) {
    const rowOff = py * stride;
    for (let px = 1; px <= gridSize; px++) {
      const elev = elevGrid[rowOff + px];
      const dx = (elevGrid[rowOff + px + 1] - elevGrid[rowOff + px - 1]) / (2 * cellMeters);
      const dy = (elevGrid[rowOff + stride + px] - elevGrid[rowOff - stride + px]) / (2 * cellMeters);
      const shade = Math.max(0.68, Math.min(1.26, 0.96 - dx * 0.42 + dy * 0.36));

      let r = 22;
      let g = 53;
      let b = 77;
      if (mode === 'night') {
        const v = Math.min(52, Math.max(14, Math.round(14 + elev * 0.012)));
        r = v;
        g = v + 8;
        b = v + 20;
      } else if (mode === 'default') {
        if (elev < 40) {
          r = 182; g = 213; b = 232;
        } else if (elev < 450) {
          r = 216; g = 226; b = 213;
        } else if (elev < 1100) {
          r = 207; g = 216; b = 199;
        } else if (elev < 2200) {
          r = 200; g = 195; b = 184;
        } else {
          r = 229; g = 231; b = 235;
        }
      } else if (mode === 'topo') {
        if (elev < 40) {
          r = 158; g = 199; b = 226;
        } else if (elev < 500) {
          r = 184; g = 212; b = 163;
        } else if (elev < 1200) {
          r = 215; g = 214; b = 161;
        } else if (elev < 2400) {
          r = 197; g = 173; b = 139;
        } else {
          r = 234; g = 236; b = 239;
        }
      } else {
        if (elev < 30) {
          r = 22; g = 53; b = 77;
        } else if (elev < 420) {
          r = 45; g = 71; b = 57;
        } else if (elev < 900) {
          r = 59; g = 82; b = 57;
        } else if (elev < 1650) {
          r = 79; g = 90; b = 68;
        } else if (elev < 2700) {
          r = 102; g = 99; b = 88;
        } else {
          r = 207; g = 214; b = 220;
        }
      }
      const s = elev < 30 ? 1 : shade;
      out[pOff] = Math.min(255, Math.max(0, Math.round(r * s)));
      out[pOff + 1] = Math.min(255, Math.max(0, Math.round(g * s)));
      out[pOff + 2] = Math.min(255, Math.max(0, Math.round(b * s)));
      out[pOff + 3] = 255;
      pOff += 4;
    }
  }
  return out;
}

test('WASM binary validates and instantiates all 7 compute kernels', () => {
  const bytes = getWasmModuleBytes();
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  assert.ok(bytes.byteLength > 200 && bytes.byteLength < 12288, `unexpected size ${bytes.byteLength}`);
  assert.equal(WebAssembly.validate(copy), true, 'WASM module failed WebAssembly.validate');
  assert.equal(isWasmActive(), true);
  const status = getWasmKernelStatus();
  assert.equal(status.active, true);
  assert.equal(status.error, null);
  assert.equal(status.kernels.length, 7);
});

test('WASM bilinearSampleTerrariumRgba matches JS reference across 256x256 and non-square DEM tiles', () => {
  const tile256 = buildTerrariumTile(256, 256);
  const wasmOut = bilinearSampleTerrariumRgba(tile256, 256, 256, TERRAIN_HEIGHTMAP_SIZE, -420);
  const jsOut = bilinearSampleTerrariumRgbaJs(tile256, 256, 256, TERRAIN_HEIGHTMAP_SIZE, -420);
  assert.equal(wasmOut.length, jsOut.length);
  let maxErr = 0;
  for (let i = 0; i < wasmOut.length; i++) {
    maxErr = Math.max(maxErr, Math.abs(wasmOut[i] - jsOut[i]));
  }
  assert.ok(maxErr < 1e-3, `Expected near-exact parity, got maxErr=${maxErr}`);

  // Non-square 37x19 tile with negative clamping verification
  const tileRect = buildTerrariumTile(37, 19);
  const subFloorRaw = Math.round((-900 + 32768) * 256);
  tileRect[0] = (subFloorRaw >> 16) & 255;
  tileRect[1] = (subFloorRaw >> 8) & 255;
  tileRect[2] = subFloorRaw & 255;
  const wasmRect = bilinearSampleTerrariumRgba(tileRect, 37, 19, 17, -420);
  const jsRect = bilinearSampleTerrariumRgbaJs(tileRect, 37, 19, 17, -420);
  assert.equal(wasmRect[0], -420);
  assert.equal(jsRect[0], -420);
  for (let i = 0; i < wasmRect.length; i++) {
    assert.ok(Math.abs(wasmRect[i] - jsRect[i]) < 1e-3);
  }
});

test('WASM upscaleParentHeightmapSubquadrant matches JS reference and preserves seamless child borders', () => {
  const dem = buildTerrariumTile(64, 64);
  const parent = bilinearSampleTerrariumRgba(dem, 64, 64, TERRAIN_HEIGHTMAP_SIZE);
  const wasmLeft = wasmUpscaleParentSubquadrant(parent, TERRAIN_HEIGHTMAP_SIZE, 0, 1, 0.5);
  assert.ok(wasmLeft !== null);
  const jsLeft = upscaleParentHeightmapSubquadrantJs(parent, TERRAIN_HEIGHTMAP_SIZE, 0, 1, 0, 0, 2);
  const wasmRight = wasmUpscaleParentSubquadrant(parent, TERRAIN_HEIGHTMAP_SIZE, 1, 1, 0.5);
  assert.ok(wasmRight !== null);
  for (let i = 0; i < wasmLeft.length; i++) {
    assert.ok(Math.abs(wasmLeft[i] - jsLeft[i]) < 1e-3);
  }
  for (let row = 0; row < TERRAIN_HEIGHTMAP_SIZE; row++) {
    assert.ok(
      Math.abs(wasmLeft[row * TERRAIN_HEIGHTMAP_SIZE + 32] - wasmRight[row * TERRAIN_HEIGHTMAP_SIZE]) <
        1e-3,
    );
  }
  // Verify public wrapper routing matches seamlessly
  const routed = upscaleParentHeightmapSubquadrant(parent, TERRAIN_HEIGHTMAP_SIZE, 0, 1, 0, 0, 2);
  assert.ok(Math.abs(routed[544] - wasmLeft[544]) < 1e-3);
});

test('WASM computeTileEdgeLumaStats and applyImageryTileSeamFeather match JS reference byte-for-byte', () => {
  const srcA = buildTexturedRgbaTile(256, 256);
  const wasmStats = wasmComputeTileEdgeLumaStats(srcA, 256, 256, 6);
  assert.ok(wasmStats !== null);
  const jsStats = computeTileEdgeLumaStatsJs(srcA, 256, 256, 6);
  assert.ok(Math.abs(wasmStats.meanR - jsStats.meanR) < 1e-9);
  assert.ok(Math.abs(wasmStats.meanG - jsStats.meanG) < 1e-9);
  assert.ok(Math.abs(wasmStats.meanB - jsStats.meanB) < 1e-9);
  assert.ok(Math.abs(wasmStats.meanLuma - jsStats.meanLuma) < 1e-9);

  // Empty alpha tile returns neutral 128 default
  const transparent = new Uint8ClampedArray(16 * 16 * 4);
  const emptyStats = computeTileEdgeLumaStats(transparent, 16, 16, 2);
  assert.equal(emptyStats.meanLuma, 128);

  // Seam feather parity including interior untouched pixels
  const target = {
    meanR: wasmStats.meanR + 40,
    meanG: wasmStats.meanG - 35,
    meanB: wasmStats.meanB + 25,
  };
  const wasmBuf = new Uint8ClampedArray(srcA);
  const jsBuf = new Uint8ClampedArray(srcA);
  applyImageryTileSeamFeather(wasmBuf, 256, 256, target, 12, 0.36, wasmStats);

  const clampedR = Math.max(-28, Math.min(28, target.meanR - jsStats.meanR)) * 0.36;
  const clampedG = Math.max(-28, Math.min(28, target.meanG - jsStats.meanG)) * 0.36;
  const clampedB = Math.max(-28, Math.min(28, target.meanB - jsStats.meanB)) * 0.36;
  const lut = new Float32Array(12);
  for (let d = 0; d < 12; d++) {
    lut[d] = 0.5 * (1 + Math.cos((d / 12) * Math.PI));
  }
  applyImageryTileSeamFeatherWithLutJs(jsBuf, 256, 256, clampedR, clampedG, clampedB, lut, 12);

  let maxByteDiff = 0;
  for (let i = 0; i < wasmBuf.length; i++) {
    maxByteDiff = Math.max(maxByteDiff, Math.abs(wasmBuf[i] - jsBuf[i]));
  }
  assert.ok(maxByteDiff <= 1, `Expected <=1 byte rounding diff, got ${maxByteDiff}`);
  // Ensure center pixel was untouched
  const centerIdx = (128 * 256 + 128) * 4;
  assert.equal(wasmBuf[centerIdx], srcA[centerIdx]);
  assert.equal(wasmBuf[centerIdx + 1], srcA[centerIdx + 1]);
  assert.equal(wasmBuf[centerIdx + 2], srcA[centerIdx + 2]);
});

test('WASM hillshade_tile matches JS reference across all 4 imagery modes', () => {
  const gridSize = 48;
  const stride = gridSize + 2;
  const elev = new Float32Array(stride * stride);
  for (let py = 0; py < stride; py++) {
    for (let px = 0; px < stride; px++) {
      elev[py * stride + px] =
        -10 + py * 62 + Math.sin(px * 0.3) * 420 + Math.cos(py * 0.25) * 380;
    }
  }
  const modes: ImageryMode[] = ['satellite', 'default', 'topo', 'night'];
  for (const mode of modes) {
    const wasmRgba = new Uint8ClampedArray(gridSize * gridSize * 4);
    assert.equal(wasmComputeSlopeHillshadeRgba(elev, gridSize, 120, mode, wasmRgba), true);
    const jsRgba = jsHillshadeTile(elev, gridSize, 120, mode);
    let maxDiff = 0;
    for (let i = 0; i < wasmRgba.length; i++) {
      maxDiff = Math.max(maxDiff, Math.abs(wasmRgba[i] - jsRgba[i]));
    }
    assert.ok(maxDiff <= 1, `Mode ${mode} max byte diff ${maxDiff}`);
  }
});

test('WASM linear memory grows cleanly for oversized 512x512 RGBA buffers (>1 MB)', () => {
  const large = buildTexturedRgbaTile(512, 512);
  const out = bilinearSampleTerrariumRgba(large, 512, 512, 65, -420);
  const jsOut = bilinearSampleTerrariumRgbaJs(large, 512, 512, 65, -420);
  assert.equal(out.length, 65 * 65);
  assert.ok(getWasmKernelStatus().memoryBytes >= 1024 * 1024);
  for (let i = 0; i < out.length; i++) {
    assert.ok(Math.abs(out[i] - jsOut[i]) < 1e-3);
  }
});

test('WASM wind_field_eval matches JS advection and sinusoidal turbulence within tolerance', () => {
  const count = 64;
  const phases = new Float32Array(count);
  const turbFactors = new Float32Array(count);
  const stratumFactors = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    phases[i] = i * 0.41;
    turbFactors[i] = 0.5 + (i % 5) * 0.2;
    stratumFactors[i] = 0.8 + (i % 4) * 0.15;
  }

  const params = {
    simTimeSec: 17.3,
    baseDLatPerSec: 0.00018,
    baseDLngPerSec: -0.00012,
    crossNorth: 0.6,
    crossEast: 0.8,
    turbulence: 0.65,
    baseSlopeVz: 2.1,
    invMetersPerDegLat: 1 / 111320,
    invMetersPerDegLng: 1 / 85000,
    dtSec: 0.05,
  };

  const outDLat = new Float32Array(count);
  const outDLng = new Float32Array(count);
  const outDAlt = new Float32Array(count);
  const ok = wasmEvaluateWindFieldBatch(
    phases,
    turbFactors,
    stratumFactors,
    count,
    params,
    outDLat,
    outDLng,
    outDAlt,
  );
  assert.equal(ok, true);

  let maxLatErr = 0;
  let maxLngErr = 0;
  let maxAltErr = 0;
  for (let i = 0; i < count; i++) {
    const eddyWave = Math.sin(
      params.simTimeSec * (2.2 + params.turbulence * 2.1) + phases[i] + i * 0.17,
    );
    const vertWave =
      Math.cos(params.simTimeSec * (2.8 + params.turbulence * 2.4) + phases[i]) *
      params.turbulence *
      46 *
      turbFactors[i];
    const crossLatMps = eddyWave * params.turbulence * 24 * turbFactors[i];
    const jsDLat =
      (params.baseDLatPerSec * stratumFactors[i] +
        params.crossNorth * crossLatMps * params.invMetersPerDegLat) *
      params.dtSec;
    const jsDLng =
      (params.baseDLngPerSec * stratumFactors[i] +
        params.crossEast * crossLatMps * params.invMetersPerDegLng) *
      params.dtSec;
    const jsDAlt = (params.baseSlopeVz + vertWave) * params.dtSec;

    assert.ok(Number.isFinite(outDLat[i]) && Number.isFinite(outDLng[i]) && Number.isFinite(outDAlt[i]));
    maxLatErr = Math.max(maxLatErr, Math.abs(outDLat[i] - jsDLat));
    maxLngErr = Math.max(maxLngErr, Math.abs(outDLng[i] - jsDLng));
    maxAltErr = Math.max(maxAltErr, Math.abs(outDAlt[i] - jsDAlt));
  }
  assert.ok(maxLatErr < 1e-6, `maxLatErr=${maxLatErr}`);
  assert.ok(maxLngErr < 1e-6, `maxLngErr=${maxLngErr}`);
  assert.ok(maxAltErr < 0.01, `maxAltErr=${maxAltErr}`);
});
