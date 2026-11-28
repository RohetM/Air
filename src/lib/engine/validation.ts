import type {
  HouseholdContext,
  IndoorActivity,
  TimeOfDay,
  Vulnerability,
} from './types';

export type ValidationResult<T> =
  | { valid: true; value: T }
  | { valid: false; error: string };

const ALLOWED_VULNERABILITIES: ReadonlySet<Vulnerability> = new Set([
  'children',
  'elderly',
  'respiratory',
]);

const ALLOWED_ACTIVITIES: ReadonlySet<IndoorActivity> = new Set([
  'none',
  'cooking',
  'smoke',
]);

const ALLOWED_TIME_OF_DAY: ReadonlySet<TimeOfDay> = new Set([
  'morning',
  'midday',
  'evening',
  'night',
]);

const CITY_PATTERN = /^[a-zA-Z0-9\s,.\-']+$/;
const MIN_AQI = 0;
const MAX_AQI = 500;
const MIN_CITY_LENGTH = 2;
const MAX_CITY_LENGTH = 80;
const MAX_QUESTION_LENGTH = 500;
const DEFAULT_LOCAL_TIME = '12:00';

/**
 * Validates an AQI input against the US EPA 0–500 integer scale.
 */
export function validateAqiValue(raw: unknown): ValidationResult<number> {
  if (raw === null || raw === undefined || raw === '') {
    return { valid: false, error: 'Please enter an AQI value between 0 and 500.' };
  }

  const numeric = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(numeric) || Number.isNaN(numeric)) {
    return { valid: false, error: 'AQI must be a valid number between 0 and 500.' };
  }

  if (!Number.isInteger(numeric)) {
    return { valid: false, error: 'AQI must be a whole number between 0 and 500.' };
  }

  if (numeric < MIN_AQI || numeric > MAX_AQI) {
    return { valid: false, error: 'AQI must stay within the US EPA 0–500 range.' };
  }

  return { valid: true, value: numeric };
}

/**
 * Validates and normalizes a city search query before geocoding requests.
 */
export function validateCityQuery(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'City name is required.' };
  }
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < MIN_CITY_LENGTH || trimmed.length > MAX_CITY_LENGTH) {
    return { valid: false, error: 'Enter a city name between 2 and 80 characters.' };
  }
  if (!CITY_PATTERN.test(trimmed)) {
    return {
      valid: false,
      error: 'City name may contain letters, numbers, spaces, commas, periods, or hyphens only.',
    };
  }
  return { valid: true, value: trimmed };
}

/**
 * Validates and trims a user chat question (1–500 characters).
 */
export function validateUserQuestion(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Question must be text.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { valid: false, error: 'Please enter a question for the assistant.' };
  }
  if (trimmed.length > MAX_QUESTION_LENGTH) {
    return { valid: false, error: 'Please keep questions under 500 characters.' };
  }
  return { valid: true, value: trimmed };
}

/**
 * Derives time-of-day bucket from an HH:MM 24-hour clock string.
 */
export function deriveTimeOfDay(localTime: string): TimeOfDay {
  const match = /^(\d{1,2}):(\d{2})$/.exec(localTime.trim());
  if (!match) return 'midday';
  const hour = Number(match[1]);
  if (hour >= 6 && hour <= 10) return 'morning';
  if (hour >= 11 && hour <= 16) return 'midday';
  if (hour >= 17 && hour <= 21) return 'evening';
  return 'night';
}

/**
 * Validates a HouseholdContext object against strict allowlists.
 */
export function validateHouseholdContext(raw: unknown): ValidationResult<HouseholdContext> {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Household context must be an object.' };
  }

  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.windowsOpen !== 'boolean' ||
    typeof candidate.purifierAvailable !== 'boolean' ||
    typeof candidate.ventilationNeeded !== 'boolean'
  ) {
    return { valid: false, error: 'Boolean household flags are invalid.' };
  }

  if (
    typeof candidate.indoorActivity !== 'string' ||
    !ALLOWED_ACTIVITIES.has(candidate.indoorActivity as IndoorActivity)
  ) {
    return { valid: false, error: 'Invalid indoor pollution activity value.' };
  }

  if (!Array.isArray(candidate.vulnerabilities)) {
    return { valid: false, error: 'Vulnerabilities must be an array.' };
  }

  const vulnerabilities: Vulnerability[] = [];
  for (const item of candidate.vulnerabilities) {
    if (typeof item !== 'string' || !ALLOWED_VULNERABILITIES.has(item as Vulnerability)) {
      return { valid: false, error: 'Invalid vulnerability selection.' };
    }
    if (!vulnerabilities.includes(item as Vulnerability)) {
      vulnerabilities.push(item as Vulnerability);
    }
  }

  const localTime =
    typeof candidate.localTime === 'string' && candidate.localTime.trim()
      ? candidate.localTime.trim()
      : DEFAULT_LOCAL_TIME;

  const timeOfDay =
    typeof candidate.timeOfDay === 'string' &&
    ALLOWED_TIME_OF_DAY.has(candidate.timeOfDay as TimeOfDay)
      ? (candidate.timeOfDay as TimeOfDay)
      : deriveTimeOfDay(localTime);

  return {
    valid: true,
    value: {
      localTime,
      timeOfDay,
      windowsOpen: candidate.windowsOpen,
      purifierAvailable: candidate.purifierAvailable,
      vulnerabilities,
      indoorActivity: candidate.indoorActivity as IndoorActivity,
      ventilationNeeded: candidate.ventilationNeeded,
    },
  };
}
