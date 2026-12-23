import * as Cesium from 'cesium';
import { clamp, normalizeAngleDeg } from './geodesy';
import { computeWeatherWindVisuals } from './instrumentDynamics';
import {
  packWindVortexGpuSeedVertices,
  WIND_GPU_SEED_FLOATS_PER_FILAMENT,
  WIND_GPU_SEED_FLOATS_PER_VERTEX,
  WIND_INDICES_PER_FILAMENT,
  WIND_VERTICES_PER_FILAMENT,
  type WindParticleFieldConfig,
} from './windParticles';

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

const WIND_STREAM_VS = `
in vec3 a_seed;
in vec2 a_shape;  // x: endFlag (0 tail / 1 head), y: planeSign (-1/+1 horiz, -2/+2 vert)
in vec2 a_params; // x: phase, y: turbScale

uniform float u_simTime;
uniform vec3 u_boxSize;
uniform vec3 u_flowVel;
uniform vec2 u_anchorShift;
uniform vec4 u_streamGeom; // x: streakLenM, y: halfWidthM, z: turbAmp, w: verticalTiltRatio
uniform vec4 u_windVisual; // x: stratumMix (0..1), y: turbIntensity (0..1), z: curlScale, w: boxHeightNorm

out float v_alpha;
out float v_stratum;
out float v_turb;
out float v_endFlag;

void main() {
  float endFlag = a_shape.x;
  float planeCode = a_shape.y;
  float phase = a_params.x;
  float turbScale = a_params.y;
  float localStratum = fract(phase * 0.3183);
  float stratumSpeed = 0.78 + localStratum * 0.48;

  vec3 normVel = vec3(
    u_flowVel.x / max(1.0, u_boxSize.x),
    u_flowVel.y / max(1.0, u_boxSize.y),
    u_flowVel.z / max(1.0, u_boxSize.z)
  ) * stratumSpeed;

  vec3 wrapped = fract(a_seed + vec3(u_anchorShift, 0.0) + normVel * u_simTime) - 0.5;
  vec3 headEnu = wrapped * u_boxSize;

  vec2 flowHoriz = normalize(vec2(u_flowVel.x, u_flowVel.y) + vec2(0.0001, 0.0));
  vec2 perpHoriz = vec2(-flowHoriz.y, flowHoriz.x);

  float turbAmp = u_streamGeom.z;
  float vortexOmega = 2.0 + turbAmp * 3.1;
  float theta = u_simTime * vortexOmega + phase + (1.0 - endFlag) * 0.68;
  float swirlRadius = (14.0 + turbAmp * 58.0) * turbScale * u_windVisual.z;

  vec3 vortexDisp = vec3(
    perpHoriz.x * sin(theta) + flowHoriz.x * 0.28 * cos(theta),
    perpHoriz.y * sin(theta) + flowHoriz.y * 0.28 * cos(theta),
    cos(theta * 1.35) * 0.72
  ) * swirlRadius;

  float streakLen = u_streamGeom.x * (0.85 + 0.34 * localStratum);
  vec3 flowDir3 = normalize(vec3(flowHoriz.x, flowHoriz.y, u_streamGeom.w * 0.45));
  vec3 posEnu = headEnu - flowDir3 * ((1.0 - endFlag) * streakLen) + vortexDisp;

  // Taper width from tail to nose and expand horizontal + vertical crossed vanes
  float widthFactor = mix(0.24, 1.0, endFlag) * u_streamGeom.y;
  if (abs(planeCode) < 1.5) {
    float s = sign(planeCode);
    posEnu.xy += perpHoriz * (s * widthFactor);
  } else {
    float s = sign(planeCode);
    posEnu.z += s * widthFactor * 0.88;
  }

  float edgeBox = smoothstep(0.5, 0.34, max(abs(wrapped.x), abs(wrapped.y))) *
                  smoothstep(0.5, 0.34, abs(wrapped.z));
  float baseAlpha = mix(0.07, clamp(0.68 + turbAmp * 0.32, 0.52, 0.95), endFlag);
  v_alpha = baseAlpha * edgeBox;
  v_stratum = clamp(u_windVisual.x * 0.78 + (wrapped.z + 0.5) * 0.35, 0.0, 1.0);
  v_turb = clamp(turbAmp * (0.65 + turbScale * 0.42), 0.0, 1.0);
  v_endFlag = endFlag;

  gl_Position = czm_modelViewProjection * vec4(posEnu, 1.0);
  czm_vertexLogDepth();
}
`;

const WIND_STREAM_FS = `
in float v_alpha;
in float v_stratum;
in float v_turb;
in float v_endFlag;
uniform vec4 u_tailColor;
uniform vec4 u_headColor;
void main() {
  float fade = clamp(v_alpha, 0.0, 1.0);
  if (fade < 0.01) discard;
  vec3 baseCol = mix(u_tailColor.rgb, u_headColor.rgb, clamp(fade * 1.25, 0.0, 1.0));
  vec3 jetCol = vec3(0.38, 0.62, 1.0);
  vec3 shearCol = vec3(0.98, 0.62, 0.24);
  vec3 stratumCol = mix(baseCol, jetCol, smoothstep(0.45, 0.95, v_stratum) * 0.58);
  vec3 col = mix(stratumCol, shearCol, smoothstep(0.48, 0.95, v_turb) * v_endFlag * 0.52);
  out_FragColor = vec4(col, fade * u_headColor.a);
  czm_writeLogDepth();
}
`;

/**
 * Direct GPU vertex-shader aerodynamic wind & vortex stream visualizer.
 * Uploads static filament seeds once as STATIC_DRAW and computes 100% of wind advection,
 * Kelvin-Helmholtz vortex curl, and life envelopes on the GPU with zero per-frame vertex uploads.
 */
export class WindStreamGpuPrimitive {
  public show = true;
  public readonly maxParticles: number;

  private readonly vertexData: Float32Array;
  private readonly indexData: Uint16Array;

  private activeQuads = 0;
  private destroyed = false;
  private initializedGpu = false;
  private gpuSupported = true;
  private cullPrimitives = true;
  private simTimeSec = 0;

  private vertexBuffer: CesiumBufferInstance | null = null;
  private indexBuffer: CesiumBufferInstance | null = null;
  private vertexArray: { destroy: () => void } | null = null;
  private shaderProgram: unknown = null;
  private renderState: unknown = null;
  private drawCommand: InstanceType<CesiumInternalModule['DrawCommand']> | null = null;

  private readonly centerCartesian = new Cesium.Cartesian3();
  private readonly modelMatrixScratch = Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY);
  private readonly boundingSphere = new Cesium.BoundingSphere(Cesium.Cartesian3.ZERO, 6000);
  private readonly boxSizeScratch = new Cesium.Cartesian3(4400, 4400, 1900);
  private readonly flowVelScratch = new Cesium.Cartesian3(24, 12, 2);
  private readonly anchorShiftScratch = new Cesium.Cartesian2(0, 0);
  private readonly streamGeomScratch = new Cesium.Cartesian4(220, 9.5, 0.3, 0.08);
  private readonly windVisualScratch = new Cesium.Cartesian4(0.35, 0.25, 1.0, 1.0);
  private readonly tailColorScratch = new Cesium.Color(0.22, 0.74, 0.98, 0.15);
  private readonly headColorScratch = new Cesium.Color(0.55, 0.9, 1.0, 0.72);

  private readonly uniformMap: Record<string, () => unknown> = {
    u_simTime: () => this.simTimeSec,
    u_boxSize: () => this.boxSizeScratch,
    u_flowVel: () => this.flowVelScratch,
    u_anchorShift: () => this.anchorShiftScratch,
    u_streamGeom: () => this.streamGeomScratch,
    u_windVisual: () => this.windVisualScratch,
    u_tailColor: () => this.tailColorScratch,
    u_headColor: () => this.headColorScratch,
  };

  constructor(initialConfig: WindParticleFieldConfig) {
    this.maxParticles = Math.max(16, Math.min(320, initialConfig.count));
    this.vertexData = new Float32Array(this.maxParticles * WIND_GPU_SEED_FLOATS_PER_FILAMENT);
    this.indexData = new Uint16Array(this.maxParticles * WIND_INDICES_PER_FILAMENT);

    packWindVortexGpuSeedVertices(this.maxParticles, this.vertexData);

    for (let i = 0; i < this.maxParticles; i++) {
      const vBase = i * WIND_VERTICES_PER_FILAMENT;
      const iBase = i * WIND_INDICES_PER_FILAMENT;
      this.indexData[iBase] = vBase;
      this.indexData[iBase + 1] = vBase + 1;
      this.indexData[iBase + 2] = vBase + 2;
      this.indexData[iBase + 3] = vBase;
      this.indexData[iBase + 4] = vBase + 2;
      this.indexData[iBase + 5] = vBase + 3;

      this.indexData[iBase + 6] = vBase + 4;
      this.indexData[iBase + 7] = vBase + 5;
      this.indexData[iBase + 8] = vBase + 6;
      this.indexData[iBase + 9] = vBase + 4;
      this.indexData[iBase + 10] = vBase + 6;
      this.indexData[iBase + 11] = vBase + 7;
    }

    this.stepAndPack(initialConfig, 0.016, 0, 1.0);
  }

  public isGpuBufferReused(): boolean {
    return this.gpuSupported;
  }

  public stepAndPack(
    config: WindParticleFieldConfig,
    _dtSec: number,
    simTimeSec: number,
    densityScale: number,
    ribbonHalfWidthM?: number,
    cullPrimitives = true,
  ): void {
    if (this.destroyed) return;
    this.simTimeSec = simTimeSec;
    this.cullPrimitives = cullPrimitives;
    this.activeQuads = clamp(
      Math.round(this.maxParticles * clamp(densityScale, 0.25, 1.0)),
      12,
      this.maxParticles,
    );

    const weatherVisuals = computeWeatherWindVisuals(
      config.weather,
      config.windSpeedKnots,
      config.turbulenceIntensity,
    );

    const boxSpan = Math.max(1200, config.radiusMeters * 2);
    const boxHeight = clamp(
      config.boxHeightMeters ?? Math.max(950, Math.min(4800, config.radiusMeters * 0.95)),
      950,
      14_000,
    );
    this.boxSizeScratch.x = boxSpan;
    this.boxSizeScratch.y = boxSpan;
    this.boxSizeScratch.z = boxHeight;

    const spatialScale = clamp(config.radiusMeters / 2300, 0.85, 36);
    const stratumMix =
      config.altitudeLayer === 'jetstream'
        ? 1.0
        : config.altitudeLayer === 'mid'
          ? 0.55
          : config.altitudeLayer === 'low'
            ? 0.08
            : clamp((config.centerAltM - 1200) / 8500, 0.18, 0.85);

    const metersPerDegLng = 111_320 * Math.max(0.2, Math.cos((config.centerLat * Math.PI) / 180));
    const shiftE = (config.centerLng * metersPerDegLng) / boxSpan;
    const shiftN = (config.centerLat * 111_320) / boxSpan;
    this.anchorShiftScratch.x = shiftE - Math.floor(shiftE);
    this.anchorShiftScratch.y = shiftN - Math.floor(shiftN);

    const flowHeadingRad = (normalizeAngleDeg(config.windDirectionDeg + 180) * Math.PI) / 180;
    const speedMps =
      Math.max(12, weatherVisuals.effectiveSpeedKnots * 0.514444) *
      5.2 *
      Math.pow(spatialScale, 0.62) *
      (0.85 + weatherVisuals.streakLengthMultiplier * 0.25);

    this.flowVelScratch.x = Math.sin(flowHeadingRad) * speedMps;
    this.flowVelScratch.y = Math.cos(flowHeadingRad) * speedMps;
    this.flowVelScratch.z = speedMps * weatherVisuals.verticalTiltRatio * 0.35;

    const streakLenM = clamp(
      (95 + weatherVisuals.effectiveSpeedKnots * 4.8) *
        weatherVisuals.streakLengthMultiplier *
        Math.pow(spatialScale, 0.68),
      105,
      boxSpan * 0.16,
    );
    const headHalfW =
      ribbonHalfWidthM ??
      clamp(
        (6.2 + weatherVisuals.effectiveSpeedKnots * 0.14) *
          weatherVisuals.ribbonThicknessMultiplier *
          Math.pow(spatialScale, 0.55),
        6.2,
        420,
      );

    this.streamGeomScratch.x = streakLenM;
    this.streamGeomScratch.y = headHalfW;
    this.streamGeomScratch.z = weatherVisuals.effectiveTurbulence;
    this.streamGeomScratch.w = weatherVisuals.verticalTiltRatio;

    this.windVisualScratch.x = stratumMix;
    this.windVisualScratch.y = weatherVisuals.effectiveTurbulence;
    this.windVisualScratch.z = Math.pow(spatialScale, 0.58);
    this.windVisualScratch.w = boxHeight / 10_000;

    Cesium.Cartesian3.fromDegrees(
      config.centerLng,
      config.centerLat,
      config.centerAltM,
      undefined,
      this.centerCartesian,
    );
    Cesium.Transforms.eastNorthUpToFixedFrame(
      this.centerCartesian,
      undefined,
      this.modelMatrixScratch,
    );
    Cesium.Cartesian3.clone(this.centerCartesian, this.boundingSphere.center);
    this.boundingSphere.radius = Math.max(2400, config.radiusMeters * 1.45, boxHeight * 0.85);

    const turbBoost = clamp((weatherVisuals.effectiveTurbulence - 0.25) * 0.2, 0, 0.18);
    this.tailColorScratch.red = weatherVisuals.tailRgba[0];
    this.tailColorScratch.green = weatherVisuals.tailRgba[1];
    this.tailColorScratch.blue = weatherVisuals.tailRgba[2];
    this.tailColorScratch.alpha = weatherVisuals.tailRgba[3];

    this.headColorScratch.red = clamp(weatherVisuals.headRgba[0] + turbBoost * 0.35, 0, 1);
    this.headColorScratch.green = weatherVisuals.headRgba[1];
    this.headColorScratch.blue = weatherVisuals.headRgba[2];
    this.headColorScratch.alpha = clamp(weatherVisuals.headRgba[3] + turbBoost * 0.25, 0.55, 0.94);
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
      const stride = WIND_GPU_SEED_FLOATS_PER_VERTEX * 4;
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
        vertexShaderSource: WIND_STREAM_VS,
        fragmentShaderSource: WIND_STREAM_FS,
        attributeLocations: {
          a_seed: 0,
          a_shape: 1,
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
  }): void {
    if (this.destroyed || !this.show || this.activeQuads <= 0) return;
    if (!frameState?.passes?.render) return;
    if (!this.ensureGpuResources(frameState) || !this.drawCommand) {
      return;
    }

    this.drawCommand.count = this.activeQuads * WIND_INDICES_PER_FILAMENT;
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
      // ignore teardown errors
    }
    this.vertexArray = null;
    this.vertexBuffer = null;
    this.indexBuffer = null;
    this.drawCommand = null;
    this.shaderProgram = null;
  }
}
