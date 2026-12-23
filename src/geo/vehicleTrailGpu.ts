import * as Cesium from 'cesium';
import {
  MAX_TRAIL_BREADCRUMB_QUADS,
  MAX_TRAIL_RIBBON_INDICES,
  MAX_TRAIL_RIBBON_VERTICES,
  packVehicleTrailBuffers,
  TRAIL_BREADCRUMB_FLOATS_PER_VERTEX,
  TRAIL_RIBBON_FLOATS_PER_VERTEX,
  type VehicleTrailRenderInput,
} from './vehicleTrails';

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
      typedArray?: Uint16Array;
      sizeInBytes?: number;
      usage: unknown;
      indexDatatype: unknown;
    }) => CesiumBufferInstance;
  };
  BufferUsage: {
    DYNAMIC_DRAW: unknown;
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
    count: number;
    offset: number;
    cull: boolean;
  };
  Pass: {
    TRANSLUCENT: unknown;
  };
}

const RIBBON_VS = `
in vec3 position;
in float a_edge;
in vec4 a_color;
out float v_edge;
out vec4 v_color;
void main() {
  v_edge = a_edge;
  v_color = a_color;
  gl_Position = czm_modelViewProjection * vec4(position, 1.0);
  czm_vertexLogDepth();
}
`;

const RIBBON_FS = `
in float v_edge;
in vec4 v_color;
void main() {
  float e = clamp(abs(v_edge), 0.0, 1.0);
  float edgeFeather = smoothstep(1.0, 0.14, e);
  float coreGlow = exp(-e * e * 4.8);
  float finalAlpha = clamp(v_color.a * edgeFeather, 0.0, 0.94);
  if (finalAlpha < 0.008) discard;
  vec3 boosted = mix(v_color.rgb, vec3(1.0), coreGlow * clamp(v_color.a * 0.78, 0.0, 0.74));
  out_FragColor = vec4(boosted, finalAlpha);
  czm_writeLogDepth();
}
`;

const BREADCRUMB_VS = `
in vec3 position;
in vec2 a_uv;
in vec4 a_color;
out vec2 v_uv;
out vec4 v_color;
void main() {
  v_uv = a_uv;
  v_color = a_color;
  gl_Position = czm_modelViewProjection * vec4(position, 1.0);
  czm_vertexLogDepth();
}
`;

const BREADCRUMB_FS = `
in vec2 v_uv;
in vec4 v_color;
void main() {
  float r = length(v_uv);
  if (r > 1.0) discard;
  float core = exp(-r * r * 14.0);
  float halo = exp(-r * r * 3.1) * 0.72;
  float glow = clamp((core + halo) * v_color.a, 0.0, 1.0);
  if (glow < 0.01) discard;
  vec3 col = mix(v_color.rgb, vec3(1.0), clamp(core * 0.9, 0.0, 0.92));
  out_FragColor = vec4(col, glow);
  czm_writeLogDepth();
}
`;

/**
 * Custom zero-GC Cesium WebGL primitive rendering fading 3D flight altitude ribbons
 * + glowing spherical Gaussian particle breadcrumbs in two batched DrawCommands.
 */
export class VehicleTrailGpuPrimitive {
  public show = true;

  private readonly ribbonVertices = new Float32Array(
    MAX_TRAIL_RIBBON_VERTICES * TRAIL_RIBBON_FLOATS_PER_VERTEX,
  );
  private readonly ribbonIndices = new Uint16Array(MAX_TRAIL_RIBBON_INDICES);
  private readonly breadcrumbVertices = new Float32Array(
    MAX_TRAIL_BREADCRUMB_QUADS * 4 * TRAIL_BREADCRUMB_FLOATS_PER_VERTEX,
  );
  private readonly breadcrumbIndices = new Uint16Array(MAX_TRAIL_BREADCRUMB_QUADS * 6);

  private activeRibbonVertices = 0;
  private activeRibbonIndices = 0;
  private activeBreadcrumbQuads = 0;
  private dirty = false;
  private destroyed = false;
  private initializedGpu = false;
  private gpuSupported = true;
  private cullPrimitives = true;

  private ribbonVbo: CesiumBufferInstance | null = null;
  private ribbonIbo: CesiumBufferInstance | null = null;
  private ribbonVao: { destroy: () => void } | null = null;
  private ribbonShader: unknown = null;
  private ribbonCmd: InstanceType<CesiumInternalModule['DrawCommand']> | null = null;

  private bcVbo: CesiumBufferInstance | null = null;
  private bcIbo: CesiumBufferInstance | null = null;
  private bcVao: { destroy: () => void } | null = null;
  private bcShader: unknown = null;
  private bcCmd: InstanceType<CesiumInternalModule['DrawCommand']> | null = null;

  private renderState: unknown = null;

  private readonly centerCartesian = new Cesium.Cartesian3();
  private readonly enuScratch = new Cesium.Matrix4();
  private readonly modelMatrixScratch = Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY);
  private readonly boundingSphere = new Cesium.BoundingSphere(Cesium.Cartesian3.ZERO, 40_000);
  private readonly eastBasis: [number, number, number] = [1, 0, 0];
  private readonly northBasis: [number, number, number] = [0, 1, 0];
  private readonly upBasis: [number, number, number] = [0, 0, 1];
  private readonly camRightBasis: [number, number, number] = [1, 0, 0];
  private readonly camUpBasis: [number, number, number] = [0, 0, 1];

  constructor() {
    for (let q = 0; q < MAX_TRAIL_BREADCRUMB_QUADS; q++) {
      const vb = q * 4;
      const ib = q * 6;
      this.breadcrumbIndices[ib] = vb;
      this.breadcrumbIndices[ib + 1] = vb + 1;
      this.breadcrumbIndices[ib + 2] = vb + 2;
      this.breadcrumbIndices[ib + 3] = vb;
      this.breadcrumbIndices[ib + 4] = vb + 2;
      this.breadcrumbIndices[ib + 5] = vb + 3;
    }
  }

  public updateTrails(
    vehicles: readonly VehicleTrailRenderInput[],
    centerLat: number,
    centerLng: number,
    centerAltM: number,
    camRightWC: Cesium.Cartesian3,
    camUpWC: Cesium.Cartesian3,
    simTimeSec: number,
    exaggeration: number,
    groundSampler?: (lat: number, lng: number) => number,
    cullPrimitives = true,
  ): void {
    if (this.destroyed) return;
    this.cullPrimitives = cullPrimitives;
    if (vehicles.length === 0) {
      this.activeRibbonVertices = 0;
      this.activeRibbonIndices = 0;
      this.activeBreadcrumbQuads = 0;
      return;
    }

    Cesium.Cartesian3.fromDegrees(
      centerLng,
      centerLat,
      centerAltM,
      undefined,
      this.centerCartesian,
    );
    Cesium.Transforms.eastNorthUpToFixedFrame(
      this.centerCartesian,
      undefined,
      this.enuScratch,
    );

    const m = this.enuScratch;
    this.eastBasis[0] = m[0];
    this.eastBasis[1] = m[1];
    this.eastBasis[2] = m[2];
    this.northBasis[0] = m[4];
    this.northBasis[1] = m[5];
    this.northBasis[2] = m[6];
    this.upBasis[0] = m[8];
    this.upBasis[1] = m[9];
    this.upBasis[2] = m[10];

    this.camRightBasis[0] = camRightWC.x;
    this.camRightBasis[1] = camRightWC.y;
    this.camRightBasis[2] = camRightWC.z;
    this.camUpBasis[0] = camUpWC.x;
    this.camUpBasis[1] = camUpWC.y;
    this.camUpBasis[2] = camUpWC.z;

    Cesium.Matrix4.fromTranslation(this.centerCartesian, this.modelMatrixScratch);
    Cesium.Cartesian3.clone(this.centerCartesian, this.boundingSphere.center);

    const counts = packVehicleTrailBuffers(
      vehicles,
      {
        centerLat,
        centerLng,
        centerAltM,
        eastEcef: this.eastBasis,
        northEcef: this.northBasis,
        upEcef: this.upBasis,
        camRightEcef: this.camRightBasis,
        camUpEcef: this.camUpBasis,
        simTimeSec,
        exaggeration,
        groundSampler,
      },
      this.ribbonVertices,
      this.ribbonIndices,
      this.breadcrumbVertices,
    );

    this.activeRibbonVertices = counts.ribbonVertices;
    this.activeRibbonIndices = counts.ribbonIndices;
    this.activeBreadcrumbQuads = counts.breadcrumbQuads;
    this.dirty = true;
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
      this.renderState = internal.RenderState.fromCache({
        depthTest: { enabled: true },
        depthMask: false,
        blending: internal.BlendingState.ALPHA_BLEND,
        cull: { enabled: false },
      });

      this.ribbonVbo = internal.Buffer.createVertexBuffer({
        context,
        sizeInBytes: this.ribbonVertices.byteLength,
        usage: internal.BufferUsage.DYNAMIC_DRAW,
      });
      this.ribbonIbo = internal.Buffer.createIndexBuffer({
        context,
        sizeInBytes: this.ribbonIndices.byteLength,
        usage: internal.BufferUsage.DYNAMIC_DRAW,
        indexDatatype: Cesium.IndexDatatype.UNSIGNED_SHORT,
      });
      this.ribbonVao = new internal.VertexArray({
        context,
        attributes: [
          {
            index: 0,
            vertexBuffer: this.ribbonVbo,
            componentsPerAttribute: 3,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 0,
            strideInBytes: TRAIL_RIBBON_FLOATS_PER_VERTEX * 4,
          },
          {
            index: 1,
            vertexBuffer: this.ribbonVbo,
            componentsPerAttribute: 1,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 12,
            strideInBytes: TRAIL_RIBBON_FLOATS_PER_VERTEX * 4,
          },
          {
            index: 2,
            vertexBuffer: this.ribbonVbo,
            componentsPerAttribute: 4,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 16,
            strideInBytes: TRAIL_RIBBON_FLOATS_PER_VERTEX * 4,
          },
        ],
        indexBuffer: this.ribbonIbo,
      });
      this.ribbonShader = internal.ShaderProgram.fromCache({
        context,
        vertexShaderSource: RIBBON_VS,
        fragmentShaderSource: RIBBON_FS,
        attributeLocations: {
          position: 0,
          a_edge: 1,
          a_color: 2,
        },
      });
      this.ribbonCmd = new internal.DrawCommand({
        owner: this,
        boundingVolume: this.boundingSphere,
        modelMatrix: this.modelMatrixScratch,
        primitiveType: Cesium.PrimitiveType.TRIANGLES,
        shaderProgram: this.ribbonShader,
        vertexArray: this.ribbonVao,
        renderState: this.renderState,
        pass: internal.Pass.TRANSLUCENT,
        count: 0,
        offset: 0,
        cull: this.cullPrimitives,
      });

      this.bcVbo = internal.Buffer.createVertexBuffer({
        context,
        sizeInBytes: this.breadcrumbVertices.byteLength,
        usage: internal.BufferUsage.DYNAMIC_DRAW,
      });
      this.bcIbo = internal.Buffer.createIndexBuffer({
        context,
        typedArray: this.breadcrumbIndices,
        usage: internal.BufferUsage.STATIC_DRAW,
        indexDatatype: Cesium.IndexDatatype.UNSIGNED_SHORT,
      });
      this.bcVao = new internal.VertexArray({
        context,
        attributes: [
          {
            index: 0,
            vertexBuffer: this.bcVbo,
            componentsPerAttribute: 3,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 0,
            strideInBytes: TRAIL_BREADCRUMB_FLOATS_PER_VERTEX * 4,
          },
          {
            index: 1,
            vertexBuffer: this.bcVbo,
            componentsPerAttribute: 2,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 12,
            strideInBytes: TRAIL_BREADCRUMB_FLOATS_PER_VERTEX * 4,
          },
          {
            index: 2,
            vertexBuffer: this.bcVbo,
            componentsPerAttribute: 4,
            componentDatatype: Cesium.ComponentDatatype.FLOAT,
            offsetInBytes: 20,
            strideInBytes: TRAIL_BREADCRUMB_FLOATS_PER_VERTEX * 4,
          },
        ],
        indexBuffer: this.bcIbo,
      });
      this.bcShader = internal.ShaderProgram.fromCache({
        context,
        vertexShaderSource: BREADCRUMB_VS,
        fragmentShaderSource: BREADCRUMB_FS,
        attributeLocations: {
          position: 0,
          a_uv: 1,
          a_color: 2,
        },
      });
      this.bcCmd = new internal.DrawCommand({
        owner: this,
        boundingVolume: this.boundingSphere,
        modelMatrix: this.modelMatrixScratch,
        primitiveType: Cesium.PrimitiveType.TRIANGLES,
        shaderProgram: this.bcShader,
        vertexArray: this.bcVao,
        renderState: this.renderState,
        pass: internal.Pass.TRANSLUCENT,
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
    if (this.destroyed || !this.show) return;
    if (this.activeRibbonIndices <= 0 && this.activeBreadcrumbQuads <= 0) return;
    if (!frameState?.passes?.render) return;
    if (
      !this.ensureGpuResources(frameState) ||
      !this.ribbonCmd ||
      !this.bcCmd ||
      !this.ribbonVbo ||
      !this.ribbonIbo ||
      !this.bcVbo
    ) {
      return;
    }

    if (this.dirty) {
      if (this.activeRibbonVertices > 0 && this.activeRibbonIndices > 0) {
        this.ribbonVbo.copyFromArrayView(
          this.ribbonVertices.subarray(
            0,
            this.activeRibbonVertices * TRAIL_RIBBON_FLOATS_PER_VERTEX,
          ),
          0,
        );
        this.ribbonIbo.copyFromArrayView(
          this.ribbonIndices.subarray(0, this.activeRibbonIndices),
          0,
        );
      }
      if (this.activeBreadcrumbQuads > 0) {
        this.bcVbo.copyFromArrayView(
          this.breadcrumbVertices.subarray(
            0,
            this.activeBreadcrumbQuads * 4 * TRAIL_BREADCRUMB_FLOATS_PER_VERTEX,
          ),
          0,
        );
      }
      this.dirty = false;
    }

    if (this.activeRibbonIndices > 0) {
      this.ribbonCmd.count = this.activeRibbonIndices;
      this.ribbonCmd.modelMatrix = this.modelMatrixScratch;
      this.ribbonCmd.boundingVolume = this.boundingSphere;
      this.ribbonCmd.cull = this.cullPrimitives;
      frameState.commandList?.push(this.ribbonCmd);
    }

    if (this.activeBreadcrumbQuads > 0) {
      this.bcCmd.count = this.activeBreadcrumbQuads * 6;
      this.bcCmd.modelMatrix = this.modelMatrixScratch;
      this.bcCmd.boundingVolume = this.boundingSphere;
      this.bcCmd.cull = this.cullPrimitives;
      frameState.commandList?.push(this.bcCmd);
    }
  }

  public isDestroyed(): boolean {
    return this.destroyed;
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    try {
      this.ribbonVao?.destroy();
      this.bcVao?.destroy();
    } catch {
      // Ignore teardown errors
    }
    this.ribbonVao = null;
    this.ribbonVbo = null;
    this.ribbonIbo = null;
    this.ribbonCmd = null;
    this.bcVao = null;
    this.bcVbo = null;
    this.bcIbo = null;
    this.bcCmd = null;
  }
}
