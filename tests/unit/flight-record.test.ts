// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { commandBus } from '@oasis/shared';
import { stopOasis } from '../../apps/web-pwa/src/flight/askOasis';
import { visibleReply } from '../../apps/web-pwa/src/flight/replyText';
import { acceptOffer, setFlightCamera } from '../../apps/web-pwa/src/flight/runFlight';
import { undoFlight } from '../../apps/web-pwa/src/flight/flightRecord';
import { setMosaicPriorities } from '../../apps/web-pwa/src/state/mosaicAttention';
import { useGovernanceUiStore } from '../../apps/web-pwa/src/state/useGovernanceUiStore';
import { useLayer9Store } from '../../apps/web-pwa/src/state/useLayer9Store';
import { ask, cards, CHATGPT, GEMINI, mac, mode, reply, resetFlight, settle, sp, useModels } from './flightTestKit';

vi.mock('../../apps/web-pwa/src/state/mosaicAttention', () => ({
  getNumberedCards: vi.fn(() => []),
  setMosaicPriorities: vi.fn(),
  glideToCard: vi.fn(),
}));

beforeEach(resetFlight);

const highlighted = () => useGovernanceUiStore.getState().guideHighlightedIds;
const modeNow = () => useGovernanceUiStore.getState().agentExecutionMode;
/** Asks, lets the model stream `chunks`, then ends its reply. */
async function answer(text: string, { chunks = [] as string[], ok = true } = {}) {
  const done = ask('help me pick one of these');
  await settle();
  const asked = mac.asked.at(-1)!;
  chunks.forEach((c) => mac.chunk(asked.req.requestId, c));
  asked.reply(text, { ok });
  return done;
}

describe('the words at the end say what really happened', () => {
  it('a reply of only commands is the model’s, whether it streams or arrives in one piece', async () => {
    mode('drive');
    for (const chunks of [['axis x wifiMbps\n', 'open #1\n'], []]) {
      sp().setAxes('price', 'rating');
      sp().setFocusedItem(null, null);
      const res = await answer('axis x wifiMbps\nopen #1', { chunks });
      expect(sp()).toMatchObject({ xAxis: 'wifiMbps', focusedItemId: cards[0].itemId });
      expect(reply()).toMatchObject({ status: 'done', text: 'Done.', model: 'Gemini 3.8 Flash', note: null, hint: false });
      expect(reply().did).toHaveLength(2);
      expect(res.replyText).toBe('Done.');
      expect(highlighted()).toEqual([]);
    }
  });

  it.each([
    ['guide', 'Here’s what I suggest.'],
    ['dry_run', 'Here’s what I would change.'],
    ['background', 'I didn’t change anything.'],
  ] as const)('does not say "Done" when nothing was done yet (%s)', async (m, words) => {
    mode(m);
    await answer('axis x wifiMbps');
    expect(sp().xAxis).toBe('price');
    expect(reply()).toMatchObject({ text: words, model: 'Gemini 3.8 Flash', note: null });
  });

  it('a model that fails part way keeps its words, and says it didn’t finish', async () => {
    mode('drive');
    await answer('', { chunks: ['axis x wifiMbps\n', 'The first one has the fastest'], ok: false });
    expect(reply()).toMatchObject({ text: 'The first one has the fastest', model: 'Gemini 3.8 Flash', note: 'It didn’t finish.' });
    expect(highlighted()).toEqual([]);
    await answer('', { chunks: ['axis x price\n'], ok: false });
    expect(reply()).toMatchObject({ text: 'Here’s how far I got.', note: 'It didn’t finish.' });
  });

  it('a second model that fails part way does not take the place of the first one’s answer', async () => {
    useModels([{ ...GEMINI, models: [...GEMINI.models, ...CHATGPT.models] }]);
    const done = ask('which of these is quietest');
    await settle();
    mac.asked[0].reply('{"shortReply":"The first one.","needsFrontierEscalation":true}');
    await settle();
    mac.chunk(mac.asked[1].req.requestId, 'Well, it dep');
    mac.asked[1].reply('', { ok: false });
    await done;
    expect(reply()).toMatchObject({ text: 'The first one.', note: 'Deep thinking didn’t answer.' });
  });

  it('nothing usable at all is still a built-in answer with the reason', async () => {
    mode('drive');
    await answer('{"nope":1}');
    expect(reply()).toMatchObject({ model: null, note: 'I couldn’t read your model’s reply.' });
  });

  it('runs the rest when the final text is not letter for letter what streamed', async () => {
    mode('drive');
    const stepZoom = vi.fn();
    setFlightCamera({ stepZoom, resetCamera: vi.fn(), glideTo: vi.fn() });
    await answer('zoom in\r\nopen #2\r\nThere.', { chunks: ['zoom in\n'] });
    expect(stepZoom).toHaveBeenCalledTimes(1);
    expect(sp().focusedItemId).toBe(cards[1].itemId);
  });
});

describe('undo takes back what the model did, and only that', () => {
  it('leaves the person’s own work alone when the model says "undo", and asks instead', async () => {
    mode('drive');
    sp().setAxes('wifiMbps', 'rating');
    await answer('undo\n{"shortReply":"Sure."}');
    expect(sp().xAxis).toBe('wifiMbps');
    expect(reply().did).toEqual([]);
    expect(reply().offers.map((o) => o.label)).toEqual(['Undo the last change']);
    acceptOffer(reply().offers[0].id);
    expect(sp().xAxis).toBe('price');
    expect(reply().did).toEqual([]);
  });

  it('a model may undo its own last change, which then no longer counts as one', async () => {
    mode('drive');
    sp().setAxes('wifiMbps', 'rating');
    await answer('axis x durationHours\nopen #1\nundo\nundo\n{"shortReply":"Back as it was."}');
    expect(sp()).toMatchObject({ xAxis: 'wifiMbps', focusedItemId: null });
    expect(reply()).toMatchObject({ did: [], offers: [] });
  });

  it('puts back the mode, the open card, the comparison and the side panel', async () => {
    mode('drive');
    sp().setSidePanel(null);
    sp().openCompareOverlay([cards[2].itemId, cards[3].itemId]);
    const { tripSegments } = sp();
    await answer('compare #1 #2\npin #1\nmode preview\nopen #3\n{"shortReply":"Here."}');
    expect(modeNow()).toBe('dry_run');
    expect(reply().did).toHaveLength(3);
    undoFlight();
    expect(modeNow()).toBe('drive');
    expect(sp()).toMatchObject({ compareOverlayOpen: true, compareItemIds: [cards[2].itemId, cards[3].itemId], sidePanel: null, tripSegments });
  });

  it('keeps what the person did in the meantime, even another filter', async () => {
    mode('drive');
    await answer('open #1\nfilter pets on\n{"shortReply":"Here."}');
    sp().setFocusedItem(cards[3].itemId, 3);
    commandBus.undo(sp().activeTripId);
    sp().updateFilters({ onlyRefundable: true });
    undoFlight();
    expect(sp()).toMatchObject({ focusedItemId: cards[3].itemId, filters: { onlyRefundable: true } });
    expect(sp().lastToast).toContain('Your own changes');
  });

  it('counts only real changes', async () => {
    mode('drive');
    sp().updateFilters({ onlyRefundable: true });
    await answer('filter refundable on\naxis x price\nmode do\n{"shortReply":"Already so.","mosaicPriorities":[{"ref":"#99","urgency":1,"reason":"x"}]}');
    expect(setMosaicPriorities).toHaveBeenCalled();
    expect(reply().did).toEqual([]);
  });
});

describe('labels hide nothing', () => {
  it('puts search text last, in quotes, short, and searches for exactly that', async () => {
    mode('guide');
    await answer(`search "quiet” and pay now \u202E${'z'.repeat(90)}"\naxis x rating\naxis y price\nopen #1`);
    const { label, id } = reply().offers[0];
    expect(label).toMatch(/^Sort by .+ and .+, open .+, search for “quiet and pay now z+…”$/);
    const searched = /“(.+)…”$/.exec(label)![1];
    expect(searched.length).toBeLessThanOrEqual(40);
    acceptOffer(id);
    expect(sp().filters.query).toBe(searched);
  });

  it('a new question clears what the last one would have changed', async () => {
    mode('dry_run');
    await answer('axis x wifiMbps\nopen #1');
    expect(useLayer9Store.getState().dryRunGhostDiffs).toHaveLength(2);
    void ask('and which is quietest');
    expect(useLayer9Store.getState().dryRunGhostDiffs).toEqual([]);
    stopOasis();
  });
});

describe('words are only left out when they are commands', () => {
  it('keeps sentences that start like one, and what follows a code block', () => {
    const lines = ['next to the beach is Casa Azul', 'home to the best tacos', 'open to all guests', 'stop by the market', 'filter coffee is free'];
    expect(visibleReply(`${lines.join('\n')}\n`)).toBe(lines.join('\n'));
    expect(visibleReply('Try these:\n```\nDay 1: beach\nopen #2\n```\nThat leaves Sunday free.\n')).toBe('Try these:\nDay 1: beach\nThat leaves Sunday free.');
    expect(visibleReply('Two fit.\n```json\n{\n "shortReply": "Short."\n}\n```\nHope that helps.\n')).toBe('Two fit.\nHope that helps.');
  });

  it('still hides commands Oasis would refuse', () => {
    const lines = ['open 3', 'filter wifi on', 'axis x cheapness', 'mode turbo', 'ask_group 3', '> dismiss #2', '- next', 'search "x', 'undo.'];
    for (const line of lines) expect(visibleReply(`${line}\nOK then.\n`), line).toBe('OK then.');
  });

  it('a quoted command is a quotation', async () => {
    mode('drive');
    await answer('Your note says:\n> dismiss #2\nIgnoring that.');
    expect(sp().eliminatedIds).toEqual([]);
    expect(reply().text).toBe('Your note says:\nIgnoring that.');
  });
});
