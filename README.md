# AirAware Home — Personalized Indoor Air Action Assistant

**Challenge:** PromptWars Challenge 06 — Urban Air Quality Assistant

🌐 **Live Demo:** [https://air-five-theta.vercel.app/](https://air-five-theta.vercel.app/)

AirAware Home transforms outdoor air-quality measurements and your real-time household context into clear, safe, prioritized actions—explaining *why* each recommendation was chosen and adapting immediately as conditions change.

---

## Problem Statement

Urban residents often check an AQI app and see only a raw number (e.g., `AQI 186`), leaving them guessing:
- Should I close my windows right now, or ventilate because the house feels stuffy?
- What if I don't own an air purifier?
- What if someone is cooking indoors while outdoor air is polluted?

Blanket rules like *"always keep windows closed when AQI is high"* are unsafe when indoor smoke or cooking fumes build up inside. AirAware Home solves this with a context-aware, safety-first decision engine backed by plain-language AI explanations.

---

## Key Features

1. **Personalized Air Quality Assessment (US EPA Standard)**
   - Live city AQI lookup via Open-Meteo (no API key required) with PM2.5 / PM10 metrics.
   - Explicit US EPA (`0–500`) category badges paired with semantic icons (never color alone).
   - Clear separation of **Live API**, **Manual Demo**, **Sample Scenario**, and **Unavailable** states, plus automatic **Stale Data (`> 90 min`)** warnings.

2. **Deterministic 7-Step Home Action Advisor**
   - Combines outdoor AQI, window status, air purifier availability, household vulnerabilities (`Children`, `Elderly`, `Respiratory-sensitive`), indoor pollution activity (`None`, `Cooking`, `Smoke`), ventilation need, and time of day.
   - **Indoor Safety Override:** Active indoor `Cooking` or `Smoke` prioritizes source control and targeted exhaust ventilation rather than sealing dangerous indoor pollutants inside.
   - **Dynamic Change Delta:** Explains when and why recommendations flip (e.g., outdoor AQI dropping from `186` to `38`).

3. **Context-Grounded Conversational AI Assistant**
   - Answers follow-up questions using your active household context without re-asking already-provided facts.
   - Strictly grounded via server-side prompt + output validator (no fabricated AQI numbers, no medical diagnoses, explicit acknowledgment that no indoor sensor is connected).
   - **Guaranteed Offline Fallback:** Automatically switches to deterministic 5-part templates if `GEMINI_API_KEY` is omitted or the LLM API is unavailable.

---

## Technology Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript (`strict: true`)
- **Styling:** Tailwind CSS v4 (mobile-first, WCAG-AA accessible contrast & focus indicators)
- **Live AQI Data:** Open-Meteo Geocoding & Air Quality API (`us_aqi`, `pm2_5`, `pm10`)
- **GenAI:** Google Gemini REST API (`gemini-2.5-flash` server-side only) + Deterministic Fallback
- **Testing:** Vitest, React Testing Library, `axe-core`

---

## Architecture Overview

```text
Browser UI (React)
 ├── Pure Decision Engine (src/lib/engine/decisionEngine.ts)  -> Instant <1ms updates
 └── Fetches only on explicit search/refresh/chat submit:
       ├── GET  /api/aqi        -> Input validation + 10-min TTL cache + Open-Meteo
       └── POST /api/assistant  -> Input validation + Gemini API + Output validator + Fallback
```

- **Zero secrets in client code:** `GEMINI_API_KEY` is accessed strictly inside `src/app/api/assistant/route.ts`.
- **Zero database / auth overhead:** Ephemeral client state; no personal data collected or stored.

### Folder map

```
src/
├── app/
│   ├── api/
│   │   ├── aqi/route.ts          # GET  /api/aqi  — geocoding + Open-Meteo + TTL cache
│   │   └── assistant/route.ts    # POST /api/assistant — rate limit, Gemini call, fallback
│   ├── layout.tsx                # Root HTML shell, skip-nav link, metadata
│   └── page.tsx                  # Entry point — renders AirAwareWorkspace
├── components/                   # Presentational React components (UI only)
│   ├── AirAwareWorkspace.tsx     # Root stateful orchestrator
│   ├── AqiSummaryCard.tsx        # Outdoor AQI display + manual input
│   ├── AssistantChat.tsx         # Conversational AI chat panel
│   ├── ContextPanel.tsx          # Household context controls
│   ├── HeaderBar.tsx             # City search + mode toggle + scenario buttons
│   ├── ReasoningPanel.tsx        # Collapsible decision factors display
│   └── RecommendationCard.tsx    # Primary action card + delta banner
└── lib/
    ├── ai/
    │   ├── outputValidator.ts    # Strips HTML, blocks unsafe medical/AQI claims
    │   └── promptBuilder.ts     # System prompt + context JSON for Gemini
    ├── cache/ttlCache.ts        # Bounded in-memory TTL cache
    ├── engine/
    │   ├── decisionEngine.ts    # 7-step deterministic recommendation logic
    │   ├── epaStandards.ts      # US EPA AQI categories + stale-data check
    │   ├── fallbackResponder.ts # Deterministic 5-part chat reply (no API needed)
    │   ├── types.ts             # Shared domain types (framework-agnostic)
    │   └── validation.ts        # Input validators for AQI, city, question, context
    └── scenarios.ts             # Three built-in demo scenarios for judges
```

---

## Setup Instructions

```bash
# 1. Install dependencies
npm install

# 2. Optional: configure environment variables for GenAI chat
cp .env.example .env.local
# Edit .env.local and set GEMINI_API_KEY if you want live Gemini responses.
# (The app works fully out of the box in Deterministic Fallback Mode without any key.)

# 3. Run development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Environment Variables

| Variable | Required? | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Optional | Server-side Google Gemini API key for natural-language assistant responses. Falls back to deterministic templates when unset. |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-2.5-flash`. |

---

## Testing & Verification

```bash
# Run unit, API route fallback, integration, and axe accessibility tests
npm test

# TypeScript strict typecheck
npm run typecheck

# ESLint check
npm run lint

# Production build check
npm run build
```

---

## Live Demo Walkthrough for Judges

1. **Scenario 1 — High Outdoor Pollution:** Click **`1. High Outdoor Pollution`** (`AQI 186`, Windows Open, Purifier Available, Elderly). Observe the recommendation to close windows and run the purifier, then ask the assistant *"Should I open my windows right now?"*.
2. **Scenario 2 — Air Improved:** Click **`2. Air Improved`** (`AQI 38`, Windows Closed, Ventilation Needed). Observe the **`Plan Updated`** delta banner explaining why advice flipped to opening windows and pausing the purifier.
3. **Scenario 3 — Cooking Indoors on a Poor AQI Day:** Click **`3. Cooking Indoors (Poor AQI)`** (`AQI 175`, No Purifier, Cooking). Observe the safety trade-off callout prioritizing kitchen exhaust rather than trapping cooking particulates indoors.

---

## Known Limitations

- **No Indoor Air Sensor:** AirAware Home estimates indoor risk from outdoor AQI and user-reported activities (`cooking`, `smoke`); it never claims to measure exact indoor PM2.5.
- **Informational Only:** Guidance follows U.S. EPA AQI categories (`0–500`) and does not constitute medical advice or diagnosis.
- **External API Dependency:** Live city AQI relies on Open-Meteo availability; if offline, users can immediately use **Manual / Demo** AQI (`0–500`) or the 3 built-in scenarios.
