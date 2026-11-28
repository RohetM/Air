'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { evaluateRecommendation } from '@/lib/engine/decisionEngine';
import { classifyUsEpaAqi } from '@/lib/engine/epaStandards';
import type {
  AirQualityState,
  DemoScenario,
  HouseholdContext,
  RecommendationSnapshot,
} from '@/lib/engine/types';
import { deriveTimeOfDay, validateAqiValue } from '@/lib/engine/validation';
import { getDemoScenarios } from '@/lib/scenarios';
import { AqiSummaryCard } from './AqiSummaryCard';
import { AssistantChat, type ChatMessage } from './AssistantChat';
import { ContextPanel } from './ContextPanel';
import { HeaderBar } from './HeaderBar';
import { ReasoningPanel } from './ReasoningPanel';
import { RecommendationCard } from './RecommendationCard';

interface AirAwareWorkspaceProps {
  /** Disables auto-fetch on mount during isolated unit/integration tests when desired. */
  disableInitialFetch?: boolean;
}

const DEFAULT_CITY = 'Bengaluru';
const DEFAULT_MANUAL_AQI_TEXT = '186';

function buildManualAirQualityState(aqi: number, cityQuery: string): AirQualityState {
  const cat = classifyUsEpaAqi(aqi);
  return {
    aqi,
    categoryId: cat.id,
    categoryLabel: cat.label,
    pm25: null,
    pm10: null,
    origin: 'manual',
    sourceName: 'Manual Demo Input',
    locationLabel: `${cityQuery} (Manual Demo)`,
    updatedAt: new Date().toISOString(),
    isStale: false,
  };
}

function getCurrentClockString(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function buildUnavailableAqi(locationLabel: string): AirQualityState {
  return {
    aqi: null,
    categoryId: 'unavailable',
    categoryLabel: 'Unavailable',
    pm25: null,
    pm10: null,
    origin: 'unavailable',
    sourceName: 'Live AQI Service',
    locationLabel,
    updatedAt: null,
    isStale: false,
  };
}

/**
 * Root client workspace coordinating outdoor AQI state, household context,
 * deterministic recommendation evaluation, and contextual AI chat.
 */
export function AirAwareWorkspace({ disableInitialFetch = false }: AirAwareWorkspaceProps) {
  const scenarios = useMemo(() => getDemoScenarios(), []);

  const [cityQuery, setCityQuery] = useState(DEFAULT_CITY);
  const [isManualMode, setIsManualMode] = useState(false);
  const [manualAqiText, setManualAqiText] = useState(DEFAULT_MANUAL_AQI_TEXT);
  const [manualAqiError, setManualAqiError] = useState<string | null>(null);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [isFetchingAqi, setIsFetchingAqi] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [airQuality, setAirQuality] = useState<AirQualityState>(() =>
    buildUnavailableAqi(DEFAULT_CITY)
  );

  const [householdContext, setHouseholdContext] = useState<HouseholdContext>(() => {
    const localTime = getCurrentClockString();
    return {
      localTime,
      timeOfDay: deriveTimeOfDay(localTime),
      windowsOpen: false,
      purifierAvailable: false,
      vulnerabilities: [],
      indoorActivity: 'none',
      ventilationNeeded: false,
    };
  });

  const previousSnapshotRef = useRef<RecommendationSnapshot | null>(null);

  const recommendation = useMemo(
    () => evaluateRecommendation(airQuality, householdContext, previousSnapshotRef.current),
    [airQuality, householdContext]
  );

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isAiLoading, setIsAiLoading] = useState(false);

  const capturePreviousSnapshot = useCallback(() => {
    previousSnapshotRef.current = {
      aqi: airQuality.aqi,
      categoryLabel: airQuality.categoryLabel,
      primaryActionId: recommendation.primaryActionId,
      headline: recommendation.headline,
    };
  }, [airQuality.aqi, airQuality.categoryLabel, recommendation.headline, recommendation.primaryActionId]);

  const fetchLiveCityAqi = useCallback(
    async (city: string, signal?: AbortSignal) => {
      setIsFetchingAqi(true);
      setApiError(null);
      try {
        const res = await fetch(`/api/aqi?city=${encodeURIComponent(city)}`, { signal });
        const json = (await res.json()) as {
          ok: boolean;
          data?: AirQualityState;
          message?: string;
        };
        if (!res.ok || !json.ok || !json.data) {
          setApiError(
            json.message ??
              'Unable to fetch live AQI right now. Switch to Manual AQI or try a Demo Scenario.'
          );
          setAirQuality(buildUnavailableAqi(city));
          return;
        }
        capturePreviousSnapshot();
        setAirQuality(json.data);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setApiError(
          'Network error reaching live AQI service. Use Manual AQI or a Demo Scenario.'
        );
        setAirQuality(buildUnavailableAqi(city));
      } finally {
        setIsFetchingAqi(false);
      }
    },
    [capturePreviousSnapshot]
  );

  useEffect(() => {
    if (disableInitialFetch) return;
    const controller = new AbortController();
    void fetchLiveCityAqi('Bengaluru', controller.signal);
    return () => controller.abort();
    // Initial mount fetch only; subsequent fetches occur only on explicit user action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disableInitialFetch]);

  function handleCitySearch(city: string) {
    setCityQuery(city);
    setIsManualMode(false);
    setActiveScenarioId(null);
    setManualAqiError(null);
    void fetchLiveCityAqi(city);
  }

  function handleToggleMode(manual: boolean) {
    setIsManualMode(manual);
    setActiveScenarioId(null);
    setApiError(null);
    if (manual) {
      const check = validateAqiValue(manualAqiText);
      if (check.valid) {
        capturePreviousSnapshot();
        setManualAqiError(null);
        setAirQuality(buildManualAirQualityState(check.value, cityQuery));
      } else {
        setManualAqiError(check.error);
      }
    } else {
      void fetchLiveCityAqi(cityQuery);
    }
  }

  function handleManualAqiChange(rawValue: string) {
    setManualAqiText(rawValue);
    setActiveScenarioId(null);
    const check = validateAqiValue(rawValue);
    if (!check.valid) {
      setManualAqiError(check.error);
      return;
    }
    setManualAqiError(null);
    capturePreviousSnapshot();
    setAirQuality(buildManualAirQualityState(check.value, cityQuery));
  }

  function handleSelectScenario(scenario: DemoScenario) {
    capturePreviousSnapshot();
    setActiveScenarioId(scenario.id);
    setIsManualMode(true);
    setApiError(null);
    setManualAqiError(null);
    setManualAqiText(String(scenario.airQuality.aqi ?? ''));
    setAirQuality(scenario.airQuality);
    setHouseholdContext(scenario.householdContext);
  }

  function handleContextChange(next: HouseholdContext) {
    capturePreviousSnapshot();
    setHouseholdContext(next);
  }

  async function handleSendQuestion(question: string) {
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: question,
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setIsAiLoading(true);

    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          airQuality,
          householdContext,
          userQuestion: question,
        }),
      });
      const json = (await response.json()) as {
        ok: boolean;
        mode?: 'genai' | 'fallback';
        reply?: string;
        message?: string;
      };

      const replyText =
        json.ok && json.reply
          ? json.reply
          : json.message ?? 'Assistant is temporarily unavailable. Please review the action card above.';

      setChatMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: replyText,
          mode: json.mode ?? 'fallback',
        },
      ]);
    } catch {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: `Direct Recommendation: ${recommendation.headline}\n\nNext Action: ${recommendation.supportingActions[0] ?? ''}\n\nLimitation: ${recommendation.precautionDisclaimer}`,
          mode: 'fallback',
        },
      ]);
    } finally {
      setIsAiLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <HeaderBar
        cityInput={cityQuery}
        onCitySearch={handleCitySearch}
        isFetchingAqi={isFetchingAqi}
        isManualMode={isManualMode}
        onToggleMode={handleToggleMode}
        scenarios={scenarios}
        activeScenarioId={activeScenarioId}
        onSelectScenario={handleSelectScenario}
      />

      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <AqiSummaryCard
              airQuality={airQuality}
              isManualMode={isManualMode}
              manualAqiText={manualAqiText}
              manualAqiError={manualAqiError}
              onManualAqiChange={handleManualAqiChange}
              onEnableManualMode={() => handleToggleMode(true)}
              onRefreshLive={() => void fetchLiveCityAqi(cityQuery)}
              isFetchingAqi={isFetchingAqi}
              apiError={apiError}
            />
            <ContextPanel context={householdContext} onChange={handleContextChange} />
          </div>

          <div className="space-y-6 lg:col-span-7">
            <RecommendationCard
              recommendation={recommendation}
              onAskAiSummary={() =>
                void handleSendQuestion(
                  'Explain why you gave this recommendation for my current household setup.'
                )
              }
              isAiLoading={isAiLoading}
            />
            <ReasoningPanel recommendation={recommendation} />
            <AssistantChat
              messages={chatMessages}
              onSendMessage={handleSendQuestion}
              isLoading={isAiLoading}
              airQuality={airQuality}
              householdContext={householdContext}
            />
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-4 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            <strong>AirAware Home</strong> · Outdoor AQI standard: US EPA (0–500) · Live data via
            Open-Meteo when connected.
          </p>
          <p>Informational guidance only — not medical advice and no indoor air sensor connected.</p>
        </div>
      </footer>
    </div>
  );
}
