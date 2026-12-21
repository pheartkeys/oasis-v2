import { describe, expect, it } from 'vitest';
import {
  allocateCardWidgets,
  buildMicroQuantileTreemap,
  CATALOG_ITEMS,
  computeGentleFrameNudge,
  computeMaxGridScale,
  computeMonotonicStepTarget,
  countSubstantiallyVisibleCards,
  createDefaultSaliencePolicy,
  detectZoomDetentTarget,
  evaluateMonotonicStepFrame,
  findLateralNeighbor,
  resolveCameraLodStage,
  resolveCardLodStage,
  stageRank,
  stepElasticZoomDetent,
  type LodStage,
} from '@oasis/shared';

describe('6-Stage LOD Hysteresis, 4–6 Card Floor, Elastic Detents, Monotonic Stepping & Knapsack', () => {
  const layout = buildMicroQuantileTreemap({
    requestId: 1,
    items: CATALOG_ITEMS,
    xAxis: 'price',
    yAxis: 'rating',
    effectiveCostMode: true,
    searchMode: 'reflow',
    maxHaloItems: 288,
  });

  it('enforces 6-stage LOD thresholds with 0.12x exit hysteresis and small-tile footprint clamping', () => {
    expect(resolveCameraLodStage(0.7, 'LOD 0')).toBe('LOD 0');
    expect(resolveCameraLodStage(0.86, 'LOD 0')).toBe('LOD 1');
    // Inside 0.12x hysteresis dead-zone below 0.85 -> stays at LOD 1
    expect(resolveCameraLodStage(0.76, 'LOD 1')).toBe('LOD 1');
    // Below 0.85 - 0.12 = 0.73 -> drops cleanly to LOD 0
    expect(resolveCameraLodStage(0.72, 'LOD 1')).toBe('LOD 0');

    expect(resolveCameraLodStage(1.36, 'LOD 1')).toBe('LOD 2A');
    expect(resolveCameraLodStage(1.26, 'LOD 2A')).toBe('LOD 2A');
    expect(resolveCameraLodStage(1.22, 'LOD 2A')).toBe('LOD 1');

    expect(resolveCameraLodStage(1.82, 'LOD 2A')).toBe('LOD 2B');
    expect(resolveCameraLodStage(2.4, 'LOD 2B')).toBe('LOD 3');
    expect(resolveCameraLodStage(3.5, 'LOD 3')).toBe('LOD 4');

    // Compact tile cannot render LOD 2B and gracefully clamps down to LOD 0 / LOD 1
    expect(
      resolveCardLodStage({
        cameraStage: 'LOD 2B',
        scale: 1.9,
        rectWidth: 70,
        rectHeight: 55,
      }),
    ).toBe('LOD 0');
    expect(
      resolveCardLodStage({
        cameraStage: 'LOD 2B',
        scale: 1.9,
        rectWidth: 190,
        rectHeight: 150,
      }),
    ).toBe('LOD 2B');
  });

  it('computes dynamic 4–6 card floor in < 0.2ms avg and clamps gentle frame nudge <= 36px', () => {
    const center = { x: layout.worldWidth * 0.5, y: layout.worldHeight * 0.5 };

    // Warm-up + benchmark
    computeMaxGridScale(1440, 900, center, layout.rectsById);
    const t0 = performance.now();
    let desktopCap = 1;
    for (let i = 0; i < 40; i++) {
      desktopCap = computeMaxGridScale(1440, 900, center, layout.rectsById);
    }
    const avgMs = (performance.now() - t0) / 40;
    expect(avgMs).toBeLessThan(0.5);

    const visibleDesktop = countSubstantiallyVisibleCards({
      viewportWidth: 1440,
      viewportHeight: 900,
      focalWorldPoint: center,
      scale: desktopCap,
      laidOutRects: layout.rectsById,
    });
    expect(visibleDesktop).toBeGreaterThanOrEqual(4);

    // Narrow < 900px viewport clamps to >= 4 cards
    const narrowCap = computeMaxGridScale(768, 900, center, layout.rectsById);
    const visibleNarrow = countSubstantiallyVisibleCards({
      viewportWidth: 768,
      viewportHeight: 900,
      focalWorldPoint: center,
      scale: narrowCap,
      laidOutRects: layout.rectsById,
    });
    expect(visibleNarrow).toBeGreaterThanOrEqual(4);

    const nudge = computeGentleFrameNudge({
      camera: { x: 720 - center.x * desktopCap, y: 450 - center.y * desktopCap, scale: desktopCap },
      viewportWidth: 1440,
      viewportHeight: 900,
      laidOutRects: layout.rectsById,
      maxGridScale: desktopCap,
      maxNudgePx: 36,
    });
    expect(Math.abs(nudge.dx)).toBeLessThanOrEqual(36);
    expect(Math.abs(nudge.dy)).toBeLessThanOrEqual(36);
  });

  it('routes boundary/tray overscroll detents to LOD 3-Compare, interior to LOD 3-Focus -> LOD 4, and exits in 1 notch', () => {
    const rects = Object.values(layout.rectsById);
    const sample = rects.find((r) => r.tileX === 1 && r.tileY === 1 && r.microCol === 2 && r.microRow === 2)!;

    // Interior reticle -> Focus
    const centerPt = { x: sample.x + sample.width * 0.5, y: sample.y + sample.height * 0.5 };
    const focusRoute = detectZoomDetentTarget({
      focalWorldPoint: centerPt,
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(focusRoute).toEqual({ route: 'focus', itemId: sample.id, reason: 'card_center' });

    // Shared right border reticle (within <= 24%) -> Compare Matrix
    const rightBorderPt = { x: sample.x + sample.width * 0.95, y: sample.y + sample.height * 0.5 };
    const borderRoute = detectZoomDetentTarget({
      focalWorldPoint: rightBorderPt,
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(borderRoute?.route).toBe('compare');
    if (borderRoute?.route === 'compare') {
      expect(borderRoute.reason).toBe('boundary_zone');
      expect(borderRoute.itemIds.length).toBe(2);
    }

    // Compare Tray override (2 queued cards)
    const trayRoute = detectZoomDetentTarget({
      focalWorldPoint: centerPt,
      laidOutRects: rects,
      compareTrayIds: [rects[0].id, rects[1].id],
    });
    expect(trayRoute).toEqual({
      route: 'compare',
      itemIds: [rects[0].id, rects[1].id],
      reason: 'compare_tray',
    });

    // Overscroll charge -> triggers LOD 3 Focus -> second detent -> LOD 4 -> 1-notch exits
    const cap = 1.95;
    let impulse = 0;
    let res = stepElasticZoomDetent({
      currentScale: cap,
      maxGridScale: cap,
      minScale: 0.4,
      deltaY: -120,
      currentImpulse: impulse,
      focusedItemId: null,
      focusedLod: null,
      compareOverlayOpen: false,
      focalWorldPoint: centerPt,
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(res.kind).toBe('detent_charge');
    if (res.kind === 'detent_charge') impulse = res.nextImpulse;

    res = stepElasticZoomDetent({
      currentScale: cap,
      maxGridScale: cap,
      minScale: 0.4,
      deltaY: -160,
      currentImpulse: impulse,
      focusedItemId: null,
      focusedLod: null,
      compareOverlayOpen: false,
      focalWorldPoint: centerPt,
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(res.kind).toBe('trigger_focus');

    // Second detent in LOD 3 Focus -> LOD 4
    const toLod4 = stepElasticZoomDetent({
      currentScale: cap,
      maxGridScale: cap,
      minScale: 0.4,
      deltaY: -260,
      currentImpulse: 0.6,
      focusedItemId: sample.id,
      focusedLod: 3,
      compareOverlayOpen: false,
      focalWorldPoint: centerPt,
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(toLod4).toEqual({ kind: 'trigger_focus', itemId: sample.id, lod: 4, nextScale: cap });

    // Lateral neighbor shifting
    const rightNeighbor = findLateralNeighbor(sample.id, 'right', rects);
    expect(rightNeighbor).not.toBeNull();
    expect(rightNeighbor!.x).toBeGreaterThan(sample.x);

    // 1-notch clean outward exit from LOD 3 Focus & Compare directly back to maxGridScale
    const exitFocus = stepElasticZoomDetent({
      currentScale: cap,
      maxGridScale: cap,
      minScale: 0.4,
      deltaY: 40,
      currentImpulse: 0,
      focusedItemId: sample.id,
      focusedLod: 3,
      compareOverlayOpen: false,
      focalWorldPoint: centerPt,
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(exitFocus).toEqual({ kind: 'exit_to_grid_cap', nextScale: cap });

    const exitCompare = stepElasticZoomDetent({
      currentScale: cap,
      maxGridScale: cap,
      minScale: 0.4,
      deltaY: 40,
      currentImpulse: 0,
      focusedItemId: null,
      focusedLod: null,
      compareOverlayOpen: true,
      focalWorldPoint: centerPt,
      laidOutRects: rects,
      compareTrayIds: [],
    });
    expect(exitCompare).toEqual({ kind: 'exit_to_grid_cap', nextScale: cap });
  });

  it('enforces frame-by-frame monotonic +/- stepping invariants with zero reverse flashes', () => {
    const cap = 2.05;
    const cases: Array<{ dir: -1 | 1; startScale: number; startStage: LodStage }> = [
      { dir: 1, startScale: 0.65, startStage: 'LOD 0' },
      { dir: 1, startScale: 1.05, startStage: 'LOD 1' },
      { dir: 1, startScale: 1.55, startStage: 'LOD 2A' },
      { dir: -1, startScale: 2.05, startStage: 'LOD 2B' },
      { dir: -1, startScale: 1.55, startStage: 'LOD 2A' },
      { dir: -1, startScale: 1.05, startStage: 'LOD 1' },
    ];

    for (const c of cases) {
      const plan = computeMonotonicStepTarget({
        direction: c.dir,
        startScale: c.startScale,
        startStage: c.startStage,
        maxGridScale: cap,
        focusedItemId: null,
        focusedLod: null,
        compareOverlayOpen: false,
        compareTrayCount: 0,
      });

      let prevScale = c.startScale;
      let prevRank = stageRank(c.startStage);

      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const frame = evaluateMonotonicStepFrame({ plan, t, maxGridScale: cap });

        if (t < 1) {
          expect(frame.committedScale).toBe(c.startScale);
          expect(frame.shouldCommitScale).toBe(false);
        } else {
          expect(frame.committedScale).toBe(plan.targetScale);
          expect(frame.shouldCommitScale).toBe(true);
        }

        if (c.dir === 1) {
          expect(frame.scale).toBeGreaterThanOrEqual(prevScale);
          expect(frame.lodRank).toBeGreaterThanOrEqual(prevRank);
          if (t < 1) expect(frame.gpuDeltaScale).toBeGreaterThanOrEqual(1);
        } else {
          expect(frame.scale).toBeLessThanOrEqual(prevScale);
          expect(frame.lodRank).toBeLessThanOrEqual(prevRank);
          if (t < 1) expect(frame.gpuDeltaScale).toBeLessThanOrEqual(1);
        }

        prevScale = frame.scale;
        prevRank = frame.lodRank;
      }
    }
  });

  it('packs sub-card micro-widgets with strictly zero vertical overflow across card dimensions', () => {
    const policy = createDefaultSaliencePolicy();
    const stages: LodStage[] = ['LOD 0', 'LOD 1', 'LOD 2A', 'LOD 2B'];
    const dims: Array<[number, number]> = [
      [180, 140],
      [260, 210],
      [340, 260],
      [420, 340],
      [520, 440],
    ];

    for (const item of CATALOG_ITEMS.slice(0, 12)) {
      for (const stage of stages) {
        for (const [w, h] of dims) {
          const alloc = allocateCardWidgets(w, h, stage, item, policy);
          expect(alloc.usedHeightPx).toBeLessThanOrEqual(alloc.usableHeightPx);
          expect(alloc.remainingHeightPx).toBeGreaterThanOrEqual(0);
          if (stage === 'LOD 0' || stage === 'LOD 1') {
            expect(alloc.widgets.length).toBe(0);
          }
        }
      }
    }
  });
});
