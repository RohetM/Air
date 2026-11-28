'use client';

import type {
  HouseholdContext,
  IndoorActivity,
  TimeOfDay,
  Vulnerability,
} from '@/lib/engine/types';

interface ContextPanelProps {
  context: HouseholdContext;
  onChange: (next: HouseholdContext) => void;
}

const VULNERABILITY_OPTIONS: Array<{ id: Vulnerability; label: string }> = [
  { id: 'children', label: 'Children' },
  { id: 'elderly', label: 'Elderly' },
  { id: 'respiratory', label: 'Respiratory-sensitive' },
];

const ACTIVITY_OPTIONS: Array<{ id: IndoorActivity; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'cooking', label: 'Cooking' },
  { id: 'smoke', label: 'Smoke / Burning' },
];

const TIME_SLOTS: Array<{ id: TimeOfDay; label: string; sampleTime: string }> = [
  { id: 'morning', label: 'Morning', sampleTime: '08:30' },
  { id: 'midday', label: 'Midday', sampleTime: '13:30' },
  { id: 'evening', label: 'Evening', sampleTime: '18:30' },
  { id: 'night', label: 'Night', sampleTime: '22:30' },
];

export function ContextPanel({ context, onChange }: ContextPanelProps) {
  function toggleVulnerability(item: Vulnerability) {
    const exists = context.vulnerabilities.includes(item);
    const next = exists
      ? context.vulnerabilities.filter((v) => v !== item)
      : [...context.vulnerabilities, item];
    onChange({ ...context, vulnerabilities: next });
  }

  return (
    <section
      aria-labelledby="household-context-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="household-context-heading" className="text-base font-bold text-slate-900">
          Your Household Context
        </h2>
        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
          User-Provided
        </span>
      </div>
      <p className="mt-1 text-xs text-slate-600">
        Update any setting below — recommendations adapt immediately without resetting your chat.
      </p>

      <div className="mt-4 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <fieldset>
            <legend className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Window Status
            </legend>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={context.windowsOpen}
                onClick={() => onChange({ ...context, windowsOpen: true })}
                className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                  context.windowsOpen
                    ? 'border-sky-800 bg-sky-800 text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                Open
              </button>
              <button
                type="button"
                aria-pressed={!context.windowsOpen}
                onClick={() => onChange({ ...context, windowsOpen: false })}
                className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                  !context.windowsOpen
                    ? 'border-sky-800 bg-sky-800 text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                Closed
              </button>
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Air Purifier
            </legend>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={context.purifierAvailable}
                onClick={() => onChange({ ...context, purifierAvailable: true })}
                className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                  context.purifierAvailable
                    ? 'border-sky-800 bg-sky-800 text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                Available
              </button>
              <button
                type="button"
                aria-pressed={!context.purifierAvailable}
                onClick={() => onChange({ ...context, purifierAvailable: false })}
                className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                  !context.purifierAvailable
                    ? 'border-sky-800 bg-sky-800 text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                Unavailable
              </button>
            </div>
          </fieldset>
        </div>

        <fieldset>
          <legend className="text-xs font-bold uppercase tracking-wide text-slate-700">
            Household Vulnerability
          </legend>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {VULNERABILITY_OPTIONS.map((item) => {
              const checked = context.vulnerabilities.includes(item.id);
              return (
                <label
                  key={item.id}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    checked
                      ? 'border-sky-800 bg-sky-50 text-sky-950'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleVulnerability(item.id)}
                    className="h-4 w-4 accent-sky-800"
                  />
                  <span>{item.label}</span>
                </label>
              );
            })}
            <button
              type="button"
              onClick={() => onChange({ ...context, vulnerabilities: [] })}
              aria-pressed={context.vulnerabilities.length === 0}
              className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                context.vulnerabilities.length === 0
                  ? 'border-slate-700 bg-slate-800 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              None specified
            </button>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-xs font-bold uppercase tracking-wide text-slate-700">
            Indoor Pollution Activity
          </legend>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {ACTIVITY_OPTIONS.map((option) => {
              const selected = context.indoorActivity === option.id;
              return (
                <label
                  key={option.id}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-center text-sm font-semibold transition ${
                    selected
                      ? 'border-sky-800 bg-sky-800 text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="indoor-activity"
                    value={option.id}
                    checked={selected}
                    onChange={() => onChange({ ...context, indoorActivity: option.id })}
                    className="sr-only"
                  />
                  <span>{option.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <fieldset>
            <legend className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Ventilation Need
            </legend>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={context.ventilationNeeded}
                onClick={() => onChange({ ...context, ventilationNeeded: true })}
                className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                  context.ventilationNeeded
                    ? 'border-sky-800 bg-sky-800 text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                Needed
              </button>
              <button
                type="button"
                aria-pressed={!context.ventilationNeeded}
                onClick={() => onChange({ ...context, ventilationNeeded: false })}
                className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                  !context.ventilationNeeded
                    ? 'border-sky-800 bg-sky-800 text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                Not needed
              </button>
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Local Time Window ({context.localTime})
            </legend>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
              {TIME_SLOTS.map((slot) => {
                const active = context.timeOfDay === slot.id;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange({
                        ...context,
                        timeOfDay: slot.id,
                        localTime: slot.sampleTime,
                      })
                    }
                    className={`rounded-lg border px-1.5 py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-sky-800 bg-sky-800 text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    {slot.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </div>
      </div>
    </section>
  );
}
