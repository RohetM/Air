'use client';

import type { RecommendationOutput } from '@/lib/engine/types';

interface ReasoningPanelProps {
  recommendation: RecommendationOutput;
}

/** Displays ordered action steps, safety trade-off callouts, decision factors, and limitations. */
export function ReasoningPanel({ recommendation }: ReasoningPanelProps) {
  return (
    <section
      aria-labelledby="supporting-actions-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <h2 id="supporting-actions-heading" className="text-base font-bold text-slate-900">
        Action Steps &amp; Decision Reasoning
      </h2>

      <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-800">
        {recommendation.supportingActions.map((step, index) => (
          <li key={index} className="leading-relaxed">
            {step}
          </li>
        ))}
      </ol>

      {recommendation.tradeOffNote && (
        <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-950">
          <strong>Safety &amp; Air Trade-Off:</strong> {recommendation.tradeOffNote}
        </div>
      )}

      <div className="mt-4 border-t border-slate-100 pt-3">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
          Why This Was Selected
        </h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-700">
          {recommendation.reasoningFactors.map((factor, index) => (
            <li key={index}>{factor}</li>
          ))}
        </ul>
      </div>

      <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-700">
        <p>
          <strong className="text-slate-900">When this changes:</strong>{' '}
          {recommendation.changeCondition}
        </p>
        <p className="rounded-md bg-slate-100 p-2.5 text-slate-700">
          <strong className="text-slate-900">Limitations:</strong>{' '}
          {recommendation.precautionDisclaimer}
        </p>
      </div>
    </section>
  );
}
