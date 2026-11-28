'use client';

import { useState, type FormEvent } from 'react';
import type { AirQualityState, HouseholdContext } from '@/lib/engine/types';
import { validateUserQuestion } from '@/lib/engine/validation';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mode?: 'genai' | 'fallback';
}

interface AssistantChatProps {
  messages: ChatMessage[];
  onSendMessage: (question: string) => Promise<void>;
  isLoading: boolean;
  airQuality: AirQualityState;
  householdContext: HouseholdContext;
}

const QUICK_QUESTIONS = [
  'Should I open my windows right now?',
  "I don't have an air purifier. What alternatives do I have?",
  'What should I change if someone is cooking?',
  'Why did you give this recommendation?',
];

/** Conversational AI assistant panel with quick prompts, context summary, and accessible message log. */
export function AssistantChat({
  messages,
  onSendMessage,
  isLoading,
  airQuality,
  householdContext,
}: AssistantChatProps) {
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submitQuestion(rawQuestion: string) {
    const check = validateUserQuestion(rawQuestion);
    if (!check.valid) {
      setError(check.error);
      return;
    }
    setError(null);
    setInput('');
    await onSendMessage(check.value);
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoading) return;
    await submitQuestion(input);
  }

  return (
    <section
      aria-labelledby="assistant-chat-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="assistant-chat-heading" className="text-base font-bold text-slate-900">
          Conversational AI Assistant
        </h2>
        <span className="text-xs font-medium text-slate-600">
          Context-aware · No repeated questions
        </span>
      </div>

      <p className="mt-1 rounded-md bg-slate-100 px-2.5 py-1.5 text-xs text-slate-700">
        <strong>Active Context:</strong> AQI{' '}
        {airQuality.aqi !== null ? `${airQuality.aqi} (${airQuality.categoryLabel})` : 'Unavailable'}{' '}
        · Windows {householdContext.windowsOpen ? 'Open' : 'Closed'} · Purifier{' '}
        {householdContext.purifierAvailable ? 'Available' : 'Unavailable'} · Activity:{' '}
        {householdContext.indoorActivity}
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={isLoading}
            onClick={() => void submitQuestion(q)}
            className="rounded-full border border-slate-300 bg-slate-50 px-3 py-1 text-left text-xs font-medium text-slate-800 transition hover:border-sky-700 hover:bg-sky-50 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      <div
        role="log"
        aria-live="polite"
        aria-label="Assistant conversation"
        className="mt-4 max-h-80 space-y-3 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3"
      >
        {messages.length === 0 ? (
          <p className="text-xs text-slate-600">
            Ask a follow-up question or pick a prompt above. Responses explain our rule-based
            decision using your live household context.
          </p>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-lg p-3 text-sm ${
                msg.role === 'user'
                  ? 'ml-6 bg-sky-800 text-white'
                  : 'mr-4 border border-slate-200 bg-white text-slate-900'
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wide opacity-80">
                <span>{msg.role === 'user' ? 'You' : 'AirAware Assistant'}</span>
                {msg.role === 'assistant' && msg.mode && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                    {msg.mode === 'genai' ? 'GenAI (Gemini)' : 'Deterministic Fallback'}
                  </span>
                )}
              </div>
              <div className="whitespace-pre-line leading-relaxed">{msg.text}</div>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleFormSubmit} className="mt-3" noValidate>
        <label htmlFor="assistant-question-input" className="block text-xs font-bold text-slate-700">
          Ask about your air quality or home setup
        </label>
        <div className="mt-1.5 flex gap-2">
          <input
            id="assistant-question-input"
            type="text"
            value={input}
            maxLength={500}
            onChange={(e) => {
              setInput(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. Should I open my windows right now?"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'assistant-input-error' : undefined}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={isLoading}
            className="rounded-lg bg-sky-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? 'Sending…' : 'Ask'}
          </button>
        </div>
        {error && (
          <p id="assistant-input-error" role="alert" className="mt-1 text-xs font-semibold text-red-700">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
