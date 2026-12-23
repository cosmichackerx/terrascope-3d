import * as Cesium from 'cesium';
import { getImageryFilterSpec } from './imageryFilters';
import type { ImageryFilterMode } from './types';

/**
 * Lightweight single-pass GLSL 3.00 ES PostProcessStage for CesiumJS that applies
 * Infrared Thermal, False-Color Vegetation (NDVI), and Nighttime Lights composite grading
 * across rendered globe tiles while keeping sky pixels natural and readable.
 */
const IMAGERY_FILTER_FRAGMENT_SHADER = `
uniform sampler2D colorTexture;
uniform sampler2D depthTexture;
uniform vec3 u_skyBgColor;
uniform float u_filterMode;

in vec2 v_textureCoordinates;

void main(void) {
  vec4 sceneSample = texture(colorTexture, v_textureCoordinates);
  vec3 color = sceneSample.rgb;

  if (u_filterMode < 0.5) {
    out_FragColor = sceneSample;
    return;
  }

  float depth = czm_readDepth(depthTexture, v_textureCoordinates);
  float bgDiff = length(color - u_skyBgColor);
  float skyMask = step(0.9999, depth) * (1.0 - smoothstep(0.014, 0.048, bgDiff));

  vec3 filtered = color;

  float luma = dot(color, vec3(0.299, 0.587, 0.114));

  if (u_filterMode < 1.5) {
    // 1. Infrared Thermal & False-Color Near-IR Composite with hillshade relief
    float thermal = clamp(
      color.r * 0.44 + color.g * 0.48 + (1.0 - color.b) * 0.14 - max(0.0, color.b - color.r) * 0.35,
      0.0,
      1.0
    );
    vec3 c0 = vec3(0.08, 0.06, 0.28);
    vec3 c1 = vec3(0.46, 0.10, 0.74);
    vec3 c2 = vec3(0.94, 0.32, 0.16);
    vec3 c3 = vec3(1.00, 0.96, 0.68);
    if (thermal < 0.28) {
      filtered = mix(c0, c1, thermal / 0.28);
    } else if (thermal < 0.62) {
      filtered = mix(c1, c2, (thermal - 0.28) / 0.34);
    } else {
      filtered = mix(c2, c3, (thermal - 0.62) / 0.38);
    }
    filtered *= (0.72 + luma * 0.38);
    vec3 nightSky = vec3(0.04, 0.05, 0.14);
    out_FragColor = vec4(clamp(mix(filtered, mix(color, nightSky, 0.72), skyMask), 0.0, 1.0), sceneSample.a);
    return;
  }

  if (u_filterMode < 2.5) {
    // 2. False-Color Vegetation (NDVI) Spectral Composite with hillshade relief
    float waterMask = clamp((color.b - max(color.r, color.g) - 0.03) * 4.0, 0.0, 1.0);
    float rawVeg = ((color.g - color.r) / max(0.06, color.g + color.r)) * 1.85 + (color.g - color.b) * 0.62;
    float v = clamp(rawVeg * 0.95 + 0.24, 0.0, 1.0);

    vec3 barren = vec3(0.38, 0.36, 0.34);
    vec3 sparse = vec3(0.86, 0.70, 0.16);
    vec3 activeVeg = vec3(0.14, 0.88, 0.38);
    vec3 denseNir = vec3(0.96, 0.24, 0.30);

    vec3 ramp;
    if (v < 0.34) {
      ramp = mix(barren, sparse, v / 0.34);
    } else if (v < 0.72) {
      ramp = mix(sparse, activeVeg, (v - 0.34) / 0.38);
    } else {
      ramp = mix(activeVeg, denseNir, (v - 0.72) / 0.28);
    }
    ramp *= (0.42 + luma * 0.92);
    filtered = mix(ramp, vec3(0.09, 0.23, 0.46), waterMask);
    out_FragColor = vec4(clamp(mix(filtered, color, skyMask), 0.0, 1.0), sceneSample.a);
    return;
  }

  // 3. Nighttime Lights Composite Bloom (midnight navy terrain + crisp amber/gold city street webs)
  float warmth = clamp((color.r * 0.65 + color.g * 0.35 - color.b * 0.92) * 2.1, 0.0, 1.0);
  float rawGlow = clamp(luma * warmth * 1.9, 0.0, 1.0);
  float cityGlow = smoothstep(0.34, 0.85, rawGlow);
  vec3 nocturnalTerrain = vec3(
    color.r * 0.11 + cityGlow * 1.05,
    color.g * 0.14 + cityGlow * 0.78,
    color.b * 0.28 + 0.02 + cityGlow * 0.22
  );
  vec3 twilightSky = mix(color, vec3(0.02, 0.04, 0.10), 0.84);
  out_FragColor = vec4(clamp(mix(nocturnalTerrain, twilightSky, skyMask), 0.0, 1.0), sceneSample.a);
}
`;

export class CesiumImageryFilterManager {
  private readonly viewer: Cesium.Viewer;
  private stage: Cesium.PostProcessStage | Cesium.PostProcessStageComposite | null = null;
  private filterMode: ImageryFilterMode = 'none';
  private filterIndex = 0;
  private readonly uSkyBg = new Cesium.Cartesian3(0.05, 0.09, 0.16);

  constructor(viewer: Cesium.Viewer) {
    this.viewer = viewer;
    try {
      const stage = new Cesium.PostProcessStage({
        name: 'terrascope_imagery_composite_filter',
        fragmentShader: IMAGERY_FILTER_FRAGMENT_SHADER,
        uniforms: {
          u_skyBgColor: () => this.uSkyBg,
          u_filterMode: () => this.filterIndex,
        },
      });
      stage.enabled = false;
      this.stage = viewer.scene.postProcessStages.add(stage);
    } catch {
      this.stage = null;
    }
  }

  public update(mode: ImageryFilterMode): void {
    this.filterMode = mode;
    const spec = getImageryFilterSpec(mode);
    this.filterIndex = spec.shaderModeIndex;
    if (!this.viewer.isDestroyed()) {
      const bg = this.viewer.scene.backgroundColor;
      if (bg) {
        Cesium.Cartesian3.fromElements(bg.red, bg.green, bg.blue, this.uSkyBg);
      }
      if (this.stage) {
        this.stage.enabled = mode !== 'none';
      }
    }
  }

  public getMode(): ImageryFilterMode {
    return this.filterMode;
  }

  public destroy(): void {
    if (this.stage && !this.viewer.isDestroyed()) {
      this.viewer.scene.postProcessStages.remove(this.stage);
    }
    this.stage = null;
  }
}
