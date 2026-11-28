'use client';

import { useState, type FormEvent } from 'react';
import type { DemoScenario } from '@/lib/engine/types';
import { validateCityQuery } from '@/lib/engine/validation';

interface HeaderBarProps {
  cityInput: string;
  onCitySearch: (city: string) => void;
  isFetchingAqi: boolean;
  isManualMode: boolean;
  onToggleMode: (manual: boolean) => void;
  scenarios: DemoScenario[];
  activeScenarioId: string | null;
  onSelectScenario: (scenario: DemoScenario) => void;
}

/** Top navigation bar with city AQI lookup, Live/Manual mode switch, and demo scenarios. */
export function HeaderBar({
  cityInput,
  onCitySearch,
  isFetchingAqi,
  isManualMode,
  onToggleMode,
  scenarios,
  activeScenarioId,
  onSelectScenario,
}: HeaderBarProps) {
  const [draftCity, setDraftCity] = useState(cityInput);
  const [cityError, setCityError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateCityQuery(draftCity);
    if (!result.valid) {
      setCityError(result.error);
      return;
    }
    setCityError(null);
    onCitySearch(result.value);
  }

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-4 sm:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-sky-800 text-sm font-bold text-white" aria-hidden="true">
                AA
              </span>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                AirAware Home
              </h1>
            </div>
            <p className="mt-1 text-sm text-slate-700">
              Personalized indoor air-quality actions based on outdoor pollution and your home right now.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <form onSubmit={handleSubmit} className="flex flex-col gap-1" noValidate>
              <div className="flex items-center gap-2">
                <label htmlFor="city-search-input" className="sr-only">
                  City name for outdoor AQI
                </label>
                <input
                  id="city-search-input"
                  type="text"
                  value={draftCity}
                  onChange={(e) => {
                    setDraftCity(e.target.value);
                    if (cityError) setCityError(null);
                  }}
                  placeholder="Enter city (e.g. Delhi, London)"
                  aria-invalid={Boolean(cityError)}
                  aria-describedby={cityError ? 'city-search-error' : undefined}
                  className="w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 sm:w-64"
                />
                <button
                  type="submit"
                  disabled={isFetchingAqi}
                  className="rounded-lg bg-sky-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-900 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isFetchingAqi ? 'Checking…' : 'Check Live AQI'}
                </button>
              </div>
              {cityError && (
                <p id="city-search-error" role="alert" className="text-xs font-medium text-red-700">
                  {cityError}
                </p>
              )}
            </form>

            <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-1" role="group" aria-label="AQI input mode">
              <button
                type="button"
                onClick={() => onToggleMode(false)}
                aria-pressed={!isManualMode}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  !isManualMode
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Live API
              </button>
              <button
                type="button"
                onClick={() => onToggleMode(true)}
                aria-pressed={isManualMode}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  isManualMode
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Manual / Demo
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Demo Scenarios:
          </span>
          {scenarios.map((scenario) => {
            const isActive = activeScenarioId === scenario.id;
            return (
              <button
                key={scenario.id}
                type="button"
                onClick={() => onSelectScenario(scenario)}
                aria-pressed={isActive}
                title={scenario.shortDescription}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  isActive
                    ? 'border-sky-800 bg-sky-800 text-white'
                    : 'border-slate-300 bg-slate-50 text-slate-800 hover:border-sky-700 hover:bg-sky-50'
                }`}
              >
                {scenario.label}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
