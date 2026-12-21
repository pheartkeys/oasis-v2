# Oasis v2.0 — Whole-Repo Lean Architecture Audit (`/ponytail-audit`)

**Audit Date:** 2026-12-21  
**Scope:** Full monorepo (`packages/shared`, `apps/web-pwa`, `apps/desktop-electron`, `apps/companion-relay`, `skills/oasis-trip-orchestrator`, `tests/`)  
**Automated Enforcement:** `tests/architecture/moduleSizeGate.test.ts` + 29 Vitest suites + Playwright Desktop/Mobile/Electron E2E

---

## 1. Whole-Repo Footprint & Module-Size Gate

| Metric | Measured Result | Gate Requirement | Status |
| :--- | :--- | :--- | :--- |
| Total handwritten `.ts`/`.tsx` files | `214` (excl. `dist/`, `dist-electron/`, `node_modules/`) | Zero dead files / shadow duplicates | PASS |
| Largest handwritten logic/UI file | `397` lines (`packages/shared/src/core/commandBus.ts`) | `<= 400` lines hard cap | PASS |
| Static seed exception | `packages/shared/src/spatial/catalogSeed.ts` (`1,168` lines) | Static 624+ catalog generator only | PASS |
| Native C++ SQLite rebuild deps | `0` (uses Node 22 / Electron 35 built-in `node:sqlite`) | Zero `better-sqlite3` native rebuilds | PASS |
| Packaged v2 Skill Tree | `19` files in `skills/oasis-trip-orchestrator/` + `extraResources` | Single source of truth, schema-validated | PASS |
| Declarative Shared MCP Catalog | `31` tools (`MCP_TOOL_CATALOG` === `--mcp-stdio` === HTTP/SSE === `window.__OASIS_MCP__`) | 100% parity, zero duplicate schemas | PASS |

### Top 10 Largest Handwritten Source Modules (All Strictly `<= 400` Lines)

1. `packages/shared/src/core/commandBus.ts` — `397` lines
2. `packages/shared/src/crdt/multiDocTripRoom.ts` — `396` lines
3. `apps/web-pwa/src/state/useSpatialStore.ts` — `396` lines
4. `packages/shared/src/governance/modelGovernanceEngine.ts` — `394` lines
5. `apps/web-pwa/src/components/canvas/useCameraPhysics.ts` — `389` lines
6. `apps/web-pwa/src/components/canvas/SpatialCanvas.tsx` — `383` lines
7. `apps/companion-relay/src/relayServer.ts` — `374` lines
8. `apps/web-pwa/src/runtime/tripRegistry.ts` — `373` lines
9. `packages/shared/src/types/entities.ts` — `372` lines
10. `apps/web-pwa/src/components/cards/CardLod3Workbench.tsx` — `368` lines

---

## 2. Security, Privacy & Execution-Gate Audit

- **Topological Multi-Doc `Yjs` Isolation:** Verified in `tests/unit/multi-doc-crdt-privacy.test.ts` and `tests/unit/advisor-pro-frontstage.test.ts`. `advisorBackstageDoc` (`oasis-b2b-${tripId}`) and `pairwiseDmDocs` (`oasis-dm-${tripId}-${sortedPairHash}`) never replicate a single byte into `publicRoomDoc` (`oasis-pub-${tripId}`).
- **Compile-Time Branded Partitioning:** `FrontstageSafe<T>`, `BackstageOnly<T>`, `EnclaveSanitizedPolicy`, and `OpaquePaymentToken` (`tok_oasis_*`) enforced via `toFrontstageSafeItem()`, `sanitizeItemForSurface()`, and `sanitizeAttributionChipsForFrontstage()` across cards, chips, `CompareWorkbenchOverlay`, `TripDock`, and outbound `.ics` / HTML / `.oasis` exports.
- **Zero-Tool `Tier X` Prompt-Injection Sandbox:** All untrusted external text, social reels, raw PNRs, `.ics` calendars, and `domDistiller.ts` (`<= 900` tokens/page, `>90%` savings) pass through `untrustedSandbox.ts` with zero tool privileges before reaching any tool-capable agent.
- **BYOS `0700` Isolation & Secret Vault:** Official first-party CLI harnesses (`claude`, `codex`, `antigravity`, `grok`, `local_http`) run inside `0700` isolated account homes (`<userData>/provider-accounts/a<16-hex>`) with `safeStorage` / `0600` `obk1` `AES-256-GCM` fallback and automatic secret redaction. Zero consumer chat web scraping or cookie harvesting.
- **Un-Bypassable Rule-4 & Tier 3 Human Gates:** `SupervisedAutopilotQueue` blocks `mcp_drive`, `watcher_daemon`, and `voice` from dispatching client messages or bookings without explicit Advisor human sign-off, and both `mcpDispatcher.ts` and `orderOrchestrator.ts` enforce `Tier3ApprovalModal` on paid deltas, PNR cancels, irreversible point transfers, and `tok_oasis_auth_*` PCI card authorizations.

---

## 3. Layer 1 → Layer 6 Capability Parity Matrix

| Layer | Canonical Capability | Verification Suite(s) |
| :--- | :--- | :--- |
| **Layer 1** | 624+ catalog, `Float32Array` columnar worker, `6×6` micro-quantile treemap, counter-scaled 60–120fps canvas, 6-stage LOD + 4–6 card cap, monotonic `+/-` stepping, pixel-knapsack cards, reversible `CommandBus` | `v2-skill-schemas`, `spatial-treemap`, `zoom-lod-detent`, `command-bus-undo` |
| **Layer 2** | 7 User Archetypes, `Map<TripId, TripRuntime>` multi-trip + Scenario Branches, 4-scope Multi-Doc `Yjs`, `companion-relay`, Offline-First PWA, Electron `node:sqlite` v4 WAL, Day-1 `Oasis.app`, 4-pod HUD | `trip-runtime-isolation`, `multi-doc-crdt-privacy`, `sqlite-migrations`, `companion-relay-pwa`, `electron-pack-boot` |
| **Layer 3** | BYOS `0700` CLI harness + `obk1` vault, 4-stage `ModelGovernanceEngine` (`Tier 0/X/Y/Z`), Zero-Tool sandbox, 31-tool declarative MCP, `OmniComposer` + bi-directional Card ↔ Thread bridge + Omnichannel share | `byos-isolation-vault`, `model-governance-dag`, `prompt-injection-sandbox`, `omni-composer-card-bridge`, `mcp-catalog-parity` |
| **Layer 4** | Two-Speed Salience Compiler + MMR + Attention Governor, `3×3` halo search + entity dedup + 70% horizon prefetch + scoped elimination, Temporal Trip Graph + FX/IOU + Two-Tier `LOD 3+` Escrow Split-Pay, executable `cartridge.json` MVC Abound 7-tier engine, Sandboxed Scout Workbot PIP | `salience-mmr-governor`, `halo-search-dedup-elimination`, `trip-graph-fx-checkout`, `mvc-abound-cartridge`, `scout-bot-distiller` |
| **Layer 5** | Neutral Group Mediator + Shuttle Diplomacy + Multi-Origin Convergence + Villa Equity, WebRTC Focus-Ducking Huddles + `Lane 3` AudioWorklet VAD + 2D Raycast `A11yMirror`, Tier 1–3 Outbound Comms + jurisdiction consent + granular `subTriggers[]`, On-Trip 4D + Vector Route Map + `"Now-Locked"` Offline Vault + 2-Option Audibles, `.ics`/HTML/`.oasis` exports | `mediator-convergence-equity`, `voice-ducking-a11y-raycast`, `outbound-comms-tier-gates`, `ontrip-offline-audibles`, `outbound-exports` |
| **Layer 6** | Compile-time partitioned Travel Advisor Pro + Sabre/Amadeus PNR Decoder + QuickBooks/Xero Ledger + PCI `tok_oasis_auth_*`, 14-client Duty of Care Mission Control + Rule-4 Supervised Autopilot, all 7 Archetype-Unique Consoles, 120s `Cmd+Shift+D` / `Cmd+Shift+H` Director Mode, Playwright Desktop/Mobile/Electron E2E | `advisor-pro-frontstage`, `mission-control-autopilot`, `archetype-consoles`, `director-mode`, `oasis-flows.spec.ts` |

---

## 4. Ranked Bloat / Cut Findings (`/ponytail-audit`)

- No unused modules, shadow duplicates, redundant native bindings, or `>400`-line logic/component files remain.
- `packages/shared` remains 100% isomorphic (zero `node:fs` or Electron imports); Electron bundles workspace modules inline into `dist-electron/main.mjs` with only `['electron', 'node:sqlite', 'bufferutil', 'utf-8-validate']` external.
- Zero `console.error` or `pageerror` emissions across Desktop Web, Mobile `<768px` Offline PWA, Electron E2E, and 5-second `/tmp` `Oasis.app` binary smoke boot.

**Verdict:** `Lean already. Ship.`
