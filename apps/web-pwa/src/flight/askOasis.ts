import {
  COMMAND_KINDS,
  describeCards,
  FlightStream,
  parseFlightLine,
  type AgentExecutionMode,
  type FlightCommand,
  type GovernanceRequest,
  type NumberedCard,
  type Stage4DelegationTrace,
  type SubscriptionPromptRequest,
} from '@oasis/shared';
import { useTripRegistryStore } from '../runtime/tripRegistry';
import { setMosaicPriorities } from '../state/mosaicAttention';
import { getChoice, getSubscriptionsBridge, useCommandModelsStore } from '../state/useCommandModelsStore';
import { createEngine, useGovernanceUiStore } from '../state/useGovernanceUiStore';
import { visibleReply } from './replyText';
import { beginFlight, haltMotion, recordChange, runModelCommand } from './runFlight';
import { speak, speechTurn, stopSpeaking } from './speech';
import { BLANK_REPLY, useReplyStore } from './useReplyStore';

const HINT_KEY = 'oasis-connect-hint';

/** One question. Everything that arrives for it is dropped once it is no longer the current one. */
interface Run {
  ended: AbortController;
  requestId: string | null;
  cards: readonly NumberedCard[];
  /** The part of that list the model could really see. */
  shown: readonly NumberedCard[];
  ran: Set<string>;
  /** The words of each finished reply, by model. The engine's own copy is shortened, and may be the closing summary. */
  words: Map<string, string>;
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

/** Stops the model, the voice and anything moving. */
export function stopOasis(): void {
  endRun();
  stopSpeaking();
  haltMotion();
  useGovernanceUiStore.getState().clearGuideHighlights();
  // What was already done can still be undone.
  useReplyStore.setState((s) => ({ ...BLANK_REPLY, status: 'stopped', did: s.did }));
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
  useReplyStore.setState({ status: 'thinking', asking });

  const earlier = new Set(run.ran);
  const stream = new FlightStream();
  let text = '';
  const runAll = (commands: FlightCommand[]) => {
    for (const command of commands) {
      if (current !== run) return;
      run.ran.add(keyOf(command));
      // A second try at the same question often repeats what the first one already did.
      if (!earlier.has(keyOf(command))) runModelCommand(command, shown, modeFor(run));
    }
  };
  const take = (chunk: string) => {
    if (current !== run || run.requestId !== req.requestId) return;
    text += chunk;
    runAll(stream.push(chunk));
    const words = visibleReply(text);
    if (words) useReplyStore.setState({ status: 'answering', text: words });
  };

  const off = bridge.onChunk((e) => {
    if (e.requestId === req.requestId) take(e.text);
  });
  try {
    const stopped = new Promise<never>((_, reject) => {
      run.ended.signal.addEventListener('abort', () => reject(new Error('Stopped')), { once: true });
    });
    const result = await Promise.race([bridge.prompt(req), stopped]);
    if (result.ok) {
      const whole = result.text.trimStart();
      const seen = text.trimStart();
      if (whole.startsWith(seen)) take(whole.slice(seen.length));
      // Only a finished reply has a finished last line. A cut-off "open #1" may have been "open #12".
      runAll(stream.end());
      run.words.set(result.modelId || req.choice.modelId, visibleReply(`${result.text}\n`));
    }
    return result;
  } finally {
    off();
    if (run.requestId === req.requestId) run.requestId = null;
  }
}

/** True the one time it is worth saying where to connect a model. */
function shouldHint(): boolean {
  if (COMMAND_KINDS.some((kind) => getChoice(kind))) return false;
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
  const run: Run = { ended: new AbortController(), requestId: null, cards, shown: [], ran: new Set(), words: new Map(), pasted };
  current = run;
  const gov = useGovernanceUiStore.getState();
  // Places just added from a paste are already pointed out.
  if (!pasted) gov.clearGuideHighlights();
  useReplyStore.setState({ ...BLANK_REPLY, status: 'thinking' });

  const trace = await createEngine((prompt) => send(run, prompt), gov.engine.pool).execute(req);
  if (current !== run) return null;
  gov.recordDagTrace(trace);
  steer(run, trace);

  const { answeredBy, note } = trace;
  const mode = modeFor(run);
  const priorities = trace.tierZResult?.mosaicPriorities ?? trace.tierYResult?.mosaicPriorities;
  if (answeredBy && priorities?.length && (mode === 'guide' || mode === 'drive')) {
    recordChange('moved what matters to the middle', () => setMosaicPriorities(req.tripId, priorities, run.shown));
  }
  const text = answeredBy ? run.words.get(answeredBy.modelId) || 'Done.' : builtIn ?? answerAlone(cards, mode);
  useReplyStore.setState({
    status: 'done',
    text,
    asking: null,
    model: answeredBy ? modelName(answeredBy.subscription, answeredBy.modelId) : null,
    note,
    hint: !answeredBy && !note && shouldHint(),
  });
  current = null;
  if (req.commandSource === 'voice') speak(text, askedOn);
  return { ...trace, replyText: text };
}
