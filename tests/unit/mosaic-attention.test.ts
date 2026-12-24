import { describe, expect, it } from 'vitest';
import {
  ATTENTION_BANDS, buildMicroQuantileTreemap, CATALOG_ITEMS, rankAttention, SEEDED_SPONSORED_ENTRIES,
  type AttentionContext, type AttentionSignal, type LayoutRect, type MosaicItem, type TreemapWorkerRequest,
} from '@oasis/shared';
import { sampleAxisAtWorldCoord } from '../../apps/web-pwa/src/components/hud/axisRulerMath';
import { handleTreemapWorkerMessage } from '@oasis/shared/spatial/treemap.worker';

const request: TreemapWorkerRequest = {
  requestId: 1, items: CATALOG_ITEMS, xAxis: 'price', yAxis: 'rating', effectiveCostMode: true, searchMode: 'reflow',
};
const itemsById = new Map(CATALOG_ITEMS.map(item => [item.id, item]));
const context: AttentionContext = { velocityMode: 'campaign', scarcityAnchor: 'standard_balanced', signals: [] };
const signal = (item: MosaicItem, band: AttentionSignal['band'], urgency: number): AttentionSignal =>
  ({ itemId: item.id, band, urgency, reason: 'Check this first', source: 'skill' });

function stock(item: MosaicItem, remaining: number): MosaicItem {
  const tiers = item.specs.tiers.map((tier, i) => ({ ...tier, remaining: i ? remaining : 10 }));
  return { ...item, specs: { ...item.specs, tiers } };
}

const plenty = CATALOG_ITEMS.slice(0, 42).map(item => stock(item, 5));
const [first, second, third] = plenty;

describe('Attention priority', () => {
  it.each([['campaign', 0.4], ['express', 0.6], ['crisis_triage', 0.8]] as const)(
    'scales importance across the supplied items and blends urgency in %s', (velocityMode, share) => {
      const scoreById = new Map([[first.id, 20], [second.id, 25], [third.id, 40], ['missing', 100]]);
      const result = rankAttention({
        items: [first, second, third], scoreById,
        context: { ...context, velocityMode, signals: [signal(second, 'taste', 0.75)] },
      });
      expect(result.get(first.id)!.score).toBe(0);
      expect(result.get(second.id)!.score).toBeCloseTo(0.25 * (1 - share) + 0.75 * share);
      expect(result.get(third.id)!.score).toBeCloseTo(1 - share);
    },
  );

  it('uses the scarcest available tier without context and ignores abundant inventory', () => {
    const items = plenty.slice(0, 4).map((item, i) => stock(item, i + 1));
    const result = rankAttention({ items, scoreById: new Map() });
    const cards = items.map(item => result.get(item.id)!);
    expect(cards.map(c => c.rank)).toEqual([1, 2, 3, 4]);
    expect(cards[0]).toMatchObject({ urgency: 1, band: 'cliff', lead: true });
    expect(cards[1]).toMatchObject({ band: 'cliff', reason: 'Only 2 left' });
    expect(cards[2].urgency).toBeGreaterThan(0);
    expect(cards[3]).toMatchObject({ urgency: 0, reason: null, lead: false });
  });

  it.each([
    ['resort', 'club_or_villa_window'], ['private_jet', 'award_flight_or_pet_quota'],
    ['experience', 'hard_event_or_permit'],
  ] as const)('raises only matching %s inventory urgency by a quarter', (vertical, scarcityAnchor) => {
    const item = CATALOG_ITEMS.find(i => i.vertical === vertical)!;
    const params = { items: [stock(item, 2), stock(first, 2)], scoreById: new Map<string, number>() };
    const base = rankAttention(params);
    const boosted = rankAttention({ ...params, context: { ...context, scarcityAnchor } });
    expect(boosted.get(item.id)!.urgency).toBeCloseTo(Math.min(1, base.get(item.id)!.urgency * 1.25));
    expect(boosted.get(first.id)!.urgency).toBe(base.get(first.id)!.urgency);
    const capped = rankAttention({ ...params, items: [stock(item, 1)], context: { ...context, scarcityAnchor } });
    expect(capped.get(item.id)!.urgency).toBe(1);
  });

  it('honours every band at 0.5 even over a stronger lower band, then uses score and id', () => {
    for (let i = 0; i < ATTENTION_BANDS.length - 1; i++) {
      const result = rankAttention({
        items: [first, second, third], scoreById: new Map([[first.id, 0], [second.id, 1], [third.id, 2]]),
        context: { ...context, signals: [
          signal(first, ATTENTION_BANDS[i], 0.5), signal(second, ATTENTION_BANDS[i + 1], 1),
          signal(third, ATTENTION_BANDS[i + 1], 0.9),
        ] },
      });
      expect([first, third, second].map(item => result.get(item.id)!.rank)).toEqual([1, 2, 3]);
    }
    const tied = rankAttention({ items: [second, first], scoreById: new Map() });
    expect(tied.get(first.id)!.rank).toBe(1);
  });

  it('orders the same band by score even when urgencies straddle 0.5', () => {
    const params = { items: [first, second], scoreById: new Map([[first.id, 0], [second.id, 1]]) };
    const signals = [signal(first, 'anchor', 0.5), signal(second, 'anchor', 0.4)];
    const cards = rankAttention({ ...params, context: { ...context, signals } });
    expect(cards.get(second.id)!.score).toBeGreaterThan(cards.get(first.id)!.score);
    expect(cards.get(second.id)!.rank).toBe(1);
    const weak = rankAttention({ ...params, context: { ...context, signals: [signal(first, 'safety', 0.49)] } });
    expect(weak.get(second.id)!.rank).toBe(1);
  });

  it('selects the strongest applicable signal, ignores unknown ids and bounds bad inputs', () => {
    const items = [stock(first, 1), second, third, plenty[3]];
    const signals = [
      signal(first, 'safety', 0.5), signal(first, 'safety', 0.7), signal(first, 'anchor', 1),
      { ...signal(second, 'constraint', 9), reason: 'a'.repeat(74) },
      signal(third, 'anchor', NaN), signal(plenty[3], 'safety', -2), signal(plenty[4], 'safety', 1),
    ];
    const result = rankAttention({ items, scoreById: new Map(), context: { ...context, signals } });
    expect(result.size).toBe(4);
    expect(result.get(first.id)).toMatchObject({ rank: 1, urgency: 0.7, band: 'safety', reason: 'Check this first' });
    expect(result.get(second.id)).toMatchObject({ rank: 2, urgency: 1, reason: 'a'.repeat(60) });
    expect(result.get(third.id)!.urgency).toBe(0);
    expect(result.get(plenty[3].id)!.urgency).toBe(0);
  });

  it('ignores unknown bands and non-finite or non-numeric model urgencies', () => {
    const signals = [
      { ...signal(first, 'anchor', 1), band: 'urgent' },
      signal(first, 'safety', Infinity),
      { ...signal(first, 'safety', 1), urgency: '1' },
      signal(second, 'safety', 0.5),
    ] as AttentionSignal[];
    const result = rankAttention({ items: [first, second], scoreById: new Map(), context: { ...context, signals } });
    expect(result.get(first.id)).toMatchObject({ rank: 2, urgency: 0, reason: null });
    expect(result.get(second.id)!.lead).toBe(true);
  });

  it('keeps a valid model signal with an omitted reason', () => {
    const { reason, ...withoutReason } = signal(second, 'safety', 0.75);
    const result = rankAttention({
      items: [first, second], scoreById: new Map(),
      context: { ...context, signals: [withoutReason as AttentionSignal] },
    });
    expect(result.get(second.id)).toMatchObject({ rank: 1, urgency: 0.75, reason: '' });
  });

  it('offers only the specified actions at each rank and only suggests a cheaper date', () => {
    const curve = first.dateFlexCurve.map(d => ({ ...d, price: d.offsetDays === 0 ? 100 : 90 }));
    const items = [{ ...first, dateFlexCurve: curve }, ...plenty.slice(1)];
    const scoreById = new Map(items.map((item, i) => [item.id, 50 - i]));
    const result = rankAttention({ items, scoreById });
    const top = ['add_to_trip', 'ask_group', 'best_date', 'compare', 'shortlist', 'ask_oasis', 'dismiss'];
    items.forEach((item, i) => {
      expect(result.get(item.id)!.actions).toEqual(i === 0 ? top
        : i < 9 ? ['add_to_trip', 'compare', 'shortlist', 'ask_oasis', 'dismiss']
        : i < 40 ? ['shortlist', 'compare', 'dismiss'] : ['shortlist']);
    });
    for (const dateFlexCurve of [curve.filter(d => d.offsetDays !== 0), curve.map(d => ({ ...d, price: 90 }))]) {
      const flat = rankAttention({ items: [{ ...first, dateFlexCurve }], scoreById });
      expect(flat.get(first.id)!.actions).toEqual(top.filter(action => action !== 'best_date'));
    }
  });

  it('does not raise attention for paid placement', () => {
    const entry = SEEDED_SPONSORED_ENTRIES[0];
    const paid = { ...entry.item, commercial: entry.commercial };
    const scoreById = new Map([[first.id, 1], [paid.id, 0]]);
    expect(rankAttention({ items: [first, paid], scoreById })).toEqual(
      rankAttention({ items: [first, entry.item], scoreById }),
    );
  });
});

function median(values: number[]) {
  values.sort((a, b) => a - b);
  return (values[(values.length - 1) >> 1] + values[values.length >> 1]) / 2;
}

const area = (r: LayoutRect) => r.width * r.height;
const xValue = (r: LayoutRect) => itemsById.get(r.id)!.effectiveCost;
const yValue = (r: LayoutRect) => itemsById.get(r.id)!.rating;

describe('Mosaic placement by attention', () => {
  it('admits all nine urgent outsiders, re-ranks the halo and passes worker signals through', () => {
    const base = buildMicroQuantileTreemap(request);
    const outsiders = CATALOG_ITEMS.filter(item => !base.rectsById[item.id]).slice(0, 9);
    const attention = { ...context, signals: outsiders.map(item => signal(item, 'safety', 1)) };
    const response = handleTreemapWorkerMessage({
      type: 'COMPUTE_LAYOUT', request: { ...request, items: [...CATALOG_ITEMS], attention },
    });
    if (response.type !== 'LAYOUT_RESULT') throw new Error('Missing worker layout');
    const layout = response.result;
    const rects = Object.values(layout.rectsById);
    expect(rects).toHaveLength(306);
    for (const item of outsiders) expect(layout.rectsById[item.id].attention!.rank).toBeLessThanOrEqual(9);
    const expected = rankAttention({
      items: rects.map(r => itemsById.get(r.id)!),
      scoreById: new Map(rects.map(r => [r.id, Number(r.priorityScore.toFixed(4))])),
      context: attention,
    });
    for (const rect of rects) expect(rect.attention).toEqual(expected.get(rect.id));
    expect(buildMicroQuantileTreemap({ ...request, attention }).rectsById).toEqual(layout.rectsById);
  });

  it.each(['balanced', 'survey', 'focus'] as const)('gives the %s lead the largest area in the centre tile', density => {
    const layout = buildMicroQuantileTreemap({ ...request, density });
    const rects = Object.values(layout.rectsById).sort((a, b) => a.attention!.rank - b.attention!.rank);
    const middle = median(rects.map(area));
    expect(rects[0]).toMatchObject({ id: layout.leadItemId, tileX: 1, tileY: 1, attention: { lead: true, rank: 1 } });
    expect(area(rects[0])).toBeGreaterThan(Math.max(...rects.slice(1).map(area)));
    expect(area(rects[0])).toBeGreaterThanOrEqual(2.5 * middle);
    for (const rect of rects.slice(1, 9)) expect(area(rect)).toBeGreaterThanOrEqual(1.4 * middle);
    expect(median(rects.map(r => Math.max(r.width / r.height, r.height / r.width)))).toBeLessThan(1.65);
    if (density === 'balanced') {
      // Smallest visible and full cell areas measured on the original 306-card layout.
      expect(Math.min(...rects.map(area))).toBeGreaterThan(0.6 * 22517);
      expect(Math.min(...rects.map(r => r.cellWidth * r.cellHeight))).toBeGreaterThan(0.6 * 25323);
    }
  });

  it('pulls an extreme lead into the centre without crossing either median and labels only unpulled cards', () => {
    const extreme = CATALOG_ITEMS.reduce((a, b) => a.effectiveCost > b.effectiveCost ? a : b);
    const attention = { ...context, signals: [signal(extreme, 'safety', 1)] };
    const layout = buildMicroQuantileTreemap({ ...request, attention });
    expect(layout.leadItemId).toBe(extreme.id);
    expect(layout.rectsById[extreme.id]).toMatchObject({ tileX: 1, tileY: 1 });
    const rects = Object.values(layout.rectsById);
    const mx = median(rects.map(xValue));
    const my = median(rects.map(yValue));
    for (const r of rects) {
      expect((r.x + r.width / 2 - layout.worldWidth / 2) * (xValue(r) - mx), r.id).toBeGreaterThanOrEqual(0);
      expect((layout.worldHeight / 2 - r.y - r.height / 2) * (yValue(r) - my), r.id).toBeGreaterThanOrEqual(0);
    }
    for (const axis of ['x', 'y'] as const) {
      const isX = axis === 'x';
      const breaks = isX ? layout.xBreakpoints : layout.yBreakpoints;
      expect(breaks).toHaveLength(3);
      for (const bp of breaks) {
        const bulk = rects.filter(r => r.attention!.rank > 27 && (isX ? r.tileX : r.tileY) === bp.index);
        const values = bulk.map(isX ? xValue : yValue);
        expect([bp.minValue, bp.maxValue]).toEqual([Math.min(...values), Math.max(...values)]);
      }
    }
  });

  it('cuts columns, rows and cells in the pulled order, tapering from 90% to zero at rank 28', () => {
    const layout = buildMicroQuantileTreemap(request);
    const rects = Object.values(layout.rectsById);
    function checkOrder(value: (r: LayoutRect) => number, groups: LayoutRect[][], index: (r: LayoutRect) => number) {
      const ordered = [...rects].sort((a, b) => value(a) - value(b) || a.id.localeCompare(b.id));
      const position = new Map(ordered.map((r, i) => {
        const raw = i / (ordered.length - 1);
        const pull = Math.max(0, 0.9 - (r.attention!.rank - 1) / 30);
        return [r.id, (1 - pull) * raw + pull / 2];
      }));
      for (const group of groups) {
        const sorted = [...group].sort((a, b) => index(a) - index(b));
        let high = -Infinity;
        let previous = -Infinity;
        sorted.forEach((r, i) => {
          if (i && index(r) > index(sorted[i - 1])) previous = high;
          const pos = position.get(r.id)!;
          expect(pos + 1e-12).toBeGreaterThanOrEqual(previous);
          high = Math.max(high, pos);
        });
      }
    }
    checkOrder(xValue, [rects], r => r.tileX);
    checkOrder(yValue, [0, 1, 2].map(c => rects.filter(r => r.tileX === c)), r => -r.tileY);
    checkOrder(xValue, layout.tiles.map(t => t.items), r => r.microCol);
    const halves = layout.tiles.flatMap(t => [0, 1].map(c => t.items.filter(r => r.microCol === c)));
    checkOrder(yValue, halves, r => -r.microRow);
  });

  it('keeps short lists covered and the lead central even when there are few cards per tile', () => {
    for (const n of [1, 9, 10, 24, 60]) {
      const layout = buildMicroQuantileTreemap({ ...request, items: CATALOG_ITEMS.slice(0, n) });
      const rects = Object.values(layout.rectsById);
      expect(rects).toHaveLength(n);
      expect(rects.reduce((sum, r) => sum + r.cellWidth * r.cellHeight, 0))
        .toBeCloseTo(layout.worldWidth * layout.worldHeight, 2);
      expect(layout.rectsById[layout.leadItemId!]).toMatchObject({
        tileX: Math.floor(layout.cols / 2), tileY: Math.floor(layout.rows / 2),
      });
    }
  });

  it('never squeezes a card of a short list into a strip too thin to read', () => {
    let next = 7;
    const random = () => (next = (next * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 80; round++) {
      const onlyIds = CATALOG_ITEMS.map(item => ({ id: item.id, at: random() })).sort((a, b) => a.at - b.at)
        .slice(0, 9 + round % 12).map(({ id }) => id);
      const { rectsById, leadItemId } = buildMicroQuantileTreemap({ ...request, attention: { ...context, onlyIds } });
      const lead = rectsById[leadItemId!];
      for (const rect of Object.values(rectsById)) {
        expect(rect.height).toBeGreaterThan(55);
        expect(rect.width * rect.height).toBeLessThanOrEqual(lead.width * lead.height + 1);
      }
    }
  });

  it('keeps the lead largest even when both axes resolve to the same value', () => {
    const layout = buildMicroQuantileTreemap({ ...request, yAxis: 'effectiveCost' });
    const lead = layout.rectsById[layout.leadItemId!];
    const others = Object.values(layout.rectsById).filter(r => r !== lead);
    expect(area(lead)).toBeGreaterThan(Math.max(...others.map(area)));
  });

  it.each([
    ['cruise', { filters: { verticals: ['cruise'] } }],
    ['Mountain West', { filters: { query: 'Mountain West' } }],
    ['price and perks', { effectiveCostMode: false, yAxis: 'perkValue' }],
    ['perks and service tier', { xAxis: 'perkValue', yAxis: 'clientServiceTier', density: 'focus' }],
  ] as [string, Partial<TreemapWorkerRequest>][])('keeps the lead largest for %s', (_, options) => {
    const layout = buildMicroQuantileTreemap({ ...request, ...options });
    const rects = Object.values(layout.rectsById).sort((a, b) => a.attention!.rank - b.attention!.rank);
    expect(rects.length).toBeGreaterThanOrEqual(81);
    expect(layout.leadItemId).toBe(rects[0].id);
    expect(buildMicroQuantileTreemap({ ...request, ...options }).rectsById).toEqual(layout.rectsById);
    for (const size of [area, (r: LayoutRect) => r.cellWidth * r.cellHeight]) {
      const middle = median(rects.map(size));
      expect(size(rects[0])).toBeGreaterThan(Math.max(...rects.slice(1).map(size)));
      expect(size(rects[0])).toBeGreaterThanOrEqual(2.5 * middle);
      expect(Math.min(...rects.slice(1, 9).map(size))).toBeGreaterThanOrEqual(1.4 * middle);
    }
  });

  it.each([['Tokyo, Japan', 22], ['Scottsdale, Arizona', 34]] as const)(
    'labels both ruler midpoints at the median for %s', (query, count) => {
      const layout = buildMicroQuantileTreemap({ ...request, filters: { query } });
      const rects = Object.values(layout.rectsById);
      expect(rects).toHaveLength(count);
      expect(sampleAxisAtWorldCoord(layout.xBreakpoints, layout.worldWidth / 2, false))
        .toBeCloseTo(median(rects.map(xValue)));
      expect(sampleAxisAtWorldCoord(layout.yBreakpoints, layout.worldHeight / 2, true))
        .toBeCloseTo(median(rects.map(yValue)));
    },
  );

  it('keeps rulers populated on short fixed-size strips with no unpulled cards', () => {
    const layout = buildMicroQuantileTreemap({
      ...request, items: CATALOG_ITEMS.slice(0, 20), tileWidth: 400, tileHeight: 400,
    });
    expect(layout.xBreakpoints.length).toBeGreaterThan(0);
    expect(layout.yBreakpoints.length).toBeGreaterThan(0);
  });

  it('keeps the cabin lead largest when distance and travel time cluster together', () => {
    const layout = buildMicroQuantileTreemap({
      ...request, filters: { verticals: ['airbnb_cabin'] }, xAxis: 'distanceToCenterMi', yAxis: 'liveGpsTransitMin',
    });
    const lead = layout.rectsById[layout.leadItemId!];
    const others = Object.values(layout.rectsById).filter(r => r !== lead);
    expect(Math.max(...others.map(area)) / area(lead)).toBeLessThanOrEqual(1);
  });

  it('keeps the lead in the centre when a sparse outer row would give it the whole tile', () => {
    const layout = buildMicroQuantileTreemap({
      ...request, filters: { query: 'North America' }, xAxis: 'distanceToCenterMi', yAxis: 'liveGpsTransitMin',
    });
    expect(layout.rectsById[layout.leadItemId!]).toMatchObject({ tileX: 1, tileY: 1 });
  });

  it('uses only finite values on short and full rulers', () => {
    for (const count of [150, 20]) {
      const items = CATALOG_ITEMS.slice(0, count).map((item, i) =>
        i % 7 ? item : { ...item, effectiveCost: NaN, rating: Infinity });
      const layout = buildMicroQuantileTreemap({ ...request, items });
      for (const axis of [layout.xBreakpoints, layout.yBreakpoints]) {
        expect(axis).toHaveLength(count === 20 ? 2 : 3);
        expect(axis.every(b => Number.isFinite(b.minValue) && Number.isFinite(b.maxValue))).toBe(true);
      }
    }
  });

  it('honours reflow and elimination even for a safety signal', () => {
    const attention = { ...context, signals: [signal(first, 'safety', 1), signal(second, 'safety', 1)] };
    const layout = buildMicroQuantileTreemap({
      ...request, attention, eliminatedIds: [first.id], filters: { verticals: ['cruise'] },
    });
    expect(layout.rectsById[first.id]).toBeUndefined();
    expect(layout.rectsById[second.id]).toBeUndefined();
    expect(buildMicroQuantileTreemap({ ...request, items: [], attention }).leadItemId).toBeNull();
  });
});
