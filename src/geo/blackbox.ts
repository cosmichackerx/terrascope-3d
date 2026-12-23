import { haversineMeters } from './geodesy';
import type {
  BlackboxEvent,
  BlackboxSample,
  BlackboxSessionReport,
  PilotInput,
  TrackedVehicle,
} from './types';

const MAX_WINDOW_SEC = 60;
const MIN_SAMPLE_INTERVAL_SEC = 0.45;

export function computeBlackboxSessionReport(
  samples: BlackboxSample[],
  fallback?: Pick<TrackedVehicle, 'speedKnots' | 'speedKmh' | 'altitudeM'>,
): BlackboxSessionReport {
  if (samples.length === 0) {
    return {
      durationSec: 0,
      maxSpeedKnots: Number((fallback?.speedKnots ?? 0).toFixed(1)),
      maxSpeedKmh: Math.round(fallback?.speedKmh ?? 0),
      maxAltitudeM: Math.round(fallback?.altitudeM ?? 0),
      distanceKm: 0,
    };
  }
  const durationSec =
    samples.length >= 2
      ? Number(Math.max(0, samples[samples.length - 1].tSec - samples[0].tSec).toFixed(1))
      : 0;
  let maxSpeedKnots = 0;
  let maxSpeedKmh = 0;
  let maxAltitudeM = 0;
  let distM = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.speedKnots > maxSpeedKnots) maxSpeedKnots = s.speedKnots;
    if (s.speedKmh > maxSpeedKmh) maxSpeedKmh = s.speedKmh;
    if (s.altitudeM > maxAltitudeM) maxAltitudeM = s.altitudeM;
    if (i > 0) {
      const prev = samples[i - 1];
      distM += haversineMeters(prev.lat, prev.lng, s.lat, s.lng);
    }
  }
  return {
    durationSec,
    maxSpeedKnots: Number(maxSpeedKnots.toFixed(1)),
    maxSpeedKmh: Math.round(maxSpeedKmh),
    maxAltitudeM: Math.round(maxAltitudeM),
    distanceKm: Number((distM / 1000).toFixed(2)),
  };
}

export class BlackboxRecorder {
  private samples: BlackboxSample[] = [];
  private lastSampleTSec = -10;
  private wasAirborne = false;
  private wasCrashed = false;
  private lastEventTSec = -30;

  public push(
    v: TrackedVehicle,
    input: PilotInput,
    tSec: number,
    pilotCallsign = 'MAVERICK-01',
  ): BlackboxEvent | null {
    const isCrashTransition = Boolean(v.crashed) && !this.wasCrashed;
    this.wasCrashed = Boolean(v.crashed);

    if (!isCrashTransition && tSec - this.lastSampleTSec < MIN_SAMPLE_INTERVAL_SEC) {
      return null;
    }
    this.lastSampleTSec = tSec;

    const sample: BlackboxSample = {
      tSec: Number(tSec.toFixed(2)),
      lat: v.lat,
      lng: v.lng,
      altitudeM: Math.round(v.altitudeM),
      aglM: Math.round(v.aglM),
      speedKnots: Number(v.speedKnots.toFixed(1)),
      speedKmh: Math.round(v.speedKmh),
      headingDeg: Math.round(v.headingDeg),
      pitchDeg: Number(v.pitchDeg.toFixed(1)),
      rollDeg: Number(v.rollDeg.toFixed(1)),
      throttle: Math.round(v.throttle),
      gForce: v.gForce,
      engineTempC: v.engineTempC,
      fuelPct: v.fuelPct,
      verticalSpeedFpm: v.verticalSpeedFpm,
      input: { ...input },
    };

    this.samples.push(sample);
    const cutoff = tSec - MAX_WINDOW_SEC;
    while (this.samples.length > 0 && this.samples[0].tSec < cutoff) {
      this.samples.shift();
    }

    if (isCrashTransition) {
      this.wasAirborne = false;
      this.lastEventTSec = tSec;
      return this.snapshot(
        v,
        'crash',
        v.crashReason || 'Terrain Impact Crash Recorded',
        `${v.callsign} impacted terrain (${v.crashReason ?? 'Impact'}) at ${Math.round(v.altitudeM)}m MSL`,
        pilotCallsign,
      );
    }

    const isAir = v.type === 'aeroplane' || v.type === 'helicopter';
    if (isAir && v.aglM > 140) {
      this.wasAirborne = true;
    }

    // Detect landing or thermal engine failure event
    if (tSec - this.lastEventTSec > 12) {
      if (isAir && this.wasAirborne && v.aglM <= (v.type === 'aeroplane' ? 18 : 10)) {
        this.wasAirborne = false;
        this.lastEventTSec = tSec;
        const isHardImpact = v.verticalSpeedFpm < -550 || Math.abs(v.rollDeg) > 22;
        return this.snapshot(
          v,
          isHardImpact ? 'crash' : 'landing',
          isHardImpact ? 'Hard Touchdown / Impact Recorded' : 'Touchdown Landing Recorded',
          isHardImpact
            ? `${v.callsign} impacted terrain at ${Math.abs(v.verticalSpeedFpm)} fpm sink rate`
            : `${v.callsign} completed approach at ${Math.abs(v.verticalSpeedFpm)} fpm`,
          pilotCallsign,
        );
      }
      if (v.engineFailed && this.samples.length >= 4) {
        this.lastEventTSec = tSec;
        return this.snapshot(
          v,
          'overheat',
          v.fuelPct <= 0.1 ? 'Fuel Depletion Event' : 'Engine Thermal Failure',
          `${v.callsign} lost propulsion at ${Math.round(v.engineTempC)}°C (${Math.round(v.fuelPct)}% fuel)`,
          pilotCallsign,
        );
      }
    }

    return null;
  }

  public snapshot(
    v: Pick<TrackedVehicle, 'callsign' | 'type' | 'speedKnots' | 'speedKmh' | 'altitudeM'>,
    type: BlackboxEvent['type'] = 'manual',
    title = '60s Telemetry Flight Recorder',
    summary = 'Manual blackbox snapshot captured from active simulator session',
    pilotCallsign = 'MAVERICK-01',
  ): BlackboxEvent {
    const samplesCopy = [...this.samples];
    return {
      id: `bb-${Date.now()}`,
      type,
      title,
      summary,
      pilotCallsign: pilotCallsign.trim() || 'MAVERICK-01',
      vehicleCallsign: v.callsign,
      vehicleType: v.type,
      recordedAt: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      samples: samplesCopy,
      report: computeBlackboxSessionReport(samplesCopy, v),
    };
  }

  public getSamples(): BlackboxSample[] {
    return [...this.samples];
  }

  public reset(): void {
    this.samples = [];
    this.lastSampleTSec = -10;
    this.wasAirborne = false;
    this.wasCrashed = false;
  }
}
