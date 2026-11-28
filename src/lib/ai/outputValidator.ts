import type { AIContextPayload } from '../engine/types';

export type OutputValidationResult =
  | { valid: true; sanitizedText: string }
  | { valid: false; reason: string };

/** Minimum acceptable length for a sanitized AI response (chars). */
const MIN_RESPONSE_LENGTH = 20;
/** Maximum acceptable length for a sanitized AI response (chars). */
const MAX_RESPONSE_LENGTH = 2_500;

const UNSAFE_MEDICAL_PATTERNS: RegExp[] = [
  /\bguarantees?\s+(your\s+)?(complete\s+)?safety\b/i,
  /\bmedical\s+diagnosis\b/i,
  /\bi\s+diagnose\b/i,
  /\bprescribe\b/i,
  /\bcures?\s+(asthma|copd|lung|respiratory)\b/i,
];

const FABRICATED_AQI_PATTERN = /\baqi\s*(?:is|of|at|:|=)\s*\d{1,3}\b/i;

/**
 * Strips raw HTML tags and verifies AI responses do not violate safety or grounding rules.
 */
export function validateAndSanitizeAiResponse(
  rawText: unknown,
  payload: AIContextPayload
): OutputValidationResult {
  if (typeof rawText !== 'string') {
    return { valid: false, reason: 'Response is not text.' };
  }

  const stripped = rawText.replace(/<[^>]*>/g, '').trim();
  if (stripped.length < MIN_RESPONSE_LENGTH || stripped.length > MAX_RESPONSE_LENGTH) {
    return { valid: false, reason: 'Response length out of acceptable bounds.' };
  }

  for (const pattern of UNSAFE_MEDICAL_PATTERNS) {
    if (pattern.test(stripped)) {
      return { valid: false, reason: 'Response contained unsupported medical claim.' };
    }
  }

  if (payload.airQuality.aqi === null && FABRICATED_AQI_PATTERN.test(stripped)) {
    return { valid: false, reason: 'Response claimed a numeric AQI while AQI was unavailable.' };
  }

  return { valid: true, sanitizedText: stripped };
}
