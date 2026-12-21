import React, { useEffect, useMemo, useRef } from 'react';
import {
  filterVisibleForViewer,
  findLateralNeighbor,
  resolveCardLodStage,
  type LayoutRect,
  type MosaicItem,
} from '@oasis/shared';
import { useHorizonPrefetch } from '../../hooks/useHorizonPrefetch';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import {
  OASIS_CARD_MIME,
  OASIS_TOKEN_MIME,
  pullTokenToSpatialGrid,
} from '../composer/cardChatBridge';
import { CardLod01Compact } from '../cards/CardLod01Compact';
import { CardLod2Knapsack } from '../cards/CardLod2Knapsack';
import { CardLod3Workbench } from '../cards/CardLod3Workbench';
import { CardLod4Deck } from '../cards/CardLod4Deck';
import { CompareWorkbenchOverlay } from '../cards/CompareWorkbenchOverlay';
import { AxisRulers } from '../hud/AxisRulers';
import { CollaboratorLayer } from '../hud/CollaboratorLayer';
import { OnTripVectorMap } from '../modes/OnTripVectorMap';
import { A11yMirror } from './A11yMirror';
import { CanvasOverlays } from './CanvasOverlays';
import {
  animateFlipReflow,
  animateStaggeredEntrance,
  captureCardRects,
  type FlipRectSnapshot,
} from './flipAnimator';
import { type CameraPhysicsHandle } from './useCameraPhysics';
import { useZoomDetent } from './useZoomDetent';
import { runViewTransition } from './viewTransitions';

interface SpatialCanvasProps {
  physics: CameraPhysicsHandle;
  worldRef: React.RefObject<HTMLDivElement | null>;
}

const OVERSCAN_PX = 280;

export function SpatialCanvas({ physics, worldRef }: SpatialCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevFlipRectsRef = useRef<Map<string, FlipRectSnapshot>>(new Map());
  const prevLayoutReqRef = useRef<number>(0);
  const didInitialWaveRef = useRef<boolean>(false);

  const layout = useSpatialStore((s) => s.layout);
  const items = useSpatialStore((s) => s.items);
  const camera = useSpatialStore((s) => s.camera);
  const committedScale = useSpatialStore((s) => s.committedScale);
  const maxGridScale = useSpatialStore((s) => s.maxGridScale);
  const lodStage = useSpatialStore((s) => s.lodStage);
  const viewport = useSpatialStore((s) => s.viewport);
  const effectiveCostMode = useSpatialStore((s) => s.effectiveCostMode);
  const searchMode = useSpatialStore((s) => s.searchMode);
  const saliencePolicy = useSpatialStore((s) => s.saliencePolicy);
  const compareTrayIds = useSpatialStore((s) => s.compareTrayIds);
  const compareOverlayOpen = useSpatialStore((s) => s.compareOverlayOpen);
  const focusedItemId = useSpatialStore((s) => s.focusedItemId);
  const focusedLod = useSpatialStore((s) => s.focusedLod);
  const tripSegments = useSpatialStore((s) => s.tripSegments);
  const setViewport = useSpatialStore((s) => s.setViewport);
  const toggleCompareTrayItem = useSpatialStore((s) => s.toggleCompareTrayItem);
  const eliminateItem = useSpatialStore((s) => s.eliminateItem);
  const nudgeSalienceDimension = useSpatialStore((s) => s.nudgeSalienceDimension);
  const pinTripSegment = useSpatialStore((s) => s.pinTripSegment);
  const setFocusedItem = useSpatialStore((s) => s.setFocusedItem);
  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);
  const viewMode = useTripRegistryStore((s) => s.viewMode);
  const activeUserId = useTripRegistryStore((s) => s.activeUserId);
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const tripDna = useSpatialStore((s) => s.tripDna);
  const l5Ctx = useLayer5Store((s) => s.contexts[activeTripId]);
  const guideHighlightedIds = useGovernanceUiStore((s) => s.guideHighlightedIds);
  const guideHighlightSet = useMemo(() => new Set(guideHighlightedIds), [guideHighlightedIds]);

  const detentActions = useZoomDetent(containerRef, physics);
  useHorizonPrefetch();

  // Sync viewport size cleanly
  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        setViewport({
          width: containerRef.current.clientWidth || window.innerWidth,
          height: containerRef.current.clientHeight || window.innerHeight,
        });
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [setViewport]);

  // GPU FLIP reflow & initial staggered entrance wave
  useEffect(() => {
    if (!didInitialWaveRef.current && layout.totalItems > 0) {
      didInitialWaveRef.current = true;
      prevLayoutReqRef.current = layout.requestId;
      animateStaggeredEntrance(worldRef.current);
      return;
    }
    if (prevLayoutReqRef.current !== layout.requestId) {
      prevLayoutReqRef.current = layout.requestId;
      if (prevFlipRectsRef.current.size > 0) {
        animateFlipReflow(worldRef.current, prevFlipRectsRef.current, { durationMs: 280 });
        prevFlipRectsRef.current = new Map();
      }
    }
  }, [layout.requestId, layout.totalItems, worldRef]);

  const itemsById = useMemo(() => {
    const map = new Map<string, MosaicItem>();
    for (const it of items) map.set(it.id, it);
    return map;
  }, [items]);

  const pinnedIds = useMemo(() => new Set(tripSegments.map((s) => s.itemId)), [tripSegments]);
  const compareTraySet = useMemo(() => new Set(compareTrayIds), [compareTrayIds]);

  // Viewport culling against committed world bounds
  const visibleEntries = useMemo(() => {
    const s = Math.max(0.1, camera.scale);
    const minWorldX = (-camera.x - OVERSCAN_PX) / s;
    const maxWorldX = (viewport.width - camera.x + OVERSCAN_PX) / s;
    const minWorldY = (-camera.y - OVERSCAN_PX) / s;
    const maxWorldY = (viewport.height - camera.y + OVERSCAN_PX) / s;

    const list: Array<{ rect: LayoutRect; item: MosaicItem }> = [];
    for (const tile of layout.tiles) {
      if (
        tile.originX + tile.width < minWorldX ||
        tile.originX > maxWorldX ||
        tile.originY + tile.height < minWorldY ||
        tile.originY > maxWorldY
      ) {
        continue;
      }
      for (const rect of tile.items) {
        if (
          rect.x + rect.width < minWorldX ||
          rect.x > maxWorldX ||
          rect.y + rect.height < minWorldY ||
          rect.y > maxWorldY
        ) {
          continue;
        }
        const item = itemsById.get(rect.id);
        if (item) list.push({ rect, item });
      }
    }
    const surprises = l5Ctx?.surprises ?? [];
    if (surprises.length === 0) return list;
    const allowedIds = new Set(filterVisibleForViewer(list.map((e) => e.item), surprises, activeUserId).map((i) => i.id));
    return list.filter((e) => allowedIds.has(e.item.id));
  }, [activeUserId, camera.scale, camera.x, camera.y, itemsById, l5Ctx?.surprises, layout.tiles, viewport.height, viewport.width]);

  const atGridCap = camera.scale >= maxGridScale * 0.92;
  const focusedItem = focusedItemId ? itemsById.get(focusedItemId) ?? null : null;
  const focusedRect = focusedItemId ? layout.rectsById[focusedItemId] ?? null : null;

  const prevNeighbor = useMemo(() => {
    if (!focusedItemId) return null;
    const r = findLateralNeighbor(focusedItemId, 'left', layout.rectsById);
    return r ? itemsById.get(r.id) ?? null : null;
  }, [focusedItemId, itemsById, layout.rectsById]);

  const nextNeighbor = useMemo(() => {
    if (!focusedItemId) return null;
    const r = findLateralNeighbor(focusedItemId, 'right', layout.rectsById);
    return r ? itemsById.get(r.id) ?? null : null;
  }, [focusedItemId, itemsById, layout.rectsById]);

  const swapCandidates = useMemo(
    () => visibleEntries.slice(0, 12).map((e) => e.item),
    [visibleEntries],
  );

  const handleEliminateWithFlip = (itemId: string) => {
    prevFlipRectsRef.current = captureCardRects(worldRef.current);
    const target = itemsById.get(itemId);
    if (target) useLayer4Store.getState().eliminateItemScoped(target, 'just_this_one');
    else eliminateItem(itemId);
  };

  const handleNudgeWithFlip = (dim: Parameters<typeof nudgeSalienceDimension>[0], delta: number) => {
    prevFlipRectsRef.current = captureCardRects(worldRef.current);
    useLayer4Store.getState().nudgeSalienceWeight(dim, delta);
  };

  // Hover Backspace / Delete hotkey for scoped option elimination
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Backspace' && e.key !== 'Delete') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement | null)?.isContentEditable) return;
      const hoveredId = useLayer4Store.getState().getContext().hoveredCardId;
      if (!hoveredId) return;
      const target = itemsById.get(hoveredId);
      if (!target) return;
      e.preventDefault();
      prevFlipRectsRef.current = captureCardRects(worldRef.current);
      useLayer4Store.getState().eliminateItemScoped(target, 'just_this_one');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [itemsById, worldRef]);

  const deltaScale = camera.scale / Math.max(0.01, committedScale);

  return (
    <div
      ref={containerRef}
      onPointerDown={physics.onPointerDown}
      onPointerMove={physics.onPointerMove}
      onPointerUp={physics.onPointerUp}
      onPointerCancel={physics.onPointerUp}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(OASIS_TOKEN_MIME)) e.preventDefault();
      }}
      onDrop={(e) => {
        const raw = e.dataTransfer.getData(OASIS_TOKEN_MIME);
        if (!raw) return;
        e.preventDefault();
        try {
          const parsed = JSON.parse(raw) as { itemId?: string };
          if (parsed.itemId) pullTokenToSpatialGrid(parsed.itemId);
        } catch {
          // Ignore invalid token drop
        }
      }}
      className="relative h-full w-full overflow-hidden bg-[#090A0F] select-none cursor-grab active:cursor-grabbing"
    >
      {/* Subtle radial depth backdrop */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          background:
            'radial-gradient(circle at 50% 35%, rgba(245,158,11,0.06) 0%, rgba(9,10,15,0) 58%)',
        }}
      />

      {/* Counter-Scaled GPU World Layer */}
      <div
        ref={worldRef}
        data-testid="spatial-world"
        style={{
          transformOrigin: '0 0',
          transform: `translate3d(${camera.x.toFixed(2)}px, ${camera.y.toFixed(2)}px, 0) scale(${deltaScale.toFixed(4)})`,
          willChange: 'transform',
        }}
        className="absolute top-0 left-0"
      >
        {visibleEntries.map(({ rect, item }) => {
          const leftPx = rect.x * committedScale;
          const topPx = rect.y * committedScale;
          const widthPx = Math.max(24, rect.width * committedScale);
          const heightPx = Math.max(24, rect.height * committedScale);
          const cardStage = resolveCardLodStage({
            cameraStage: lodStage,
            scale: committedScale,
            rectWidth: rect.width,
            rectHeight: rect.height,
            atGridCap,
          });
          const dimmed = searchMode === 'spotlight' && !rect.matchesSearch;
          const isGuided = guideHighlightSet.has(item.id);

          return (
            <div
              key={item.id}
              data-item-id={item.id}
              data-lod-stage={cardStage}
              data-guide-highlighted={isGuided ? 'true' : undefined}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(OASIS_CARD_MIME, JSON.stringify({ itemId: item.id }));
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onMouseEnter={() => useLayer4Store.getState().setHoveredCardId(item.id)}
              onMouseLeave={() => useLayer4Store.getState().setHoveredCardId(null)}
              onClick={() => runViewTransition(() => setFocusedItem(item.id, 3))}
              style={{
                position: 'absolute',
                left: `${leftPx.toFixed(1)}px`,
                top: `${topPx.toFixed(1)}px`,
                width: `${widthPx.toFixed(1)}px`,
                height: `${heightPx.toFixed(1)}px`,
                opacity: dimmed ? 0.34 : 1,
              }}
              className={`group overflow-hidden rounded-[14px] bg-[#12141C]/80 transition-[border-color,opacity,box-shadow] duration-200 hover:border-amber-400/55 cursor-pointer ${
                isGuided
                  ? 'border-2 border-amber-400 shadow-[0_0_28px_rgba(245,158,11,0.42)]'
                  : 'border border-white/12 shadow-[0_12px_32px_rgba(0,0,0,0.48)]'
              }`}
            >
              {cardStage === 'LOD 0' || cardStage === 'LOD 1' ? (
                <CardLod01Compact
                  item={item}
                  rect={rect}
                  showLod1={cardStage === 'LOD 1'}
                  viewMode={viewMode}
                  effectiveCostMode={effectiveCostMode}
                  isPinned={pinnedIds.has(item.id)}
                  isInCompareTray={compareTraySet.has(item.id)}
                  onToggleCompare={toggleCompareTrayItem}
                  onEliminate={handleEliminateWithFlip}
                />
              ) : (
                <CardLod2Knapsack
                  item={item}
                  rect={rect}
                  cardStage={cardStage}
                  widthPx={widthPx}
                  heightPx={heightPx}
                  effectiveCostMode={effectiveCostMode}
                  saliencePolicy={saliencePolicy}
                  archetypeId={activeArchetype}
                  viewMode={viewMode}
                  subTriggers={tripDna.subTriggers}
                  convergenceBadge={l5Ctx?.convergence.lod2bBadgeLabel ?? null}
                  isPinned={pinnedIds.has(item.id)}
                  isInCompareTray={compareTraySet.has(item.id)}
                  onToggleCompare={toggleCompareTrayItem}
                  onEliminate={handleEliminateWithFlip}
                  onNudgeSalience={handleNudgeWithFlip}
                  onQuickPin={(it) => pinTripSegment(it)}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Sticky X & Y Live-Interpolated Axis Rulers + Collaborator Layer + Overlays + A11y & Route Map */}
      <AxisRulers />
      <CollaboratorLayer onTeleportToPeer={(cam) => physics.glideTo(cam, 260)} />
      <CanvasOverlays />
      <A11yMirror entries={visibleEntries} />
      <OnTripVectorMap />

      {/* LOD 3-Focus Reservation Workbench */}
      {focusedItem && focusedLod === 3 && (
        <CardLod3Workbench
          item={focusedItem}
          rect={focusedRect}
          effectiveCostMode={effectiveCostMode}
          prevNeighbor={prevNeighbor}
          nextNeighbor={nextNeighbor}
          onShiftNeighbor={(id) => runViewTransition(() => setFocusedItem(id, 3))}
          onOpenLod4={() => runViewTransition(() => setFocusedItem(focusedItem.id, 4))}
          onPinSegment={(opts) => pinTripSegment(focusedItem, opts)}
          onClose={detentActions.exitOverlayToGrid}
        />
      )}

      {/* LOD 4 3-Tab Spatial Inspection Deck */}
      {focusedItem && focusedLod === 4 && (
        <CardLod4Deck
          item={focusedItem}
          onBackToLod3={() => runViewTransition(() => setFocusedItem(focusedItem.id, 3))}
          onClose={detentActions.exitOverlayToGrid}
          onPinSegment={() => pinTripSegment(focusedItem)}
        />
      )}

      {/* LOD 3-Compare 2-3 Item Matrix or Audible A vs. B Matrix */}
      {(compareOverlayOpen || Boolean(l5Ctx?.audibleCompareItems)) && (
        <CompareWorkbenchOverlay
          swapCandidates={swapCandidates}
          overrideItems={l5Ctx?.audibleCompareItems}
          overrideTitle={l5Ctx?.audibleCompareItems ? 'LOD 3 · Compare Audible A vs. Audible B' : undefined}
          onSelectOverrideWinner={(it) => {
            const id = it.id.includes('audible_b') ? 'audible_b' : 'audible_a';
            useLayer5Store.getState().applyAudibleOption(id);
          }}
          onExitToGrid={() => {
            if (l5Ctx?.audibleCompareItems) useLayer5Store.getState().closeAudibleCompareMatrix();
            else detentActions.exitOverlayToGrid();
          }}
          onInspect360={(id) => runViewTransition(() => setFocusedItem(id, 4))}
          onPinWinner={(it) => pinTripSegment(it)}
        />
      )}
    </div>
  );
}
