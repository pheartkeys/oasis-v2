import { useCallback, useEffect, useRef } from 'react';
import {
  commandBus,
  findLateralNeighbor,
  stepElasticZoomDetent,
} from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';
import { cancelActiveFlipAnimations } from './flipAnimator';
import { MIN_CAMERA_SCALE, type CameraPhysicsHandle } from './useCameraPhysics';
import { runViewTransition } from './viewTransitions';

const DETENT_DECAY_MS = 420;

export interface ZoomDetentActions {
  shiftFocusedNeighbor: (direction: 'left' | 'right' | 'up' | 'down') => void;
  exitOverlayToGrid: () => void;
}

/**
 * Non-passive wheel/pinch zoom detent handler + global keyboard shortcuts
 * (`[` / `]`, `Esc` 1-notch exit, double-`Esc` glide halt, `Cmd+Z` / `Cmd+Shift+Z`).
 */
export function useZoomDetent(
  containerRef: React.RefObject<HTMLDivElement | null>,
  physics: CameraPhysicsHandle,
): ZoomDetentActions {
  const impulseRef = useRef<number>(0);
  const decayTimerRef = useRef<number | null>(null);

  const resetDetentVisual = useCallback(() => {
    impulseRef.current = 0;
    useSpatialStore.getState().setZoomDetent({ progress: 0, label: null, cursorX: 0, cursorY: 0 });
  }, []);

  const scheduleDetentDecay = useCallback(() => {
    if (decayTimerRef.current !== null) window.clearTimeout(decayTimerRef.current);
    decayTimerRef.current = window.setTimeout(() => {
      decayTimerRef.current = null;
      resetDetentVisual();
    }, DETENT_DECAY_MS);
  }, [resetDetentVisual]);

  const exitOverlayToGrid = useCallback(() => {
    const st = useSpatialStore.getState();
    runViewTransition(() => {
      if (st.focusedItemId && st.focusedLod === 4) {
        st.setFocusedItem(st.focusedItemId, 3);
      } else {
        st.closeCompareOverlay();
        st.setFocusedItem(null, null);
        const cap = physics.maxGridScaleRef.current;
        const cur = physics.cameraRef.current;
        if (Math.abs(cur.scale - cap) > 0.02) {
          const cx = st.viewport.width * 0.5;
          const cy = st.viewport.height * 0.5;
          const wx = (cx - cur.x) / Math.max(0.01, cur.scale);
          const wy = (cy - cur.y) / Math.max(0.01, cur.scale);
          physics.cameraRef.current = { x: cx - wx * cap, y: cy - wy * cap, scale: cap };
          physics.applyGpuTransform(physics.cameraRef.current);
          physics.scheduleCommittedScaleSettle(true);
          physics.scheduleStoreSync();
        }
      }
    });
    resetDetentVisual();
  }, [physics, resetDetentVisual]);

  const shiftFocusedNeighbor = useCallback(
    (direction: 'left' | 'right' | 'up' | 'down') => {
      const st = useSpatialStore.getState();
      if (!st.focusedItemId) return;
      const neighbor = findLateralNeighbor(st.focusedItemId, direction, st.layout.rectsById);
      if (neighbor) {
        runViewTransition(() => st.setFocusedItem(neighbor.id, st.focusedLod ?? 3));
      }
    },
    [],
  );

  // Imperative `{ passive: false }` wheel listener to avoid passive-listener console errors
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      const st = useSpatialStore.getState();
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('[data-scroll-isolated="true"]')) return;

      e.preventDefault();
      commandBus.signalHumanInterrupt();
      cancelActiveFlipAnimations();
      physics.cancelActiveMotion();

      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      const cur = physics.cameraRef.current;
      const cap = physics.syncDynamicGridCap(cur, false);
      const focalWorldPoint = {
        x: (cursorX - cur.x) / Math.max(0.01, cur.scale),
        y: (cursorY - cur.y) / Math.max(0.01, cur.scale),
      };

      const step = stepElasticZoomDetent({
        currentScale: cur.scale,
        maxGridScale: cap,
        minScale: MIN_CAMERA_SCALE,
        deltaY: e.deltaY,
        currentImpulse: impulseRef.current,
        focusedItemId: st.focusedItemId,
        focusedLod: st.focusedLod,
        compareOverlayOpen: st.compareOverlayOpen,
        focalWorldPoint,
        laidOutRects: st.layout.rectsById,
        compareTrayIds: st.compareTrayIds,
      });

      if (step.kind === 'detent_charge') {
        impulseRef.current = step.nextImpulse;
        st.setZoomDetent({
          progress: step.nextImpulse,
          label: step.detentLabel,
          cursorX,
          cursorY,
        });
        scheduleDetentDecay();
        return;
      }

      if (step.kind === 'trigger_compare') {
        resetDetentVisual();
        runViewTransition(() => st.openCompareOverlay(step.itemIds));
        return;
      }

      if (step.kind === 'trigger_focus') {
        resetDetentVisual();
        runViewTransition(() => st.setFocusedItem(step.itemId, step.lod));
        return;
      }

      if (step.kind === 'exit_to_lod3_focus') {
        resetDetentVisual();
        runViewTransition(() => st.setFocusedItem(step.itemId, 3));
        return;
      }

      if (step.kind === 'exit_to_grid_cap') {
        exitOverlayToGrid();
        return;
      }

      // Freeform grid zoom anchored smoothly to pointer cursor
      impulseRef.current = 0;
      if (st.zoomDetent.progress > 0) resetDetentVisual();
      const nextScale = step.nextScale;
      const nextCam = {
        x: cursorX - focalWorldPoint.x * nextScale,
        y: cursorY - focalWorldPoint.y * nextScale,
        scale: nextScale,
      };
      physics.cameraRef.current = nextCam;
      physics.applyGpuTransform(nextCam);
      physics.scheduleStoreSync();
      physics.scheduleCommittedScaleSettle(false);
      physics.scheduleGentleFrameSettle();
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [containerRef, exitOverlayToGrid, physics, resetDetentVisual, scheduleDetentDecay]);

  // Global keyboard bindings: Cmd+Z / Cmd+Shift+Z, [ / ], Esc, Arrow neighbor shift
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = Boolean(target?.closest('input, textarea, select'));

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) useSpatialStore.getState().redoActiveTrip();
        else useSpatialStore.getState().undoActiveTrip();
        return;
      }

      if (inInput) return;

      if (e.key === 'Escape') {
        commandBus.handleEscapePress();
        const st = useSpatialStore.getState();
        if (st.focusedItemId || st.compareOverlayOpen) {
          exitOverlayToGrid();
        }
        return;
      }

      if (e.key === ']' || e.key === '+' || e.key === '=') {
        e.preventDefault();
        physics.stepZoom(1);
        return;
      }
      if (e.key === '[' || e.key === '-') {
        e.preventDefault();
        physics.stepZoom(-1);
        return;
      }

      const st = useSpatialStore.getState();
      if (st.focusedItemId && st.focusedLod === 3) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); shiftFocusedNeighbor('left'); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); shiftFocusedNeighbor('right'); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); shiftFocusedNeighbor('up'); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); shiftFocusedNeighbor('down'); }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exitOverlayToGrid, physics, shiftFocusedNeighbor]);

  return { shiftFocusedNeighbor, exitOverlayToGrid };
}
