// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NumberedCard, SubscriptionPromptRequest } from '@oasis/shared';
import { ThreadSheet } from '../../apps/web-pwa/src/components/composer/ThreadSheet';
import { submitOmniComposerInput } from '../../apps/web-pwa/src/components/composer/composerIntentRouter';
import { OmniComposer } from '../../apps/web-pwa/src/components/composer/OmniComposer';
import { VoiceHuddleBar } from '../../apps/web-pwa/src/components/layer5/VoiceHuddleBar';
import { useSpatialShortcuts } from '../../apps/web-pwa/src/components/hud/useSpatialShortcuts';
import { stopOasis } from '../../apps/web-pwa/src/flight/askOasis';
import { setMuted } from '../../apps/web-pwa/src/flight/speech';
import { useReplyStore } from '../../apps/web-pwa/src/flight/useReplyStore';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { getNumberedCards } from '../../apps/web-pwa/src/state/mosaicAttention';
import { useCommandModelsStore } from '../../apps/web-pwa/src/state/useCommandModelsStore';
import { useGovernanceUiStore } from '../../apps/web-pwa/src/state/useGovernanceUiStore';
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
const startListening = vi.fn(async () => ({ ok: true }));
const hear = vi.fn(async (_on: boolean) => {});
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
        start: startListening,
        stop: stopListening,
        hear,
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
  vi.useRealTimers();
  await act(async () => { useLayer5Store.getState().setVoiceBarOpen(false); root.unmount(); });
  host.remove();
});

async function openVoiceBar(onDevice = true, page: ReactElement = createElement(VoiceHuddleBar)) {
  await render(page);
  await act(async () => useLayer5Store.getState().setVoiceBarOpen(true));
  await settle();
  await say({ type: 'ready', onDevice });
}

const button = (name: string) => host.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`);
const click = (name: string) => act(async () => button(name)!.click());
/** Oasis reads its answer to the end. */
const finishSpeaking = async () => { await act(async () => synth.speak.mock.lastCall![0].onend()); await settle(300); };

describe('talking to Oasis', () => {
  it('stays live after one press, and does not listen to its own voice', async () => {
    await openVoiceBar();
    await say({ type: 'final', text: 'which of these is quietest' });
    await settle();
    expect(synth.speak).toHaveBeenCalledTimes(1);
    expect(hear.mock.calls).toEqual([[false]]);
    await say({ type: 'final', text: 'the first one' }); // its own words
    expect(prompt).toHaveBeenCalledTimes(1);
    await finishSpeaking();
    expect(hear.mock.calls).toEqual([[false], [true]]);
    expect(host.textContent).toContain('Listening.');
    await say({ type: 'ready', onDevice: true });
    await say({ type: 'final', text: 'and which is nearest' });
    await settle();
    expect(prompt).toHaveBeenCalledTimes(2);
    expect(prompt.mock.calls[1][0].text).toBe('and which is nearest');
    expect(startListening).toHaveBeenCalledTimes(1);
    expect(stopListening).not.toHaveBeenCalled();
  });

  it('can be interrupted with the microphone button, and stays live', async () => {
    await openVoiceBar();
    await say({ type: 'final', text: 'which of these is quietest' });
    await settle();
    expect(host.textContent).toContain('Press the microphone to interrupt');
    synth.cancel.mockClear();
    await click('Interrupt Oasis');
    expect(synth.cancel).toHaveBeenCalled();
    expect(hear).toHaveBeenLastCalledWith(true);
    expect(useReplyStore.getState()).toMatchObject({ status: 'done', text: 'The first one.' });
    await click('Stop listening');
    expect(stopListening).toHaveBeenCalledTimes(1);
  });

  it('puts a question back together when a pause cut it in two', async () => {
    prompt.mockImplementationOnce(() => new Promise(() => {}));
    await openVoiceBar();
    await say({ type: 'final', text: 'find me a cabin' });
    await say({ type: 'final', text: 'under five hundred' });
    await settle();
    expect(prompt.mock.calls[1][0].text).toBe('find me a cabin under five hundred');
    await finishSpeaking();
    await say({ type: 'ready', onDevice: true });
    await say({ type: 'final', text: 'and by the sea' });
    await settle();
    expect(prompt.mock.calls[2][0].text).toBe('and by the sea');
  });

  it('ignores an "um", and leaves what the person is typing alone', async () => {
    prompt.mockImplementationOnce(() => new Promise(() => {}));
    await openVoiceBar();
    await say({ type: 'final', text: 'which of these is quietest' });
    synth.cancel.mockClear();
    await say({ type: 'partial', text: 'Um' });
    await say({ type: 'final', text: 'Um, hmm.' });
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(synth.cancel).not.toHaveBeenCalled();
    const field = host.querySelector<HTMLTextAreaElement>('#voice-text')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'a hotel in');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await say({ type: 'final', text: 'open two' });
    expect(useSpatialStore.getState().focusedItemId).toBe(cards[1].itemId);
    expect(field.value).toBe('a hotel in');
  });

  it('gets the voice model ready as soon as the bar opens, and says truthfully where the sound goes', async () => {
    await openVoiceBar(true);
    expect(prewarm).toHaveBeenCalledWith({ subscription: 'gemini', modelId: 'flash', kind: 'voice' });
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
    await click('Read answers aloud');
    expect(synth.cancel).toHaveBeenCalled();
    expect(localStorage.getItem('oasis-voice-muted')).toBe('1');
    await say({ type: 'ready', onDevice: true });
    await say({ type: 'final', text: 'and which is nearest' });
    await settle();
    expect(prompt).toHaveBeenCalledTimes(2);
    expect(synth.speak).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['starts talking again', () => say({ type: 'partial', text: 'what about' })],
    ['closes the voice bar', () => click('Close voice')],
  ])('keeps a late answer to itself when the person %s', async (_what, takeOver) => {
    let finish = () => {};
    prompt.mockImplementationOnce((req) => new Promise((resolve) => {
      finish = () => resolve({ ok: true, text: 'Late words.', modelId: req.choice.modelId, stopReason: 'end_turn', firstTokenMs: 1, totalMs: 2 });
    }));
    await openVoiceBar();
    await say({ type: 'final', text: 'which of these is quietest' });
    await takeOver();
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

  /** Says the words one at a time, 0.6 s apart: a breath, not the end of the sentence. */
  const speakSlowly = async (sentence: string) => {
    const words = sentence.split(' ');
    for (let i = 1; i <= words.length; i += 1) {
      await say({ type: 'partial', text: words.slice(0, i).join(' ') });
      await pass(600);
    }
  };
  const pass = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
  const holdClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const neverAnswers = () => prompt.mockImplementationOnce(() => new Promise(() => {}));

  it.each([
    'stop by Kyoto', 'undo that and show me cabins', 'open three of the cheapest hotels', 'next to the beach',
    'clear filters except pets', 'cheapest first but near the water', 'stop everything after Tuesday',
  ])('hears all of "%s" and asks it, without running the start of it', async (sentence) => {
    useSpatialStore.getState().setAxes('wifiMbps', 'rating');
    useSpatialStore.getState().updateFilters({ onlyRefundable: true });
    const { glideToCard } = await import('../../apps/web-pwa/src/state/mosaicAttention');
    await openVoiceBar();
    holdClock();
    await speakSlowly(sentence);
    expect(stopListening).not.toHaveBeenCalled();
    await say({ type: 'final', text: sentence });
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(prompt.mock.calls[0][0].text).toBe(sentence);
    expect(glideToCard).not.toHaveBeenCalled();
    expect(useSpatialStore.getState()).toMatchObject({ xAxis: 'wifiMbps', focusedItemId: null, filters: { onlyRefundable: true } });
  });

  it('runs a whole phrase after a real pause, without waiting for the recognizer', async () => {
    await openVoiceBar();
    holdClock();
    await speakSlowly('open two');
    expect(useSpatialStore.getState().focusedItemId).toBeNull();
    await pass(300);
    expect(useSpatialStore.getState().focusedItemId).toBe(cards[1].itemId);
    expect(hear.mock.calls).toEqual([[true]]); // on to the next phrase
    await say({ type: 'final', text: 'open two' });
    expect(stopListening).not.toHaveBeenCalled();
    expect(prompt).not.toHaveBeenCalled();
  });

  it('"stop" ends an answer at once and stays live', async () => {
    neverAnswers();
    await openVoiceBar();
    await say({ type: 'final', text: 'which of these is quietest' });
    holdClock();
    await say({ type: 'partial', text: 'Stop' });
    expect(useReplyStore.getState().status).toBe('stopped');
    expect(host.textContent).toContain('Stopped');
    await pass(900);
    expect(hear.mock.calls).toEqual([[true]]);
    await say({ type: 'ready', onDevice: true });
    await say({ type: 'final', text: 'Stop.' });
    expect(stopListening).not.toHaveBeenCalled();
    expect(button('Stop listening')).not.toBeNull();
    expect(prompt).toHaveBeenCalledTimes(1);
  });

  it.each(['stop listening', 'stop everything'])('"%s" turns the microphone off', async (words) => {
    await openVoiceBar();
    await say({ type: 'final', text: words });
    expect(stopListening).toHaveBeenCalledTimes(1);
    expect(button('Start listening')).not.toBeNull();
    expect(prompt).not.toHaveBeenCalled();
  });

  it('closing the bar turns off the microphone and the voice, and the answer goes on above the message box with Stop', async () => {
    neverAnswers();
    await openVoiceBar(true, createElement('div', null, createElement(VoiceHuddleBar), createElement(OmniComposer)));
    await say({ type: 'final', text: 'which of these is quietest' });
    const pills = () => host.querySelectorAll('[data-testid="reply-pill"]');
    expect(pills()).toHaveLength(1);
    vi.clearAllMocks();
    await click('Close voice');
    expect(stopListening).toHaveBeenCalled();
    expect(synth.cancel).toHaveBeenCalled();
    expect(host.querySelector('[data-testid="voice-huddle-bar"]')).toBeNull();
    expect(pills()).toHaveLength(1);
    expect(useReplyStore.getState().status).toBe('thinking');
    await act(async () => pills()[0].querySelector<HTMLButtonElement>('[aria-label="Stop"]')!.click());
    expect(useReplyStore.getState().status).toBe('stopped');
    expect(document.activeElement).toBe(host.querySelector('[data-testid="composer-input"]'));
  });

  it('"Lock what I need now" locks it, by button or by voice', async () => {
    await openVoiceBar();
    const locked = () => useLayer5Store.getState().getContext(useSpatialStore.getState().activeTripId).nowLocked;
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Lock what I need now')!.click());
    expect(useTripRegistryStore.getState().viewMode).toBe('on_trip');
    expect(locked()).toBe(true);
    await say({ type: 'final', text: 'unlock timeline' });
    expect(locked()).toBe(false);
    await say({ type: 'final', text: 'Lock what I need now.' });
    expect(locked()).toBe(true);
  });

  it('still runs its own commands, but a question that only mentions one is a question', async () => {
    await openVoiceBar();
    await say({ type: 'final', text: 'on trip mode please' });
    expect(useTripRegistryStore.getState().viewMode).toBe('on_trip');
    await act(async () => useTripRegistryStore.getState().setViewMode('planning'));
    expect(prompt).not.toHaveBeenCalled();
    await say({ type: 'final', text: 'is there free cancellation on this one' });
    await settle();
    expect(prompt).toHaveBeenCalledTimes(1);
  });
});

describe('Esc twice', () => {
  const Keys = () => (useSpatialShortcuts({ searchInputRef: { current: null }, onStepZoom: () => {} }), null);
  const press = (repeat = false) => act(async () => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', repeat, bubbles: true })));

  it('stops everything within 600 ms, and one press or a held key does not', async () => {
    await render(createElement(Keys));
    prompt.mockImplementationOnce(() => new Promise(() => {}));
    void submitOmniComposerInput({ text: 'which of these is quietest', target: 'grid:@oasis' });
    let now = 10_000;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    await press();
    await press(true);
    await press(true);
    expect(useReplyStore.getState().status).toBe('thinking');
    now += 601;
    await press();
    expect(useReplyStore.getState().status).toBe('thinking');
    now += 599;
    await press();
    expect(useReplyStore.getState().status).toBe('stopped');
    clock.mockRestore();
  });

  it('leaves a finished answer alone, and still turns the microphone off', async () => {
    await openVoiceBar(true, createElement('div', null, createElement(Keys), createElement(VoiceHuddleBar)));
    await act(async () => useReplyStore.setState({ status: 'done', text: 'The first one.' }));
    stopListening.mockClear();
    await press();
    await press();
    expect(useReplyStore.getState()).toMatchObject({ status: 'done', text: 'The first one.' });
    expect(stopListening).toHaveBeenCalled();
  });
});

describe('an answer in an open thread', () => {
  let finish = () => {};
  const neverAnswersThen = (text: string) => prompt.mockImplementationOnce((req: SubscriptionPromptRequest) => new Promise((resolve) => {
    finish = () => resolve({ ok: true, text, modelId: req.choice.modelId, stopReason: 'end_turn', firstTokenMs: 1, totalMs: 2 });
  }));

  it('sits under the messages, says its words once, and keeps its taps', async () => {
    useGovernanceUiStore.setState({ threadSheetOpen: true, activeComposerTarget: '#trip-general', agentExecutionMode: 'guide' });
    await render(createElement('div', null, createElement(ThreadSheet), createElement(OmniComposer)));
    const pills = () => host.querySelectorAll('[data-testid="reply-pill"]');
    const times = (words: string) => host.querySelector('section')!.textContent!.split(words).length - 1;
    neverAnswersThen('axis x wifiMbps\nThe first one is quietest.');
    await act(async () => void submitOmniComposerInput({ text: '@oasis which of these is quietest', target: '#trip-general' }));
    await settle();
    expect(pills()).toHaveLength(1);
    expect(pills()[0].closest('section')).not.toBeNull();
    expect(pills()[0].querySelector('[aria-label="Stop"]')).not.toBeNull();
    await act(async () => finish());
    await settle();
    expect(times('The first one is quietest.')).toBe(2); // the message, and the one-time announcement
    expect(pills()[0].textContent).toBe('Sort by wi-fi speed');
    // With a card in front of the thread, the answer is whole again.
    await act(async () => useSpatialStore.getState().setFocusedItem(cards[0].itemId, 3));
    expect(pills()).toHaveLength(1);
    expect(pills()[0].textContent).toContain('The first one is quietest.');
    await act(async () => { useSpatialStore.getState().setFocusedItem(null, null); useGovernanceUiStore.setState({ threadSheetOpen: false, activeComposerTarget: 'grid:@oasis' }); });
  });
});
