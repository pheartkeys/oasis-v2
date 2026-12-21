# Trait Pack: Bleisure, Workcation & Corporate Policy (`bleisure_corporate`)

## 1. Activation Sub-Triggers
- `remote_work_calls`, `home_timezone_overlap`, `corporate_policy_cap`, `split_folio_bleisure`, `ea_delegated`, `client_meeting_anchor`.

## 2. Scarcity & Pre-Booking Verification Gates
- **Workspace & Wi-Fi Physics (`@scout` Tier 1):** Verify concrete Wi-Fi Mbps, upload stability, and acoustic desk/room separation (critical when traveling with a partner or children) rather than trusting generic `"Free Wi-Fi"` tags.
- **Timezone Collision Check (`tripGraph`):** Project mandatory work calls in the traveler's *home/team IANA timezone* onto the destination On-Trip timeline so flights, airport transfers, or tours never collide with live meetings.
- **Corporate Policy Compliance:** Enforce cabin class limits, nightly hotel per-diems, and refundable business-leg fare rules before checkout.

## 3. Spatial Axis & Knapsack Priorities
- Bind Y-axis to morning rush-hour door-to-door commute time to the primary meeting/venue pin.
- Pack `TraitPhysicsRow` (Wi-Fi Mbps + dedicated workspace badge) and `DualValuationLedger` (business reimbursable vs. personal extension net-out) on `LOD 2B`.
- For EA-delegated sessions, present tight 3-option decision summaries with calendar buffers and airport lounge access upfront.

## 4. Edge-Case Failure Modes & Recovery Rules
- **Clean Split-Folio Separation:** When extending a work trip into a personal weekend (`bleisure`), isolate business-reimbursable airfare/nights from personal extension nights (or points/timeshare add-ons) inside `TripDock` and exportable CSV receipts so expense audits pass cleanly.
- **Connection Fragility Into Keynotes:** Couple with `hard_anchor_crisis` whenever a client pitch or conference keynote is fixed—never book tight same-day virtual-interline connections.
