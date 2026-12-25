// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubscriptionInfo } from '@oasis/shared';
import { ReplyPill } from '../../apps/web-pwa/src/components/composer/ReplyPill';
import { CommandModelsPart } from '../../apps/web-pwa/src/components/governance/CommandModelsPart';
import { stopOasis } from '../../apps/web-pwa/src/flight/askOasis';
import { useCommandModelsStore } from '../../apps/web-pwa/src/state/useCommandModelsStore';
import { useLayer5Store } from '../../apps/web-pwa/src/state/useLayer5Store';
import { ask, CHATGPT, GEMINI, mac, reply, resetFlight } from './flightTestKit';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../../apps/web-pwa/src/state/mosaicAttention', () => ({
  getNumberedCards: vi.fn(() => []),
  setMosaicPriorities: vi.fn(),
  glideToCard: vi.fn(),
}));

/** Just launched: the Mac app lists what was connected, and each program needs `after` ms to start. `null` never starts. */
function launch(infos: SubscriptionInfo[], after: Partial<Record<string, number | null>>, listMs = 0) {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  Object.assign(mac.bridge, {
    list: async () => {
      if (listMs) await wait(listMs);
      return infos.map((i) => ({ ...i, status: 'available', models: [], defaultModelId: null, checkedAt: 0 }));
    },
    refresh: async (id: string) => {
      const ms = after[id];
      await wait(ms ?? 5000);
      if (ms === null) throw new Error('did not start');
      return infos.find((i) => i.id === id)!;
    },
  });
  useCommandModelsStore.setState({ subscriptions: [], loaded: false, listError: null, checking: {} });
  void useCommandModelsStore.getState().refresh();
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const hintSpent = () => localStorage.getItem('oasis-connect-hint');

beforeEach(() => {
  vi.useFakeTimers();
  resetFlight();
});
afterEach(() => {
  stopOasis();
  useCommandModelsStore.setState({ subscriptions: [], loaded: true, checking: {} });
  vi.useRealTimers();
});

describe('asking right after a launch', () => {
  it.each(['text', 'voice'] as const)('waits for ChatGPT to start, says so, and lets it answer (%s)', async (source) => {
    launch([CHATGPT], { chatgpt: 9000 });
    const done = ask('which of these is quietest', source);
    await pass(100);
    expect(reply()).toMatchObject({ status: 'thinking', starting: 'ChatGPT', hint: false });
    await pass(8800);
    expect(mac.asked).toHaveLength(0);
    await pass(200);
    expect(mac.asked[0].req.choice.subscription).toBe('chatgpt');
    expect(reply()).toMatchObject({ status: 'thinking', starting: null, asking: 'GPT-6.3 Astra' });
    mac.asked[0].reply('{"shortReply":"The first."}');
    await pass(0);
    await done;
    expect(reply()).toMatchObject({ status: 'done', text: 'The first.', model: 'GPT-6.3 Astra', hint: false });
    expect(hintSpent()).toBeNull();
  });

  it('waits for the list of subscriptions too', async () => {
    launch([CHATGPT], { chatgpt: 1000 }, 500);
    void ask('which of these is quietest');
    await pass(400);
    expect(reply()).toMatchObject({ status: 'thinking', starting: null });
    await pass(1200);
    expect(mac.asked).toHaveLength(1);
  });

  it('uses another connected subscription the moment it is ready', async () => {
    launch([CHATGPT, GEMINI], { chatgpt: 9000, gemini: 300 });
    await pass(400);
    void ask('which of these is quietest');
    await pass(0);
    expect(mac.asked[0].req.choice.subscription).toBe('gemini');
  });

  it('stops waiting after 12 seconds and says it is still starting, without the hint to connect one', async () => {
    launch([CHATGPT], { chatgpt: 30_000 });
    const done = ask('which of these is quietest');
    await pass(11_900);
    expect(reply().status).toBe('thinking');
    await pass(200);
    await done;
    expect(reply()).toMatchObject({ status: 'done', starting: null, model: null, note: 'ChatGPT is still starting. Ask again in a moment.', hint: false });
    expect(hintSpent()).toBeNull();
    expect(mac.asked).toHaveLength(0);
  });

  it('ends the wait when the start fails, and says so', async () => {
    launch([CHATGPT], { chatgpt: null });
    const done = ask('which of these is quietest');
    await pass(5100);
    await done;
    expect(reply()).toMatchObject({ status: 'done', note: 'ChatGPT didn’t start.', hint: false });
    expect(hintSpent()).toBeNull();
  });

  it('ends at once on Stop, and on a new question, and the old one never reaches the model', async () => {
    launch([CHATGPT], { chatgpt: 9000 });
    const first = ask('which of these is quietest');
    await pass(1000);
    stopOasis();
    expect(await first).toMatchObject({ replyText: '' });
    expect(reply().status).toBe('stopped');
    const second = ask('which is cheapest');
    await pass(1000);
    const third = ask('which is nearest', 'voice');
    expect(await second).toMatchObject({ replyText: '' });
    await pass(8000);
    expect(mac.asked.map((a) => a.req.text)).toEqual(['which is nearest']);
    mac.asked[0].reply('{"shortReply":"The second."}');
    await pass(0);
    await third;
    expect(reply().text).toBe('The second.');
  });

  it('still says where to connect one when nothing is connected', async () => {
    launch([{ ...CHATGPT, connected: false, status: 'available', models: [] }], { chatgpt: 100 });
    await pass(200);
    await ask('which of these is quietest');
    expect(reply()).toMatchObject({ note: null, hint: true });
  });
});

describe('what people see meanwhile', () => {
  it('names the program in the answer, with Stop beside it, and the models screen says Oasis is looking', async () => {
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    launch([CHATGPT], { chatgpt: 9000 }, 500);
    act(() => useLayer5Store.getState().setVoiceBarOpen(false));
    await act(async () => root.render(createElement('div', null, createElement(ReplyPill, { className: '', wordsAbove: false }), createElement(CommandModelsPart))));
    expect(host.textContent).toContain('Oasis is checking your subscriptions');
    expect(host.textContent).not.toContain('Connect a subscription');
    await act(async () => { void ask('which of these is quietest'); await pass(600); });
    const pill = host.querySelector('[data-testid="reply-pill"]')!;
    expect(pill.textContent).toBe('Starting ChatGPT …');
    await act(async () => pill.querySelector<HTMLButtonElement>('[aria-label="Stop"]')!.click());
    expect(pill.textContent).toBe('Stopped');
    await act(async () => root.unmount());
    host.remove();
  });
});
