import { useEffect, useRef } from 'react';
import { commandBus, type CameraState } from '@oasis/shared';
import { clampCameraToWorld } from './cameraHelpers';
import { cancelActiveFlipAnimations } from './flipAnimator';
import { MIN_CAMERA_SCALE, type CameraPhysicsHandle } from './useCameraPhysics';
import type { ZoomDetentActions } from './useZoomDetent';

export interface TouchPoint {
  x: number;
  y: number;
}

interface SafariGestureEvent extends Event {
  scale: number;
  clientX: number;
  clientY: number;
}

const WHEEL_INERTIA_FRICTION = 0.88;
const WHEEL_INERTIA_MIN_VEL = 0.2;
const WHEEL_IDLE_MS = 52;
const SAFARI_CTRL_WHEEL_DEBOUNCE_MS = 500;

export function normalizeWheelDeltas(
  deltaX: number,
  deltaY: number,
  deltaMode = 0,
): { dx: number; dy: number } {
  const mult = deltaMode === 1 ? 16 : deltaMode === 2 ? 800 : 1;
  return { dx: deltaX * mult, dy: deltaY * mult };
}

/**
 * Pure two-finger trackpad X/Y pan calculation (`dx = -deltaX`, `dy = -deltaY`).
 */
export function computeTrackpadWheelPan(
  camera: CameraState,
  deltaX: number,
  deltaY: number,
  deltaMode = 0,
): { camera: CameraState; vx: number; vy: number } {
  const { dx, dy } = normalizeWheelDeltas(deltaX, deltaY, deltaMode);
  const panDx = -dx;
  const panDy = -dy;
  return {
    camera: { x: camera.x + panDx, y: camera.y + panDy, scale: camera.scale },
    vx: Math.max(-42, Math.min(42, panDx * 0.45)),
    vy: Math.max(-42, Math.min(42, panDy * 0.45)),
  };
}

/**
 * Pure focal-point anchored pinch/reverse-pinch zoom.
 * - Trackpad `ctrlKey` wheel: `deltaY > 0` (pinch together) zooms OUT; `deltaY < 0` (reverse-pinch) zooms IN.
 * - Direct ratio (`scaleRatio`): `< 1` zooms OUT; `> 1` zooms IN.
 */
export function computeFocalPinchZoom(params: {
  camera: CameraState;
  focalPoint: TouchPoint;
  deltaY?: number;
  scaleRatio?: number;
  minScale: number;
  maxScale: number;
}): CameraState {
  const { camera, focalPoint, minScale, maxScale } = params;
  const ratio =
    typeof params.scaleRatio === 'number' && params.scaleRatio > 0
      ? params.scaleRatio
      : Math.exp(-(params.deltaY ?? 0) * 0.0065);
  const safeScale = Math.max(0.01, camera.scale);
  const worldX = (focalPoint.x - camera.x) / safeScale;
  const worldY = (focalPoint.y - camera.y) / safeScale;
  const nextScale = Math.max(minScale, Math.min(maxScale, camera.scale * ratio));
  return {
    x: focalPoint.x - worldX * nextScale,
    y: focalPoint.y - worldY * nextScale,
    scale: nextScale,
  };
}

/**
 * Pure simultaneous two-finger touchscreen midpoint pan + Euclidean spread pinch/reverse-pinch zoom.
 * - Equal spread -> exact midpoint translation `(nextMid - prevMid)`.
 * - Shrinking spread (`nextDist < prevDist`) -> pinch zooms OUT.
 * - Expanding spread (`nextDist > prevDist`) -> reverse-pinch zooms IN.
 */
export function computeTwoFingerTouchStep(params: {
  camera: CameraState;
  prevP1: TouchPoint;
  prevP2: TouchPoint;
  nextP1: TouchPoint;
  nextP2: TouchPoint;
  minScale: number;
  maxScale: number;
}): {
  camera: CameraState;
  midPoint: TouchPoint;
  spreadRatio: number;
  syntheticDeltaY: number;
} {
  const { camera, prevP1, prevP2, nextP1, nextP2, minScale, maxScale } = params;
  const prevMid: TouchPoint = { x: (prevP1.x + prevP2.x) * 0.5, y: (prevP1.y + prevP2.y) * 0.5 };
  const nextMid: TouchPoint = { x: (nextP1.x + nextP2.x) * 0.5, y: (nextP1.y + nextP2.y) * 0.5 };
  const prevDist = Math.max(8, Math.hypot(prevP2.x - prevP1.x, prevP2.y - prevP1.y));
  const nextDist = Math.max(8, Math.hypot(nextP2.x - nextP1.x, nextP2.y - nextP1.y));
  const spreadRatio = nextDist / prevDist;
  const safeScale = Math.max(0.01, camera.scale);
  const worldAtPrevMidX = (prevMid.x - camera.x) / safeScale;
  const worldAtPrevMidY = (prevMid.y - camera.y) / safeScale;
  const nextScale = Math.max(minScale, Math.min(maxScale, camera.scale * spreadRatio));
  const syntheticDeltaY = -Math.log(Math.max(0.25, Math.min(4, spreadRatio))) / 0.0044;
  return {
    camera: {
      x: nextMid.x - worldAtPrevMidX * nextScale,
      y: nextMid.y - worldAtPrevMidY * nextScale,
      scale: nextScale,
    },
    midPoint: nextMid,
    spreadRatio,
    syntheticDeltaY,
  };
}

/**
 * Unified Two-Finger Pan & Pinch / Reverse-Pinch Zoom controller across:
 *  - macOS Electron & Desktop Web trackpad (`wheel` non-ctrlKey X/Y pan + `ctrlKey` pinch/reverse-pinch)
 *  - Safari/WebKit (`gesturestart` / `gesturechange` fallback without Chromium double-firing)
 *  - Mobile PWA / iPad / Touch laptops (`Map<pointerId, TouchPoint>` simultaneous midpoint pan + spread pinch)
 */
export function useTwoFingerCamera(
  containerRef: React.RefObject<HTMLDivElement | null>,
  physics: CameraPhysicsHandle,
  detentActions: ZoomDetentActions,
  onMultiTouchActiveChange?: (active: boolean) => void,
): void {
  const wheelInertiaRafRef = useRef<number | null>(null);
  const wheelIdleTimerRef = useRef<number | null>(null);
  const wheelVelRef = useRef({ vx: 0, vy: 0 });
  const lastCtrlWheelTsRef = useRef<number>(0);
  const safariGestureScaleRef = useRef<number>(1);
  const touchPointersRef = useRef<Map<number, TouchPoint>>(new Map());

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const stopWheelInertia = () => {
      if (wheelInertiaRafRef.current !== null) {
        window.cancelAnimationFrame(wheelInertiaRafRef.current);
        wheelInertiaRafRef.current = null;
      }
      if (wheelIdleTimerRef.current !== null) {
        window.clearTimeout(wheelIdleTimerRef.current);
        wheelIdleTimerRef.current = null;
      }
    };

    const startWheelInertia = () => {
      const step = () => {
        wheelVelRef.current.vx *= WHEEL_INERTIA_FRICTION;
        wheelVelRef.current.vy *= WHEEL_INERTIA_FRICTION;
        if (Math.hypot(wheelVelRef.current.vx, wheelVelRef.current.vy) < WHEEL_INERTIA_MIN_VEL) {
          wheelInertiaRafRef.current = null;
          physics.scheduleGentleFrameSettle();
          return;
        }
        const cur = physics.cameraRef.current;
        const next = clampCameraToWorld({
          x: cur.x + wheelVelRef.current.vx,
          y: cur.y + wheelVelRef.current.vy,
          scale: cur.scale,
        });
        physics.cameraRef.current = next;
        physics.applyGpuTransform(next);
        physics.scheduleStoreSync();
        wheelInertiaRafRef.current = window.requestAnimationFrame(step);
      };
      if (Math.hypot(wheelVelRef.current.vx, wheelVelRef.current.vy) >= WHEEL_INERTIA_MIN_VEL) {
        wheelInertiaRafRef.current = window.requestAnimationFrame(step);
      } else {
        physics.scheduleGentleFrameSettle();
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement | null)?.closest('[data-scroll-isolated="true"]')) return;
      e.preventDefault();
      stopWheelInertia();
      commandBus.signalHumanInterrupt();
      cancelActiveFlipAnimations();
      physics.cancelActiveMotion();

      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;

      // Trackpad pinch / reverse-pinch (`ctrlKey === true`) or Cmd+wheel zoom
      if (e.ctrlKey || e.metaKey) {
        lastCtrlWheelTsRef.current = performance.now();
        detentActions.applyZoomDeltaAtCursor(e.deltaY, cursorX, cursorY);
        return;
      }

      // Two-finger trackpad X/Y pan with smooth inertia assist
      const { camera: panned, vx, vy } = computeTrackpadWheelPan(
        physics.cameraRef.current,
        e.deltaX,
        e.deltaY,
        e.deltaMode,
      );
      const nextCam = clampCameraToWorld(panned);
      physics.cameraRef.current = nextCam;
      physics.applyGpuTransform(nextCam);
      physics.scheduleStoreSync();
      wheelVelRef.current = { vx, vy };
      wheelIdleTimerRef.current = window.setTimeout(() => {
        wheelIdleTimerRef.current = null;
        startWheelInertia();
      }, WHEEL_IDLE_MS);
    };

    const handleGestureStart = (raw: Event) => {
      const e = raw as SafariGestureEvent;
      if ((e.target as HTMLElement | null)?.closest('[data-scroll-isolated="true"]')) return;
      if (performance.now() - lastCtrlWheelTsRef.current < SAFARI_CTRL_WHEEL_DEBOUNCE_MS) return;
      e.preventDefault();
      safariGestureScaleRef.current = e.scale || 1;
      commandBus.signalHumanInterrupt();
      physics.cancelActiveMotion();
    };

    const handleGestureChange = (raw: Event) => {
      const e = raw as SafariGestureEvent;
      if ((e.target as HTMLElement | null)?.closest('[data-scroll-isolated="true"]')) return;
      if (performance.now() - lastCtrlWheelTsRef.current < SAFARI_CTRL_WHEEL_DEBOUNCE_MS) return;
      e.preventDefault();
      const prev = Math.max(0.05, safariGestureScaleRef.current);
      const curr = Math.max(0.05, e.scale || 1);
      safariGestureScaleRef.current = curr;
      const ratio = curr / prev;
      const syntheticDeltaY = -Math.log(Math.max(0.25, Math.min(4, ratio))) / 0.0044;
      const rect = el.getBoundingClientRect();
      detentActions.applyZoomDeltaAtCursor(syntheticDeltaY, e.clientX - rect.left, e.clientY - rect.top);
    };

    const handleTouchPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      const rect = el.getBoundingClientRect();
      touchPointersRef.current.set(e.pointerId, { x: e.clientX - rect.left, y: e.clientY - rect.top });
      if (touchPointersRef.current.size >= 2) {
        stopWheelInertia();
        commandBus.signalHumanInterrupt();
        cancelActiveFlipAnimations();
        physics.cancelActiveMotion();
        onMultiTouchActiveChange?.(true);
      }
    };

    const handleTouchPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !touchPointersRef.current.has(e.pointerId)) return;
      const rect = el.getBoundingClientRect();
      const nextPt: TouchPoint = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const map = touchPointersRef.current;

      if (map.size >= 2) {
        const entries = Array.from(map.entries()).slice(0, 2);
        const [idA, prevA] = entries[0];
        const [idB, prevB] = entries[1];
        const nextA = idA === e.pointerId ? nextPt : prevA;
        const nextB = idB === e.pointerId ? nextPt : prevB;
        map.set(e.pointerId, nextPt);

        const cur = physics.cameraRef.current;
        const cap = physics.syncDynamicGridCap(cur, false);
        const res = computeTwoFingerTouchStep({
          camera: cur,
          prevP1: prevA,
          prevP2: prevB,
          nextP1: nextA,
          nextP2: nextB,
          minScale: MIN_CAMERA_SCALE,
          maxScale: cap,
        });

        // Push inward past maxGridScale routes smoothly into Layer 1 elastic detent
        if (res.spreadRatio > 1.008 && cur.scale >= cap * 0.985) {
          detentActions.applyZoomDeltaAtCursor(res.syntheticDeltaY, res.midPoint.x, res.midPoint.y);
          return;
        }
        physics.cameraRef.current = clampCameraToWorld(res.camera);
        physics.applyGpuTransform(physics.cameraRef.current);
        physics.scheduleStoreSync();
        physics.scheduleCommittedScaleSettle(false);
      } else {
        map.set(e.pointerId, nextPt);
      }
    };

    const handleTouchPointerEnd = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      const wasMulti = touchPointersRef.current.size >= 2;
      touchPointersRef.current.delete(e.pointerId);
      if (wasMulti && touchPointersRef.current.size < 2) {
        onMultiTouchActiveChange?.(false);
        physics.scheduleCommittedScaleSettle(false);
        physics.scheduleGentleFrameSettle();
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    el.addEventListener('gesturestart', handleGestureStart, { passive: false });
    el.addEventListener('gesturechange', handleGestureChange, { passive: false });
    el.addEventListener('pointerdown', handleTouchPointerDown);
    el.addEventListener('pointermove', handleTouchPointerMove);
    el.addEventListener('pointerup', handleTouchPointerEnd);
    el.addEventListener('pointercancel', handleTouchPointerEnd);

    return () => {
      stopWheelInertia();
      el.removeEventListener('wheel', handleWheel);
      el.removeEventListener('gesturestart', handleGestureStart);
      el.removeEventListener('gesturechange', handleGestureChange);
      el.removeEventListener('pointerdown', handleTouchPointerDown);
      el.removeEventListener('pointermove', handleTouchPointerMove);
      el.removeEventListener('pointerup', handleTouchPointerEnd);
      el.removeEventListener('pointercancel', handleTouchPointerEnd);
    };
  }, [containerRef, detentActions, onMultiTouchActiveChange, physics]);
}
