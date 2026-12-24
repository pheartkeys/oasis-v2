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
  models: models.map((m) => ({ id: m, name: m.replace(/\[.*$/, '') })),
  defaultModelId: models[0] ?? null,
  detail: null,
  checkedAt: 0,
  ...over,
});

export interface FakeSubscriptionsOptions {
  /** Models a subscription shows once it is connected. */
  catalog?: Partial<Record<SubscriptionId, SubscriptionModel[]>>;
  /** Subscriptions whose connect, disconnect and connector download fail. */
  failing?: SubscriptionId[];
}

/** Stands in for the Mac app: puts a pretend `window.oasisDesktop.subscriptions` on the page before it loads. */
export async function installFakeSubscriptions(page: Page, infos: SubscriptionInfo[], options: FakeSubscriptionsOptions = {}): Promise<void> {
  await page.addInitScript(
    ({ infos, catalog, failing }) => {
      const state = new Map(infos.map((i) => [i.id, i]));
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const change = (patch: (id: SubscriptionId) => Partial<SubscriptionInfo>) => async (id: SubscriptionId) => {
        await wait(250);
        if (failing.includes(id)) throw new Error('pretend failure with /Users/someone/secret-path');
        const next = { ...state.get(id)!, ...patch(id), checkedAt: Date.now() };
        state.set(id, next);
        return next;
      };
      const calls: string[] = [];
      Object.assign(window, {
        __fakeSubscriptionCalls: calls,
        oasisDesktop: {
          subscriptions: {
            list: async () => [...state.values()],
            connect: change((id) => {
              const models = catalog[id] ?? state.get(id)!.models;
              return { status: 'ready', models, defaultModelId: models[0]?.id ?? null, detail: null };
            }),
            disconnect: change(() => ({ status: 'available', models: [], defaultModelId: null })),
            installConnector: change(() => ({ status: 'available', connector: undefined })),
            efforts: async (_id: SubscriptionId, modelId: string) =>
              /flash|luna|haiku/.test(modelId) ? [] : ['Low', 'Medium', 'High'].map((name) => ({ id: name.toLowerCase(), name })),
            prewarm: async () => {},
            prompt: async (req: { choice: { modelId: string; effort?: string } }) => {
              calls.push(`prompt:${req.choice.modelId}:${req.choice.effort ?? ''}`);
              await wait(250);
              return { ok: true, text: 'Hello! Ready when you are.', modelId: req.choice.modelId, stopReason: 'end_turn', firstTokenMs: 420, totalMs: 900 };
            },
            cancel: async () => {},
            onChunk: () => () => {},
          },
        },
      });
    },
    { infos, catalog: options.catalog ?? {}, failing: options.failing ?? [] },
  );
}
