import {
  buildWasmModuleBytes,
  OP,
  VAL_F64,
  VAL_I32,
  type WasmCodeBuilder,
  type WasmFuncDef,
} from './wasmBinary';
import type { ImageryMode } from './types';

interface WasmKernelExports {
  memory: WebAssembly.Memory;
  bilinear_terrarium: (
    srcPtr: number,
    srcW: number,
    srcH: number,
    outPtr: number,
    outSize: number,
    minHeight: number,
  ) => void;
  upscale_subquad: (
    parentPtr: number,
    gridSize: number,
    subX: number,
    subY: number,
    invScale: number,
    outPtr: number,
  ) => void;
  edge_luma_stats: (
    rgbaPtr: number,
    width: number,
    height: number,
    step: number,
    outStatsPtr: number,
  ) => void;
  seam_feather: (
    rgbaPtr: number,
    width: number,
    height: number,
    clampedR: number,
    clampedG: number,
    clampedB: number,
    lutPtr: number,
    band: number,
  ) => void;
  hillshade_tile: (
    elevPtr: number,
    gridSize: number,
    cellMeters: number,
    modeCode: number,
    outRgbaPtr: number,
  ) => void;
  egpws_slice_eval: (
    projectedPtr: number,
    peakElevPtr: number,
    distKmPtr: number,
    count: number,
    groundSpeedMps: number,
    outMetricsPtr: number,
    outSeverityPtr: number,
  ) => void;
  wind_field_eval: (
    phasePtr: number,
    turbFactorPtr: number,
    stratumPtr: number,
    count: number,
    paramsPtr: number,
    outDLatPtr: number,
    outDLngPtr: number,
    outDAltPtr: number,
  ) => void;
}

function emitTerrariumDecode(b: WasmCodeBuilder, idxLocal: number, minHLocal: number): void {
  // r * 256 + g + b / 256 - 32768, clamped to >= minHeight
  b.localGet(idxLocal)
    .i32Load8U(0)
    .op(OP.f64ConvertI32U)
    .f64Const(256)
    .op(OP.f64Mul)
    .localGet(idxLocal)
    .i32Load8U(1)
    .op(OP.f64ConvertI32U)
    .op(OP.f64Add)
    .localGet(idxLocal)
    .i32Load8U(2)
    .op(OP.f64ConvertI32U)
    .f64Const(1 / 256)
    .op(OP.f64Mul)
    .op(OP.f64Add)
    .f64Const(32768)
    .op(OP.f64Sub)
    .localGet(minHLocal)
    .op(OP.f64Max);
}

function emitBlendPixel(
  b: WasmCodeBuilder,
  idxLocal: number,
  tLocal: number,
  crLocal: number,
  cgLocal: number,
  cbLocal: number,
): void {
  // if (rgba[idx + 3] >= 200) update R, G, B with clamped round(ch + delta * t)
  b.localGet(idxLocal).i32Load8U(3).i32Const(200).op(OP.i32GeS).if();

  const updateChannel = (offset: number, deltaLocal: number) => {
    b.localGet(idxLocal)
      .localGet(idxLocal)
      .i32Load8U(offset)
      .op(OP.f64ConvertI32U)
      .localGet(deltaLocal)
      .localGet(tLocal)
      .op(OP.f64Mul)
      .op(OP.f64Add)
      .f64Const(0.5)
      .op(OP.f64Add)
      .op(OP.f64Floor)
      .f64Clamp(0, 255)
      .op(OP.i32TruncF64S)
      .i32Store8(offset);
  };

  updateChannel(0, crLocal);
  updateChannel(1, cgLocal);
  updateChannel(2, cbLocal);
  b.end();
}

function buildKernelDefinitions(): WasmFuncDef[] {
  const bilinearTerrarium: WasmFuncDef = {
    name: 'bilinear_terrarium',
    // 0:srcPtr 1:srcW 2:srcH 3:outPtr 4:outSize 5:minHeight
    params: [VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_F64],
    results: [],
    // 6:row 7:col 8:y0 9:y1 10:x0 11:x1 12:maxSrcX 13:maxSrcY 14:idx
    // 15:invOut 16:v 17:u 18:fy 19:fx 20:h00 21:h10 22:h01 23:h11 24:top 25:bot
    // 26:outRow 27:row0Off 28:row1Off
    locals: [
      VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32,
      VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64,
      VAL_I32, VAL_I32, VAL_I32,
    ],
    build(b) {
      b.localGet(1).i32Const(1).op(OP.i32Sub).localSet(12); // maxSrcX
      b.localGet(2).i32Const(1).op(OP.i32Sub).localSet(13); // maxSrcY
      b.f64Const(1)
        .localGet(4)
        .i32Const(1)
        .op(OP.i32Sub)
        .op(OP.f64ConvertI32S)
        .op(OP.f64Div)
        .localSet(15); // invOut

      b.i32Const(0).localSet(6); // row = 0
      b.block();
      b.loop();
      b.localGet(6).localGet(4).op(OP.i32GeS).brIf(1);

      // v = row * invOut * maxSrcY
      b.localGet(6)
        .op(OP.f64ConvertI32S)
        .localGet(15)
        .op(OP.f64Mul)
        .localGet(13)
        .op(OP.f64ConvertI32S)
        .op(OP.f64Mul)
        .localSet(16);
      b.localGet(16).op(OP.f64Floor).op(OP.i32TruncF64S).localSet(8); // y0
      b.localGet(16).localGet(8).op(OP.f64ConvertI32S).op(OP.f64Sub).localSet(18); // fy

      // y1 = min(maxSrcY, y0 + 1)
      b.localGet(8).i32Const(1).op(OP.i32Add).localTee(9);
      b.localGet(13).op(OP.i32GtS).if();
      b.localGet(13).localSet(9);
      b.end();

      b.localGet(8).localGet(1).op(OP.i32Mul).localSet(27); // row0Off = y0 * srcW
      b.localGet(9).localGet(1).op(OP.i32Mul).localSet(28); // row1Off = y1 * srcW
      b.localGet(6).localGet(4).op(OP.i32Mul).localSet(26); // outRow = row * outSize

      b.i32Const(0).localSet(7); // col = 0
      b.block();
      b.loop();
      b.localGet(7).localGet(4).op(OP.i32GeS).brIf(1);

      // u = col * invOut * maxSrcX
      b.localGet(7)
        .op(OP.f64ConvertI32S)
        .localGet(15)
        .op(OP.f64Mul)
        .localGet(12)
        .op(OP.f64ConvertI32S)
        .op(OP.f64Mul)
        .localSet(17);
      b.localGet(17).op(OP.f64Floor).op(OP.i32TruncF64S).localSet(10); // x0
      b.localGet(17).localGet(10).op(OP.f64ConvertI32S).op(OP.f64Sub).localSet(19); // fx

      // x1 = min(maxSrcX, x0 + 1)
      b.localGet(10).i32Const(1).op(OP.i32Add).localTee(11);
      b.localGet(12).op(OP.i32GtS).if();
      b.localGet(12).localSet(11);
      b.end();

      // h00
      b.localGet(0).localGet(27).localGet(10).op(OP.i32Add).i32Const(4).op(OP.i32Mul).op(OP.i32Add).localSet(14);
      emitTerrariumDecode(b, 14, 5);
      b.localSet(20);
      // h10
      b.localGet(0).localGet(27).localGet(11).op(OP.i32Add).i32Const(4).op(OP.i32Mul).op(OP.i32Add).localSet(14);
      emitTerrariumDecode(b, 14, 5);
      b.localSet(21);
      // h01
      b.localGet(0).localGet(28).localGet(10).op(OP.i32Add).i32Const(4).op(OP.i32Mul).op(OP.i32Add).localSet(14);
      emitTerrariumDecode(b, 14, 5);
      b.localSet(22);
      // h11
      b.localGet(0).localGet(28).localGet(11).op(OP.i32Add).i32Const(4).op(OP.i32Mul).op(OP.i32Add).localSet(14);
      emitTerrariumDecode(b, 14, 5);
      b.localSet(23);

      // top = h00 + (h10 - h00) * fx
      b.localGet(20)
        .localGet(21)
        .localGet(20)
        .op(OP.f64Sub)
        .localGet(19)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .localSet(24);
      // bot = h01 + (h11 - h01) * fx
      b.localGet(22)
        .localGet(23)
        .localGet(22)
        .op(OP.f64Sub)
        .localGet(19)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .localSet(25);

      // out[outRow + col] = f32(top + (bot - top) * fy)
      b.localGet(3)
        .localGet(26)
        .localGet(7)
        .op(OP.i32Add)
        .i32Const(4)
        .op(OP.i32Mul)
        .op(OP.i32Add)
        .localGet(24)
        .localGet(25)
        .localGet(24)
        .op(OP.f64Sub)
        .localGet(18)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .op(OP.f32DemoteF64)
        .f32Store(0);

      b.localGet(7).i32Const(1).op(OP.i32Add).localSet(7);
      b.br(0);
      b.end();
      b.end();

      b.localGet(6).i32Const(1).op(OP.i32Add).localSet(6);
      b.br(0);
      b.end();
      b.end();
    },
  };

  const upscaleSubquad: WasmFuncDef = {
    name: 'upscale_subquad',
    // 0:parentPtr 1:gridSize 2:subX 3:subY 4:invScale 5:outPtr
    params: [VAL_I32, VAL_I32, VAL_F64, VAL_F64, VAL_F64, VAL_I32],
    results: [],
    // 6:row 7:col 8:maxIdx 9:y0 10:y1 11:x0 12:x1 13:row0Off 14:row1Off 15:outRow
    // 16:invSpan 17:maxIdxF 18:py 19:px 20:fy 21:fx 22:h00 23:h10 24:h01 25:h11 26:top 27:bot
    locals: [
      VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32,
      VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64,
    ],
    build(b) {
      b.localGet(1).i32Const(1).op(OP.i32Sub).localSet(8); // maxIdx
      b.localGet(8).op(OP.f64ConvertI32S).localSet(17); // maxIdxF
      b.f64Const(1).localGet(17).op(OP.f64Div).localSet(16); // invSpan

      b.i32Const(0).localSet(6);
      b.block();
      b.loop();
      b.localGet(6).localGet(1).op(OP.i32GeS).brIf(1);

      // py = clamp((subY + row * invSpan) * invScale, 0, 1) * maxIdxF
      b.localGet(3)
        .localGet(6)
        .op(OP.f64ConvertI32S)
        .localGet(16)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .localGet(4)
        .op(OP.f64Mul)
        .f64Clamp(0, 1)
        .localGet(17)
        .op(OP.f64Mul)
        .localSet(18);
      b.localGet(18).op(OP.f64Floor).op(OP.i32TruncF64S).localSet(9);
      b.localGet(18).localGet(9).op(OP.f64ConvertI32S).op(OP.f64Sub).localSet(20);
      b.localGet(9).i32Const(1).op(OP.i32Add).localTee(10);
      b.localGet(8).op(OP.i32GtS).if();
      b.localGet(8).localSet(10);
      b.end();

      b.localGet(9).localGet(1).op(OP.i32Mul).localSet(13);
      b.localGet(10).localGet(1).op(OP.i32Mul).localSet(14);
      b.localGet(6).localGet(1).op(OP.i32Mul).localSet(15);

      b.i32Const(0).localSet(7);
      b.block();
      b.loop();
      b.localGet(7).localGet(1).op(OP.i32GeS).brIf(1);

      // px = clamp((subX + col * invSpan) * invScale, 0, 1) * maxIdxF
      b.localGet(2)
        .localGet(7)
        .op(OP.f64ConvertI32S)
        .localGet(16)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .localGet(4)
        .op(OP.f64Mul)
        .f64Clamp(0, 1)
        .localGet(17)
        .op(OP.f64Mul)
        .localSet(19);
      b.localGet(19).op(OP.f64Floor).op(OP.i32TruncF64S).localSet(11);
      b.localGet(19).localGet(11).op(OP.f64ConvertI32S).op(OP.f64Sub).localSet(21);
      b.localGet(11).i32Const(1).op(OP.i32Add).localTee(12);
      b.localGet(8).op(OP.i32GtS).if();
      b.localGet(8).localSet(12);
      b.end();

      const loadParent = (rowOffLocal: number, xLocal: number, dstLocal: number) => {
        b.localGet(0)
          .localGet(rowOffLocal)
          .localGet(xLocal)
          .op(OP.i32Add)
          .i32Const(4)
          .op(OP.i32Mul)
          .op(OP.i32Add)
          .f32Load(0)
          .op(OP.f64PromoteF32)
          .localSet(dstLocal);
      };

      loadParent(13, 11, 22);
      loadParent(13, 12, 23);
      loadParent(14, 11, 24);
      loadParent(14, 12, 25);

      b.localGet(22)
        .localGet(23)
        .localGet(22)
        .op(OP.f64Sub)
        .localGet(21)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .localSet(26);
      b.localGet(24)
        .localGet(25)
        .localGet(24)
        .op(OP.f64Sub)
        .localGet(21)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .localSet(27);

      b.localGet(5)
        .localGet(15)
        .localGet(7)
        .op(OP.i32Add)
        .i32Const(4)
        .op(OP.i32Mul)
        .op(OP.i32Add)
        .localGet(26)
        .localGet(27)
        .localGet(26)
        .op(OP.f64Sub)
        .localGet(20)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .op(OP.f32DemoteF64)
        .f32Store(0);

      b.localGet(7).i32Const(1).op(OP.i32Add).localSet(7);
      b.br(0);
      b.end();
      b.end();

      b.localGet(6).i32Const(1).op(OP.i32Add).localSet(6);
      b.br(0);
      b.end();
      b.end();
    },
  };

  const edgeLumaStats: WasmFuncDef = {
    name: 'edge_luma_stats',
    // 0:rgbaPtr 1:width 2:height 3:step 4:outStatsPtr
    params: [VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32],
    results: [],
    // 5:x 6:y 7:idx 8:botRowOff 9:rightColOff 10:count
    // 11:sumR 12:sumG 13:sumB 14:meanR 15:meanG 16:meanB 17:invCount
    locals: [
      VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32,
      VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64,
    ],
    build(b) {
      b.localGet(2).i32Const(1).op(OP.i32Sub).localGet(1).op(OP.i32Mul).localSet(8); // (h - 1) * w
      b.localGet(1).i32Const(1).op(OP.i32Sub).localSet(9); // w - 1
      b.i32Const(0).localSet(10);
      b.f64Const(0).localSet(11);
      b.f64Const(0).localSet(12);
      b.f64Const(0).localSet(13);

      const accumPixel = (addrExpr: () => void) => {
        addrExpr();
        b.localTee(7).i32Load8U(3).i32Const(200).op(OP.i32GeS).if();
        b.localGet(11).localGet(7).i32Load8U(0).op(OP.f64ConvertI32U).op(OP.f64Add).localSet(11);
        b.localGet(12).localGet(7).i32Load8U(1).op(OP.f64ConvertI32U).op(OP.f64Add).localSet(12);
        b.localGet(13).localGet(7).i32Load8U(2).op(OP.f64ConvertI32U).op(OP.f64Add).localSet(13);
        b.localGet(10).i32Const(1).op(OP.i32Add).localSet(10);
        b.end();
      };

      // Top & bottom edges
      b.i32Const(0).localSet(5);
      b.block();
      b.loop();
      b.localGet(5).localGet(1).op(OP.i32GeS).brIf(1);
      accumPixel(() => b.localGet(0).localGet(5).i32Const(4).op(OP.i32Mul).op(OP.i32Add));
      accumPixel(() => b.localGet(0).localGet(8).localGet(5).op(OP.i32Add).i32Const(4).op(OP.i32Mul).op(OP.i32Add));
      b.localGet(5).localGet(3).op(OP.i32Add).localSet(5);
      b.br(0);
      b.end();
      b.end();

      // Left & right interior edges
      b.localGet(3).localSet(6);
      b.block();
      b.loop();
      b.localGet(6).localGet(2).i32Const(1).op(OP.i32Sub).op(OP.i32GeS).brIf(1);
      accumPixel(() => b.localGet(0).localGet(6).localGet(1).op(OP.i32Mul).i32Const(4).op(OP.i32Mul).op(OP.i32Add));
      accumPixel(() =>
        b
          .localGet(0)
          .localGet(6)
          .localGet(1)
          .op(OP.i32Mul)
          .localGet(9)
          .op(OP.i32Add)
          .i32Const(4)
          .op(OP.i32Mul)
          .op(OP.i32Add),
      );
      b.localGet(6).localGet(3).op(OP.i32Add).localSet(6);
      b.br(0);
      b.end();
      b.end();

      b.localGet(10).op(OP.i32Eqz).if();
      b.localGet(4).f64Const(128).f64Store(0);
      b.localGet(4).f64Const(128).f64Store(8);
      b.localGet(4).f64Const(128).f64Store(16);
      b.localGet(4).f64Const(128).f64Store(24);
      b.else();
      b.f64Const(1).localGet(10).op(OP.f64ConvertI32S).op(OP.f64Div).localSet(17);
      b.localGet(11).localGet(17).op(OP.f64Mul).localSet(14);
      b.localGet(12).localGet(17).op(OP.f64Mul).localSet(15);
      b.localGet(13).localGet(17).op(OP.f64Mul).localSet(16);
      b.localGet(4).localGet(14).f64Store(0);
      b.localGet(4).localGet(15).f64Store(8);
      b.localGet(4).localGet(16).f64Store(16);
      b.localGet(4)
        .localGet(14)
        .f64Const(0.299)
        .op(OP.f64Mul)
        .localGet(15)
        .f64Const(0.587)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .localGet(16)
        .f64Const(0.114)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .f64Store(24);
      b.end();
    },
  };

  const seamFeather: WasmFuncDef = {
    name: 'seam_feather',
    // 0:rgbaPtr 1:width 2:height 3:clampedR 4:clampedG 5:clampedB 6:lutPtr 7:band
    params: [VAL_I32, VAL_I32, VAL_I32, VAL_F64, VAL_F64, VAL_F64, VAL_I32, VAL_I32],
    results: [],
    // 8:y 9:x 10:d 11:dx 12:edgeDist 13:topRow 14:botRow 15:rowOff 16:innerEndY 17:idx 18:t
    locals: [
      VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32,
      VAL_F64,
    ],
    build(b) {
      // Top & bottom full-width feather strips
      b.i32Const(0).localSet(8);
      b.block();
      b.loop();
      b.localGet(8).localGet(7).op(OP.i32GeS).brIf(1);

      b.localGet(8).localGet(1).op(OP.i32Mul).localSet(13); // topRow
      b.localGet(2).i32Const(1).op(OP.i32Sub).localGet(8).op(OP.i32Sub).localGet(1).op(OP.i32Mul).localSet(14); // botRow

      b.i32Const(0).localSet(9);
      b.block();
      b.loop();
      b.localGet(9).localGet(1).op(OP.i32GeS).brIf(1);

      // dx = min(x, width - 1 - x)
      b.localGet(1).i32Const(1).op(OP.i32Sub).localGet(9).op(OP.i32Sub).localSet(11);
      b.localGet(9).localGet(11).op(OP.i32LtS).if();
      b.localGet(9).localSet(11);
      b.end();
      // edgeDist = min(dx, y)
      b.localGet(11).localGet(8).op(OP.i32LtS).if();
      b.localGet(11).localSet(12);
      b.else();
      b.localGet(8).localSet(12);
      b.end();

      // t = lut[edgeDist]
      b.localGet(6).localGet(12).i32Const(4).op(OP.i32Mul).op(OP.i32Add).f32Load(0).op(OP.f64PromoteF32).localSet(18);

      // Top pixel
      b.localGet(0).localGet(13).localGet(9).op(OP.i32Add).i32Const(4).op(OP.i32Mul).op(OP.i32Add).localSet(17);
      emitBlendPixel(b, 17, 18, 3, 4, 5);
      // Bottom pixel
      b.localGet(0).localGet(14).localGet(9).op(OP.i32Add).i32Const(4).op(OP.i32Mul).op(OP.i32Add).localSet(17);
      emitBlendPixel(b, 17, 18, 3, 4, 5);

      b.localGet(9).i32Const(1).op(OP.i32Add).localSet(9);
      b.br(0);
      b.end();
      b.end();

      b.localGet(8).i32Const(1).op(OP.i32Add).localSet(8);
      b.br(0);
      b.end();
      b.end();

      // Left & right interior strips
      b.localGet(2).localGet(7).op(OP.i32Sub).localSet(16); // innerEndY = height - band
      b.localGet(7).localSet(8); // y = band
      b.block();
      b.loop();
      b.localGet(8).localGet(16).op(OP.i32GeS).brIf(1);

      b.localGet(8).localGet(1).op(OP.i32Mul).localSet(15); // rowOff = y * width
      b.i32Const(0).localSet(10); // d = 0
      b.block();
      b.loop();
      b.localGet(10).localGet(7).op(OP.i32GeS).brIf(1);

      b.localGet(6).localGet(10).i32Const(4).op(OP.i32Mul).op(OP.i32Add).f32Load(0).op(OP.f64PromoteF32).localSet(18);
      // Left pixel
      b.localGet(0).localGet(15).localGet(10).op(OP.i32Add).i32Const(4).op(OP.i32Mul).op(OP.i32Add).localSet(17);
      emitBlendPixel(b, 17, 18, 3, 4, 5);
      // Right pixel
      b.localGet(0)
        .localGet(15)
        .localGet(1)
        .i32Const(1)
        .op(OP.i32Sub)
        .localGet(10)
        .op(OP.i32Sub)
        .op(OP.i32Add)
        .i32Const(4)
        .op(OP.i32Mul)
        .op(OP.i32Add)
        .localSet(17);
      emitBlendPixel(b, 17, 18, 3, 4, 5);

      b.localGet(10).i32Const(1).op(OP.i32Add).localSet(10);
      b.br(0);
      b.end();
      b.end();

      b.localGet(8).i32Const(1).op(OP.i32Add).localSet(8);
      b.br(0);
      b.end();
      b.end();
    },
  };

  const hillshadeTile: WasmFuncDef = {
    name: 'hillshade_tile',
    // 0:elevPtr 1:gridSize 2:cellMeters 3:modeCode (0:sat,1:default,2:topo,3:night) 4:outRgbaPtr
    params: [VAL_I32, VAL_I32, VAL_F64, VAL_I32, VAL_I32],
    results: [],
    // 5:py 6:px 7:stride 8:rowOff 9:pOff 10:r 11:g 12:bl
    // 13:elev 14:dx 15:dy 16:shade 17:invTwoCell 18:nv
    locals: [
      VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32,
      VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64,
      VAL_I32,
    ],
    build(b) {
      b.localGet(1).i32Const(2).op(OP.i32Add).localSet(7); // stride = gridSize + 2
      b.f64Const(0.5).localGet(2).op(OP.f64Div).localSet(17); // 1 / (2 * cellMeters)
      b.i32Const(0).localSet(9); // pOff = 0

      const setRgb = (rv: number, gv: number, bv: number) => {
        b.i32Const(rv).localSet(10);
        b.i32Const(gv).localSet(11);
        b.i32Const(bv).localSet(12);
      };

      const loadElev = (idxOffsetExpr: () => void) => {
        b.localGet(0);
        idxOffsetExpr();
        b.i32Const(4).op(OP.i32Mul).op(OP.i32Add).f32Load(0).op(OP.f64PromoteF32);
      };

      b.i32Const(1).localSet(5); // py = 1
      b.block();
      b.loop();
      b.localGet(5).localGet(1).op(OP.i32GtS).brIf(1);

      b.localGet(5).localGet(7).op(OP.i32Mul).localSet(8); // rowOff = py * stride
      b.i32Const(1).localSet(6); // px = 1
      b.block();
      b.loop();
      b.localGet(6).localGet(1).op(OP.i32GtS).brIf(1);

      // elev = grid[rowOff + px]
      loadElev(() => b.localGet(8).localGet(6).op(OP.i32Add));
      b.localSet(13);

      // dx = (grid[rowOff + px + 1] - grid[rowOff + px - 1]) * invTwoCell
      loadElev(() => b.localGet(8).localGet(6).op(OP.i32Add).i32Const(1).op(OP.i32Add));
      loadElev(() => b.localGet(8).localGet(6).op(OP.i32Add).i32Const(1).op(OP.i32Sub));
      b.op(OP.f64Sub).localGet(17).op(OP.f64Mul).localSet(14);

      // dy = (grid[rowOff + stride + px] - grid[rowOff - stride + px]) * invTwoCell
      loadElev(() => b.localGet(8).localGet(7).op(OP.i32Add).localGet(6).op(OP.i32Add));
      loadElev(() => b.localGet(8).localGet(7).op(OP.i32Sub).localGet(6).op(OP.i32Add));
      b.op(OP.f64Sub).localGet(17).op(OP.f64Mul).localSet(15);

      // shade = elev < 30 ? 1.0 : clamp(0.96 - dx * 0.42 + dy * 0.36, 0.68, 1.26)
      b.localGet(13).f64Const(30).op(OP.f64Lt).if();
      b.f64Const(1).localSet(16);
      b.else();
      b.f64Const(0.96)
        .localGet(14)
        .f64Const(0.42)
        .op(OP.f64Mul)
        .op(OP.f64Sub)
        .localGet(15)
        .f64Const(0.36)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .f64Clamp(0.68, 1.26)
        .localSet(16);
      b.end();

      // Mode color ramps matching tileCache.ts writeElevationRgba exactly
      b.localGet(3).i32Const(3).op(OP.i32Eq).if(); // night
      b.f64Const(14)
        .localGet(13)
        .f64Const(0.012)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .f64Const(0.5)
        .op(OP.f64Add)
        .op(OP.f64Floor)
        .f64Clamp(14, 52)
        .op(OP.i32TruncF64S)
        .localTee(18)
        .localSet(10);
      b.localGet(18).i32Const(8).op(OP.i32Add).localSet(11);
      b.localGet(18).i32Const(20).op(OP.i32Add).localSet(12);
      b.else();

      b.localGet(3).i32Const(1).op(OP.i32Eq).if(); // default
      b.localGet(13).f64Const(40).op(OP.f64Lt).if();
      setRgb(182, 213, 232);
      b.else();
      b.localGet(13).f64Const(450).op(OP.f64Lt).if();
      setRgb(216, 226, 213);
      b.else();
      b.localGet(13).f64Const(1100).op(OP.f64Lt).if();
      setRgb(207, 216, 199);
      b.else();
      b.localGet(13).f64Const(2200).op(OP.f64Lt).if();
      setRgb(200, 195, 184);
      b.else();
      setRgb(229, 231, 235);
      b.end();
      b.end();
      b.end();
      b.end();
      b.else();

      b.localGet(3).i32Const(2).op(OP.i32Eq).if(); // topo
      b.localGet(13).f64Const(40).op(OP.f64Lt).if();
      setRgb(158, 199, 226);
      b.else();
      b.localGet(13).f64Const(500).op(OP.f64Lt).if();
      setRgb(184, 212, 163);
      b.else();
      b.localGet(13).f64Const(1200).op(OP.f64Lt).if();
      setRgb(215, 214, 161);
      b.else();
      b.localGet(13).f64Const(2400).op(OP.f64Lt).if();
      setRgb(197, 173, 139);
      b.else();
      setRgb(234, 236, 239);
      b.end();
      b.end();
      b.end();
      b.end();
      b.else(); // satellite
      b.localGet(13).f64Const(30).op(OP.f64Lt).if();
      setRgb(22, 53, 77);
      b.else();
      b.localGet(13).f64Const(420).op(OP.f64Lt).if();
      setRgb(45, 71, 57);
      b.else();
      b.localGet(13).f64Const(900).op(OP.f64Lt).if();
      setRgb(59, 82, 57);
      b.else();
      b.localGet(13).f64Const(1650).op(OP.f64Lt).if();
      setRgb(79, 90, 68);
      b.else();
      b.localGet(13).f64Const(2700).op(OP.f64Lt).if();
      setRgb(102, 99, 88);
      b.else();
      setRgb(207, 214, 220);
      b.end();
      b.end();
      b.end();
      b.end();
      b.end();
      b.end(); // topo else
      b.end(); // default else
      b.end(); // night else

      const writeShaded = (chLocal: number, offset: number) => {
        b.localGet(4)
          .localGet(9)
          .op(OP.i32Add)
          .localGet(chLocal)
          .op(OP.f64ConvertI32S)
          .localGet(16)
          .op(OP.f64Mul)
          .f64Const(0.5)
          .op(OP.f64Add)
          .op(OP.f64Floor)
          .f64Clamp(0, 255)
          .op(OP.i32TruncF64S)
          .i32Store8(offset);
      };

      writeShaded(10, 0);
      writeShaded(11, 1);
      writeShaded(12, 2);
      b.localGet(4).localGet(9).op(OP.i32Add).i32Const(255).i32Store8(3);

      b.localGet(9).i32Const(4).op(OP.i32Add).localSet(9);
      b.localGet(6).i32Const(1).op(OP.i32Add).localSet(6);
      b.br(0);
      b.end();
      b.end();

      b.localGet(5).i32Const(1).op(OP.i32Add).localSet(5);
      b.br(0);
      b.end();
      b.end();
    },
  };

  const egpwsSliceEval: WasmFuncDef = {
    name: 'egpws_slice_eval',
    // 0:projPtr 1:peakPtr 2:distKmPtr 3:count 4:groundSpeedMps 5:outMetricsPtr 6:outSevPtr
    params: [VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_F64, VAL_I32, VAL_I32],
    results: [],
    // 7:i 8:ttiFound 9:proj 10:peak 11:distKm 12:clear 13:prevClear 14:prevDistKm
    // 15:minClear 16:maxElev 17:peakDist 18:tti 19:frac 20:denom 21:sev
    locals: [
      VAL_I32, VAL_I32,
      VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64,
      VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64,
      VAL_I32,
    ],
    build(b) {
      b.i32Const(0).localSet(7); // i = 0
      b.i32Const(0).localSet(8); // ttiFound = 0
      b.f64Const(1e12).localSet(15); // minClear = huge
      b.f64Const(0).localSet(16); // maxElev = 0
      b.f64Const(0).localSet(17); // peakDist = 0
      b.f64Const(-1).localSet(18); // tti = -1
      b.f64Const(0).localSet(13); // prevClear = 0
      b.f64Const(0).localSet(14); // prevDistKm = 0

      b.block();
      b.loop();
      b.localGet(7).localGet(3).op(OP.i32GeS).brIf(1);

      // Load projectedAltM, corridorPeakElevM, distanceKm
      b.localGet(0).localGet(7).i32Const(4).op(OP.i32Mul).op(OP.i32Add).f32Load(0).op(OP.f64PromoteF32).localSet(9);
      b.localGet(1).localGet(7).i32Const(4).op(OP.i32Mul).op(OP.i32Add).f32Load(0).op(OP.f64PromoteF32).localSet(10);
      b.localGet(2).localGet(7).i32Const(4).op(OP.i32Mul).op(OP.i32Add).f32Load(0).op(OP.f64PromoteF32).localSet(11);

      // clear = proj - peak
      b.localGet(9).localGet(10).op(OP.f64Sub).localSet(12);

      // if (clear < minClear) minClear = clear
      b.localGet(12).localGet(15).op(OP.f64Lt).if();
      b.localGet(12).localSet(15);
      b.end();

      // if (peak >= maxElev) { maxElev = peak; peakDist = distKm; }
      b.localGet(10).localGet(16).op(OP.f64Ge).if();
      b.localGet(10).localSet(16);
      b.localGet(11).localSet(17);
      b.end();

      // if (!ttiFound && clear <= 0 && i > 0) interpolate TTI
      b.localGet(8).op(OP.i32Eqz).if();
      b.localGet(12).f64Const(0).op(OP.f64Le).if();
      b.localGet(7).i32Const(0).op(OP.i32GtS).if();
      b.localGet(13).localGet(12).op(OP.f64Sub).localSet(20); // denom = prevClear - clear
      b.f64Const(0).localSet(19);
      b.localGet(20).f64Const(0.001).op(OP.f64Gt).if();
      b.localGet(13).localGet(20).op(OP.f64Div).f64Clamp(0, 1).localSet(19);
      b.end();
      // interpDistM = (prevDistKm + (distKm - prevDistKm) * frac) * 1000
      b.localGet(14)
        .localGet(11)
        .localGet(14)
        .op(OP.f64Sub)
        .localGet(19)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .f64Const(1000)
        .op(OP.f64Mul)
        .localGet(4)
        .op(OP.f64Div)
        .f64Const(0.5)
        .op(OP.f64Add)
        .op(OP.f64Floor)
        .f64Const(1)
        .op(OP.f64Max)
        .localSet(18);
      b.i32Const(1).localSet(8);
      b.end();
      b.end();
      b.end();

      // sev = clear < 120 ? 2 : clear < 320 ? 1 : 0
      b.i32Const(0).localSet(21);
      b.localGet(12).f64Const(320).op(OP.f64Lt).if();
      b.i32Const(1).localSet(21);
      b.end();
      b.localGet(12).f64Const(120).op(OP.f64Lt).if();
      b.i32Const(2).localSet(21);
      b.end();
      b.localGet(6).localGet(7).op(OP.i32Add).localGet(21).i32Store8(0);

      b.localGet(12).localSet(13); // prevClear = clear
      b.localGet(11).localSet(14); // prevDistKm = distKm
      b.localGet(7).i32Const(1).op(OP.i32Add).localSet(7);
      b.br(0);
      b.end();
      b.end();

      b.localGet(5).localGet(15).f64Store(0);
      b.localGet(5).localGet(16).f64Store(8);
      b.localGet(5).localGet(17).f64Store(16);
      b.localGet(5).localGet(18).f64Store(24);
    },
  };

  const emitFastSin = (
    b: WasmCodeBuilder,
    angleLocal: number,
    tmpULocal: number,
    tmpYLocal: number,
    outLocal: number,
  ) => {
    // Fast smooth sin(x) using normalized wrap [-1,1] + parabolic refinement (max error < 0.0011)
    // u = angle * (1 / (2*PI)); u = u - floor(u + 0.5); t = u * 2
    b.localGet(angleLocal)
      .f64Const(1 / (Math.PI * 2))
      .op(OP.f64Mul)
      .localTee(tmpULocal)
      .f64Const(0.5)
      .op(OP.f64Add)
      .op(OP.f64Floor)
      .localSet(tmpYLocal);
    b.localGet(tmpULocal)
      .localGet(tmpYLocal)
      .op(OP.f64Sub)
      .f64Const(2)
      .op(OP.f64Mul)
      .localSet(tmpULocal); // t in [-1, 1]
    // y = 4 * t * (1 - abs(t))
    b.f64Const(4)
      .localGet(tmpULocal)
      .op(OP.f64Mul)
      .f64Const(1)
      .localGet(tmpULocal)
      .op(OP.f64Abs)
      .op(OP.f64Sub)
      .op(OP.f64Mul)
      .localSet(tmpYLocal);
    // out = 0.225 * (y * abs(y) - y) + y
    b.localGet(tmpYLocal)
      .localGet(tmpYLocal)
      .op(OP.f64Abs)
      .op(OP.f64Mul)
      .localGet(tmpYLocal)
      .op(OP.f64Sub)
      .f64Const(0.225)
      .op(OP.f64Mul)
      .localGet(tmpYLocal)
      .op(OP.f64Add)
      .localSet(outLocal);
  };

  const windFieldEval: WasmFuncDef = {
    name: 'wind_field_eval',
    // 0:phasePtr 1:turbFactorPtr 2:stratumPtr 3:count 4:paramsPtr 5:outDLatPtr 6:outDLngPtr 7:outDAltPtr
    params: [VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32, VAL_I32],
    results: [],
    // 8:i 9:off 10:simTime 11:dLatBase 12:dLngBase 13:crossN 14:crossE 15:turb 16:slopeVz
    // 17:invMLat 18:invMLng 19:dt 20:eddyFreq 21:vertFreq 22:phase 23:tf 24:sf
    // 25:angle 26:tmpU 27:tmpY 28:eddyWave 29:vertWave 30:crossLatMps
    locals: [
      VAL_I32, VAL_I32,
      VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64,
      VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64,
      VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64, VAL_F64,
    ],
    build(b) {
      const loadParam = (idx: number, dst: number) => {
        b.localGet(4).f64Load(idx * 8).localSet(dst);
      };
      loadParam(0, 10); // simTimeSec
      loadParam(1, 11); // baseDLatPerSec
      loadParam(2, 12); // baseDLngPerSec
      loadParam(3, 13); // crossNorth
      loadParam(4, 14); // crossEast
      loadParam(5, 15); // turb
      loadParam(6, 16); // baseSlopeVz
      loadParam(7, 17); // invMetersPerDegLat
      loadParam(8, 18); // invMetersPerDegLng
      loadParam(9, 19); // safeDt

      // eddyFreq = 2.2 + turb * 2.1
      b.f64Const(2.2).localGet(15).f64Const(2.1).op(OP.f64Mul).op(OP.f64Add).localSet(20);
      // vertFreq = 2.8 + turb * 2.4
      b.f64Const(2.8).localGet(15).f64Const(2.4).op(OP.f64Mul).op(OP.f64Add).localSet(21);

      b.i32Const(0).localSet(8);
      b.block();
      b.loop();
      b.localGet(8).localGet(3).op(OP.i32GeS).brIf(1);

      b.localGet(8).i32Const(4).op(OP.i32Mul).localSet(9);
      b.localGet(0).localGet(9).op(OP.i32Add).f32Load(0).op(OP.f64PromoteF32).localSet(22); // phase
      b.localGet(1).localGet(9).op(OP.i32Add).f32Load(0).op(OP.f64PromoteF32).localSet(23); // turbFactor
      b.localGet(2).localGet(9).op(OP.i32Add).f32Load(0).op(OP.f64PromoteF32).localSet(24); // stratumFactor

      // angle = simTime * eddyFreq + phase + i * 0.17
      b.localGet(10)
        .localGet(20)
        .op(OP.f64Mul)
        .localGet(22)
        .op(OP.f64Add)
        .localGet(8)
        .op(OP.f64ConvertI32S)
        .f64Const(0.17)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .localSet(25);
      emitFastSin(b, 25, 26, 27, 28); // eddyWave

      // cos(simTime * vertFreq + phase) = sin(angle + PI/2)
      b.localGet(10)
        .localGet(21)
        .op(OP.f64Mul)
        .localGet(22)
        .op(OP.f64Add)
        .f64Const(Math.PI * 0.5)
        .op(OP.f64Add)
        .localSet(25);
      emitFastSin(b, 25, 26, 27, 29); // vertWaveRaw

      // crossLateralMps = eddyWave * turb * 24 * turbFactor
      b.localGet(28)
        .localGet(15)
        .op(OP.f64Mul)
        .f64Const(24)
        .op(OP.f64Mul)
        .localGet(23)
        .op(OP.f64Mul)
        .localSet(30);

      // outDLat[i] = f32((baseDLatPerSec * stratumFactor + crossNorth * crossLateralMps * invMLat) * dt)
      b.localGet(5)
        .localGet(9)
        .op(OP.i32Add)
        .localGet(11)
        .localGet(24)
        .op(OP.f64Mul)
        .localGet(13)
        .localGet(30)
        .op(OP.f64Mul)
        .localGet(17)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .localGet(19)
        .op(OP.f64Mul)
        .op(OP.f32DemoteF64)
        .f32Store(0);

      // outDLng[i] = f32((baseDLngPerSec * stratumFactor + crossEast * crossLateralMps * invMLng) * dt)
      b.localGet(6)
        .localGet(9)
        .op(OP.i32Add)
        .localGet(12)
        .localGet(24)
        .op(OP.f64Mul)
        .localGet(14)
        .localGet(30)
        .op(OP.f64Mul)
        .localGet(18)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .localGet(19)
        .op(OP.f64Mul)
        .op(OP.f32DemoteF64)
        .f32Store(0);

      // outDAlt[i] = f32((baseSlopeVz + vertWaveRaw * turb * 46 * turbFactor) * dt)
      b.localGet(7)
        .localGet(9)
        .op(OP.i32Add)
        .localGet(16)
        .localGet(29)
        .localGet(15)
        .op(OP.f64Mul)
        .f64Const(46)
        .op(OP.f64Mul)
        .localGet(23)
        .op(OP.f64Mul)
        .op(OP.f64Add)
        .localGet(19)
        .op(OP.f64Mul)
        .op(OP.f32DemoteF64)
        .f32Store(0);

      b.localGet(8).i32Const(1).op(OP.i32Add).localSet(8);
      b.br(0);
      b.end();
      b.end();
    },
  };

  return [
    bilinearTerrarium,
    upscaleSubquad,
    edgeLumaStats,
    seamFeather,
    hillshadeTile,
    egpwsSliceEval,
    windFieldEval,
  ];
}

let cachedBytes: Uint8Array | null = null;
let cachedExports: WasmKernelExports | null = null;
let initAttempted = false;
let initError: string | null = null;

export function getWasmModuleBytes(): Uint8Array {
  if (!cachedBytes) {
    cachedBytes = buildWasmModuleBytes(buildKernelDefinitions(), 8);
  }
  return cachedBytes;
}

function getExports(): WasmKernelExports | null {
  if (initAttempted) return cachedExports;
  initAttempted = true;
  if (typeof WebAssembly === 'undefined') {
    initError = 'WebAssembly unsupported in runtime';
    return null;
  }
  try {
    const bytes = getWasmModuleBytes();
    const copy = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(copy).set(bytes);
    const mod = new WebAssembly.Module(copy);
    const instance = new WebAssembly.Instance(mod, {});
    cachedExports = instance.exports as unknown as WasmKernelExports;
    return cachedExports;
  } catch (err) {
    initError = err instanceof Error ? err.message : String(err);
    cachedExports = null;
    return null;
  }
}

let cachedBuf: ArrayBuffer | null = null;
let cachedU8: Uint8Array | null = null;
let cachedF32: Float32Array | null = null;
let cachedF64: Float64Array | null = null;

function ensureMemoryViews(
  exports: WasmKernelExports,
  requiredBytes: number,
): { u8: Uint8Array; f32: Float32Array; f64: Float64Array } {
  const currentBytes = exports.memory.buffer.byteLength;
  if (requiredBytes > currentBytes) {
    const neededPages = Math.ceil((requiredBytes - currentBytes) / 65536);
    exports.memory.grow(neededPages);
  }
  const buf = exports.memory.buffer;
  if (buf !== cachedBuf || !cachedU8 || !cachedF32 || !cachedF64) {
    cachedBuf = buf;
    cachedU8 = new Uint8Array(buf);
    cachedF32 = new Float32Array(buf);
    cachedF64 = new Float64Array(buf);
  }
  return { u8: cachedU8, f32: cachedF32, f64: cachedF64 };
}

function align8(n: number): number {
  return (n + 7) & ~7;
}

export interface WasmKernelStatus {
  active: boolean;
  moduleBytes: number;
  memoryBytes: number;
  kernels: readonly string[];
  error: string | null;
}

export function getWasmKernelStatus(): WasmKernelStatus {
  const exp = getExports();
  return {
    active: exp !== null,
    moduleBytes: getWasmModuleBytes().byteLength,
    memoryBytes: exp ? exp.memory.buffer.byteLength : 0,
    kernels: [
      'bilinear_terrarium',
      'upscale_subquad',
      'edge_luma_stats',
      'seam_feather',
      'hillshade_tile',
      'egpws_slice_eval',
      'wind_field_eval',
    ],
    error: initError,
  };
}

export function isWasmActive(): boolean {
  return getExports() !== null;
}

export function wasmBilinearSampleTerrarium(
  rgba: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  outSize: number,
  minHeightM: number,
): Float32Array | null {
  const exp = getExports();
  if (!exp) return null;
  const srcLen = srcWidth * srcHeight * 4;
  const outCount = outSize * outSize;
  const srcPtr = 0;
  const outPtr = align8(srcPtr + srcLen);
  const { u8, f32 } = ensureMemoryViews(exp, outPtr + outCount * 4);
  u8.set(rgba.length === srcLen ? rgba : rgba.subarray(0, srcLen), srcPtr);
  exp.bilinear_terrarium(srcPtr, srcWidth, srcHeight, outPtr, outSize, minHeightM);
  const outF32Idx = outPtr >> 2;
  return f32.slice(outF32Idx, outF32Idx + outCount);
}

export function wasmUpscaleParentSubquadrant(
  parentBuffer: Float32Array,
  gridSize: number,
  subX: number,
  subY: number,
  invScale: number,
): Float32Array | null {
  const exp = getExports();
  if (!exp) return null;
  const count = gridSize * gridSize;
  const byteLen = count * 4;
  const parentPtr = 0;
  const outPtr = align8(parentPtr + byteLen);
  const { f32 } = ensureMemoryViews(exp, outPtr + byteLen);
  f32.set(parentBuffer.length === count ? parentBuffer : parentBuffer.subarray(0, count), 0);
  exp.upscale_subquad(parentPtr, gridSize, subX, subY, invScale, outPtr);
  const outF32Idx = outPtr >> 2;
  return f32.slice(outF32Idx, outF32Idx + count);
}

export function wasmComputeTileEdgeLumaStats(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  step: number,
): { meanR: number; meanG: number; meanB: number; meanLuma: number } | null {
  const exp = getExports();
  if (!exp) return null;
  const srcLen = width * height * 4;
  const rgbaPtr = 0;
  const outStatsPtr = align8(rgbaPtr + srcLen);
  const { u8, f64 } = ensureMemoryViews(exp, outStatsPtr + 32);
  u8.set(rgba.length === srcLen ? rgba : rgba.subarray(0, srcLen), rgbaPtr);
  exp.edge_luma_stats(rgbaPtr, width, height, step, outStatsPtr);
  const sIdx = outStatsPtr >> 3;
  return {
    meanR: f64[sIdx],
    meanG: f64[sIdx + 1],
    meanB: f64[sIdx + 2],
    meanLuma: f64[sIdx + 3],
  };
}

export function wasmApplyImageryTileSeamFeather(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  clampedR: number,
  clampedG: number,
  clampedB: number,
  falloffLut: Float32Array,
  band: number,
): boolean {
  const exp = getExports();
  if (!exp) return false;
  const srcLen = width * height * 4;
  const rgbaPtr = 0;
  const lutPtr = align8(rgbaPtr + srcLen);
  const { u8, f32 } = ensureMemoryViews(exp, lutPtr + band * 4);
  u8.set(rgba.length === srcLen ? rgba : rgba.subarray(0, srcLen), rgbaPtr);
  f32.set(falloffLut.length === band ? falloffLut : falloffLut.subarray(0, band), lutPtr >> 2);
  exp.seam_feather(rgbaPtr, width, height, clampedR, clampedG, clampedB, lutPtr, band);
  rgba.set(u8.subarray(rgbaPtr, rgbaPtr + srcLen), 0);
  return true;
}

export function imageryModeToCode(mode: ImageryMode): number {
  if (mode === 'default') return 1;
  if (mode === 'topo') return 2;
  if (mode === 'night') return 3;
  return 0;
}

export function wasmComputeSlopeHillshadeRgba(
  elevGrid: Float32Array,
  gridSize: number,
  cellMeters: number,
  mode: ImageryMode,
  outRgba: Uint8ClampedArray,
): boolean {
  const exp = getExports();
  if (!exp) return false;
  const stride = gridSize + 2;
  const elevCount = stride * stride;
  const outLen = gridSize * gridSize * 4;
  if (elevGrid.length < elevCount || outRgba.length < outLen) return false;
  const elevPtr = 0;
  const outPtr = align8(elevPtr + elevCount * 4);
  const { u8, f32 } = ensureMemoryViews(exp, outPtr + outLen);
  f32.set(elevGrid.length === elevCount ? elevGrid : elevGrid.subarray(0, elevCount), 0);
  exp.hillshade_tile(elevPtr, gridSize, cellMeters, imageryModeToCode(mode), outPtr);
  outRgba.set(u8.subarray(outPtr, outPtr + outLen), 0);
  return true;
}

export interface WasmEgpwsSliceResult {
  minClearanceM: number;
  maxTerrainElevM: number;
  peakDistanceKm: number;
  timeToImpactSec: number | null;
  severities: Uint8Array;
}

/**
 * Evaluates EGPWS forward terrain slice clearances, peak ridge, severity classifications,
 * and linear-interpolated time-to-impact directly inside WebAssembly linear memory.
 */
export function wasmEvaluateEgpwsSlice(
  projectedAltsM: Float32Array,
  corridorPeaksM: Float32Array,
  distancesKm: Float32Array,
  groundSpeedMps: number,
): WasmEgpwsSliceResult | null {
  const exp = getExports();
  if (!exp) return null;
  const count = projectedAltsM.length;
  if (count === 0 || corridorPeaksM.length < count || distancesKm.length < count) {
    return null;
  }
  const vecBytes = count * 4;
  const projPtr = 0;
  const peakPtr = align8(projPtr + vecBytes);
  const distPtr = align8(peakPtr + vecBytes);
  const outMetricsPtr = align8(distPtr + vecBytes);
  const outSevPtr = align8(outMetricsPtr + 32);
  const { u8, f32, f64 } = ensureMemoryViews(exp, outSevPtr + count);

  f32.set(projectedAltsM.subarray(0, count), projPtr >> 2);
  f32.set(corridorPeaksM.subarray(0, count), peakPtr >> 2);
  f32.set(distancesKm.subarray(0, count), distPtr >> 2);

  exp.egpws_slice_eval(
    projPtr,
    peakPtr,
    distPtr,
    count,
    Math.max(1, groundSpeedMps),
    outMetricsPtr,
    outSevPtr,
  );

  const mIdx = outMetricsPtr >> 3;
  const rawTti = f64[mIdx + 3];
  return {
    minClearanceM: f64[mIdx],
    maxTerrainElevM: f64[mIdx + 1],
    peakDistanceKm: f64[mIdx + 2],
    timeToImpactSec: rawTti > 0 ? rawTti : null,
    severities: u8.slice(outSevPtr, outSevPtr + count),
  };
}

export interface WasmWindFieldParams {
  simTimeSec: number;
  baseDLatPerSec: number;
  baseDLngPerSec: number;
  crossNorth: number;
  crossEast: number;
  turbulence: number;
  baseSlopeVz: number;
  invMetersPerDegLat: number;
  invMetersPerDegLng: number;
  dtSec: number;
}

/**
 * Evaluates batched 3D wind advection and sinusoidal eddy/vertical turbulence deltas
 * inside WebAssembly linear memory with zero per-call heap allocations.
 */
export function wasmEvaluateWindFieldBatch(
  phases: Float32Array,
  turbFactors: Float32Array,
  stratumFactors: Float32Array,
  count: number,
  params: WasmWindFieldParams,
  outDLat: Float32Array,
  outDLng: Float32Array,
  outDAlt: Float32Array,
): boolean {
  const exp = getExports();
  if (!exp || count <= 0) return false;
  const vecBytes = count * 4;
  const phasePtr = 0;
  const tfPtr = align8(phasePtr + vecBytes);
  const sfPtr = align8(tfPtr + vecBytes);
  const paramsPtr = align8(sfPtr + vecBytes);
  const outDLatPtr = align8(paramsPtr + 80);
  const outDLngPtr = align8(outDLatPtr + vecBytes);
  const outDAltPtr = align8(outDLngPtr + vecBytes);
  const { f32, f64 } = ensureMemoryViews(exp, outDAltPtr + vecBytes);

  f32.set(phases.subarray(0, count), phasePtr >> 2);
  f32.set(turbFactors.subarray(0, count), tfPtr >> 2);
  f32.set(stratumFactors.subarray(0, count), sfPtr >> 2);

  const pIdx = paramsPtr >> 3;
  f64[pIdx] = params.simTimeSec;
  f64[pIdx + 1] = params.baseDLatPerSec;
  f64[pIdx + 2] = params.baseDLngPerSec;
  f64[pIdx + 3] = params.crossNorth;
  f64[pIdx + 4] = params.crossEast;
  f64[pIdx + 5] = params.turbulence;
  f64[pIdx + 6] = params.baseSlopeVz;
  f64[pIdx + 7] = params.invMetersPerDegLat;
  f64[pIdx + 8] = params.invMetersPerDegLng;
  f64[pIdx + 9] = params.dtSec;

  exp.wind_field_eval(phasePtr, tfPtr, sfPtr, count, paramsPtr, outDLatPtr, outDLngPtr, outDAltPtr);

  const dLatIdx = outDLatPtr >> 2;
  const dLngIdx = outDLngPtr >> 2;
  const dAltIdx = outDAltPtr >> 2;
  outDLat.set(f32.subarray(dLatIdx, dLatIdx + count), 0);
  outDLng.set(f32.subarray(dLngIdx, dLngIdx + count), 0);
  outDAlt.set(f32.subarray(dAltIdx, dAltIdx + count), 0);
  return true;
}


