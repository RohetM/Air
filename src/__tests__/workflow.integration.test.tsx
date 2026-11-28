import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AirAwareWorkspace } from '@/components/AirAwareWorkspace';

describe('TC-13: Main Recommendation Workflow & Accessibility Integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('updates recommendations dynamically across scenarios, validates manual AQI, and passes axe accessibility checks', async () => {
    const user = userEvent.setup();
    const { container } = render(<AirAwareWorkspace disableInitialFetch />);

    // 1. Load Scenario 1: High Outdoor Pollution (AQI 186, Windows Open, Purifier, Elderly)
    await user.click(screen.getByRole('button', { name: /1\. high outdoor pollution/i }));
    expect(
      screen.getByText(/^close windows temporarily and turn on your air purifier$/i)
    ).toBeInTheDocument();

    // 2. Toggle Cooking indoors -> safety override activates immediately
    await user.click(screen.getByText('Cooking'));
    expect(
      screen.getByText(/^control cooking fumes and run exhaust ventilation$/i)
    ).toBeInTheDocument();

    // 3. Load Scenario 2: Air Improved -> displays Plan Updated delta banner
    await user.click(screen.getByRole('button', { name: /2\. air improved/i }));
    expect(
      screen.getByText(/^open windows now to ventilate and pause your air purifier$/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/plan updated:/i)).toBeInTheDocument();

    // 4. Enter invalid Manual AQI -> accessible role="alert" error displayed
    const manualInput = screen.getByLabelText(/manual \/ demo outdoor aqi/i);
    await user.clear(manualInput);
    await user.type(manualInput, '650');
    expect(screen.getByRole('alert')).toHaveTextContent(/0–500/i);

    // Restore valid AQI before axe scan
    await user.clear(manualInput);
    await user.type(manualInput, '42');

    // 5. Run axe-core automated accessibility scan (0 violations required)
    const axeResults = await axe.run(container);
    expect(axeResults.violations).toEqual([]);
  });

  it('submits assistant prompt with structured context and validates city search input', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          mode: 'genai',
          reply: '**Direct Recommendation:** Use your exterior-vented kitchen range hood right now.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    render(<AirAwareWorkspace disableInitialFetch />);

    // Validate city search input guardrails
    const cityInput = screen.getByLabelText(/city name for outdoor aqi/i);
    await user.clear(cityInput);
    await user.type(cityInput, '!');
    await user.click(screen.getByRole('button', { name: /check live aqi/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/2 and 80 characters/i);

    // Load Scenario 3 and ask the assistant
    await user.click(screen.getByRole('button', { name: /3\. cooking indoors/i }));
    await user.click(
      screen.getByRole('button', { name: /what should i change if someone is cooking\?/i })
    );

    expect(await screen.findByText(/GenAI \(Gemini\)/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Use your exterior-vented kitchen range hood right now\./i)
    ).toBeInTheDocument();
  });
});
