import { classifyUsEpaAqi } from './epaStandards';
import type {
  AirQualityState,
  HouseholdContext,
  PrimaryActionId,
  RecommendationOutput,
  RecommendationSnapshot,
  Vulnerability,
} from './types';

// ---------------------------------------------------------------------------
// Decision-engine AQI thresholds (US EPA scale 0–500)
// ---------------------------------------------------------------------------
/** AQI at which the USG (Unhealthy for Sensitive Groups) band begins. */
const AQI_USG_THRESHOLD = 101;
/** Upper bound of the USG band (101–150). */
const AQI_USG_MAX = 150;
/** AQI at which all households face elevated risk (Unhealthy band). */
const AQI_HIGH_THRESHOLD = 151;
/** AQI at which urgency escalates to critical (Very Unhealthy band). */
const AQI_CRITICAL_THRESHOLD = 201;
/** AQI boundary above which the moderate-caution band applies for rush hour or respiratory sensitivity. */
const AQI_MODERATE_CAUTION_THRESHOLD = 75;
/** Minimum absolute AQI change that triggers a "conditions worsened/improved" delta message. */
const AQI_DELTA_SIGNIFICANT = 25;

const NO_INDOOR_SENSOR_DISCLAIMER =
  'Guidance only (not medical advice). AirAware Home does not measure indoor air directly without an indoor sensor.';

const VULNERABILITY_LABELS: Record<Vulnerability, string> = {
  children: 'children',
  elderly: 'elderly residents',
  respiratory: 'respiratory-sensitive household members',
};

function formatVulnerabilityLabels(vulnerabilities: Vulnerability[]): string {
  return vulnerabilities.map((v) => VULNERABILITY_LABELS[v]).join(', ');
}

function buildPurifierAlternativeSteps(isHighPollution: boolean): string[] {
  const steps = [
    'Keep interior and exterior doors tightly closed to limit outdoor smoke and dust infiltration.',
    'Use damp dusting or wet mopping instead of dry sweeping so settled particles are not stirred back into the air.',
    'Avoid indoor particle sources such as candles, incense, aerosol sprays, or frying.',
  ];
  if (isHighPollution) {
    steps.push('Designate one low-draft interior room where household members spend most of their time.');
  }
  return steps;
}

function buildDeltaMessage(
  airQuality: AirQualityState,
  primaryActionId: PrimaryActionId,
  headline: string,
  previous?: RecommendationSnapshot | null
): string | null {
  if (!previous) return null;

  const prevAqi = previous.aqi;
  const nextAqi = airQuality.aqi;

  if (prevAqi !== null && nextAqi !== null) {
    const diff = nextAqi - prevAqi;
    if (diff <= -AQI_DELTA_SIGNIFICANT || (previous.categoryLabel !== airQuality.categoryLabel && diff < 0)) {
      return `Conditions improved: outdoor AQI dropped from ${prevAqi} (${previous.categoryLabel}) to ${nextAqi} (${airQuality.categoryLabel}). Prior outdoor-sealing restrictions have been updated to: "${headline}"`;
    }
    if (diff >= AQI_DELTA_SIGNIFICANT || (previous.categoryLabel !== airQuality.categoryLabel && diff > 0)) {
      return `Conditions worsened: outdoor AQI rose from ${prevAqi} (${previous.categoryLabel}) to ${nextAqi} (${airQuality.categoryLabel}). Action shifted to: "${headline}"`;
    }
  }

  if (previous.primaryActionId !== primaryActionId) {
    return `Recommendation updated based on your latest household change: "${headline}"`;
  }

  return null;
}

function applyStaleAdjustment(
  output: RecommendationOutput,
  airQuality: AirQualityState
): RecommendationOutput {
  if (!airQuality.isStale) return output;

  return {
    ...output,
    confidence: output.confidence === 'high' ? 'medium' : output.confidence,
    reasoningFactors: [
      ...output.reasoningFactors,
      'Outdoor AQI reading is over 90 minutes old (stale data)',
    ],
    precautionDisclaimer: `Data warning: Outdoor AQI reading may be outdated. Refresh live data or verify conditions before opening windows for long periods. ${output.precautionDisclaimer}`,
  };
}

interface RecommendationDraft {
  primaryActionId: PrimaryActionId;
  headline: string;
  urgency: RecommendationOutput['urgency'];
  confidence: RecommendationOutput['confidence'];
  supportingActions: string[];
  reasoningFactors: string[];
  tradeOffNote: string | null;
  changeCondition: string;
  precautionDisclaimer?: string;
}

/**
 * Attaches disclaimer, delta comparison against the prior snapshot, and stale-data warning.
 */
function finalizeRecommendation(
  draft: RecommendationDraft,
  airQuality: AirQualityState,
  previous?: RecommendationSnapshot | null,
  skipStaleAdjustment: boolean = false
): RecommendationOutput {
  const output: RecommendationOutput = {
    primaryActionId: draft.primaryActionId,
    headline: draft.headline,
    urgency: draft.urgency,
    confidence: draft.confidence,
    supportingActions: draft.supportingActions,
    reasoningFactors: draft.reasoningFactors,
    tradeOffNote: draft.tradeOffNote,
    changeCondition: draft.changeCondition,
    precautionDisclaimer: draft.precautionDisclaimer ?? NO_INDOOR_SENSOR_DISCLAIMER,
    deltaFromPrevious: buildDeltaMessage(
      airQuality,
      draft.primaryActionId,
      draft.headline,
      previous
    ),
  };

  return skipStaleAdjustment ? output : applyStaleAdjustment(output, airQuality);
}

function buildSmokeRecommendation(
  airQuality: AirQualityState,
  context: HouseholdContext,
  categoryLabel: string,
  vulnText: string,
  previous?: RecommendationSnapshot | null
): RecommendationOutput {
  const isVulnerable = context.vulnerabilities.length > 0;
  const isOutdoorPoor = airQuality.aqi !== null && airQuality.aqi >= AQI_USG_THRESHOLD;
  const supportingActions = [
    'Extinguish or remove the indoor smoke source immediately (tobacco, incense, burnt food, or charring).',
    'Turn on kitchen/bathroom exhaust fans or open a nearby window briefly to clear visible smoke fast.',
    context.purifierAvailable
      ? 'Once smoke clears, close windows if outdoor air is polluted and run your air purifier on High.'
      : 'Once smoke clears, close windows if outdoor air is polluted and wipe down nearby surfaces with a damp cloth.',
  ];
  if (isVulnerable) {
    supportingActions.push(`Move ${vulnText} to a clean, smoke-free room until odors clear.`);
  }

  return finalizeRecommendation(
    {
      primaryActionId: 'control_indoor_source_and_exhaust',
      headline: 'Stop the smoke source and vent fumes outdoors immediately',
      urgency: 'critical',
      confidence: airQuality.aqi === null ? 'medium' : 'high',
      supportingActions,
      reasoningFactors: [
        'Active indoor smoke creates acute indoor particulate and gas buildup',
        airQuality.aqi === null
          ? 'Outdoor AQI is unavailable, but acute indoor smoke must still be cleared'
          : `Outdoor AQI is ${airQuality.aqi} (${categoryLabel})`,
        ...(isVulnerable ? [`Vulnerable household members present: ${vulnText}`] : []),
      ],
      tradeOffNote: isOutdoorPoor
        ? 'Even though outdoor AQI is elevated, trapping active indoor smoke indoors poses a sharper short-term hazard than brief targeted venting.'
        : 'Outdoor air can safely dilute and clear acute indoor smoke.',
      changeCondition:
        'After the smoke source is stopped and indoor air clears, return to outdoor-AQI-based window guidance.',
    },
    airQuality,
    previous
  );
}

function buildCookingRecommendation(
  airQuality: AirQualityState,
  context: HouseholdContext,
  categoryLabel: string,
  vulnText: string,
  previous?: RecommendationSnapshot | null
): RecommendationOutput {
  const isVulnerable = context.vulnerabilities.length > 0;
  const isOutdoorPoor = airQuality.aqi !== null && airQuality.aqi >= AQI_USG_THRESHOLD;

  return finalizeRecommendation(
    {
      primaryActionId: 'control_indoor_source_and_exhaust',
      headline: 'Control cooking fumes and run exhaust ventilation',
      urgency: 'high',
      confidence: airQuality.aqi === null ? 'medium' : 'high',
      supportingActions: [
        'Turn on your kitchen range hood or exhaust fan vented to the outside while cooking.',
        'Cover pots with lids, use lower heat, and avoid high-smoke frying to cut indoor PM2.5.',
        context.windowsOpen
          ? 'Keep a nearby kitchen window cracked until cooking steam/fumes clear, then reassess.'
          : 'If you have no mechanical exhaust fan, crack a kitchen window briefly during active cooking and close it right after.',
        context.purifierAvailable
          ? 'Run your air purifier in an adjacent living area (away from direct cooking grease) during and for 30 minutes after cooking.'
          : 'Keep interior doors to bedrooms closed while cooking so fumes stay localized to the kitchen.',
      ],
      reasoningFactors: [
        'Active cooking generates concentrated indoor PM2.5 and combustion gases',
        airQuality.aqi === null
          ? 'Outdoor AQI unavailable — indoor cooking exhaust still takes priority'
          : `Outdoor AQI is ${airQuality.aqi} (${categoryLabel})`,
        context.purifierAvailable
          ? 'Air purifier is available for adjacent room filtration'
          : 'No air purifier available — source control and targeted exhaust are essential',
        ...(isVulnerable ? [`Heightened care for ${vulnText}`] : []),
      ],
      tradeOffNote: isOutdoorPoor
        ? 'Trade-off: Do not keep every window and vent sealed during cooking. Brief targeted exhaust clears concentrated indoor fumes even when outdoor AQI is poor.'
        : 'Outdoor air quality supports safe kitchen exhaust and cross-ventilation while cooking.',
      changeCondition:
        'Once cooking finishes and lingering fumes clear, re-evaluate window status based on outdoor AQI.',
    },
    airQuality,
    previous
  );
}

function buildMissingDataRecommendation(
  airQuality: AirQualityState,
  context: HouseholdContext,
  vulnText: string,
  previous?: RecommendationSnapshot | null
): RecommendationOutput {
  const isVulnerable = context.vulnerabilities.length > 0;
  const headline = context.windowsOpen
    ? 'Verify local outdoor AQI before leaving windows wide open'
    : 'Keep windows conservatively closed until outdoor AQI is verified';

  return finalizeRecommendation(
    {
      primaryActionId: 'precautionary_missing_data',
      headline,
      urgency: isVulnerable ? 'moderate' : 'low',
      confidence: 'low',
      supportingActions: [
        'Retry fetching live AQI or enter a Manual AQI reading from a trusted local monitor.',
        ...(context.purifierAvailable
          ? ['If outdoor air looks hazy or smells smoky, close windows and run your air purifier.']
          : ['Avoid burning candles/incense indoors while outdoor air status is unconfirmed.']),
        ...(isVulnerable
          ? [`Limit prolonged open-window exposure for ${vulnText} until air quality is confirmed Good.`]
          : []),
      ],
      reasoningFactors: [
        'Outdoor AQI measurement is currently missing or unavailable',
        `Windows are currently ${context.windowsOpen ? 'open' : 'closed'}`,
        ...(isVulnerable ? [`Vulnerable household members present: ${vulnText}`] : []),
      ],
      tradeOffNote:
        'Without a current outdoor AQI reading, the assistant cannot verify whether outdoor air is cleaner than indoor air.',
      changeCondition: 'Updates immediately once a valid live or manual outdoor AQI (0–500) is provided.',
      precautionDisclaimer: `Low confidence due to missing outdoor data. ${NO_INDOOR_SENSOR_DISCLAIMER}`,
    },
    airQuality,
    previous,
    true
  );
}

function buildHighRiskRecommendation(
  airQuality: AirQualityState,
  aqi: number,
  context: HouseholdContext,
  categoryLabel: string,
  vulnText: string,
  previous?: RecommendationSnapshot | null
): RecommendationOutput {
  const isVulnerable = context.vulnerabilities.length > 0;
  const urgency: RecommendationOutput['urgency'] =
    aqi >= AQI_CRITICAL_THRESHOLD ? 'critical' : 'high';

  if (context.windowsOpen) {
    const headline = context.purifierAvailable
      ? 'Close windows temporarily and turn on your air purifier'
      : 'Close windows temporarily to limit polluted outdoor air';

    const supportingActions = context.purifierAvailable
      ? [
          'Close exterior windows now to reduce incoming outdoor particulate pollution.',
          'Run your air purifier on Medium or High inside your main occupied room.',
          ...(isVulnerable
            ? [`Keep ${vulnText} indoors in the filtered room and skip strenuous outdoor activity.`]
            : ['Check outdoor AQI again in 1–2 hours for a cleaner ventilation window.']),
        ]
      : [
          'Close exterior windows now to block incoming outdoor air pollution.',
          ...buildPurifierAlternativeSteps(true),
        ];

    return finalizeRecommendation(
      {
        primaryActionId: 'close_windows',
        headline,
        urgency,
        confidence: 'high',
        supportingActions,
        reasoningFactors: [
          `Outdoor AQI is ${aqi} (${categoryLabel})`,
          'Windows are currently open, allowing outdoor pollutants indoors',
          context.purifierAvailable
            ? 'Air purifier is available to clean indoor room air'
            : 'No air purifier available — limiting entry and indoor dust buildup',
          ...(isVulnerable ? [`Protective threshold triggered for ${vulnText}`] : []),
        ],
        tradeOffNote: context.ventilationNeeded
          ? 'Opening windows for fresh air right now would bring elevated outdoor pollution indoors. Wait for AQI to improve before airing out.'
          : null,
        changeCondition: isVulnerable
          ? 'Re-open for ventilation once outdoor AQI drops below 100 (ideally <= 50).'
          : 'Re-open for ventilation once outdoor AQI drops to Moderate/Good (<= 100).',
      },
      airQuality,
      previous
    );
  }

  if (context.purifierAvailable) {
    const headline = context.ventilationNeeded
      ? 'Keep windows closed, run your purifier, and defer ventilation'
      : 'Keep windows closed and run your air purifier';

    return finalizeRecommendation(
      {
        primaryActionId: 'run_purifier',
        headline,
        urgency,
        confidence: 'high',
        supportingActions: [
          'Keep exterior windows closed to maintain an indoor clean-air barrier.',
          'Run your air purifier continuously on Medium/Auto in the room you occupy most.',
          ...(context.ventilationNeeded
            ? [
                'Wait to open windows until outdoor AQI drops below 100; use an interior fan for air circulation without pulling outside air in.',
              ]
            : []),
          ...(isVulnerable
            ? [`Avoid unnecessary outdoor trips for ${vulnText} while AQI remains ${categoryLabel}.`]
            : []),
        ],
        reasoningFactors: [
          `Outdoor AQI is ${aqi} (${categoryLabel})`,
          'Windows are already closed, limiting outdoor pollutant intrusion',
          'Air purifier is available for active indoor filtration',
          ...(context.ventilationNeeded
            ? ['Fresh-air need noted, but outdoor air is currently unsafe for full ventilation']
            : []),
          ...(isVulnerable ? [`Protective threshold active for ${vulnText}`] : []),
        ],
        tradeOffNote: context.ventilationNeeded
          ? 'Trade-off: Although the room may feel stuffy, opening windows at this AQI level increases particulate exposure. Defer ventilation until AQI drops.'
          : null,
        changeCondition:
          'Open windows to refresh indoor air once outdoor AQI falls below 100 (or below 50 for maximum sensitivity protection).',
      },
      airQuality,
      previous
    );
  }

  const headline = context.ventilationNeeded
    ? 'Defer wide window ventilation and protect indoor air without a purifier'
    : 'Keep windows closed and minimize indoor particle buildup';

  return finalizeRecommendation(
    {
      primaryActionId: 'defer_ventilation_and_protect',
      headline,
      urgency,
      confidence: 'high',
      supportingActions: [
        ...(context.ventilationNeeded
          ? [
              'Delay full open-window ventilation until outdoor AQI drops below 100; use an indoor ceiling or table fan for comfort.',
              ...(aqi <= AQI_USG_MAX
                ? [
                    'If indoor air feels uncomfortably stale, briefly air out for 5–10 minutes only, then re-close windows.',
                  ]
                : []),
            ]
          : ['Keep windows closed while outdoor AQI remains elevated.']),
        ...buildPurifierAlternativeSteps(true),
      ],
      reasoningFactors: [
        `Outdoor AQI is ${aqi} (${categoryLabel})`,
        'Windows are closed and no air purifier is available',
        ...(context.ventilationNeeded ? ['Ventilation need conflicts with elevated outdoor pollution'] : []),
        ...(isVulnerable ? [`Elevated precaution for ${vulnText}`] : []),
      ],
      tradeOffNote: context.ventilationNeeded
        ? 'Trade-off: Without a purifier, opening windows brings unfiltered outdoor pollution indoors, so short-term comfort is balanced by keeping windows closed until cleaner air arrives.'
        : null,
      changeCondition:
        'Ventilate normally once outdoor AQI improves to Good (0–50) or Moderate (<= 100).',
    },
    airQuality,
    previous
  );
}

function buildCautionRecommendation(
  airQuality: AirQualityState,
  aqi: number,
  context: HouseholdContext,
  categoryLabel: string,
  vulnText: string,
  isRushHour: boolean,
  previous?: RecommendationSnapshot | null
): RecommendationOutput {
  const isVulnerable = context.vulnerabilities.length > 0;
  const headline = context.windowsOpen
    ? 'Limit prolonged open-window ventilation and monitor air quality'
    : context.ventilationNeeded
      ? 'Use brief, off-peak ventilation (10–15 min) rather than all-day open windows'
      : 'Keep windows mostly closed and reassess later';

  return finalizeRecommendation(
    {
      primaryActionId: context.ventilationNeeded ? 'ventilate_now' : 'defer_ventilation_and_protect',
      headline,
      urgency: 'moderate',
      confidence: 'high',
      supportingActions: [
        context.ventilationNeeded
          ? 'If you need fresh air, open windows briefly for 10–15 minutes, then close them.'
          : 'Keep windows closed during peak traffic hours (morning and evening rush).',
        context.purifierAvailable
          ? 'Run your air purifier on Low/Auto after closing windows.'
          : 'Avoid indoor aerosol sprays, candles, or dry sweeping.',
        ...(isVulnerable
          ? [`Watch for mild cough or irritation in ${vulnText} and close windows if discomfort appears.`]
          : ['Re-check outdoor AQI in 1–2 hours to see if conditions drop into the Good (0–50) range.']),
      ],
      reasoningFactors: [
        `Outdoor AQI is ${aqi} (${categoryLabel})`,
        isRushHour
          ? `Current time (${context.localTime}, ${context.timeOfDay}) falls in typical peak traffic hours`
          : `Time of day is ${context.timeOfDay}`,
        ...(isVulnerable ? [`Sensitivity considered for ${vulnText}`] : []),
      ],
      tradeOffNote:
        'Borderline air quality allows brief fresh-air exchange, but all-day open windows can gradually raise indoor dust and traffic particles.',
      changeCondition:
        'Full ventilation is safe if AQI improves to Good (0–50); seal windows if AQI climbs above 150 (or 100 with sensitivities).',
    },
    airQuality,
    previous
  );
}

function buildFavorableRecommendation(
  airQuality: AirQualityState,
  aqi: number,
  context: HouseholdContext,
  categoryLabel: string,
  vulnText: string,
  previous?: RecommendationSnapshot | null
): RecommendationOutput {
  const isVulnerable = context.vulnerabilities.length > 0;

  if (!context.windowsOpen && context.ventilationNeeded) {
    const headline = context.purifierAvailable
      ? 'Open windows now to ventilate and pause your air purifier'
      : 'Open windows now to refresh indoor air';

    return finalizeRecommendation(
      {
        primaryActionId: 'ventilate_now',
        headline,
        urgency: 'low',
        confidence: 'high',
        supportingActions: [
          'Open windows on opposite sides if possible for 15–30 minutes of natural cross-ventilation.',
          ...(context.purifierAvailable
            ? ['Pause your air purifier while windows are open to avoid wasting filter capacity on outdoor airflow.']
            : []),
          ...(context.timeOfDay === 'night'
            ? ['Consider comfort, temperature, and home security if leaving windows open overnight.']
            : ['Re-check AQI later in the day, especially before evening traffic hours.']),
        ],
        reasoningFactors: [
          `Outdoor AQI is ${aqi} (${categoryLabel}), which is suitable for natural ventilation`,
          'Windows are currently closed and fresh-air ventilation is needed',
          ...(isVulnerable ? [`Safe ventilation window confirmed for ${vulnText}`] : []),
        ],
        tradeOffNote: null,
        changeCondition: isVulnerable
          ? 'Close windows if outdoor AQI rises above 100 or if cooking/smoke begins indoors.'
          : 'Close windows if outdoor AQI rises above 150 or if outdoor smoke/dust becomes noticeable.',
      },
      airQuality,
      previous
    );
  }

  const headline = context.windowsOpen
    ? 'Keep windows open; outdoor air is suitable right now'
    : 'Outdoor air is suitable — open windows whenever fresh air is needed';

  return finalizeRecommendation(
    {
      primaryActionId: 'maintain_safe_ventilation',
      headline,
      urgency: 'low',
      confidence: 'high',
      supportingActions: [
        context.windowsOpen
          ? 'Continue normal natural ventilation while outdoor AQI remains favorable.'
          : 'You can safely open windows for 15–30 minutes whenever indoor air feels stale.',
        ...(context.purifierAvailable && context.windowsOpen
          ? ['Keep your air purifier paused or on standby while windows remain open.']
          : []),
        'Reassess conditions before peak traffic hours or if anyone starts cooking.',
      ],
      reasoningFactors: [
        `Outdoor AQI is ${aqi} (${categoryLabel})`,
        `Windows are currently ${context.windowsOpen ? 'open' : 'closed'}`,
        ...(isVulnerable ? [`Conditions are currently favorable for ${vulnText}`] : []),
      ],
      tradeOffNote: null,
      changeCondition: isVulnerable
        ? 'Close windows and switch to indoor filtration if outdoor AQI rises above 100.'
        : 'Close windows if outdoor AQI rises above 150.',
    },
    airQuality,
    previous
  );
}

/**
 * 7-step deterministic household indoor air-quality decision engine.
 * Safety rule: active indoor smoke or cooking always overrides blanket window-closing
 * so acute indoor pollutants are never trapped inside.
 */
export function evaluateRecommendation(
  airQuality: AirQualityState,
  context: HouseholdContext,
  previous?: RecommendationSnapshot | null
): RecommendationOutput {
  const category = classifyUsEpaAqi(airQuality.aqi);
  const isVulnerable = context.vulnerabilities.length > 0;
  const vulnText = formatVulnerabilityLabels(context.vulnerabilities);
  const isRushHour = context.timeOfDay === 'morning' || context.timeOfDay === 'evening';

  if (context.indoorActivity === 'smoke') {
    return buildSmokeRecommendation(airQuality, context, category.label, vulnText, previous);
  }

  if (context.indoorActivity === 'cooking') {
    return buildCookingRecommendation(airQuality, context, category.label, vulnText, previous);
  }

  if (airQuality.aqi === null || category.id === 'unavailable') {
    return buildMissingDataRecommendation(airQuality, context, vulnText, previous);
  }

  const aqi = airQuality.aqi;
  const isHighOutdoorRisk =
    aqi >= AQI_HIGH_THRESHOLD || (aqi >= AQI_USG_THRESHOLD && isVulnerable);
  if (isHighOutdoorRisk) {
    return buildHighRiskRecommendation(airQuality, aqi, context, category.label, vulnText, previous);
  }

  const isModerateCaution =
    (aqi >= AQI_USG_THRESHOLD && !isVulnerable) ||
    (aqi > AQI_MODERATE_CAUTION_THRESHOLD &&
      (context.vulnerabilities.includes('respiratory') || isRushHour));
  if (isModerateCaution) {
    return buildCautionRecommendation(
      airQuality,
      aqi,
      context,
      category.label,
      vulnText,
      isRushHour,
      previous
    );
  }

  return buildFavorableRecommendation(airQuality, aqi, context, category.label, vulnText, previous);
}
