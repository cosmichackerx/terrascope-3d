import type { LiveMetarReport, WeatherMode } from './types';

export function mapWmoCodeToWeatherMode(
  wmoCode: number,
  cloudCoverPct: number,
  windKnots: number,
): WeatherMode {
  if (wmoCode >= 95 || windKnots >= 32) return 'storm';
  if ((wmoCode >= 71 && wmoCode <= 77) || wmoCode === 85 || wmoCode === 86) return 'snow';
  if ((wmoCode >= 51 && wmoCode <= 67) || (wmoCode >= 80 && wmoCode <= 82)) return 'rain';
  if (wmoCode === 45 || wmoCode === 48 || cloudCoverPct >= 55) return 'clouds';
  return 'clear';
}

export function formatMetarString(params: {
  stationLabel: string;
  windDirectionDeg: number;
  windSpeedKnots: number;
  visibilityKm: number;
  temperatureC: number;
  weatherMode: WeatherMode;
}): string {
  const dir = String(Math.round(params.windDirectionDeg) % 360).padStart(3, '0');
  const spd = String(Math.round(params.windSpeedKnots)).padStart(2, '0');
  const vis = params.visibilityKm >= 10 ? '9999' : String(Math.round(params.visibilityKm * 1000)).padStart(4, '0');
  const wx =
    params.weatherMode === 'storm'
      ? '+TSRA BKN025CB'
      : params.weatherMode === 'rain'
        ? '-RA BKN035'
        : params.weatherMode === 'snow'
          ? '-SN OVC020'
          : params.weatherMode === 'clouds'
            ? 'SCT045'
            : 'CAVOK';
  const temp =
    params.temperatureC < 0
      ? `M${String(Math.abs(Math.round(params.temperatureC))).padStart(2, '0')}`
      : String(Math.round(params.temperatureC)).padStart(2, '0');
  const dew =
    params.temperatureC - 6 < 0
      ? `M${String(Math.abs(Math.round(params.temperatureC - 6))).padStart(2, '0')}`
      : String(Math.round(params.temperatureC - 6)).padStart(2, '0');
  return `${params.stationLabel} AUTO ${dir}${spd}KT ${vis} ${wx} ${temp}/${dew} Q1013`;
}

/**
 * Fetches real-time atmospheric conditions (temperature, wind direction/speed, cloud cover, WMO code)
 * from Open-Meteo for the given coordinates with a clean deterministic offline fallback.
 */
export async function fetchLiveRegionMetar(
  regionId: string,
  lat: number,
  lng: number,
  stationLabel: string,
): Promise<LiveMetarReport> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&current=temperature_2m,cloud_cover,wind_speed_10m,wind_direction_10m,weather_code&wind_speed_unit=kn`;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        cloud_cover?: number;
        wind_speed_10m?: number;
        wind_direction_10m?: number;
        weather_code?: number;
      };
    };
    const cur = data.current;
    if (!cur) throw new Error('Missing current block');

    const temperatureC = Math.round(cur.temperature_2m ?? 18);
    const cloudCoverPct = Math.round(cur.cloud_cover ?? 20);
    const windSpeedKnots = Math.max(2, Math.round(cur.wind_speed_10m ?? 12));
    const windDirectionDeg = Math.round(cur.wind_direction_10m ?? 240);
    const wmoCode = Math.round(cur.weather_code ?? 0);
    const weatherMode = mapWmoCodeToWeatherMode(wmoCode, cloudCoverPct, windSpeedKnots);
    const visibilityKm =
      weatherMode === 'storm' ? 3.2 : weatherMode === 'snow' ? 4.5 : weatherMode === 'rain' ? 7.0 : 16;

    return {
      regionId,
      stationLabel,
      rawMetar: formatMetarString({
        stationLabel,
        windDirectionDeg,
        windSpeedKnots,
        visibilityKm,
        temperatureC,
        weatherMode,
      }),
      temperatureC,
      windDirectionDeg,
      windSpeedKnots,
      visibilityKm,
      cloudCoverPct,
      weatherMode,
      fetchedAt: new Date().toISOString(),
      source: 'live-open-meteo',
    };
  } catch {
    // Graceful deterministic offline fallback derived from coordinates
    const seed = Math.abs(Math.sin(lat * 12.7 + lng * 4.3));
    const windDirectionDeg = Math.round(seed * 359);
    const windSpeedKnots = Math.round(8 + seed * 18);
    const temperatureC = Math.round(24 - Math.abs(lat) * 0.35);
    const cloudCoverPct = Math.round(seed * 50);
    const weatherMode: WeatherMode = cloudCoverPct > 35 ? 'clouds' : 'clear';
    return {
      regionId,
      stationLabel,
      rawMetar: formatMetarString({
        stationLabel,
        windDirectionDeg,
        windSpeedKnots,
        visibilityKm: 12,
        temperatureC,
        weatherMode,
      }),
      temperatureC,
      windDirectionDeg,
      windSpeedKnots,
      visibilityKm: 12,
      cloudCoverPct,
      weatherMode,
      fetchedAt: new Date().toISOString(),
      source: 'offline-sim',
    };
  }
}
