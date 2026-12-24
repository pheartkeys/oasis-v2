# Oasis Round 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Independent tasks run in separate git worktrees with disjoint file ownership.

**Goal:** A low-profile Oasis whose mosaic puts what matters most in the centre, large and ready to act on, driven by the trip orchestrator skill and by the user's own AI subscriptions through typed and spoken commands.

**Spec (the user's words, binding):**
> Use the same design style for the X and Y screen edge components that are used in Oasis (v1). Much lower profile. Just better looking. That same low-profile, not heavy or bulky, design is how all components should be.
> Wire the mosaic intelligence so highest priority and/or urgency given prominent relative position (X & Y center), relative size (large), and complexity of actionable components (one-tap actions).
> Wire the trip orchestrator v2 skill into the mosaic intelligence.
> Wire the Freefall (github.com/walidboulanouar/freefall) functionality into the mosaic and trip orchestrator skill.
> Finalize BYOS - bring your own subscriptions for claude, chatgpt, gemini, etc.
> When this round is complete user must be able to: connect subscriptions via ACP; choose from provider's complete model lists; assign models of choice to different command types (voice -> low-latency, flash, made for voice; utility -> mid-range workhorses (neon, sol, opus, sonnet); reasoning -> frontier models (astra, fable, opus, carbon)); speak and text commands.

**Architecture:** `packages/shared` holds pure logic (no DOM, no Node). `apps/web-pwa` is the React UI. `apps/desktop-electron` is the Mac app's main process and the only place that can start programs. The contracts between tasks are already committed: `packages/shared/src/governance/subscriptions.ts`, `packages/shared/src/intelligence/attentionTypes.ts`, `packages/shared/src/handsfree/flightTypes.ts`, `MosaicPriority` in `types/dna.ts`, and the `attention` fields in `types/entities.ts`.

**Tech stack:** TypeScript 5.8, React 19, Vite 6, Tailwind v4, Zustand 5, Electron 45, Vitest 3, Playwright.

## Global Constraints

- Handwritten `.ts`/`.tsx` files stay at 399 lines or fewer (`tests/architecture/moduleSizeGate.test.ts`).
- No new npm dependencies. Do not run `npm install`, `npx` downloads, `brew`, or anything else that downloads.
- Smallest change that fully works. Reuse what is in the codebase. No speculative options, no abstraction with one user. Never cut input validation, security, accessibility or anything the spec asks for.
- No live booking, paying or price hydration at LOD 0 to 2B. `Tier3ApprovalModal` can never be bypassed: paying, booking, cancelling, transferring points and sending personal data always need the person.
- Never read, copy, log or store a provider's credentials or tokens. Never log what a person typed or said.
- Sponsored cards stay labelled, and paid placement never raises a card's attention.
- Keep every existing control, accessible name and `data-testid` unless the task says otherwise. Text contrast at least 4.5:1. No console errors.
- Text people see is plain, short and friendly: no "Tier Y", "DAG", "LOD", "ACP", no em-dashes.
- One look: smoked glass (`.smoke`) over photos, `.btn-glass` for buttons, one coral `.btn-primary` per view, white pill (`bg-on text-on-ink`) for the selected thing. No yellow or amber buttons.
- Never push, never change `main`, never touch `docs/architecture/`, never touch the v1 folder (read only) or any other project.
- Checks: `npx vitest run <file>` for one test file; `npx tsc --noEmit -p tsconfig.json` for types; `npx vitest run` once at the end. The computer is shared with other agents: no watch mode, no repeated full runs, stop every program you start.
- Only change files your task owns. If you must touch another file, keep it to the lines you need and say so in the report.

## Task 1: The slim look

**Owns:** `apps/web-pwa/src/index.css`, `apps/web-pwa/src/cards.css`, `apps/web-pwa/src/components/hud/*`, the class names and markup of `components/composer/OmniComposer.tsx` and `components/layer5/VoiceHuddleBar.tsx` (looks only, no behaviour), `components/cards/cardLabels.tsx`, `components/layer4/*` and dialogs' shells (looks only), `tests/e2e/controls.spec.ts`.

The user finds today's chrome heavy and bulky. v1's screen-edge axes are the reference for everything.

v1's axes (`oasis/src/components/SpatialHud.tsx`, about lines 1893 to 1985):
- Y: no strip or background at all. A tiny picker chip at the top left (`rounded-xl px-2 py-1`, 11px semibold). Down the left edge, evenly placed ticks: a hairline (`h-px w-2`) and a small dark chip (`rounded bg-black/70 px-1.5 py-0.5 text-[10px] tabular numbers, hairline white/10 border`).
- X: no strip. A soft fade to dark at the very bottom of the screen, tiny round picker chip at the left, tick chips floating along the edge.

- [ ] Rebuild `YAxisRuler` and `XAxisRuler` in that style: no full-height or full-width glass strip. Small picker chips and floating tick chips with hairlines, sitting directly over the photos. Tick chips stay at the true height or place on screen of the value they name (the existing maths in `axisRulerMath.ts` is right), and never cover the picker, the message box or the zoom buttons. Use white or ink text, not v1's amber.
- [ ] Give the space back: `--hud-bar`, `--hud-top`, `bottom-13`, `--dock` and friends shrink so the mosaic runs to the screen edges behind the chrome.
- [ ] Apply the same low profile everywhere. Targets on a computer (fine pointer): header bar 40px tall or less, with 28 to 30px buttons; message box 44px tall or less in total, with 32px buttons; zoom control 28px buttons; panel and menu rows 32px; chips and pills 20 to 24px; body text 12 to 13px, never under 11px; panel padding 10 to 12px; corner radius 14 to 18px on panels; hairline borders; one soft shadow at most. On touch screens (`pointer-coarse`) every tappable thing keeps at least a 40px hit area, by padding or a pseudo-element rather than by looking bigger.
- [ ] Lighter glass: less blur and less black than today where contrast still measures 4.5:1 or better over the brightest photo.
- [ ] Do it through the shared classes and tokens, not one-off styles, so all dialogs and panels follow.
- [ ] Nothing overlaps or is cut off at 390, 768, 1080, 1440 and 1920 wide.
- [ ] Update `tests/e2e/controls.spec.ts` where sizes changed on purpose; keep what each test protects.

**Interfaces:** Consumes nothing. Produces the shared classes everyone else uses; keep the names `.smoke`, `.btn-glass`, `.btn-primary`, `PANEL_HEADING`, `PHOTO_BTN`.

## Task 2: Mosaic attention engine

**Owns:** `packages/shared/src/intelligence/attentionPriority.ts` (new), `packages/shared/src/spatial/microQuantileTreemap.ts`, `packages/shared/src/spatial/microQuantileCell.ts`, `packages/shared/src/index.ts` (one export line), `tests/unit/mosaic-attention.test.ts` (new), `tests/unit/spatial-treemap.test.ts`.

Today a card's place comes only from its X and Y values and its size from its score within its tile. Nothing brings the most important or urgent card to the centre.

- [ ] `attentionPriority.ts` exports `rankAttention(params: { items: readonly MosaicItem[]; scoreById: ReadonlyMap<string, number>; context?: AttentionContext }): Map<string, CardAttention>`.
  - Importance is the card's score scaled to 0..1 among the cards given.
  - Urgency is the strongest signal for the card. Signals come from `context.signals` and from the inventory itself: the fewest `specs.tiers[].remaining` (3 or fewer left; 1 left is the most urgent; reason such as `Only 2 left`). Inventory scarcity is band `cliff`. A card whose vertical matches `context.scarcityAnchor` (see `ScarcityAnchor` in `types/dna.ts`) has its inventory urgency raised by a quarter, clamped to 1.
  - Precedence: a signal's band lifts the card in the skill's order, `safety` > `anchor` > `constraint` > `cliff` > `taste`. A signal with urgency 0.5 or more in a higher band always outranks any signal in a lower band. Within a band, higher `score` wins. Ties break by item id.
  - `score` blends importance and urgency. The urgency share is 0.8 in `crisis_triage`, 0.6 in `express`, 0.4 in `campaign`.
  - Without a context, everything still works from importance and inventory.
  - Bad input is safe: unknown item ids are ignored, `NaN` and out-of-range urgency are clamped, reasons are cut to 60 characters.
  - `actions` by importance: rank 1 gets `['add_to_trip','ask_group','best_date','compare','shortlist','ask_oasis','dismiss']`; ranks 2 to 9 get `['add_to_trip','compare','shortlist','ask_oasis','dismiss']`; ranks 10 to 40 get `['shortlist','compare','dismiss']`; the rest `['shortlist']`. Drop `best_date` when no day in `dateFlexCurve` is cheaper than `offsetDays` 0. Never offer an action that books or pays.
  - Sponsorship is not an input and must not become one.
- [ ] Placement in `buildMicroQuantileTreemap`: the axes stay truthful, and important cards are drawn toward the middle.
  - Attention is worked out over the cards that make the halo, using the same score as today. The top 9 candidates by attention always make the halo.
  - Each halo card has an axis position from 0 to 1 on X and on Y (its rank among the halo cards by value). Cards ranked 1 to 27 are pulled toward 0.5 by a share that falls smoothly from 0.9 (rank 1) to 0 (rank 28). Then tiles and cells are cut by these pulled positions instead of raw values.
  - The pull never crosses the middle: a card right of the centre line has at least the median X value, a card left of it at most the median. Same for Y with up meaning more. Among cards that are not pulled, today's order guarantees hold exactly.
  - Rank 1 lands in the centre tile. `leadItemId` names it.
  - `xBreakpoints` and `yBreakpoints` are computed from the cards that were not pulled, so the numbers on the axes describe the bulk of the cards.
- [ ] Size: attention weights the areas. The lead card is the largest card in the whole mosaic, at least 2.5 times the median card's area; ranks 2 to 9 are each at least 1.4 times the median. No card gets smaller than about 60% of the smallest today, 100% coverage, no overlaps, and the median aspect ratio stays under 1.65.
- [ ] Every `LayoutRect` carries `attention`.
- [ ] Stability: a weight nudge of 8% keeps at least 92% of the shared cards in the same cell (existing test). Placement is deterministic.
- [ ] Speed: the default 306-card layout takes at most 1.5 times as long as before. Measure both and report the numbers.
- [ ] Update only the order assertions in `spatial-treemap.test.ts` that the pull changes on purpose; keep them as strong as the new rules allow (exclude cards with `attention.rank <= 27`). New tests cover each rule above with real catalog items.

**Interfaces:** Consumes `attentionTypes.ts`. Produces `LayoutRect.attention`, `TreemapLayoutResult.leadItemId`, honouring `TreemapWorkerRequest.attention`. `treemap.worker.ts` passes requests through and should need no change.

## Task 3: Subscriptions in the Mac app over ACP

**Owns:** `apps/desktop-electron/src/subscriptions/*` (new), `apps/desktop-electron/src/preload.ts` (add `subscriptions`), `apps/desktop-electron/src/main.ts` (one register call and dispose), `apps/desktop-electron/src/ai/providerDrivers.ts`, `apps/desktop-electron/src/ai/liveHealthCheck.ts`, `tests/unit/acp-subscriptions.test.ts` (new), `tests/fixtures/fake-acp-agent.mjs` (new), `tests/unit/byos-isolation-vault.test.ts`.

Implements `SubscriptionsBridge` from `packages/shared/src/governance/subscriptions.ts` exactly.

Facts checked on this computer today:
| Subscription | Command | Sign-in method id | Notes |
|---|---|---|---|
| chatgpt | `codex-acp` (npm `@agentclientprotocol/codex-acp` 1.11.0, the version tested here) | `chat-gpt` | connector; needs the `codex` app; read-only mode exists |
| gemini | `agy acp` | `oauth-personal` | `plan` mode exists |
| grok | `grok --no-auto-update agent stdio` | `cached_token`, then `grok.com` | |
| cursor | `cursor-agent acp` | `cursor_login` | `ask` mode exists |
| claude | `claude-agent-acp` (npm `@agentclientprotocol/claude-agent-acp` 0.119.2) | whatever it advertises | connector, not installed here; needs the `claude` app; set `CLAUDE_CODE_EXECUTABLE` to the user's own `claude` |

Protocol (agentclientprotocol.com, version 1): newline-delimited JSON-RPC 2.0 on stdin and stdout.
- `initialize {protocolVersion:1, clientInfo:{name,version}, clientCapabilities:{fs:{readTextFile:false,writeTextFile:false},terminal:false}}` returns `authMethods`, `agentCapabilities`.
- `authenticate {methodId}`. Error code `-32000` from `session/new` means signed out. Auth methods of type `terminal` can't run this way: report the command for the person to run instead.
- `session/new {cwd, mcpServers:[]}` returns `{sessionId, configOptions, modes, models}`.
- `session/set_config_option {sessionId, configId, value}` returns the full new `configOptions`. `session/set_mode {sessionId, modeId}`.
- `session/prompt {sessionId, prompt:[{type:'text',text}]}` returns `{stopReason}`. Text arrives in `session/update` notifications as `update.sessionUpdate === 'agent_message_chunk'` with `content.text`; ignore thought chunks.
- `session/request_permission` is a request from the agent: always answer with its `reject_once` option, or `{outcome:{outcome:'cancelled'}}` when there is none.
- `session/cancel {sessionId}` is a notification. `session/close` only when advertised.
- **Complete model list:** the entry of `configOptions` whose `category` is `model` (options may be grouped one level deep). The older `models.availableModels` is incomplete: use it only when there is no such option. Efforts: the entry whose `category` is `thought_level`, read after the model is set.

- [ ] A small hand-written ACP client: spawn, line framing across chunks, request ids, timeouts, exit and spawn errors that reject everything in flight, no unhandled rejections, stderr kept short for error text only.
- [ ] Finding programs: apps opened from Finder get a tiny PATH. Ask the login shell once for its PATH (`$SHELL -ilc`, 5 second limit, marker around the value), add the usual folders, and look for executables yourself. Never pass renderer text to a shell. Commands and arguments come only from a fixed table.
- [ ] `list()` is cheap: for subscriptions not connected in Oasis it only checks that the programs exist (`not_installed`, `needs_connector`, `available`). Connected ones are kept in `<userData>/subscriptions.json` (ids only, no secrets) and checked for real. Model lists are cached for the life of the app; `list(true)` reloads them.
- [ ] `connect()`: start, sign in through the provider's own browser flow when signed out (5 minute limit), load models, remember it. `disconnect()`: forget it and stop its program; never sign the person out of the provider.
- [ ] `installConnector()`: only for `claude` and `chatgpt`, runs `npm install --prefix <userData>/acp-connectors --ignore-scripts --no-audit --no-fund <name>@<version>` with the fixed names and versions above, then re-checks. Look for connectors there first and then on PATH. **Do not run this for real**; test it with an injected runner.
- [ ] Prompting: one program per subscription, a fresh session per prompt so trips and people never mix, and a spare session per recent choice made ahead of time (`prewarm`, and again after each prompt; at most 3 spares) so replies start sooner. Set the strictest mode offered (read-only, plan or ask), then the model, then the effort. Send `system`, a blank line and `text` as one turn. Stream text through `oasis:subscriptions:chunk`.
- [ ] Safety: the working folder is an empty private folder (`0700`) made for this. If the agent starts a tool call whose kind is not `think`, `search` or `fetch`, cancel the turn and return an error. Clean the environment with the existing `buildIsolatedChildEnv` rules for `CLAUDECODE` and friends, but keep the user's normal home so their existing sign-in is used. Default limits: 20 s, or the request's `timeoutMs` up to 180 s. Validate every argument that comes over IPC (known ids, string lengths up to 200,000, choice shape).
- [ ] `cancel(requestId?)` works during start-up, session set-up and streaming. Programs idle for 10 minutes are stopped; all are stopped on quit.
- [ ] Correct `providerDrivers.ts`: `antigravity` launches `agy acp`, `codex` uses `codex-acp`; delete `buildAcpPromptFrames` and its made-up `session/new {model}` and `sessionId:'active'` along with the made-up usage percentages (report unknown instead of a number). Update the tests that asserted them.
- [ ] Tests run the client against `tests/fixtures/fake-acp-agent.mjs` (a real child process): split and joined lines, signed out then connected, grouped model options, streaming, tool call refused, cancel, timeout, crash mid-prompt, bad IPC input.
- [ ] Then check against the four real programs on this computer: connect, count models, one prompt `Reply with the single word ready.` on the cheapest model of each. That is the only prompt you may send, once or twice per provider. Put the timings in the report.

**Interfaces:** Produces `window.oasisDesktop.subscriptions: SubscriptionsBridge`.

## Task 4: Real models behind the trip orchestrator

**Owns:** `packages/shared/src/governance/*` except `subscriptions.ts`, `skills/oasis-trip-orchestrator/**`, `packages/shared/src/index.ts` (one export line), `tests/unit/v2-skill-schemas.test.ts`, `tests/unit/model-governance-dag.test.ts`, `tests/unit/subscription-executor.test.ts` (new).

Today `ModelGovernanceEngine` accepts an `executor` but nobody passes one, so every answer is built locally and still labelled with a model name that never ran.

- [ ] `GovernanceRequest` gains `commandSource?: 'voice' | 'text'`. `ModelExecutorInvocation` gains `commandKind: CommandKind` and `requestId: string`. Kind: frontier work is `reasoning`; small and fast work is `voice` when spoken, else `utility`.
- [ ] New `subscriptionExecutor.ts` exports `createSubscriptionExecutor(deps: { getChoice: (kind: CommandKind) => CommandModelChoice | null; prompt: (req: SubscriptionPromptRequest) => Promise<SubscriptionPromptResult> }): GovernanceModelExecutor`. No choice for the kind means return `{}` so the built-in answer is used. Time limits: voice 15 s, utility 45 s, reasoning 150 s. A failed or empty prompt also falls back, with a plain-words `note`.
- [ ] `parseModelReply(tier, text, fallback)` in the same file (or its own if long) turns the model's text into a valid `TierYSpatialSteerResult` or `TierZDecisionResult`. It takes the last complete JSON object, with or without code fences, ignoring Freefall command lines before it. It keeps only known fields with the right types, clamps numbers (`salienceNudges` to 0.25 either way, `urgency` and `confidence` to 0..1), limits `mosaicPriorities` to 5 and reasons to 60 characters, and `shortReply` to 160. Missing required fields come from `fallback`. Plain prose with no JSON becomes the `shortReply` or `summary`. It can never lower `tier3GateRequired`: if the fallback says a person must approve, the result does too.
- [ ] `ModelExecutorOutput` gains `answeredBy?: { subscription: SubscriptionId; modelId: string }` and `note?: string`. `Stage4DelegationTrace` gains `answeredBy: { subscription: SubscriptionId; modelId: string } | null` (null means the built-in answer) and `note: string | null`. When a real model answered, the node's `modelId` is that model's.
- [ ] The executor is also used when a quick answer escalates to frontier work; today that path always builds a local answer. Use it for the final synthesis of the compound path as now.
- [ ] `modelGovernanceEngine.ts` is at 393 lines: move code out before adding.
- [ ] The Tier Z prompt has no output contract, so a real model can't know the shape. Add `## Output Contract (TierZDecisionResult)` from `output-contracts.json` and the HUD summary. The Tier Y prompt must stay within 1,200 tokens and never cut the contract or kernel: trim the HUD slice.
- [ ] Skill: add `kernels/freefall-flight.md` (short): the command lines a model may write before its JSON, one per line, run by Oasis as they arrive. Use exactly the grammar of Task 5. Cover the four modes (preview only, check quietly, suggest, do it for me), that numbers `#1…` come from the HUD with #1 the most important card, that paying, booking, cancelling, point transfers and personal data are never commands and always go to the person, and to answer spoken commands with a `say` line of 20 words or fewer first. Loaded for Tier Y whenever the HUD has numbered cards, and for Tier Z.
- [ ] Skill: `SKILL.md` gets a short section 6, "Mosaic and Freefall": `mosaicPriorities` decides which cards sit in the centre, large, with the most one-tap actions; at most 5; urgency follows the precedence order in section 3; reasons are 60 characters of plain words. Section 1's Tier Y list mentions the new kernel. Kernels Y and Z mention `mosaicPriorities`. Bump the version to 2.1.0.
- [ ] `references/output-contracts.json`: optional `mosaicPriorities` in both results (max 5; `ref`, `urgency` 0..1, `reason` max 60), matching `MosaicPriority` in `types/dna.ts`. Update the schema test (there are now 26 files) and check sample outputs with and without it.
- [ ] Tests: kind choice, voice versus text, no choice, failure fallback with note, escalation through the executor, fenced JSON, prose only, command lines before JSON, hostile values, approval never lowered, `answeredBy` null for built-in answers, token budget with 12 numbered cards.

**Interfaces:** Consumes `subscriptions.ts`. Produces `createSubscriptionExecutor`, `parseModelReply`, `trace.answeredBy`, `trace.note`, `GovernanceRequest.commandSource`. The HUD field is `hudSummary.cards: string[]`, each line made by `describeCards` of Task 5.

## Task 5: Freefall commands

**Owns:** `packages/shared/src/handsfree/flightCommands.ts` (new), `packages/shared/src/handsfree/flightMemory.ts` (new), `packages/shared/src/index.ts` (two export lines), `tests/unit/freefall-flight.test.ts` (new).

Freefall runs a model's commands as they stream, one per line, runs simple spoken commands with no model at all, and remembers the last command for a few seconds. These are pure functions: no DOM, no timers, time is passed in.

Grammar, one command per line, verbs lowercase, words separated by spaces, quoted text in double quotes (`\"` escapes a quote):
```
open #3            focus #3           highlight #1 #2 #5      point #3 "Quieter side"
shortlist #3       compare #1 #3      pin #3                  dismiss #4        ask_group #3
axis x price       axis y rating      filter refundable on    filter step_free off
filter pets on     filter fast_wifi on   filter max_price 400   clear_filters
search "quiet beach"   zoom in   zoom out   pan left|right|up|down   next   previous   home
mode suggest|do|preview|quiet    undo    stop    say "Two are under budget."    done "Sorted by price."
```
- [ ] `parseFlightLine(line: string): FlightCommand | null`. Trims, allows a leading `- ` or `> ` and trailing full stop. Returns null for anything else: unknown verbs, missing or extra parts, `#0`, numbers above 999, more than 12 refs, text over 240 characters, axis keys that are not an `AxisKey`. `args` uses these names: `axis` {axis,key}, `filter` {name,value}, `zoom` and `pan` {direction}, `mode` {mode} with the `FreeFallOperatingMode` value (`suggest`=guide, `do`=drive, `preview`=dry_run, `quiet`=background). `search` puts its words in `text`.
- [ ] `class FlightStream { push(chunk: string): FlightCommand[]; end(): FlightCommand[] }`. Chunks split anywhere, including inside `\r\n` and quoted text. Lines run only when complete. Once a line starts with `{` or a code fence, everything after is the JSON contract and yields no commands. `stop` and `done` end the stream: nothing after them is returned. At most 24 commands per stream.
- [ ] `class FlightMemory { remember(command: FlightCommand, nowMs: number): void; resolve(utterance: string, nowMs: number): FlightCommand | null }` for 15 seconds after a command: "again", "do that again", "a little more", "a bit more", "more" repeat it; "a little less", "back a bit", "the other way" reverse `zoom` and `pan` and swap `next` and `previous`; anything else returns null. Only `zoom`, `pan`, `next`, `previous` and `highlight` repeat. After `resolve` succeeds, the 15 seconds start again.
- [ ] `matchInstantCommand(utterance: string): FlightCommand | null`: spoken forms with no model call, whole phrase only, case and punctuation ignored: "next", "next one", "previous", "go home", "start over view", "stop", "stop everything", "undo that", "open three", "open number 3", "shortlist 2", "compare 1 and 3", "compare one two and three", "dismiss four", "add number two to my trip" (pin), "ask the group about 2", "sort by price" (x), "cheapest first" (x price), "only refundable", "only step free", "zoom in a bit". Number words one to twenty.
- [ ] `flightNeedsPerson(command: FlightCommand): boolean` is true for `pin`, `dismiss` and `ask_group` (they change the trip or message people), false for the rest. `flightChangesView(command): boolean` is true for everything except `say`, `done`, `stop`, `point` and `highlight`.
- [ ] `describeCards(cards: readonly NumberedCard[], maxChars = 1200): string[]`: lines such as `#1 Hotel Aria | $420 | Only 2 left`, titles cut to 40 characters with `|`, `"`, `#` and line breaks removed from titles and reasons (they come from outside and must not read as commands), stopping before the limit.
- [ ] Tests cover every line of the grammar, every rejection above, a stream cut at every possible position giving the same commands, and memory expiry at 15,001 ms.

**Interfaces:** Consumes `flightTypes.ts`. Produces the names above, exactly.

## Task 6: Hearing people in the Mac app

**Owns:** `apps/desktop-electron/native/OasisListen.swift` (new), `apps/desktop-electron/src/speech/speechIpcHandlers.ts` (new), `apps/desktop-electron/src/preload.ts` (add `speech`), `apps/desktop-electron/src/main.ts` (one register call), `scripts/build-electron.mjs`, `electron-builder.yml`, `apps/web-pwa/src/components/layer5/useListening.ts`, `tests/unit/mac-speech.test.ts` (new).

The microphone button uses the browser's speech recognition. Inside an Electron app that service doesn't work, and the Mac app is the only place subscriptions work, so today nobody can speak to a real model.

- [ ] `OasisListen.swift`: a small command-line program using `SFSpeechRecognizer` and `AVAudioEngine`. Prints one JSON object per line: `{"type":"ready"}`, `{"type":"partial","text":"…"}`, `{"type":"final","text":"…"}`, `{"type":"error","code":"not-allowed|audio-capture|no-speech|unavailable"}`. On-device recognition whenever `supportsOnDeviceRecognition`. Ends the phrase after 1.2 s without a change, or at 30 s; `no-speech` after 8 s of nothing. Stops cleanly when stdin closes. `--locale en-US`; `--file path` reads a sound file instead of the microphone, for tests. Embeds an Info.plist section with both usage descriptions.
- [ ] Built with `xcrun swiftc -O` in `scripts/build-electron.mjs` on macOS into `dist-electron/oasis-listen` only when the source is newer, with a clear warning and no failure when Swift is missing. Packaged through `extraResources` so it can be executed, and found both packed and unpacked.
- [ ] `electron-builder.yml` `extendInfo`: add `NSSpeechRecognitionUsageDescription`; rewrite both descriptions in plain words ("Oasis listens only while the microphone button is on, so you can speak to it."). Check `build/entitlements.mac.plist` allows the microphone.
- [ ] Bridge `window.oasisDesktop.speech`: `available(): Promise<boolean>`, `start(locale: string): Promise<{ ok: boolean; code?: string }>`, `stop(): Promise<void>`, `onEvent(handler): () => void`. One program at a time, stopped on window close and quit. The locale must match `/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/`.
- [ ] `useListening(onPhrase, options?: { onPartial?: (text: string) => boolean })` uses the Mac bridge when present and available, else the browser as now. Same return shape plus `onDevice: boolean`. `onPartial` gets each partial text; when it returns true the phrase was already handled: stop, and don't call `onPhrase`. No text is logged.
- [ ] Tests: the hook's logic with a fake bridge (partial handled, final once, errors to plain messages, stop), and the IPC handler with a fake child process (line splitting, bad locale, one at a time, exit without final). Also run the built program on a file made with `say -o` and report what happened; macOS may need the person's permission first, so a refusal is not a failure.

**Interfaces:** Produces `useListening` with `onPartial` and `onDevice`, and `window.oasisDesktop.speech`.

## Task 7: The AI models screen

**Owns:** `apps/web-pwa/src/components/governance/*`, `apps/web-pwa/src/state/useCommandModelsStore.ts` (new), `apps/web-pwa/src/ai/subscriptionsBridge.ts` (new), `packages/shared/src/governance/modelSuggestions.ts` (new), its tests, and the model-screen parts of `tests/e2e/*`.

- [ ] `suggestAssignments(infos: readonly SubscriptionInfo[]): CommandModelAssignments` (pure, in shared). First match in order, newest version first within a match: voice `flash, luna, haiku, mini, fast, neon`; utility `neon, sonnet, sol, opus`; reasoning `astra, fable, carbon, opus`. Falls back to the first ready subscription's default model.
- [ ] `useCommandModelsStore`: subscriptions, choices saved in `localStorage` (`oasis-command-models`, validated on load), `refresh`, `connect`, `disconnect`, `installConnector`, `setChoice(kind, choice | null)`, busy and error state per subscription. Kinds the person hasn't chosen use the suggestion and are marked "Suggested". A saved choice whose subscription is off or whose model is gone falls back to the suggestion and says so.
- [ ] The screen (`ProviderHubModal`, titled "AI models") opens on two simple parts: **Subscriptions** (one slim row each for Claude, ChatGPT, Gemini, Grok and Cursor: name, state in plain words, one button: Connect, Sign in, Add connector, Try again or Disconnect; ready ones say how many models) and **Which model does what** (Voice "Quick spoken answers", Everyday "Typed requests and changes to your view", Deep thinking "Hard trade-offs, group plans, points"). Each has a searchable picker with every model of every connected subscription, grouped by subscription, and an effort picker when the model has efforts. A "Try it" button sends one short test and shows the reply and the time to the first word.
- [ ] The four existing tabs stay, behind "Advanced". Example accounts in the pool are labelled as examples.
- [ ] In a browser the screen says that connecting needs the Oasis Mac app, and everything else works.
- [ ] Before "Add connector", say what it downloads and from where. Next to Claude: "Uses Claude Code with your own sign-in."

**Interfaces:** Consumes `SubscriptionsBridge`. Produces `getChoice(kind: CommandKind): CommandModelChoice | null` and `getSubscriptionsBridge(): SubscriptionsBridge | null`.

## Task 8: The mosaic acts on what matters

**Owns:** `apps/web-pwa/src/components/cards/*` except `cardLabels.tsx`, `apps/web-pwa/src/components/canvas/*`, `apps/web-pwa/src/hooks/useTreemapLayout.ts`, `apps/web-pwa/src/hooks/horizonLayout.ts`, `apps/web-pwa/src/state/useSpatialStore.ts`, `apps/web-pwa/src/state/useLayer4Store.ts`, `apps/web-pwa/src/state/attentionSignals.ts` (new), tests for them.

- [ ] `attentionSignals.ts`: `buildAttentionContext()` gathers signals from what Oasis already knows for the active trip: skill priorities (`mosaicPriorities`, kept per trip until replaced or cleared), watcher alerts and expiring points (cliff), disruptions while travelling (anchor), step-free or allergy needs the trip has set (safety), group votes and deadlocks (constraint). Real data only, nothing invented.
- [ ] `useSpatialStore` or a small store next to it: `setMosaicPriorities(tripId, priorities: MosaicPriority[], cards: NumberedCard[])` resolves `#N` and ids; undoable through `commandBus`. Every place that builds a layout passes `attention`.
- [ ] The view opens centred on the lead card, and "Back to the starting view" returns to it. When the lead changes, the view does not jump while the person is moving, hovering or has a card open (reuse the attention governor's damper): it glides only from a resting view, or after an explicit command.
- [ ] `CardActionRow.tsx`: one-tap actions from `rect.attention.actions`, as many as fit, best first: the lead card gets a row of labelled buttons and its reason ("Only 2 left"); ranks 2 to 9 get two labelled plus icons; smaller cards keep icons. `best_date` shows the cheapest nearby day and its saving and applies it to the preview only. `ask_group` stages the card to the trip's group chat for the person to send. `ask_oasis` puts the card in the message box. Nothing is lost for touch or keyboard, and nothing covers the title or price.
- [ ] Numbered cards: `getNumberedCards(): NumberedCard[]`, cards on screen ordered by attention, at most 12.

**Interfaces:** Consumes Tasks 1, 2 and 5's types. Produces `setMosaicPriorities`, `getNumberedCards`, `glideToCard(itemId)`.

## Task 9: Speak and type to real models

**Owns:** `apps/web-pwa/src/components/composer/*`, `apps/web-pwa/src/components/layer5/VoiceHuddleBar.tsx`, `apps/web-pwa/src/state/useGovernanceUiStore.ts`, `apps/web-pwa/src/flight/*` (new), `apps/web-pwa/src/components/hud/useSpatialShortcuts.ts` (Esc twice), tests for them, and one new browser test.

- [ ] The engine gets `createSubscriptionExecutor` with Task 7's `getChoice` and Task 3's bridge. Typed input passes `commandSource: 'text'`, spoken `'voice'`. The HUD summary carries `cards: describeCards(getNumberedCards())`.
- [ ] `flight/runFlight.ts` runs `FlightCommand`s over the mosaic with existing store actions, each through `evaluateFreeFallPolicy` for the current mode: preview shows what would change, quiet does nothing visible, suggest highlights and offers one tap to do it, do-it-for-me does it with undo. `pin`, `dismiss` and `ask_group` from a model always ask first unless the mode is do-it-for-me; `ask_group` always asks. Nothing here can book or pay.
- [ ] Commands run as they stream in. The answer grows in a slim reply pill above the message box with the name of the model that answered, or "Built-in answer" and the note when none did. Badges stop naming models that didn't run.
- [ ] Instant commands (`matchInstantCommand`, `FlightMemory`) run with no model from both typing and speech, and from partial speech as soon as the phrase is unmistakable.
- [ ] `mosaicPriorities` in a reply go to `setMosaicPriorities`.
- [ ] Opening the voice bar prewarms the voice model. Spoken questions get spoken replies (`speechSynthesis`), with a mute button that is remembered. Speaking stops when the person talks or types.
- [ ] Esc twice within 600 ms, or saying "stop", cancels the model, speech and any motion, and says "Stopped".

**Interfaces:** Consumes everything above.
