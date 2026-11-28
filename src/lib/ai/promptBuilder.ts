import { AQI_STANDARD_NAME } from '../engine/epaStandards';
import type {
  AIContextPayload,
  AirQualityState,
  HouseholdContext,
  RecommendationOutput,
} from '../engine/types';

export const AI_SYSTEM_PROMPT = `You are AirAware Home, a calm, practical indoor air-quality action assistant.

STRICT GROUNDING RULES:
1. Rely ONLY on the provided JSON context (airQuality, householdContext, engineDecision).
2. NEVER invent, estimate, or alter AQI numbers, pollutant concentrations, timestamps, or indoor AQI values. We do NOT have an indoor air sensor—state that limitation clearly if asked about indoor air levels.
3. NEVER contradict or override engineDecision.primaryActionId or engineDecision.supportingActions. Explain and apply the deterministic safety decision rather than replacing it.
4. NEVER make medical diagnoses, prescribe treatments, or guarantee health safety. If a user describes severe breathing distress, advise seeking professional medical care.
5. Do NOT re-ask the user for facts already given in householdContext or airQuality.
6. If airQuality.aqi is null or airQuality.isStale is true, explicitly note that outdoor data is unavailable or outdated.

REQUIRED RESPONSE FORMAT (plain language, under 180 words):
1. **Direct Recommendation:** Clear answer aligned with engineDecision.
2. **Why:** Brief reasoning referencing the exact outdoor AQI and household context.
3. **Next Action:** 1–2 practical immediate steps (respecting purifier availability).
4. **Precaution & Limitation:** Relevant caveat (no indoor sensor, non-medical guidance, or trade-off).
5. **When This Changes:** Specific condition that would shift the recommendation.`;

/**
 * Builds the structured context payload passed to the server-side GenAI endpoint.
 */
export function buildAiContextPayload(
  airQuality: AirQualityState,
  householdContext: HouseholdContext,
  engineDecision: RecommendationOutput,
  userQuestion: string
): AIContextPayload {
  return {
    airQuality: {
      ...airQuality,
      standard: AQI_STANDARD_NAME,
    },
    householdContext,
    engineDecision,
    userQuestion,
  };
}

/** Formats the structured context JSON and user question into the Gemini user message. */
export function buildUserPromptMessage(payload: AIContextPayload): string {
  return `CONTEXT JSON:\n${JSON.stringify(
    {
      airQuality: payload.airQuality,
      householdContext: payload.householdContext,
      engineDecision: payload.engineDecision,
    },
    null,
    2
  )}\n\nUSER QUESTION: ${payload.userQuestion}`;
}
