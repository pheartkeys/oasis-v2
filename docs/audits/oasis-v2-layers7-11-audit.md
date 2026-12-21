# Oasis v2 — Layers 1–11 Whole-Repo Lean Architecture Audit (`/ponytail-audit`)

**Audit Date:** 2026-12-21  
**Baseline Commit:** `a65dbc5` (`feat(layer-10)`) + in-flight Layer 11 backend/core modules present in working tree  
**Scope:** `packages/shared/src/`, `apps/web-pwa/src/`, `apps/desktop-electron/src/`, `apps/companion-relay/src/`, `apps/cloud-worker/src/`, `skills/oasis-trip-orchestrator/`, `tests/`  
**Mode:** Read-only `/ponytail-audit` (zero `.ts`/`.tsx`/`.json`/test edits applied)

---

## 1. Executive Architecture & Guardrail Compliance Summary

| Guardrail / Metric | Measured Result | Gate / Target | Status |
| :--- | :--- | :--- | :--- |
| Handwritten `.ts`/`.tsx` files in `src/` | `278` files (excl. `dist/`, `dist-electron/`, `node_modules/`, `release/`) | Clean monorepo boundaries | PASS |
| Files exceeding `400`-line hard cap (excl. `catalogSeed.ts`) | `0` (`tests/architecture/moduleSizeGate.test.ts`) | `<= 400` lines across `packages/`, `apps/`, `tests/` | PASS |
| Largest handwritten logic/UI module | `397` lines (`apps/desktop-electron/src/sqliteStore.ts`) | `<= 400` lines | PASS |
| Static seed exception | `packages/shared/src/spatial/catalogSeed.ts` (`1,167` lines) | Static `624+` catalog generator only | PASS |
| `Oasis.app` bloat exclusion | `electron-builder.yml` excludes `!node_modules/**/*` & `!apps/cloud-worker/**/*`; zero `onnxruntime-web`, `gaze-m68`, or `playwright` bundled in `release/mac-arm64/Oasis.app` (`264M` unpacked) | Zero ONNX / `m68` / Playwright / `cloud-worker` in `Oasis.app` | PASS |
| Bundled skill tree & partner cartridges | `25` files in `skills/oasis-trip-orchestrator/` (`4` Draft 2020-12 cartridges: `partner:mvc_abound`, `partner:hgv_max`, `partner:amex_fhr_chase_edit`, `partner:virtuoso_stars`), packaged via `extraResources: "**/*"` and mirrored in `apps/web-pwa/src/ai/webSkillLoader.ts` (`25/25` files) | `25` files, `4` schema-validated cartridges | PASS |
| SQLite engine & schema version | Node 22 / Electron built-in `node:sqlite` (`DatabaseSync`, `WAL` mode, `PRAGMA user_version = 10` incl. `user_consent_audit` & `onboarding_state`), `0` native C++ SQLite deps | `v10` WAL, zero `better-sqlite3` | PASS |
| Isomorphic `packages/shared` boundary | `0` `node:fs` or `electron` imports in `packages/shared/src/` | Strict browser/worker/Node isomorphism | PASS |
| Declarative MCP catalog parity | `31` canonical tools (`14` spatial/guide + `17` collab/domain) driving `OasisMcpServer` and `window.__OASIS_MCP__` | Single declarative source of truth | PASS |
| Test suites present | `43` Vitest `.test.ts` suites (`142` tests) + `1` Playwright E2E spec (`tests/e2e/oasis-flows.spec.ts` + modular helpers) | Domain-named suites only | PASS |

### Top 12 Largest Handwritten Source Modules (All Strictly `<= 400` Lines)

1. `apps/desktop-electron/src/sqliteStore.ts` — `397` lines
2. `apps/web-pwa/src/state/useSpatialStore.ts` — `395` lines
3. `apps/web-pwa/src/components/canvas/useCameraPhysics.ts` — `395` lines
4. `packages/shared/src/governance/modelGovernanceEngine.ts` — `393` lines
5. `packages/shared/src/auth/authService.ts` — `388` lines
6. `packages/shared/src/core/commandBus.ts` — `387` lines
7. `packages/shared/src/types/entities.ts` — `384` lines
8. `packages/shared/src/crdt/multiDocTripRoom.ts` — `381` lines
9. `apps/web-pwa/src/components/hud/HudWorkspacePod.tsx` — `381` lines
10. `apps/web-pwa/src/state/useAuthVaultStore.ts` — `375` lines
11. `apps/web-pwa/src/runtime/tripRegistry.ts` — `372` lines
12. `apps/web-pwa/src/components/cards/CardLod3Workbench.tsx` — `369` lines

### Snapshot Completeness & Parity Notes (Resolved Post-Snapshot)

- **Web skill bundle parity:** Resolved — `apps/web-pwa/src/ai/webSkillLoader.ts` now static-imports all `25` files under `skills/oasis-trip-orchestrator/` (including `hgv-max`, `amex-fhr-chase-edit`, and `virtuoso-stars`) in lockstep with Electron `extraResources`.
- **Layer 11 full-stack completion:** Completed — `packages/shared/src/index.ts` re-exports `consent/` & `onboarding/`, and `apps/web-pwa/src/` ships `LandingPage.tsx`, `PartnerInquiryModal.tsx`, `PrivacyPage.tsx`, `TermsPage.tsx`, `OptInConsentCenter.tsx`, `OnboardingWizard.tsx`, `InteractiveGestureTour.tsx`, and `useLayer11Store.ts` with live `telemetryQueue`, `useLayer10Store`, and SQLite `v10` enforcement.

---

## 2. Ranked `/ponytail-audit` Findings (Complexity & Over-Engineering Only)

Ordered biggest cut first. Runtime dependencies (`lucide-react`, `react`, `react-dom`, `ws`, `yjs`, `zustand`, `maplibre-gl`, `pmtiles`) are all actively imported; zero unused runtime dependencies found.

1. `delete:` Unused `VoiceHuddleController` class and `voiceHuddleController` singleton (0 imports across `packages/`, `apps/`, and `tests/`). Delete the file unless wired directly into `VoiceHuddleBar.tsx`. `[apps/web-pwa/src/voice/voiceHuddle.ts]`
2. `shrink:` 9 separate PII/secret redaction functions and 10 duplicated PAN regex patterns (`workerSecurity.ts:22-23,118`, `workerServer.ts:174`, `sqliteMigrations.ts:313-333`, `authVaultStore.ts:69,78`, `connectorsFleetStore.ts:77,85`, `secretStorage.ts:72`, `liveTelecomAdapter.ts:18`, `vaultCrypto.ts:40,48,50`, `telemetryQueue.ts:18`, `stripeEscrowAdapter.ts:9,36,41`, `advisorPro.ts:55,219`, `privacy.ts:113`). Export one canonical `RAW_PAN_RE` and `redactSensitiveText()` helper from `packages/shared/src/types/privacy.ts` and parameterize domain key lists. `[packages/shared/src/types/privacy.ts, apps/cloud-worker/src/workerSecurity.ts, apps/desktop-electron/src/]`
3. `yagni:` Single-partner `mvcCartridge.ts` schema interfaces (`MvcCartridgeTierRule`, `MvcAboundCartridgeData`) and duplicate `mvc-abound/cartridge.json` import mirroring `partnerCartridgeRegistry.ts`. Derive `MVC_ABOUND_CARTRIDGE` from `getPartnerCartridge('partner:mvc_abound')` and keep only the 3 MVC-specific helpers (`getMvcTierRule`, `normalizeMvcTierId`, `inferMvcTierFromPoints`). `[packages/shared/src/domain/mvcCartridge.ts]`
4. `delete:` 11 single-hit unused exports (`getActiveFlipAnimationCount`, `bridgeVoiceCardTransfer`, `parseBrowserPairingUri`, `getActiveFxRates`, `refineSalienceWithTierY`, `BackstageEntryRecord`, `SignedAttributionChip`, `PortfolioMixSummary`, `DEFAULT_CLOUD_WORKER_CONFIG`, `DEFAULT_RELAY_CONFIG`, `DESKTOP_SHELL_DESCRIPTOR`) plus unused `getLayer8Registry`/`getLayer8Router` (`useLayer8Store.ts:65-66`) and unimported `sw.ts` helpers (`OASIS_CORE_PRECACHE_ASSETS`, `resolveSwCacheBucket`, `resolveVadWorkletUrl`). Delete dead exports and keep only consumed API surface. `[apps/cloud-worker/src/index.ts, apps/companion-relay/src/index.ts, apps/desktop-electron/src/index.ts, apps/web-pwa/src/state/useLayer8Store.ts, apps/web-pwa/src/pwa/sw.ts, packages/shared/src/]`
5. `yagni:` 3 thin Electron IPC handler files (`mcpIpcHandlers.ts` `45L`, `commsIpcHandlers.ts` `46L`, `shareIpcHandlers.ts` `61L`) each wrapping 2–3 handlers with dedicated request/params interfaces. Fold into `apps/desktop-electron/src/ipcHandlers.ts` (`108L`, stays well under `400L`) to drop 3 tiny files and interface boilerplate. `[apps/desktop-electron/src/mcp/mcpIpcHandlers.ts, apps/desktop-electron/src/comms/commsIpcHandlers.ts, apps/desktop-electron/src/share/shareIpcHandlers.ts]`
6. `yagni:` Single-use pass-through wrappers `AxisRulers.tsx` (`16L`, renders `<YAxisRuler /><XAxisRuler />`) and `packages/shared/src/types/index.ts` (`3L`, re-exports 3 sibling files). Render the two rulers directly and export `types/*` from `packages/shared/src/index.ts`. `[apps/web-pwa/src/components/hud/AxisRulers.tsx, packages/shared/src/types/index.ts]`
7. `shrink:` Duplicate `bytesToBase64`, `base64ToBytes`, and manual base64url `.replace(...)` logic in `exportPublisher.ts:165-199` already exported by `cryptoHelpers.ts:33-62`. Reuse `bytesToBase64`, `base64ToBytes`, and `bytesToBase64Url` from `../auth/cryptoHelpers`. `[packages/shared/src/domain/exportPublisher.ts]`
8. `shrink:` 12 `Math.random().toString(36)` + 5 `Date.now().toString(36)` ad-hoc ID generators scattered across stores, CRDT helpers, IPC handlers, and domain engines. Reuse `randomSafeId()` (`packages/shared/src/auth/cryptoHelpers.ts:74`) or `crypto.randomUUID()`. `[packages/shared/src/, apps/web-pwa/src/, apps/desktop-electron/src/]`
9. `shrink:` `round2` helper re-declared verbatim in 14 files (`awardWalletAdapter.ts:13`, `connectorRegistry.ts:37`, `memoriesEngine.ts:14`, `advisorPro.ts:58`, `archetypeConsoleEngines.ts:16`, `cartridgeStacker.ts:45`, `convergenceAndEquity.ts:101`, `fxAndExpenseLedger.ts:48`, `loyaltyEngine.ts:37`, `orderOrchestrator.ts:24`, `partnerCartridgeRegistry.ts:103`, `proactiveWatchers.ts:26`, `splitStayArbitrage.ts:22`, `stripeEscrowAdapter.ts:106`). Export one shared `round2()` from `packages/shared/src/core/`. `[packages/shared/src/]`
10. `stdlib:` Hand-rolled `toBase64Url` / `fromBase64Url` regex + `=` padding helpers in `relayAuthAndCrypto.ts:28-40`. Replace with Node 22 built-ins `Buffer.from(buf).toString('base64url')` and `Buffer.from(str, 'base64url')`. `[apps/companion-relay/src/relayAuthAndCrypto.ts]`
11. `shrink:` `clamp` helper re-declared across 11 files (`providerDrivers.ts`, `macosShareBridge.ts`, `HandsFreeFocusRing.tsx`, `CollaboratorLayer.tsx`, `directorChoreographer.ts`, `memoriesEngine.ts`, `dwellStabilizer.ts`, `gazeSmoother.ts`, `salienceCompiler.ts`, `microQuantileTreemap.ts`, `zoomDetent.ts`). Export one shared `clamp()` from `packages/shared/src/core/`. `[packages/shared/src/, apps/]`
12. `yagni:` `mcpToolCatalog.ts` (`17L`) exists only to concatenate `MCP_SPATIAL_AND_GUIDE_TOOLS` + `MCP_COLLAB_AND_DOMAIN_TOOLS` into `MCP_TOOL_CATALOG` and build `MCP_TOOLS_BY_NAME`. Inline the `10` active lines into `mcpDispatcher.ts` and drop one file hop. `[packages/shared/src/mcp/mcpToolCatalog.ts]`
13. `stdlib:` `JSON.parse(JSON.stringify(...))` deep clones in 4 files (`CartridgeStudioPanel.tsx:9`, `useLayer10Store.ts:231`, `partnerCartridgeRegistry.ts:228`, `vaultService.ts:231`). Replace with native `structuredClone(...)` and delete the single-line `cloneObj` / `cloneItem` wrappers. `[apps/web-pwa/src/components/marketplace/CartridgeStudioPanel.tsx, apps/web-pwa/src/state/useLayer10Store.ts, packages/shared/src/domain/partnerCartridgeRegistry.ts, packages/shared/src/vault/vaultService.ts]`

`net: -576 lines, -0 deps possible.`

---

## 3. Security & Trust Boundary Checklist

| Boundary | Enforcement & Verification | Status |
| :--- | :--- | :--- |
| **PCI Tokenization (`tok_oasis_*`)** | `OpaquePaymentToken` brand and `mintOpaquePaymentToken()` in `packages/shared/src/types/privacy.ts` reject raw 13–19 digit PAN strings; `vaultCrypto.ts` blocks forbidden PCI keys (`pan`, `cvv`, `cvc`, `cid`, `rawCardNumber`) and strips PAN/CVV patterns across Vault cards, Advisor ledger, and Stripe manual-capture escrow. | PASS |
| **Zero-Knowledge Encrypted Vault** | Client-side Web Crypto PBKDF2 (`100,000` iterations) + AES-GCM envelopes stored opaque in SQLite `vault_items_encrypted` (`v6+`); Electron secrets use `safeStorage` with `0600` `obk1` `AES-256-GCM` fallback; BYOS account homes isolated under `0700` `<userData>/provider-accounts/a<16-hex>`. | PASS |
| **4-Scope Multi-Doc `Yjs` Isolation** | `publicRoomDoc`, `advisorBackstageDoc`, `pairwiseDmDocs`, and `localEnclave` never cross-replicate; compile-time `FrontstageSafe<T>` / `BackstageOnly<T>` / `EnclaveSanitizedPolicy` brands enforced via `toFrontstageSafeItem()` and `markFrontstageSafe()` across cards, compare, dock, and `.ics`/HTML/`.oasis` exports. | PASS |
| **Zero-Tool `Tier X` Prompt-Injection Sandbox** | External text, social media reels, inbox sync payloads, raw PNRs, `domDistiller.ts` output, and P2P/sponsored marketplace submissions pass through `untrustedSandbox.ts` (`runZeroToolExtractionSandbox` / `sanitizeUntrustedPayload`) with zero tool privileges before reaching tool-capable tiers. | PASS |
| **Un-Bypassable `Tier3ApprovalModal` & Rule-4 Gate** | `Tier3ApprovalModal.tsx`, `mcpDispatcher.ts`, `orderOrchestrator.ts`, and `SupervisedAutopilotQueue` require explicit human approval for paid deltas, PNR cancels, irreversible point transfers, `tok_oasis_auth_*` authorizations, and Advisor client dispatches. `cloud-worker/src/workerSecurity.ts` additionally blocks SSRF/RFC1918/IPv6-mapped hosts, unsafe URL schemes, admin paths, and mutating payment requests while scrubbing credentials & PANs from worker output. | PASS |
| **Commercial-Safe Gaze Model (`kkrausse/gaze-m69`)** | `packages/shared/src/handsfree/handsfreeTypes.ts` pins `COMMERCIAL_GAZE_MODEL_ID = 'kkrausse/gaze-m69'` and `assertCommercialSafeGazeModel()` throws on `/m68/i` or `/gaze-nc/i`; `@mediapipe/tasks-vision` & `onnxruntime-web` load dynamically on demand (zero bundling into `Oasis.app`, 100% local in-memory processing). | PASS |
| **Immutable `user_consent_audit` & Push Gating** | SQLite `v10` migration creates `user_consent_audit` and `onboarding_state`; `ConsentOnboardingSqliteStore.appendConsentAudit()` performs strictly append-only `INSERT`s (never `UPDATE`/`DELETE`), `OptInConsentManager` freezes emitted audit records (`Object.freeze`) and keeps `promotionalPartnerEmails` and `handsFreeGazeAndMic` default-`false` opt-in, `useLayer11Store.ts` enforces live opt-out across `useLayer10Store` and `telemetryQueue`, and `PushNotificationService` enforces `isUserPushConsentGranted()` / per-user revocation before dispatching or queuing pushes. | PASS |
| **Sponsored Cards Marketplace Integrity** | Every commercial card carries an explicit `DisclosureLabel` (`Partner Deal`, `Sweepstakes`, `P2P Offer`, `Local Business`, `Sponsored`), routes intake through the Zero-Tool `Tier X` sandbox, enforces viewport density caps via `enforceCommercialViewportDensityCap()`, and requires no-purchase-necessary disclosure metadata for sweepstakes. | PASS |
