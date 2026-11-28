import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getAqi } from '@/app/api/aqi/route';
import { POST as postAssistant } from '@/app/api/assistant/route';

function makeAssistantPayload(overrides: Record<string, unknown> = {}) {
  return {
    airQuality: {
      aqi: 186,
      origin: 'sample',
      sourceName: 'Demo',
      locationLabel: 'Demo City',
      updatedAt: '2026-11-28T06:00:00Z',
      isStale: false,
    },
    householdContext: {
      localTime: '18:30',
      timeOfDay: 'evening',
      windowsOpen: true,
      purifierAvailable: true,
      vulnerabilities: ['elderly'],
      indoorActivity: 'none',
      ventilationNeeded: false,
    },
    userQuestion: 'Should I open my windows right now?',
    ...overrides,
  };
}

describe('Server API Routes — Validation, GenAI, Caching & Fallbacks', () => {
  const originalEnv = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.GEMINI_API_KEY = originalEnv;
  });

  it('TC-10: /api/assistant degrades gracefully to deterministic fallback when GEMINI_API_KEY is unset', async () => {
    delete process.env.GEMINI_API_KEY;

    const req = new NextRequest('http://localhost/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeAssistantPayload()),
    });

    const res = await postAssistant(req);
    const json = (await res.json()) as { ok: boolean; mode: string; reply: string };

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.mode).toBe('fallback');
    expect(json.reply).toContain('186');
    expect(json.reply.toLowerCase()).toContain('direct recommendation');
  });

  it('/api/assistant returns genai mode when Gemini responds with safe text, and falls back on unsafe or failed responses', async () => {
    process.env.GEMINI_API_KEY = 'test-server-key';

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '**Direct Recommendation:** Close windows now and run your air purifier.',
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const okReq = new NextRequest('http://localhost/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.1' },
      body: JSON.stringify(makeAssistantPayload()),
    });
    const okRes = await postAssistant(okReq);
    const okJson = (await okRes.json()) as { ok: boolean; mode: string; reply: string };
    expect(okRes.status).toBe(200);
    expect(okJson.mode).toBe('genai');
    expect(okJson.reply).toContain('Close windows now');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('upstream error', { status: 500 })
    );
    const errReq = new NextRequest('http://localhost/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.2' },
      body: JSON.stringify(makeAssistantPayload()),
    });
    const errRes = await postAssistant(errReq);
    const errJson = (await errRes.json()) as { ok: boolean; mode: string };
    expect(errRes.status).toBe(200);
    expect(errJson.mode).toBe('fallback');
  });

  it('/api/assistant rejects malformed JSON and invalid inputs with 400', async () => {
    const badJsonReq = new NextRequest('http://localhost/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-valid-json',
    });
    expect((await postAssistant(badJsonReq)).status).toBe(400);

    const badQuestionReq = new NextRequest('http://localhost/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeAssistantPayload({ userQuestion: '   ' })),
    });
    const badQuestionRes = await postAssistant(badQuestionReq);
    expect(badQuestionRes.status).toBe(400);
    expect(((await badQuestionRes.json()) as { errorCode: string }).errorCode).toBe(
      'INVALID_QUESTION'
    );

    const badAqiReq = new NextRequest('http://localhost/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeAssistantPayload({ airQuality: { aqi: 999 } })),
    });
    expect((await postAssistant(badAqiReq)).status).toBe(400);
  });

  it('TC-11: /api/aqi returns structured error envelope when upstream AQI API fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network offline'));

    const req = new NextRequest('http://localhost/api/aqi?city=OfflineTestCity');
    const res = await getAqi(req);
    const json = (await res.json()) as { ok: boolean; errorCode: string; message: string };

    expect(res.status).toBe(502);
    expect(json.ok).toBe(false);
    expect(json.errorCode).toBe('AQI_UPSTREAM_ERROR');
    expect(json.message.toLowerCase()).toContain('manual aqi');
  });

  it('/api/aqi fetches live AQI, caches subsequent requests, and handles 404 responses', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                name: 'Pune',
                admin1: 'Maharashtra',
                country: 'India',
                latitude: 18.5,
                longitude: 73.8,
              },
            ],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            current: {
              time: new Date().toISOString().slice(0, 16),
              us_aqi: 92,
              pm2_5: 31.44,
              pm10: 54.21,
            },
          }),
          { status: 200 }
        )
      );

    const firstRes = await getAqi(new NextRequest('http://localhost/api/aqi?city=Pune'));
    const firstJson = (await firstRes.json()) as {
      ok: boolean;
      cached: boolean;
      data: { aqi: number; pm25: number; origin: string };
    };
    expect(firstRes.status).toBe(200);
    expect(firstJson.ok).toBe(true);
    expect(firstJson.cached).toBe(false);
    expect(firstJson.data.aqi).toBe(92);
    expect(firstJson.data.pm25).toBe(31.4);
    expect(firstJson.data.origin).toBe('live');

    const cachedRes = await getAqi(new NextRequest('http://localhost/api/aqi?city=pune'));
    const cachedJson = (await cachedRes.json()) as { cached: boolean };
    expect(cachedRes.status).toBe(200);
    expect(cachedJson.cached).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ results: [] }), { status: 200 }));
    const notFoundRes = await getAqi(new NextRequest('http://localhost/api/aqi?city=NoSuchCity'));
    expect(notFoundRes.status).toBe(404);
  });

  it('/api/aqi rejects invalid city parameters with 400', async () => {
    const req = new NextRequest('http://localhost/api/aqi?city=!');
    const res = await getAqi(req);
    expect(res.status).toBe(400);
  });
});
