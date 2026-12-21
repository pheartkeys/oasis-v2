# Oasis v2.0 — Spatial Travel Orchestration OS

Oasis v2 is a local-first, multiplayer, multi-vertical spatial travel orchestration platform built as a TypeScript + React 19 + Vite + Tailwind CSS v4 + Electron 35 NPM workspace monorepo.

It unifies a **60–120fps counter-scaled micro-quantile treemap canvas** (`624+` multi-vertical items across `3` Inventory Rings), **cryptographically isolated 4-scope `Yjs` CRDT rooms**, a **Single Unified 4-Stage Model Governance Engine (`Tier 0 / X / Y / Z`)**, an **executable Partner Cartridge (`mvc-abound/cartridge.json`)**, **On-Trip 4D + Offline PWA execution**, **compile-time partitioned Travel Advisor Pro & 14-Client Duty of Care Mission Control**, **all 7 standardized Archetype Consoles**, and a **120-second `Cmd+Shift+D` Narrative Showcase Director Mode**.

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
│   ├── src/intelligence/         # Two-speed Salience Compiler, MMR balancer, Attention Governor, 3×3 halo search, entity dedup, elimination
│   └── src/domain/               # TripGraph, FX/IOU, Escrow Split-Pay, MVC Abound cartridge engine, Group Mediator, On-Trip/Audibles, Advisor Pro, GDS PNR, Mission Control, 7 Console Engines
├── apps/web-pwa/                 # React 19 + Vite + Tailwind v4 Spatial Canvas, 4-Pod HUD, OmniComposer, 7 Consoles, Offline PWA & Director Mode
├── apps/desktop-electron/        # Electron 35 shell, built-in node:sqlite v4 WAL store, BYOS 0700 CLI harness, obk1 vault, Scout Workbot, MCP stdio/HTTP-SSE
├── apps/companion-relay/         # Self-hostable WebSocket/CRDT WAN sync, QR pairing, and lid-closed watcher sweeps
├── skills/oasis-trip-orchestrator/ # 19-file v2 skill tree, JSON schemas & partners/mvc-abound/cartridge.json
├── tests/                        # Domain-named architecture, unit, integration & Playwright E2E suites
└── docs/audits/oasis-v2-audit.md # Whole-repo /ponytail-audit compliance & lean verification report
```

**Hard Architecture Guardrail:** Every handwritten `.ts`/`.tsx` source file across `packages/`, `apps/`, and `tests/` (outside static `catalogSeed.ts`) is strictly `<= 400` lines, enforced automatically by `tests/architecture/moduleSizeGate.test.ts`.

---

## Quickstart

```bash
npm install
npm run dev          # Launch Vite web/PWA workspace on http://localhost:5173
npm run build        # Build shared, companion-relay, web-pwa (dist/), and desktop-electron (dist-electron/)
npm test             # Run all 29 Vitest architecture, unit & integration suites (incl. Oasis.app 5s smoke boot)
npm run test:e2e     # Run Playwright E2E across Desktop Web, Mobile <768px Offline PWA & Electron Desktop
```

---

## macOS `Oasis.app` & `.dmg` Packaging

Oasis Desktop uses Electron `>= 35` with built-in **`node:sqlite` (`DatabaseSync` + WAL mode, `PRAGMA user_version = 4`)** under `app.getPath('userData')/oasis-v2.sqlite` and bundles all 19 files of `skills/oasis-trip-orchestrator/` into `extraResources`.

```bash
npm run pack:mac     # Build unpacked macOS bundle at release/mac-arm64/Oasis.app
npm run dist:mac     # Build ad-hoc-safe distributable .dmg & .zip in release/
```

---

## Headless Cloud Relay & Offline-First Mobile PWA Pairing

Run the self-hostable WebSocket & CRDT relay for WAN multiplayer sync, QR mobile pairing (`oasis://pair?relay=...&token=...`), and lid-closed proactive watcher sweeps:

```bash
npm run start:relay
```

- When no external relay URL is configured, Oasis seamlessly falls back to multi-tab `BroadcastChannel` + Electron's embedded LAN WebSocket relay (`127.0.0.1:3848`).
- Click the **QR Pairing** button in the top-left `HudWorkspacePod` to pair any phone (`<768px` PWA).
- Mobile On-Trip mode includes one-handed **`Now-Locked`** segment stepping and **`offlineVault.ts`** IndexedDB/OPFS caching of scannable SVG QR passes, local-language taxi cards, multilingual allergy cards, and queued `Yjs` updates reconciled on reconnect.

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

All model requests route in `<2ms` through `ModelGovernanceEngine` across **`Tier 0 (reflex_zero)`**, **`Tier X (zero-tool untrusted extractor)`**, **`Tier Y (<=1,200-token spatial steer)`**, and **`Tier Z (frontier combinatorial orchestrator)`** with `fillFirst`, `spread`, and an opportunity-weighted `20%` frontier crisis reserve.

---

## Executable MVC Abound Partner Cartridge (`cartridge.json`)

`skills/oasis-trip-orchestrator/partners/mvc-abound/cartridge.json` is the single executable source of truth imported directly by `packages/shared/src/domain/mvcCartridge.ts`, `loyaltyEngine.ts`, `splitStayArbitrage.ts`, and `proactiveWatchers.ts`:

- All **7 tiers** (`Owner`, `Select`, `Executive`, `Presidential`, `Chairman's Club`, `Reserve`, `Pinnacle`) with Developer-Qualifying enforcement, Owner Cash Discounts (`25%–50%`), Last-Minute Point Discounts (`25%–50%` within 30–60d), Banking Deadlines (`180d` → `14d`), and Holding windows (`60d`/`120d`).
- Strict **FIFO burn order** (`holdingAccount -> bankedExpiring -> currentUseYear -> ownerCashDiscountOrBorrow`), `$0.8148/pt` dues baseline, Bonvoy `45:1`–`75:1` dilution warnings, and `LOD 3` **Sun–Thu Options A / B / C Split-Stay Arbitrage**.

---

## 7 Standardized Archetype Consoles & Travel Advisor Pro

Switch roles in the top-left HUD or open **Intel → Role Console (7 Archetypes)**:

1. **`solo_traveler`**: Express `<=4`-night lane, solo-supplement waivers, safe late-night arrivals, 1-tap `Quick Pin`.
2. **`solo_in_group`**: `My View ↔ Group View` contrast, personal origin convergence badge, individual split-pay escrow readiness, private `1:1 DM @oasis` comfort-cap whispers.
3. **`travel_agent`**: Compile-time partitioned **Backstage ↔ Client Frontstage** preview (zero margin/commission leakage), `1.15x–1.60x` `CURATED_PREFERRED` boost, Closing Room Bookmarks (`Follow Me` + `Guide Mode`), raw **Sabre/Amadeus/Travelport GDS PNR Decoder**, Commission & `80/20`–`90/10` Host-Split Ledger (QuickBooks CSV / Xero JSON + Tier-3 PCI `tok_oasis_auth_*`), and **14-Client Duty of Care Mission Control** enforcing Rule-4 **Advisor Approval Mode**.
4. **`travel_coordinator`**: `10–40` attendee multi-origin arrival waves, rooming & per-diem compliance audit, commission-free **Split-Folio CSV** export.
5. **`vo_ts_vc_member`**: FIFO Point-Bucket survival bar, Banking Cliff countdown, `Sun–Thu Points + Weekend Bridge` filter, Lock-Off & II/RCI tags.
6. **`vo_ts_vc_company_member`**: Owner Banking/Holding cliff cohorts, 61-day cancellation-churn villa re-fill matching, Three-Ring yield, and Tier-2 white-glove outreach staging.
7. **`oasis_company_member`**: Live `Tier 0/X/Y/Z` DAG traces, BYOS headroom & P50/P95 TTFT charts, `>90%` Scout DOM distillation savings, 60fps budget gauge, and live Partner Cartridge JSON-Schema validation.

---

## 120-Second Narrative Showcase Director Mode (`Cmd+Shift+D`)

Press **`Cmd+Shift+D`** (or open **Intel → Demo Director** / macOS menu **Demo → Start / Pause 120s Narrative Showcase**) to play the deterministic, scrubbable 6-Act `0:00 → 2:00` showcase:

- **Act 1 (`0:00–0:18`):** `<16ms` multi-trip switch (`Tokyo` → `Maui`) + Zero-Tool `Tier X` 4-spot Maui video reel fan-in.
- **Act 2 (`0:18–0:40`):** Spatial filter, scoped `✕` `[Just this one]` dismissal (0 profile drift), and reversible `Cmd+Z` restore.
- **Act 3 (`0:40–1:02`):** `@scout` verification, MVC Abound `Reserve`, monotonic `LOD 2B` zoom, and `CompareWorkbenchOverlay`.
- **Act 4 (`1:02–1:22`):** Private `1:1 DM @oasis` `$240/nt` Shuttle Diplomacy whisper (0 name leak) + synced flight wave pin.
- **Act 5 (`1:22–1:44`):** On-Trip Vector Route Map + Mobile `"Now-Locked"` Offline Vault + Kona Storm Audibles A vs. B.
- **Act 6 (`1:44–2:00`):** 14-client Advisor Mission Control IROPS wave → Backstage/Frontstage zero-leak toggle → VO Enterprise & AI Fleet Ops flash → 4-pod Hero settle.
- Press **`Cmd+Shift+H`** to toggle **Clean Capture Chrome** for organic 4K 60fps recording; any canvas drag/click pauses immediately via `CommandBus`.

---

## Full 31-Tool Declarative MCP Catalog

Exposed identically across `OasisMcpServer` (`--mcp-stdio` and loopback `http://127.0.0.1:3849/mcp/tools`) and `window.__OASIS_MCP__` (honoring `Guide Mode` vs. `Drive Mode` and un-bypassable Tier 3 human gates):

- **Spatial & Navigation (6):** `set_spatial_axes`, `pan_camera`, `zoom_camera`, `search_catalog`, `get_visible_tiles`, `guide_highlight`, `clear_guide`
- **Compare & Salience (5):** `compare_items`, `clear_compare`, `get_salience_policy`, `nudge_salience_weight`, `explain_tile_salience`
- **Trip DNA & Dock (2):** `set_trip_dna`, `pin_to_trip`
- **Collaboration & Privacy (6):** `cast_vote`, `add_card_comment`, `submit_private_constraint`, `mediate_group_split`, `set_agent_execution_mode`, `send_room_message`
- **Intake & Scout (2):** `ingest_shared_media`, `trigger_scout_audit`
- **On-Trip & Audibles (5):** `set_view_mode`, `toggle_vector_map`, `set_now_locked`, `simulate_disruption`, `apply_audible`
- **Travel Advisor Pro & Mission Control (4):** `toggle_advisor_backstage`, `decode_gds_pnr`, `get_mission_control_alerts`, `approve_supervised_autopilot`
