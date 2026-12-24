import { describe, expect, it } from 'vitest';
import {
  buildMicroQuantileTreemap, CATALOG_ITEMS, createDefaultSaliencePolicy, createDefaultTripDnaV2,
  generateHorizonPrefetchItems, resolveLocationAnchor, type AxisKey, type HorizonDirection,
} from '@oasis/shared';
import { getWorldBounds, listHorizonBatches, withHorizon } from '../../apps/web-pwa/src/hooks/horizonLayout';
import { expandHorizonDirectionForActiveTrip } from '../../apps/web-pwa/src/hooks/useHorizonPrefetch';
import { parseTripDates } from '../../apps/web-pwa/src/runtime/tripDates';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { useSpatialStore } from '../../apps/web-pwa/src/state/useSpatialStore';

const settings = (xAxis: AxisKey) => ({
  xAxis, yAxis: 'rating' as AxisKey, effectiveCostMode: true, searchMode: 'reflow' as const,
  constitution: createDefaultTripDnaV2().tripConstitution, saliencePolicy: createDefaultSaliencePolicy(),
});
const batch = (direction: HorizonDirection, index = 0) => ({
  direction, index,
  items: generateHorizonPrefetchItems({ anchor: resolveLocationAnchor('Maui, Hawaii'), direction, batchIndex: index, count: 88 }),
});
const DIRECTIONS: HorizonDirection[] = ['east', 'south', 'west', 'north'];

describe('Cards loaded past the edge of the mosaic', () => {
  const base = buildMicroQuantileTreemap({ requestId: 1, items: CATALOG_ITEMS, ...settings('price') });
  const batches = DIRECTIONS.map((d) => batch(d));
  const grown = withHorizon(base, batches, settings('price'));

  it('never moves a card that is already placed', () => {
    expect(grown.totalItems).toBeGreaterThan(base.totalItems + 300);
    for (const [id, r] of Object.entries(base.rectsById)) expect(grown.rectsById[id]).toEqual(r);
  });

  it('keeps the world a full rectangle: no empty corners and no overlaps', () => {
    const b = getWorldBounds(grown);
    const world = (b.maxX - b.minX) * (b.maxY - b.minY);
    const cells = grown.tiles.flatMap((t) => t.items);
    const covered = cells.reduce((sum, r) => sum + r.cellWidth * r.cellHeight, 0);
    expect(covered / world).toBeCloseTo(1, 2);
    expect(new Set(cells.map((r) => r.id)).size).toBe(cells.length);
  });

  it('re-sorts loaded cards too when an axis changes', () => {
    const items = [...CATALOG_ITEMS, ...batches.flatMap((x) => x.items)];
    expect(listHorizonBatches(items).map((x) => x.direction)).toEqual(DIRECTIONS);
    const next = settings('avgTempF');
    const resorted = withHorizon(
      buildMicroQuantileTreemap({ requestId: 2, items: CATALOG_ITEMS, ...next }), listHorizonBatches(items), next,
    );
    expect(Object.keys(resorted.rectsById).sort()).toEqual(Object.keys(grown.rectsById).sort());
    const moved = (ids: string[]) => ids.filter((id) => resorted.rectsById[id].x !== grown.rectsById[id].x).length / ids.length;
    expect(moved(CATALOG_ITEMS.map((i) => i.id).filter((id) => grown.rectsById[id]))).toBeGreaterThan(0.5);
    expect(moved(batches[0].items.map((i) => i.id))).toBeGreaterThan(0.5);
  });

  it('come after the main cards in line, and none is larger than the lead', () => {
    const size = (r: { width: number; height: number }) => r.width * r.height;
    for (const filters of [undefined, { verticals: ['resort' as const] }, { maxPrice: 600 }, { query: 'maui' }]) {
      for (const [xAxis, yAxis] of [['price', 'rating'], ['avgTempF', 'price'], ['durationHours', 'rating']] as [AxisKey, AxisKey][]) {
        const s = { ...settings(xAxis), yAxis, filters };
        const main = buildMicroQuantileTreemap({ requestId: 1, items: CATALOG_ITEMS, ...s });
        const all = withHorizon(main, batches, s);
        const strips = Object.values(all.rectsById).filter((r) => !main.rectsById[r.id]);
        expect(strips.length).toBeGreaterThan(20);
        expect(all.leadItemId).toBe(main.leadItemId);
        expect(Object.values(all.rectsById).filter((r) => r.attention!.lead).map((r) => r.id)).toEqual([main.leadItemId]);
        expect(Math.min(...strips.map((r) => r.attention!.rank))).toBeGreaterThan(main.totalItems);
        expect(new Set(Object.values(all.rectsById).map((r) => r.attention!.rank)).size).toBe(all.totalItems);
        expect(Math.max(...strips.map(size))).toBeLessThanOrEqual(size(main.rectsById[main.leadItemId!]));
      }
    }
  });

  it('belong to the trip that loaded them, and so do the dates a new booking gets', () => {
    const { switchTrip } = useTripRegistryStore.getState();
    const loaded = () => listHorizonBatches(useSpatialStore.getState().items).length;
    const [a, b] = [...useTripRegistryStore.getState().runtimes.keys()];
    switchTrip(a);
    for (let i = 0; i < 3; i += 1) expect(expandHorizonDirectionForActiveTrip('east')).toBeGreaterThan(0);
    expect(expandHorizonDirectionForActiveTrip('east')).toBe(0);

    switchTrip(b);
    expect(loaded()).toBe(0);
    expect(expandHorizonDirectionForActiveTrip('east')).toBeGreaterThan(0);
    useSpatialStore.getState().pinTripSegment(CATALOG_ITEMS[5]);
    const { tripSegments, tripDates } = useSpatialStore.getState();
    expect(tripDates).toEqual(parseTripDates(useTripRegistryStore.getState().runtimes.get(b)!.dates));
    expect(tripSegments.at(-1)).toMatchObject(tripDates);

    switchTrip(a);
    expect(loaded()).toBe(3);
  });
});

describe('Trip dates', () => {
  it.each([
    ['Jul 12 – Jul 19, 2027', '2027-07-12', '2027-07-19'],
    ['Oct 4 – 10, 2027', '2027-10-04', '2027-10-10'],
    ['Dec 28 – Jan 3, 2028', '2027-12-28', '2028-01-03'],
  ])('reads %s', (label, checkIn, checkOut) => expect(parseTripDates(label)).toEqual({ checkIn, checkOut }));

  it('falls back to future dates when the label has none', () => {
    expect(parseTripDates('Sometime soon', Date.UTC(2027, 0, 1))).toEqual({ checkIn: '2027-01-31', checkOut: '2027-02-05' });
  });
});
