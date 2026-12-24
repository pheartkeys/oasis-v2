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
import { recordChange, undoLastChange } from './flightRecord';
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

/** A model's search text, short enough to read in full and unable to pass for part of a label. It searches for just this. */
const cleanText = (text: string | null) => (text ?? '').replace(/[\p{C}“”"]/gu, '').replace(/\s+/g, ' ').trim();
const searchWords = (text: string | null) => cleanText(text).slice(0, 40).trim();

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
    case 'search': return `search for “${searchWords(text)}${cleanText(text).length > 40 ? '…' : ''}”`;
    case 'zoom': return `zoom ${args.direction}`;
    case 'pan': return `move ${args.direction}`;
    case 'home': return 'go back to the starting view';
    case 'mode': return `switch to “${FREEFALL_MODE_META[args.mode as AgentExecutionMode].label}”`;
    case 'undo': return 'undo the last change';
    default: return `go to the ${verb} card`;
  }
}

const sentence = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** Everything a tap will do. The one part a model words freely, its search text, comes last. */
function labelFor(commands: readonly FlightCommand[], cards: readonly NumberedCard[]): string {
  const words = (list: readonly FlightCommand[]) => list.map((c) => describe(c, namedItems(c, cards) ?? []));
  const pick = (verb: FlightCommand['verb']) => commands.filter((c) => c.verb === verb);
  const sorts = words(pick('axis')).join(' and ').replaceAll(' and sort by ', ' and ');
  const rest = words(commands.filter((c) => c.verb !== 'axis' && c.verb !== 'search'));
  return sentence([sorts, ...rest, ...words(pick('search'))].filter(Boolean).join(', '));
}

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
    case 'search': return sp.updateFilters({ query: searchWords(text) }, source);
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

// ---- Who may do what ----

const MOVES_CAMERA: ReadonlySet<string> = new Set(['focus', 'zoom', 'pan', 'next', 'previous', 'home']);

function perform(command: FlightCommand, items: MosaicItem[], source: CommandSource): void {
  flightMemory.remember(command, Date.now());
  // "Undo" takes something back, so it isn't a change to take back in turn.
  if (!flightChangesView(command) || command.verb === 'ask_group' || command.verb === 'undo') return execute(command, items, source);
  const { camera: view } = useSpatialStore.getState();
  const back = MOVES_CAMERA.has(command.verb) ? () => camera?.glideTo(view) : undefined;
  recordChange(sentence(describe(command, items)), () => execute(command, items, source), back);
}

/** True when a command asks for what is already so. Offering or counting it would be untrue. */
function alreadySo({ verb, args }: FlightCommand): boolean {
  const sp = useSpatialStore.getState();
  if (verb === 'axis') return sp[args.axis === 'x' ? 'xAxis' : 'yAxis'] === args.key;
  if (verb === 'mode') return useGovernanceUiStore.getState().agentExecutionMode === args.mode;
  if (verb !== 'filter') return false;
  return args.name === 'max_price' ? sp.filters.maxPrice === Number(args.value) : sp.filters[FILTERS[args.name][0]] === (args.value === 'on');
}

let offerSeq = 0;
function offer(command: FlightCommand, cards: readonly NumberedCard[]): void {
  const kind = flightNeedsPerson(command) || command.verb === 'mode' || command.verb === 'undo' ? 'person' : 'view';
  useReplyStore.setState((s) => {
    const open = kind === 'view' ? s.offers.find((o) => o.kind === 'view') : undefined;
    const commands = [...(open?.commands ?? []), command];
    const next = { id: open?.id ?? `offer-${(offerSeq += 1)}`, label: labelFor(commands, cards), commands, cards, kind } as const;
    return { offers: open ? s.offers.map((o) => (o === open ? next : o)) : [...s.offers, next] };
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
  offer(command, cards);
  useReplyStore.setState((s) => (s.status === 'thinking' || s.status === 'answering' ? s : { status: 'done' }));
}

/** Runs a command from a model's answer, as far as the chosen mode lets it. */
export function runModelCommand(command: FlightCommand, cards: readonly NumberedCard[], mode: AgentExecutionMode): void {
  const { verb, args } = command;
  if (verb === 'say' || verb === 'done' || alreadySo(command)) return;
  if (verb === 'stop') return haltMotion();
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
  if (decision.allowExecute && verb === 'undo' && undoLastChange()) return;
  // Messages to people wait for a tap, and so does taking back something the person did.
  if (decision.allowExecute && verb !== 'ask_group' && verb !== 'undo') return perform(command, items, 'ai_mcp');
  if (decision.outcome === 'staged_in_guide_mode' || decision.allowExecute) {
    offer(command, cards);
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
