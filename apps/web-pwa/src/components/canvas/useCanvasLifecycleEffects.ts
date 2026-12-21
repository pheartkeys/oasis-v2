import { useEffect } from 'react';
import type { MosaicItem, TreemapLayoutResult, ViewportSize } from '@oasis/shared';
import { useLayer4Store } from '../../state/useLayer4Store';
import {
  animateFlipReflow,
  animateStaggeredEntrance,
  captureCardRects,
  type FlipRectSnapshot,
} from './flipAnimator';

/**
 * Extracted SpatialCanvas lifecycle effects:
 *  - Viewport Resize sync
 *  - Initial staggered FLIP wave + subsequent GPU FLIP reflows
 *  - Hover Backspace/Delete scoped option elimination shortcut
 */
export function useCanvasLifecycleEffects(params: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  worldRef: React.RefObject<HTMLDivElement | null>;
  prevFlipRectsRef: React.MutableRefObject<Map<string, FlipRectSnapshot>>;
  prevLayoutReqRef: React.MutableRefObject<number>;
  didInitialWaveRef: React.MutableRefObject<boolean>;
  layout: TreemapLayoutResult;
  itemsById: Map<string, MosaicItem>;
  setViewport: (vp: ViewportSize) => void;
}): void {
  const {
    containerRef,
    worldRef,
    prevFlipRectsRef,
    prevLayoutReqRef,
    didInitialWaveRef,
    layout,
    itemsById,
    setViewport,
  } = params;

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
  }, [containerRef, setViewport]);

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
  }, [didInitialWaveRef, layout.requestId, layout.totalItems, prevFlipRectsRef, prevLayoutReqRef, worldRef]);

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
  }, [itemsById, prevFlipRectsRef, worldRef]);
}
