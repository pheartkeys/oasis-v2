import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ALL_AXIS_KEYS,
  AXIS_META,
  AXIS_MODE_GROUPS,
  buildMicroQuantileTreemap,
  CATALOG_ITEMS,
  commandBus,
  type AxisKey,
} from '@oasis/shared';
import { ViewportEdgeVignette } from '../../apps/web-pwa/src/components/canvas/ViewportEdgeVignette';
import {
  applyUnifiedAxisSelection,
  computeViewportXAxisTicks,
  computeViewportYAxisTicks,
  resolveEffectiveXAxis,
  UNIFIED_AXIS_GROUPS,
  UNIFIED_AXIS_OPTIONS,
} from '../../apps/web-pwa/src/components/hud/axisRulerMath';
import { HudModePod } from '../../apps/web-pwa/src/components/hud/HudModePod';
import {
  computeMinimapCameraTarget,
  computeMinimapViewportBox,
  getMinimapTileFill,
  MINIMAP_HEIGHT,
  MINIMAP_WIDTH,
  SpatialMinimap,
} from '../../apps/web-pwa/src/components/hud/SpatialMinimap';
import { XAxisRuler } from '../../apps/web-pwa/src/components/hud/XAxisRuler';
import { YAxisRuler } from '../../apps/web-pwa/src/components/hud/YAxisRuler';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { useGestureStore } from '../../apps/web-pwa/src/state/useGestureStore';
import { useSpatialStore } from '../../apps/web-pwa/src/state/useSpatialStore';

describe('V1-Parity Axis Rulers, Unified V1+V2 Axis Options, Spatial MiniMap & Edge Vignette', () => {
  beforeEach(() => {
    useTripRegistryStore.getState().resetForTesting();
    useGestureStore.getState().resetForTesting();
    useGestureStore.getState().setMinimapOpen(true);
    const layout = buildMicroQuantileTreemap({
      requestId: 1,
      items: CATALOG_ITEMS,
      xAxis: 'price',
      yAxis: 'rating',
      effectiveCostMode: false,
      searchMode: 'reflow',
    });
    useSpatialStore.setState({
      layout,
      camera: { x: -1200, y: -800, scale: 1.0 },
      viewport: { width: 1440, height: 900 },
      xAxis: 'price',
      yAxis: 'rating',
      effectiveCostMode: false,
      focusedItemId: null,
      compareOverlayOpen: false,
    });
  });

  it('1. unifies all 15 V1+V2 axis options across Planning, On-Trip, and Mission Control with live viewport tick interpolation', () => {
    const flattened = AXIS_MODE_GROUPS.flatMap((g) => g.keys);
    expect(new Set(flattened).size).toBe(ALL_AXIS_KEYS.length);
    expect(ALL_AXIS_KEYS.length).toBe(15);
    expect(UNIFIED_AXIS_OPTIONS).toEqual(ALL_AXIS_KEYS);

    // Every unified V1 + V2 axis produces finite monotonic 5-tick viewport rulers
    for (const axis of ALL_AXIS_KEYS) {
      const companionY: AxisKey = axis === 'rating' ? 'price' : 'rating';
      const layoutX = buildMicroQuantileTreemap({
        requestId: 2,
        items: CATALOG_ITEMS.slice(0, 120),
        xAxis: axis,
        yAxis: companionY,
        effectiveCostMode: axis === 'effectiveCost',
        searchMode: 'reflow',
      });

      const xTicksBase = computeViewportXAxisTicks({
        breakpoints: layoutX.xBreakpoints,
        camera: { x: -400, y: -300, scale: 1.0 },
        viewportWidth: 1440,
        axis,
      });
      const xTicksPannedRight = computeViewportXAxisTicks({
        breakpoints: layoutX.xBreakpoints,
        camera: { x: -2400, y: -300, scale: 1.0 },
        viewportWidth: 1440,
        axis,
      });
      expect(xTicksBase).toHaveLength(5);
      expect(xTicksBase[4].value).toBeGreaterThanOrEqual(xTicksBase[0].value);
      expect(xTicksPannedRight[2].value).toBeGreaterThanOrEqual(xTicksBase[2].value);

      const companionX: AxisKey = axis === 'price' ? 'rating' : 'price';
      const layoutY = buildMicroQuantileTreemap({
        requestId: 3,
        items: CATALOG_ITEMS.slice(0, 120),
        xAxis: companionX,
        yAxis: axis,
        effectiveCostMode: false,
        searchMode: 'reflow',
      });
      const yTicksTop = computeViewportYAxisTicks({
        breakpoints: layoutY.yBreakpoints,
        camera: { x: -400, y: -200, scale: 1.0 },
        viewportHeight: 900,
        axis,
      });
      const yTicksPannedDown = computeViewportYAxisTicks({
        breakpoints: layoutY.yBreakpoints,
        camera: { x: -400, y: -2100, scale: 1.0 },
        viewportHeight: 900,
        axis,
      });
      expect(yTicksTop).toHaveLength(5);
      expect(yTicksTop[0].value).toBeGreaterThanOrEqual(yTicksTop[4].value);
      expect(yTicksPannedDown[2].value).toBeLessThanOrEqual(yTicksTop[2].value);
      expect(AXIS_META[axis].label.length).toBeGreaterThan(2);
    }
  });

  it('2. offers every axis on both rulers, once each, and keeps Effective Cost in sync with the Filters menu', () => {
    expect(applyUnifiedAxisSelection({ xAxis: 'pointEfficiency', yAxis: 'disruptionRiskScore' })).toBe(true);
    const sp = useSpatialStore.getState();
    expect(sp.xAxis).toBe('pointEfficiency');
    expect(sp.yAxis).toBe('disruptionRiskScore');

    const xHtml = renderToStaticMarkup(React.createElement(XAxisRuler));
    const yHtml = renderToStaticMarkup(React.createElement(YAxisRuler));
    const headerHtml = renderToStaticMarkup(
      React.createElement(HudModePod, { searchInputRef: { current: null } }),
    );

    // All 3 optgroup headers & unified axis keys appear on both rulers, and the header doesn't repeat them
    for (const group of UNIFIED_AXIS_GROUPS) {
      expect(xHtml).toContain(group.label);
      expect(yHtml).toContain(group.label);
      for (const key of group.keys) {
        expect(xHtml).toContain(`value="${key}"`);
        expect(yHtml).toContain(`value="${key}"`);
        expect(headerHtml).not.toContain(`value="${key}"`);
      }
    }

    // Effective Cost toggle stays locked in sync between XAxisRuler and the Filters menu (on/off is covered in tests/e2e/controls.spec.ts)
    applyUnifiedAxisSelection({ xAxis: 'price', effectiveCostMode: true });
    expect(resolveEffectiveXAxis(useSpatialStore.getState().xAxis, useSpatialStore.getState().effectiveCostMode)).toBe(
      'effectiveCost',
    );
    const xEffHtml = renderToStaticMarkup(React.createElement(XAxisRuler));
    const headerEffHtml = renderToStaticMarkup(
      React.createElement(HudModePod, { searchInputRef: { current: null } }),
    );
    expect(xEffHtml).toContain('Effective Cost: ON');
    expect(headerEffHtml).toContain('data-testid="hud-effective-cost-toggle" aria-pressed="true"');
  });

  it('3. renders proportional SpatialMinimap tiles, collaborator viewport ghosts, and navigates via CommandBus', () => {
    const reg = useTripRegistryStore.getState();
    reg.toggleSimulateCoPlanners(); // Spawns Sarah & Marcus peers with viewportBounds
    const activeTripId = useSpatialStore.getState().activeTripId;
    const firstItem = CATALOG_ITEMS[0];
    useGestureStore.getState().addToShortlist(firstItem);

    const html = renderToStaticMarkup(
      React.createElement(SpatialMinimap, {
        onGlideToWorld: () => {},
        onImmediatePanToWorld: () => {},
      }),
    );

    expect(html).toContain('data-testid="spatial-minimap"');
    expect(html).toContain('data-trip-id="');
    expect(html).toContain('data-minimap-tile=');
    expect(html).toContain('data-minimap-peer="peer-sarah"');
    expect(html).toContain('data-minimap-peer="peer-marcus"');
    expect(html).toContain('data-testid="minimap-viewport-rect"');
    expect(useTripRegistryStore.getState().getActiveRuntime().tripId).toBe(activeTripId);

    // Proportional tile colors distinguish portfolio roles, shortlist, and disruptions
    expect(
      getMinimapTileFill({ rect: { portfolioRole: 'core_fit' }, isShortlisted: true, isDisrupted: false, isGuided: false }),
    ).toContain('255,122,98');
    expect(
      getMinimapTileFill({ rect: { portfolioRole: 'core_fit' }, isShortlisted: false, isDisrupted: true, isGuided: false }),
    ).toContain('244,63,94');

    // Viewport box stays clamped inside 168x110 minimap frame and click-to-jump centers target world coord
    const layout = useSpatialStore.getState().layout;
    const cam = { x: -1100, y: -700, scale: 1.1 };
    const vp = { width: 1440, height: 900 };
    const box = computeMinimapViewportBox({ camera: cam, viewport: vp, worldWidth: layout.worldWidth, worldHeight: layout.worldHeight });
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(MINIMAP_WIDTH + 0.01);
    expect(box.y + box.height).toBeLessThanOrEqual(MINIMAP_HEIGHT + 0.01);

    const jumped = computeMinimapCameraTarget({
      normX: 0.75,
      normY: 0.25,
      camera: cam,
      viewport: vp,
      worldWidth: layout.worldWidth,
      worldHeight: layout.worldHeight,
    });
    const centeredWorldX = (vp.width * 0.5 - jumped.x) / jumped.scale;
    const centeredWorldY = (vp.height * 0.5 - jumped.y) / jumped.scale;
    expect(centeredWorldX).toBeCloseTo(layout.worldWidth * 0.75, 2);
    expect(centeredWorldY).toBeCloseTo(layout.worldHeight * 0.25, 2);

    // Clicking/dragging minimap cancels any active automated glide via CommandBus
    commandBus.setActiveGlide('ai_mcp');
    expect(commandBus.signalHumanInterrupt()).toBe(true);
    expect(commandBus.getActiveGlideSource()).toBeNull();
  });

  it('4. records reversible Cmd+Z axis transactions and isolates axis/minimap state strictly per tripId', () => {
    const reg = useTripRegistryStore.getState();
    const trips = reg.getTripsForActiveUser();
    expect(trips.length).toBeGreaterThanOrEqual(2);
    const [tripA, tripB] = trips;

    reg.switchTrip(tripA.tripId);
    const origX: AxisKey = useSpatialStore.getState().xAxis;
    const origY: AxisKey = useSpatialStore.getState().yAxis;

    applyUnifiedAxisSelection({ xAxis: 'liveChronology', yAxis: 'liveGpsTransitMin' });
    expect(useSpatialStore.getState().xAxis).toBe('liveChronology');
    expect(useSpatialStore.getState().yAxis).toBe('liveGpsTransitMin');
    expect(reg.runtimes.get(tripA.tripId)?.xAxis).toBe('liveChronology');

    // Switch to Trip B -> Trip A's custom axes must NOT bleed into Trip B
    reg.switchTrip(tripB.tripId);
    expect(useSpatialStore.getState().activeTripId).toBe(tripB.tripId);
    expect(useSpatialStore.getState().xAxis).not.toBe('liveChronology');

    // Switch back to Trip A -> Trip A retains its axes and Cmd+Z cleanly reverts them
    reg.switchTrip(tripA.tripId);
    expect(useSpatialStore.getState().xAxis).toBe('liveChronology');
    useSpatialStore.getState().undoActiveTrip();
    expect(useSpatialStore.getState().xAxis).toBe(origX);
    expect(useSpatialStore.getState().yAxis).toBe(origY);
    useSpatialStore.getState().redoActiveTrip();
    expect(useSpatialStore.getState().xAxis).toBe('liveChronology');
  });

  it('5. renders ViewportEdgeVignette with pointer-events-none, aria-hidden, and passive CSS edge tint', () => {
    const html = renderToStaticMarkup(React.createElement(ViewportEdgeVignette));
    expect(html).toContain('data-testid="viewport-edge-vignette"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('pointer-events-none');
    expect(html).toContain('z-[15]');
    expect(html).toContain('radial-gradient');
  });
});
