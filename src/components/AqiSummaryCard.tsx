'use client';

import { AQI_STANDARD_NAME, classifyUsEpaAqi } from '@/lib/engine/epaStandards';
import type { AirQualityState } from '@/lib/engine/types';
import { AqiIcon } from './AqiIcon';

interface AqiSummaryCardProps {
  airQuality: AirQualityState;
  isManualMode: boolean;
  manualAqiText: string;
  manualAqiError: string | null;
  onManualAqiChange: (value: string) => void;
  onEnableManualMode: () => void;
  onRefreshLive: () => void;
  isFetchingAqi: boolean;
  apiError: string | null;
}

const ORIGIN_LABELS: Record<AirQualityState['origin'], string> = {
  live: 'External Measurement (Live API)',
  manual: 'Manual Demo Input',
  sample: 'Sample Demo Scenario',
  unavailable: 'Data Unavailable',
};

/** Displays current outdoor AQI, US EPA category badge, pollutants, source, and manual AQI input. */
export function AqiSummaryCard({
  airQuality,
  isManualMode,
  manualAqiText,
  manualAqiError,
  onManualAqiChange,
  onEnableManualMode,
  onRefreshLive,
  isFetchingAqi,
  apiError,
}: AqiSummaryCardProps) {
  const category = classifyUsEpaAqi(airQuality.aqi);

  return (
    <section
      aria-labelledby="aqi-section-heading"
      className={`rounded-xl border-2 bg-white p-5 shadow-sm ${category.borderClasses}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="aqi-section-heading" className="text-base font-bold text-slate-900">
            Outdoor Air Quality Assessment
          </h2>
          <p className="text-sm font-medium text-slate-700">{airQuality.locationLabel}</p>
        </div>

        <span className="rounded-md border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">
          {ORIGIN_LABELS[airQuality.origin]}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-4">
        <div className="flex items-baseline gap-2">
          <span className="text-4xl font-extrabold tracking-tight text-slate-950">
            {airQuality.aqi !== null ? airQuality.aqi : '—'}
          </span>
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            US EPA AQI
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-bold ${category.badgeClasses}`}
        >
          <AqiIcon name={category.icon} />
          <span>
            {category.label} ({category.rangeText})
          </span>
        </span>
      </div>

      <p className="mt-2 text-sm text-slate-700">{category.summary}</p>

      {(airQuality.pm25 !== null || airQuality.pm10 !== null) && (
        <dl className="mt-3 flex flex-wrap gap-3 text-xs">
          {airQuality.pm25 !== null && (
            <div className="rounded-md bg-slate-100 px-2.5 py-1.5">
              <dt className="inline font-semibold text-slate-700">PM2.5: </dt>
              <dd className="inline text-slate-900">{airQuality.pm25} µg/m³</dd>
            </div>
          )}
          {airQuality.pm10 !== null && (
            <div className="rounded-md bg-slate-100 px-2.5 py-1.5">
              <dt className="inline font-semibold text-slate-700">PM10: </dt>
              <dd className="inline text-slate-900">{airQuality.pm10} µg/m³</dd>
            </div>
          )}
        </dl>
      )}

      {airQuality.isStale && (
        <div
          role="status"
          className="mt-3 rounded-lg border border-amber-400 bg-amber-50 p-3 text-xs font-medium text-amber-950"
        >
          <strong>Stale Reading Warning:</strong> This outdoor reading is over 90 minutes old.
          Refresh live data or enter a current local value before opening windows for long periods.
        </div>
      )}

      {apiError && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900"
        >
          <p className="font-semibold">{apiError}</p>
          {!isManualMode && (
            <button
              type="button"
              onClick={onEnableManualMode}
              className="mt-2 rounded-md bg-red-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-900"
            >
              Switch to Manual AQI Input
            </button>
          )}
        </div>
      )}

      {isManualMode && (
        <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 p-3">
          <label
            htmlFor="manual-aqi-input"
            className="block text-xs font-bold uppercase tracking-wide text-sky-950"
          >
            Manual / Demo Outdoor AQI (0–500)
          </label>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <input
              id="manual-aqi-input"
              type="number"
              min={0}
              max={500}
              step={1}
              value={manualAqiText}
              onChange={(e) => onManualAqiChange(e.target.value)}
              aria-invalid={Boolean(manualAqiError)}
              aria-describedby={manualAqiError ? 'manual-aqi-error' : 'manual-aqi-help'}
              className="w-32 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900"
            />
            <span id="manual-aqi-help" className="text-xs text-slate-700">
              Instant evaluation — clearly marked as Manual Demo Input.
            </span>
          </div>
          {manualAqiError && (
            <p id="manual-aqi-error" role="alert" className="mt-1.5 text-xs font-semibold text-red-700">
              {manualAqiError}
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
        <div>
          <span className="font-semibold text-slate-700">Source:</span> {airQuality.sourceName} ·{' '}
          <span className="font-semibold text-slate-700">Standard:</span> {AQI_STANDARD_NAME}
          {airQuality.updatedAt && (
            <>
              {' '}
              · <span className="font-semibold text-slate-700">Updated:</span>{' '}
              {new Date(airQuality.updatedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </>
          )}
        </div>
        {!isManualMode && (
          <button
            type="button"
            onClick={onRefreshLive}
            disabled={isFetchingAqi}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            {isFetchingAqi ? 'Refreshing…' : 'Refresh'}
          </button>
        )}
      </div>
    </section>
  );
}
