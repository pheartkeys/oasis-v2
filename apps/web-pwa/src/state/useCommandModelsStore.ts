import { create } from 'zustand';
import {
  COMMAND_KINDS,
  SUBSCRIPTION_IDS,
  SUBSCRIPTION_META,
  suggestAssignments,
  type CommandKind,
  type CommandModelAssignments,
  type CommandModelChoice,
  type SubscriptionId,
  type SubscriptionInfo,
} from '@oasis/shared';
import { getSubscriptionsBridge } from '../ai/subscriptionsBridge';

export { getSubscriptionsBridge };

const STORAGE_KEY = 'oasis-command-models';
/** Cursor's model ids carry their settings in brackets, so they run long. */
const MAX_ID_LENGTH = 300;
const NEEDS_MAC_APP = 'Connecting needs the Oasis Mac app.';

const isSubscriptionId = (v: unknown): v is SubscriptionId => SUBSCRIPTION_IDS.includes(v as SubscriptionId);
const isShortText = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_ID_LENGTH;

function asChoice(raw: unknown): CommandModelChoice | null {
  if (!raw || typeof raw !== 'object') return null;
  const { subscription, modelId, effort } = raw as Record<string, unknown>;
  if (!isSubscriptionId(subscription) || !isShortText(modelId)) return null;
  return isShortText(effort) ? { subscription, modelId, effort } : { subscription, modelId };
}

/** Saved choices come from disk, so anything that isn't exactly a choice is dropped. */
export function parseSavedChoices(raw: string | null): CommandModelAssignments {
  let data: unknown = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    /* unreadable: start clean */
  }
  const record = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  return { voice: asChoice(record.voice), utility: asChoice(record.utility), reasoning: asChoice(record.reasoning) };
}

/** The bridge is our own Mac app, but its lists come from other programs: keep only well-formed entries. */
function cleanInfos(raw: unknown): SubscriptionInfo[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (info): info is SubscriptionInfo =>
        !!info && typeof info === 'object' && isSubscriptionId(info.id) && typeof info.status === 'string' && Array.isArray(info.models),
    )
    .map((info) => ({
      ...info,
      connected: info.connected === true,
      detail: typeof info.detail === 'string' ? info.detail : null,
      // One model without a name must not take the screen down with it.
      models: info.models.filter((m) => !!m && isShortText(m.id) && typeof m.name === 'string' && m.name.length > 0),
    }));
}

export type ChoiceSource = 'chosen' | 'suggested' | 'unavailable';

export interface ResolvedChoice {
  /** What a command of this kind will use. `null` when no subscription is ready. */
  choice: CommandModelChoice | null;
  /** `unavailable`: the person's pick can't be used right now, so `choice` is the suggestion. */
  source: ChoiceSource;
}

/**
 * True while a row's own check has yet to say what is really there: the Mac app has not looked for it yet
 * (`checkedAt` 0), or it is connected and its models are still on their way. A check that failed ends the wait.
 */
export function isChecking(info: SubscriptionInfo | undefined, checking: Partial<Record<SubscriptionId, boolean>>): boolean {
  if (!info) return false;
  const now = checking[info.id];
  return (info.checkedAt === 0 && now !== false) || (info.connected && info.status !== 'ready' && now === true);
}

export function resolveChoices(
  subscriptions: readonly SubscriptionInfo[],
  saved: CommandModelAssignments,
): Record<CommandKind, ResolvedChoice> {
  const suggested = suggestAssignments(subscriptions);
  const usable = (c: CommandModelChoice) =>
    subscriptions.some((s) => s.id === c.subscription && s.status === 'ready' && s.models.some((m) => m.id === c.modelId));
  const out = {} as Record<CommandKind, ResolvedChoice>;
  for (const kind of COMMAND_KINDS) {
    const pick = saved[kind];
    const own = pick && usable(pick) ? pick : null;
    const choice = own ?? suggested[kind];
    // With the kind, a prompt and the session opened ahead of it get the same thinking level.
    out[kind] = { choice: choice && { ...choice, kind }, source: own ? 'chosen' : pick ? 'unavailable' : 'suggested' };
  }
  return out;
}

function readSaved(): CommandModelAssignments {
  try {
    return parseSavedChoices(localStorage.getItem(STORAGE_KEY));
  } catch {
    return parseSavedChoices(null);
  }
}

export interface CommandModelsState {
  subscriptions: SubscriptionInfo[];
  /** True once the Mac app has answered at least once. */
  loaded: boolean;
  listError: string | null;
  /** What the person picked. `null` means "use the suggestion". */
  saved: CommandModelAssignments;
  busy: Partial<Record<SubscriptionId, boolean>>;
  /** Being looked at again. Its button still works: acting on it wins over the recheck. */
  checking: Partial<Record<SubscriptionId, boolean>>;
  errors: Partial<Record<SubscriptionId, string>>;
  /** Fills every row with what is known now, then checks each connected or not-yet-looked-for subscription on its own. */
  refresh: () => Promise<void>;
  /** Looks at one subscription again. */
  recheck: (id: SubscriptionId) => Promise<void>;
  connect: (id: SubscriptionId) => Promise<void>;
  disconnect: (id: SubscriptionId) => Promise<void>;
  installConnector: (id: SubscriptionId) => Promise<void>;
  setChoice: (kind: CommandKind, choice: CommandModelChoice | null) => void;
}

export const useCommandModelsStore = create<CommandModelsState>((set, get) => {
  /**
   * Answers can arrive in any order. Each subscription has a turn number that moves whenever something starts or
   * finishes on it, and an answer is only used if the number hasn't moved since its request began.
   */
  const turn: Partial<Record<SubscriptionId, number>> = {};
  const turnOf = (id: SubscriptionId) => turn[id] ?? 0;
  const nextTurn = (id: SubscriptionId) => (turn[id] = turnOf(id) + 1);

  const put = (info: SubscriptionInfo) =>
    set((s) => ({
      subscriptions: s.subscriptions.some((x) => x.id === info.id)
        ? s.subscriptions.map((x) => (x.id === info.id ? info : x))
        : [...s.subscriptions, info],
    }));

  /** One subscription at a time: busy while it runs, its fresh state on success, plain words on failure. */
  const act = async (id: SubscriptionId, method: 'connect' | 'disconnect' | 'installConnector', failed: string) => {
    const bridge = getSubscriptionsBridge();
    if (!bridge) {
      set((s) => ({ errors: { ...s.errors, [id]: NEEDS_MAC_APP } }));
      return;
    }
    if (get().busy[id]) return;
    nextTurn(id);
    set((s) => ({ busy: { ...s.busy, [id]: true }, checking: { ...s.checking, [id]: false }, errors: { ...s.errors, [id]: undefined } }));
    try {
      const [info] = cleanInfos([await bridge[method](id)]);
      if (!info) throw new Error('bad answer');
      put(info);
    } catch {
      // The provider's own error text can hold paths and account details, so it is never shown or logged.
      set((s) => ({ errors: { ...s.errors, [id]: failed } }));
    } finally {
      nextTurn(id);
      set((s) => ({ busy: { ...s.busy, [id]: false } }));
    }
  };

  const recheck = async (id: SubscriptionId) => {
    const bridge = getSubscriptionsBridge();
    if (!bridge || get().busy[id]) return;
    const mine = nextTurn(id);
    set((s) => ({ checking: { ...s.checking, [id]: true } }));
    try {
      const [info] = cleanInfos([await bridge.refresh(id)]);
      if (info && turnOf(id) === mine) put(info);
    } catch {
      /* the row keeps what it showed; its own button is the way to try again */
    } finally {
      // If something newer started on this subscription, the mark is its to clear.
      if (turnOf(id) === mine) {
        nextTurn(id);
        set((s) => ({ checking: { ...s.checking, [id]: false } }));
      }
    }
  };

  return {
    subscriptions: [],
    loaded: false,
    listError: null,
    saved: readSaved(),
    busy: {},
    checking: {},
    errors: {},

    refresh: async () => {
      const bridge = getSubscriptionsBridge();
      if (!bridge) return;
      const asked = { ...turn };
      let listed: SubscriptionInfo[];
      try {
        listed = cleanInfos(await bridge.list());
      } catch {
        set({ listError: "Couldn't check your subscriptions. Try again in a moment." });
        return;
      }
      // Rows the person acted on while we waited keep their newer state.
      const fresh = listed.filter((info) => (asked[info.id] ?? 0) === turnOf(info.id));
      set((s) => ({
        subscriptions: SUBSCRIPTION_IDS.flatMap((id) => {
          const had = s.subscriptions.find((i) => i.id === id);
          const now = fresh.find((i) => i.id === id);
          // "Connected, still loading" must not blank a row whose models we already hold; its recheck follows.
          // Nor does a row the Mac app has not looked for yet replace one it already has.
          const stillLoading = (now?.connected && now.models.length === 0 && had?.status === 'ready') || (now?.checkedAt === 0 && !!had && had.checkedAt !== 0);
          return (stillLoading ? had : now) ?? had ?? [];
        }),
        loaded: true,
        listError: null,
      }));
      await Promise.all(fresh.filter((info) => info.connected || info.checkedAt === 0).map((info) => recheck(info.id)));
    },

    recheck,

    connect: (id) => act(id, 'connect', "Couldn't connect. Check you're signed in to its app, then try again."),
    disconnect: (id) => act(id, 'disconnect', "Couldn't disconnect. Try again."),
    installConnector: (id) => act(id, 'installConnector', "Couldn't add the connector. Check your internet connection, then try again."),

    setChoice: (kind, choice) => {
      const saved = { ...get().saved, [kind]: choice ? asChoice(choice) : null };
      set({ saved });
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
      } catch {
        /* private mode or full disk: the choice still holds until the app closes */
      }
    },
  };
});

/** The model a command of this kind should use now, or `null` to use Oasis's built-in answer. */
export function getChoice(kind: CommandKind): CommandModelChoice | null {
  const { subscriptions, saved } = useCommandModelsStore.getState();
  return resolveChoices(subscriptions, saved)[kind].choice;
}

/** The name of a connected subscription that is still starting: the one picked for this kind, if it is among them. */
export function startingName(kind: CommandKind): string | null {
  const { subscriptions, saved, checking } = useCommandModelsStore.getState();
  const starting = subscriptions.filter((s) => s.connected && s.status !== 'ready' && checking[s.id] !== false);
  const one = starting.find((s) => s.id === saved[kind]?.subscription) ?? starting[0];
  return one ? SUBSCRIPTION_META[one.id].name : null;
}

/** True until the Mac app has said, for the first time, which subscriptions there are. */
export const stillListing = (s: CommandModelsState): boolean => getSubscriptionsBridge() !== null && !s.loaded && !s.listError;

/**
 * `getChoice`, with patience. ChatGPT needs about ten seconds to start, so right after a launch this waits for the
 * check that is already running. It ends as soon as any subscription can answer, none is starting any more, `signal`
 * fires or the time is up.
 */
export function waitForChoice(
  kind: CommandKind, signal: AbortSignal, ms: number, onStarting: (name: string) => void,
): Promise<CommandModelChoice | null> {
  return new Promise((resolve) => {
    let over = signal.aborted;
    const look = () => {
      const choice = getChoice(kind);
      const name = startingName(kind);
      if (!choice && !over && (name || stillListing(useCommandModelsStore.getState()))) {
        if (name) onStarting(name);
        return;
      }
      unsubscribe();
      clearTimeout(timer);
      signal.removeEventListener('abort', giveUp);
      resolve(choice);
    };
    const giveUp = () => {
      over = true;
      look();
    };
    const unsubscribe = useCommandModelsStore.subscribe(look);
    const timer = setTimeout(giveUp, ms);
    signal.addEventListener('abort', giveUp);
    look();
  });
}

// Asked once at start, so commands have their models before this screen is ever opened. Each connected
// subscription loads on its own, and `getChoice` can use one as soon as that one has answered.
if (getSubscriptionsBridge()) void useCommandModelsStore.getState().refresh();
