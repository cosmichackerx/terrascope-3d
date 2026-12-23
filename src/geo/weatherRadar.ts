import type { WeatherMode } from './types';

export interface WeatherRadarCell {
  id: string;
  /** East/west offset in nautical miles relative to aircraft (-range..+range) */
  dxNm: number;
  /** North/south offset in nautical miles relative to aircraft (-range..+range) */
  dyNm: number;
  /** Approximate cell radius in nautical miles */
  radiusNm: number;
  /** Return reflectivity intensity 0.2..1.0 */
  intensity: number;
  severity: 'light' | 'moderate' | 'heavy' | 'severe';
}

export function computeRadarSweepAngleDeg(simTimeSec: number, sweepDegPerSec = 95): number {
  return ((simTimeSec * sweepDegPerSec) % 360 + 360) % 360;
}

/**
 * Deterministic synthetic weather radar returns moving organically across
 * a 16 nm sector around the aircraft based on active WeatherMode.
 */
export function sampleWeatherRadarCells(
  lat: number,
  lng: number,
  weather: WeatherMode,
  simTimeSec: number,
): WeatherRadarCell[] {
  if (weather === 'clear') return [];

  const count =
    weather === 'storm'
      ? 7
      : weather === 'rain'
        ? 5
        : weather === 'snow'
          ? 4
          : 2;

  const baseIntensity =
    weather === 'storm'
      ? 0.72
      : weather === 'rain'
        ? 0.52
        : weather === 'snow'
          ? 0.42
          : 0.26;

  const seed = Math.round((lat * 13.7 + lng * 7.3) * 10);
  const cells: WeatherRadarCell[] = [];
  for (let i = 0; i < count; i++) {
    const a = seed * 0.17 + i * 2.13 + simTimeSec * 0.03;
    const dist = 3.2 + ((Math.sin(seed + i * 3.7) * 0.5 + 0.5) * 9.5);
    const driftX = Math.sin(simTimeSec * 0.08 + i * 1.4) * 1.4;
    const driftY = Math.cos(simTimeSec * 0.06 + i * 1.9) * 1.1;
    const dxNm = Number((Math.sin(a) * dist + driftX).toFixed(2));
    const dyNm = Number((Math.cos(a) * dist + driftY).toFixed(2));
    const mod = ((Math.sin(i * 4.3 + seed) + 1) * 0.5) * 0.28;
    const intensity = Math.min(1, Number((baseIntensity + mod).toFixed(2)));
    const severity: WeatherRadarCell['severity'] =
      intensity >= 0.85
        ? 'severe'
        : intensity >= 0.65
          ? 'heavy'
          : intensity >= 0.42
            ? 'moderate'
            : 'light';
    cells.push({
      id: `cell-${i}`,
      dxNm,
      dyNm,
      radiusNm: Number((1.6 + (1 - intensity * 0.3) * 2.2).toFixed(2)),
      intensity,
      severity,
    });
  }
  return cells;
}
