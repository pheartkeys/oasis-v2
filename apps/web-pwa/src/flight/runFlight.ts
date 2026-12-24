import {
  AXIS_META,
  commandBus,
  evaluateFreeFallPolicy,
  flightChangesView,
  FlightMemory,
  flightNeedsPerson,
  FREEFALL_MODE_META,
  type AgentExecutionMode,
  type AxisKey,
  type CameraState,
  type CommandSource,
  type FlightCommand,
  type MosaicItem,
  type NumberedCard,
  type SearchFilters,
} from '@oasis/shared';
import { shareCardToTarget } from '../components/composer/cardChatBridge';
import { useTripRegistryStore } from '../runtime/tripRegistry';
import { getNumberedCards, glideToCard } from '../state/mosaicAttention';
import { useGestureStore } from '../state/useGestureStore';
import { useGovernanceUiStore } from '../state/useGovernanceUiStore';
import { useLayer4Store } from '../state/useLayer4Store';
import { useLayer9Store } from '../state/useLayer9Store';
import { useSpatialStore } from '../state/useSpatialStore';
import { useReplyStore } from './useReplyStore';

/** The parts of the camera a command can use. The app hands them over when the mosaic starts. */
export interface FlightCamera {
  stepZoom: (direction: -1 | 1) => void;
  resetCamera: () => void;
  glideTo: (camera: CameraState) => void;
}

let camera: FlightCamera | null = null;
export function setFlightCamera(next: FlightCamera): void {
  camera = next;
}

/** "Again" and "a bit more" work after any command, whoever gave it. */
export const flightMemory = new FlightMemory();

const PAN: Record<string, [number, number]> = { left: [260, 0], right: [-260, 0], up: [0, 220], down: [0, -220] };
const FILTERS: Record<string, [keyof SearchFilters, string]> = {
  refundable: ['onlyRefundable', 'refundable'],
  step_free: ['onlyStepFree', 'step-free'],
  pets: ['onlyCabinPetOk', 'pet-friendly'],
  fast_wifi: ['onlyFastWifi', 'fast Wi-Fi'],
};
const CARD_WORDS: Partial<Record<FlightCommand['verb'], (titles: string) => string>> = {
  open: (t) => `open ${t}`,
  focus: (t) => `show ${t}`,
  point: (t) => `point out ${t}`,
  highlight: (t) => `point out ${t}`,
  shortlist: (t) => `shortlist ${t}`,
  compare: (t) => `compare ${t}`,
  pin: (t) => `add ${t} to your trip`,
  dismiss: (t) => `dismiss ${t}`,
  ask_group: (t) => `ask the group about ${t}`,
};

/** What a command does, in the words a person would use. */
function describe({ verb, args, text }: FlightCommand, items: MosaicItem[]): string {
  const cardWords = CARD_WORDS[verb];
  if (cardWords) return cardWords(items.map((i) => i.title).join(' and '));
  switch (verb) {
    case 'axis': return `sort by ${AXIS_META[args.key as AxisKey].label.toLowerCase()}`;
    case 'filter':
      if (args.name === 'max_price') return `show only under $${args.value}`;
      return `${args.value === 'on' ? 'show only' : 'stop showing only'} ${FILTERS[args.name][1]}`;
    case 'clear_filters': return 'clear the filters';
    case 'search': return `search for “${text}”`;
    case 'zoom': return `zoom ${args.direction}`;
    case 'pan': return `move ${args.direction}`;
    case 'home': return 'go back to the starting view';
    case 'mode': return `switch to “${FREEFALL_MODE_META[args.mode as AgentExecutionMode].label}”`;
    case 'undo': return 'undo the last change';
    default: return `go to the ${verb} card`;
  }
}

const sentence = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** The cards a command names, or null when one of them isn't on the list. */
function namedItems({ refs }: FlightCommand, cards: readonly NumberedCard[]): MosaicItem[] | null {
  const { items } = useSpatialStore.getState();
  const found = refs.map((n) => items.find((i) => i.id === cards.find((c) => c.n === n)?.itemId));
  return found.every((i) => i !== undefined) ? (found as MosaicItem[]) : null;
}

export function haltMotion(): void {
  // Two presses in a row is the bus's own emergency stop. It ends every glide, whoever started it.
  const now = Date.now();
  commandBus.handleEscapePress(now - 1);
  commandBus.handleEscapePress(now);
}

function step(direction: -1 | 1): void {
  const sp = useSpatialStore.getState();
  const cards = getNumberedCards();
  if (!cards.length) return;
  const at = cards.findIndex((c) => c.itemId === (sp.focusedItemId ?? lastShown));
  const next = cards[at < 0 ? (direction > 0 ? 0 : cards.length - 1) : (at + direction + cards.length) % cards.length];
  if (sp.focusedItemId) sp.setFocusedItem(next.itemId, sp.focusedLod ?? 3);
  else show(next.itemId);
}

let lastShown: string | null = null;
function show(itemId: string): void {
  lastShown = itemId;
  glideToCard(itemId);
}

function execute(command: FlightCommand, items: MosaicItem[], source: CommandSource): void {
  const { verb, args, text } = command;
  const sp = useSpatialStore.getState();
  const gov = useGovernanceUiStore.getState();
  const [item] = items;
  switch (verb) {
    case 'open': return sp.setFocusedItem(item.id, 3);
    case 'focus': return show(item.id);
    case 'point': return gov.setGuideHighlights([item.id], text);
    case 'highlight': return gov.setGuideHighlights(items.map((i) => i.id));
    case 'shortlist': return void useGestureStore.getState().addToShortlist(item, source);
    case 'compare': return sp.openCompareOverlay(items.map((i) => i.id));
    case 'pin': return sp.pinTripSegment(item, {}, source);
    case 'dismiss': return void useLayer4Store.getState().eliminateItemScoped(item, 'just_this_one', source);
    case 'ask_group': {
      const reg = useTripRegistryStore.getState();
      const user = reg.getActiveUser();
      const actor = { peerId: user.id, displayName: user.name, role: user.role, archetype: reg.activeArchetype };
      shareCardToTarget(reg.getActiveRuntime(), actor, item, '#trip-general', `What do you all think of ${item.title}?`);
      return sp.setToast('Sent to #trip-general');
    }
    case 'axis': {
      const key = args.key as AxisKey;
      return sp.setAxes(args.axis === 'x' ? key : sp.xAxis, args.axis === 'y' ? key : sp.yAxis, source);
    }
    case 'filter':
      return sp.updateFilters(
        args.name === 'max_price' ? { maxPrice: Number(args.value) } : { [FILTERS[args.name][0]]: args.value === 'on' },
        source,
      );
    case 'clear_filters': return sp.resetFilters(source);
    case 'search': return sp.updateFilters({ query: text ?? '' }, source);
    case 'zoom': return camera?.stepZoom(args.direction === 'in' ? 1 : -1);
    case 'pan': {
      const [dx, dy] = PAN[args.direction];
      return camera?.glideTo({ ...sp.camera, x: sp.camera.x + dx, y: sp.camera.y + dy });
    }
    case 'home': return camera?.resetCamera();
    case 'next': return step(1);
    case 'previous': return step(-1);
    case 'mode': return gov.setAgentExecutionMode(args.mode as AgentExecutionMode);
    case 'undo': return sp.undoActiveTrip();
    case 'stop': return haltMotion();
    case 'say':
    case 'done':
  }
}

// ---- Undoing what a model did ----

/** This answer's own entries in the trip's undo list, by position, and the view as it was before. */
let marks = new Map<number, string | null>();
let before: Pick<ReturnType<typeof useSpatialStore.getState>, 'focusedItemId' | 'focusedLod' | 'compareOverlayOpen' | 'camera'> | null = null;
let movedCamera = false;
const history = () => commandBus.getTripHistorySnapshot(useSpatialStore.getState().activeTripId);

export function beginFlight(): void {
  marks = new Map();
  before = null;
  movedCamera = false;
}

/** Makes a change that one tap on Undo takes back. */
export function recordChange(label: string, change: () => void): void {
  const { focusedItemId, focusedLod, compareOverlayOpen, camera: view } = useSpatialStore.getState();
  before ??= { focusedItemId, focusedLod, compareOverlayOpen, camera: view };
  const { undoCount } = history();
  change();
  // ponytail: positions stop growing at the bus's 100-entry cap, so there Undo takes back only the newest change.
  const now = history();
  if (now.undoCount > undoCount) marks.set(now.undoCount, now.lastUndoLabel);
  useReplyStore.setState((s) => ({ did: [...s.did, sentence(label)] }));
}

export function undoFlight(): void {
  const sp = useSpatialStore.getState();
  let at = history();
  // Stops at the first change that isn't this answer's, so a person's own work is never taken back.
  while (at.undoCount > 0 && marks.get(at.undoCount) === at.lastUndoLabel) {
    marks.delete(at.undoCount);
    commandBus.undo(sp.activeTripId);
    at = history();
  }
  if (before) {
    if (!before.compareOverlayOpen && sp.compareOverlayOpen) sp.closeCompareOverlay();
    if (sp.focusedItemId !== before.focusedItemId) sp.setFocusedItem(before.focusedItemId, before.focusedLod);
    if (movedCamera) camera?.glideTo(before.camera);
  }
  sp.setToast(marks.size ? 'Undid what I could. Your own changes since then are kept.' : 'Undone');
  beginFlight();
  useReplyStore.setState({ did: [] });
}

// ---- Who may do what ----

const MOVES_CAMERA: ReadonlySet<string> = new Set(['focus', 'zoom', 'pan', 'next', 'previous', 'home']);

function perform(command: FlightCommand, items: MosaicItem[], source: CommandSource): void {
  flightMemory.remember(command, Date.now());
  if (!flightChangesView(command) || command.verb === 'ask_group') return execute(command, items, source);
  if (MOVES_CAMERA.has(command.verb)) movedCamera = true;
  recordChange(describe(command, items), () => execute(command, items, source));
}

let offerSeq = 0;
function offer(command: FlightCommand, items: MosaicItem[], cards: readonly NumberedCard[]): void {
  const kind = flightNeedsPerson(command) || command.verb === 'mode' ? 'person' : 'view';
  const words = describe(command, items);
  useReplyStore.setState((s) => {
    const open = kind === 'view' ? s.offers.find((o) => o.kind === 'view') : undefined;
    if (!open) {
      const id = `offer-${(offerSeq += 1)}`;
      return { offers: [...s.offers, { id, label: sentence(words), commands: [command], cards, kind }] };
    }
    const sorts = command.verb === 'axis' && open.commands.at(-1)?.verb === 'axis';
    const label = `${open.label}${sorts ? words.replace(/^sort by/, ' and') : `, ${words}`}`;
    const longer = { ...open, label, commands: [...open.commands, command] };
    return { offers: s.offers.map((o) => (o === open ? longer : o)) };
  });
}

/**
 * Runs a command a person gave themselves. "What Oasis may do on its own" is about Oasis, so it doesn't
 * apply here, but a message to other people still waits for a tap.
 */
export function runOwnCommand(command: FlightCommand): void {
  const cards = getNumberedCards();
  const items = namedItems(command, cards);
  if (!items) {
    const missing = command.refs.find((n) => !cards.some((c) => c.n === n)) ?? command.refs[0];
    return useSpatialStore.getState().setToast(`There’s no card ${missing} on screen`);
  }
  if (command.verb !== 'ask_group') {
    flightMemory.remember(command, Date.now());
    return execute(command, items, 'human');
  }
  offer(command, items, cards);
  useReplyStore.setState((s) => (s.status === 'thinking' || s.status === 'answering' ? s : { status: 'done' }));
}

/** Runs a command from a model's answer, as far as the chosen mode lets it. */
export function runModelCommand(command: FlightCommand, cards: readonly NumberedCard[], mode: AgentExecutionMode): void {
  const { verb, args } = command;
  if (verb === 'say' || verb === 'done') return;
  if (verb === 'stop') return haltMotion();
  if (verb === 'axis' && useSpatialStore.getState()[args.axis === 'x' ? 'xAxis' : 'yAxis'] === args.key) return;
  // A number that wasn't on the list the model was given is a guess.
  const items = namedItems(command, cards);
  if (!items) return;
  const changes = flightChangesView(command);
  const decision = evaluateFreeFallPolicy({
    mode,
    toolName: verb,
    mutatesState: changes,
    autonomyTier: flightNeedsPerson(command) ? 2 : 1,
    guideModeBehavior: changes ? 'convert_to_spotlight' : 'allow',
    isBackgroundSafe: false,
    args: { ...args },
  });
  if (decision.outcome === 'dry_run_preview' && decision.ghostDiff) {
    const summary = sentence(describe(command, items));
    return useLayer9Store.getState().recordDryRunDiff({ ...decision.ghostDiff, summary });
  }
  if (decision.allowExecute && verb !== 'ask_group') return perform(command, items, 'ai_mcp');
  if (decision.outcome === 'staged_in_guide_mode' || decision.allowExecute) {
    offer(command, items, cards);
    if (!items.length) return;
    const gov = useGovernanceUiStore.getState();
    gov.setGuideHighlights([...gov.guideHighlightedIds, ...items.map((i) => i.id)], gov.guideRationale);
  }
}

/** The tap an offer was waiting for. */
export function acceptOffer(id: string): void {
  const { offers } = useReplyStore.getState();
  const found = offers.find((o) => o.id === id);
  if (!found) return;
  useReplyStore.setState({ offers: offers.filter((o) => o !== found) });
  for (const command of found.commands) {
    const items = namedItems(command, found.cards);
    if (items) perform(command, items, 'human');
  }
  if (offers.length === 1) useGovernanceUiStore.getState().clearGuideHighlights();
}
