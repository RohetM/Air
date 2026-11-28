import { describe, expect, it } from 'vitest';
import { validateAndSanitizeAiResponse } from '@/lib/ai/outputValidator';
import { buildAiContextPayload } from '@/lib/ai/promptBuilder';
import { evaluateRecommendation } from '@/lib/engine/decisionEngine';
import { classifyUsEpaAqi } from '@/lib/engine/epaStandards';
import {
  validateAqiValue,
  validateCityQuery,
  validateHouseholdContext,
  validateUserQuestion,
} from '@/lib/engine/validation';

describe('Validation & AI Output Guardrails', () => {
  it('TC-07: Rejects negative, >500, decimal, and non-numeric AQI inputs', () => {
    expect(validateAqiValue(-5).valid).toBe(false);
    expect(validateAqiValue(501).valid).toBe(false);
    expect(validateAqiValue(Number.NaN).valid).toBe(false);
    expect(validateAqiValue(42.5).valid).toBe(false);
    expect(validateAqiValue('abc').valid).toBe(false);

    const valid = validateAqiValue('186');
    expect(valid).toEqual({ valid: true, value: 186 });
  });

  it('Validates city queries and user questions against length and character bounds', () => {
    expect(validateCityQuery('a').valid).toBe(false);
    expect(validateCityQuery('Delhi<script>').valid).toBe(false);
    expect(validateCityQuery('Bengaluru, India').valid).toBe(true);

    expect(validateUserQuestion('   ').valid).toBe(false);
    expect(validateUserQuestion('x'.repeat(501)).valid).toBe(false);
    expect(validateUserQuestion('Should I open my windows?').valid).toBe(true);
  });

  it('Validates household context enums strictly', () => {
    const valid = validateHouseholdContext({
      localTime: '18:00',
      timeOfDay: 'evening',
      windowsOpen: true,
      purifierAvailable: false,
      vulnerabilities: ['elderly'],
      indoorActivity: 'none',
      ventilationNeeded: false,
    });
    expect(valid.valid).toBe(true);

    const invalid = validateHouseholdContext({
      localTime: '18:00',
      windowsOpen: true,
      purifierAvailable: false,
      vulnerabilities: ['invalid-group'],
      indoorActivity: 'none',
      ventilationNeeded: false,
    });
    expect(invalid.valid).toBe(false);
  });

  it('Sanitizes HTML and rejects unsafe medical claims or fabricated AQI', () => {
    const missingAqi = {
      aqi: null,
      categoryId: classifyUsEpaAqi(null).id,
      categoryLabel: classifyUsEpaAqi(null).label,
      pm25: null,
      pm10: null,
      origin: 'unavailable' as const,
      sourceName: 'Test',
      locationLabel: 'Test City',
      updatedAt: null,
      isStale: false,
    };
    const ctx = {
      localTime: '12:00',
      timeOfDay: 'midday' as const,
      windowsOpen: false,
      purifierAvailable: false,
      vulnerabilities: [],
      indoorActivity: 'none' as const,
      ventilationNeeded: false,
    };
    const decision = evaluateRecommendation(missingAqi, ctx);
    const payload = buildAiContextPayload(missingAqi, ctx, decision, 'What is the AQI?');

    const fabricated = validateAndSanitizeAiResponse(
      'The outdoor AQI is 145 right now so keep closed.',
      payload
    );
    expect(fabricated.valid).toBe(false);

    const medicalClaim = validateAndSanitizeAiResponse(
      'Closing your windows guarantees your safety from asthma.',
      payload
    );
    expect(medicalClaim.valid).toBe(false);

    const clean = validateAndSanitizeAiResponse(
      '<script>alert(1)</script>Outdoor AQI is currently unavailable. Please enter a manual value or refresh.',
      payload
    );
    expect(clean.valid).toBe(true);
    if (clean.valid) {
      expect(clean.sanitizedText).not.toContain('<script>');
    }
  });
});
