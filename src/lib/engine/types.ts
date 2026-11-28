/**
 * Canonical domain types for AirAware Home.
 * Kept framework-agnostic so the decision engine can be tested independently.
 */

export type AqiCategoryId =
  | 'good'
  | 'moderate'
  | 'usg'
  | 'unhealthy'
  | 'very_unhealthy'
  | 'hazardous'
  | 'unavailable';

export type DataOrigin = 'live' | 'manual' | 'sample' | 'unavailable';

export type Vulnerability = 'children' | 'elderly' | 'respiratory';

export type IndoorActivity = 'none' | 'cooking' | 'smoke';

export type TimeOfDay = 'morning' | 'midday' | 'evening' | 'night';

export type PrimaryActionId =
  | 'close_windows'
  | 'run_purifier'
  | 'control_indoor_source_and_exhaust'
  | 'ventilate_now'
  | 'maintain_safe_ventilation'
  | 'defer_ventilation_and_protect'
  | 'precautionary_missing_data';

export type AqiIconName =
  | 'check'
  | 'info'
  | 'alert-triangle'
  | 'shield-alert'
  | 'octagon-alert'
  | 'help-circle';

export interface AirQualityState {
  aqi: number | null;
  categoryId: AqiCategoryId;
  categoryLabel: string;
  pm25: number | null;
  pm10: number | null;
  origin: DataOrigin;
  sourceName: string;
  locationLabel: string;
  updatedAt: string | null;
  isStale: boolean;
}

export interface HouseholdContext {
  localTime: string;
  timeOfDay: TimeOfDay;
  windowsOpen: boolean;
  purifierAvailable: boolean;
  vulnerabilities: Vulnerability[];
  indoorActivity: IndoorActivity;
  ventilationNeeded: boolean;
}

export interface RecommendationOutput {
  primaryActionId: PrimaryActionId;
  headline: string;
  urgency: 'low' | 'moderate' | 'high' | 'critical';
  confidence: 'high' | 'medium' | 'low';
  supportingActions: string[];
  reasoningFactors: string[];
  tradeOffNote: string | null;
  changeCondition: string;
  precautionDisclaimer: string;
  deltaFromPrevious: string | null;
}

export interface RecommendationSnapshot {
  aqi: number | null;
  categoryLabel: string;
  primaryActionId: PrimaryActionId;
  headline: string;
}

export interface AIContextPayload {
  airQuality: AirQualityState & { standard: string };
  householdContext: HouseholdContext;
  engineDecision: RecommendationOutput;
  userQuestion: string;
}

export interface DemoScenario {
  id: string;
  label: string;
  shortDescription: string;
  airQuality: AirQualityState;
  householdContext: HouseholdContext;
}
