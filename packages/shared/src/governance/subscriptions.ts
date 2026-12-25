/** Bring-your-own subscriptions: the user's own signed-in AI apps, reached over the Agent Client Protocol. */
export const SUBSCRIPTION_IDS = ['claude', 'chatgpt', 'gemini', 'grok', 'cursor'] as const;
export type SubscriptionId = (typeof SUBSCRIPTION_IDS)[number];

export const SUBSCRIPTION_META: Record<SubscriptionId, { name: string; maker: string; app: string }> = {
  claude: { name: 'Claude', maker: 'Anthropic', app: 'Claude Code' },
  chatgpt: { name: 'ChatGPT', maker: 'OpenAI', app: 'Codex' },
  gemini: { name: 'Gemini', maker: 'Google', app: 'Antigravity' },
  grok: { name: 'Grok', maker: 'xAI', app: 'Grok' },
  cursor: { name: 'Cursor', maker: 'Cursor', app: 'Cursor' },
};

/** What a command needs from a model. */
export const COMMAND_KINDS = ['voice', 'utility', 'reasoning'] as const;
export type CommandKind = (typeof COMMAND_KINDS)[number];

export type SubscriptionStatus =
  /** The provider's app isn't on this computer. */
  | 'not_installed'
  /** The app is here but the small ACP connector it needs isn't. */
  | 'needs_connector'
  /** Found, not connected to Oasis yet. */
  | 'available'
  | 'signed_out'
  | 'ready'
  | 'error';

export interface SubscriptionModel {
  id: string;
  name: string;
  description?: string;
}

/** How hard the model should think, in the provider's own words. */
export interface SubscriptionEffort {
  id: string;
  name: string;
}

export interface SubscriptionInfo {
  id: SubscriptionId;
  status: SubscriptionStatus;
  /** The person connected it. Connected with no models yet means it is still loading: call `refresh`. */
  connected: boolean;
  /** Every model the provider offers this account. Empty until `ready`. */
  models: SubscriptionModel[];
  defaultModelId: string | null;
  /** Plain words for the person: what is wrong or what to do next. */
  detail: string | null;
  /** Set when `needs_connector`. */
  connector?: { name: string; version: string };
  checkedAt: number;
}

export interface CommandModelChoice {
  subscription: SubscriptionId;
  modelId: string;
  effort?: string;
  /** What it is for. It sets the thinking level when the person picked none, or one the model lacks. */
  kind?: CommandKind;
}

export type CommandModelAssignments = Record<CommandKind, CommandModelChoice | null>;

export interface SubscriptionPromptRequest {
  requestId: string;
  choice: CommandModelChoice;
  /** Instructions, sent ahead of the text in the same turn because ACP has no system prompt. */
  system: string;
  text: string;
  timeoutMs?: number;
}

export interface SubscriptionPromptResult {
  ok: boolean;
  text: string;
  modelId: string;
  stopReason: string | null;
  firstTokenMs: number | null;
  totalMs: number;
  error?: string;
  /** Why there is no whole answer, when the person can do something about it. */
  failed?: 'slow' | 'tool';
}

/** What went wrong and what helps, in the person's words. Null when there is nothing more to say than that it failed. */
export function failureNote({ failed }: SubscriptionPromptResult, { subscription }: CommandModelChoice): string | null {
  const { name } = SUBSCRIPTION_META[subscription];
  if (failed === 'slow') return `${name} took too long. A lower thinking level or a faster model in AI models helps.`;
  if (failed === 'tool') return `${name} tried to use a tool on this computer, so Oasis stopped it. Asking again, or another model in AI models, helps.`;
  return null;
}

/** `window.oasisDesktop.subscriptions` in the Mac app. Absent in a browser, which can't start programs. */
export interface SubscriptionsBridge {
  /** What is known now, answered at once. Never starts a provider's program, so one slow provider can't hold up the rest. */
  list: () => Promise<SubscriptionInfo[]>;
  /** Looks at one subscription again. If it is connected, starts its program and loads its models. */
  refresh: (id: SubscriptionId) => Promise<SubscriptionInfo>;
  /** Starts the provider's own sign-in when needed, then loads the full model list. */
  connect: (id: SubscriptionId) => Promise<SubscriptionInfo>;
  /** Stops Oasis using it. The provider's app stays signed in. */
  disconnect: (id: SubscriptionId) => Promise<SubscriptionInfo>;
  /** Downloads the ACP connector into Oasis's own folder. Only ever called from the person's click. */
  installConnector: (id: SubscriptionId) => Promise<SubscriptionInfo>;
  efforts: (id: SubscriptionId, modelId: string) => Promise<SubscriptionEffort[]>;
  /** Opens a session ahead of time so the first word comes back sooner. */
  prewarm: (choice: CommandModelChoice) => Promise<void>;
  prompt: (req: SubscriptionPromptRequest) => Promise<SubscriptionPromptResult>;
  /** Omit the id to stop everything. */
  cancel: (requestId?: string) => Promise<void>;
  onChunk: (handler: (event: { requestId: string; text: string }) => void) => () => void;
}
