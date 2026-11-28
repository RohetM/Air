'use client';

import type { AqiIconName, RecommendationOutput } from '@/lib/engine/types';
import { AqiIcon } from './AqiIcon';

interface RecommendationCardProps {
  recommendation: RecommendationOutput;
  onAskAiSummary: () => void;
  isAiLoading: boolean;
}

const URGENCY_META: Record<
  RecommendationOutput['urgency'],
  { label: string; icon: AqiIconName; badge: string; cardBorder: string }
> = {
  low: {
    label: 'Routine / Favorable',
    icon: 'check',
    badge: 'bg-emerald-100 text-emerald-950 border-emerald-400',
    cardBorder: 'border-emerald-500',
  },
  moderate: {
    label: 'Cautionary Action',
    icon: 'info',
    badge: 'bg-amber-100 text-amber-950 border-amber-400',
    cardBorder: 'border-amber-500',
  },
  high: {
    label: 'Take Action Now',
    icon: 'shield-alert',
    badge: 'bg-orange-100 text-orange-950 border-orange-500',
    cardBorder: 'border-orange-500',
  },
  critical: {
    label: 'Immediate Priority',
    icon: 'octagon-alert',
    badge: 'bg-red-100 text-red-950 border-red-500',
    cardBorder: 'border-red-600',
  },
};

/** Displays the primary action recommendation, urgency badge, confidence, and plan-change delta. */
export function RecommendationCard({
  recommendation,
  onAskAiSummary,
  isAiLoading,
}: RecommendationCardProps) {
  const meta = URGENCY_META[recommendation.urgency];

  return (
    <section
      aria-labelledby="primary-rec-heading"
      className={`rounded-xl border-2 bg-white p-5 shadow-sm ${meta.cardBorder}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${meta.badge}`}
          >
            <AqiIcon name={meta.icon} className="h-3.5 w-3.5" />
            <span>{meta.label}</span>
          </span>
          <span className="rounded-md border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
            Confidence: {recommendation.confidence}
          </span>
        </div>

        <button
          type="button"
          onClick={onAskAiSummary}
          disabled={isAiLoading}
          className="rounded-lg border border-sky-700 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-900 transition hover:bg-sky-100 disabled:opacity-60"
        >
          {isAiLoading ? 'Explaining…' : 'Explain with AI'}
        </button>
      </div>

      <div aria-live="polite" aria-atomic="true" className="mt-3">
        <h2 id="primary-rec-heading" className="text-xs font-bold uppercase tracking-wide text-slate-600">
          Recommended Action Right Now (Rule-Based Guidance)
        </h2>
        <p className="mt-1 text-xl font-extrabold leading-snug text-slate-950">
          {recommendation.headline}
        </p>
      </div>

      {recommendation.deltaFromPrevious && (
        <div
          role="status"
          className="mt-3 rounded-lg border border-sky-300 bg-sky-50 p-3 text-xs font-medium text-sky-950"
        >
          <strong>Plan Updated:</strong> {recommendation.deltaFromPrevious}
        </div>
      )}
    </section>
  );
}
