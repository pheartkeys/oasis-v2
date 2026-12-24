import { useCallback, useEffect, useRef } from 'react';
import {
  commandBus,
  computeGentleFrameNudge,
  computeMaxGridScale,
  computeMonotonicStepTarget,
  evaluateMonotonicStepFrame,
  resolveCameraLodStage,
  stageRank,
  type CameraReturnSnapshot,
  type CameraState,
  type LodStage,
  type MonotonicStepDirection,
} from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';
import {
  applyDiscreteStepTransition, clampCameraToWorld, formatWorldTransform, isCardElementTarget, prefersReducedMotion, runCameraSnapshotRestore, startingCamera,
} from './cameraHelpers';
import { useKeepWorldInView } from './useKeepWorldInView';
import { cancelActiveFlipAnimations } from './flipAnimator';

export const MIN_CAMERA_SCALE = 0.4;
const FRICTION = 0.91;
const MIN_VELOCITY = 0.15;
const COMMIT_SCALE_SETTLE_MS = 120;

export interface CameraPhysicsHandle {
  cameraRef: React.MutableRefObject<CameraState>;
  committedScaleRef: React.MutableRefObject<number>;
  maxGridScaleRef: React.MutableRefObject<number>;
  lodStageRef: React.MutableRefObject<LodStage>;
  applyGpuTransform: (cam: CameraState) => void;
  scheduleCommittedScaleSettle: (immediate?: boolean) => void;
  scheduleStoreSync: () => void;
  scheduleGentleFrameSettle: () => void;
  cancelActiveMotion: () => void;
  syncDynamicGridCap: (cur: CameraState, immediate?: boolean) => number;
  stepZoom: (direction: -1 | 1) => void;
  resetCamera: () => void;
  glideTo: (target: CameraState, durationMs?: number) => void;
  restoreCameraSnapshot: (snap: CameraReturnSnapshot, durationMs?: number) => void;
  isSpacePressed: () => boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export function useCameraPhysics(
  worldRef: React.RefObject<HTMLDivElement | null>,
): CameraPhysicsHandle {
  const camera = useSpatialStore((s) => s.camera);
  const committedScale = useSpatialStore((s) => s.committedScale);
  const maxGridScale = useSpatialStore((s) => s.maxGridScale);
  const lodStage = useSpatialStore((s) => s.lodStage);
  const layoutTotal = useSpatialStore((s) => s.layout.totalItems);
  const viewportW = useSpatialStore((s) => s.viewport.width);
  const viewportH = useSpatialStore((s) => s.viewport.height);

  const cameraRef = useRef<CameraState>(camera);
  const committedScaleRef = useRef<number>(committedScale);
  const maxGridScaleRef = useRef<number>(maxGridScale);
  const lodStageRef = useRef<LodStage>(lodStage);
  const rafRef = useRef<number | null>(null);
  const glideTargetRef = useRef<CameraState | null>(null);
  const storeSyncRafRef = useRef<number | null>(null);
  const commitTimerRef = useRef<number | null>(null);
  const settleNudgeTimerRef = useRef<number | null>(null);
  const velocityRef = useRef({ vx: 0, vy: 0 });
  const dragRef = useRef({ active: false, captured: false, startX: 0, startY: 0, lastX: 0, lastY: 0, lastTime: 0 });
  const activeStepDirRef = useRef<MonotonicStepDirection>(0);
  const spacePressedRef = useRef<boolean>(false);

  const applyGpuTransform = useCallback(
    (cam: CameraState) => {
      if (worldRef.current) {
        worldRef.current.style.transform = formatWorldTransform(cam, committedScaleRef.current);
      }
    },
    [worldRef],
  );

  const cancelActiveMotion = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (settleNudgeTimerRef.current !== null) {
      window.clearTimeout(settleNudgeTimerRef.current);
      settleNudgeTimerRef.current = null;
    }
    velocityRef.current = { vx: 0, vy: 0 };
    activeStepDirRef.current = 0;
    glideTargetRef.current = null;
    commandBus.setActiveGlide(null);
  }, []);

  const scheduleCommittedScaleSettle = useCallback(
    (immediate = false) => {
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
      const commitNow = () => {
        const nextScale = cameraRef.current.scale;
        if (Math.abs(nextScale - committedScaleRef.current) > 0.002) {
          committedScaleRef.current = nextScale;
          useSpatialStore.getState().setCommittedScale(nextScale);
          applyGpuTransform(cameraRef.current);
        }
      };
      if (immediate) commitNow();
      else commitTimerRef.current = window.setTimeout(commitNow, COMMIT_SCALE_SETTLE_MS);
    },
    [applyGpuTransform],
  );

  const syncDynamicGridCap = useCallback((cur: CameraState, immediate = false): number => {
    const st = useSpatialStore.getState();
    if (st.layout.totalItems === 0 || st.viewport.width <= 0 || st.viewport.height <= 0) {
      return maxGridScaleRef.current;
    }
    const centerWorld = {
      x: (st.viewport.width * 0.5 - cur.x) / Math.max(0.01, cur.scale),
      y: (st.viewport.height * 0.5 - cur.y) / Math.max(0.01, cur.scale),
    };
    const targetCap = computeMaxGridScale(st.viewport.width, st.viewport.height, centerWorld, st.layout.rectsById);
    const prev = maxGridScaleRef.current;
    const smoothed = immediate ? targetCap : prev + (targetCap - prev) * 0.25;
    if (Math.abs(smoothed - prev) > 0.004) {
      maxGridScaleRef.current = smoothed;
      st.setMaxGridScale(Number(smoothed.toFixed(4)));
    }
    return smoothed;
  }, []);

  const syncSemanticStage = useCallback(
    (cur: CameraState) => {
      if (activeStepDirRef.current !== 0) return;
      const cap = syncDynamicGridCap(cur, false);
      const st = useSpatialStore.getState();
      const prevStage = lodStageRef.current;
      let nextStage: LodStage;
      if (st.focusedItemId && st.focusedLod === 4) nextStage = 'LOD 4';
      else if ((st.focusedItemId && st.focusedLod === 3) || st.compareOverlayOpen) nextStage = 'LOD 3';
      else {
        const rank = Math.min(3, stageRank(resolveCameraLodStage(cur.scale, prevStage)));
        nextStage = cur.scale >= cap * 0.92 ? 'LOD 2B' : (['LOD 0', 'LOD 1', 'LOD 2A', 'LOD 2B'][rank] as LodStage);
      }
      if (nextStage !== prevStage) {
        lodStageRef.current = nextStage;
        st.setLodStage(nextStage);
        scheduleCommittedScaleSettle(true);
      }
    },
    [scheduleCommittedScaleSettle, syncDynamicGridCap],
  );

  const scheduleStoreSync = useCallback(() => {
    if (storeSyncRafRef.current !== null) return;
    storeSyncRafRef.current = window.requestAnimationFrame(() => {
      storeSyncRafRef.current = null;
      const cur = { ...cameraRef.current };
      useSpatialStore.getState().setCamera(cur);
      syncSemanticStage(cur);
    });
  }, [syncSemanticStage]);

  const glideTo = useCallback(
    (rawTarget: CameraState, durationMs = 260) => {
      cancelActiveMotion();
      const target = clampCameraToWorld(rawTarget);
      glideTargetRef.current = target;
      const from = { ...cameraRef.current };
      const ms = prefersReducedMotion() ? 1 : Math.max(1, durationMs);
      const startTime = performance.now();
      commandBus.setActiveGlide('human');

      const tick = (now: number) => {
        const t = Math.max(0, Math.min(1, (now - startTime) / ms));
        const ease = 1 - Math.pow(1 - t, 3);
        const next: CameraState = {
          x: from.x + (target.x - from.x) * ease,
          y: from.y + (target.y - from.y) * ease,
          scale: from.scale + (target.scale - from.scale) * ease,
        };
        cameraRef.current = next;
        applyGpuTransform(next);
        scheduleStoreSync();
        if (t < 1) rafRef.current = window.requestAnimationFrame(tick);
        else {
          rafRef.current = null;
          glideTargetRef.current = null;
          commandBus.setActiveGlide(null);
          scheduleCommittedScaleSettle(true);
        }
      };
      rafRef.current = window.requestAnimationFrame(tick);
    },
    [applyGpuTransform, cancelActiveMotion, scheduleCommittedScaleSettle, scheduleStoreSync],
  );

  const restoreCameraSnapshot = useCallback(
    (snap: CameraReturnSnapshot, durationMs = 220) => {
      cancelActiveMotion();
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
      runCameraSnapshotRestore({
        snap, durationMs, cameraRef, committedScaleRef, lodStageRef, activeStepDirRef, rafRef, applyGpuTransform,
      });
    },
    [applyGpuTransform, cancelActiveMotion],
  );

  const scheduleGentleFrameSettle = useCallback(() => {
    if (settleNudgeTimerRef.current !== null) window.clearTimeout(settleNudgeTimerRef.current);
    settleNudgeTimerRef.current = window.setTimeout(() => {
      settleNudgeTimerRef.current = null;
      const st = useSpatialStore.getState();
      if (st.focusedItemId || st.compareOverlayOpen || dragRef.current.active || rafRef.current !== null) return;
      const cur = cameraRef.current;
      const { dx, dy } = computeGentleFrameNudge({
        camera: cur,
        viewportWidth: st.viewport.width,
        viewportHeight: st.viewport.height,
        laidOutRects: st.layout.rectsById,
        maxGridScale: maxGridScaleRef.current,
        maxNudgePx: 36,
      });
      if (Math.abs(dx) >= 4 || Math.abs(dy) >= 4) {
        glideTo({ x: cur.x + dx, y: cur.y + dy, scale: cur.scale }, 210);
      }
    }, 240);
  }, [glideTo]);

  const stepZoom = useCallback(
    (direction: -1 | 1) => {
      cancelActiveMotion();
      const st = useSpatialStore.getState();
      const startCam = { ...cameraRef.current };
      const cap = syncDynamicGridCap(startCam, true);
      const plan = computeMonotonicStepTarget({
        direction,
        startScale: startCam.scale,
        startStage: lodStageRef.current,
        maxGridScale: cap,
        minScale: MIN_CAMERA_SCALE,
        focusedItemId: st.focusedItemId,
        focusedLod: st.focusedLod,
        compareOverlayOpen: st.compareOverlayOpen,
        compareTrayCount: st.compareTrayIds.length,
      });

      if (applyDiscreteStepTransition(plan, st, startCam)) return;

      committedScaleRef.current = startCam.scale;
      st.setCommittedScale(startCam.scale);
      activeStepDirRef.current = direction;

      const vpCx = st.viewport.width * 0.5;
      const vpCy = st.viewport.height * 0.5;
      const worldCx = (vpCx - startCam.x) / Math.max(0.01, startCam.scale);
      const worldCy = (vpCy - startCam.y) / Math.max(0.01, startCam.scale);
      const startTime = performance.now();

      const tick = (now: number) => {
        const t = Math.min(1, (now - startTime) / 240);
        const frame = evaluateMonotonicStepFrame({ plan, t, maxGridScale: cap });
        const nextCam = clampCameraToWorld({
          x: vpCx - worldCx * frame.scale,
          y: vpCy - worldCy * frame.scale,
          scale: frame.scale,
        });
        cameraRef.current = nextCam;
        committedScaleRef.current = frame.committedScale;
        if (frame.lodStage !== lodStageRef.current) {
          lodStageRef.current = frame.lodStage;
          useSpatialStore.getState().setLodStage(frame.lodStage);
        }
        applyGpuTransform(nextCam);
        useSpatialStore.getState().setCamera(nextCam);

        if (frame.shouldCommitScale) {
          useSpatialStore.getState().setCommittedScale(frame.committedScale);
          activeStepDirRef.current = 0;
          rafRef.current = null;
          scheduleGentleFrameSettle();
        } else {
          rafRef.current = window.requestAnimationFrame(tick);
        }
      };
      rafRef.current = window.requestAnimationFrame(tick);
    },
    [applyGpuTransform, cancelActiveMotion, scheduleGentleFrameSettle, syncDynamicGridCap],
  );

  const resetCamera = useCallback(() => {
    const st = useSpatialStore.getState();
    st.closeCompareOverlay();
    st.setFocusedItem(null, null);
    glideTo(startingCamera(), 280);
  }, [glideTo]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'touch' || e.button !== 0 || (e.target as HTMLElement).closest('button, input, select, a, [aria-modal]')) return;
      commandBus.signalHumanInterrupt();
      cancelActiveFlipAnimations();
      cancelActiveMotion();
      // Single-pointer press-and-hold on a card NEVER pans the canvas unless Space+drag fallback is held
      if (!spacePressedRef.current && isCardElementTarget(e.target)) return;
      dragRef.current = { active: true, captured: false, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, lastTime: performance.now() };
    },
    [cancelActiveMotion],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current.active) return;
      if (!dragRef.current.captured) {
        const dist = Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY);
        if (dist < 4) return;
        dragRef.current.captured = true;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* noop */ }
      }
      const now = performance.now();
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      const dt = Math.max(4, now - dragRef.current.lastTime);
      dragRef.current = { ...dragRef.current, lastX: e.clientX, lastY: e.clientY, lastTime: now };
      velocityRef.current = { vx: (dx / dt) * 16, vy: (dy / dt) * 16 };
      cameraRef.current = clampCameraToWorld({ ...cameraRef.current, x: cameraRef.current.x + dx, y: cameraRef.current.y + dy });
      applyGpuTransform(cameraRef.current);
      scheduleStoreSync();
    },
    [applyGpuTransform, scheduleStoreSync],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current.active) return;
      const wasDrag = dragRef.current.captured;
      dragRef.current.active = false;
      dragRef.current.captured = false;
      if (wasDrag) {
        try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* noop */ }
      } else {
        return;
      }
      const stepMomentum = () => {
        velocityRef.current.vx *= FRICTION;
        velocityRef.current.vy *= FRICTION;
        if (Math.hypot(velocityRef.current.vx, velocityRef.current.vy) < MIN_VELOCITY) {
          rafRef.current = null;
          scheduleGentleFrameSettle();
          return;
        }
        cameraRef.current = clampCameraToWorld({ ...cameraRef.current, x: cameraRef.current.x + velocityRef.current.vx, y: cameraRef.current.y + velocityRef.current.vy });
        applyGpuTransform(cameraRef.current);
        scheduleStoreSync();
        rafRef.current = window.requestAnimationFrame(stepMomentum);
      };
      if (Math.hypot(velocityRef.current.vx, velocityRef.current.vy) >= MIN_VELOCITY) rafRef.current = window.requestAnimationFrame(stepMomentum);
      else scheduleGentleFrameSettle();
    },
    [applyGpuTransform, scheduleGentleFrameSettle, scheduleStoreSync],
  );

  useEffect(() => commandBus.onCancelGlide(() => cancelActiveMotion()), [cancelActiveMotion]);
  useEffect(() => { cameraRef.current = camera; applyGpuTransform(camera); }, [camera, applyGpuTransform]);
  useEffect(() => { committedScaleRef.current = committedScale; applyGpuTransform(cameraRef.current); }, [committedScale, applyGpuTransform]);
  useEffect(() => { lodStageRef.current = lodStage; }, [lodStage]);
  useEffect(() => { syncDynamicGridCap(cameraRef.current, true); }, [layoutTotal, viewportW, viewportH, syncDynamicGridCap]);
  useKeepWorldInView(cameraRef, glideTargetRef, glideTo, cancelActiveMotion);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target as HTMLElement | null)?.closest('input, textarea, select')) spacePressedRef.current = true;
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === 'Space') spacePressedRef.current = false; };
    const onBlur = () => { spacePressedRef.current = false; };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur); };
  }, []);

  const isSpacePressed = useCallback(() => spacePressedRef.current, []);

  return {
    cameraRef, committedScaleRef, maxGridScaleRef, lodStageRef, applyGpuTransform,
    scheduleCommittedScaleSettle, scheduleStoreSync, scheduleGentleFrameSettle, cancelActiveMotion,
    syncDynamicGridCap, stepZoom, resetCamera, glideTo, restoreCameraSnapshot, isSpacePressed,
    onPointerDown, onPointerMove, onPointerUp,
  };
}
