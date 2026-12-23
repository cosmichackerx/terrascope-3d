import * as Cesium from 'cesium';
import type { WeatherMode } from './types';
import {
  computeAtmosphericScatteringUniforms,
  type AtmosphericScatteringUniforms,
} from './atmosphereMath';

export { computeAtmosphericScatteringUniforms, type AtmosphericScatteringUniforms };

/**
 * Real-time GLSL 3.00 ES Atmospheric Scattering PostProcessStage shader for CesiumJS.
 * Applies physically-inspired Rayleigh sky gradients, Mie solar aureole scattering,
 * and terrain aerial perspective haze + Rayleigh limb glow scaled by camera height above terrain.
 */
const ATMOSPHERIC_SCATTERING_FRAGMENT_SHADER = `
uniform sampler2D colorTexture;
uniform sampler2D depthTexture;
uniform vec3 u_skyBgColor;
uniform vec3 u_zenithColor;
uniform vec3 u_horizonColor;
uniform vec3 u_sunGlowColor;
uniform vec3 u_hazeColor;
uniform vec2 u_sunScreenPos;
uniform float u_horizonY;
uniform float u_scatterStrength;
uniform float u_sunGlowIntensity;
uniform float u_aerialHazeStrength;
uniform float u_nightFactor;
uniform float u_altitudeFactor;
uniform float u_limbGlowStrength;

in vec2 v_textureCoordinates;

void main(void) {
  vec4 sceneSample = texture(colorTexture, v_textureCoordinates);
  vec3 color = sceneSample.rgb;
  float depth = czm_readDepth(depthTexture, v_textureCoordinates);

  // Exact sky pixel detection: un-written far depth AND matching Cesium background sky key
  // Avoids Cesium's multi-frustum depth split so distant 3D mountains are never painted over.
  float bgDiff = length(color - u_skyBgColor);
  float skyMask = step(0.9999, depth) * (1.0 - smoothstep(0.012, 0.042, bgDiff));

  // Vertical Rayleigh gradient relative to horizon (thickens subtly with altitude)
  float elevAboveHorizon = clamp(
    (v_textureCoordinates.y - (u_horizonY - 0.14)) / max(0.25, 1.0 - (u_horizonY - 0.14)),
    0.0,
    1.0
  );
  float rayleighT = pow(elevAboveHorizon, mix(0.58, 0.42, u_altitudeFactor));
  float horizonSpread = mix(6.8, 3.8, u_altitudeFactor);
  float horizonBand = exp(-abs(v_textureCoordinates.y - u_horizonY) * horizonSpread);

  // Full Rayleigh zenith-to-horizon gradient + Mie forward solar scattering on true sky pixels
  vec3 skyGrad = mix(u_horizonColor, u_zenithColor, rayleighT);
  vec3 rayleighLimbColor = mix(u_horizonColor, vec3(0.36, 0.72, 1.0), 0.45 * (1.0 - u_nightFactor));
  skyGrad += rayleighLimbColor * horizonBand * u_limbGlowStrength * 0.42;
  skyGrad += u_sunGlowColor * horizonBand * u_sunGlowIntensity * 0.36;

  vec2 aspectDelta = (v_textureCoordinates - u_sunScreenPos) * vec2(1.6, 1.0);
  float sunDist = length(aspectDelta);
  float mieAureole = exp(-sunDist * 4.0) * u_sunGlowIntensity;
  float sunCore = smoothstep(0.048, 0.008, sunDist) * u_sunGlowIntensity * (1.0 - u_nightFactor);
  skyGrad += u_sunGlowColor * (mieAureole * 0.65 + sunCore * 0.85);

  vec3 finalSky = mix(color, skyGrad, clamp(u_scatterStrength, 0.0, 0.96));

  // Height-modulated Rayleigh aerial perspective veil across terrain & distant limb
  float upperScreen = smoothstep(0.14, 0.86, v_textureCoordinates.y);
  float ridgeHaze = upperScreen * (0.24 + 0.76 * horizonBand);
  float depthAtten = mix(ridgeHaze, 0.48 + 0.52 * horizonBand, u_altitudeFactor * 0.72);
  float hazeMix = clamp(depthAtten * u_aerialHazeStrength * (0.72 + 0.65 * u_altitudeFactor), 0.0, 0.72);

  vec3 terrainScattered = mix(color, u_hazeColor, hazeMix);
  terrainScattered += rayleighLimbColor * (horizonBand * upperScreen * u_limbGlowStrength * 0.14);
  terrainScattered += u_sunGlowColor * (ridgeHaze * u_sunGlowIntensity * 0.08);

  vec3 outColor = mix(terrainScattered, finalSky, skyMask);
  out_FragColor = vec4(clamp(outColor, 0.0, 1.0), sceneSample.a);
}
`;

export class AtmosphericScatteringManager {
  private readonly viewer: Cesium.Viewer;
  private stage: Cesium.PostProcessStage | Cesium.PostProcessStageComposite | null = null;
  private state: AtmosphericScatteringUniforms;

  private readonly uSkyBg = new Cesium.Cartesian3(0.05, 0.09, 0.16);
  private readonly uZenith = new Cesium.Cartesian3();
  private readonly uHorizon = new Cesium.Cartesian3();
  private readonly uSunGlow = new Cesium.Cartesian3();
  private readonly uHaze = new Cesium.Cartesian3();
  private readonly uSunPos = new Cesium.Cartesian2();

  constructor(viewer: Cesium.Viewer) {
    this.viewer = viewer;
    this.state = computeAtmosphericScatteringUniforms(12.5, 'clear', -34, 352, 5000);
    this.syncUniformVectors();

    try {
      const stage = new Cesium.PostProcessStage({
        name: 'terrascope_atmospheric_scattering',
        fragmentShader: ATMOSPHERIC_SCATTERING_FRAGMENT_SHADER,
        uniforms: {
          u_skyBgColor: () => this.uSkyBg,
          u_zenithColor: () => this.uZenith,
          u_horizonColor: () => this.uHorizon,
          u_sunGlowColor: () => this.uSunGlow,
          u_hazeColor: () => this.uHaze,
          u_sunScreenPos: () => this.uSunPos,
          u_horizonY: () => this.state.horizonY,
          u_scatterStrength: () => this.state.scatterStrength,
          u_sunGlowIntensity: () => this.state.sunGlowIntensity,
          u_aerialHazeStrength: () => this.state.aerialHazeStrength,
          u_nightFactor: () => this.state.nightFactor,
          u_altitudeFactor: () => this.state.altitudeFactor,
          u_limbGlowStrength: () => this.state.limbGlowStrength,
        },
      });
      this.stage = viewer.scene.postProcessStages.add(stage);
    } catch {
      this.stage = null;
    }
  }

  private syncUniformVectors(): void {
    const bg = !this.viewer.isDestroyed() ? this.viewer.scene.backgroundColor : undefined;
    if (bg) {
      Cesium.Cartesian3.fromElements(bg.red, bg.green, bg.blue, this.uSkyBg);
    }
    Cesium.Cartesian3.fromElements(
      this.state.zenithColor[0],
      this.state.zenithColor[1],
      this.state.zenithColor[2],
      this.uZenith,
    );
    Cesium.Cartesian3.fromElements(
      this.state.horizonColor[0],
      this.state.horizonColor[1],
      this.state.horizonColor[2],
      this.uHorizon,
    );
    Cesium.Cartesian3.fromElements(
      this.state.sunGlowColor[0],
      this.state.sunGlowColor[1],
      this.state.sunGlowColor[2],
      this.uSunGlow,
    );
    Cesium.Cartesian3.fromElements(
      this.state.hazeColor[0],
      this.state.hazeColor[1],
      this.state.hazeColor[2],
      this.uHaze,
    );
    Cesium.Cartesian2.fromElements(
      this.state.sunScreenPos[0],
      this.state.sunScreenPos[1],
      this.uSunPos,
    );
  }

  public update(
    timeOfDayHours: number,
    weather: WeatherMode,
    cameraPitchDeg: number,
    cameraHeadingDeg: number,
    enabled = true,
    cameraHeightAboveTerrainM = 5000,
    hazeDensity = 0.25,
  ): AtmosphericScatteringUniforms {
    this.state = computeAtmosphericScatteringUniforms(
      timeOfDayHours,
      weather,
      cameraPitchDeg,
      cameraHeadingDeg,
      cameraHeightAboveTerrainM,
      hazeDensity,
    );
    if (this.stage && !this.viewer.isDestroyed()) {
      this.stage.enabled = enabled;
    }
    if (enabled && this.stage) {
      this.syncUniformVectors();
    }
    return this.state;
  }

  public setEnabled(enabled: boolean): void {
    if (this.stage && !this.viewer.isDestroyed() && this.stage.enabled !== enabled) {
      this.stage.enabled = enabled;
    }
  }

  public getCurrentUniforms(): AtmosphericScatteringUniforms {
    return this.state;
  }

  public destroy(): void {
    if (this.stage && !this.viewer.isDestroyed()) {
      this.viewer.scene.postProcessStages.remove(this.stage);
    }
    this.stage = null;
  }
}
