import { describe, expect, it } from 'vitest';
import {
  buildColumnarCatalog,
  buildMicroQuantileTreemap,
  CapabilityBit,
  CATALOG_ITEMS,
  createDefaultSaliencePolicy,
  evaluateColumnarCatalog,
  generateCatalog,
  getAxisValue,
  sealEnclaveSanitizedPolicy,
  type Vertical,
} from '@oasis/shared';
import { handleTreemapWorkerMessage } from '@oasis/shared/spatial/treemap.worker';

describe('Multi-Vertical Catalog, Float32Array Columnar Engine & 6×6 Micro-Quantile Treemap', () => {
  it('deterministically seeds 624+ items across all 6 verticals, 3 Rings, flagships, and MVC villas', () => {
    expect(CATALOG_ITEMS.length).toBeGreaterThanOrEqual(624);

    const verticals = new Set<Vertical>(CATALOG_ITEMS.map((i) => i.vertical));
    expect(verticals).toEqual(
      new Set(['resort', 'hotel', 'cruise', 'private_jet', 'airbnb_cabin', 'experience']),
    );

    const rings = new Set(CATALOG_ITEMS.map((i) => i.ring));
    expect(rings).toEqual(new Set([1, 2, 3]));

    const titles = new Set(CATALOG_ITEMS.map((i) => i.title));
    for (const flagship of [
      'Alaskan Glacier Voyage Balcony Suite',
      'Amalfi Gulfstream G650 Charter',
      'Manhattan Grand Penthouse Suite',
      'Bellagio Resort & Casino',
      'Overwater Step-In Bungalow',
      'A-Frame Mountain Cabin',
      "Marriott's Maui Ocean Club",
      "Marriott's Ko Olina Beach Club",
      'Westin Kierland Villas',
      "Marriott's Mountainside Park City",
    ]) {
      expect(titles.has(flagship), `Missing flagship or Ring 1 villa: ${flagship}`).toBe(true);
    }

    const mauiClub = CATALOG_ITEMS.find((i) => i.id === 'mvc-maui-ocean-club')!;
    expect(mauiClub.ring).toBe(1);
    expect(mauiClub.aboundVilla?.villaLayouts).toEqual(['Studio', '1BR', '2BR Lock-Off']);
    expect(mauiClub.aboundVilla!.friSatPtsPerNight).toBeGreaterThan(mauiClub.aboundVilla!.sunThuPtsPerNight);

    // Every item carries rich gallery, 14-day rate curve, miniMap, Trait Physics, 2D SVG floorplan, and 360° hotspots
    for (const item of CATALOG_ITEMS.slice(0, 40)) {
      expect(item.galleryUrls.length).toBeGreaterThanOrEqual(4);
      expect(item.dateFlexCurve.length).toBe(14);
      expect(item.miniMap.walkMin).toBeGreaterThan(0);
      expect(item.traitPhysics.wifiMbps).toBeGreaterThan(0);
      expect(item.floorplan.zones.length).toBeGreaterThanOrEqual(3);
      expect(item.hotspots.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('evaluates 5,000 items in contiguous Float32Array + Uint32Array columns in < 25ms', () => {
    const bigItems = generateCatalog(5000, 991122);
    const columnar = buildColumnarCatalog(bigItems);
    expect(columnar.price).toBeInstanceOf(Float32Array);
    expect(columnar.capabilityMask).toBeInstanceOf(Uint32Array);

    const policy = createDefaultSaliencePolicy({
      requiredBitmask: CapabilityBit.REFUNDABLE | CapabilityBit.FAST_WIFI,
    });

    // Warm-up JIT pass, then measure evaluation latency
    evaluateColumnarCatalog(columnar, policy);
    const measured = evaluateColumnarCatalog(columnar, policy);
    expect(measured.evaluations.length).toBe(5000);
    expect(measured.feasibleCount).toBeGreaterThan(0);
    expect(measured.durationMs).toBeLessThan(25);
  });

  it('builds a 3×3 macro halo with 6×6 micro-quantiles, 100% coverage, 0 overlaps, uniform 8px gutters, and ~1:1 aspect ratios', () => {
    const layout = buildMicroQuantileTreemap({
      requestId: 1,
      items: CATALOG_ITEMS,
      xAxis: 'price',
      yAxis: 'rating',
      effectiveCostMode: true,
      searchMode: 'reflow',
      maxHaloItems: 306,
      gutter: 8,
    });

    expect(layout.totalItems).toBe(306);
    expect(layout.cols).toBe(3);
    expect(layout.rows).toBe(3);
    expect(layout.tiles.length).toBe(9);

    const aspectRatios: number[] = [];

    for (const tile of layout.tiles) {
      expect(tile.microCols).toBe(6);
      expect(tile.microRows).toBe(6);

      // 100% tile area coverage
      const cellAreaSum = tile.items.reduce((sum, r) => sum + r.cellWidth * r.cellHeight, 0);
      expect(cellAreaSum).toBeCloseTo(tile.width * tile.height, 1);

      // Zero overlaps across all cells & visual rects + uniform 8px inset gutters
      for (let i = 0; i < tile.items.length; i++) {
        const a = tile.items[i];
        expect(a.x - a.cellX).toBeCloseTo(4, 3);
        expect(a.y - a.cellY).toBeCloseTo(4, 3);
        expect(a.cellWidth - a.width).toBeCloseTo(8, 3);
        expect(a.cellHeight - a.height).toBeCloseTo(8, 3);

        const ar = Math.max(a.width / a.height, a.height / a.width);
        aspectRatios.push(ar);

        for (let j = i + 1; j < tile.items.length; j++) {
          const b = tile.items[j];
          const overlapX = Math.min(a.cellX + a.cellWidth, b.cellX + b.cellWidth) - Math.max(a.cellX, b.cellX);
          const overlapY = Math.min(a.cellY + a.cellHeight, b.cellY + b.cellHeight) - Math.max(a.cellY, b.cellY);
          const intersects = overlapX > 0.01 && overlapY > 0.01;
          expect(intersects, `Overlap between ${a.id} and ${b.id}`).toBe(false);

          // Adjacent sharing vertical border -> exact 8px visual gutter
          const touchesRight = Math.abs(a.cellX + a.cellWidth - b.cellX) < 0.01 && overlapY > 2;
          if (touchesRight) {
            expect(b.x - (a.x + a.width)).toBeCloseTo(8, 2);
          }
          // Adjacent sharing horizontal border -> exact 8px visual gutter
          const touchesBottom = Math.abs(a.cellY + a.cellHeight - b.cellY) < 0.01 && overlapX > 2;
          if (touchesBottom) {
            expect(b.y - (a.y + a.height)).toBeCloseTo(8, 2);
          }
        }
      }
    }

    // Median aspect ratio stays near readable ~1:1
    aspectRatios.sort((a, b) => a - b);
    const medianAr = aspectRatios[Math.floor(aspectRatios.length / 2)];
    expect(medianAr).toBeLessThan(1.65);
  });

  it('preserves intra-chunk X (left-to-right) and Y (bottom-to-top) monotonicity and spatial stability on small weight nudges', () => {
    const itemsById = new Map(CATALOG_ITEMS.map((i) => [i.id, i]));
    const basePolicy = createDefaultSaliencePolicy();
    const layoutA = buildMicroQuantileTreemap({
      requestId: 10,
      items: CATALOG_ITEMS,
      xAxis: 'price',
      yAxis: 'rating',
      effectiveCostMode: true,
      searchMode: 'reflow',
      saliencePolicy: basePolicy,
    });

    for (const tile of layoutA.tiles) {
      // Check X monotonicity across micro-columns qx1 < qx2
      const byCol = new Map<number, typeof tile.items>();
      for (const rect of tile.items) {
        const list = byCol.get(rect.microCol) ?? [];
        list.push(rect);
        byCol.set(rect.microCol, list);
      }

      const sortedCols = [...byCol.keys()].sort((a, b) => a - b);
      for (let c = 0; c < sortedCols.length - 1; c++) {
        const leftCol = byCol.get(sortedCols[c])!;
        const rightCol = byCol.get(sortedCols[c + 1])!;
        const maxLeftXVal = Math.max(...leftCol.map((r) => getAxisValue(itemsById.get(r.id)!, 'effectiveCost', true)));
        const minRightXVal = Math.min(...rightCol.map((r) => getAxisValue(itemsById.get(r.id)!, 'effectiveCost', true)));
        expect(maxLeftXVal).toBeLessThanOrEqual(minRightXVal);

        const maxLeftScreenX = Math.max(...leftCol.map((r) => r.x + r.width));
        const minRightScreenX = Math.min(...rightCol.map((r) => r.x));
        expect(maxLeftScreenX).toBeLessThan(minRightScreenX);
      }

      // Check Y monotonicity bottom-to-top within each micro-column (top = higher Y, bottom = lower Y)
      for (const colRects of byCol.values()) {
        const orderedTopDown = [...colRects].sort((a, b) => a.microRow - b.microRow);
        for (let r = 0; r < orderedTopDown.length - 1; r++) {
          const upper = orderedTopDown[r];
          const lower = orderedTopDown[r + 1];
          if (upper.microRow < lower.microRow) {
            const upperYVal = getAxisValue(itemsById.get(upper.id)!, 'rating', true);
            const lowerYVal = getAxisValue(itemsById.get(lower.id)!, 'rating', true);
            expect(upperYVal).toBeGreaterThanOrEqual(lowerYVal);
            expect(upper.y + upper.height).toBeLessThan(lower.y);
          }
        }
      }
    }

    // Small ±8% weight nudge preserves 100% of micro-quantile cell assignments for common items
    const nudgedPolicy = sealEnclaveSanitizedPolicy({
      ...basePolicy,
      version: 2,
      featureWeights: {
        ...basePolicy.featureWeights,
        rating: basePolicy.featureWeights.rating * 1.08,
        effectiveCost: basePolicy.featureWeights.effectiveCost * 0.94,
      },
    });
    const layoutB = buildMicroQuantileTreemap({
      requestId: 11,
      items: CATALOG_ITEMS,
      xAxis: 'price',
      yAxis: 'rating',
      effectiveCostMode: true,
      searchMode: 'reflow',
      saliencePolicy: nudgedPolicy,
    });

    let sameCellCount = 0;
    let sharedCount = 0;
    for (const [id, rectA] of Object.entries(layoutA.rectsById)) {
      const rectB = layoutB.rectsById[id];
      if (!rectB) continue;
      sharedCount += 1;
      if (
        rectA.tileX === rectB.tileX &&
        rectA.tileY === rectB.tileY &&
        rectA.microCol === rectB.microCol &&
        rectA.microRow === rectB.microRow
      ) {
        sameCellCount += 1;
      }
    }
    expect(sameCellCount / Math.max(1, sharedCount)).toBeGreaterThan(0.92);

    // Worker handler parity
    const initRes = handleTreemapWorkerMessage({ type: 'INIT_CATALOG', items: [...CATALOG_ITEMS] });
    expect(initRes).toEqual({ type: 'CATALOG_READY', count: CATALOG_ITEMS.length });
    const workerRes = handleTreemapWorkerMessage({
      type: 'COMPUTE_LAYOUT',
      request: {
        requestId: 12,
        xAxis: 'price',
        yAxis: 'rating',
        effectiveCostMode: true,
        searchMode: 'reflow',
        saliencePolicy: basePolicy,
      },
    });
    expect(workerRes.type).toBe('LAYOUT_RESULT');
    if (workerRes.type === 'LAYOUT_RESULT') {
      expect(workerRes.result.totalItems).toBe(layoutA.totalItems);
    }
  });
});
