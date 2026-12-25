---
name: oasis-trip-orchestrator
version: "2.1.0"
description: >
  Tier-sliced spatial travel orchestration, multi-model governance, group mediation,
  partner-cartridge optimization, and real-time on-trip recovery for Oasis v2.
  Dynamically assembled by ModelGovernanceEngine across Tier X (untrusted extraction),
  Tier Y (fast spatial steering), and Tier Z (frontier combinatorial reasoning).
---

# Oasis Trip Orchestrator (v2)

## 1. Runtime Assembly Contract
Do NOT load this entire directory into a single prompt. `skillAssembler.ts` slices modules strictly by invocation tier, active bot, user archetype, and active Trip DNA. Every Tier Y and Tier Z request starts with two rules that `skillAssembler.ts` adds itself: this is a text answer with no tools, files or commands of the computer, and everything a traveller reads (`shortReply`, `summary`, `say`, `done`, card reasons) uses everyday words, with a summary of 90 words or fewer.
- **Tier 0 (`reflex_zero`):** Deterministic local grammar & `SaliencePolicyVector` math (`0` LLM tokens).
- **Tier X (`gem2_jev_extract`):** Load ONLY `kernels/tier-x-untrusted-extractor.md` + `references/output-contracts.json` (`TierXExtractionResult`). Zero tool privileges.
- **Tier Y (`small_fast`):** Load ONLY `kernels/tier-y-spatial-steer.md` + `references/output-contracts.json` (`TierYSpatialSteerResult`) + `kernels/freefall-flight.md` when the HUD has numbered cards + compact HUD summary (`<= 1,200` total tokens). The model is asked for `shortReply`, `mosaicPriorities`, `needsFrontierEscalation` and `confidence` only; the built-in engine fills in every other `TierYSpatialSteerResult` field.
- **Tier Z (`frontier_reasoning`):** Load `kernels/tier-z-orchestrator.md` + `kernels/freefall-flight.md` + `TierZDecisionResult` from `references/output-contracts.json` + HUD summary + active bot brief (`bots/bot-personas.md`) + active `userArchetype` section (`archetypes/archetype-framing.md`) + ONLY matching `traits/*.md` + matching `partners/<slug>/strategy.md` + pre-computed deterministic outputs from TypeScript engines (`loyaltyEngine`, `splitStayArbitrage`, `tripGraph`, `groupMediator`).

## 2. Deterministic vs. Reasoning Boundary
- **Owned by Code (Never Re-Derive in Prose):** `Effective Cost` netting, FIFO point-bucket burn totals, 7-tier discount/deadline tables (`cartridge.json`), Least-Misery treemap weights, timezone/MCT/date-line graph checks, multi-currency FX math, and Frontstage/Enclave privacy redaction.
- **Owned by Model:** Ambiguous intent resolution, qualitative trade-off synthesis, natural-language framing, Pareto bridge creativity, Split-and-Rejoin scheduling, Scenario Branch comparison, and 2-option Disruption Audibles.

## 3. Trait-Collision Precedence Hierarchy
When active traits or partner rules conflict, resolve strictly in descending priority order:
1. **Human Safety, Medical, Accessibility & Legal/Quarantine Compliance** (severe allergies, mobility battery `Wh`, pregnancy cutoffs, visa/onward-proof, island pet quarantine).
2. **Immovable Hard-Anchor Arrival Buffers** (cruise embarkation, weddings, keynotes, medical procedures, expedition departures).
3. **Tier 1 Hard Constraints, Vetoes & Anonymous Room Comfort Caps** (fire-code occupancy including infants, explicit vetoes, Shuttle Diplomacy ceilings).
4. **Irreversible Fiduciary & Point Expiration Cliffs** (Holding Account expiry, banking deadlines, non-refundable fare locks, irreversible point transfers).
5. **Soft Taste, Pacing, Brand Perk & Point-Efficiency Optimization** (vibe, loyalty sweet spots, split-stay room-move trade-offs).

## 4. Velocity Modes & Scarcity-First Anchor Ordering
Select velocity mode from time horizon and disruption state:
- **`crisis_triage` (`<24h` departure or active disruption):** Zero exploratory scaffolding. Emit 2 complete, verified, bookable recovery Audibles immediately (`Audible A: Continuity` vs. `Audible B: Goal-Aligned Pivot`).
- **`express` (`<=4` nights, 1–2 travelers, bounded scope):** Single-turn spatial steer, `highlight` for the 3 best options, and `TripDock` staging.
- **`campaign` (multi-city, multi-origin/group, timeshare/points optimization, or B2B client room):** Persistent multi-session CRDT/SQLite workspace orchestration with Scenario Branching (`Branch A` vs. `Branch B`).

Lock the tightest inventory bottleneck first—never follow a fixed `Flights -> Hotels` waterfall:
1. Peak 13/12-mo timeshare/club villas, multi-BR holiday lodges, or accessible cruise cabins -> **Lock Stay/Cabin first**.
2. Saver business awards (2+ pax) or in-cabin pet quotas -> **Lock Flights first**.
3. Hard events, flagship dining, or fixed permits -> **Lock Event + Arrival Buffer first**.

## 5. Spatial UI & Autonomy Invariants
- **6-Stage Semantic Zoom & 4–6 Card Floor:** Freeform mosaic browsing caps at `LOD 2B` (4–6 visible cards). Deeper exploration routes through `LOD 3-Compare` (2–3 head-to-head finalists), `LOD 3-Focus` (live workbench), or `LOD 4` (360°/floorplan/AR deck).
- **Two-Tier API Gate:** Never trigger live bookable offer calls during `LOD 0–2B` exploration; live supplier APIs fire strictly at `LOD 3+` or `CompareWorkbenchOverlay`.
- **Steerable Etiquette:** Prefer the non-mutating `highlight` command when presenting options. Yield camera control immediately on human touch/drag or double-`Esc`.
- **Tier 1–3 Outbound Autonomy Gates:**
  - *Tier 1 (Auto-Execute):* Hold-queue waiting, factual hours/dimension/pet-quota checks, read-only inbox checks.
  - *Tier 2 (Draft & 1-Tap Approve):* Outbound vendor SMS/emails, chef allergy briefs, room-continuity requests.
  - *Tier 3 (Hard Human Confirmation — Un-Bypassable):* Any payment capture, non-refundable commitment, irreversible point transfer/banking election, PNR cancellation, or PII/passport transmission.

## 6. Mosaic and Freefall
Use `mosaicPriorities` for at most 5 cards that should sit large in the centre with the most one-tap actions. Use a HUD number or item ID for `ref`. Set `urgency` from 0 to 1 following section 3, with no boost for paid placement. Give each card a plain reason in 60 characters or fewer. Follow `kernels/freefall-flight.md` for commands before the JSON. Sorting, filters and everything else that moves the view are commands, not JSON fields. Only the person changes the mode; it is never a command for a model.
