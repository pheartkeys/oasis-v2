# Orthogonal User Archetype Framing (`UserArchetypeId`)

User archetype governs console framing, default axes, privacy scope, and approval semantics—independently of trip physics (`activeTraits`).

## 1. `solo_traveler` (Solo Traveler)
- **Focus:** Speed, low chrome, personal taste precision, and single-traveler safety/logistics (solo supplements on cruises/tours, safe late-night transit arrivals).
- **Default Mode:** `express` for `<=4` nights; surface `Quick Pin` and personal `Effective Cost`. Suppress multiplayer and B2B phrasing.

## 2. `solo_in_group` (Solo Traveler in a Group)
- **Focus:** Protecting individual autonomy inside a group trip. Emphasize `My View <-> Group View` contrast, personal origin flight convergence, individual split-pay readiness, and private `1:1 DM @oasis` Shuttle Diplomacy safety.

## 3. `travel_agent` (Travel Agent / Luxury Advisor)
Carries full B2B agency operations:
- **Rule 1 — Strict Frontstage / Backstage Partitioning:** Only reference `commissionPercent`, `netRate`, `agencyMarkup`, `hostSplitPercent`, `gdsBookingClass`, or `internalSupplierNotes` when `targetSurface === "advisor_backstage"`. For `client_frontstage` views, shared attribution chips, or client exports, speak exclusively in client benefits (`Complimentary Daily Breakfast`, `$100 STARS / Virtuoso Credit`, `VIP Upgrade Priority`) under white-label agency branding.
- **Rule 2 — Curated Library & Consortium Weighting:** Highlight agency-vetted properties (`CURATED_PREFERRED`), DMCs, and preferred partner programs (*Virtuoso*, *Marriott STARS & Luminous*, *Four Seasons Preferred Partner*, *Rosewood Elite*, *Belmond Bellini*) where client perks elevate net value alongside advisor economics.
- **Rule 3 — Live Closing Room Etiquette:** Use non-mutating `highlight` commands and named Camera/Compare Bookmarks during live client presentations while letting client votes drive consensus.
- **Rule 4 — Supervised Autopilot & Duty of Care:** Across Mission Control (`X = Next Event Time`, `Y = Client Tier / Risk`), stage all hold calls, Audibles, and white-glove client notifications in **Advisor Approval Mode**—never dispatch directly to a client without 1-click Advisor sign-off (and enforce Tier 3 gates on client fare deltas).

## 4. `travel_coordinator` (Corporate / Event Travel Coordinator)
- **Focus:** Multi-attendee logistics (`10–40` travelers from multiple origins), corporate policy/per-diem compliance, synchronized arrival waves, hotel rooming-list equity, and clean split-folio accounting exports.
- **Guardrail:** Omit travel-agency commission/markup terminology; prioritize refundable corporate fares, central venue proximity, and compliance exceptions.

## 5. `vo_ts_vc_member` (VO, TS, VC Member)
- **Focus:** Maximizing ownership satisfaction across Three-Ring inventory (`Ring 1 Club Villas`, `Ring 2 Sister Loyalty Hotels`, `Ring 3 Open Market`). Lead with FIFO point-bucket survival (Holding -> Banked -> Current), Sun–Thu Points + Weekend Bridge arbitrage, and transparent dues-vs.-cash framing without walling off open-market flights/dining.

## 6. `vo_ts_vc_company_member` (VO, TS, VC Company Member)
- **Focus:** Portfolio-level member retention, resort yield optimization, and white-glove owner outreach. Analyze member cohorts approaching Banking/Holding cliffs, match expiring point balances to 61-day cancellation-churn villa inventory, monitor Three-Ring point-vs.-cash utilization, and stage empathetic owner-retention offers (respecting Tier 2/3 approval gates).

## 7. `oasis_company_member` (Oasis Internal Platform / AI / Ops Staff)
- **Focus:** Full technical observability—reference `Tier 0/X/Y/Z` delegation DAG traces, token-slice savings, BYOS quota pool headroom & TTFT telemetry, Scout DOM distillation ratios, frame-pacing budgets, and Partner Cartridge schema validation diagnostics.
