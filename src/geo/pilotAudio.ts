import {
  computeAmbientSoundtrackParams,
  computePilotWindAudioParams,
  computeTouchdownChirpParams,
  type PilotAudioDynamics,
} from './pilotAudioMath';
import type { TrackedVehicle, VehicleType, WeatherMode } from './types';

/**
 * Procedural Web Audio API synthesizer for Pilot Mode:
 * - Aerodynamic stereo pink-noise wind & slipstream chain
 * - Road tire / hull wake noise layer
 * - Multi-harmonic vehicle propulsion engine (car V6/gearbox, sportbike I4, prop/jet, heli blade-slap, marine V8)
 *   reacting instantaneously to throttle acceleration & deceleration overrun
 * - Optional toggleable atmospheric ambient soundtrack synthesizer
 */
export class PilotAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Wind slipstream chain
  private windSource: AudioBufferSourceNode | null = null;
  private windBandpass: BiquadFilterNode | null = null;
  private windLowpass: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Road / Water wake noise chain
  private wakeSource: AudioBufferSourceNode | null = null;
  private wakeFilter: BiquadFilterNode | null = null;
  private wakeGain: GainNode | null = null;

  // Reverse-thrust turbine roar layer
  private reverserSource: AudioBufferSourceNode | null = null;
  private reverserFilter: BiquadFilterNode | null = null;
  private reverserGain: GainNode | null = null;

  // Multi-harmonic engine chain
  private engineOsc: OscillatorNode | null = null;
  private engineHarmonicOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private engineHarmonicGain: GainNode | null = null;
  private engineSubGain: GainNode | null = null;
  private rotorLfo: OscillatorNode | null = null;
  private rotorLfoDepth: GainNode | null = null;
  private lastVehicleType: VehicleType | null = null;

  // Optional atmospheric ambient soundtrack synth chain
  private ambientSubOsc: OscillatorNode | null = null;
  private ambientRootOsc: OscillatorNode | null = null;
  private ambientFifthOsc: OscillatorNode | null = null;
  private ambientNinthOsc: OscillatorNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientShimmerLfo: OscillatorNode | null = null;
  private ambientShimmerDepth: GainNode | null = null;
  private ambientGain: GainNode | null = null;

  private running = false;
  private muted = false;
  private ambientEnabled = false;

  private getAudioContextConstructor(): typeof AudioContext | null {
    if (typeof window === 'undefined') return null;
    const win = window as Window & { webkitAudioContext?: typeof AudioContext };
    return window.AudioContext ?? win.webkitAudioContext ?? null;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationSec = 2.5): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.095;
        b6 = white * 0.115926;
        data[i] = Math.max(-1, Math.min(1, pink));
      }
    }
    return buffer;
  }

  public start(): boolean {
    if (this.running && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return true;
    }

    const Ctor = this.getAudioContextConstructor();
    if (!Ctor) return false;

    try {
      const ctx = new Ctor();
      this.ctx = ctx;
      const t = ctx.currentTime;

      const master = ctx.createGain();
      master.gain.setValueAtTime(this.muted ? 0 : 0.78, t);
      master.connect(ctx.destination);
      this.masterGain = master;

      // 1. Aerodynamic wind noise chain
      const noiseBuffer = this.createPinkNoiseBuffer(ctx, 2.5);
      const windSource = ctx.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;

      const windBandpass = ctx.createBiquadFilter();
      windBandpass.type = 'bandpass';
      windBandpass.frequency.setValueAtTime(420, t);
      windBandpass.Q.setValueAtTime(1.2, t);

      const windLowpass = ctx.createBiquadFilter();
      windLowpass.type = 'lowpass';
      windLowpass.frequency.setValueAtTime(1400, t);

      const windGain = ctx.createGain();
      windGain.gain.setValueAtTime(0.05, t);

      windSource.connect(windBandpass);
      windBandpass.connect(windLowpass);
      windLowpass.connect(windGain);
      windGain.connect(master);

      // 2. Road tire / boat hull wake noise chain
      const wakeSource = ctx.createBufferSource();
      wakeSource.buffer = noiseBuffer;
      wakeSource.loop = true;

      const wakeFilter = ctx.createBiquadFilter();
      wakeFilter.type = 'bandpass';
      wakeFilter.frequency.setValueAtTime(360, t);
      wakeFilter.Q.setValueAtTime(1.1, t);

      const wakeGain = ctx.createGain();
      wakeGain.gain.setValueAtTime(0.01, t);

      wakeSource.connect(wakeFilter);
      wakeFilter.connect(wakeGain);
      wakeGain.connect(master);

      // 2b. Deep reverse-thrust roar noise chain (spools up on runway rollout)
      const reverserSource = ctx.createBufferSource();
      reverserSource.buffer = noiseBuffer;
      reverserSource.loop = true;

      const reverserFilter = ctx.createBiquadFilter();
      reverserFilter.type = 'bandpass';
      reverserFilter.frequency.setValueAtTime(210, t);
      reverserFilter.Q.setValueAtTime(0.85, t);

      const reverserGain = ctx.createGain();
      reverserGain.gain.setValueAtTime(0, t);

      reverserSource.connect(reverserFilter);
      reverserFilter.connect(reverserGain);
      reverserGain.connect(master);

      // 3. Multi-harmonic vehicle propulsion & exhaust engine chain
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.setValueAtTime(340, t);
      engineFilter.Q.setValueAtTime(1.4, t);

      const engineGain = ctx.createGain();
      engineGain.gain.setValueAtTime(0.02, t);

      const engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.setValueAtTime(88, t);

      const engineHarmonicOsc = ctx.createOscillator();
      engineHarmonicOsc.type = 'triangle';
      engineHarmonicOsc.frequency.setValueAtTime(176, t);

      const engineHarmonicGain = ctx.createGain();
      engineHarmonicGain.gain.setValueAtTime(0.012, t);

      const engineSubOsc = ctx.createOscillator();
      engineSubOsc.type = 'triangle';
      engineSubOsc.frequency.setValueAtTime(44, t);

      const engineSubGain = ctx.createGain();
      engineSubGain.gain.setValueAtTime(0.018, t);

      const rotorLfo = ctx.createOscillator();
      rotorLfo.type = 'sine';
      rotorLfo.frequency.setValueAtTime(7.5, t);

      const rotorLfoDepth = ctx.createGain();
      rotorLfoDepth.gain.setValueAtTime(0, t);

      rotorLfo.connect(rotorLfoDepth);
      rotorLfoDepth.connect(engineGain.gain);

      engineOsc.connect(engineGain);
      engineHarmonicOsc.connect(engineHarmonicGain);
      engineHarmonicGain.connect(engineFilter);
      engineSubOsc.connect(engineSubGain);
      engineSubGain.connect(engineFilter);
      engineGain.connect(engineFilter);
      engineFilter.connect(master);

      // 4. Optional Ambient Soundtrack Synthesizer chain (warm chord pad + filter shimmer)
      const ambientFilter = ctx.createBiquadFilter();
      ambientFilter.type = 'lowpass';
      ambientFilter.frequency.setValueAtTime(620, t);
      ambientFilter.Q.setValueAtTime(0.7, t);

      const ambientGain = ctx.createGain();
      ambientGain.gain.setValueAtTime(this.ambientEnabled && !this.muted ? 0.055 : 0, t);

      const ambientSubOsc = ctx.createOscillator();
      ambientSubOsc.type = 'sine';
      ambientSubOsc.frequency.setValueAtTime(65.41, t);

      const ambientRootOsc = ctx.createOscillator();
      ambientRootOsc.type = 'triangle';
      ambientRootOsc.frequency.setValueAtTime(130.81, t);
      ambientRootOsc.detune.setValueAtTime(-5, t);

      const ambientFifthOsc = ctx.createOscillator();
      ambientFifthOsc.type = 'sine';
      ambientFifthOsc.frequency.setValueAtTime(196.0, t);
      ambientFifthOsc.detune.setValueAtTime(4, t);

      const ambientNinthOsc = ctx.createOscillator();
      ambientNinthOsc.type = 'triangle';
      ambientNinthOsc.frequency.setValueAtTime(293.66, t);
      ambientNinthOsc.detune.setValueAtTime(7, t);

      const ambientShimmerLfo = ctx.createOscillator();
      ambientShimmerLfo.type = 'sine';
      ambientShimmerLfo.frequency.setValueAtTime(0.11, t);

      const ambientShimmerDepth = ctx.createGain();
      ambientShimmerDepth.gain.setValueAtTime(135, t);

      ambientShimmerLfo.connect(ambientShimmerDepth);
      ambientShimmerDepth.connect(ambientFilter.frequency);

      ambientSubOsc.connect(ambientFilter);
      ambientRootOsc.connect(ambientFilter);
      ambientFifthOsc.connect(ambientFilter);
      ambientNinthOsc.connect(ambientFilter);
      ambientFilter.connect(ambientGain);
      ambientGain.connect(master);

      windSource.start();
      wakeSource.start();
      reverserSource.start();
      engineOsc.start();
      engineHarmonicOsc.start();
      engineSubOsc.start();
      rotorLfo.start();
      ambientSubOsc.start();
      ambientRootOsc.start();
      ambientFifthOsc.start();
      ambientNinthOsc.start();
      ambientShimmerLfo.start();

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      this.windSource = windSource;
      this.windBandpass = windBandpass;
      this.windLowpass = windLowpass;
      this.windGain = windGain;
      this.wakeSource = wakeSource;
      this.wakeFilter = wakeFilter;
      this.wakeGain = wakeGain;
      this.reverserSource = reverserSource;
      this.reverserFilter = reverserFilter;
      this.reverserGain = reverserGain;
      this.engineOsc = engineOsc;
      this.engineHarmonicOsc = engineHarmonicOsc;
      this.engineSubOsc = engineSubOsc;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;
      this.engineHarmonicGain = engineHarmonicGain;
      this.engineSubGain = engineSubGain;
      this.rotorLfo = rotorLfo;
      this.rotorLfoDepth = rotorLfoDepth;
      this.ambientSubOsc = ambientSubOsc;
      this.ambientRootOsc = ambientRootOsc;
      this.ambientFifthOsc = ambientFifthOsc;
      this.ambientNinthOsc = ambientNinthOsc;
      this.ambientFilter = ambientFilter;
      this.ambientShimmerLfo = ambientShimmerLfo;
      this.ambientShimmerDepth = ambientShimmerDepth;
      this.ambientGain = ambientGain;
      this.running = true;
      return true;
    } catch {
      this.destroy();
      return false;
    }
  }

  public unlock(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.78, now, 0.08);
    if (!muted && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public setAmbientEnabled(enabled: boolean): void {
    this.ambientEnabled = enabled;
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    this.ambientGain.gain.setTargetAtTime(enabled && !this.muted ? 0.056 : 0, now, 0.45);
    if (enabled && !this.muted && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public update(
    vehicle: TrackedVehicle,
    weather: WeatherMode,
    dynamics: PilotAudioDynamics = {},
  ): void {
    if (!this.running || !this.ctx || !this.windBandpass || !this.windLowpass || !this.windGain) {
      return;
    }
    if (this.muted) return;

    const params = computePilotWindAudioParams(vehicle, weather, {
      ...dynamics,
      airbrakeActive: dynamics.airbrakeActive ?? Boolean(vehicle.airbrakeActive),
      reverserActive: dynamics.reverserActive ?? Boolean(vehicle.reverserActive),
    });
    const now = this.ctx.currentTime;
    const windTau = 0.12;
    // Faster response on engine racing acceleration/braking pitch shifts
    const engineTau = 0.055;

    this.windBandpass.frequency.setTargetAtTime(params.windFreqHz, now, windTau);
    this.windBandpass.Q.setTargetAtTime(params.windQ, now, windTau);
    this.windLowpass.frequency.setTargetAtTime(params.windLowpassHz, now, windTau);
    this.windGain.gain.setTargetAtTime(params.windGain, now, windTau);

    if (this.wakeFilter && this.wakeGain) {
      this.wakeFilter.frequency.setTargetAtTime(params.wakeFilterHz, now, engineTau);
      this.wakeGain.gain.setTargetAtTime(params.wakeNoiseGain, now, engineTau);
    }

    if (this.reverserFilter && this.reverserGain) {
      const revOn = Boolean(vehicle.reverserActive) && vehicle.aglM <= 5 && vehicle.speedKnots > 6;
      const spdFactor = Math.min(1, vehicle.speedKnots / 130);
      this.reverserFilter.frequency.setTargetAtTime(
        revOn ? 185 + spdFactor * 165 : 185,
        now,
        0.14,
      );
      this.reverserGain.gain.setTargetAtTime(
        revOn ? 0.13 + spdFactor * 0.11 : 0,
        now,
        revOn ? 0.16 : 0.12,
      );
    }

    if (this.engineOsc && this.engineFilter && this.engineGain) {
      if (this.lastVehicleType !== vehicle.type) {
        this.engineOsc.type = params.engineWaveform;
        this.lastVehicleType = vehicle.type;
      }
      this.engineOsc.frequency.setTargetAtTime(params.engineFreqHz, now, engineTau);
      this.engineFilter.frequency.setTargetAtTime(params.engineFilterHz, now, engineTau);
      this.engineGain.gain.setTargetAtTime(params.engineGain, now, engineTau);
    }

    if (this.engineHarmonicOsc && this.engineHarmonicGain) {
      this.engineHarmonicOsc.frequency.setTargetAtTime(params.engineHarmonicHz, now, engineTau);
      this.engineHarmonicGain.gain.setTargetAtTime(params.engineHarmonicGain, now, engineTau);
    }

    if (this.engineSubOsc && this.engineSubGain) {
      this.engineSubOsc.frequency.setTargetAtTime(params.engineSubHz, now, engineTau);
      this.engineSubGain.gain.setTargetAtTime(params.engineSubGain, now, engineTau);
    }

    if (this.rotorLfo && this.rotorLfoDepth) {
      if (params.rotorPulseHz > 0) {
        this.rotorLfo.frequency.setTargetAtTime(params.rotorPulseHz, now, windTau);
        this.rotorLfoDepth.gain.setTargetAtTime(0.025, now, windTau);
      } else if (params.overrunIntensity > 0.12) {
        // Exhaust deceleration burble flutter on downshift / braking
        this.rotorLfo.frequency.setTargetAtTime(14 + params.overrunIntensity * 9, now, 0.06);
        this.rotorLfoDepth.gain.setTargetAtTime(params.overrunIntensity * 0.016, now, 0.06);
      } else {
        this.rotorLfoDepth.gain.setTargetAtTime(0, now, windTau);
      }
    }

    if (
      this.ambientEnabled &&
      this.ambientSubOsc &&
      this.ambientRootOsc &&
      this.ambientFifthOsc &&
      this.ambientNinthOsc &&
      this.ambientFilter &&
      this.ambientGain &&
      this.ambientShimmerLfo
    ) {
      const amb = computeAmbientSoundtrackParams(
        vehicle.altitudeM,
        weather,
        dynamics.timeOfDayHours ?? 12.5,
      );
      const ambTau = 1.1;
      this.ambientSubOsc.frequency.setTargetAtTime(amb.subFreqHz, now, ambTau);
      this.ambientRootOsc.frequency.setTargetAtTime(amb.rootFreqHz, now, ambTau);
      this.ambientFifthOsc.frequency.setTargetAtTime(amb.fifthFreqHz, now, ambTau);
      this.ambientNinthOsc.frequency.setTargetAtTime(amb.ninthFreqHz, now, ambTau);
      this.ambientFilter.frequency.setTargetAtTime(amb.filterHz, now, ambTau);
      this.ambientShimmerLfo.frequency.setTargetAtTime(amb.shimmerHz, now, ambTau);
      this.ambientGain.gain.setTargetAtTime(amb.padGain, now, 0.45);
    } else if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(0, now, 0.25);
    }
  }

  /**
   * Triggers a brief synthesized runway tire chirp + landing gear oleo thump
   * scaled directly by touchdown sink rate and groundspeed.
   */
  public triggerTouchdownChirp(verticalSpeedFpm: number, speedKnots: number): void {
    if (!this.running || !this.ctx || !this.masterGain || this.muted) return;
    try {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const p = computeTouchdownChirpParams(verticalSpeedFpm, speedKnots);

      // 1. High-pitched rubber tire chirp sweep
      const chirpOsc = ctx.createOscillator();
      const chirpGain = ctx.createGain();
      chirpOsc.type = 'sawtooth';
      chirpOsc.frequency.setValueAtTime(p.freqStartHz, now);
      chirpOsc.frequency.exponentialRampToValueAtTime(p.freqEndHz, now + p.durationSec);

      const chirpFilter = ctx.createBiquadFilter();
      chirpFilter.type = 'bandpass';
      chirpFilter.frequency.setValueAtTime((p.freqStartHz + p.freqEndHz) * 0.5, now);
      chirpFilter.Q.setValueAtTime(6.0, now);

      chirpGain.gain.setValueAtTime(0.001, now);
      chirpGain.gain.linearRampToValueAtTime(p.chirpGain, now + 0.015);
      chirpGain.gain.exponentialRampToValueAtTime(0.0005, now + p.durationSec);

      chirpOsc.connect(chirpFilter);
      chirpFilter.connect(chirpGain);
      chirpGain.connect(this.masterGain);
      chirpOsc.start(now);
      chirpOsc.stop(now + p.durationSec + 0.02);

      // 2. Oleo gear compression low thump
      const thumpOsc = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thumpOsc.type = 'sine';
      thumpOsc.frequency.setValueAtTime(115, now);
      thumpOsc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      thumpGain.gain.setValueAtTime(p.thumpGain, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.16);
      thumpOsc.connect(thumpGain);
      thumpGain.connect(this.masterGain);
      thumpOsc.start(now);
      thumpOsc.stop(now + 0.18);
    } catch {
      // Ignore autoplay or context errors
    }
  }

  public stop(): void {
    if (!this.ctx || !this.masterGain) {
      this.destroy();
      return;
    }
    const now = this.ctx.currentTime;
    try {
      this.masterGain.gain.setTargetAtTime(0, now, 0.05);
    } catch {
      // Ignore already-closed context
    }
    this.destroy();
  }

  public destroy(): void {
    this.running = false;
    this.lastVehicleType = null;
    const stoppables = [
      this.windSource,
      this.wakeSource,
      this.reverserSource,
      this.engineOsc,
      this.engineHarmonicOsc,
      this.engineSubOsc,
      this.rotorLfo,
      this.ambientSubOsc,
      this.ambientRootOsc,
      this.ambientFifthOsc,
      this.ambientNinthOsc,
      this.ambientShimmerLfo,
    ];
    for (const node of stoppables) {
      try {
        node?.stop();
      } catch {
        // Ignore
      }
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.masterGain = null;
    this.windSource = null;
    this.windBandpass = null;
    this.windLowpass = null;
    this.windGain = null;
    this.wakeSource = null;
    this.wakeFilter = null;
    this.wakeGain = null;
    this.reverserSource = null;
    this.reverserFilter = null;
    this.reverserGain = null;
    this.engineOsc = null;
    this.engineHarmonicOsc = null;
    this.engineSubOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.engineHarmonicGain = null;
    this.engineSubGain = null;
    this.rotorLfo = null;
    this.rotorLfoDepth = null;
    this.ambientSubOsc = null;
    this.ambientRootOsc = null;
    this.ambientFifthOsc = null;
    this.ambientNinthOsc = null;
    this.ambientFilter = null;
    this.ambientShimmerLfo = null;
    this.ambientShimmerDepth = null;
    this.ambientGain = null;
  }
}
