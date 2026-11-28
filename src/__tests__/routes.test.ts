import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getAqi } from '@/app/api/aqi/route';
import { POST as postAssistant } from '@/app/api/assistant/route';

describe('Server API Routes — Fallbacks & Error Handling', () => {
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
      body: JSON.stringify({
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
      }),
    });

    const res = await postAssistant(req);
    const json = (await res.json()) as { ok: boolean; mode: string; reply: string };

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.mode).toBe('fallback');
    expect(json.reply).toContain('186');
    expect(json.reply.toLowerCase()).toContain('direct recommendation');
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

  it('/api/aqi rejects invalid city parameters with 400', async () => {
    const req = new NextRequest('http://localhost/api/aqi?city=!');
    const res = await getAqi(req);
    expect(res.status).toBe(400);
  });
});
