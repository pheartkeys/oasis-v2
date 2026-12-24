// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentExecutionMode } from '@oasis/shared';
import { submitOmniComposerInput } from '../../apps/web-pwa/src/components/composer/composerIntentRouter';
import { stopOasis } from '../../apps/web-pwa/src/flight/askOasis';
import { runInstant } from '../../apps/web-pwa/src/flight/instant';
import { undoFlight } from '../../apps/web-pwa/src/flight/flightRecord';
import { acceptOffer, setFlightCamera } from '../../apps/web-pwa/src/flight/runFlight';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { useGestureStore } from '../../apps/web-pwa/src/state/useGestureStore';
import { useGovernanceUiStore } from '../../apps/web-pwa/src/state/useGovernanceUiStore';
import { useLayer9Store } from '../../apps/web-pwa/src/state/useLayer9Store';
import { ask, cards, mac, mode, reply, settle, sp, useModels, resetFlight } from './flightTestKit';

vi.mock('../../apps/web-pwa/src/state/mosaicAttention', () => ({
  getNumberedCards: vi.fn(() => []),
  setMosaicPriorities: vi.fn(),
  glideToCard: vi.fn(),
}));

beforeEach(resetFlight);

describe('what a model may do on its own', () => {
  const COMMANDS = 'axis x durationHours\nopen #1\npin #2\nask_group #3\n{"shortReply":"Here."}';
  const run = async (m: AgentExecutionMode, text = COMMANDS) => {
    mode(m);
    const done = ask('help me pick one of these');
    await settle();
    mac.asked.at(-1)!.reply(text);
    await done;
  };
  const untouched = () => {
    expect(sp()).toMatchObject({ xAxis: 'price', focusedItemId: null });
    expect(sp().tripSegments.some((s) => s.itemId === cards[1].itemId)).toBe(false);
  };

  it('Preview only: says what would change and changes nothing', async () => {
    await run('dry_run');
    untouched();
    const shown = useLayer9Store.getState().dryRunGhostDiffs.map((d) => d.summary);
    expect(shown).toHaveLength(4);
    expect(shown.join()).toContain('Sort by');
    expect(shown.join()).not.toMatch(/Dry Run|flight_/);
    expect(reply().offers).toEqual([]);
  });

  it('Check quietly: nothing visible', async () => {
    await run('background', `highlight #1\n${COMMANDS}`);
    untouched();
    expect(reply().offers).toEqual([]);
    expect(useGovernanceUiStore.getState().guideHighlightedIds).toEqual([]);
    expect(useLayer9Store.getState().dryRunGhostDiffs).toEqual([]);
  });

  it('Suggest: points at the cards, one tap for the view, and a separate tap for each thing that touches the trip or people', async () => {
    await run('guide');
    untouched();
    expect(useGovernanceUiStore.getState().guideHighlightedIds).toEqual([cards[0], cards[1], cards[2]].map((c) => c.itemId));
    expect(reply().offers).toHaveLength(3);
    expect(reply().offers[0].label).toMatch(/^Sort by .+, open /);
    acceptOffer(reply().offers[0].id);
    expect(sp()).toMatchObject({ xAxis: 'durationHours', focusedItemId: cards[0].itemId });
    expect(sp().tripSegments.some((s) => s.itemId === cards[1].itemId)).toBe(false);
    acceptOffer(reply().offers[0].id);
    expect(sp().tripSegments.some((s) => s.itemId === cards[1].itemId)).toBe(true);
  });

  it('Do it for me: does it with undo, but still asks before writing to the group', async () => {
    const rt = useTripRegistryStore.getState().getActiveRuntime();
    const before = rt.multiDoc.listChannelMessages('#trip-general').length;
    await run('drive');
    expect(sp()).toMatchObject({ xAxis: 'durationHours', focusedItemId: cards[0].itemId });
    expect(sp().tripSegments.some((s) => s.itemId === cards[1].itemId)).toBe(true);
    expect(reply().offers).toHaveLength(1);
    expect(rt.multiDoc.listChannelMessages('#trip-general')).toHaveLength(before);
    undoFlight();
    untouched();
    acceptOffer(reply().offers[0].id);
    expect(rt.multiDoc.listChannelMessages('#trip-general')).toHaveLength(before + 1);
  });

  it('a model cannot give itself more freedom, and pasted text never drives', async () => {
    await run('guide', 'mode do\nopen #1\n{"shortReply":"Here."}');
    expect(useGovernanceUiStore.getState().agentExecutionMode).toBe('guide');
    expect(sp().focusedItemId).toBeNull();
    mode('drive');
    const done = ask('1. Hotel Aria Tulum $420\n2. Casa Azul Tulum $300');
    await settle();
    mac.asked.at(-1)!.reply('open #1\ndismiss #2\n{"summary":"Added."}');
    await done;
    expect(sp().focusedItemId).toBeNull();
    expect(sp().eliminatedIds).not.toContain(cards[1].itemId);
    expect(reply().offers.length).toBeGreaterThan(0);
  });

  it('refuses anything that is not a command: booking, paying, links and HTML', async () => {
    await run('drive', 'book #1\npay #1\ntransfer_points #1\nopen https://example.com\n<img src=x onerror=alert(1)>\n{"shortReply":"No."}');
    untouched();
    expect(reply().did).toEqual([]);
    expect(useGovernanceUiStore.getState().pendingTier3Approvals).toEqual([]);
  });
});

describe('with no model chosen', () => {
  it('uses the built-in answer, says so, and mentions connecting one only once', async () => {
    useModels([]);
    const res = await ask('which of these is quietest');
    expect(mac.asked).toHaveLength(0);
    expect(res.replyText).not.toMatch(/Tier|DAG|synthesis|Frontier/i);
    expect(reply()).toMatchObject({ status: 'done', model: null, note: null, hint: true });
    await ask('how should we split points with the group');
    expect(reply().hint).toBe(false);
    expect(reply().text).not.toMatch(/Tier|DAG|synthesis|Frontier/i);
  });

  it('a model that cannot be reached leaves a note, not a hint to connect one', async () => {
    mac.bridge.prompt = async () => { throw new Error('gone'); };
    await ask('which of these is quietest');
    expect(reply()).toMatchObject({ model: null, note: 'I couldn’t reach your model.', hint: false });
  });
});

describe('instant commands', () => {
  it('run from typing with no model at all, in any mode', async () => {
    mode('dry_run');
    await ask('open two');
    expect(sp().focusedItemId).toBe(cards[1].itemId);
    await ask('next');
    expect(sp().focusedItemId).toBe(cards[2].itemId);
    await ask('the other way');
    expect(sp().focusedItemId).toBe(cards[1].itemId);
    await ask('shortlist 1');
    expect(useGestureStore.getState().getShortlistIds()).toContain(cards[0].itemId);
    await ask('undo that');
    expect(useGestureStore.getState().getShortlistIds()).not.toContain(cards[0].itemId);
    expect(mac.asked).toHaveLength(0);
  });

  it('move the view through the camera and stop everything', () => {
    const camera = { stepZoom: vi.fn(), resetCamera: vi.fn(), glideTo: vi.fn() };
    setFlightCamera(camera);
    expect(runInstant('zoom in')).toBe(true);
    expect(runInstant('a bit more')).toBe(true);
    expect(camera.stepZoom.mock.calls).toEqual([[1], [1]]);
    runInstant('pan left');
    expect(camera.glideTo.mock.calls[0][0].x).toBeGreaterThan(sp().camera.x);
    runInstant('go home');
    expect(camera.resetCamera).toHaveBeenCalled();
    // Nothing is on its way, so there is no answer to say "Stopped" in.
    expect(runInstant('stop')).toBe(true);
    expect(reply().status).toBe('idle');
    expect(sp().lastToast).toBe('Stopped');
    expect(runInstant('what is the weather')).toBe(false);
  });

  it('ask before writing to the group, and say when a number is not on screen', async () => {
    const rt = useTripRegistryStore.getState().getActiveRuntime();
    const before = rt.multiDoc.listChannelMessages('#trip-general').length;
    await ask('ask the group about 2');
    expect(rt.multiDoc.listChannelMessages('#trip-general')).toHaveLength(before);
    expect(reply().offers).toHaveLength(1);
    await ask('open nineteen');
    expect(sp().focusedItemId).toBeNull();
    expect(sp().lastToast).toContain('19');
  });

  it('are ordinary words when the message is for the group', async () => {
    await submitOmniComposerInput({ text: 'next', target: '#trip-general' });
    const rt = useTripRegistryStore.getState().getActiveRuntime();
    expect(rt.multiDoc.listChannelMessages('#trip-general').at(-1)?.body).toBe('next');
  });

  it('a question that only mentions "compare" or "effective cost" reaches the model', async () => {
    void ask('can you compare these two for a family with a toddler?');
    await settle();
    expect(mac.asked).toHaveLength(1);
    expect(sp().compareOverlayOpen).toBe(false);
    stopOasis();
  });
});
