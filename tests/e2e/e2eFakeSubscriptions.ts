import type { Page } from '@playwright/test';
import type { SubscriptionId, SubscriptionInfo, SubscriptionModel } from '@oasis/shared';

export const fakeInfo = (
  id: SubscriptionId,
  status: SubscriptionInfo['status'],
  models: string[] = [],
  over: Partial<SubscriptionInfo> = {},
): SubscriptionInfo => ({
  id,
  status,
  connected: status === 'ready',
  models: models.map((m) => ({ id: m, name: m.replace(/\[.*$/, '') })),
  defaultModelId: models[0] ?? null,
  // The Mac app always has something to say about a missing connector.
  detail: status === 'needs_connector' ? 'It needs a small connector before Oasis can use it.' : null,
  checkedAt: 1,
  ...over,
});

export interface FakeSubscriptionsOptions {
  /** Models a subscription shows once it is connected. */
  catalog?: Partial<Record<SubscriptionId, SubscriptionModel[]>>;
  /** Subscriptions whose connect, disconnect and connector download fail. */
  failing?: SubscriptionId[];
  /** How long a subscription takes to answer, in ms (default 250). */
  slow?: Partial<Record<SubscriptionId, number>>;
  /** Answer as the Mac app does right after launch: placeholder rows until each one's own `refresh` has looked. */
  starting?: boolean;
  /** A `refresh` then ends only once the test calls `window.__fakeSubscriptionRelease()`. */
  held?: boolean;
  /** How long a test prompt takes, in ms (default 250). */
  promptMs?: number;
  /** What a model answers, piece by piece, instead of the short hello. */
  stream?: { chunks: string[]; everyMs: number };
}

/** Stands in for the Mac app: puts a pretend `window.oasisDesktop.subscriptions` on the page before it loads. */
export async function installFakeSubscriptions(page: Page, infos: SubscriptionInfo[], options: FakeSubscriptionsOptions = {}): Promise<void> {
  await page.addInitScript(
    ({ infos, catalog, failing, slow, promptMs, starting, held, stream }) => {
      const looked = new Set<SubscriptionId>();
      const state = new Map(infos.map((i) => [i.id, i]));
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      let release = () => {};
      const released = new Promise<void>((r) => (release = r));
      const change = (patch: (id: SubscriptionId) => Partial<SubscriptionInfo>) => async (id: SubscriptionId) => {
        await wait(slow[id] ?? 250);
        if (failing.includes(id)) throw new Error('pretend failure with /Users/someone/secret-path');
        const next = { ...state.get(id)!, ...patch(id), checkedAt: Date.now() };
        state.set(id, next);
        return next;
      };
      const calls: string[] = [];
      /** The words each question reached the model with. */
      const prompts: string[] = [];
      const listeners = new Set<(event: { requestId: string; text: string }) => void>();
      Object.assign(window, {
        __fakeSubscriptionCalls: calls,
        __fakeSubscriptionRelease: release,
        __fakeSubscriptionPrompts: prompts,
        oasisDesktop: {
          subscriptions: {
            list: async () =>
              [...state.values()].map((i) =>
                !starting || looked.has(i.id)
                  ? i
                  : { id: i.id, connected: i.connected, status: 'available', models: [], defaultModelId: null, detail: `Looking for ${i.id} on this computer.`, checkedAt: 0 },
              ),
            refresh: async (id: SubscriptionId) => {
              await (held ? released : wait(slow[id] ?? 250));
              looked.add(id);
              const now = state.get(id)!;
              // Connected with no models yet means it was still loading: this is where its models arrive.
              const models = catalog[id];
              if (now.connected && now.status !== 'ready' && models) state.set(id, { ...now, status: 'ready', models, defaultModelId: models[0]?.id ?? null });
              return state.get(id)!;
            },
            connect: change((id) => {
              const models = catalog[id] ?? state.get(id)!.models;
              return { status: 'ready', connected: true, models, defaultModelId: models[0]?.id ?? null, detail: null };
            }),
            disconnect: change(() => ({ status: 'available', connected: false, models: [], defaultModelId: null })),
            installConnector: change(() => ({ status: 'available', connector: undefined, detail: null })),
            efforts: async (_id: SubscriptionId, modelId: string) =>
              /flash|luna|haiku/.test(modelId) ? [] : ['Low', 'Medium', 'High'].map((name) => ({ id: name.toLowerCase(), name })),
            prewarm: async () => {},
            prompt: async (req: { requestId: string; text: string; choice: { modelId: string; effort?: string } }) => {
              prompts.push(req.text);
              const model = req.choice.modelId.replace(/\[.*$/, '');
              calls.push(`prompt:${model}:${req.choice.effort ?? ''}`);
              // Goes on after a cancel, like a real program that hasn't heard yet.
              for (const text of stream?.chunks ?? []) {
                await wait(stream!.everyMs);
                listeners.forEach((l) => l({ requestId: req.requestId, text }));
              }
              if (!stream) await wait(promptMs);
              const text = stream ? stream.chunks.join('') : `Hello from ${model}.`;
              return { ok: true, text, modelId: req.choice.modelId, stopReason: 'end_turn', firstTokenMs: 420, totalMs: 900 };
            },
            cancel: async (requestId?: string) => void calls.push(`cancel:${requestId ? 'one' : 'all'}`),
            onChunk: (l: (event: { requestId: string; text: string }) => void) => (listeners.add(l), () => listeners.delete(l)),
          },
        },
      });
    },
    { infos, catalog: options.catalog ?? {}, failing: options.failing ?? [], slow: options.slow ?? {}, promptMs: options.promptMs ?? 250, starting: options.starting ?? false, held: options.held ?? false, stream: options.stream },
  );
}
