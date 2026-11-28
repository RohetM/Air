import { NextRequest, NextResponse } from 'next/server';
import { TtlCache } from '@/lib/cache/ttlCache';
import { classifyUsEpaAqi, isAqiStale } from '@/lib/engine/epaStandards';
import type { AirQualityState } from '@/lib/engine/types';
import { validateCityQuery } from '@/lib/engine/validation';

const AQI_CACHE_TTL_MS = 10 * 60 * 1_000;
const AQI_CACHE_MAX_ENTRIES = 100;
const FETCH_TIMEOUT_MS = 5_000;
const AQI_MIN = 0;
const AQI_MAX = 500;
const OPEN_METEO_GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const OPEN_METEO_AQI_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const OPEN_METEO_SOURCE_NAME = 'Open-Meteo Air Quality (US EPA)';

const aqiCache = new TtlCache<AirQualityState>(AQI_CACHE_TTL_MS, AQI_CACHE_MAX_ENTRIES);

interface GeocodingMatch {
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

interface GeocodingResponse {
  results?: GeocodingMatch[];
}

interface OpenMeteoAirQualityResponse {
  current?: {
    time?: string;
    us_aqi?: number | null;
    pm2_5?: number | null;
    pm10?: number | null;
  };
}

function jsonError(status: number, errorCode: string, message: string) {
  return NextResponse.json({ ok: false, errorCode, message }, { status });
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) {
      throw new Error(`Upstream HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function geocodeCity(city: string): Promise<GeocodingMatch | null> {
  const geoUrl = `${OPEN_METEO_GEOCODING_URL}?name=${encodeURIComponent(
    city
  )}&count=1&language=en&format=json`;
  const geoData = await fetchJsonWithTimeout<GeocodingResponse>(geoUrl, FETCH_TIMEOUT_MS);
  return geoData.results?.[0] ?? null;
}

async function fetchCurrentAirQuality(match: GeocodingMatch): Promise<AirQualityState | null> {
  const aqUrl = `${OPEN_METEO_AQI_URL}?latitude=${match.latitude}&longitude=${match.longitude}&current=us_aqi,pm2_5,pm10&timezone=GMT`;
  const aqData = await fetchJsonWithTimeout<OpenMeteoAirQualityResponse>(aqUrl, FETCH_TIMEOUT_MS);

  const current = aqData.current;
  const rawAqi = typeof current?.us_aqi === 'number' ? Math.round(current.us_aqi) : null;
  if (rawAqi === null || rawAqi < AQI_MIN || rawAqi > AQI_MAX) {
    return null;
  }

  const updatedAt = current?.time ? `${current.time}:00Z` : new Date().toISOString();
  const category = classifyUsEpaAqi(rawAqi);
  const locationParts = [match.name, match.admin1, match.country].filter(Boolean);

  return {
    aqi: rawAqi,
    categoryId: category.id,
    categoryLabel: category.label,
    pm25: typeof current?.pm2_5 === 'number' ? Number(current.pm2_5.toFixed(1)) : null,
    pm10: typeof current?.pm10 === 'number' ? Number(current.pm10.toFixed(1)) : null,
    origin: 'live',
    sourceName: OPEN_METEO_SOURCE_NAME,
    locationLabel: locationParts.join(', '),
    updatedAt,
    isStale: isAqiStale(updatedAt),
  };
}

/**
 * Fetches and caches live US EPA outdoor AQI measurements for a validated city query.
 */
export async function GET(request: NextRequest) {
  const rawCity = request.nextUrl.searchParams.get('city');
  const cityValidation = validateCityQuery(rawCity);

  if (!cityValidation.valid) {
    return jsonError(400, 'INVALID_CITY', cityValidation.error);
  }

  const city = cityValidation.value;
  const cacheKey = city.toLowerCase();
  const cached = aqiCache.get(cacheKey);
  if (cached) {
    return NextResponse.json({ ok: true, cached: true, data: cached });
  }

  try {
    const match = await geocodeCity(city);
    if (!match) {
      return jsonError(
        404,
        'CITY_NOT_FOUND',
        `No matching location found for "${city}". Try a major city name or switch to Manual AQI.`
      );
    }

    const result = await fetchCurrentAirQuality(match);
    if (!result) {
      return jsonError(
        502,
        'AQI_UNAVAILABLE',
        'Outdoor AQI reading is temporarily unavailable for this location.'
      );
    }

    aqiCache.set(cacheKey, result);
    return NextResponse.json({ ok: true, cached: false, data: result });
  } catch {
    return jsonError(
      502,
      'AQI_UPSTREAM_ERROR',
      'Unable to reach the live AQI service right now. You can enter a Manual AQI or load a Demo Scenario.'
    );
  }
}
