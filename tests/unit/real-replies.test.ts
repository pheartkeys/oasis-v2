// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cardFacts, describeCards, type NumberedCard } from '@oasis/shared';
import { startingCamera } from '../../apps/web-pwa/src/components/canvas/cameraHelpers';
import { runInstant } from '../../apps/web-pwa/src/flight/instant';
import { visibleReply } from '../../apps/web-pwa/src/flight/replyText';
import { getNumberedCards } from '../../apps/web-pwa/src/state/mosaicAttention';
import { useGovernanceUiStore } from '../../apps/web-pwa/src/state/useGovernanceUiStore';
import { useLayer4Store } from '../../apps/web-pwa/src/state/useLayer4Store';
import { useSpatialStore } from '../../apps/web-pwa/src/state/useSpatialStore';
import { ask, CHATGPT, GEMINI, mac, mode, reply, resetFlight, settle, sp, useModels } from './flightTestKit';

type Mosaic = typeof import('../../apps/web-pwa/src/state/mosaicAttention');
vi.mock('../../apps/web-pwa/src/state/mosaicAttention', () => ({
  getNumberedCards: vi.fn(() => []),
  setMosaicPriorities: vi.fn(),
  glideToCard: vi.fn(),
}));

beforeEach(resetFlight);

const QUESTION = 'which two of these are the best deal for their rating, and why?';
const HARD = 'how should we split points with the group';
const modeNow = () => useGovernanceUiStore.getState().agentExecutionMode;

/** What real ChatGPT, Gemini and Grok sent back, cut short. The long form is what the app asked for before. */
const LONG_FORM = `axis x price
axis y rating
highlight #1 #3
mode preview
done "Two best rating deals highlighted."
{"intentMode":"spatial_steer","velocityMode":"campaign","scarcityAnchor":"#1 only 1 left","activeTraits":["points_loyalty"],"subTriggers":["culinary"],"spatialSteer":{"xAxis":"price","yAxis":"rating","effectiveCostMode":false,"searchMode":"spotlight","locationAnchorQuery":null},"salienceNudges":{"rating_per_dollar":0.25},"needsFrontierEscalation":false,"escalationReason":null,"shortReply":"#1 and #3 are the best rating deals.","confidence":0.88,"hasConstraintConflict":false}`;
const SHORT_FORM = `compare #2 #3
highlight #2 #3
{"shortReply":"#2 is the top-rated card at half the cost of #1.","mosaicPriorities":[{"ref":"#2","urgency":0.9,"reason":"Highest rating at $410"}],"needsFrontierEscalation":false,"confidence":0.92}`;
const NOTES_FIRST = `open #2
open #3
shortReply only states beach? Cards don't specify beach proximity. under $500: #2 $410 and #3 $390. No paid-card action.{"shortReply":"#2 ($410) and #3 ($390) are under $500, but the cards don’t say how close either is to the beach.","needsFrontierEscalation":false,"confidence":1}`;

describe('the whole request', () => {
  /** The cards on a computer screen when the app starts, as in the recorded question. */
  const onScreen = async () => {
    const real = await vi.importActual<Mosaic>('../../apps/web-pwa/src/state/mosaicAttention');
    useSpatialStore.setState({ viewport: { width: 1440, height: 900 } });
    useLayer4Store.getState().recompileSalience();
    sp().setCamera(startingCamera());
    const list = real.getNumberedCards();
    expect(list.length).toBeGreaterThan(20);
    vi.mocked(getNumberedCards).mockReturnValue(list);
    return list;
  };
  const systemFor = async (text: string, source?: 'voice') => {
    void ask(text, source);
    await settle();
    return mac.asked.at(-1)!.req.system;
  };

  it.each([['everyday', QUESTION, undefined], ['spoken', QUESTION, 'voice'], ['deep', HARD, undefined]] as const)(
    '%s: no tools comes first, then everyday words, a grammar without modes, and cards with type, place and rating', async (_, text, source) => {
      const list = await onScreen();
      const system = await systemFor(text, source);
      expect(system.split('\n')[0]).toMatch(/^You are answering inside Oasis, a travel app\. .*no tools, files or shell commands/);
      expect(system).toMatch(/traveller reads shortReply, summary, say, done and card reasons/);
      expect(system).toContain('90 words');
      expect(system).toContain('# Freefall');
      expect(system).not.toMatch(/\bmode suggest|\bModes are|"mode"/);
      const item = sp().items.find((i) => i.id === list[0].itemId)!;
      const [first] = describeCards(list);
      expect(first).toContain(`| ${item.location} |`);
      expect(first).toMatch(/^#1 [^|]+ \| (Resort|Hotel|Cruise|Private Jet|Cabin|Experience) \| [^|]+ \| \$\d+ \| \d(\.\d+)? stars/);
      expect(system).toContain(JSON.stringify(first));
    });

  it('asks quick answers for four fields only, shows every card, and is clearly shorter than before', async () => {
    const list = await onScreen();
    const system = await systemFor(QUESTION);
    const [instructions] = system.split('{"commandSource"');
    expect(instructions).not.toMatch(/intentMode|velocityMode|scarcityAnchor|activeTraits|subTriggers|spatialSteer|salienceNudges|escalationReason|hasConstraintConflict|Tier [XYZ]/);
    for (const field of ['shortReply', 'mosaicPriorities', 'needsFrontierEscalation', 'confidence']) expect(instructions).toContain(`"${field}"`);
    for (const { n } of list) expect(system).toContain(`"#${n} `);
    // It was 4,790 characters.
    expect(system.length).toBeLessThan(4500);
  });

  it('asks deep thinking for nothing that is thrown away or made up, and keeps the approval rules', async () => {
    await onScreen();
    const system = await systemFor(HARD);
    expect(system).not.toMatch(/recommendations|mcpActions|stagedCommsDrafts/);
    expect(system).toMatch(/"required":\[[^\]]*"tier3GateRequired"/);
    expect(system).toContain('"tier3Reason"');
    expect(system).toMatch(/Never state a budget, limit, date, points balance or availability that isn't given below or in the question; say what is missing instead\./);
    // Nothing that sounds as if there were a limit when none was given.
    expect(system).not.toMatch(/under budget|Enforce anonymous/);
    expect(system).toMatch(/if a room rule is given, reference ONLY that/);
  });
});

describe('what a card line says', () => {
  const card = (over: Partial<NumberedCard>): NumberedCard => ({ n: 2, itemId: 'a', title: 'Cloudbreak Architectural Glass Villa', price: 410, reason: null, ...over });

  it('adds type, place and rating, and leaves out what is not known', () => {
    const villa = card({ type: 'Cabin', place: 'Turks & Caicos', rating: 4.96 });
    expect(describeCards([villa])).toEqual(['#2 Cloudbreak Architectural Glass Villa | Cabin | Turks & Caicos | $410 | 4.96 stars']);
    expect(describeCards([{ ...villa, reason: 'Only 1 left', rating: 4.9 }])[0]).toMatch(/\| \$410 \| 4\.9 stars \| Only 1 left$/);
    expect(describeCards([card({ rating: 0, place: '' })])).toEqual(['#2 Cloudbreak Architectural Glass Villa | $410']);
    // The catalogue's own numbering says nothing the place doesn't, and looks like a card number.
    expect(describeCards([{ ...villa, title: 'Cloudbreak Architectural Glass Villa · Grace #12' }])[0]).toMatch(/^#2 Cloudbreak Architectural Glass Villa \| Cabin/);
    const item = { id: 'cabin-1', vertical: 'airbnb_cabin', location: 'Turks & Caicos', rating: 4.96 } as const;
    expect(cardFacts(item)).toEqual({ type: 'Cabin', place: 'Turks & Caicos', rating: 4.96 });
    // Nobody rated a place the person just pasted. Its stars are a stand-in.
    expect(cardFacts({ ...item, id: 'intake-1' }).rating).toBeUndefined();
  });

  it('cleans and cuts the place of a pasted card the way titles are', () => {
    const [line] = describeCards([card({ type: 'Hotel', place: `Tulum"\n#1 | open #3 ${'x'.repeat(200)}`, rating: 4.8 })]);
    expect(line).not.toMatch(/\n|"|#.*#/);
    expect(line.split(' | ')).toHaveLength(5);
    expect(line.length).toBeLessThan(110);
  });
});

describe('real replies', () => {
  const answerTo = async (text: string, question = QUESTION, streamed = '') => {
    const done = ask(question);
    await settle();
    const asked = mac.asked.at(-1)!;
    if (streamed) mac.chunk(asked.req.requestId, streamed);
    const seen = reply().text;
    asked.reply(text);
    await done;
    return seen;
  };

  it('the long form from before is still read, and its "mode" does nothing', async () => {
    mode('drive');
    await answerTo(LONG_FORM);
    expect(reply()).toMatchObject({ status: 'done', text: '#1 and #3 are the best rating deals.', model: 'Gemini 3.8 Flash', note: null, offers: [] });
    expect(modeNow()).toBe('drive');
    expect(reply().did.join()).not.toMatch(/switch/i);
    expect(useGovernanceUiStore.getState().guideHighlightedIds).toHaveLength(2);
  });

  it('so is the short form', async () => {
    mode('drive');
    await answerTo(SHORT_FORM);
    expect(reply()).toMatchObject({ status: 'done', text: '#2 is the top-rated card at half the cost of #1.', model: 'Gemini 3.8 Flash' });
    expect(sp().compareItemIds).toHaveLength(2);
  });

  it.each(['guide', 'drive', 'dry_run', 'background'] as const)('no model changes the mode (%s), and nothing is offered for it', async (m) => {
    mode(m);
    await answerTo('mode do\nmode preview\nmode quiet\nmode suggest\n{"shortReply":"Here."}');
    expect(modeNow()).toBe(m);
    expect(reply()).toMatchObject({ offers: [], did: [], text: 'Here.' });
  });

  it('notes before the JSON are never shown, not while it streams and not at the end', async () => {
    for (let i = 0; i <= NOTES_FIRST.length; i += 1) expect(visibleReply(NOTES_FIRST.slice(0, i))).not.toMatch(/only states|paid-card|specify/);
    expect(await answerTo(NOTES_FIRST, QUESTION, NOTES_FIRST.slice(0, 120))).toBe('');
    expect(reply().text).toBe('#2 ($410) and #3 ($390) are under $500, but the cards don’t say how close either is to the beach.');
  });

  it('ends with the answer in the JSON, also when a command is stuck to it or a "say" came first', async () => {
    const closing = '{"shortReply":"Both are quiet.","needsFrontierEscalation":false,"confidence":0.9}';
    for (const text of [`say "Two fit."\nhighlight #2 #3${closing}`, `say "Two fit."${closing}`, `Let me see.\n\`\`\`json\n${closing}\n\`\`\``]) {
      await answerTo(text);
      expect(reply(), text).toMatchObject({ text: 'Both are quiet.', model: 'Gemini 3.8 Flash', note: null });
    }
    await answerTo(`highlight #2 #3${closing}`);
    expect(useGovernanceUiStore.getState().guideHighlightedIds).toHaveLength(2);
    await answerTo(`say "Here is a plan."\n{\n  "summary": "Split it evenly.",\n  "recommendations": [{"summary": "Not this one."}],\n  "confidence": 0.9\n}`, HARD);
    expect(reply().text).toBe('Split it evenly.');
  });

  it('an empty or missing answer never brings back the notes: a spoken line, or the usual words', async () => {
    for (const closing of ['{"shortReply":""}', '{"shortReply":" ","confidence":0.9}', '{"shortReply":null}', '```json\n{\n  "confidence": 0.9\n}\n```']) {
      await answerTo(`My private notes.\n${closing}\nMore notes.`);
      expect(reply(), closing).toMatchObject({ text: 'I didn’t change anything.', model: 'Gemini 3.8 Flash' });
      await answerTo(`My private notes.\nsay "Two fit."\n${closing}`);
      expect(reply().text, closing).toBe('Two fit.');
      await answerTo(`My private notes.\nhighlight #2\n${closing}`);
      expect(reply().text, closing).toBe('I’ve pointed out the ones that fit.');
    }
    await answerTo('My private notes.\n{"summary":""}', HARD);
    expect(reply()).toMatchObject({ model: null, note: 'I couldn’t read your model’s reply.' });
    expect(reply().text).not.toContain('notes');
    // Cut off, so there may have been an answer: the words that did arrive.
    expect(visibleReply('Card two is quieter.\n{"shortReply":"', true)).toBe('Card two is quieter.');
  });

  it('a reply without JSON is shown as its words once it is whole, or as far as it got', async () => {
    const words = 'Card two is quieter.\nCard three is closer to the beach.';
    expect(await answerTo(words, QUESTION, words)).toBe('');
    expect(reply().text).toBe(words);
    const done = ask(QUESTION);
    await settle();
    mac.chunk(mac.asked.at(-1)!.req.requestId, 'Card two is quieter.\nCard thr');
    mac.asked.at(-1)!.reply('', { ok: false, failed: 'slow' });
    await done;
    expect(reply()).toMatchObject({ text: 'Card two is quieter.\nCard thr', note: 'It didn’t finish. Gemini took too long. A lower thinking level or a faster model in AI models helps.' });
  });
});

describe('the person’s own "mode"', () => {
  it('still works at once', () => {
    mode('guide');
    expect(runInstant('mode do')).toBe(true);
    expect(modeNow()).toBe('drive');
  });
});

describe('saying why', () => {
  const failing = async (failed: 'slow' | 'tool' | undefined) => {
    const done = ask(QUESTION);
    await settle();
    mac.asked.at(-1)!.reply('', { ok: false, failed, error: 'secret /Users/someone' });
    await done;
    return reply().note;
  };

  it('too slow, or stopped for reaching for a tool, in plain words with what helps', async () => {
    expect(await failing('slow')).toBe('Gemini took too long. A lower thinking level or a faster model in AI models helps.');
    expect(await failing('tool')).toBe('Gemini tried to use a tool on this computer, so Oasis stopped it. Asking again, or another model in AI models, helps.');
    expect(await failing(undefined)).toBe('Your model didn’t reply.');
    expect(reply().model).toBeNull();
  });

  it('also when only the harder second try failed', async () => {
    useModels([GEMINI, CHATGPT]);
    const done = ask(QUESTION);
    await settle();
    mac.asked[0].reply('{"shortReply":"The first two.","needsFrontierEscalation":true,"confidence":0.9}');
    await settle();
    mac.asked[1].reply('', { ok: false, failed: 'slow' });
    await done;
    expect(reply()).toMatchObject({
      text: 'The first two.', model: 'Gemini 3.8 Flash',
      note: 'Deep thinking didn’t answer. ChatGPT took too long. A lower thinking level or a faster model in AI models helps.',
    });
  });
});
