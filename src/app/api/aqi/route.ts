import { NextRequest, NextResponse } from 'next/server';
import { TtlCache } from '@/lib/cache/ttlCache';
import { classifyUsEpaAqi, isAqiStale } from '@/lib/engine/epaStandards';
import type { AirQualityState } from '@/lib/engine/types';
import { validateCityQuery } from '@/lib/engine/validation';

const AQI_CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const aqiCache = new TtlCache<AirQualityState>(AQI_CACHE_TTL_MS, 100);

interface GeocodingResponse {
  results?: Array<{
    name: string;
    country?: string;
    admin1?: string;
    latitude: number;
    longitude: number;
  }>;
}

interface OpenMeteoAirQualityResponse {
  current?: {
    time?: string;
    us_aqi?: number | null;
    pm2_5?: number | null;
    pm10?: number | null;
  };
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

export async function GET(request: NextRequest) {
  const rawCity = request.nextUrl.searchParams.get('city');
  const cityValidation = validateCityQuery(rawCity);

  if (!cityValidation.valid) {
    return NextResponse.json(
      { ok: false, errorCode: 'INVALID_CITY', message: cityValidation.error },
      { status: 400 }
    );
  }

  const city = cityValidation.value;
  const cacheKey = city.toLowerCase();
  const cached = aqiCache.get(cacheKey);
  if (cached) {
    return NextResponse.json({ ok: true, cached: true, data: cached });
  }

  try {
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      city
    )}&count=1&language=en&format=json`;
    const geoData = await fetchJsonWithTimeout<GeocodingResponse>(geoUrl, FETCH_TIMEOUT_MS);
    const match = geoData.results?.[0];

    if (!match) {
      return NextResponse.json(
        {
          ok: false,
          errorCode: 'CITY_NOT_FOUND',
          message: `No matching location found for "${city}". Try a major city name or switch to Manual AQI.`,
        },
        { status: 404 }
      );
    }

    const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${match.latitude}&longitude=${match.longitude}&current=us_aqi,pm2_5,pm10&timezone=GMT`;
    const aqData = await fetchJsonWithTimeout<OpenMeteoAirQualityResponse>(
      aqUrl,
      FETCH_TIMEOUT_MS
    );

    const current = aqData.current;
    const rawAqi = typeof current?.us_aqi === 'number' ? Math.round(current.us_aqi) : null;
    if (rawAqi === null || rawAqi < 0 || rawAqi > 500) {
      return NextResponse.json(
        {
          ok: false,
          errorCode: 'AQI_UNAVAILABLE',
          message: 'Outdoor AQI reading is temporarily unavailable for this location.',
        },
        { status: 502 }
      );
    }

    const updatedAt = current?.time ? `${current.time}:00Z` : new Date().toISOString();
    const category = classifyUsEpaAqi(rawAqi);
    const locationParts = [match.name, match.admin1, match.country].filter(Boolean);

    const result: AirQualityState = {
      aqi: rawAqi,
      categoryId: category.id,
      categoryLabel: category.label,
      pm25: typeof current?.pm2_5 === 'number' ? Number(current.pm2_5.toFixed(1)) : null,
      pm10: typeof current?.pm10 === 'number' ? Number(current.pm10.toFixed(1)) : null,
      origin: 'live',
      sourceName: 'Open-Meteo Air Quality (US EPA)',
      locationLabel: locationParts.join(', '),
      updatedAt,
      isStale: isAqiStale(updatedAt),
    };

    aqiCache.set(cacheKey, result);
    return NextResponse.json({ ok: true, cached: false, data: result });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'AQI_UPSTREAM_ERROR',
        message:
          'Unable to reach the live AQI service right now. You can enter a Manual AQI or load a Demo Scenario.',
      },
      { status: 502 }
    );
  }
}
