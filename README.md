# Oasis v2 — Spatial Travel Orchestration OS (Layers 1–11)

Oasis v2 is a local-first, multiplayer, multi-vertical spatial travel orchestration platform built as a TypeScript + React 19 + Vite + Tailwind CSS v4 + Electron NPM workspace monorepo.

It unifies a **60–120fps counter-scaled micro-quantile treemap canvas** (`624+` multi-vertical items across `3` Inventory Rings), **cryptographically isolated 4-scope `Yjs` CRDT rooms**, a **4-Stage Model Governance Engine (`Tier 0 / X / Y / Z`)**, **zero-knowledge encrypted Vault & auth**, **live vector maps / Stripe escrow / Duffel v2 / Connectors Hub**, **hybrid local ↔ cloud computer fleet**, **commercial-safe hands-free voice + eye + focus control**, **Gmail/Outlook/Calendar/SIP digital life sync**, **Sponsored Cards Marketplace + 4 executable Partner Cartridges**, **all 7 Archetype Consoles**, and a **120-second `Cmd+Shift+D` Narrative Showcase Director Mode**.

---

## Monorepo Architecture

```text
oasis-v2/
├── packages/shared/              # Isomorphic core (zero node:fs / Electron imports)
│   ├── src/types/                # TripDnaV2, MosaicItem, FrontstageSafe<T>, BackstageOnly<T>, OpaquePaymentToken
│   ├── src/spatial/              # 624+ catalogSeed, Float32Array columnar worker, 6×6 micro-quantile treemap, 6-stage LOD, widgetKnapsack
│   ├── src/core/                 # Reversible Priority CommandBus (Human > Voice > AI/MCP > Reflow, per-trip Cmd+Z/Shift+Z)
│   ├── src/archetypes/           # 7 standardized UserArchetypeId registry & permissions
│   ├── src/crdt/                 # 4-scope Multi-Doc Yjs (publicRoomDoc, advisorBackstageDoc, pairwiseDmDocs, localEnclave)
│   ├── src/governance/           # ModelGovernanceEngine (Select->Configure->Allocate->Delegate), skillAssembler, untrustedSandbox
│   ├── src/mcp/                  # Single declarative 31-tool MCP catalog & permission/Tier-3 dispatcher
│   ├── src/intelligence/         # Two-speed Salience Compiler, MMR balancer, Attention Governor, 3×3 halo search, dedup, elimination
│   ├── src/auth/                 # Auth tokens, invite links, PBKDF2/HMAC Web Crypto helpers & passkey support
│   ├── src/vault/                # Zero-knowledge encrypted Vault (logins, PCI-tokenized cards, gift cards, loyalty)
│   ├── src/reality/              # Live weather/flight/FX/Places telemetry feeds, MapLibre dark style config, Stripe manual-capture escrow
│   ├── src/connectors/           # External MCP adapter, AwardWallet importer, plugins/bots/memberships registry
│   ├── src/computer/             # Hybrid local_machine ↔ cloud_computer execution router
│   ├── src/handsfree/            # MediaPipe + kkrausse/gaze-m69 engine, EyeTrax bridge, Kalman/EMA smoother, Opensky Alt+N, FreeFall 4 modes
│   ├── src/digitalLife/          # Tier X Gmail/Outlook inbox sync, Two-Way Calendar, Twilio/LiveKit SIP telecom, Memories journal engine
│   ├── src/marketplace/          # Sponsored cards engine, density-cap governor, sweepstakes rules, sanitized intake
│   ├── src/consent/              # Layer 11 OptInConsentManager (7 categories, default-false opt-ins, frozen audit log)
│   ├── src/onboarding/           # Layer 11 OnboardingTourEngine (4-step Setup Wizard + 7-milestone gesture tour state)
│   └── src/domain/               # TripGraph, FX/IOU, Escrow, Duffel v2, 4 Partner Cartridges + stacker, Mediator, On-Trip, Advisor Pro, 7 Consoles
├── apps/web-pwa/                 # React 19 + Vite + Tailwind v4 Spatial Canvas, 4-Pod HUD, OmniComposer, 7 Consoles, Offline PWA & Director Mode
├── apps/desktop-electron/        # Electron shell, built-in node:sqlite v10 WAL store, BYOS 0700 CLI harness, obk1 vault, Scout Workbot, MCP stdio/HTTP-SSE
├── apps/companion-relay/         # Self-hostable E2EE + TURN-ready WebSocket/CRDT WAN relay, QR pairing & consent-gated lid-closed Web Push
├── apps/cloud-worker/            # 24/7 containerized Playwright worker (SSRF/PAN/payment-guarded; excluded from Oasis.app)
├── skills/oasis-trip-orchestrator/ # 25-file v2 skill tree, Draft 2020-12 JSON schemas & 4 executable partner cartridges
├── tests/                        # 43 Vitest architecture/unit/integration suites (142 tests) + Playwright E2E suite
└── docs/audits/                  # Whole-repo /ponytail-audit reports (oasis-v2-audit.md, oasis-v2-layers7-11-audit.md)
```

**Hard Architecture Guardrail:** Every handwritten `.ts`/`.tsx` source file across `packages/`, `apps/`, and `tests/` (outside static `catalogSeed.ts`) is strictly `<= 400` lines, enforced by `tests/architecture/moduleSizeGate.test.ts`.

---

## Core Capabilities (Layers 1–11)

### User Auth, Trip Invites & Zero-Knowledge Encrypted Vault
- **Auth & Scoped Invites:** Password hashing via Web Crypto PBKDF2 (`100,000` iterations), optional browser passkeys (`tryBrowserPasskeyGet`), revocable `auth_sessions`, and role-scoped `workspace_invites` (`Organizer` / `Editor` / `Viewer`) parsed directly from `oasis://` deep links or browser URLs.
- **Zero-Knowledge Encrypted Vault:** Client-side encrypted envelopes stored in SQLite `vault_items_encrypted` covering 4 categories:
  - **Logins** (masked credentials with zero plaintext logging)
  - **PCI-Tokenized Cards** (rejects raw 13–19 digit PANs, CVV/CVC/CID keys; mints branded `tok_oasis_*` `OpaquePaymentToken` handles)
  - **Gift Cards** (balances & effective-cost adjustments)
  - **Loyalty Programs** (member IDs, elite tiers, transferable point balances)

### Live Reality Engine & Connectors Hub
- **Vector Maps & Offline Fallback:** `maplibre-gl` + `pmtiles` dark vector basemap (`MapLibreCanvas.tsx`) with automatic WebGL2/offline-safe fallback to `OnTripVectorMap.tsx` SVG routes.
- **Live Feeds & Checkout:** Open-Meteo weather, flight status, FX, and Places telemetry adapters (`liveTelemetryFeeds.ts`); **Stripe Manual-Capture Escrow** (`stripe_escrow_intents` with `tok_oasis_*` tokens); **Full Duffel v2** flight/stay adapter (`duffelAdapter.ts`).
- **Connectors Hub (`connectors_config`):** Unified management for **External MCP** servers, **Custom Bots**, **AwardWallet** balance imports, and **Memberships** / plugins.
- **Hybrid Local ↔ Cloud Computer Fleet:** `ComputerExecutionRouter` routes tasks between `local_machine` and `cloud_computer` nodes (`computer_nodes`), backed by the standalone `apps/cloud-worker/` service enforcing strict SSRF/RFC1918/IPv6-mapped host blocking, unsafe scheme rejection, admin/payment-mutation guards, and output credential/PAN scrubbing.

### Hands-Free Multimodal Control & Digital Life
- **Local Privacy-First Gaze Tracking:** `@mediapipe/tasks-vision` + commercial-safe **`kkrausse/gaze-m69`** loaded dynamically on demand (never bundled into `Oasis.app`; `assertCommercialSafeGazeModel()` blocks `/m68/i` and `/gaze-nc/i`; zero webcam frame upload), paired with Kalman/EMA smoothing, saccade-safe dwell stabilization, and an optional **`EyeTrax`** local WebSocket sidecar (`ws://127.0.0.1:8765`).
- **`Opensky` `Alt+N` Numbered Overlays:** Voice- and keyboard-addressable numbered targets across cards, HUD buttons, and controls with explicit confirmation gates on mutating/sensitive targets.
- **`FreeFall` 4 Operating Modes:** `dry_run` (ghost diffs only), `background`, `guide` (visual highlights), and `drive` (agent execution subject to Tier-3 human gates).
- **Digital Life & Telecom Sync:** Gmail/Outlook **Tier X** sanitized inbox sync (`inboxSyncAdapter.ts`), **Two-Way Calendar** sync (`calendarTwoWaySync.ts`), **Twilio / LiveKit SIP** telecom adapter with automated-caller consent preamble (`liveTelecomAdapter.ts`), and post-trip **`Memories`** journal mode (`MemoriesJournalView.tsx`, `trip_memories_journals`).

### Sponsored Cards Marketplace & 4 Executable Partner Cartridges
All 4 partner cartridges under `skills/oasis-trip-orchestrator/partners/` validate strictly against Draft 2020-12 `partner-cartridge-schema.json`:
- **`partner:mvc_abound`** — Marriott Vacation Club Abound (`7` tiers, Developer-Qualifying enforcement, FIFO burn order, `$0.8148/pt` baseline, Bonvoy dilution warnings, Sun–Thu split-stay arbitrage)
- **`partner:hgv_max`** — Hilton Grand Vacations — HGV Max
- **`partner:amex_fhr_chase_edit`** — Amex FHR / Chase The Edit
- **`partner:virtuoso_stars`** — Virtuoso, Marriott STARS & Luminous / Preferred Partner
- **Non-Double-Counting Multi-Cartridge Stacking (`cartridgeStacker.ts`):** Resolves overlapping exclusive slots (`breakfast_for_two`, `property_experience_credit`, `late_checkout`, `room_upgrade`, `resort_fee_waiver`) without double counting and records superseded perks transparently.
- **Enterprise Cartridge Studio (`CartridgeStudioPanel.tsx`):** Clone, edit, live schema-validate, simulate cohort retention/breakage impact, and persist custom overlays to `custom_partner_cartridges`.
- **Marketplace Integrity Rules:** Explicit disclosure labels (`Partner Deal`, `Sweepstakes`, `P2P Offer`, `Local Business`, `Sponsored`), Zero-Tool `Tier X` intake sanitization, viewport density caps (`enforceCommercialViewportDensityCap()`), and mandatory no-purchase-necessary disclosures for sweepstakes.

### Public Landing, Legal, Opt-In Consent Center & Interactive Onboarding (Layer 11)
- **Verified Core & Persistence (on disk):**
  - `OptInConsentManager` (`packages/shared/src/consent/optInConsentStore.ts`, policy version `2026.12`) covering `7` consent categories (`localTelemetryDiagnostics`, `proactiveLidClosedPush`, `sponsoredOffersAndAds`, `sweepstakesEligibility`, `promotionalPartnerEmails` default `false`, `handsFreeGazeAndMic` default `false`, `telecomAutoCallerConsent`) with `revokeAllOptional()` and immutable frozen audit records.
  - `OnboardingTourEngine` (`packages/shared/src/onboarding/onboardingTourEngine.ts`) defining the **4-Step Setup Wizard** and **7-Milestone Interactive In-Canvas Gesture Tour** (`pan_4d_plane`, `zoom_lod2b_floor`, `inspect_and_return`, `hold_5way_compass`, `steer_omnicomposer`, `explore_4pod_hud`, `handsfree_peek`).
  - SQLite `v10` tables `user_consent_audit` (append-only `INSERT`) and `onboarding_state`, Electron IPC (`oasis:consent:*`, `oasis:onboarding:*`), and consent-gated `PushNotificationService` in `apps/companion-relay/`.
- **Planned / Companion Web Route Surface:** `/?view=landing`, `/privacy`, `/terms`, `/consent`, `/partner`, `/app`, plus the 4-Step Setup Wizard and 7-Milestone Interactive Tour UI overlays (not yet wired in `apps/web-pwa/src/` at audit snapshot `a65dbc5`; tracked in [docs/audits/oasis-v2-layers7-11-audit.md](docs/audits/oasis-v2-layers7-11-audit.md)).

---

## Quickstart & Verification

```bash
npm install
npm run dev          # Launch Vite web/PWA workspace on http://localhost:5173
npm run build        # Typecheck (tsc --noEmit) + Vite production build (dist/)
npm test             # Run all 43 Vitest architecture, unit & integration suites (142 tests)
npm run test:e2e     # Run Playwright E2E (Desktop Web, Mobile <768px PWA & Electron Desktop)
```

---

## macOS `Oasis.app` & `.dmg` Packaging

Oasis Desktop uses built-in **`node:sqlite` (`DatabaseSync` + WAL mode, `PRAGMA user_version = 10`)** under `app.getPath('userData')/oasis-v2.sqlite` and bundles all `25` files of `skills/oasis-trip-orchestrator/` into `extraResources`. `apps/cloud-worker/` and `node_modules/` are explicitly excluded from the desktop bundle (`electron-builder.yml`).

```bash
npm run pack:mac     # Build unpacked macOS bundle at release/mac-arm64/Oasis.app
npm run dist:mac     # Build ad-hoc-safe distributable .dmg & .zip in release/
```

---

## Cloud Relay & Cloud Worker

Run the self-hostable E2EE + TURN-ready WebSocket/CRDT relay for WAN sync, QR mobile pairing (`oasis://pair?relay=...&token=...`), and consent-gated lid-closed Web Push:

```bash
npm run start:relay
```

Run the standalone 24/7 containerized Playwright cloud worker (never shipped inside `Oasis.app`):

```bash
npm run start --workspace=@oasis/cloud-worker
```

- Without an external relay URL, Oasis falls back to multi-tab `BroadcastChannel` + Electron's embedded LAN WebSocket relay (`127.0.0.1:3848`).
- Mobile On-Trip mode includes one-handed **`Now-Locked`** segment stepping and **`offlineVault.ts`** IndexedDB/OPFS caching of scannable SVG QR passes, taxi cards, allergy cards, and queued `Yjs` updates reconciled on reconnect.

---

## BYOS `0700` Multi-Model CLI Linking & 4-Stage Model Governance

Oasis never scrapes consumer chat web UIs or browser cookies. Official first-party CLI/ACP drivers live under `apps/desktop-electron/src/ai/` inside `0700` isolated account homes (`<userData>/provider-accounts/a<16-hex>`) with Electron `safeStorage` + `0600` `obk1` `AES-256-GCM` secret fallback:

| Provider | Driver / Protocol | Config Home Env |
| :--- | :--- | :--- |
| `claude` | `@anthropic-ai/claude-agent-sdk` / `claude` CLI (scrubbed env) | `CLAUDE_CONFIG_DIR` |
| `codex` | `codex` JSON-RPC stdio App Server | `CODEX_HOME` |
| `antigravity` | `antigravity acp` (`@agentclientprotocol/sdk`) + `antigravity usage --json` | `GEMINI_HOME` |
| `grok` | `grok --no-auto-update --permission-mode default agent stdio` | `GROK_HOME` |
| `local_http` | Ollama / LM Studio (`http://127.0.0.1:11434/v1`) + API-key fallback | Vault encrypted |

All requests route through `ModelGovernanceEngine` across **`Tier 0 (reflex_zero)`**, **`Tier X (zero-tool untrusted extractor)`**, **`Tier Y (<=1,200-token spatial steer)`**, and **`Tier Z (frontier combinatorial orchestrator)`** with `fillFirst`, `spread`, and an opportunity-weighted `20%` frontier crisis reserve.

---

## 7 Archetype Consoles, Director Mode & 31-Tool MCP Catalog

### 7 Standardized Archetype Consoles (**Intel → Role Console**)
1. **`solo_traveler`**: Express `<=4`-night lane, solo-supplement waivers, safe late-night arrivals, 1-tap `Quick Pin`.
2. **`solo_in_group`**: `My View ↔ Group View` contrast, origin convergence badge, escrow readiness, private `1:1 DM @oasis` comfort-cap whispers.
3. **`travel_agent`**: Compile-time partitioned **Backstage ↔ Client Frontstage** preview, `CURATED_PREFERRED` boost, Closing Room Bookmarks, raw **Sabre/Amadeus/Travelport GDS PNR Decoder**, Commission & Host-Split Ledger (QuickBooks CSV / Xero JSON + `tok_oasis_auth_*`), and **14-Client Duty of Care Mission Control** enforcing Rule-4 **Advisor Approval Mode**.
4. **`travel_coordinator`**: `10–40` attendee arrival waves, rooming & per-diem compliance audit, commission-free **Split-Folio CSV** export.
5. **`vo_ts_vc_member`**: FIFO Point-Bucket survival bar, Banking Cliff countdown, `Sun–Thu Points + Weekend Bridge` filter, Lock-Off & II/RCI tags.
6. **`vo_ts_vc_company_member`**: Owner Banking/Holding cliff cohorts, 61-day cancellation-churn re-fill matching, Three-Ring yield, Enterprise Cartridge Studio, and Tier-2 outreach staging.
7. **`oasis_company_member`**: Live `Tier 0/X/Y/Z` DAG traces, BYOS headroom & P50/P95 TTFT charts, `>90%` Scout DOM distillation savings, 60fps budget gauge, and Cartridge JSON-Schema validation.

### 120-Second Narrative Showcase Director Mode (`Cmd+Shift+D`)
Press **`Cmd+Shift+D`** to scrub/play the 6-Act `0:00 → 2:00` showcase (Tokyo → Maui switch + `Tier X` reel fan-in, scoped dismissal + `Cmd+Z`, `@scout` + `LOD 2B` + Compare, private `1:1 DM @oasis` diplomacy, On-Trip Vector/MapLibre route + Kona Storm Audibles, 14-client Advisor Mission Control + Backstage/Frontstage zero-leak toggle). Press **`Cmd+Shift+H`** for **Clean Capture Chrome**; any canvas interaction pauses immediately via `CommandBus`.

### Full 31-Tool Declarative MCP Catalog
Exposed identically across `OasisMcpServer` (`--mcp-stdio` and loopback `http://127.0.0.1:3849/mcp/tools`) and `window.__OASIS_MCP__`:
- **Spatial & Navigation (7):** `set_spatial_axes`, `pan_camera`, `zoom_camera`, `search_catalog`, `get_visible_tiles`, `guide_highlight`, `clear_guide`
- **Compare & Salience (5):** `compare_items`, `clear_compare`, `get_salience_policy`, `nudge_salience_weight`, `explain_tile_salience`
- **Trip DNA & Dock (2):** `set_trip_dna`, `pin_to_trip`
- **Collaboration & Privacy (6):** `cast_vote`, `add_card_comment`, `submit_private_constraint`, `mediate_group_split`, `set_agent_execution_mode`, `send_room_message`
- **Intake & Scout (2):** `ingest_shared_media`, `trigger_scout_audit`
- **On-Trip & Audibles (5):** `set_view_mode`, `toggle_vector_map`, `set_now_locked`, `simulate_disruption`, `apply_audible`
- **Travel Advisor Pro & Mission Control (4):** `toggle_advisor_backstage`, `decode_gds_pnr`, `get_mission_control_alerts`, `approve_supervised_autopilot`

---

## Audit & Compliance Reports

- [docs/audits/oasis-v2-audit.md](docs/audits/oasis-v2-audit.md) — Layers 1–6 whole-repo `/ponytail-audit` snapshot
- [docs/audits/oasis-v2-layers7-11-audit.md](docs/audits/oasis-v2-layers7-11-audit.md) — Layers 1–11 whole-repo `/ponytail-audit`, guardrail compliance, and security/trust boundary checklist
