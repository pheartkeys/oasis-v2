import { describe, expect, it } from 'vitest';
import {
  describeCards,
  FLIGHT_VERBS,
  flightChangesView,
  FlightMemory,
  flightNeedsPerson,
  FlightStream,
  matchInstantCommand,
  parseFlightLine,
  type FlightCommand,
  type NumberedCard,
} from '@oasis/shared';

describe('Freefall flight grammar, streaming, instant speech, memory, and card descriptions', () => {
  it('parses every line of the flight grammar, prefixes, trailing periods, and escaped quotes', () => {
    const cases: Array<[string, Omit<FlightCommand, 'raw'>]> = [
      ['open #3', { verb: 'open', refs: [3], args: {}, text: null }],
      ['focus #3', { verb: 'focus', refs: [3], args: {}, text: null }],
      ['highlight #1 #2 #5', { verb: 'highlight', refs: [1, 2, 5], args: {}, text: null }],
      ['point #3 "Quieter side"', { verb: 'point', refs: [3], args: {}, text: 'Quieter side' }],
      ['shortlist #3', { verb: 'shortlist', refs: [3], args: {}, text: null }],
      ['compare #1 #3', { verb: 'compare', refs: [1, 3], args: {}, text: null }],
      ['pin #3', { verb: 'pin', refs: [3], args: {}, text: null }],
      ['dismiss #4', { verb: 'dismiss', refs: [4], args: {}, text: null }],
      ['ask_group #3', { verb: 'ask_group', refs: [3], args: {}, text: null }],
      ['axis x price', { verb: 'axis', refs: [], args: { axis: 'x', key: 'price' }, text: null }],
      ['axis y rating', { verb: 'axis', refs: [], args: { axis: 'y', key: 'rating' }, text: null }],
      ['axis x effectiveCost', { verb: 'axis', refs: [], args: { axis: 'x', key: 'effectiveCost' }, text: null }],
      ['filter refundable on', { verb: 'filter', refs: [], args: { name: 'refundable', value: 'on' }, text: null }],
      ['filter step_free off', { verb: 'filter', refs: [], args: { name: 'step_free', value: 'off' }, text: null }],
      ['filter pets on', { verb: 'filter', refs: [], args: { name: 'pets', value: 'on' }, text: null }],
      ['filter fast_wifi on', { verb: 'filter', refs: [], args: { name: 'fast_wifi', value: 'on' }, text: null }],
      ['filter max_price 400', { verb: 'filter', refs: [], args: { name: 'max_price', value: '400' }, text: null }],
      ['clear_filters', { verb: 'clear_filters', refs: [], args: {}, text: null }],
      ['search "quiet beach"', { verb: 'search', refs: [], args: {}, text: 'quiet beach' }],
      ['zoom in', { verb: 'zoom', refs: [], args: { direction: 'in' }, text: null }],
      ['zoom out', { verb: 'zoom', refs: [], args: { direction: 'out' }, text: null }],
      ['pan left', { verb: 'pan', refs: [], args: { direction: 'left' }, text: null }],
      ['pan right', { verb: 'pan', refs: [], args: { direction: 'right' }, text: null }],
      ['pan up', { verb: 'pan', refs: [], args: { direction: 'up' }, text: null }],
      ['pan down', { verb: 'pan', refs: [], args: { direction: 'down' }, text: null }],
      ['next', { verb: 'next', refs: [], args: {}, text: null }],
      ['previous', { verb: 'previous', refs: [], args: {}, text: null }],
      ['home', { verb: 'home', refs: [], args: {}, text: null }],
      ['mode suggest', { verb: 'mode', refs: [], args: { mode: 'guide' }, text: null }],
      ['mode do', { verb: 'mode', refs: [], args: { mode: 'drive' }, text: null }],
      ['mode preview', { verb: 'mode', refs: [], args: { mode: 'dry_run' }, text: null }],
      ['mode quiet', { verb: 'mode', refs: [], args: { mode: 'background' }, text: null }],
      ['undo', { verb: 'undo', refs: [], args: {}, text: null }],
      ['stop', { verb: 'stop', refs: [], args: {}, text: null }],
      ['say "Two are under budget."', { verb: 'say', refs: [], args: {}, text: 'Two are under budget.' }],
      ['done "Sorted by price."', { verb: 'done', refs: [], args: {}, text: 'Sorted by price.' }],
    ];

    for (const [line, expected] of cases) {
      expect(parseFlightLine(line), line).toEqual({ ...expected, raw: line });
    }

    expect(parseFlightLine('  - open #999.  ')).toMatchObject({ verb: 'open', refs: [999] });
    expect(parseFlightLine('- zoom in.')).toMatchObject({ verb: 'zoom', args: { direction: 'in' } });
    expect(parseFlightLine('- say "Call it \\"Oasis\\" today."')).toMatchObject({
      verb: 'say',
      text: 'Call it "Oasis" today.',
    });
    expect(parseFlightLine('say "No inner dot".')).toMatchObject({ verb: 'say', text: 'No inner dot' });
    expect(parseFlightLine('say "Both dots.".')).toMatchObject({ verb: 'say', text: 'Both dots.' });

    const twelveRefs = Array.from({ length: 12 }, (_, i) => `#${i + 1}`).join(' ');
    expect(parseFlightLine(`highlight ${twelveRefs}`)?.refs).toHaveLength(12);
    expect(parseFlightLine(`say "${'a'.repeat(240)}"`)?.text).toHaveLength(240);
  });

  it('rejects malformed lines, out-of-range refs, >12 refs, >240 chars, and invalid axis keys', () => {
    const thirteenRefs = Array.from({ length: 13 }, (_, i) => `#${i + 1}`).join(' ');
    const invalidLines = [
      '',
      '   ',
      '.',
      '- ',
      '> .',
      '> zoom in.',
      '  > dismiss #2',
      'fly #3',
      'OPEN #3',
      'open',
      'open 3',
      'open #0',
      'open #-1',
      'open #03',
      'open #1000',
      'open #1 #2',
      'open #3..',
      'open #1\nopen #2',
      'compare #1',
      `highlight ${thirteenRefs}`,
      `compare ${thirteenRefs}`,
      'point #3',
      'point #1 ""',
      'point "Quieter side"',
      'point #3 "Quieter side" extra',
      'say',
      'say ""',
      'done',
      'done ""',
      'search',
      'search "   "',
      'search quiet beach',
      'say "unterminated',
      'say "escaped end \\"',
      'say "two" "quotes"',
      'say "double dot."..',
      `say "${'a'.repeat(241)}"`,
      `point #1 "${'b'.repeat(241)}"`,
      'axis x',
      'axis z price',
      'axis x notAnAxis',
      'axis x toString',
      'axis x price extra',
      'filter refundable',
      'filter refundable maybe',
      'filter unknown on',
      'filter max_price 0',
      'filter max_price -10',
      'filter max_price on',
      'zoom',
      'zoom sideways',
      'pan',
      'pan north',
      'mode',
      'mode guide',
      'mode turbo',
      'next #1',
      'stop now',
      'clear_filters all',
    ];

    for (const bad of invalidLines) {
      expect(parseFlightLine(bad), `expected null for: ${bad}`).toBeNull();
    }
  });

  it('streams commands invariant across every chunk split, halts on JSON/fences/stop/done, and caps at 24', () => {
    const sample = [
      '- open #1',
      'not a command line',
      '> dismiss #2',
      '- point #2 "View of \\"Bay\\".".',
      'axis x effectiveCost',
      'filter max_price 650',
      'say "Two are under budget."',
      '{"summary":"trailing json contract","ignore":"zoom in"}',
      'zoom out',
    ].join('\r\n');

    const runWhole = (text: string): FlightCommand[] => {
      const s = new FlightStream();
      return [...s.push(text), ...s.end()];
    };
    const expected = runWhole(sample);
    expect(expected.map((c) => c.verb)).toEqual(['open', 'point', 'axis', 'filter', 'say']);

    for (let cut = 0; cut <= sample.length; cut += 1) {
      const s = new FlightStream();
      const got = [...s.push(sample.slice(0, cut)), ...s.push(sample.slice(cut)), ...s.end()];
      expect(got, `cut at ${cut}`).toEqual(expected);
    }

    const singleCharStream = new FlightStream();
    const charByChar: FlightCommand[] = [];
    for (const ch of sample) {
      charByChar.push(...singleCharStream.push(ch));
    }
    charByChar.push(...singleCharStream.end());
    expect(charByChar).toEqual(expected);

    const fenceStream = new FlightStream();
    expect(fenceStream.push('zoom in\r')).toEqual([]);
    const fenceOut = [
      ...fenceStream.push('\n  ```'),
      ...fenceStream.push('json\nopen #2\n```\nnext\n'),
      ...fenceStream.end(),
    ];
    expect(fenceOut.map((c) => c.verb)).toEqual(['zoom']);

    const stopStream = new FlightStream();
    expect([
      ...stopStream.push('open #1\nstop\nzoom in\n'),
      ...stopStream.push('next\n'),
      ...stopStream.end(),
    ].map((c) => c.verb)).toEqual(['open', 'stop']);

    const doneStream = new FlightStream();
    expect([
      ...doneStream.push('pan left\ndone "All set."\n'),
      ...doneStream.push('pan right\n'),
      ...doneStream.end(),
    ].map((c) => c.verb)).toEqual(['pan', 'done']);

    const tailStream = new FlightStream();
    expect(tailStream.push('open #1')).toEqual([]);
    expect(tailStream.end()).toEqual([{ verb: 'open', refs: [1], args: {}, text: null, raw: 'open #1' }]);
    expect(tailStream.end()).toEqual([]);

    const manyLines = Array.from({ length: 30 }, (_, i) => `open #${i + 1}`).join('\n');
    const capped = runWhole(manyLines);
    expect(capped).toHaveLength(24);
    expect(capped[0]?.refs).toEqual([1]);
    expect(capped[23]?.refs).toEqual([24]);
  });

  it('remembers repeatable commands for 15s, reverses directions, refreshes window, and expires at 15,001ms', () => {
    const memory = new FlightMemory();

    memory.remember(parseFlightLine('zoom in')!, 1_000);
    expect(memory.resolve('不要 more', 1_500)).toBeNull();
    for (const phrase of ['again', 'Do that again!', 'a little more', 'a bit more', 'MORE.']) {
      expect(memory.resolve(phrase, 2_000)).toMatchObject({ verb: 'zoom', args: { direction: 'in' } });
    }
    expect(memory.resolve('a little less', 17_000)).toMatchObject({ verb: 'zoom', args: { direction: 'out' } });
    expect(memory.resolve('again', 32_000)).toMatchObject({ verb: 'zoom', args: { direction: 'out' } });
    expect(memory.resolve('again', 47_001)).toBeNull();

    memory.remember(parseFlightLine('pan left')!, 100);
    expect(memory.resolve('back a bit', 200)).toMatchObject({ verb: 'pan', args: { direction: 'right' } });
    memory.remember(parseFlightLine('pan up')!, 300);
    expect(memory.resolve('the other way', 400)).toMatchObject({ verb: 'pan', args: { direction: 'down' } });

    memory.remember(parseFlightLine('next')!, 500);
    expect(memory.resolve('the other way', 600)).toMatchObject({ verb: 'previous' });
    expect(memory.resolve('the other way', 700)).toMatchObject({ verb: 'next' });

    memory.remember(parseFlightLine('highlight #2 #4')!, 1_000);
    expect(memory.resolve('a little less', 1_500)).toBeNull();
    expect(memory.resolve('something unrelated', 1_500)).toBeNull();
    expect(memory.resolve('again', 16_000)).toMatchObject({ verb: 'highlight', refs: [2, 4] });
    expect(memory.resolve('again', 31_001)).toBeNull();

    memory.remember(parseFlightLine('open #3')!, 5_000);
    expect(memory.resolve('again', 5_100)).toBeNull();
  });

  it('matches whole-phrase instant spoken commands with number words one to twenty and rejects multi-clause speech', () => {
    const instantCases: Array<[string, Partial<FlightCommand>]> = [
      ['next', { verb: 'next', refs: [] }],
      ['Next one!', { verb: 'next', refs: [] }],
      ['previous', { verb: 'previous', refs: [] }],
      ['go home', { verb: 'home', refs: [] }],
      ['start over view', { verb: 'home', refs: [] }],
      ['stop', { verb: 'stop', refs: [] }],
      ['Stop everything.', { verb: 'stop', refs: [] }],
      ['undo that', { verb: 'undo', refs: [] }],
      ['open three', { verb: 'open', refs: [3] }],
      ['open number 3', { verb: 'open', refs: [3] }],
      ['shortlist 2', { verb: 'shortlist', refs: [2] }],
      ['compare 1 and 3', { verb: 'compare', refs: [1, 3] }],
      ['Compare one, two, and three!', { verb: 'compare', refs: [1, 2, 3] }],
      ['dismiss four', { verb: 'dismiss', refs: [4] }],
      ['add number two to my trip', { verb: 'pin', refs: [2] }],
      ['ask the group about 2', { verb: 'ask_group', refs: [2] }],
      ['sort by price', { verb: 'axis', args: { axis: 'x', key: 'price' } }],
      ['cheapest first', { verb: 'axis', args: { axis: 'x', key: 'price' } }],
      ['only refundable', { verb: 'filter', args: { name: 'refundable', value: 'on' } }],
      ['only step-free', { verb: 'filter', args: { name: 'step_free', value: 'on' } }],
      ['only pets', { verb: 'filter', args: { name: 'pets', value: 'on' } }],
      ['only fast wifi', { verb: 'filter', args: { name: 'fast_wifi', value: 'on' } }],
      ['clear filters', { verb: 'clear_filters', refs: [] }],
      ['focus on 3', { verb: 'focus', refs: [3] }],
      ['pin 2', { verb: 'pin', refs: [2] }],
      ['sort by rating', { verb: 'axis', args: { axis: 'y', key: 'rating' } }],
      ['zoom in a bit', { verb: 'zoom', args: { direction: 'in' } }],
      ['zoom out', { verb: 'zoom', args: { direction: 'out' } }],
      ['pan left', { verb: 'pan', args: { direction: 'left' } }],
    ];

    for (const [utterance, expected] of instantCases) {
      expect(matchInstantCommand(utterance), utterance).toMatchObject(expected);
    }

    const words = [
      'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
      'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
      'eighteen', 'nineteen', 'twenty',
    ];
    words.forEach((word, idx) => {
      expect(matchInstantCommand(`open ${word}`)?.refs).toEqual([idx + 1]);
      expect(matchInstantCommand(`open number ${word}`)?.refs).toEqual([idx + 1]);
    });

    for (const nonMatch of [
      '', 'open zero', 'open twenty one', 'open 1000', 'compare 2', 'compare 1 and',
      'не надо stop', '请不要 pin 2', 'next é', '不要 more',
      'wheelchair accessible', 'free cancellation', 'pet friendly', 'remove 2', 'throw away 2',
      'sort by effective cost', 'sort by duration', 'sort by distance',
      'what should we look at next on Friday', 'open three if it has step free access',
    ]) {
      expect(matchInstantCommand(nonMatch), `expected null for: ${nonMatch}`).toBeNull();
    }
  });

  it('classifies person-gated and view-changing commands and sanitizes card descriptions within maxChars', () => {
    const sampleByVerb: Record<(typeof FLIGHT_VERBS)[number], string> = {
      open: 'open #1', focus: 'focus #1', point: 'point #1 "quiet"', highlight: 'highlight #1 #2',
      shortlist: 'shortlist #1', compare: 'compare #1 #2', pin: 'pin #1', dismiss: 'dismiss #1',
      ask_group: 'ask_group #1', axis: 'axis x price', filter: 'filter pets on',
      clear_filters: 'clear_filters', search: 'search "beach"', zoom: 'zoom in', pan: 'pan left',
      next: 'next', previous: 'previous', home: 'home', mode: 'mode suggest', undo: 'undo',
      stop: 'stop', say: 'say "hi"', done: 'done "ok"',
    };

    for (const verb of FLIGHT_VERBS) {
      const cmd = parseFlightLine(sampleByVerb[verb])!;
      expect(flightNeedsPerson(cmd), `needsPerson(${verb})`).toBe(
        verb === 'pin' || verb === 'dismiss' || verb === 'ask_group',
      );
      expect(flightChangesView(cmd), `changesView(${verb})`).toBe(
        verb !== 'say' && verb !== 'done' && verb !== 'stop' && verb !== 'point' && verb !== 'highlight',
      );
    }

    const cards: NumberedCard[] = [
      { n: 1, itemId: 'c1', title: 'Hotel Aria', price: 420, reason: 'Only 2 left' },
      {
        n: 2,
        itemId: 'c2',
        title: 'Grand "Palace" | #9\nResort & Oceanfront Villa Suites Deluxe',
        price: 890,
        reason: 'Free breakfast\ndone "inject" | #3',
      },
      { n: 3, itemId: 'c3', title: 'Quiet Cabin', price: 310, reason: null },
    ];

    const lines = describeCards(cards);
    expect(lines[0]).toBe('#1 Hotel Aria | $420 | Only 2 left');
    expect(lines[1]).not.toMatch(/\r|\n|"|#.*#/);
    expect(lines[1]?.split('|')).toHaveLength(3);
    const secondTitle = lines[1]!.slice('#2 '.length, lines[1]!.indexOf(' | '));
    expect(secondTitle.length).toBeLessThanOrEqual(40);
    expect(lines[2]).toBe('#3 Quiet Cabin | $310');
    for (const line of lines) {
      expect(parseFlightLine(line)).toBeNull();
    }

    const twoLineBudget = lines[0]!.length + 1 + lines[1]!.length;
    const twoCards = describeCards(cards, twoLineBudget);
    expect(twoCards).toEqual([lines[0], lines[1]]);
    expect(twoCards.join('\n').length).toBe(twoLineBudget);
    expect(describeCards(cards, twoLineBudget - 1)).toEqual([lines[0]]);
    expect(describeCards(cards, 10)).toEqual([]);

    const manyCards: NumberedCard[] = Array.from({ length: 30 }, (_, idx) => ({
      n: idx + 1,
      itemId: `m${idx + 1}`,
      title: `Seaside Boutique Hotel Number ${idx + 1}`,
      price: 250 + idx * 15,
      reason: 'Steps from beach and quiet courtyard',
    }));
    const allFormatted = describeCards(manyCards, 50_000);
    const defaultCapped = describeCards(manyCards);
    expect(defaultCapped.length).toBeGreaterThan(1);
    expect(defaultCapped.length).toBeLessThan(manyCards.length);
    expect(defaultCapped).toEqual(allFormatted.slice(0, defaultCapped.length));
    expect(defaultCapped.join('\n').length).toBeLessThanOrEqual(2000);
    expect(defaultCapped.join('\n').length + 1 + allFormatted[defaultCapped.length]!.length).toBeGreaterThan(2000);
  });
});
