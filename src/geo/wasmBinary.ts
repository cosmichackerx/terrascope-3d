/**
 * Minimal, zero-dependency WebAssembly MVP binary encoder.
 * Emits standards-compliant WASM modules directly from typed TypeScript instructions
 * so hot-path kernels run natively in WebAssembly linear memory without external toolchains
 * or network fetches.
 */

export const VAL_I32 = 0x7f;
export const VAL_F32 = 0x7d;
export const VAL_F64 = 0x7c;
export const VAL_VOID = 0x40;

export type ValType = typeof VAL_I32 | typeof VAL_F32 | typeof VAL_F64;

export const OP = {
  block: 0x02,
  loop: 0x03,
  if: 0x04,
  else: 0x05,
  end: 0x0b,
  br: 0x0c,
  brIf: 0x0d,
  ret: 0x0f,
  localGet: 0x20,
  localSet: 0x21,
  localTee: 0x22,
  f32Load: 0x2a,
  f64Load: 0x2b,
  i32Load8U: 0x2d,
  f32Store: 0x38,
  f64Store: 0x39,
  i32Store8: 0x3a,
  i32Const: 0x41,
  f64Const: 0x44,
  i32Eqz: 0x45,
  i32Eq: 0x46,
  i32Ne: 0x47,
  i32LtS: 0x48,
  i32GtS: 0x4a,
  i32LeS: 0x4c,
  i32GeS: 0x4e,
  f64Lt: 0x63,
  f64Gt: 0x64,
  f64Le: 0x65,
  f64Ge: 0x66,
  i32Add: 0x6a,
  i32Sub: 0x6b,
  i32Mul: 0x6c,
  f64Abs: 0x99,
  f64Floor: 0x9c,
  f64Add: 0xa0,
  f64Sub: 0xa1,
  f64Mul: 0xa2,
  f64Div: 0xa3,
  f64Min: 0xa4,
  f64Max: 0xa5,
  i32TruncF64S: 0xaa,
  f32DemoteF64: 0xb6,
  f64ConvertI32S: 0xb7,
  f64ConvertI32U: 0xb8,
  f64PromoteF32: 0xbb,
} as const;

export function encodeULEB128(value: number): number[] {
  let v = value >>> 0;
  const out: number[] = [];
  do {
    let byte = v & 0x7f;
    v >>>= 7;
    if (v !== 0) byte |= 0x80;
    out.push(byte);
  } while (v !== 0);
  return out;
}

export function encodeSLEB128(value: number): number[] {
  let v = value | 0;
  const out: number[] = [];
  let more = true;
  while (more) {
    let byte = v & 0x7f;
    v >>= 7;
    const signBit = (byte & 0x40) !== 0;
    if ((v === 0 && !signBit) || (v === -1 && signBit)) {
      more = false;
    } else {
      byte |= 0x80;
    }
    out.push(byte);
  }
  return out;
}

function encodeString(str: string): number[] {
  const bytes = new TextEncoder().encode(str);
  return [...encodeULEB128(bytes.length), ...bytes];
}

function encodeVec(items: number[][]): number[] {
  const out = encodeULEB128(items.length);
  for (const item of items) {
    out.push(...item);
  }
  return out;
}

function encodeSection(id: number, payload: number[]): number[] {
  return [id, ...encodeULEB128(payload.length), ...payload];
}

export class WasmCodeBuilder {
  readonly bytes: number[] = [];

  private push(...vals: number[]): this {
    this.bytes.push(...vals);
    return this;
  }

  op(code: number): this {
    return this.push(code);
  }

  block(blockType = VAL_VOID): this {
    return this.push(OP.block, blockType);
  }

  loop(blockType = VAL_VOID): this {
    return this.push(OP.loop, blockType);
  }

  if(blockType = VAL_VOID): this {
    return this.push(OP.if, blockType);
  }

  else(): this {
    return this.push(OP.else);
  }

  end(): this {
    return this.push(OP.end);
  }

  br(depth: number): this {
    return this.push(OP.br, ...encodeULEB128(depth));
  }

  brIf(depth: number): this {
    return this.push(OP.brIf, ...encodeULEB128(depth));
  }

  localGet(idx: number): this {
    return this.push(OP.localGet, ...encodeULEB128(idx));
  }

  localSet(idx: number): this {
    return this.push(OP.localSet, ...encodeULEB128(idx));
  }

  localTee(idx: number): this {
    return this.push(OP.localTee, ...encodeULEB128(idx));
  }

  i32Const(val: number): this {
    return this.push(OP.i32Const, ...encodeSLEB128(val));
  }

  f64Const(val: number): this {
    const buf = new ArrayBuffer(8);
    new DataView(buf).setFloat64(0, val, true);
    const u8 = new Uint8Array(buf);
    return this.push(OP.f64Const, u8[0], u8[1], u8[2], u8[3], u8[4], u8[5], u8[6], u8[7]);
  }

  i32Load8U(offset = 0): this {
    return this.push(OP.i32Load8U, 0, ...encodeULEB128(offset));
  }

  i32Store8(offset = 0): this {
    return this.push(OP.i32Store8, 0, ...encodeULEB128(offset));
  }

  f32Load(offset = 0): this {
    return this.push(OP.f32Load, 2, ...encodeULEB128(offset));
  }

  f32Store(offset = 0): this {
    return this.push(OP.f32Store, 2, ...encodeULEB128(offset));
  }

  f64Load(offset = 0): this {
    return this.push(OP.f64Load, 3, ...encodeULEB128(offset));
  }

  f64Store(offset = 0): this {
    return this.push(OP.f64Store, 3, ...encodeULEB128(offset));
  }

  /** Helper: clamp top-of-stack f64 to [min, max]. */
  f64Clamp(min: number, max: number): this {
    return this.f64Const(min).op(OP.f64Max).f64Const(max).op(OP.f64Min);
  }
}

export interface WasmFuncDef {
  name: string;
  params: ValType[];
  results: ValType[];
  locals: ValType[];
  build: (b: WasmCodeBuilder) => void;
}

/**
 * Compiles function definitions and exported linear memory into a valid WASM binary buffer.
 */
export function buildWasmModuleBytes(
  functions: WasmFuncDef[],
  initialMemoryPages = 8,
): Uint8Array {
  // Header: \0asm version 1
  const out = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];

  // Type section (1)
  const types = functions.map((fn) => [
    0x60,
    ...encodeVec(fn.params.map((t) => [t])),
    ...encodeVec(fn.results.map((t) => [t])),
  ]);
  out.push(...encodeSection(1, encodeVec(types)));

  // Function section (3)
  const funcTypeIndices = functions.map((_, idx) => encodeULEB128(idx));
  out.push(...encodeSection(3, encodeVec(funcTypeIndices)));

  // Memory section (5) — exportable growable linear memory
  out.push(...encodeSection(5, encodeVec([[0x00, ...encodeULEB128(initialMemoryPages)]])));

  // Export section (7) — memory + every kernel function
  const exports: number[][] = [
    [...encodeString('memory'), 0x02, ...encodeULEB128(0)],
    ...functions.map((fn, idx) => [...encodeString(fn.name), 0x00, ...encodeULEB128(idx)]),
  ];
  out.push(...encodeSection(7, encodeVec(exports)));

  // Code section (10)
  const bodies = functions.map((fn) => {
    // Run-length compress local declarations
    const localRuns: number[][] = [];
    for (const type of fn.locals) {
      const prev = localRuns[localRuns.length - 1];
      if (prev && prev[prev.length - 1] === type) {
        prev[0] += 1;
      } else {
        localRuns.push([1, type]);
      }
    }
    const compressedLocals = localRuns.map((run) => [...encodeULEB128(run[0]), run[1]]);
    const builder = new WasmCodeBuilder();
    fn.build(builder);
    builder.end();
    const body = [...encodeVec(compressedLocals), ...builder.bytes];
    return [...encodeULEB128(body.length), ...body];
  });
  out.push(...encodeSection(10, encodeVec(bodies)));

  return new Uint8Array(out);
}
