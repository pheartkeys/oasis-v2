import {
  describeCards,
  failureNote,
  FlightStream,
  parseFlightLine,
  type AgentExecutionMode,
  type CommandKind,
  type FlightCommand,
  type GovernanceRequest,
  type NumberedCard,
  type Stage4DelegationTrace,
  type SubscriptionPromptRequest,
} from '@oasis/shared';
import { useTripRegistryStore } from '../runtime/tripRegistry';
import { setMosaicPriorities } from '../state/mosaicAttention';
import { getChoice, getSubscriptionsBridge, startingName, useCommandModelsStore, waitForChoice } from '../state/useCommandModelsStore';
import { createEngine, useGovernanceUiStore } from '../state/useGovernanceUiStore';
import { useLayer9Store } from '../state/useLayer9Store';
import { beginFlight, closingWords, recordChange } from './flightRecord';
import { visibleReply } from './replyText';
import { haltMotion, runModelCommand } from './runFlight';
import { speak, speechTurn, stopListening, stopSpeaking } from './speech';
import { BLANK_REPLY, useReplyStore } from './useReplyStore';

const HINT_KEY = 'oasis-connect-hint';
/** How long a question waits for a connected subscription that is still starting. */
const START_WAIT_MS = 12_000;

/** What one model gave back: words, commands or both. */
interface ModelReply {
  modelId: string;
  name: string;
  /** Its own words in full. The engine's copy is shortened, and may be the closing summary. */
  words: string;
  /** False when it broke off part way. */
  finished: boolean;
}

/** One question. Everything that arrives for it is dropped once it is no longer the current one. */
interface Run {
  ended: AbortController;
  requestId: string | null;
  cards: readonly NumberedCard[];
  /** The part of that list the model could really see. */
  shown: readonly NumberedCard[];
  ran: Set<string>;
  replies: ModelReply[];
  /** One question waits once for a program to start, however many models it goes on to ask. */
  waited: boolean;
  /** What to say when that wait was for nothing. */
  startNote: string | null;
  /** Why the last model it asked didn't answer, and what helps. */
  why: string | null;
  /** Pasted text can't be trusted to act on its own, whatever the mode. */
  pasted: boolean;
}

let current: Run | null = null;

function endRun(): void {
  const run = current;
  current = null;
  if (!run) return;
  run.ended.abort();
  if (run.requestId) void getSubscriptionsBridge()?.cancel(run.requestId).catch(() => {});
}

/** Stops the model, the voice and anything moving. When no answer is on its way, a finished one stays on screen. */
export function quietOasis(): void {
  stopSpeaking();
  haltMotion();
  if (!current) return;
  endRun();
  useGovernanceUiStore.getState().clearGuideHighlights();
  // What was already done can still be undone.
  useReplyStore.setState((s) => ({ ...BLANK_REPLY, status: 'stopped', did: s.did }));
}

/** The Stop button, Esc twice, or "stop" and nothing more: Oasis stops listening too. */
export function stopOasis(): void {
  stopListening();
  quietOasis();
}

// An answer belongs to one person's view of one trip, and so do its offers.
useTripRegistryStore.subscribe((s, prev) => {
  if (s.activeTripId === prev.activeTripId && s.activeUserId === prev.activeUserId) return;
  endRun();
  stopSpeaking();
  beginFlight();
  useReplyStore.getState().dismiss();
});

const keyOf = (c: FlightCommand) => JSON.stringify([c.verb, c.refs, c.args, c.text]);

function commandsIn(reply: string): FlightCommand[] {
  const stream = new FlightStream();
  return [...stream.push(reply), ...stream.end()];
}

const modeFor = (run: Run): AgentExecutionMode => {
  const mode = useGovernanceUiStore.getState().agentExecutionMode;
  return run.pasted && mode === 'drive' ? 'guide' : mode;
};

function modelName(subscription: string, modelId: string): string {
  const { subscriptions } = useCommandModelsStore.getState();
  return subscriptions.find((s) => s.id === subscription)?.models.find((m) => m.id === modelId)?.name ?? modelId;
}

/** Sends one prompt for this question, running commands and growing the words as they arrive. */
async function send(run: Run, req: SubscriptionPromptRequest) {
  const bridge = getSubscriptionsBridge();
  if (current !== run || !bridge) throw new Error('Nobody is waiting for this');
  run.requestId = req.requestId;
  // Long lists are cut to fit, so go by what the model can really see.
  const lines = describeCards(run.cards);
  const shown = run.cards.filter((_, i) => i < lines.length && req.system.includes(JSON.stringify(lines[i])));
  run.shown = shown;
  const asking = modelName(req.choice.subscription, req.choice.modelId);
  useReplyStore.setState({ status: 'thinking', starting: null, asking });

  const earlier = new Set(run.ran);
  const seen: string[] = [];
  const stream = new FlightStream();
  const reply: ModelReply = { modelId: req.choice.modelId, name: asking, words: '', finished: false };
  let text = '';
  const runAll = (commands: FlightCommand[]) => {
    for (const command of commands) {
      if (current !== run) return;
      const key = keyOf(command);
      seen.push(key);
      run.ran.add(key);
      // A second try at the same question often repeats what the first one already did.
      if (!earlier.has(key)) runModelCommand(command, shown, modeFor(run));
    }
  };

  const off = bridge.onChunk((e) => {
    if (e.requestId !== req.requestId || current !== run || run.requestId !== req.requestId) return;
    text += e.text;
    runAll(stream.push(e.text));
    reply.words = visibleReply(text);
    if (reply.words) useReplyStore.setState({ status: 'answering', text: reply.words });
  });
  try {
    const stopped = new Promise<never>((_, reject) => {
      run.ended.signal.addEventListener('abort', () => reject(new Error('Stopped')), { once: true });
    });
    const result = await Promise.race([bridge.prompt(req), stopped]);
    run.why = failureNote(result, req.choice);
    if (result.ok) {
      // Runs what hasn't run yet: all of it when nothing streamed. Only a finished reply has a finished last line,
      // since a cut-off "open #1" may have been "open #12".
      const all = commandsIn(result.text);
      if (seen.every((key, i) => all[i] && keyOf(all[i]) === key)) runAll(all.slice(seen.length));
      reply.words = visibleReply(`${result.text}\n`, true) || reply.words;
      reply.finished = true;
      if (result.modelId) {
        reply.modelId = result.modelId;
        reply.name = modelName(req.choice.subscription, result.modelId);
      }
    }
    return result;
  } finally {
    off();
    if (!reply.finished) reply.words ||= visibleReply(text, true);
    if (reply.words || seen.length) run.replies.push(reply);
    if (run.requestId === req.requestId) run.requestId = null;
  }
}

/** The model for this question. Right after a launch, that can mean waiting for one that is still starting. */
async function chooseModel(run: Run, kind: CommandKind) {
  if (run.waited) return getChoice(kind);
  run.waited = true;
  let waitedFor: string | null = null;
  const choice = await waitForChoice(kind, run.ended.signal, START_WAIT_MS, (starting) => {
    waitedFor = starting;
    useReplyStore.setState({ starting });
  });
  const still = startingName(kind);
  if (!choice && waitedFor) run.startNote = still ? `${still} is still starting. Ask again in a moment.` : `${waitedFor} didn’t start.`;
  return choice;
}

/** True the one time it is worth saying where to connect a model. Never when one is connected, or may turn out to be. */
function shouldHint(): boolean {
  const { subscriptions, loaded } = useCommandModelsStore.getState();
  if (subscriptions.some((s) => s.connected) || (getSubscriptionsBridge() && !loaded)) return false;
  try {
    if (localStorage.getItem(HINT_KEY)) return false;
    localStorage.setItem(HINT_KEY, '1');
  } catch {
    /* private mode: saying it again is fine */
  }
  return true;
}

/** Moves the axes to what the answer's data asks for. That data can be Oasis's own guess, so a model's commands win. */
function steer(run: Run, trace: Stage4DelegationTrace): void {
  if ([...run.ran].some((key) => key.startsWith('["axis"'))) return;
  const { xAxis, yAxis } = trace.tierYResult?.spatialSteer ?? {};
  for (const line of [xAxis && `axis x ${xAxis}`, yAxis && `axis y ${yAxis}`]) {
    const command = line ? parseFlightLine(line) : null;
    if (command) runModelCommand(command, run.shown, modeFor(run));
  }
}

/** What Oasis says and does without a model: points out the cards that matter most, if it may. */
function answerAlone(cards: readonly NumberedCard[], mode: AgentExecutionMode): string {
  const refs = cards.slice(0, 3).map((c) => c.n);
  if (!refs.length || (mode !== 'guide' && mode !== 'drive')) return 'On my own I can sort, filter and open cards.';
  runModelCommand({ verb: 'highlight', refs, args: {}, text: null, raw: '' }, cards, mode);
  return 'I’ve pointed out a few good fits for your trip.';
}

/**
 * Asks Oasis one question. Shows at once that it was heard, then grows the answer. Returns null when the
 * person stopped it or asked something else before it finished.
 */
export async function askOasis(
  req: GovernanceRequest,
  { cards, builtIn, pasted = false }: { cards: readonly NumberedCard[]; builtIn?: string; pasted?: boolean },
): Promise<Stage4DelegationTrace | null> {
  endRun();
  stopSpeaking();
  const askedOn = speechTurn();
  beginFlight();
  const run: Run = { ended: new AbortController(), requestId: null, cards, shown: [], ran: new Set(), replies: [], waited: false, startNote: null, why: null, pasted };
  current = run;
  const gov = useGovernanceUiStore.getState();
  // Places just added are already pointed out, and `builtIn` says so.
  if (!builtIn) gov.clearGuideHighlights();
  useLayer9Store.getState().clearDryRunDiffs();
  useReplyStore.setState({ ...BLANK_REPLY, status: 'thinking' });

  try {
    return await answer(run, req, askedOn, builtIn);
  } catch {
    if (current !== run) return null;
    endRun();
    const text = 'Something went wrong. Please ask again.';
    // What was already done can still be undone.
    useReplyStore.setState((s) => ({ ...BLANK_REPLY, status: 'done', text, did: s.did }));
    if (req.commandSource === 'voice') speak(text, askedOn);
    return null;
  }
}

/** Gets the answer from a model, or from Oasis itself, and puts it on screen. */
async function answer(run: Run, req: GovernanceRequest, askedOn: number, builtIn?: string): Promise<Stage4DelegationTrace | null> {
  const gov = useGovernanceUiStore.getState();
  const engine = createEngine((prompt) => send(run, prompt), gov.engine.pool, (kind) => chooseModel(run, kind));
  const trace = await engine.execute(req);
  if (current !== run) return null;
  gov.recordDagTrace(trace);

  const { answeredBy } = trace;
  // The engine names nobody for a reply it can't use as data. If that reply had words or did things, it was still the answer.
  const reply = answeredBy
    ? run.replies.findLast((r) => r.finished && r.modelId === answeredBy.modelId)
    : run.replies.at(-1);
  const model = answeredBy ? modelName(answeredBy.subscription, answeredBy.modelId) : reply?.name ?? null;
  // Without a usable reply the data is Oasis's own guess, which must not pass for the model's.
  if (answeredBy || !reply) steer(run, trace);
  const mode = modeFor(run);
  const priorities = trace.tierZResult?.mosaicPriorities ?? trace.tierYResult?.mosaicPriorities;
  if (answeredBy && !run.pasted && priorities?.length && (mode === 'guide' || mode === 'drive')) {
    recordChange('Moved what matters to the middle', () => setMosaicPriorities(req.tripId, priorities, run.shown));
  }
  const text = model
    ? reply?.words || builtIn || closingWords(reply?.finished ?? true)
    : builtIn ?? answerAlone(run.cards, mode);
  let { note } = trace;
  const because = (what: string) => [what, run.why].filter(Boolean).join(' ');
  if (answeredBy) note = note && because('Deep thinking didn’t answer.');
  else if (reply) note = reply.finished ? null : because('It didn’t finish.');
  else note ??= run.startNote;
  useReplyStore.setState({
    status: 'done',
    text,
    starting: null,
    asking: null,
    model,
    note,
    hint: !model && !note && shouldHint(),
  });
  current = null;
  if (req.commandSource === 'voice') speak(text, askedOn);
  return { ...trace, replyText: text };
}
