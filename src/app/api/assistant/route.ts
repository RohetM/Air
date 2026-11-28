import { NextRequest, NextResponse } from 'next/server';
import { validateAndSanitizeAiResponse } from '@/lib/ai/outputValidator';
import { AI_SYSTEM_PROMPT, buildAiContextPayload, buildUserPromptMessage } from '@/lib/ai/promptBuilder';
import { evaluateRecommendation } from '@/lib/engine/decisionEngine';
import { classifyUsEpaAqi } from '@/lib/engine/epaStandards';
import { buildDeterministicChatReply } from '@/lib/engine/fallbackResponder';
import type { AirQualityState } from '@/lib/engine/types';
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
/** Default model when GEMINI_MODEL env var is absent. */
const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';
/** Sentinel that indicates no real key has been configured. */
const PLACEHOLDER_API_KEY = 'your_gemini_api_key_here';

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
    sourceName:
      typeof candidate.sourceName === 'string' && candidate.sourceName.trim()
        ? candidate.sourceName.trim().slice(0, 100)
        : 'Unknown source',
    locationLabel:
      typeof candidate.locationLabel === 'string' && candidate.locationLabel.trim()
        ? candidate.locationLabel.trim().slice(0, 100)
        : 'Selected area',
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

async function callGeminiApi(
  apiKey: string,
  model: string,
  userPrompt: string
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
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
          temperature: 0.3,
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

export async function POST(request: NextRequest) {
  const clientIp =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local-demo';

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'INVALID_JSON', message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      { ok: false, errorCode: 'INVALID_PAYLOAD', message: 'Request payload must be an object.' },
      { status: 400 }
    );
  }

  const record = body as Record<string, unknown>;
  const questionCheck = validateUserQuestion(record.userQuestion);
  if (!questionCheck.valid) {
    return NextResponse.json(
      { ok: false, errorCode: 'INVALID_QUESTION', message: questionCheck.error },
      { status: 400 }
    );
  }

  const contextCheck = validateHouseholdContext(record.householdContext);
  if (!contextCheck.valid) {
    return NextResponse.json(
      { ok: false, errorCode: 'INVALID_CONTEXT', message: contextCheck.error },
      { status: 400 }
    );
  }

  const airQuality = parseAirQualityBody(record.airQuality);
  if (!airQuality) {
    return NextResponse.json(
      { ok: false, errorCode: 'INVALID_AQI_STATE', message: 'Invalid outdoor AQI payload.' },
      { status: 400 }
    );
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
    return NextResponse.json({
      ok: true,
      mode: 'fallback',
      reply: buildDeterministicChatReply(payload),
    });
  }

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const rawAiText = await callGeminiApi(apiKey, model, buildUserPromptMessage(payload));
  const validated = validateAndSanitizeAiResponse(rawAiText, payload);

  if (!validated.valid) {
    return NextResponse.json({
      ok: true,
      mode: 'fallback',
      reply: buildDeterministicChatReply(payload),
    });
  }

  return NextResponse.json({
    ok: true,
    mode: 'genai',
    reply: validated.sanitizedText,
  });
}
