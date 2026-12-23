import * as Cesium from 'cesium';
import { clamp, normalizeAngleDeg } from './geodesy';
import type { WeatherMode } from './types';

export const MAX_PRECIP_GPU_PARTICLES = 900;
// [seedU, seedV, seedW, cornerX, cornerY, phase, speedScale]
export const PRECIP_FLOATS_PER_VERTEX = 7;
export const PRECIP_VERTICES_PER_QUAD = 4;
export const PRECIP_FLOATS_PER_QUAD = PRECIP_FLOATS_PER_VERTEX * PRECIP_VERTICES_PER_QUAD;
export const PRECIP_INDICES_PER_QUAD = 6;

function seededRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Packs static pseudo-random 3D seeds & quad UV corners into a GPU vertex buffer once at init.
 * All precipitation advection, box wrapping, wind tilt, and snow flutter run directly in the GLSL vertex shader.
 */
export function packPrecipitationSeedVertices(
  count: number,
  outVertices: Float32Array,
): number {
  const safeCount = Math.min(
    Math.max(0, Math.floor(count)),
    Math.floor(outVertices.length / PRECIP_FLOATS_PER_QUAD),
  );

  for (let i = 0; i < safeCount; i++) {
    const su = seededRand(i * 5 + 1);
    const sv = seededRand(i * 5 + 2);
    const sw = seededRand(i * 5 + 3);
    const phase = seededRand(i * 5 + 4) * Math.PI * 2;
    const speedScale = 0.78 + seededRand(i * 5 + 5) * 0.5;

    const base = i * PRECIP_FLOATS_PER_QUAD;
    // 4 vertices per streak quad: (-1, 0), (+1, 0), (+1, 1), (-1, 1)
    const corners: readonly [number, number][] = [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 1],
    ];
    for (let c = 0; c < 4; c++) {
      const off = base + c * PRECIP_FLOATS_PER_VERTEX;
      outVertices[off] = su;
      outVertices[off + 1] = sv;
      outVertices[off + 2] = sw;
      outVertices[off + 3] = corners[c][0];
      outVertices[off + 4] = corners[c][1];
      outVertices[off + 5] = phase;
      outVertices[off + 6] = speedScale;
    }
  }

  return safeCount;
}

interface CesiumBufferInstance {
  destroy: () => void;
}

interface CesiumInternalModule {
  Buffer: {
    createVertexBuffer: (opts: {
      context: unknown;
      typedArray: Float32Array;
      usage: unknown;
    }) => CesiumBufferInstance;
    createIndexBuffer: (opts: {
      context: unknown;
      typedArray: Uint16Array;
      usage: unknown;
      indexDatatype: unknown;
    }) => CesiumBufferInstance;
  };
  BufferUsage: {
    STATIC_DRAW: unknown;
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

const PRECIP_VS = `
in vec3 a_seed;
in vec2 a_corner;
in vec2 a_params;

uniform float u_simTime;
uniform vec3 u_boxSize;
uniform vec3 u_windFlow;
uniform vec3 u_camRightEnu;
uniform vec4 u_streakShape; // x: streakLengthM, y: halfWidthM, z: isSnow, w: anchorShiftScale
uniform vec2 u_anchorShift; // east/north world wrap shift normalized

out vec2 v_uv;
out float v_edgeFade;
out float v_isSnow;

void main() {
  float phase = a_params.x;
  float speedScale = a_params.y;
  float isSnow = u_streakShape.z;

  vec3 normVel = vec3(
    u_windFlow.x / max(1.0, u_boxSize.x),
    u_windFlow.y / max(1.0, u_boxSize.y),
    -u_windFlow.z / max(1.0, u_boxSize.z)
  ) * speedScale;

  vec3 wrapped = fract(a_seed + vec3(u_anchorShift, 0.0) + normVel * u_simTime) - 0.5;
  vec3 baseEnu = wrapped * u_boxSize;

  if (isSnow > 0.5) {
    baseEnu.x += sin(u_simTime * 1.9 + phase) * 4.5;
    baseEnu.y += cos(u_simTime * 1.65 + phase * 1.37) * 4.5;
  }

  vec3 upTilt = normalize(vec3(-u_windFlow.x * 0.45, -u_windFlow.y * 0.45, max(8.0, u_windFlow.z)));
  float lenM = u_streakShape.x * mix(0.82, 1.18, fract(phase));
  float halfW = u_streakShape.y;

  vec3 worldEnu = baseEnu
    + upTilt * ((a_corner.y - 0.5) * lenM)
    + u_camRightEnu * (a_corner.x * halfW);

  vec4 centerClip = czm_modelViewProjection * vec4(baseEnu, 1.0);
  float nearCamFade = smoothstep(16.0, 48.0, centerClip.w);
  float horizFade = smoothstep(0.5, 0.34, max(abs(wrapped.x), abs(wrapped.y)));
  float vertFade = smoothstep(0.5, 0.36, abs(wrapped.z));

  v_uv = a_corner;
  v_edgeFade = horizFade * vertFade * nearCamFade;
  v_isSnow = isSnow;

  if (nearCamFade <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  } else {
    gl_Position = czm_modelViewProjection * vec4(worldEnu, 1.0);
    czm_vertexLogDepth();
  }
}
`;

const PRECIP_FS = `
in vec2 v_uv;
in float v_edgeFade;
in float v_isSnow;

uniform vec4 u_color;
uniform float u_lightningFlash;

void main() {
  float alpha = 0.0;
  if (v_isSnow > 0.5) {
    float r = length(vec2(v_uv.x, v_uv.y * 2.0 - 1.0));
    if (r > 1.0) discard;
    alpha = exp(-r * r * 4.2) * u_color.a * v_edgeFade;
  } else {
    float radial = exp(-v_uv.x * v_uv.x * 3.6);
    float tail = smoothstep(0.0, 0.22, v_uv.y) * smoothstep(1.0, 0.72, v_uv.y);
    alpha = radial * tail * u_color.a * v_edgeFade;
  }
  if (alpha < 0.01) discard;
  vec3 litColor = mix(u_color.rgb, vec3(0.92, 0.97, 1.0), clamp(u_lightningFlash * 0.65, 0.0, 0.65));
  out_FragColor = vec4(litColor, clamp(alpha, 0.0, 0.92));
  czm_writeLogDepth();
}
`;

/**
 * Direct GPU vertex-shader precipitation system (rain streaks, storm squalls, swirling snow).
 * Uploads static particle seeds once and executes all 3D wrapping, wind tilt, and flutter on the GPU.
 */
export class PrecipitationGpuPrimitive {
  public show = false;
  public readonly maxParticles: number;

  private readonly vertexData: Float32Array;
  private readonly indexData: Uint16Array;

  private activeCount = 0;
  private destroyed = false;
  private initializedGpu = false;
  private gpuSupported = true;
  private cullPrimitives = true;

  private vertexBuffer: CesiumBufferInstance | null = null;
  private indexBuffer: CesiumBufferInstance | null = null;
  private vertexArray: { destroy: () => void } | null = null;
  private shaderProgram: unknown = null;
  private renderState: unknown = null;
  private drawCommand: InstanceType<CesiumInternalModule['DrawCommand']> | null = null;

  private anchorLat = 33.712;
  private anchorLng = 73.052;
  private anchorElevM = 600;
  private boxRadiusM = 1800;
  private boxHeightM = 1450;

  private readonly centerCartesian = new Cesium.Cartesian3();
  private readonly modelMatrixScratch = Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY);
  private readonly boundingSphere = new Cesium.BoundingSphere(Cesium.Cartesian3.ZERO, 2400);
  private readonly boxSizeScratch = new Cesium.Cartesian3(3600, 3600, 1450);
  private readonly windFlowScratch = new Cesium.Cartesian3(18, -8, 120);
  private readonly camRightEnuScratch = new Cesium.Cartesian3(1, 0, 0);
  private readonly streakShapeScratch = new Cesium.Cartesian4(28, 0.75, 0, 1);
  private readonly anchorShiftScratch = new Cesium.Cartesian2(0, 0);
  private readonly colorScratch = new Cesium.Color(0.58, 0.77, 0.99, 0.62);
  private simTimeSec = 0;
  private lightningFlash = 0;

  private readonly uniformMap: Record<string, () => unknown> = {
    u_simTime: () => this.simTimeSec,
    u_boxSize: () => this.boxSizeScratch,
    u_windFlow: () => this.windFlowScratch,
    u_camRightEnu: () => this.camRightEnuScratch,
    u_streakShape: () => this.streakShapeScratch,
    u_anchorShift: () => this.anchorShiftScratch,
    u_color: () => this.colorScratch,
    u_lightningFlash: () => this.lightningFlash,
  };

  constructor(maxParticles = MAX_PRECIP_GPU_PARTICLES) {
    this.maxParticles = clamp(Math.floor(maxParticles), 64, MAX_PRECIP_GPU_PARTICLES);
    this.vertexData = new Float32Array(this.maxParticles * PRECIP_FLOATS_PER_QUAD);
    this.indexData = new Uint16Array(this.maxParticles * PRECIP_INDICES_PER_QUAD);

    packPrecipitationSeedVertices(this.maxParticles, this.vertexData);
    for (let i = 0; i < this.maxParticles; i++) {
      const vb = i * PRECIP_VERTICES_PER_QUAD;
      const ib = i * PRECIP_INDICES_PER_QUAD;
      this.indexData[ib] = vb;
      this.indexData[ib + 1] = vb + 1;
      this.indexData[ib + 2] = vb + 2;
      this.indexData[ib + 3] = vb;
      this.indexData[ib + 4] = vb + 2;
      this.indexData[ib + 5] = vb + 3;
    }
  }

  public configure(
    weather: WeatherMode,
    centerLat: number,
    centerLng: number,
    anchorElevM: number,
    windDirectionDeg: number,
    windSpeedKnots: number,
    particleCount: number,
    simTimeSec: number,
    cullPrimitives = true,
  ): void {
    if (this.destroyed) return;
    const isPrecip = weather === 'rain' || weather === 'storm' || weather === 'snow';
    this.show = isPrecip;
    this.cullPrimitives = cullPrimitives;
    if (!isPrecip) {
      this.activeCount = 0;
      return;
    }

    const isSnow = weather === 'snow';
    const isStorm = weather === 'storm';
    this.activeCount = clamp(Math.round(particleCount), 32, this.maxParticles);
    this.simTimeSec = simTimeSec;

    this.anchorLat = centerLat;
    this.anchorLng = centerLng;
    this.anchorElevM = Math.max(0, anchorElevM);
    this.boxRadiusM = isSnow ? 1350 : 1850;
    this.boxHeightM = isSnow ? 1100 : 1450;
    this.boxSizeScratch.x = this.boxRadiusM * 2;
    this.boxSizeScratch.y = this.boxRadiusM * 2;
    this.boxSizeScratch.z = this.boxHeightM;

    const metersPerDegLng = 111_320 * Math.max(0.2, Math.cos((this.anchorLat * Math.PI) / 180));
    const wrapEast = (this.anchorLng * metersPerDegLng) / this.boxSizeScratch.x;
    const wrapNorth = (this.anchorLat * 111_320) / this.boxSizeScratch.y;
    this.anchorShiftScratch.x = wrapEast - Math.floor(wrapEast);
    this.anchorShiftScratch.y = wrapNorth - Math.floor(wrapNorth);

    const flowHeadingRad = (normalizeAngleDeg(windDirectionDeg + 180) * Math.PI) / 180;
    const horizSpeedMps = clamp(windSpeedKnots * 0.514444, 4, 42) * (isStorm ? 1.55 : isSnow ? 0.55 : 1.0);
    this.windFlowScratch.x = Math.sin(flowHeadingRad) * horizSpeedMps;
    this.windFlowScratch.y = Math.cos(flowHeadingRad) * horizSpeedMps;
    this.windFlowScratch.z = isSnow ? 18 : isStorm ? 155 : 105;

    this.streakShapeScratch.x = isSnow ? 2.8 : isStorm ? 42 : 26;
    this.streakShapeScratch.y = isSnow ? 1.45 : isStorm ? 0.72 : 0.56;
    this.streakShapeScratch.z = isSnow ? 1.0 : 0.0;
    this.streakShapeScratch.w = 1.0;

    if (isSnow) {
      this.colorScratch.red = 0.96;
      this.colorScratch.green = 0.98;
      this.colorScratch.blue = 1.0;
      this.colorScratch.alpha = 0.82;
      this.lightningFlash = 0;
    } else if (isStorm) {
      this.colorScratch.red = 0.76;
      this.colorScratch.green = 0.84;
      this.colorScratch.blue = 0.94;
      this.colorScratch.alpha = 0.66;
      const pulse = Math.sin(simTimeSec * 2.1) * Math.sin(simTimeSec * 7.3);
      this.lightningFlash = pulse > 0.88 ? (pulse - 0.88) / 0.12 : 0;
    } else {
      this.colorScratch.red = 0.58;
      this.colorScratch.green = 0.78;
      this.colorScratch.blue = 0.98;
      this.colorScratch.alpha = 0.58;
      this.lightningFlash = 0;
    }

    Cesium.Cartesian3.fromDegrees(
      this.anchorLng,
      this.anchorLat,
      this.anchorElevM + this.boxHeightM * 0.45,
      undefined,
      this.centerCartesian,
    );
    Cesium.Transforms.eastNorthUpToFixedFrame(
      this.centerCartesian,
      undefined,
      this.modelMatrixScratch,
    );
    Cesium.Cartesian3.clone(this.centerCartesian, this.boundingSphere.center);
    this.boundingSphere.radius = Math.hypot(this.boxRadiusM, this.boxHeightM * 0.5) * 1.15;
  }

  public advanceShaderTime(simTimeSec: number, camRightWC?: Cesium.Cartesian3): void {
    this.simTimeSec = simTimeSec;
    if (this.show && this.activeCount > 0) {
      if (camRightWC) {
        const m = this.modelMatrixScratch;
        const rx = camRightWC.x * m[0] + camRightWC.y * m[1] + camRightWC.z * m[2];
        const ry = camRightWC.x * m[4] + camRightWC.y * m[5] + camRightWC.z * m[6];
        const rz = camRightWC.x * m[8] + camRightWC.y * m[9] + camRightWC.z * m[10];
        const len = Math.max(1e-5, Math.hypot(rx, ry, rz));
        this.camRightEnuScratch.x = rx / len;
        this.camRightEnuScratch.y = ry / len;
        this.camRightEnuScratch.z = rz / len;
      }
      if (this.streakShapeScratch.z < 0.5 && this.colorScratch.alpha > 0.6) {
        const pulse = Math.sin(simTimeSec * 2.1) * Math.sin(simTimeSec * 7.3);
        this.lightningFlash = pulse > 0.88 ? (pulse - 0.88) / 0.12 : 0;
      }
    }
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
      this.vertexBuffer = internal.Buffer.createVertexBuffer({
        context,
        typedArray: this.vertexData,
        usage: internal.BufferUsage.STATIC_DRAW,
      });
      this.indexBuffer = internal.Buffer.createIndexBuffer({
        context,
        typedArray: this.indexData,
        usage: internal.BufferUsage.STATIC_DRAW,
        indexDatatype: Cesium.IndexDatatype.UNSIGNED_SHORT,
      });
      const stride = PRECIP_FLOATS_PER_VERTEX * 4;
      this.vertexArray = new internal.VertexArray({
        context,
        attributes: [
          {
            index: 0,
            vertexBuffer: this.vertexBuffer,
            componentsPerAttribute: 3,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 0,
            strideInBytes: stride,
          },
          {
            index: 1,
            vertexBuffer: this.vertexBuffer,
            componentsPerAttribute: 2,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 12,
            strideInBytes: stride,
          },
          {
            index: 2,
            vertexBuffer: this.vertexBuffer,
            componentsPerAttribute: 2,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 20,
            strideInBytes: stride,
          },
        ],
        indexBuffer: this.indexBuffer,
      });
      this.shaderProgram = internal.ShaderProgram.fromCache({
        context,
        vertexShaderSource: PRECIP_VS,
        fragmentShaderSource: PRECIP_FS,
        attributeLocations: {
          a_seed: 0,
          a_corner: 1,
          a_params: 2,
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
        shaderProgram: this.shaderProgram,
        vertexArray: this.vertexArray,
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
    camera?: { rightWC?: Cesium.Cartesian3 };
  }): void {
    if (this.destroyed || !this.show || this.activeCount <= 0) return;
    if (!frameState?.passes?.render) return;
    if (!this.ensureGpuResources(frameState) || !this.drawCommand) return;

    if (frameState.camera?.rightWC) {
      this.advanceShaderTime(this.simTimeSec, frameState.camera.rightWC);
    }

    this.drawCommand.count = this.activeCount * PRECIP_INDICES_PER_QUAD;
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
      this.vertexArray?.destroy();
    } catch {
      // ignore teardown
    }
    this.vertexArray = null;
    this.vertexBuffer = null;
    this.indexBuffer = null;
    this.drawCommand = null;
    this.shaderProgram = null;
  }
}
