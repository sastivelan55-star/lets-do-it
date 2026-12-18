// Multi-layer (In-Memory + localStorage) TTL Cache for Open-Meteo Weather
import { formatSafeErrorMessage } from './errorUtils';
import { logger } from './logger';

export const WEATHER_CACHE_STORAGE_KEY = 'lifeos_weather_cache_v1';
export const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

export interface WeatherLocationInput {
  city: string;
  lat: number;
  lon: number;
  temp: string;
  condition: string;
  high: string;
  low: string;
  humidity: string;
  wind: string;
  aqi: string;
}

interface WeatherCacheEntry {
  fetchedAt: number;
  data: WeatherLocationInput;
}

const memoryWeatherCache = new Map<string, WeatherCacheEntry>();

function wmoCodeToLabel(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code <= 3) return 'Partly Cloudy';
  if (code <= 48) return 'Mist / Fog';
  if (code <= 67) return 'Rain Showers';
  if (code <= 82) return 'Heavy Rain';
  if (code >= 95) return 'Thunderstorm';
  return 'Cloudy';
}

function readStoredCacheMap(): Record<string, WeatherCacheEntry> {
  if (typeof window === 'undefined' || !('localStorage' in window)) return {};
  try {
    const raw = window.localStorage.getItem(WEATHER_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, WeatherCacheEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStoredCacheMap(mapObj: Record<string, WeatherCacheEntry>): void {
  if (typeof window === 'undefined' || !('localStorage' in window)) return;
  try {
    window.localStorage.setItem(WEATHER_CACHE_STORAGE_KEY, JSON.stringify(mapObj));
  } catch {
    // Ignore localStorage quota issues
  }
}

export function clearWeatherCache(): void {
  memoryWeatherCache.clear();
  if (typeof window !== 'undefined' && 'localStorage' in window) {
    try {
      window.localStorage.removeItem(WEATHER_CACHE_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
  }
}

export function getCachedWeather(
  city: string,
  nowMs = Date.now(),
  ttlMs = WEATHER_CACHE_TTL_MS
): WeatherLocationInput | null {
  const mem = memoryWeatherCache.get(city);
  if (mem && nowMs - mem.fetchedAt < ttlMs) {
    return mem.data;
  }

  const stored = readStoredCacheMap();
  const entry = stored[city];
  if (entry && typeof entry.fetchedAt === 'number' && entry.data && nowMs - entry.fetchedAt < ttlMs) {
    memoryWeatherCache.set(city, entry);
    return entry.data;
  }

  return null;
}

export function setCachedWeather(
  city: string,
  data: WeatherLocationInput,
  nowMs = Date.now()
): void {
  const entry: WeatherCacheEntry = { fetchedAt: nowMs, data };
  memoryWeatherCache.set(city, entry);
  const stored = readStoredCacheMap();
  stored[city] = entry;
  writeStoredCacheMap(stored);
}

export async function fetchWeatherWithCache(
  loc: WeatherLocationInput,
  options?: {
    forceRefresh?: boolean;
    nowMs?: number;
    ttlMs?: number;
    fetcher?: typeof fetch;
  }
): Promise<{ data: WeatherLocationInput | null; error: string | null; fromCache: boolean }> {
  const nowMs = options?.nowMs ?? Date.now();
  const ttlMs = options?.ttlMs ?? WEATHER_CACHE_TTL_MS;

  if (!options?.forceRefresh) {
    const cached = getCachedWeather(loc.city, nowMs, ttlMs);
    if (cached) {
      return { data: cached, error: null, fromCache: true };
    }
  }

  const fetchImpl = options?.fetcher ?? fetch;
  try {
    const res = await fetchImpl(
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(loc.lat))}&longitude=${encodeURIComponent(String(loc.lon))}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto`
    );
    if (!res.ok) {
      return {
        data: null,
        error: `Weather request returned HTTP ${res.status}`,
        fromCache: false,
      };
    }

    const payload = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        wind_speed_10m?: number;
        weather_code?: number;
      };
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
      };
    };

    if (!payload?.current) {
      return { data: null, error: 'Weather response missing current conditions.', fromCache: false };
    }

    const cur = payload.current;
    const maxT = payload.daily?.temperature_2m_max?.[0];
    const minT = payload.daily?.temperature_2m_min?.[0];
    const enriched: WeatherLocationInput = {
      ...loc,
      temp: typeof cur.temperature_2m === 'number' ? `${Math.round(cur.temperature_2m)}°C` : loc.temp,
      condition: wmoCodeToLabel(Number(cur.weather_code ?? 0)),
      high: typeof maxT === 'number' ? `${Math.round(maxT)}°C` : loc.high,
      low: typeof minT === 'number' ? `${Math.round(minT)}°C` : loc.low,
      humidity:
        typeof cur.relative_humidity_2m === 'number'
          ? `${Math.round(cur.relative_humidity_2m)}%`
          : loc.humidity,
      wind:
        typeof cur.wind_speed_10m === 'number' ? `${Math.round(cur.wind_speed_10m)} km/h` : loc.wind,
    };

    setCachedWeather(loc.city, enriched, nowMs);
    return { data: enriched, error: null, fromCache: false };
  } catch (err) {
    logger.warn('weatherCache', err, { city: loc.city });
    // Stale fallback from localStorage if offline
    const stale = readStoredCacheMap()[loc.city]?.data ?? null;
    if (stale) {
      return { data: stale, error: null, fromCache: true };
    }
    return {
      data: null,
      error: formatSafeErrorMessage(err, 'Failed to load weather data.'),
      fromCache: false,
    };
  }
}
