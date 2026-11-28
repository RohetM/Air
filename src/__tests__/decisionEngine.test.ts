import { describe, expect, it } from 'vitest';
import { evaluateRecommendation } from '@/lib/engine/decisionEngine';
import { classifyUsEpaAqi, isAqiStale } from '@/lib/engine/epaStandards';
import type { AirQualityState, HouseholdContext } from '@/lib/engine/types';

function makeAqiState(
  aqi: number | null,
  overrides: Partial<AirQualityState> = {}
): AirQualityState {
  const cat = classifyUsEpaAqi(aqi);
  return {
    aqi,
    categoryId: cat.id,
    categoryLabel: cat.label,
    pm25: aqi === null ? null : 42.0,
    pm10: aqi === null ? null : 65.0,
    origin: aqi === null ? 'unavailable' : 'live',
    sourceName: 'Test Sensor',
    locationLabel: 'Test City',
    updatedAt: '2026-11-28T06:00:00.000Z',
    isStale: false,
    ...overrides,
  };
}

function makeContext(overrides: Partial<HouseholdContext> = {}): HouseholdContext {
  return {
    localTime: '13:00',
    timeOfDay: 'midday',
    windowsOpen: false,
    purifierAvailable: false,
    vulnerabilities: [],
    indoorActivity: 'none',
    ventilationNeeded: false,
    ...overrides,
  };
}

describe('Decision Engine — Core Scenarios & Edge Cases', () => {
  it('TC-01: Good AQI with windows open recommends maintaining safe ventilation', () => {
    const result = evaluateRecommendation(
      makeAqiState(35),
      makeContext({ windowsOpen: true })
    );

    expect(result.primaryActionId).toBe('maintain_safe_ventilation');
    expect(result.urgency).toBe('low');
    expect(result.headline.toLowerCase()).toContain('keep windows open');
  });

  it('TC-02: Poor AQI with windows open recommends closing windows', () => {
    const result = evaluateRecommendation(
      makeAqiState(175),
      makeContext({ windowsOpen: true, purifierAvailable: false })
    );

    expect(result.primaryActionId).toBe('close_windows');
    expect(result.urgency).toBe('high');
    expect(result.supportingActions.some((s) => s.toLowerCase().includes('damp'))).toBe(true);
  });

  it('TC-03: Poor AQI with closed windows and purifier available recommends running purifier', () => {
    const result = evaluateRecommendation(
      makeAqiState(180),
      makeContext({ windowsOpen: false, purifierAvailable: true })
    );

    expect(result.primaryActionId).toBe('run_purifier');
    expect(result.supportingActions.some((s) => s.toLowerCase().includes('purifier'))).toBe(true);
  });

  it('TC-04: USG AQI (101–150) triggers protective closing for vulnerable household members', () => {
    const result = evaluateRecommendation(
      makeAqiState(125),
      makeContext({ windowsOpen: true, vulnerabilities: ['elderly'] })
    );

    expect(result.primaryActionId).toBe('close_windows');
    expect(
      result.reasoningFactors.some((r) => r.toLowerCase().includes('elderly'))
    ).toBe(true);
  });

  it('TC-05: Poor outdoor AQI with active cooking prioritizes source control & exhaust over sealing', () => {
    const result = evaluateRecommendation(
      makeAqiState(190),
      makeContext({
        windowsOpen: false,
        purifierAvailable: false,
        indoorActivity: 'cooking',
        ventilationNeeded: true,
      })
    );

    expect(result.primaryActionId).toBe('control_indoor_source_and_exhaust');
    expect(result.urgency).toBe('high');
    expect(result.tradeOffNote).toBeTruthy();
    expect(result.supportingActions.some((s) => s.toLowerCase().includes('exhaust'))).toBe(true);
  });

  it('TC-05b: Active indoor smoke triggers critical priority regardless of poor outdoor AQI', () => {
    const result = evaluateRecommendation(
      makeAqiState(220),
      makeContext({ windowsOpen: false, purifierAvailable: true, indoorActivity: 'smoke' })
    );

    expect(result.primaryActionId).toBe('control_indoor_source_and_exhaust');
    expect(result.urgency).toBe('critical');
  });

  it('TC-06: Missing AQI triggers low-confidence precautionary guidance', () => {
    const result = evaluateRecommendation(
      makeAqiState(null, { origin: 'unavailable' }),
      makeContext({ windowsOpen: true })
    );

    expect(result.primaryActionId).toBe('precautionary_missing_data');
    expect(result.confidence).toBe('low');
  });

  it('TC-08: Stale AQI data (>90 min) reduces confidence and adds stale warning', () => {
    const now = Date.parse('2026-11-28T10:00:00.000Z');
    const oldTimestamp = '2026-11-28T07:00:00.000Z';
    expect(isAqiStale(oldTimestamp, now)).toBe(true);

    const result = evaluateRecommendation(
      makeAqiState(135, { updatedAt: oldTimestamp, isStale: true }),
      makeContext({ windowsOpen: false, purifierAvailable: true, vulnerabilities: ['children'] })
    );

    expect(result.confidence).toBe('medium');
    expect(result.precautionDisclaimer.toLowerCase()).toContain('outdated');
  });

  it('TC-09: Improving AQI flips sealing advice to ventilation and reports a delta summary', () => {
    const previous = {
      aqi: 185,
      categoryLabel: 'Unhealthy',
      primaryActionId: 'close_windows' as const,
      headline: 'Close windows temporarily and turn on your air purifier',
    };

    const result = evaluateRecommendation(
      makeAqiState(40),
      makeContext({ windowsOpen: false, purifierAvailable: true, ventilationNeeded: true }),
      previous
    );

    expect(result.primaryActionId).toBe('ventilate_now');
    expect(result.deltaFromPrevious).toContain('185');
    expect(result.deltaFromPrevious).toContain('40');
  });

  it('TC-12: Conflicting conditions (Poor AQI + closed windows + no purifier + ventilation needed) explains trade-off', () => {
    const result = evaluateRecommendation(
      makeAqiState(170),
      makeContext({
        windowsOpen: false,
        purifierAvailable: false,
        ventilationNeeded: true,
        indoorActivity: 'none',
      })
    );

    expect(result.primaryActionId).toBe('defer_ventilation_and_protect');
    expect(result.tradeOffNote).toBeTruthy();
    expect(result.supportingActions.some((s) => s.toLowerCase().includes('delay'))).toBe(true);
  });
});
