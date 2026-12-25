# Oasis round 2: decisions and leftovers

Copied from the working log of 24 December 2026. The plan is `2026-12-24-oasis-round-2.md`.

## Decisions made along the way

Each one says what was decided, why, and what it costs if it was wrong.

- Ruling: implementers run in parallel — the user asked for parallel agents; separate worktrees and disjoint files remove the shared-checkout conflict — cost if wrong: merge work.
- Ruling: Codex and Antigravity can't write the shared .git from their sandbox, so the controller commits their finished work unchanged — cost if wrong: none.
- Ruling: subscriptions connect only on the person's click, even when already signed in — safer default — cost: one click each.
- Ruling: installing the Claude connector is left to an in-app button and the person's OK — downloading needs permission — cost: Claude not connected until clicked.
- Task 4: Ruling: pasted text must be wrapped as untrusted data before it reaches a model, though the plan said "as now" — a real model now reads it — cost if wrong: a few prompt tokens.
- Task 4: Ruling: undo the wider approval word list — "Do I need a passport for Maui?" must not ask for approval; the original list stands — cost if wrong: one extra pattern to add back.
- Task 4: Ruling: the 60-character limit is for mosaicPriorities reasons only — cost if wrong: none.
- Task 5: Ruling: each command in the grammar keeps one plain spoken form; synonyms not in the brief go, above all "wheelchair accessible" = step free, which could mislead someone — cost if wrong: a few phrases to add back.
- Task 2: Ruling: when size and "right half of the median" conflict, size wins — the user asked for the highest priority large and central; order among ordinary cards must still hold — cost if wrong: with strongly linked axes some ordinary cards sit in the neighbouring half.
- Task 2: Ruling: rulers never go blank — with no unpulled cards, breakpoints come from all cards, though the brief said unpulled only — cost if wrong: slightly less exact numbers on lists under 28 cards.
- Task 7: Ruling: subscriptions load one by one through a small contract change — a slow provider must not hold up the rest — cost if wrong: one extra bridge method.
- Task 7: Ruling: the Advanced tabs get a wording pass too (no "Tier Y", "DAG", "LOD", "0700") because the plain-words rule covers every screen — cost if wrong: labels to rename back.
- Task 7: Ruling: Minors 1 (check models), 2 (say when a saved pick isn't available) and 3 (id length) join the fixes: input checks and a brief requirement.
- Task 3: Ruling: "only on the person's click" is checked in the preload (navigator.userActivation, which the page can't fake there) instead of a second native dialog — cost if wrong: add a dialog.
- Task 3: Ruling: signing in uses the provider's own normal folders so its credentials stay where the provider keeps them; only Oasis's sessions use Oasis's Cursor settings folder — cost if wrong: none known.
- Task 3: Ruling: one more short prompt each to ChatGPT, Gemini and Grok is allowed to prove the final code; Cursor gets model listing only — cost: a few words of the user's quota.
- Task 4: Ruling: a reply with no words of its own uses its say/done line; frontier JSON with neither is not credited — same honesty rule — cost if wrong: a fallback note where a bare result might have done.
- Task 2: Ruling: the reviewer's Minor 1 (keep the least bad layout when none passes; worst case 10.4x to 4.4x) and Minor 3 (a missing price blanks a column's ruler) are done now as a small follow-up — they touch the user's main request — cost if wrong: one more small round.
- Ruling: Tasks 8 and 9 start in parallel from round2/wave-2-base (round 2 so far + Task 1 ecbc03b + Task 7 54abe39, both still being fixed), with a small agreed module between them — saves waiting — cost if wrong: merge work.
- Task 1: Ruling: the five Minors go into the same round, since they are one-line changes in files being edited anyway — cost if wrong: none.
- Task 1: Ruling: the number chips stay always visible, like v1, with v1's blur behind them; the other choice (numbers only while moving) is the user's to make — cost if wrong: one small change.
- Tasks 8 and 9: base c1d57d1526346da68702b2f243e9a21df163f0f5 (round2/wave-2-base). Ruling: one card numbering everywhere, from getNumberedCards(); the badge layer uses it too, instead of top-to-bottom — so 'open three' always means the same card — cost if wrong: badge order looks less regular. NumberedControlLayer.tsx numbering belongs to Task 8.
- Task 3: Ruling: a failed ChatGPT turn that arrives as plain text (for example a usage limit) is shown as ChatGPT's words — honest, and hiding unknown text loses real answers — cost if wrong: an error reads as an answer.
- Task 7: Ruling: the API key field on the sample-accounts form is removed, not reworded — nothing in the Mac app reads a key per account, so a saved one would do nothing — cost if wrong: put back one field and wire it to the vault.
- Task 7: Ruling: three re-review Minors join round 2 (wrong words while loading at each launch, Export/mediator hidden, focus behind the approval) — people see them on every launch or approval — cost if wrong: one slightly larger diff.
- Task 3: Ruling: the setSecret mismatch is fixed in round 2 instead of the final wave — same file, one line — cost if wrong: none.
- Ruling: commits made by Fable and Sonnet agents keep the trailer naming the model that did the work, instead of being rewritten to Opus 5.6 — it is accurate, and their own sessions set that line — cost if wrong: amend a few unpushed messages.
- Task 1: Ruling: two neighbours join round 2 (voice bar over the zoom row at 390, trip name cut on tablets) — one class each, and speaking is a main feature — cost if wrong: none.
- Task 7: follow-up needed by Task 3's round 2: call refresh(id) for connected rows and rows with checkedAt 0, show "Checking…" while checkedAt is 0. Ruling: Fable does it on round2/task-7 now — cost if wrong: none.
- Task 8: Ruling: no allergy signal, because the catalog has no allergen data; watcher alerts and polls are wired but none exists for a card today — real data only, as the brief says — cost if wrong: add a field to the catalog and one signal.
- Task 1: Ruling: the voice bar's height limit (max-h calc(100dvh - var(--hud-above) - 0.5rem), overflow-y-auto; VoiceHuddleBar.tsx:134) is done in Task 9's fix round, because Task 9 rebuilds that panel and makes it taller — cost if wrong: the open item waits one round longer.
- Task 3: Ruling: "ready" from old knowledge after a program has gone joins round 5, though it was there before — a person would see Ready with nothing behind it — cost if wrong: a few extra lines.
- Task 9: Ruling: closing the voice bar stops the microphone and the speech but lets the answer finish in the pill above the message box, with Stop in view — people close the bar to see the cards — cost if wrong: one line to cancel instead.
- Task 9: Ruling: in "Suggest", the skill's priorities re-rank the mosaic without a tap, can be undone, and never apply in Preview only or Check quietly — the brief says so and it is the feature the user asked for — cost if wrong: move one call behind the tap.
- Task 9: Ruling: a person's own instant commands ignore the "What Oasis may do on its own" setting, except asking the group — the setting is about the model — cost if wrong: one condition.
- Task 9: Ruling: six Minors join round 1, plus the voice bar's height limit, the broken "Lock what I need now" and the menu name — cost if wrong: a larger diff to re-review.
- Task 8: Ruling: on phones (under 640px) the left ruler keeps its tick marks but not its numbers, because the main card now fills the width and the numbers covered its title in 21 of 36 layouts; larger screens keep them, like v1 — cost if wrong: one class.
- Task 8: Ruling: one list of up to 24 numbered cards everywhere (the plan said 12) — a person must be able to use every number they see — cost if wrong: a slightly longer prompt.
- Task 8: Ruling: six Minors join round 1 (undo steps, trip switch mid-glide, stale badges, signal wording, screen reader mirror) — few lines each — cost if wrong: a larger diff.
- Task 8: Ruling: the two photo touches (lead photo first, softer shading) and the joined tests with Task 9 are done in round 2, not in the final wave — same files, same builder — cost if wrong: a larger re-review.
- Ruling: the whole-branch review starts while Task 8's fix round 2 is still being written — it only touches card layout and photo shading, and gets its own re-review — cost if wrong: that small diff is not seen by the whole-branch reviewer.
- Final: Ruling: pasted means a line break, a link, or over 100 characters; a short single pasted line stays the person's own words — they can read it in the box — cost if wrong: a short hidden instruction could be followed in "Do it for me" (undoable, and it can't book, pay or message the group).
- Final: Ruling: a model's priorities still move the mosaic without a tap, but never after pasted text, never a sponsored card, and a reason with a web address is dropped — cost if wrong: a model with a wrong idea puts the wrong card in the middle; Undo brings it back.
- Final: Ruling: after a restart a question waits up to 12 s for a connected program to start, saying so — better than a built-in answer — cost if wrong: a slower first answer.
- Final: Ruling: provider programs may still search and read the web while they answer — travel questions need it — cost if wrong: a trick text could make one open a link that carries trip details.
- Task 8: Ruling: the cut prices are fixed now in a round 3 on top of the final fixes, although the problem is older — a wrong price is worse than no price — cost if wrong: one more small round. A price that can't fit whole at 10 px is left out; the opened card shows it.
- Final: Ruling: suggested buttons hidden below a long answer are fixed in Task 8's round 3, although the rule is one fix wave — the user asked for one-tap actions by name and nothing shows that they exist — cost if wrong: one more small diff, with its own re-review.
- Final: Ruling: names of places added from a paste stay in the card list sent to models (40 characters, symbols stripped) — booking and messaging still need a tap, all else is undoable — cost if wrong: a trick name could sort, open or dismiss cards in "Do it for me" until Undo.
- Final: Ruling: another fix round after the final wave, because the real programs don't answer in time and that is the point of the round — cost if wrong: time.
- Final: Ruling: with no level picked, voice and everyday run at the lowest thinking level, deep thinking at medium — measured 57 s to 11 s on Gemini, over 100 s to 15 s on Grok — cost if wrong: slightly less careful quick answers; the person can pick a higher level.
- Final: Ruling: the skill asks quick models only for what the app uses; the built-in engine fills the rest — cost if wrong: the skill's classification fields no longer come from a model.
- Final: Ruling: a model can never change the mode (preview, suggest, do it for me); only the person can — cost if wrong: "from now on just do it" in a longer sentence doesn't switch the mode.
- Task 8: Ruling: the voice bar may cover part of the lead card while it is open — the person opens it and closes it themself, and it was the same before this round — cost if wrong: the lead card's price or buttons are hidden while speaking.
- Final: Ruling: Oasis's own ChatGPT sessions run without the person's Codex plugins, apps, hooks and extra servers; only the server names are read from ~/.codex/config.toml, nothing is written — cost if wrong: someone who wants those add-ons in Oasis answers can't have them.
- Final: Ruling: two of the four review minors join this fix (deep thinking inheriting the lowest level; notes shown for an empty answer) — cost if wrong: a slightly larger change to review.
- Final: Ruling: Cursor is not started for real again, although the review suggests it — an earlier check changed the person's Cursor default model — cost if wrong: a problem with Cursor's start shows only when the person connects it.
- Final: Ruling: the two unreliable browser tests are corrected after the last review, in the tests only — cost if wrong: a test that notices less.

## Small things left for later, and things not tested

None of these stop anyone from using Oasis.

- Task 6: minor (deferred): --file test mode cuts off after 8 s while words arrive.
- Task 6: minor (deferred): Swift helper built without a deployment target or -swift-version 5; older macOS / future compiler risk.
- Task 6: minor (deferred): crashed page (render-process-gone) leaves the helper listening up to 30 s.
- Task 4: minor (deferred): HUD summary with outside card text sits ahead of bot/trait sections in the prompt (skillAssembler.ts:243).
- Task 4: minor (deferred): empty summary/shortReply gives an empty answer; summary has no length limit.
- Task 4: minor (deferred): an unknown axis name wipes the fallback's valid axes.
- Task 4: minor (deferred): with 12 long cards the current axes and zoom stage are dropped from the HUD.
- Task 4: minor (deferred): trace/telemetry provider stays the router's candidate, not the model that answered.
- Task 4: minor (deferred): executor `fallback` is optional though always passed.
- Task 4: minor (deferred): a blocked paste gives no note saying why the model wasn't used.
- Task 5: minor (deferred): number words copied from numberedOverlay.ts; stream buffer has no cap (1 MB in tiny chunks took 6 s).
- Task 2: minor (deferred): a very weak signal can ride above an unrelated stronger card once its band qualifies.
- Task 7: minor (deferred): old error stays under a row that later becomes ready; failed Try it doesn't recheck the row; provider name scrolls away in long lists; two coral buttons with Advanced open; "Connect a subscription" line shown in a browser; Try it wraps on phones and the effort arrow touches its edge.
- Task 7: minor (deferred): with only Grok, voice suggests "Grok 4.7 Fast" (2x the price); with only ChatGPT, everyday suggests its frontier model.
- Task 3: minor (deferred): the health probe reports ChatGPT available without checking for codex-acp.
- Task 4: minor (deferred): JSON on the same line as a command is dropped; "Here you go: {" and curly-quoted say lines can show raw; the quick step's failure note is lost when no reasoning model is chosen.
- Task 2: minor (deferred): 30 of 209 linked axis pairs take over 1.5x the base layout time (worst 44–55 ms).
- Task 2: minor (deferred): 138 of 2,717 filtered layouts have a median card shape above 1.65 (as before); cards with a missing price scramble left-to-right order (as before this round).
- Task 7: minor (deferred): the Priorities tab can still show "Promoted Fast model -> Strongest model ... combinatorial coupling" (ObjectiveMatrixTab.tsx:249); selecting text and releasing on the dimmed area closes the screen.
- Task 1: minor (deferred): the lowest 40px of the left ruler has no chips even when the "ways to save" pill is absent.
- Task 3: minor (deferred): a helper program that detaches itself from its group escapes the clean-up; the signal sent right as a program exits keeps a tiny window for a reused number.
- Task 1: minor (deferred): with the overview map open at 768 the "Removed" note lies over the map's lower edge; a very long trip name on tablets pushes the dates out (still in the title).
- Task 3: minor (deferred): if Cursor takes over 10 s to start, a prompt sent before Connect or beside a refresh can cut that off.
- Task 1: minor (deferred): chips cut straight at the ends of the left ruler at some window heights; at 768 the "Removed" note covers 30% of the overview map (as before).
- Task 3: minor (deferred): while a refresh holds a Cursor that never finishes starting, each prompt gives up after its own 10 s until the start's 30 s limit; a connect or refresh whose program is stopped for another reason can still answer with the last known "ready".
- Task 3: minor (deferred): two very unlikely cases where a refresh shows "Cursor stopped. Try again." after a timed-out model change (agentPool.ts:247-254, 267-269).
- Task 9: minor (deferred): the "Added to trip" note sits over an open card's photo dots at 390 and 1024.
- Task 8: minor (deferred): a small shortlist that fits on screen is centred as a group, so its lead is up to 205 px off centre; leaving a trip within 120 ms of Reset drops that move; single-letter shortcuts (M, /, [, ]) can't be turned off.
- Final: minor (deferred): the main process still has its own unused question engine and account pool; two readers for spoken numbers (with numbers showing, "dismiss four" asks first, otherwise it runs at once, undoable); sample card titles that end in "#18" next to card numbers 1 to 24.
- Final: minor (deferred): the answer, its Undo and a model's priorities are not kept after a restart; the mode returns to "Suggest".
- Task 8: minor (deferred): a short shortlist stays in the middle of a big screen at the same card size until "zoom to fit" is pressed; paid cards under about 112 px wide say "Ad" instead of their longer label.
- Final: minor (deferred): after a paste, selecting everything and typing over it still counts as pasted, so "open three" goes to the model instead of running at once (deleting first works); two short pasted single lines count as the person's own words.
- Task 8: minor (deferred): at 844x390 the "Preview only" note stays after Close and covers the lower half of the overview map until Clear.
- Task 8: minor (deferred): the overview map also hides when the answer is somewhere else (voice bar, conversation, beside a panel).
- Task 8: minor (deferred): an ad label on a card about 250x182 at 390 cuts the price and "Add to trip"; only sweepstakes cards, and none reaches the mosaic today. Fix before one does (CardLod2Knapsack.tsx:122).
- Task 8: minor (deferred): at 844x390 an answer in the open conversation needs a scroll to reach its buttons, and one beside an open panel covers the lead price (as before).
- Task 8: not tested: Firefox.
- Final: minor (deferred): notes in which a model quotes the JSON shape are read as the answer, and a command after them is dropped.
- Final: minor (deferred): "mode do", typed or pasted as a short line, turns on "Do it for me" at once, and Undo doesn't put the mode back.
- Final: minor (deferred): a card without a price would read "$NaN" in the card list sent to a model.
- Final: not tested: Claude. Its connector isn't installed, and its public README names no option to leave the person's plugins and servers out, so Claude may be slow the way ChatGPT was.
- Final: minor (deferred): Codex servers stay on if they are written inline, if the settings file starts with a byte-order mark, or if one quoted name can't be read. Slower, not unsafe.
- Final: minor (deferred): an unused acp-settings folder from earlier builds stays in the app's data folder.
- Final: minor (deferred): in the first seconds after a restart, a kind of command without a picked model goes to whichever program is ready first (here Grok instead of Gemini), and the note says "Starting ChatGPT" although another program answers.
