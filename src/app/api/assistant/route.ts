import { NextRequest, NextResponse } from 'next/server';
import { validateAndSanitizeAiResponse } from '@/lib/ai/outputValidator';
import {
  AI_SYSTEM_PROMPT,
  buildAiContextPayload,
  buildUserPromptMessage,
} from '@/lib/ai/promptBuilder';
import { evaluateRecommendation } from '@/lib/engine/decisionEngine';
import { classifyUsEpaAqi } from '@/lib/engine/epaStandards';
import { buildDeterministicChatReply } from '@/lib/engine/fallbackResponder';
import type { AIContextPayload, AirQualityState } from '@/lib/engine/types';
import {
  validateAqiValue,
  validateHouseholdContext,
  validateUserQuestion,
} from '@/lib/engine/validation';

/** Sliding window duration for the per-IP rate limiter. */
const RATE_WINDOW_MS = 60 * 1_000;
/** Maximum chat requests allowed per IP within {@link RATE_WINDOW_MS}. */
const RATE_MAX_REQUESTS = 25;

/** Abort timeout for Gemini API calls (ms). */
const GEMINI_TIMEOUT_MS = 15_000;
/** Maximum tokens the model may emit in one assistant response. */
const GEMINI_MAX_OUTPUT_TOKENS = 1_200;
/** Sampling temperature kept low to preserve grounded, deterministic explanations. */
const GEMINI_TEMPERATURE = 0.3;
/** Default model when GEMINI_MODEL env var is absent. */
const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';
/** Gemini REST API base URL. */
const GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
/** Sentinel that indicates no real key has been configured. */
const PLACEHOLDER_API_KEY = 'your_gemini_api_key_here';
/** Maximum characters retained for untrusted string metadata labels. */
const MAX_LABEL_LENGTH = 100;
const DEFAULT_CLIENT_KEY = 'local-demo';

const requestLog = new Map<string, number[]>();

/** Validates and slides the per-IP request window; returns true if the client is over the limit. */
function isRateLimited(clientKey: string, nowMs: number = Date.now()): boolean {
  const timestamps = (requestLog.get(clientKey) ?? []).filter(
    (ts) => nowMs - ts < RATE_WINDOW_MS
  );
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    requestLog.set(clientKey, timestamps);
    return true;
  }
  timestamps.push(nowMs);
  requestLog.set(clientKey, timestamps);
  return false;
}

function jsonError(status: number, errorCode: string, message: string) {
  return NextResponse.json({ ok: false, errorCode, message }, { status });
}

function fallbackJsonResponse(payload: AIContextPayload) {
  return NextResponse.json({
    ok: true,
    mode: 'fallback',
    reply: buildDeterministicChatReply(payload),
  });
}

function sanitizeLabel(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, MAX_LABEL_LENGTH) : fallback;
}

/** Parses and type-narrows the raw `airQuality` field from an assistant request body. */
function parseAirQualityBody(raw: unknown): AirQualityState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;

  let validatedAqi: number | null = null;
  if (candidate.aqi !== null && candidate.aqi !== undefined) {
    const aqiCheck = validateAqiValue(candidate.aqi);
    if (!aqiCheck.valid) return null;
    validatedAqi = aqiCheck.value;
  }

  const category = classifyUsEpaAqi(validatedAqi);
  const origin =
    candidate.origin === 'live' ||
    candidate.origin === 'manual' ||
    candidate.origin === 'sample' ||
    candidate.origin === 'unavailable'
      ? candidate.origin
      : 'unavailable';

  return {
    aqi: validatedAqi,
    categoryId: category.id,
    categoryLabel: category.label,
    pm25: typeof candidate.pm25 === 'number' ? candidate.pm25 : null,
    pm10: typeof candidate.pm10 === 'number' ? candidate.pm10 : null,
    origin,
    sourceName: sanitizeLabel(candidate.sourceName, 'Unknown source'),
    locationLabel: sanitizeLabel(candidate.locationLabel, 'Selected area'),
    updatedAt: typeof candidate.updatedAt === 'string' ? candidate.updatedAt : null,
    isStale: Boolean(candidate.isStale),
  };
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

/** Calls the server-side Gemini REST API with a bounded timeout; returns null on failure. */
async function callGeminiApi(
  apiKey: string,
  model: string,
  userPrompt: string
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  try {
    const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: AI_SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature: GEMINI_TEMPERATURE,
          maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
        },
      }),
    });

    if (!response.ok) return null;
    const data = (await response.json()) as GeminiResponse;
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generates a context-grounded assistant reply using Gemini when configured,
 * falling back cleanly to deterministic 5-part explanations on key absence, error, or unsafe output.
 */
export async function POST(request: NextRequest) {
  const clientIp =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? DEFAULT_CLIENT_KEY;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, 'INVALID_JSON', 'Invalid JSON request body.');
  }

  if (!body || typeof body !== 'object') {
    return jsonError(400, 'INVALID_PAYLOAD', 'Request payload must be an object.');
  }

  const record = body as Record<string, unknown>;
  const questionCheck = validateUserQuestion(record.userQuestion);
  if (!questionCheck.valid) {
    return jsonError(400, 'INVALID_QUESTION', questionCheck.error);
  }

  const contextCheck = validateHouseholdContext(record.householdContext);
  if (!contextCheck.valid) {
    return jsonError(400, 'INVALID_CONTEXT', contextCheck.error);
  }

  const airQuality = parseAirQualityBody(record.airQuality);
  if (!airQuality) {
    return jsonError(400, 'INVALID_AQI_STATE', 'Invalid outdoor AQI payload.');
  }

  // Always recompute authoritative decision server-side so clients cannot spoof safety rules.
  const authoritativeDecision = evaluateRecommendation(airQuality, contextCheck.value);
  const payload = buildAiContextPayload(
    airQuality,
    contextCheck.value,
    authoritativeDecision,
    questionCheck.value
  );

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const isPlaceholderKey = !apiKey || apiKey === PLACEHOLDER_API_KEY;

  if (isPlaceholderKey || isRateLimited(clientIp)) {
    return fallbackJsonResponse(payload);
  }

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const rawAiText = await callGeminiApi(apiKey, model, buildUserPromptMessage(payload));
  const validated = validateAndSanitizeAiResponse(rawAiText, payload);

  if (!validated.valid) {
    return fallbackJsonResponse(payload);
  }

  return NextResponse.json({
    ok: true,
    mode: 'genai',
    reply: validated.sanitizedText,
  });
}
