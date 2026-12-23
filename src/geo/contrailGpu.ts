import * as Cesium from 'cesium';
import { clamp, normalizeAngleDeg } from './geodesy';

export const MAX_CONTRAIL_SAMPLES_PER_SIDE = 36;
export const MAX_CONTRAIL_VERTICES = 256;
export const MAX_CONTRAIL_INDICES = 768;
// [eastM, northM, upM, bornTimeSec, perpE, perpN, edgeOffsetM, vortexSign, tintKind]
// tintKind: 0.0 = aircraft contrail, 1.0 = boat foam wake, 2.0 = rotor downwash dust ring
export const CONTRAIL_FLOATS_PER_VERTEX = 9;

export interface ContrailVortexSample {
  lng: number;
  lat: number;
  altM: number;
  bornTimeSec: number;
}

export interface ContrailPackResult {
  vertexCount: number;
  indexCount: number;
}

/**
 * Packs twin wingtip contrails / boat stern wakes and optional helicopter rotor downwash vortex ring
 * into pre-allocated typed arrays (zero heap allocations per frame).
 */
export function packContrailVortexSamples(
  leftSamples: readonly ContrailVortexSample[],
  rightSamples: readonly ContrailVortexSample[],
  anchorLat: number,
  anchorLng: number,
  anchorAltM: number,
  halfWidthM: number,
  tintKind: number,
  outVertices: Float32Array,
  outIndices: Uint16Array,
  rotorDownwash?: {
    enabled: boolean;
    lat: number;
    lng: number;
    groundAltM: number;
    radiusM: number;
    simTimeSec: number;
  },
): ContrailPackResult {
  const cosLat = Math.max(0.2, Math.cos((anchorLat * Math.PI) / 180));
  const metersPerDegLat = 111_320;
  const metersPerDegLng = 111_320 * cosLat;
  const inv2R = 1 / (2 * 6_378_137);

  let vCursor = 0;
  let iCursor = 0;
  const maxVerts = Math.min(
    MAX_CONTRAIL_VERTICES,
    Math.floor(outVertices.length / CONTRAIL_FLOATS_PER_VERTEX),
  );
  const maxIndices = Math.min(MAX_CONTRAIL_INDICES, outIndices.length);

  const pushVertex = (
    eastM: number,
    northM: number,
    upM: number,
    bornTimeSec: number,
    perpE: number,
    perpN: number,
    edgeOffsetM: number,
    vortexSign: number,
    kind: number,
  ): number => {
    const off = vCursor * CONTRAIL_FLOATS_PER_VERTEX;
    outVertices[off] = eastM;
    outVertices[off + 1] = northM;
    outVertices[off + 2] = upM;
    outVertices[off + 3] = bornTimeSec;
    outVertices[off + 4] = perpE;
    outVertices[off + 5] = perpN;
    outVertices[off + 6] = edgeOffsetM;
    outVertices[off + 7] = vortexSign;
    outVertices[off + 8] = kind;
    return vCursor++;
  };

  const packStrip = (samples: readonly ContrailVortexSample[], vortexSign: number) => {
    if (samples.length < 2) return;
    let prevLeftIdx = -1;
    let prevRightIdx = -1;
    const count = Math.min(samples.length, MAX_CONTRAIL_SAMPLES_PER_SIDE);

    for (let i = 0; i < count; i++) {
      if (vCursor + 2 > maxVerts) break;
      const cur = samples[i];
      const next = samples[Math.min(count - 1, i + 1)];
      const prev = samples[Math.max(0, i - 1)];

      const eastM = (cur.lng - anchorLng) * metersPerDegLng;
      const northM = (cur.lat - anchorLat) * metersPerDegLat;
      const upRaw = cur.altM - anchorAltM;
      const upM = upRaw - (eastM * eastM + northM * northM) * inv2R;

      const dE = (next.lng - prev.lng) * metersPerDegLng;
      const dN = (next.lat - prev.lat) * metersPerDegLat;
      const len = Math.max(1e-3, Math.hypot(dE, dN));
      const perpE = -dN / len;
      const perpN = dE / len;

      const idxL = pushVertex(
        eastM,
        northM,
        upM,
        cur.bornTimeSec,
        perpE,
        perpN,
        -halfWidthM,
        vortexSign,
        tintKind,
      );
      const idxR = pushVertex(
        eastM,
        northM,
        upM,
        cur.bornTimeSec,
        perpE,
        perpN,
        halfWidthM,
        vortexSign,
        tintKind,
      );

      if (prevLeftIdx >= 0 && prevRightIdx >= 0 && iCursor + 6 <= maxIndices) {
        outIndices[iCursor++] = prevLeftIdx;
        outIndices[iCursor++] = prevRightIdx;
        outIndices[iCursor++] = idxR;
        outIndices[iCursor++] = prevLeftIdx;
        outIndices[iCursor++] = idxR;
        outIndices[iCursor++] = idxL;
      }
      prevLeftIdx = idxL;
      prevRightIdx = idxR;
    }
  };

  packStrip(leftSamples, -1);
  packStrip(rightSamples, 1);

  if (rotorDownwash?.enabled) {
    const segs = 20;
    const cx = (rotorDownwash.lng - anchorLng) * metersPerDegLng;
    const cy = (rotorDownwash.lat - anchorLat) * metersPerDegLat;
    const czRaw = rotorDownwash.groundAltM + 1.4 - anchorAltM;
    const cz = czRaw - (cx * cx + cy * cy) * inv2R;

    let prevIn = -1;
    let prevOut = -1;
    for (let s = 0; s <= segs; s++) {
      if (vCursor + 2 > maxVerts) break;
      const theta = (s / segs) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const px = cx + sinT * rotorDownwash.radiusM;
      const py = cy + cosT * rotorDownwash.radiusM;

      const idxIn = pushVertex(
        px,
        py,
        cz,
        rotorDownwash.simTimeSec,
        sinT,
        cosT,
        -2.2,
        0,
        2.0,
      );
      const idxOut = pushVertex(
        px,
        py,
        cz,
        rotorDownwash.simTimeSec,
        sinT,
        cosT,
        2.2,
        0,
        2.0,
      );
      if (prevIn >= 0 && prevOut >= 0 && iCursor + 6 <= maxIndices) {
        outIndices[iCursor++] = prevIn;
        outIndices[iCursor++] = prevOut;
        outIndices[iCursor++] = idxOut;
        outIndices[iCursor++] = prevIn;
        outIndices[iCursor++] = idxOut;
        outIndices[iCursor++] = idxIn;
      }
      prevIn = idxIn;
      prevOut = idxOut;
    }
  }

  return { vertexCount: vCursor, indexCount: iCursor };
}

interface CesiumBufferInstance {
  copyFromArrayView: (arrayView: ArrayBufferView, offsetInBytes?: number) => void;
  destroy: () => void;
}

interface CesiumInternalModule {
  Buffer: {
    createVertexBuffer: (opts: {
      context: unknown;
      sizeInBytes: number;
      usage: unknown;
    }) => CesiumBufferInstance;
    createIndexBuffer: (opts: {
      context: unknown;
      sizeInBytes: number;
      usage: unknown;
      indexDatatype: unknown;
    }) => CesiumBufferInstance;
  };
  BufferUsage: {
    DYNAMIC_DRAW: unknown;
  };
  VertexArray: new (opts: {
    context: unknown;
    attributes: Array<{
      index: number;
      vertexBuffer: CesiumBufferInstance;
      componentsPerAttribute: number;
      componentDatatype: unknown;
      offsetInBytes: number;
      strideInBytes: number;
    }>;
    indexBuffer: CesiumBufferInstance;
  }) => { destroy: () => void };
  ShaderProgram: {
    fromCache: (opts: {
      context: unknown;
      vertexShaderSource: string;
      fragmentShaderSource: string;
      attributeLocations: Record<string, number>;
    }) => { destroy?: () => void };
  };
  RenderState: {
    fromCache: (opts: Record<string, unknown>) => unknown;
  };
  BlendingState: {
    ALPHA_BLEND: unknown;
  };
  DrawCommand: new (opts?: Record<string, unknown>) => {
    boundingVolume: Cesium.BoundingSphere;
    modelMatrix: Cesium.Matrix4;
    primitiveType: unknown;
    shaderProgram: unknown;
    vertexArray: unknown;
    renderState: unknown;
    pass: unknown;
    uniformMap: Record<string, () => unknown>;
    count: number;
    offset: number;
    cull: boolean;
  };
  Pass: {
    TRANSLUCENT: unknown;
  };
}

const CONTRAIL_VS = `
in vec3 position;
in float a_bornTime;
in vec2 a_perp;
in float a_edgeWidth;
in float a_vortex;
in float a_tintKind;

uniform float u_simTime;
uniform vec2 u_windDrift;
uniform vec4 u_vortexParams; // x: maxAgeSec, y: wakeSpread, z: vortexCurlM, w: halfWidthRef

out float v_edge;
out float v_life;
out float v_tintKind;

void main() {
  float maxAge = max(0.35, u_vortexParams.x);
  float age = clamp(u_simTime - a_bornTime, 0.0, maxAge);
  float life = age / maxAge;

  vec3 posEnu = position;
  if (a_tintKind > 1.5) {
    // Rotor downwash vortex dust ring pulsing radially outward on the GPU
    float pulse = fract(u_simTime * 1.45);
    posEnu.xy += a_perp * (pulse * 7.5);
    posEnu += vec3(a_perp.x, a_perp.y, 0.0) * a_edgeWidth;
    v_life = 1.0 - pulse * 0.65;
  } else {
    float expand = 1.0 + life * u_vortexParams.y;
    float curlTheta = age * 4.2 + a_vortex * 1.57079;
    float curlMag = life * u_vortexParams.z * a_vortex;
    vec3 vortexShift = vec3(
      a_perp.x * sin(curlTheta),
      a_perp.y * sin(curlTheta),
      cos(curlTheta) * 0.72
    ) * curlMag;

    posEnu += vec3(u_windDrift.x, u_windDrift.y, 0.0) * age
      + vortexShift
      + vec3(a_perp.x, a_perp.y, 0.0) * (a_edgeWidth * expand);
    v_life = 1.0 - life;
  }

  v_edge = sign(a_edgeWidth);
  v_tintKind = a_tintKind;

  gl_Position = czm_modelViewProjection * vec4(posEnu, 1.0);
  czm_vertexLogDepth();
}
`;

const CONTRAIL_FS = `
in float v_edge;
in float v_life;
in float v_tintKind;

void main() {
  float e = abs(v_edge);
  float core = exp(-e * e * 3.8);
  float alpha = clamp(core * v_life, 0.0, 0.92);
  if (alpha < 0.01) discard;

  vec3 col = v_tintKind > 1.5
    ? vec3(0.99, 0.9, 0.54)
    : v_tintKind > 0.5
      ? vec3(0.88, 0.95, 1.0)
      : vec3(0.96, 0.98, 1.0);
  float baseGain = v_tintKind > 1.5 ? 0.55 : v_tintKind > 0.5 ? 0.68 : 0.52;
  out_FragColor = vec4(col, alpha * baseGain);
  czm_writeLogDepth();
}
`;

/**
 * Direct GPU vertex-shader contrail, wingtip vortex, boat wake, and rotor downwash primitive.
 */
export class ContrailGpuPrimitive {
  public show = true;

  private readonly vertexData = new Float32Array(MAX_CONTRAIL_VERTICES * CONTRAIL_FLOATS_PER_VERTEX);
  private readonly indexData = new Uint16Array(MAX_CONTRAIL_INDICES);

  private activeVertices = 0;
  private activeIndices = 0;
  private dirty = false;
  private destroyed = false;
  private initializedGpu = false;
  private gpuSupported = true;
  private cullPrimitives = true;

  private vbo: CesiumBufferInstance | null = null;
  private ibo: CesiumBufferInstance | null = null;
  private vao: { destroy: () => void } | null = null;
  private shader: unknown = null;
  private renderState: unknown = null;
  private drawCommand: InstanceType<CesiumInternalModule['DrawCommand']> | null = null;

  private simTimeSec = 0;
  private readonly centerCartesian = new Cesium.Cartesian3();
  private readonly modelMatrixScratch = Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY);
  private readonly boundingSphere = new Cesium.BoundingSphere(Cesium.Cartesian3.ZERO, 22_000);
  private readonly windDriftScratch = new Cesium.Cartesian2(0, 0);
  private readonly vortexParamsScratch = new Cesium.Cartesian4(6.5, 2.8, 3.6, 1.4);

  private readonly uniformMap: Record<string, () => unknown> = {
    u_simTime: () => this.simTimeSec,
    u_windDrift: () => this.windDriftScratch,
    u_vortexParams: () => this.vortexParamsScratch,
  };

  public updateVortexGeometry(
    leftSamples: readonly ContrailVortexSample[],
    rightSamples: readonly ContrailVortexSample[],
    anchorLat: number,
    anchorLng: number,
    anchorAltM: number,
    halfWidthM: number,
    tintKind: number,
    windDirectionDeg: number,
    windSpeedKnots: number,
    simTimeSec: number,
    cullPrimitives = true,
    rotorDownwash?: {
      enabled: boolean;
      lat: number;
      lng: number;
      groundAltM: number;
      radiusM: number;
    },
  ): void {
    if (this.destroyed) return;
    this.simTimeSec = simTimeSec;
    this.cullPrimitives = cullPrimitives;

    const hasStrips = leftSamples.length >= 2 || rightSamples.length >= 2;
    if (!hasStrips && !rotorDownwash?.enabled) {
      this.activeVertices = 0;
      this.activeIndices = 0;
      return;
    }

    const flowHeadingRad = (normalizeAngleDeg(windDirectionDeg + 180) * Math.PI) / 180;
    const windMps = clamp(windSpeedKnots * 0.514444, 0, 32) * 0.35;
    this.windDriftScratch.x = Math.sin(flowHeadingRad) * windMps;
    this.windDriftScratch.y = Math.cos(flowHeadingRad) * windMps;
    this.vortexParamsScratch.x = tintKind > 0.5 ? 4.2 : 6.8;
    this.vortexParamsScratch.y = tintKind > 0.5 ? 1.8 : 2.9;
    this.vortexParamsScratch.z = tintKind > 0.5 ? 0.5 : 3.4;
    this.vortexParamsScratch.w = halfWidthM;

    Cesium.Cartesian3.fromDegrees(
      anchorLng,
      anchorLat,
      anchorAltM,
      undefined,
      this.centerCartesian,
    );
    Cesium.Transforms.eastNorthUpToFixedFrame(
      this.centerCartesian,
      undefined,
      this.modelMatrixScratch,
    );
    Cesium.Cartesian3.clone(this.centerCartesian, this.boundingSphere.center);

    const packed = packContrailVortexSamples(
      leftSamples,
      rightSamples,
      anchorLat,
      anchorLng,
      anchorAltM,
      halfWidthM,
      tintKind,
      this.vertexData,
      this.indexData,
      rotorDownwash
        ? { ...rotorDownwash, simTimeSec }
        : undefined,
    );

    this.activeVertices = packed.vertexCount;
    this.activeIndices = packed.indexCount;
    this.dirty = true;
  }

  public advanceTime(simTimeSec: number): void {
    this.simTimeSec = simTimeSec;
  }

  private ensureGpuResources(frameState: { context?: unknown }): boolean {
    if (this.initializedGpu) return this.gpuSupported;
    this.initializedGpu = true;
    const context = frameState?.context;
    const internal = Cesium as unknown as CesiumInternalModule;
    if (
      !context ||
      !internal.Buffer?.createVertexBuffer ||
      !internal.Buffer?.createIndexBuffer ||
      !internal.VertexArray ||
      !internal.ShaderProgram?.fromCache ||
      !internal.RenderState?.fromCache ||
      !internal.DrawCommand
    ) {
      this.gpuSupported = false;
      return false;
    }

    try {
      this.vbo = internal.Buffer.createVertexBuffer({
        context,
        sizeInBytes: this.vertexData.byteLength,
        usage: internal.BufferUsage.DYNAMIC_DRAW,
      });
      this.ibo = internal.Buffer.createIndexBuffer({
        context,
        sizeInBytes: this.indexData.byteLength,
        usage: internal.BufferUsage.DYNAMIC_DRAW,
        indexDatatype: Cesium.IndexDatatype.UNSIGNED_SHORT,
      });
      const stride = CONTRAIL_FLOATS_PER_VERTEX * 4;
      this.vao = new internal.VertexArray({
        context,
        attributes: [
          {
            index: 0,
            vertexBuffer: this.vbo,
            componentsPerAttribute: 3,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 0,
            strideInBytes: stride,
          },
          {
            index: 1,
            vertexBuffer: this.vbo,
            componentsPerAttribute: 1,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 12,
            strideInBytes: stride,
          },
          {
            index: 2,
            vertexBuffer: this.vbo,
            componentsPerAttribute: 2,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 16,
            strideInBytes: stride,
          },
          {
            index: 3,
            vertexBuffer: this.vbo,
            componentsPerAttribute: 1,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 24,
            strideInBytes: stride,
          },
          {
            index: 4,
            vertexBuffer: this.vbo,
            componentsPerAttribute: 1,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 28,
            strideInBytes: stride,
          },
          {
            index: 5,
            vertexBuffer: this.vbo,
            componentsPerAttribute: 1,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 32,
            strideInBytes: stride,
          },
        ],
        indexBuffer: this.ibo,
      });
      this.shader = internal.ShaderProgram.fromCache({
        context,
        vertexShaderSource: CONTRAIL_VS,
        fragmentShaderSource: CONTRAIL_FS,
        attributeLocations: {
          position: 0,
          a_bornTime: 1,
          a_perp: 2,
          a_edgeWidth: 3,
          a_vortex: 4,
          a_tintKind: 5,
        },
      });
      this.renderState = internal.RenderState.fromCache({
        depthTest: { enabled: true },
        depthMask: false,
        blending: internal.BlendingState.ALPHA_BLEND,
        cull: { enabled: false },
      });
      this.drawCommand = new internal.DrawCommand({
        owner: this,
        boundingVolume: this.boundingSphere,
        modelMatrix: this.modelMatrixScratch,
        primitiveType: Cesium.PrimitiveType.TRIANGLES,
        shaderProgram: this.shader,
        vertexArray: this.vao,
        renderState: this.renderState,
        pass: internal.Pass.TRANSLUCENT,
        uniformMap: this.uniformMap,
        count: 0,
        offset: 0,
        cull: this.cullPrimitives,
      });
      this.gpuSupported = true;
      return true;
    } catch {
      this.gpuSupported = false;
      return false;
    }
  }

  public update(frameState: {
    context?: unknown;
    passes?: { render?: boolean };
    commandList?: unknown[];
  }): void {
    if (this.destroyed || !this.show || this.activeIndices <= 0) return;
    if (!frameState?.passes?.render) return;
    if (!this.ensureGpuResources(frameState) || !this.drawCommand || !this.vbo || !this.ibo) {
      return;
    }

    if (this.dirty && this.activeVertices > 0 && this.activeIndices > 0) {
      this.vbo.copyFromArrayView(
        this.vertexData.subarray(0, this.activeVertices * CONTRAIL_FLOATS_PER_VERTEX),
        0,
      );
      this.ibo.copyFromArrayView(this.indexData.subarray(0, this.activeIndices), 0);
      this.dirty = false;
    }

    this.drawCommand.count = this.activeIndices;
    this.drawCommand.modelMatrix = this.modelMatrixScratch;
    this.drawCommand.boundingVolume = this.boundingSphere;
    this.drawCommand.cull = this.cullPrimitives;
    frameState.commandList?.push(this.drawCommand);
  }

  public isDestroyed(): boolean {
    return this.destroyed;
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    try {
      this.vao?.destroy();
    } catch {
      // ignore teardown
    }
    this.vao = null;
    this.vbo = null;
    this.ibo = null;
    this.drawCommand = null;
    this.shader = null;
  }
}
