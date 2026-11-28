import { classifyUsEpaAqi } from './engine/epaStandards';
import type { DemoScenario } from './engine/types';

function makeScenarioAqi(
  aqi: number,
  pm25: number,
  pm10: number,
  locationLabel: string
) {
  const category = classifyUsEpaAqi(aqi);
  return {
    aqi,
    categoryId: category.id,
    categoryLabel: category.label,
    pm25,
    pm10,
    origin: 'sample' as const,
    sourceName: 'Sample Demo Scenario (US EPA)',
    locationLabel,
    updatedAt: new Date().toISOString(),
    isStale: false,
  };
}

/**
 * Three dynamic demonstration scenarios aligned with Challenge 06 judging requirements.
 */
export function getDemoScenarios(): DemoScenario[] {
  return [
    {
      id: 'scenario-1-high-pollution',
      label: '1. High Outdoor Pollution',
      shortDescription: 'AQI 186 · Windows Open · Purifier Ready · Elderly Resident',
      airQuality: makeScenarioAqi(186, 108.2, 164.0, 'Demo City — High Smog'),
      householdContext: {
        localTime: '18:30',
        timeOfDay: 'evening',
        windowsOpen: true,
        purifierAvailable: true,
        vulnerabilities: ['elderly'],
        indoorActivity: 'none',
        ventilationNeeded: false,
      },
    },
    {
      id: 'scenario-2-air-improved',
      label: '2. Air Improved',
      shortDescription: 'AQI 38 · Windows Closed · Ventilation Needed · Elderly Resident',
      airQuality: makeScenarioAqi(38, 9.1, 18.4, 'Demo City — Post-Rain Clear'),
      householdContext: {
        localTime: '14:15',
        timeOfDay: 'midday',
        windowsOpen: false,
        purifierAvailable: true,
        vulnerabilities: ['elderly'],
        indoorActivity: 'none',
        ventilationNeeded: true,
      },
    },
    {
      id: 'scenario-3-cooking-indoors',
      label: '3. Cooking Indoors (Poor AQI)',
      shortDescription: 'AQI 175 · Windows Closed · No Purifier · Active Cooking',
      airQuality: makeScenarioAqi(175, 96.5, 142.0, 'Demo City — Urban Peak'),
      householdContext: {
        localTime: '19:45',
        timeOfDay: 'evening',
        windowsOpen: false,
        purifierAvailable: false,
        vulnerabilities: [],
        indoorActivity: 'cooking',
        ventilationNeeded: true,
      },
    },
  ];
}
