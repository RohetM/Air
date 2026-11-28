import type { AqiCategoryId, AqiIconName } from './types';

/**
 * U.S. EPA Air Quality Index (AQI) standard (0–500 scale).
 * Source: U.S. Environmental Protection Agency — Technical Assistance Document
 * for the Reporting of Daily Air Quality (AirNow.gov / EPA-454/B-24-002).
 */
export const AQI_STANDARD_NAME = 'US EPA AQI (0–500)';

/** Readings older than 90 minutes are flagged as stale. */
export const STALE_THRESHOLD_MS = 90 * 60 * 1000;

export interface EpaCategoryMeta {
  id: AqiCategoryId;
  label: string;
  rangeText: string;
  summary: string;
  icon: AqiIconName;
  badgeClasses: string;
  borderClasses: string;
}

export const EPA_CATEGORY_META: Record<AqiCategoryId, EpaCategoryMeta> = {
  good: {
    id: 'good',
    label: 'Good',
    rangeText: '0–50',
    summary: 'Air quality is satisfactory with little or no risk.',
    icon: 'check',
    badgeClasses: 'bg-emerald-100 text-emerald-900 border-emerald-400',
    borderClasses: 'border-emerald-500',
  },
  moderate: {
    id: 'moderate',
    label: 'Moderate',
    rangeText: '51–100',
    summary: 'Acceptable air quality; unusually sensitive people may experience mild effects.',
    icon: 'info',
    badgeClasses: 'bg-amber-100 text-amber-950 border-amber-400',
    borderClasses: 'border-amber-500',
  },
  usg: {
    id: 'usg',
    label: 'Unhealthy for Sensitive Groups',
    rangeText: '101–150',
    summary: 'Children, older adults, and people with respiratory conditions may be affected.',
    icon: 'alert-triangle',
    badgeClasses: 'bg-orange-100 text-orange-950 border-orange-500',
    borderClasses: 'border-orange-500',
  },
  unhealthy: {
    id: 'unhealthy',
    label: 'Unhealthy',
    rangeText: '151–200',
    summary: 'Everyone may begin to experience health effects; sensitive groups face higher risk.',
    icon: 'shield-alert',
    badgeClasses: 'bg-red-100 text-red-950 border-red-500',
    borderClasses: 'border-red-600',
  },
  very_unhealthy: {
    id: 'very_unhealthy',
    label: 'Very Unhealthy',
    rangeText: '201–300',
    summary: 'Health alert: risk of health effects is increased for everyone.',
    icon: 'octagon-alert',
    badgeClasses: 'bg-purple-100 text-purple-950 border-purple-500',
    borderClasses: 'border-purple-600',
  },
  hazardous: {
    id: 'hazardous',
    label: 'Hazardous',
    rangeText: '301–500',
    summary: 'Health warning of emergency conditions; entire population is likely affected.',
    icon: 'octagon-alert',
    badgeClasses: 'bg-rose-950 text-rose-50 border-rose-800',
    borderClasses: 'border-rose-900',
  },
  unavailable: {
    id: 'unavailable',
    label: 'Unavailable',
    rangeText: 'N/A',
    summary: 'Live reading unavailable. Enter a manual AQI or load a demo scenario.',
    icon: 'help-circle',
    badgeClasses: 'bg-slate-200 text-slate-900 border-slate-400',
    borderClasses: 'border-slate-400',
  },
};

/**
 * Classifies a numeric US EPA AQI value (0–500) into its official category.
 */
export function classifyUsEpaAqi(aqi: number | null): EpaCategoryMeta {
  if (aqi === null || !Number.isFinite(aqi) || aqi < 0 || aqi > 500) {
    return EPA_CATEGORY_META.unavailable;
  }
  if (aqi <= 50) return EPA_CATEGORY_META.good;
  if (aqi <= 100) return EPA_CATEGORY_META.moderate;
  if (aqi <= 150) return EPA_CATEGORY_META.usg;
  if (aqi <= 200) return EPA_CATEGORY_META.unhealthy;
  if (aqi <= 300) return EPA_CATEGORY_META.very_unhealthy;
  return EPA_CATEGORY_META.hazardous;
}

/**
 * Determines whether an ISO-8601 timestamp is older than the freshness window.
 */
export function isAqiStale(updatedAt: string | null, nowMs: number = Date.now()): boolean {
  if (!updatedAt) return false;
  const parsed = Date.parse(updatedAt);
  if (Number.isNaN(parsed)) return true;
  return nowMs - parsed > STALE_THRESHOLD_MS;
}
