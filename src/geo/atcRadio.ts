import { findNearestAirport } from './airports';
import { formatAtcSpeechText, speakCockpitUtterance } from './cockpitSpeech';
import type { AtcMessage, TrackedVehicle } from './types';

export function generateAtcMessage(
  vehicle: TrackedVehicle,
  isNight: boolean,
): AtcMessage {
  const { airport, distanceM, bearingDeg } = findNearestAirport(vehicle.lat, vehicle.lng);
  const distKm = (distanceM / 1000).toFixed(1);
  const altFt = Math.round(vehicle.altitudeM * 3.28084);
  const hdgStr = String(Math.round(vehicle.headingDeg) % 360).padStart(3, '0');
  const freq =
    distanceM < 18_000
      ? '118.10'
      : distanceM < 55_000
        ? '124.35'
        : '132.80';
  const facility =
    distanceM < 18_000
      ? `${airport.icao} Tower`
      : distanceM < 55_000
        ? `${airport.icao} Approach`
        : `${airport.icao} Center`;

  let directive: string;
  if (vehicle.type === 'car' || vehicle.type === 'bike') {
    directive = `${vehicle.callsign}, ground corridor ${vehicle.roadName ?? 'surface sector'} clear, monitor traffic heading ${hdgStr}.`;
  } else if (vehicle.type === 'boat') {
    directive = `${vehicle.callsign}, harbour marine traffic advisory, ${distKm} km from ${airport.icao}, squall wave ${(vehicle.waveHeightM).toFixed(1)}m.`;
  } else if (vehicle.aglM < 450 && distanceM < 12_000) {
    directive = `${vehicle.callsign}, cleared runway ${String(Math.round(airport.headingDeg / 10)).padStart(2, '0')} approach, ${
      isNight ? 'runway edge lights active, ' : ''
    }winds ${Math.abs(Math.round(vehicle.gustCrosswindKnots))} kt.`;
  } else if (vehicle.verticalSpeedFpm > 400) {
    directive = `${vehicle.callsign}, radar contact ${distKm} km bearing ${Math.round(bearingDeg)}° from ${airport.icao}, climb & maintain ${altFt} ft.`;
  } else if (vehicle.ifrRestricted) {
    directive = `${vehicle.callsign}, IFR low-visibility advisory near ${airport.icao}, maintain heading ${hdgStr} on instruments.`;
  } else {
    directive = `${vehicle.callsign}, fly heading ${hdgStr}, altitude ${altFt} ft MSL, altimeter 29.92, ${distKm} km to ${airport.icao}.`;
  }

  return {
    id: `atc-${Date.now()}`,
    icao: airport.icao,
    facility,
    frequencyMhz: `${freq} MHz`,
    text: directive,
    timestamp: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
  };
}

/**
 * Plays a lightweight synthesized VHF radio squelch + crisp cockpit chime
 * using Web Audio API whenever ATC transmits, followed by Web Speech API TTS.
 */
export function playAtcRadioSquelch(
  muted: boolean,
  options?: { msg?: AtcMessage | null; ttsEnabled?: boolean },
): void {
  if (muted || typeof window === 'undefined') return;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  const Ctor = window.AudioContext ?? win.webkitAudioContext;
  if (options?.msg && options.ttsEnabled !== false) {
    const spokenText = formatAtcSpeechText(options.msg);
    window.setTimeout(() => {
      speakCockpitUtterance({
        channel: 'atc',
        priority: 'atc',
        text: spokenText,
        muted: false,
        ttsEnabled: true,
      });
    }, 115);
  }
  if (!Ctor) return;

  try {
    const ctx = new Ctor();
    const now = ctx.currentTime;

    // VHF squelch click (short filtered noise burst)
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.12), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.25;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1750, now);
    filter.Q.setValueAtTime(2.4, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    // Dual-tone SELCAL / ATC ping
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046, now + 0.04);
    osc.frequency.setValueAtTime(1318, now + 0.11);
    oscGain.gain.setValueAtTime(0.035, now + 0.04);
    oscGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.26);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now + 0.04);
    osc.stop(now + 0.28);

    window.setTimeout(() => {
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
    }, 450);
  } catch {
    // Ignore autoplay restriction errors cleanly
  }
}
