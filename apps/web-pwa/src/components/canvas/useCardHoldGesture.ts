import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cameraReturnStack,
  type ComposerTargetId,
  type CrdtActor,
  type MosaicItem,
} from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGestureStore } from '../../state/useGestureStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { shareCardToTarget } from '../composer/cardChatBridge';
import { computeCardFocusFrameCamera } from './cameraHelpers';
import type { CameraPhysicsHandle } from './useCameraPhysics';
import { runViewTransition } from './viewTransitions';

export const HOLD_ARM_MS = 180;
export const CLICK_MAX_TRAVEL_PX = 8;
export const ARM_MAX_DRIFT_PX = 10;
export const SWIPE_UP_PX = -72;
export const SWIPE_DOWN_FAST_PX = 64;
export const DRAG_DOWN_DOCK_PX = 48;
export const FAST_DOWN_VELOCITY_PX_PER_MS = 0.55;
export const SWIPE_LEFT_PX = -72;
export const SWIPE_RIGHT_PX = 72;

export type CardGesturePhase = 'idle' | 'pressing' | 'armed' | 'swiping' | 'dragging_to_thread' | 'committed';
export type CardGestureDirection = 'none' | 'up' | 'down' | 'left' | 'right';

export type CardGestureCommitOutcome =
  | { action: 'none' }
  | { action: 'focus_card'; itemId: string }
  | { action: 'throw_away'; itemId: string }
  | { action: 'drop_active_thread'; itemId: string }
  | { action: 'drop_selected_thread'; itemId: string; target: ComposerTargetId }
  | { action: 'add_compare'; itemId: string }
  | { action: 'add_shortlist'; itemId: string };

export interface CardGestureUiState {
  phase: CardGesturePhase;
  armedItemId: string | null;
  item: MosaicItem | null;
  anchorX: number;
  anchorY: number;
  pointerX: number;
  pointerY: number;
  dx: number;
  dy: number;
  direction: CardGestureDirection;
  readyToCommit: boolean;
}

const IDLE_UI: CardGestureUiState = {
  phase: 'idle', armedItemId: null, item: null, anchorX: 0, anchorY: 0,
  pointerX: 0, pointerY: 0, dx: 0, dy: 0, direction: 'none', readyToCommit: false,
};

export function formatThreadDisplayLabel(target: ComposerTargetId): string {
  if (target === 'grid:@oasis') return '#trip-general';
  if (target === 'dm:@oasis') return '1:1 DM @oasis';
  if (target === 'dm:user-maya') return '1:1 DM Maya';
  if (target === 'dm:user-alex') return '1:1 DM Alex';
  if (target === 'dm:user-elena') return '1:1 DM Elena';
  if (target.startsWith('dm:')) return `1:1 DM ${target.slice(3)}`;
  return target;
}

export function detectActiveCompassDirection(dx: number, dy: number): {
  direction: CardGestureDirection;
  readyToCommit: boolean;
} {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (Math.hypot(dx, dy) < 16) return { direction: 'none', readyToCommit: false };
  if (dy < 0 && absY >= absX) return { direction: 'up', readyToCommit: dy <= SWIPE_UP_PX };
  if (dy > 0 && absY >= absX * 0.75) return { direction: 'down', readyToCommit: dy >= DRAG_DOWN_DOCK_PX };
  if (dx < 0 && absX > absY) return { direction: 'left', readyToCommit: dx <= SWIPE_LEFT_PX };
  if (dx > 0 && absX > absY) return { direction: 'right', readyToCommit: dx >= SWIPE_RIGHT_PX };
  return { direction: 'none', readyToCommit: false };
}

/**
 * Pure deterministic 5-way release classifier for unit tests & runtime parity.
 */
export function resolveCardGestureRelease(params: {
  phase: CardGesturePhase;
  elapsedMs: number;
  dx: number;
  dy: number;
  vy: number;
  itemId: string;
  hoveredThreadTarget: ComposerTargetId | null;
}): CardGestureCommitOutcome {
  const { phase, elapsedMs, dx, dy, vy, itemId, hoveredThreadTarget } = params;
  if (phase === 'pressing') {
    return elapsedMs < HOLD_ARM_MS && Math.hypot(dx, dy) < CLICK_MAX_TRAVEL_PX
      ? { action: 'focus_card', itemId }
      : { action: 'none' };
  }
  if (phase !== 'armed' && phase !== 'swiping' && phase !== 'dragging_to_thread') {
    return { action: 'none' };
  }
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (dy <= SWIPE_UP_PX && absY >= absX) return { action: 'throw_away', itemId };
  if (dx <= SWIPE_LEFT_PX && absX > absY) return { action: 'add_compare', itemId };
  if (dx >= SWIPE_RIGHT_PX && absX > absY) return { action: 'add_shortlist', itemId };
  if (dy >= DRAG_DOWN_DOCK_PX && absY >= absX * 0.75) {
    if (hoveredThreadTarget !== null && vy < FAST_DOWN_VELOCITY_PX_PER_MS) {
      return { action: 'drop_selected_thread', itemId, target: hoveredThreadTarget };
    }
    if (dy >= SWIPE_DOWN_FAST_PX) {
      return { action: 'drop_active_thread', itemId };
    }
  }
  return { action: 'none' };
}

function resolveCurrentActor(): CrdtActor {
  const reg = useTripRegistryStore.getState();
  const user = reg.getActiveUser();
  return { peerId: user.id, displayName: user.name, role: user.role, archetype: reg.activeArchetype };
}

export function executeCardGestureOutcome(
  outcome: CardGestureCommitOutcome,
  deps: { physics?: CameraPhysicsHandle; onBeforeEliminate?: () => void } = {},
): void {
  if (outcome.action === 'none') return;
  const sp = useSpatialStore.getState();
  const item = sp.items.find((i) => i.id === outcome.itemId);
  if (!item) return;

  if (outcome.action === 'focus_card') {
    const cam = deps.physics ? { ...deps.physics.cameraRef.current } : { ...sp.camera };
    const committed = deps.physics ? deps.physics.committedScaleRef.current : sp.committedScale;
    const lod = deps.physics ? deps.physics.lodStageRef.current : sp.lodStage;
    cameraReturnStack.pushOnEntry(
      sp.activeTripId,
      { x: cam.x, y: cam.y, scale: cam.scale, committedScale: committed, lodStage: lod, sourceItemId: item.id, capturedAt: Date.now() },
      Boolean(sp.focusedItemId || sp.compareOverlayOpen),
    );
    const rect = sp.layout.rectsById[item.id];
    if (rect && deps.physics) {
      const cap = deps.physics.maxGridScaleRef.current;
      deps.physics.glideTo(computeCardFocusFrameCamera(rect, sp.viewport, cam.scale, cap), 220);
    }
    runViewTransition(() => sp.setFocusedItem(item.id, 3));
    return;
  }

  if (outcome.action === 'throw_away') {
    deps.onBeforeEliminate?.();
    useLayer4Store.getState().eliminateItemScoped(item, 'just_this_one', 'human');
    return;
  }

  if (outcome.action === 'drop_active_thread' || outcome.action === 'drop_selected_thread') {
    const reg = useTripRegistryStore.getState();
    const gov = useGovernanceUiStore.getState();
    const rt = reg.getActiveRuntime();
    const target: ComposerTargetId =
      outcome.action === 'drop_selected_thread'
        ? outcome.target
        : gov.activeComposerTarget === 'grid:@oasis'
          ? '#trip-general'
          : gov.activeComposerTarget;
    shareCardToTarget(rt, resolveCurrentActor(), item, target);
    if (outcome.action === 'drop_selected_thread') gov.setActiveComposerTarget(target);
    useGestureStore.getState().pulseThreadTarget(target);
    sp.setToast(`Dropped ${item.title} into ${formatThreadDisplayLabel(target)}`);
    return;
  }

  if (outcome.action === 'add_compare') {
    const nextTray = sp.compareTrayIds.includes(item.id)
      ? [...sp.compareTrayIds]
      : [...sp.compareTrayIds, item.id].slice(-3);
    if (nextTray.length === 1) {
      useSpatialStore.setState({ compareTrayIds: nextTray });
      useGestureStore.getState().triggerComparePillFlash();
      sp.setToast('1/2 in Compare · Swipe another card left to compare');
    } else if (nextTray.length >= 2) {
      const cam = deps.physics ? { ...deps.physics.cameraRef.current } : { ...sp.camera };
      const committed = deps.physics ? deps.physics.committedScaleRef.current : sp.committedScale;
      const lod = deps.physics ? deps.physics.lodStageRef.current : sp.lodStage;
      cameraReturnStack.pushOnEntry(
        sp.activeTripId,
        { x: cam.x, y: cam.y, scale: cam.scale, committedScale: committed, lodStage: lod, sourceItemId: item.id, capturedAt: Date.now() },
        Boolean(sp.focusedItemId || sp.compareOverlayOpen),
      );
      useSpatialStore.setState({ compareTrayIds: nextTray });
      runViewTransition(() => useSpatialStore.getState().openCompareOverlay(nextTray));
    }
    return;
  }

  if (outcome.action === 'add_shortlist') {
    useGestureStore.getState().addToShortlist(item, 'human');
  }
}

function hitTestThreadDropTarget(clientX: number, clientY: number): ComposerTargetId | null {
  if (typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') return null;
  const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
  const raw = hit?.closest('[data-thread-drop-target]')?.getAttribute('data-thread-drop-target');
  return raw ? (raw as ComposerTargetId) : null;
}

export function useCardHoldGesture(params: {
  physics: CameraPhysicsHandle;
  onBeforeEliminate?: () => void;
}) {
  const { physics, onBeforeEliminate } = params;
  const [gestureUi, setGestureUi] = useState<CardGestureUiState>(IDLE_UI);
  const armTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClickUntilRef = useRef<number>(0);
  const sessionRef = useRef<{
    phase: CardGesturePhase;
    pointerId: number;
    item: MosaicItem;
    cardEl: HTMLElement;
    startX: number;
    startY: number;
    startTs: number;
    samples: Array<{ y: number; ts: number }>;
    hoveredThreadTarget: ComposerTargetId | null;
  } | null>(null);

  const clearArmTimer = useCallback(() => {
    if (armTimerRef.current !== null) { clearTimeout(armTimerRef.current); armTimerRef.current = null; }
  }, []);

  const cancelGesture = useCallback(() => {
    clearArmTimer();
    const s = sessionRef.current;
    if (s) {
      try { s.cardEl.releasePointerCapture(s.pointerId); } catch { /* noop */ }
      sessionRef.current = null;
    }
    useGestureStore.getState().resetThreadDock();
    setGestureUi(IDLE_UI);
  }, [clearArmTimer]);

  useEffect(() => () => clearArmTimer(), [clearArmTimer]);

  const getCardHandlers = useCallback(
    (item: MosaicItem) => ({
      onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0 || physics.isSpacePressed()) return;
        if ((e.target as HTMLElement).closest('button, input, select, textarea, a, [data-gesture-ignore="true"]')) return;
        clearArmTimer();
        const cardEl = e.currentTarget;
        const now = performance.now();
        sessionRef.current = {
          phase: 'pressing', pointerId: e.pointerId, item, cardEl,
          startX: e.clientX, startY: e.clientY, startTs: now,
          samples: [{ y: e.clientY, ts: now }], hoveredThreadTarget: null,
        };
        armTimerRef.current = setTimeout(() => {
          armTimerRef.current = null;
          const cur = sessionRef.current;
          if (!cur || cur.phase !== 'pressing') return;
          cur.phase = 'armed';
          suppressClickUntilRef.current = performance.now() + 1200;
          try { cur.cardEl.setPointerCapture(cur.pointerId); } catch { /* noop */ }
          setGestureUi({
            phase: 'armed', armedItemId: cur.item.id, item: cur.item,
            anchorX: cur.startX, anchorY: cur.startY, pointerX: cur.startX, pointerY: cur.startY,
            dx: 0, dy: 0, direction: 'none', readyToCommit: false,
          });
        }, HOLD_ARM_MS);
      },
      onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
        const cur = sessionRef.current;
        if (!cur || cur.pointerId !== e.pointerId) return;
        const dx = e.clientX - cur.startX;
        const dy = e.clientY - cur.startY;
        const now = performance.now();
        cur.samples.push({ y: e.clientY, ts: now });
        while (cur.samples.length > 2 && now - cur.samples[0].ts > 65) cur.samples.shift();

        if (cur.phase === 'pressing') {
          if (Math.hypot(dx, dy) >= ARM_MAX_DRIFT_PX) { clearArmTimer(); sessionRef.current = null; }
          return;
        }
        const { direction, readyToCommit } = detectActiveCompassDirection(dx, dy);
        const dragDownDock = dy >= DRAG_DOWN_DOCK_PX && Math.abs(dy) >= Math.abs(dx) * 0.75;
        cur.phase = dragDownDock ? 'dragging_to_thread' : Math.hypot(dx, dy) >= 16 ? 'swiping' : 'armed';
        cur.hoveredThreadTarget = dragDownDock ? hitTestThreadDropTarget(e.clientX, e.clientY) : null;

        if (dragDownDock) {
          useGestureStore.getState().setThreadDock({
            open: true, draggingItem: cur.item, pointerX: e.clientX, pointerY: e.clientY, hoveredTarget: cur.hoveredThreadTarget,
          });
        } else if (useGestureStore.getState().threadDock.open) {
          useGestureStore.getState().resetThreadDock();
        }
        setGestureUi({
          phase: cur.phase, armedItemId: cur.item.id, item: cur.item,
          anchorX: cur.startX, anchorY: cur.startY, pointerX: e.clientX, pointerY: e.clientY,
          dx, dy, direction, readyToCommit,
        });
      },
      onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
        const cur = sessionRef.current;
        if (!cur || cur.pointerId !== e.pointerId) return;
        clearArmTimer();
        const now = performance.now();
        const dx = e.clientX - cur.startX;
        const dy = e.clientY - cur.startY;
        const oldest = cur.samples[0] ?? { y: e.clientY, ts: now - 16 };
        const vy = (e.clientY - oldest.y) / Math.max(8, now - oldest.ts);
        const hovered = cur.phase === 'dragging_to_thread'
          ? (hitTestThreadDropTarget(e.clientX, e.clientY) ?? cur.hoveredThreadTarget)
          : null;
        const outcome = resolveCardGestureRelease({
          phase: cur.phase, elapsedMs: now - cur.startTs, dx, dy, vy, itemId: cur.item.id, hoveredThreadTarget: hovered,
        });
        suppressClickUntilRef.current = now + 260;
        try { cur.cardEl.releasePointerCapture(cur.pointerId); } catch { /* noop */ }
        sessionRef.current = null;
        useGestureStore.getState().resetThreadDock();
        setGestureUi(IDLE_UI);
        executeCardGestureOutcome(outcome, { physics, onBeforeEliminate });
      },
      onPointerCancel: () => cancelGesture(),
      onClick: (e: React.MouseEvent<HTMLDivElement>) => {
        if ((e.target as HTMLElement).closest('button, input, select, textarea, a, [data-gesture-ignore="true"]')) return;
        if (performance.now() < suppressClickUntilRef.current) return;
        executeCardGestureOutcome({ action: 'focus_card', itemId: item.id }, { physics });
      },
    }),
    [cancelGesture, clearArmTimer, onBeforeEliminate, physics],
  );

  return { gestureUi, cancelGesture, getCardHandlers };
}
