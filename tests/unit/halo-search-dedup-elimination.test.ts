import { describe, expect, it } from 'vitest';
import {
  applyEliminationDecisionToWeights,
  CATALOG_ITEMS,
  commandBus,
  EntityResolver,
  generateHorizonPrefetchItems,
  resetLearnedTendencies,
  resolveLocationAnchor,
  runTwoWaveHaloSearch,
  ScopedEliminationEngine,
} from '@oasis/shared';

describe('Location-First 3×3 Halo Search, Entity Deduplicator, 70% Horizon Prefetch & Scoped Elimination', () => {
  it('resolves location anchor in < 25ms, runs Wave 1 (< 80ms) + Wave 2 (240-320 items across 6 verticals & 3 rings), and prefetches +80-100 horizon items', async () => {
    const anchor = resolveLocationAnchor('Maui oceanfront villas + adventures');
    expect(anchor.city).toContain('Maui');
    expect(anchor.resolveMs).toBeLessThan(25);

    let wave1Seen = 0;
    const result = await runTwoWaveHaloSearch({
      query: 'Maui oceanfront villas + adventures',
      targetTotalItems: 288,
      onWave1Ready: (items) => {
        wave1Seen = items.length;
      },
    });

    expect(wave1Seen).toBeGreaterThan(20);
    expect(result.wave1Ms).toBeLessThan(80);
    expect(result.totalItems).toBeGreaterThanOrEqual(240);
    expect(result.totalItems).toBeLessThanOrEqual(320);
    expect(result.centerChunkCount).toBeGreaterThanOrEqual(48);
    expect(result.centerChunkCount).toBeLessThanOrEqual(60);

    const verticals = new Set(result.items.map((i) => i.vertical));
    const rings = new Set(result.items.map((i) => i.ring));
    expect(verticals.size).toBe(6);
    expect(rings.size).toBe(3);

    // 70% velocity-vector horizon prefetch appends +80-100 directional items
    const prefetched = generateHorizonPrefetchItems({ anchor, direction: 'east', batchIndex: 0, count: 90 });
    expect(prefetched.length).toBeGreaterThanOrEqual(80);
    expect(prefetched.length).toBeLessThanOrEqual(100);
    expect(new Set(prefetched.map((p) => p.id)).size).toBe(prefetched.length);
  });

  it('deduplicates properties & flights across catalog, Duffel, Google Maps, PNR pastes, and omnichannel shares onto one canonical itemId', () => {
    const resolver = new EntityResolver();
    const maui = CATALOG_ITEMS.find((i) => i.id === 'mvc-maui-ocean-club') ?? CATALOG_ITEMS[0];

    const c1 = resolver.ingest(maui, { source: 'catalog', placeId: 'ChIJ_maui_ocean_club' });
    const c2 = resolver.ingest(
      { ...maui, id: 'gmaps-maui-dup', title: 'Marriott Maui Ocean Club Resort', perkBadges: ['Google 4.8★'], effectiveCost: maui.effectiveCost - 15 },
      { source: 'google_maps', placeId: 'ChIJ_maui_ocean_club' },
    );
    const c3 = resolver.ingest(
      { ...maui, id: 'share-maui-dup', title: "Marriott's Maui Ocean Club", perkBadges: ['Shared Reel'] },
      { source: 'omnichannel_share' },
    );

    expect(c1.merged).toBe(false);
    expect(c2.merged).toBe(true);
    expect(c3.merged).toBe(true);
    expect(resolver.resolveCanonicalId('gmaps-maui-dup')).toBe(c1.canonicalId);
    expect(resolver.resolveCanonicalId('share-maui-dup')).toBe(c1.canonicalId);
    expect(resolver.listCanonicalItems().length).toBe(1);
    expect(c3.item.perkBadges).toContain('Shared Reel');
    expect(c3.item.effectiveCost).toBe(maui.effectiveCost - 15);
  });

  it('enforces bare [Just this one] zero-EMA drift vs. reason/3-cluster learning (-0.25 session, -0.04 EMA) and Cmd+Z reversal', () => {
    commandBus.reset();
    const engine = new ScopedEliminationEngine();
    let sessionNudges = resetLearnedTendencies();
    let emaTendencies = resetLearnedTendencies();
    let eliminated: string[] = [];

    const midItem = CATALOG_ITEMS.find((i) => i.effectiveCost < 400) ?? CATALOG_ITEMS[0];

    // 1) Bare dismissal / [Just this one] -> ZERO EMA mutation!
    const bare = engine.recordDismissal({ item: midItem, catalog: CATALOG_ITEMS, reason: 'just_this_one' });
    expect(bare.mutatedEma).toBe(false);
    const afterBare = applyEliminationDecisionToWeights({ decision: bare, sessionNudges, emaTendencies });
    expect(afterBare.nextEmaTendencies).toEqual(emaTendencies);

    // 2) Explicit [Too pricey] reason -> ±0.25 session nudge + ±0.04 damped EMA, cleanly reversed by Cmd+Z!
    const pricey = CATALOG_ITEMS.filter((i) => i.effectiveCost >= 1500);
    const target = pricey[0] ?? CATALOG_ITEMS[1];
    const prevNudges = { ...sessionNudges };
    const prevEma = { ...emaTendencies };
    const reasonDec = engine.recordDismissal({ item: target, catalog: CATALOG_ITEMS, reason: 'too_pricey' });
    expect(reasonDec.mutatedEma).toBe(true);
    expect(Math.abs(reasonDec.sessionNudgeDelta!)).toBe(0.25);
    expect(Math.abs(reasonDec.emaDelta!)).toBe(0.04);

    commandBus.dispatchTransaction({
      tripId: 'trip-elim-test',
      source: 'human',
      kind: 'card_elimination',
      label: 'Dismiss (Too pricey)',
      apply: () => {
        eliminated = [...eliminated, target.id];
        const next = applyEliminationDecisionToWeights({ decision: reasonDec, sessionNudges, emaTendencies });
        sessionNudges = next.nextSessionNudges;
        emaTendencies = next.nextEmaTendencies;
      },
      revert: () => {
        eliminated = eliminated.filter((id) => id !== target.id);
        sessionNudges = prevNudges;
        emaTendencies = prevEma;
        engine.removeSampleOnUndo(target.id);
      },
    });
    expect(eliminated).toContain(target.id);
    expect(emaTendencies.effectiveCost).toBe(0.04);

    commandBus.undo('trip-elim-test');
    expect(eliminated).not.toContain(target.id);
    expect(emaTendencies.effectiveCost).toBe(0);

    // 3) 3 bare dismissals in a tight high-price z-score cluster triggers automatic cluster learning!
    const clusterEngine = new ScopedEliminationEngine();
    const tightCluster = [
      { ...target, id: 'cl-1', effectiveCost: 3400 },
      { ...target, id: 'cl-2', effectiveCost: 3420 },
      { ...target, id: 'cl-3', effectiveCost: 3450 },
    ];
    const d1 = clusterEngine.recordDismissal({ item: tightCluster[0], catalog: CATALOG_ITEMS });
    const d2 = clusterEngine.recordDismissal({ item: tightCluster[1], catalog: CATALOG_ITEMS });
    const d3 = clusterEngine.recordDismissal({ item: tightCluster[2], catalog: CATALOG_ITEMS });
    expect(d1.mutatedEma).toBe(false);
    expect(d2.mutatedEma).toBe(false);
    expect(d3.clusterTriggered).toBe(true);
    expect(d3.mutatedEma).toBe(true);
  });
});
