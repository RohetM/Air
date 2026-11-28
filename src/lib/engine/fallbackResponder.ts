import type { AIContextPayload } from './types';

/**
 * Generates a deterministic, context-grounded 5-part response when the GenAI API
 * is unavailable, unconfigured, timed out, or fails safety validation.
 */
export function buildDeterministicChatReply(payload: AIContextPayload): string {
  const { airQuality, householdContext, engineDecision, userQuestion } = payload;
  const q = userQuestion.toLowerCase();

  const aqiSummary =
    airQuality.aqi === null
      ? `outdoor AQI for ${airQuality.locationLabel} is currently unavailable`
      : `outdoor AQI in ${airQuality.locationLabel} is ${airQuality.aqi} (${airQuality.categoryLabel}, US EPA scale)`;

  const vulnList =
    householdContext.vulnerabilities.length > 0
      ? householdContext.vulnerabilities.join(', ')
      : 'no specific sensitivities selected';

  let directAnswer = engineDecision.headline;
  if (q.includes('open') && q.includes('window')) {
    if (
      engineDecision.primaryActionId === 'ventilate_now' ||
      engineDecision.primaryActionId === 'maintain_safe_ventilation'
    ) {
      directAnswer = `Yes — it is suitable to open your windows right now (${engineDecision.headline}).`;
    } else if (engineDecision.primaryActionId === 'control_indoor_source_and_exhaust') {
      directAnswer =
        'Use targeted kitchen/exhaust venting briefly while clearing indoor fumes, rather than leaving all windows wide open.';
    } else {
      directAnswer = `No — avoid keeping windows open right now (${engineDecision.headline}).`;
    }
  } else if (q.includes('purifier') || q.includes('alternative')) {
    directAnswer = householdContext.purifierAvailable
      ? 'You have an air purifier available — keep windows closed during high outdoor pollution and run it in your main occupied room.'
      : 'Without an air purifier, focus on blocking polluted outdoor air entry and preventing indoor dust/smoke buildup.';
  } else if (q.includes('cook')) {
    directAnswer =
      'When someone is cooking, always prioritize stopping excess smoke and running targeted exhaust ventilation rather than sealing fumes inside.';
  }

  const nextAction =
    engineDecision.supportingActions[0] ??
    'Follow the top recommended step on your advisor card and monitor outdoor conditions.';

  const staleWarning = airQuality.isStale
    ? ' Note: the outdoor AQI reading is stale (>90 min old), so refresh before making long ventilation changes.'
    : '';

  const reasoningText = engineDecision.reasoningFactors.slice(0, 3).join('; ');

  return [
    `**Direct Recommendation:** ${directAnswer}`,
    `**Why:** Because ${aqiSummary}, windows are ${householdContext.windowsOpen ? 'open' : 'closed'}, purifier is ${householdContext.purifierAvailable ? 'available' : 'unavailable'}, indoor activity is ${householdContext.indoorActivity}, and household profile shows ${vulnList} (${reasoningText}).`,
    `**Next Action:** ${nextAction}`,
    `**Precaution & Limitation:** ${engineDecision.precautionDisclaimer}${staleWarning}`,
    `**When This Changes:** ${engineDecision.changeCondition}`,
  ].join('\n\n');
}
