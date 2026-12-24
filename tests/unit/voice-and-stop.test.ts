// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NumberedCard, SubscriptionPromptRequest } from '@oasis/shared';
import { VoiceHuddleBar } from '../../apps/web-pwa/src/components/layer5/VoiceHuddleBar';
import { useSpatialShortcuts } from '../../apps/web-pwa/src/components/hud/useSpatialShortcuts';
import { stopOasis } from '../../apps/web-pwa/src/flight/askOasis';
import { setMuted } from '../../apps/web-pwa/src/flight/speech';
import { useReplyStore } from '../../apps/web-pwa/src/flight/useReplyStore';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { getNumberedCards } from '../../apps/web-pwa/src/state/mosaicAttention';
import { useCommandModelsStore } from '../../apps/web-pwa/src/state/useCommandModelsStore';
import { useLayer5Store } from '../../apps/web-pwa/src/state/useLayer5Store';
import { useSpatialStore } from '../../apps/web-pwa/src/state/useSpatialStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../../apps/web-pwa/src/state/mosaicAttention', () => ({
  getNumberedCards: vi.fn(() => []),
  setMosaicPriorities: vi.fn(),
  glideToCard: vi.fn(),
}));

let root: Root;
let host: HTMLElement;
let say: (event: { type: string; text?: string; onDevice?: boolean }) => Promise<void>;
let cards: NumberedCard[];
const prewarm = vi.fn(async () => {});
const stopListening = vi.fn(async () => {});
const prompt = vi.fn(async (req: SubscriptionPromptRequest) => ({
  ok: true, text: '{"shortReply":"The first one."}', modelId: req.choice.modelId, stopReason: 'end_turn', firstTokenMs: 1, totalMs: 2,
}));
const synth = { speak: vi.fn(), cancel: vi.fn() };
const settle = (ms = 0) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const render = (el: ReactElement) => act(async () => root.render(el));

beforeEach(async () => {
  useTripRegistryStore.getState().resetForTesting();
  localStorage.clear();
  vi.clearAllMocks();
  setMuted(false);
  const handlers = new Set<(event: object) => void>();
  Object.assign(window, {
    speechSynthesis: synth,
    SpeechSynthesisUtterance: class { constructor(public text: string) {} },
    oasisDesktop: {
      subscriptions: { prompt, prewarm, cancel: async () => {}, onChunk: () => () => {} },
      speech: {
        available: async () => true,
        start: async () => ({ ok: true }),
        stop: stopListening,
        onEvent: (h: (event: object) => void) => (handlers.add(h), () => handlers.delete(h)),
      },
    },
  });
  useCommandModelsStore.setState({
    subscriptions: [{
      id: 'gemini', status: 'ready', connected: true, defaultModelId: 'flash', detail: null, checkedAt: 0,
      models: [{ id: 'flash', name: 'Gemini 3.8 Flash' }],
    }],
    saved: { voice: null, utility: null, reasoning: null },
  });
  const sp = useSpatialStore.getState();
  cards = sp.items.slice(0, 4).map((i, idx) => ({ n: idx + 1, itemId: i.id, title: i.title, price: i.price, reason: null }));
  vi.mocked(getNumberedCards).mockReturnValue(cards);
  sp.setFocusedItem(null, null);
  stopOasis();
  useReplyStore.getState().dismiss();
  vi.clearAllMocks();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  say = async (event) => { await act(async () => handlers.forEach((h) => h(event))); };
});

afterEach(async () => {
  await act(async () => { useLayer5Store.getState().setVoiceBarOpen(false); root.unmount(); });
  host.remove();
});

async function openVoiceBar(onDevice = true) {
  await render(createElement(VoiceHuddleBar));
  await act(async () => useLayer5Store.getState().setVoiceBarOpen(true));
  await settle();
  await say({ type: 'ready', onDevice });
}

describe('talking to Oasis', () => {
  it('gets the voice model ready as soon as the bar opens, and says truthfully where the sound goes', async () => {
    await openVoiceBar(true);
    expect(prewarm).toHaveBeenCalledWith({ subscription: 'gemini', modelId: 'flash' });
    expect(host.textContent).toContain('stays on this Mac');
    expect(host.textContent).not.toContain('Google');
  });

  it('does not say the sound stays on this Mac when it goes to Apple', async () => {
    await openVoiceBar(false);
    expect(host.textContent).toContain('Apple');
    expect(host.textContent).not.toMatch(/Google|stays on this Mac/);
  });

  it('answers a spoken question out loud with the voice model, unless muted, and remembers that', async () => {
    await openVoiceBar();
    await say({ type: 'final', text: 'which of these is quietest' });
    await settle();
    expect(prompt.mock.calls[0][0].system).toContain('"commandSource":"voice"');
    expect(host.textContent).toContain('The first one.');
    expect(host.textContent).toContain('Gemini 3.8 Flash');
    expect(synth.speak).toHaveBeenCalledTimes(1);
    expect(synth.speak.mock.calls[0][0].text).toBe('The first one.');

    synth.cancel.mockClear();
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Read answers aloud"]')!.click());
    expect(synth.cancel).toHaveBeenCalled();
    expect(localStorage.getItem('oasis-voice-muted')).toBe('1');
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Start listening"]')!.click());
    await settle();
    await say({ type: 'ready', onDevice: true });
    await say({ type: 'final', text: 'and which is nearest' });
    await settle();
    expect(prompt).toHaveBeenCalledTimes(2);
    expect(synth.speak).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['starts talking again', '[aria-label="Start listening"]'],
    ['closes the voice bar', '[aria-label="Close voice"]'],
  ])('keeps a late answer to itself when the person %s', async (_what, button) => {
    let finish = () => {};
    prompt.mockImplementationOnce((req) => new Promise((resolve) => {
      finish = () => resolve({ ok: true, text: 'Late words.', modelId: req.choice.modelId, stopReason: 'end_turn', firstTokenMs: 1, totalMs: 2 });
    }));
    await openVoiceBar();
    await say({ type: 'final', text: 'which of these is quietest' });
    await act(async () => host.querySelector<HTMLButtonElement>(button)!.click());
    await act(async () => finish());
    await settle();
    expect(useReplyStore.getState().text).toBe('Late words.');
    expect(synth.speak).not.toHaveBeenCalled();
  });

  it('goes quiet when the person starts talking', async () => {
    await openVoiceBar();
    synth.cancel.mockClear();
    await say({ type: 'partial', text: 'what about' });
    expect(synth.cancel).toHaveBeenCalled();
  });

  it('runs an unmistakable phrase before the sentence ends, and waits when it could go on', async () => {
    await openVoiceBar();
    await say({ type: 'partial', text: 'open two' });
    expect(useSpatialStore.getState().focusedItemId).toBeNull();
    await say({ type: 'partial', text: 'open two hundred dollar hotels' });
    await settle(600);
    expect(useSpatialStore.getState().focusedItemId).toBeNull();
    await say({ type: 'partial', text: 'open two' });
    await settle(600);
    expect(useSpatialStore.getState().focusedItemId).toBe(cards[1].itemId);
    expect(stopListening).toHaveBeenCalled();
    expect(prompt).not.toHaveBeenCalled();
  });

  it('"stop" stops at once', async () => {
    await openVoiceBar();
    await say({ type: 'partial', text: 'Stop' });
    expect(useReplyStore.getState().status).toBe('stopped');
    expect(host.textContent).toContain('Stopped');
    expect(stopListening).toHaveBeenCalled();
  });

  it('still runs its own commands, but a question that only mentions one is a question', async () => {
    await openVoiceBar();
    await say({ type: 'final', text: 'on trip mode please' });
    expect(useTripRegistryStore.getState().viewMode).toBe('on_trip');
    await act(async () => useTripRegistryStore.getState().setViewMode('planning'));
    expect(prompt).not.toHaveBeenCalled();
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Start listening"]')!.click());
    await settle();
    await say({ type: 'ready', onDevice: true });
    await say({ type: 'final', text: 'is there free cancellation on this one' });
    await settle();
    expect(prompt).toHaveBeenCalledTimes(1);
  });
});

describe('Esc twice', () => {
  const Keys = () => {
    useSpatialShortcuts({ searchInputRef: { current: null }, onStepZoom: () => {} });
    return null;
  };
  const press = (repeat = false) => act(async () => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', repeat, bubbles: true })));

  it('stops everything within 600 ms, and one press or a held key does not', async () => {
    await render(createElement(Keys));
    let now = 10_000;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    await press();
    await press(true);
    await press(true);
    expect(useReplyStore.getState().status).toBe('idle');
    now += 601;
    await press();
    expect(useReplyStore.getState().status).toBe('idle');
    now += 599;
    await press();
    expect(useReplyStore.getState().status).toBe('stopped');
    clock.mockRestore();
  });
});
