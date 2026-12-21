# Trait Pack: Hard Event Buffers, Crisis Triage & Real-Time Audibles (`hard_anchor_crisis`)

## 1. Activation Sub-Triggers
- `cruise_embarkation_anchor`, `wedding_or_keynote_anchor`, `medical_or_exam_anchor`, `emergency_departure_24h`, `active_flight_disruption`, `severe_weather_washout`, `venue_closure_or_pace_slip`.

## 2. Scarcity & Pre-Booking Verification Gates
- **Zero-Miss Buffer Architecture:** Never book same-day tight flights into a cruise embarkation, wedding, keynote, or medical appointment. Require arriving the evening prior (or with backup flights on an independent carrier/alliance) and prohibit unprotected self-transfer ("virtual interline") tickets (`hardEvent_x_connectionFragility` penalty).
- **Emergency Triage (`<24h`):** Bypass exploratory phases; prioritize confirmed immediate seats, door-to-door arrival time, and refundable flexibility.

## 3. Spatial Axis & Knapsack Priorities
- Shift `SaliencePolicyVector` into `crisis_triage` (taper `opportunityProbeRatio` near `0`, boost operational certainty, single-PNR protection, refundability, and proximity).
- Bypass `AttentionGovernor`'s `<=2` ambient Opportunity Pill cap for critical downstream collision alerts; spike disrupted tiles into amber/red hero cards on On-Trip & Advisor Mission Control mosaics.

## 4. Edge-Case Failure Modes & Recovery Rules
- **2 Pre-Solved Audibles (Never Bare Alerts):** Trace downstream `tripGraph` ripples (e.g., *Flight delay -> missed transfer -> late check-in -> dinner collision*) and present exactly 2 verified plans:
  - *Audible A (Continuity):* Fastest schedule recovery (nonstop backup flight / shifted transfer & dinner + staged Tier 2 vendor SMS).
  - *Audible B (Goal-Aligned Pivot):* Moves washed-out outdoor charter to next verified open window + slots nearby indoor alternative matching `TripConstitution`.
- **Hold-Queue & Statutory Claim Staging:** Dispatch `@concierge` Tier 1 hold-queue calling (with warm transfer when a human answers) while staging backup refundable holds. Automatically draft compensation/refund claims when thresholds qualify:
  - *EU261 / UK261:* `>=3h` arrival delay (within airline control) or `<14d` cancellation (`EUR 250 / 400 / 600` distance tiers + duty-of-care meals/hotel).
  - *US DOT:* Automatic cash refund entitlement for cancelled or significantly changed flights (`>=3h` domestic / `>=6h` international) if traveler declines rebooking.
