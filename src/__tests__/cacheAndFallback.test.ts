import { describe, expect, it } from 'vitest';
import { buildAiContextPayload } from '@/lib/ai/promptBuilder';
import { TtlCache } from '@/lib/cache/ttlCache';
import { evaluateRecommendation } from '@/lib/engine/decisionEngine';
import { classifyUsEpaAqi } from '@/lib/engine/epaStandards';
import { buildDeterministicChatReply } from '@/lib/engine/fallbackResponder';
import type { AirQualityState, HouseholdContext } from '@/lib/engine/types';
import { getDemoScenarios } from '@/lib/scenarios';

function buildState(aqi: number | null, overrides: Partial<AirQualityState> = {}): AirQualityState {
  const cat = classifyUsEpaAqi(aqi);
  return {
    aqi,
    categoryId: cat.id,
    categoryLabel: cat.label,
    pm25: null,
    pm10: null,
    origin: aqi === null ? 'unavailable' : 'sample',
    sourceName: 'Test Source',
    locationLabel: 'Test City',
    updatedAt: '2026-11-28T06:00:00.000Z',
    isStale: false,
    ...overrides,
  };
}

function buildContext(overrides: Partial<HouseholdContext> = {}): HouseholdContext {
  return {
    localTime: '14:00',
    timeOfDay: 'midday',
    windowsOpen: false,
    purifierAvailable: false,
    vulnerabilities: [],
    indoorActivity: 'none',
    ventilationNeeded: false,
    ...overrides,
  };
}

describe('TtlCache', () => {
  it('returns cached entries before expiry and null after TTL elapses', () => {
    const cache = new TtlCache<string>(1000, 3);
    cache.set('delhi', 'aqi-180', 100);

    expect(cache.get('delhi', 500)).toBe('aqi-180');
    expect(cache.get('delhi', 1100)).toBeNull();
  });

  it('evicts the oldest entry when maxEntries is exceeded and supports clear()', () => {
    const cache = new TtlCache<number>(10_000, 2);
    cache.set('city-a', 40, 0);
    cache.set('city-b', 80, 1);
    cache.set('city-c', 120, 2);

    expect(cache.get('city-a', 3)).toBeNull();
    expect(cache.get('city-b', 3)).toBe(80);
    expect(cache.get('city-c', 3)).toBe(120);

    cache.clear();
    expect(cache.get('city-b', 4)).toBeNull();
  });
});

describe('US EPA Classification, Scenarios & Fallback Responder', () => {
  it('maps every US EPA AQI band accurately and handles out-of-range values', () => {
    expect(classifyUsEpaAqi(25).id).toBe('good');
    expect(classifyUsEpaAqi(75).id).toBe('moderate');
    expect(classifyUsEpaAqi(125).id).toBe('usg');
    expect(classifyUsEpaAqi(175).id).toBe('unhealthy');
    expect(classifyUsEpaAqi(250).id).toBe('very_unhealthy');
    expect(classifyUsEpaAqi(350).id).toBe('hazardous');
    expect(classifyUsEpaAqi(-1).id).toBe('unavailable');
    expect(classifyUsEpaAqi(501).id).toBe('unavailable');
    expect(classifyUsEpaAqi(null).id).toBe('unavailable');
  });

  it('provides three distinct demo scenarios aligned with judging walkthrough', () => {
    const scenarios = getDemoScenarios();
    expect(scenarios).toHaveLength(3);
    expect(new Set(scenarios.map((s) => s.id)).size).toBe(3);
    expect(scenarios[0].airQuality.aqi).toBe(186);
    expect(scenarios[1].airQuality.aqi).toBe(38);
    expect(scenarios[2].householdContext.indoorActivity).toBe('cooking');
  });

  it('builds tailored 5-part deterministic replies for window, purifier, cooking, stale, and missing states', () => {
    const goodAq = buildState(35);
    const goodCtx = buildContext({ windowsOpen: false, ventilationNeeded: true });
    const goodReply = buildDeterministicChatReply(
      buildAiContextPayload(
        goodAq,
        goodCtx,
        evaluateRecommendation(goodAq, goodCtx),
        'Should I open my windows right now?'
      )
    );
    expect(goodReply).toContain('Yes —');

    const poorAq = buildState(190, { isStale: true });
    const poorCtx = buildContext({ windowsOpen: true, purifierAvailable: false });
    const poorWindowReply = buildDeterministicChatReply(
      buildAiContextPayload(
        poorAq,
        poorCtx,
        evaluateRecommendation(poorAq, poorCtx),
        'Should I open my windows?'
      )
    );
    expect(poorWindowReply).toContain('No —');
    expect(poorWindowReply.toLowerCase()).toContain('stale');

    const noPurifierReply = buildDeterministicChatReply(
      buildAiContextPayload(
        poorAq,
        poorCtx,
        evaluateRecommendation(poorAq, poorCtx),
        "I don't have an air purifier. What alternatives do I have?"
      )
    );
    expect(noPurifierReply.toLowerCase()).toContain('without an air purifier');

    const cookCtx = buildContext({ indoorActivity: 'cooking' });
    const cookReply = buildDeterministicChatReply(
      buildAiContextPayload(
        poorAq,
        cookCtx,
        evaluateRecommendation(poorAq, cookCtx),
        'What should I change if someone is cooking?'
      )
    );
    expect(cookReply.toLowerCase()).toContain('exhaust ventilation');

    const missingAq = buildState(null);
    const missingReply = buildDeterministicChatReply(
      buildAiContextPayload(
        missingAq,
        buildContext(),
        evaluateRecommendation(missingAq, buildContext()),
        'What is the air quality?'
      )
    );
    expect(missingReply.toLowerCase()).toContain('currently unavailable');
  });
});
