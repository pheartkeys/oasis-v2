// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { commandBus, type CommandKind } from '@oasis/shared';
import { submitOmniComposerInput } from '../../apps/web-pwa/src/components/composer/composerIntentRouter';
import { stopOasis } from '../../apps/web-pwa/src/flight/askOasis';
import { visibleReply } from '../../apps/web-pwa/src/flight/replyText';
import { undoFlight } from '../../apps/web-pwa/src/flight/flightRecord';
import { setFlightCamera } from '../../apps/web-pwa/src/flight/runFlight';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { getNumberedCards, setMosaicPriorities } from '../../apps/web-pwa/src/state/mosaicAttention';
import { useCommandModelsStore } from '../../apps/web-pwa/src/state/useCommandModelsStore';
import { useGovernanceUiStore } from '../../apps/web-pwa/src/state/useGovernanceUiStore';
import { ask, cards, CHATGPT, GEMINI, mac, mode, reply, settle, sp, useModels, resetFlight } from './flightTestKit';

vi.mock('../../apps/web-pwa/src/state/mosaicAttention', () => ({
  getNumberedCards: vi.fn(() => []),
  setMosaicPriorities: vi.fn(),
  glideToCard: vi.fn(),
}));

beforeEach(resetFlight);

describe('the words a person sees while an answer is still arriving', () => {
  it('shows words and never commands, half a command, or JSON', () => {
    const full = 'axis x price\nsay "Two are under budget."\nopen #1\nbook #1\n{"shortReply":"Two are under budget.","confidence":0.9}';
    for (let i = 0; i <= full.length; i += 1) {
      expect(visibleReply(full.slice(0, i))).toMatch(/^(T(w(o( .*)?)?)?)?$/);
      expect(visibleReply(full.slice(0, i))).not.toMatch(/[{}#"]|axis|open|book|say/);
    }
    expect(visibleReply(full)).toBe('Two are under budget.');
  });

  it('grows the words inside a reply that is only JSON, and keeps plain prose for the end', () => {
    expect(visibleReply('Here are tw')).toBe('');
    expect(visibleReply('Here are two.', true)).toBe('Here are two.');
    expect(visibleReply('{"spatialSteer":{},"shortReply":"The \\"Aria\\" is qui')).toBe('The "Aria" is qui');
    expect(visibleReply('{"summary":"Caf\\u00')).toBe('Caf');
    expect(visibleReply('ope')).toBe('');
  });
});

describe('asking a real model', () => {
  it.each<[string, 'voice' | 'text' | undefined, CommandKind, string]>([
    ['which of these is quietest', undefined, 'utility', 'text'],
    ['which of these is quietest', 'voice', 'voice', 'voice'],
    ['how should we split points with the group', 'text', 'reasoning', 'text'],
  ])('sends "%s" (%s) to the %s model with the numbered cards', async (text, source, kind, sentAs) => {
    useCommandModelsStore.setState({
      subscriptions: [{ ...GEMINI, models: ['voice', 'utility', 'reasoning'].map((id) => ({ id, name: id })) }],
      saved: {
        voice: { subscription: 'gemini', modelId: 'voice' },
        utility: { subscription: 'gemini', modelId: 'utility' },
        reasoning: { subscription: 'gemini', modelId: 'reasoning' },
      },
    });
    const done = ask(text, source);
    expect(reply().status).toBe('thinking');
    await settle();
    expect(mac.asked).toHaveLength(1);
    const { req } = mac.asked[0];
    expect(req.choice.modelId).toBe(kind);
    expect(req.text).toBe(text);
    expect(req.system).toContain(`"commandSource":"${sentAs}"`);
    expect(req.system).toContain('#1 ');
    expect(req.system).toContain('# Freefall');
    mac.asked[0].reply('{"shortReply":"The first.","summary":"The first."}');
    await done;
  });

  it('a spoken question stays with the quick model however complicated the trip is', async () => {
    useTripRegistryStore.getState().getActiveRuntime().tripDna.activeTraits = ['a', 'b', 'c', 'd', 'e', 'f'] as never;
    void ask('which of these is quietest', 'voice');
    await settle();
    expect(mac.asked[0].req.system).toContain('quick answer');
    stopOasis();
  });

  it('runs commands as they arrive, grows the words, and says who answered', async () => {
    mode('drive');
    const done = ask('sort these for me please');
    await settle();
    const id = mac.asked[0].req.requestId;
    mac.chunk(id, 'axis x durationHours\nsay "Shortest ');
    expect(sp().xAxis).toBe('durationHours');
    expect(reply()).toMatchObject({ status: 'answering', text: 'Shortest' });
    mac.chunk('someone-else', 'say "Not for you."\naxis x rating\n');
    mac.chunk(id, 'first."\n');
    const text = 'axis x durationHours\nsay "Shortest first."\nopen #2\n{"shortReply":"Shortest first."}';
    mac.asked[0].reply(text);
    await done;
    expect(sp().focusedItemId).toBe(cards[1].itemId);
    expect(reply()).toMatchObject({ status: 'done', text: 'Shortest first.', model: 'Gemini 3.8 Flash', note: null });
    expect(mac.handlers.size).toBe(0);
    undoFlight();
    expect(sp()).toMatchObject({ xAxis: 'price', focusedItemId: null });
  });

  it('waits for the whole card number, and drops an unfinished one when the reply is cut off', async () => {
    mode('drive');
    const done = ask('open the best one for us');
    await settle();
    mac.chunk(mac.asked[0].req.requestId, 'open #1');
    expect(sp().focusedItemId).toBeNull();
    mac.asked[0].reply('open #1', { ok: false });
    await done;
    expect(sp().focusedItemId).toBeNull();
    expect(reply()).toMatchObject({ model: null, note: 'Your model didn’t reply.' });
  });

  it('refuses cards that were not on the list that was sent', async () => {
    mode('drive');
    const done = ask('open something nice for us');
    await settle();
    vi.mocked(getNumberedCards).mockReturnValue([{ ...cards[0], n: 9 }]);
    mac.asked[0].reply('open #9\nshortlist #40\n{"shortReply":"Done."}');
    await done;
    expect(sp().focusedItemId).toBeNull();
    expect(reply().did).toEqual([]);
  });

  it('knows which card is open', async () => {
    const other = sp().items[20];
    sp().setFocusedItem(other.id, 3);
    void ask('is it quiet at night');
    await settle();
    expect(mac.asked[0].req.system).toContain('"askingAbout":["#5"]');
    expect(mac.asked[0].req.system).toContain(`#5 ${other.title.slice(0, 12)}`);
    stopOasis();
  });

  it('sends what matters now to the mosaic with the same card list, except when only previewing', async () => {
    const text = '{"shortReply":"Two matter.","mosaicPriorities":[{"ref":"#2","urgency":0.9,"reason":"Only 2 left"}]}';
    const done = ask('what matters most right now');
    await settle();
    mac.asked[0].reply(text);
    await done;
    expect(setMosaicPriorities).toHaveBeenCalledWith(sp().activeTripId, [{ ref: '#2', urgency: 0.9, reason: 'Only 2 left' }], cards);
    vi.mocked(setMosaicPriorities).mockClear();
    mode('dry_run');
    const again = ask('what matters most right now');
    await settle();
    mac.asked[1].reply(text);
    await again;
    expect(setMosaicPriorities).not.toHaveBeenCalled();
  });

  it.each(['guide', 'drive'] as const)('lets no answer to pasted text move what matters (%s)', async (m) => {
    mode(m);
    const done = submitOmniComposerInput({ text: 'Lovely place, book it', pasted: 'Lovely place, book it', target: 'grid:@oasis' });
    await settle();
    mac.asked[0].reply('{"summary":"Added.","shortReply":"Added.","mosaicPriorities":[{"ref":"#2","urgency":1,"reason":"Best"}]}');
    await done;
    expect(reply().status).toBe('done');
    expect(setMosaicPriorities).not.toHaveBeenCalled();
  });

  it('an error on the way ends in plain words, not in "Thinking" for good', async () => {
    const { engine } = useGovernanceUiStore.getState();
    const broken = vi.spyOn(Object.getPrototypeOf(engine), 'execute').mockRejectedValueOnce(new Error('secret /Users/someone'));
    expect(await ask('which of these is quietest')).toMatchObject({ replyText: '' });
    expect(reply()).toMatchObject({ status: 'done', asking: null, text: 'Something went wrong. Please ask again.', offers: [] });
    broken.mockRestore();
    const next = ask('which of these is quietest');
    await settle();
    mac.asked.at(-1)!.reply('{"shortReply":"The second."}');
    await next;
    expect(reply()).toMatchObject({ status: 'done', text: 'The second.' });
  });

  it('keeps an answer to Oasis out of the group chat', async () => {
    const rt = useTripRegistryStore.getState().getActiveRuntime();
    const before = rt.multiDoc.listChannelMessages('#trip-general').length;
    const done = ask('which is best for my back problem');
    await settle();
    mac.asked[0].reply('{"shortReply":"The first."}');
    await done;
    expect(rt.multiDoc.listChannelMessages('#trip-general')).toHaveLength(before);
  });

  it('leaves the axes a model chose alone, and still sorts by itself when the model did not', async () => {
    mode('drive');
    for (const [answer, axis] of [['axis y price\nHere you go.', 'price'], ['Here you go.', 'avgTempF']]) {
      const done = ask('somewhere warm please');
      await settle();
      mac.asked.at(-1)!.reply(answer);
      await done;
      expect(sp().yAxis).toBe(axis);
    }
  });

  it('shows a long answer in full, as plain prose or as the closing JSON', async () => {
    const long = `Card one is the best deal. ${'It has a kitchen, a pool and free cancellation. '.repeat(6)}Book by Friday.`;
    for (const text of [long, JSON.stringify({ shortReply: long })]) {
      const done = ask('which of these is quietest');
      await settle();
      const asked = mac.asked.at(-1)!;
      mac.chunk(asked.req.requestId, text);
      asked.reply(text);
      expect((await done).replyText).toBe(long);
      expect(reply().text).toBe(long);
    }
  });
});

describe('stopping and replacing', () => {
  it('stop cancels the model, stops motion and nothing late appears', async () => {
    mode('drive');
    const halted = vi.fn();
    const off = commandBus.onCancelGlide(halted);
    const done = ask('sort these for me please');
    await settle();
    const { req, reply: answer } = mac.asked[0];
    mac.chunk(req.requestId, 'say "Sorting."\n');
    stopOasis();
    off();
    expect(mac.cancelled).toEqual([req.requestId]);
    expect(halted).toHaveBeenCalled();
    expect(reply()).toMatchObject({ status: 'stopped', text: '' });
    mac.chunk(req.requestId, 'axis x durationHours\n');
    answer('axis x durationHours\n{"shortReply":"Late."}');
    expect((await done).replyText).toBe('');
    await settle();
    expect(sp().xAxis).toBe('price');
    expect(reply().status).toBe('stopped');
  });

  it('stop takes away the waiting taps, and keeps the way to undo what was already done', async () => {
    mode('guide');
    void ask('open the first one');
    await settle();
    mac.chunk(mac.asked[0].req.requestId, 'open #1\n');
    expect(useGovernanceUiStore.getState().guideHighlightedIds).toHaveLength(1);
    stopOasis();
    expect(reply().offers).toEqual([]);
    expect(useGovernanceUiStore.getState().guideHighlightedIds).toEqual([]);

    mode('drive');
    void ask('sort these somehow');
    await settle();
    mac.chunk(mac.asked[1].req.requestId, 'axis x wifiMbps\n');
    expect(sp().xAxis).toBe('wifiMbps');
    stopOasis();
    expect(reply().did).toHaveLength(1);
    undoFlight();
    expect(sp().xAxis).toBe('price');
  });

  it('an answer in an open thread is not also shown above the message box', async () => {
    useGovernanceUiStore.getState().setThreadSheetOpen(true);
    const done = submitOmniComposerInput({ text: '@oasis which of these is quietest', target: '#trip-general' });
    await settle();
    expect(reply().status).toBe('thinking');
    mac.asked[0].reply('The first one.');
    await done;
    expect(reply().status).toBe('idle');
    useGovernanceUiStore.getState().setThreadSheetOpen(false);
  });

  it('a new question replaces the old one: late words, commands and second tries never appear', async () => {
    useModels([GEMINI, CHATGPT]);
    mode('drive');
    const first = ask('sort these for me please');
    await settle();
    const old = mac.asked[0];
    mac.chunk(old.req.requestId, 'say "Old answer."\n');
    const second = ask('what about the weather there');
    await settle();
    expect(mac.cancelled).toEqual([old.req.requestId]);
    expect(reply()).toMatchObject({ status: 'thinking', text: '' });
    mac.chunk(old.req.requestId, 'say "Old again."\naxis x durationHours\n');
    // The old reply asks for a harder think, which would send a second request.
    old.reply('{"shortReply":"Old.","needsFrontierEscalation":true}');
    await first;
    await settle();
    expect(mac.asked).toHaveLength(2);
    expect(reply().text).toBe('');
    mac.asked[1].reply('{"shortReply":"Warm and dry."}');
    await second;
    expect(reply()).toMatchObject({ status: 'done', text: 'Warm and dry.' });
    expect(sp().xAxis).toBe('price');
  });

  it('commands for one trip never run on another', async () => {
    mode('drive');
    const done = ask('sort these for me please');
    await settle();
    const reg = useTripRegistryStore.getState();
    reg.switchTrip(reg.getTripsForActiveUser().find((t) => t.tripId !== reg.activeTripId)!.tripId);
    const before = sp().xAxis;
    mac.asked[0].reply('axis x durationHours\nopen #1\n{"shortReply":"Sorted."}');
    await done;
    expect(sp()).toMatchObject({ xAxis: before, focusedItemId: null });
  });

  it('a harder second try replaces the first words and does not repeat its commands', async () => {
    mode('drive');
    const zooms = vi.fn();
    setFlightCamera({ stepZoom: zooms, resetCamera: vi.fn(), glideTo: vi.fn() });
    const done = ask('sort these for me please');
    await settle();
    mac.asked[0].reply('zoom in\n{"shortReply":"Let me think.","needsFrontierEscalation":true}');
    await settle();
    expect(mac.asked).toHaveLength(2);
    expect(mac.asked[1].req.requestId).not.toBe(mac.asked[0].req.requestId);
    mac.asked[1].reply('zoom in\n{"summary":"Worked it out."}');
    await done;
    expect(zooms).toHaveBeenCalledTimes(1);
    expect(reply().text).toBe('Worked it out.');
  });
});
