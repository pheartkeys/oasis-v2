import { vi } from 'vitest';
import type {
  AgentExecutionMode,
  NumberedCard,
  SubscriptionInfo,
  SubscriptionPromptRequest,
  SubscriptionPromptResult,
} from '@oasis/shared';
import { submitOmniComposerInput } from '../../apps/web-pwa/src/components/composer/composerIntentRouter';
import { stopOasis } from '../../apps/web-pwa/src/flight/askOasis';
import { useReplyStore } from '../../apps/web-pwa/src/flight/useReplyStore';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { getNumberedCards, glideToCard, setMosaicPriorities } from '../../apps/web-pwa/src/state/mosaicAttention';
import { useCommandModelsStore } from '../../apps/web-pwa/src/state/useCommandModelsStore';
import { useGovernanceUiStore } from '../../apps/web-pwa/src/state/useGovernanceUiStore';
import { useLayer9Store } from '../../apps/web-pwa/src/state/useLayer9Store';
import { useSpatialStore } from '../../apps/web-pwa/src/state/useSpatialStore';

/** Shared by the flight tests. Each test file mocks `state/mosaicAttention` itself. */
interface Asked {
  req: SubscriptionPromptRequest;
  reply: (text: string, over?: Partial<SubscriptionPromptResult>) => void;
}

/** A pretend Mac app whose answers the test hands out by hand. */
function fakeBridge() {
  const handlers = new Set<(e: { requestId: string; text: string }) => void>();
  const asked: Asked[] = [];
  const cancelled: Array<string | undefined> = [];
  const bridge = {
    prompt: (req: SubscriptionPromptRequest) =>
      new Promise<SubscriptionPromptResult>((resolve) => {
        asked.push({
          req,
          reply: (text, over = {}) =>
            resolve({ ok: true, text, modelId: req.choice.modelId, stopReason: 'end_turn', firstTokenMs: 1, totalMs: 2, ...over }),
        });
      }),
    prewarm: async () => {},
    cancel: async (id?: string) => void cancelled.push(id),
    onChunk: (h: (e: { requestId: string; text: string }) => void) => {
      handlers.add(h);
      return () => handlers.delete(h);
    },
  };
  return {
    bridge, asked, cancelled, handlers,
    chunk: (requestId: string, text: string) => handlers.forEach((h) => h({ requestId, text })),
  };
}

export const ready = (id: SubscriptionInfo['id'], model: string, name: string): SubscriptionInfo => ({
  id, status: 'ready', connected: true, models: [{ id: model, name }], defaultModelId: model, detail: null, checkedAt: 0,
});
export const GEMINI = ready('gemini', 'gemini-3.8-flash', 'Gemini 3.8 Flash');
export const CHATGPT = ready('chatgpt', 'gpt-6.3-astra', 'GPT-6.3 Astra');

export let mac: ReturnType<typeof fakeBridge>;
export let cards: NumberedCard[];
export const sp = () => useSpatialStore.getState();
export const reply = () => useReplyStore.getState();
export const settle = () => new Promise((r) => setTimeout(r, 0));
export const mode = (m: AgentExecutionMode) => useGovernanceUiStore.getState().setAgentExecutionMode(m);
export const ask = (text: string, commandSource?: 'voice' | 'text') => submitOmniComposerInput({ text, target: 'grid:@oasis', commandSource });

export function useModels(infos: SubscriptionInfo[]) {
  useCommandModelsStore.setState({ subscriptions: infos, loaded: true, listError: null, checking: {}, saved: { voice: null, utility: null, reasoning: null } });
}

/** A fresh trip with Gemini connected, four numbered cards, and nothing on screen. */
export function resetFlight(): void {
  useTripRegistryStore.getState().resetForTesting();
  localStorage.clear();
  mac = fakeBridge();
  Object.assign(window, { oasisDesktop: { subscriptions: mac.bridge } });
  useModels([GEMINI]);
  cards = sp().items.slice(0, 4).map((i, idx) => ({ n: idx + 1, itemId: i.id, title: i.title, price: i.price, reason: null }));
  vi.mocked(getNumberedCards).mockReset().mockReturnValue(cards);
  vi.mocked(setMosaicPriorities).mockReset();
  vi.mocked(glideToCard).mockReset();
  stopOasis();
  useReplyStore.getState().dismiss();
  useGovernanceUiStore.getState().clearGuideHighlights();
  useLayer9Store.getState().clearDryRunDiffs();
  sp().closeCompareOverlay();
  sp().setFocusedItem(null, null);
  sp().setAxes('price', 'rating');
  mode('guide');
}
