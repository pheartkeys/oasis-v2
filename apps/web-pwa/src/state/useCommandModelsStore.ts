import { create } from 'zustand';
import {
  COMMAND_KINDS,
  SUBSCRIPTION_IDS,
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
const MAX_ID_LENGTH = 200;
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
  return raw.filter(
    (info): info is SubscriptionInfo =>
      !!info && typeof info === 'object' && isSubscriptionId(info.id) && typeof info.status === 'string' && Array.isArray(info.models),
  );
}

export type ChoiceSource = 'chosen' | 'suggested' | 'unavailable';

export interface ResolvedChoice {
  /** What a command of this kind will use. `null` when no subscription is ready. */
  choice: CommandModelChoice | null;
  /** `unavailable`: the person's pick can't be used right now, so `choice` is the suggestion. */
  source: ChoiceSource;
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
    if (pick && usable(pick)) out[kind] = { choice: pick, source: 'chosen' };
    else out[kind] = { choice: suggested[kind], source: pick ? 'unavailable' : 'suggested' };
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
  errors: Partial<Record<SubscriptionId, string>>;
  refresh: (force?: boolean) => Promise<void>;
  connect: (id: SubscriptionId) => Promise<void>;
  disconnect: (id: SubscriptionId) => Promise<void>;
  installConnector: (id: SubscriptionId) => Promise<void>;
  setChoice: (kind: CommandKind, choice: CommandModelChoice | null) => void;
}

export const useCommandModelsStore = create<CommandModelsState>((set, get) => {
  /** One subscription at a time: busy while it runs, its fresh state on success, plain words on failure. */
  const act = async (id: SubscriptionId, method: 'connect' | 'disconnect' | 'installConnector', failed: string) => {
    const bridge = getSubscriptionsBridge();
    if (!bridge) {
      set((s) => ({ errors: { ...s.errors, [id]: NEEDS_MAC_APP } }));
      return;
    }
    if (get().busy[id]) return;
    set((s) => ({ busy: { ...s.busy, [id]: true }, errors: { ...s.errors, [id]: undefined } }));
    try {
      const [info] = cleanInfos([await bridge[method](id)]);
      if (!info) throw new Error('bad answer');
      set((s) => ({
        subscriptions: s.subscriptions.some((x) => x.id === id)
          ? s.subscriptions.map((x) => (x.id === id ? info : x))
          : [...s.subscriptions, info],
      }));
    } catch {
      // The provider's own error text can hold paths and account details, so it is never shown or logged.
      set((s) => ({ errors: { ...s.errors, [id]: failed } }));
    } finally {
      set((s) => ({ busy: { ...s.busy, [id]: false } }));
    }
  };

  return {
    subscriptions: [],
    loaded: false,
    listError: null,
    saved: readSaved(),
    busy: {},
    errors: {},

    refresh: async (force) => {
      const bridge = getSubscriptionsBridge();
      if (!bridge) return;
      try {
        const subscriptions = cleanInfos(await bridge.list(force));
        set({ subscriptions, loaded: true, listError: null });
      } catch {
        set({ listError: "Couldn't check your subscriptions. Try again in a moment." });
      }
    },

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

// The list is a cheap check in the Mac app, so commands have their models before this screen is ever opened.
if (getSubscriptionsBridge()) void useCommandModelsStore.getState().refresh();
