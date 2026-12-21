import React, { useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import {
  commandBus,
  type CameraState,
  type LayoutRect,
  type ViewportSize,
} from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGestureStore } from '../../state/useGestureStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useSpatialStore } from '../../state/useSpatialStore';

export const MINIMAP_WIDTH = 168;
export const MINIMAP_HEIGHT = 110;

export interface MinimapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function computeMinimapViewportBox(params: {
  camera: CameraState;
  viewport: ViewportSize;
  worldWidth: number;
  worldHeight: number;
}): MinimapRect {
  const { camera, viewport, worldWidth, worldHeight } = params;
  const safeScale = Math.max(0.1, camera.scale);
  const safeW = Math.max(1, worldWidth);
  const safeH = Math.max(1, worldHeight);
  const scaleX = MINIMAP_WIDTH / safeW;
  const scaleY = MINIMAP_HEIGHT / safeH;

  const vpWorldX = -camera.x / safeScale;
  const vpWorldY = -camera.y / safeScale;
  const vpWorldW = viewport.width / safeScale;
  const vpWorldH = viewport.height / safeScale;

  const rawX = vpWorldX * scaleX;
  const rawY = vpWorldY * scaleY;
  const rawW = Math.max(10, Math.min(MINIMAP_WIDTH, vpWorldW * scaleX));
  const rawH = Math.max(8, Math.min(MINIMAP_HEIGHT, vpWorldH * scaleY));

  return {
    x: Math.max(0, Math.min(MINIMAP_WIDTH - rawW, rawX)),
    y: Math.max(0, Math.min(MINIMAP_HEIGHT - rawH, rawY)),
    width: rawW,
    height: rawH,
  };
}

export function computeMinimapCameraTarget(params: {
  normX: number;
  normY: number;
  camera: CameraState;
  viewport: ViewportSize;
  worldWidth: number;
  worldHeight: number;
}): CameraState {
  const { camera, viewport, worldWidth, worldHeight } = params;
  const nx = Math.max(0, Math.min(1, params.normX));
  const ny = Math.max(0, Math.min(1, params.normY));
  const targetWorldX = nx * Math.max(1, worldWidth);
  const targetWorldY = ny * Math.max(1, worldHeight);
  return {
    x: viewport.width * 0.5 - targetWorldX * camera.scale,
    y: viewport.height * 0.5 - targetWorldY * camera.scale,
    scale: camera.scale,
  };
}

export function getMinimapTileFill(params: {
  rect: Pick<LayoutRect, 'portfolioRole'>;
  isShortlisted: boolean;
  isDisrupted: boolean;
  isGuided: boolean;
}): string {
  if (params.isDisrupted) return 'rgba(244,63,94,0.78)';
  if (params.isShortlisted) return 'rgba(245,158,11,0.88)';
  if (params.isGuided) return 'rgba(251,191,36,0.72)';
  if (params.rect.portfolioRole === 'pareto_contrast') return 'rgba(56,189,248,0.44)';
  if (params.rect.portfolioRole === 'opportunity_probe') return 'rgba(52,211,153,0.48)';
  return 'rgba(228,228,231,0.28)';
}

interface SpatialMinimapProps {
  onGlideToWorld: (target: CameraState) => void;
  onImmediatePanToWorld: (target: CameraState) => void;
}

/**
 * First-class collapsible Spatial MiniMap matching V1 `SpatialHud.tsx` (lines 1504–1593)
 * and upgraded with proportional V2 treemap tile rects, collaborator viewport ghosts,
 * click-to-jump + click-drag navigation through CommandBus, and per-trip isolation.
 */
export const SpatialMinimap = React.memo(function SpatialMinimap({
  onGlideToWorld,
  onImmediatePanToWorld,
}: SpatialMinimapProps) {
  const draggingRef = useRef<{ active: boolean; moved: boolean }>({ active: false, moved: false });

  const minimapOpen = useGestureStore((s) => s.minimapOpen);
  const setMinimapOpen = useGestureStore((s) => s.setMinimapOpen);
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const layout = useSpatialStore((s) => s.layout);
  const camera = useSpatialStore((s) => s.camera);
  const viewport = useSpatialStore((s) => s.viewport);
  const tripDockOpen = useSpatialStore((s) => s.tripDockOpen);
  const focusedItemId = useSpatialStore((s) => s.focusedItemId);
  const compareOverlayOpen = useSpatialStore((s) => s.compareOverlayOpen);
  const tripSegments = useSpatialStore((s) => s.tripSegments);

  const rawShortlistIds = useGestureStore((s) => s.shortlistByTrip[activeTripId]);
  const guideHighlightedIds = useGovernanceUiStore((s) => s.guideHighlightedIds);
  const viewMode = useTripRegistryStore((s) => s.viewMode);
  const routeMapMode = useTripRegistryStore((s) => s.routeMapMode);
  const advisorSubMode = useLayer6Store((s) => s.advisorSubMode);
  const registryRevision = useTripRegistryStore((s) => s.registryRevision);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);
  const l5Ctx = useLayer5Store((s) => s.contexts[activeTripId]);

  void registryRevision;
  const runtime = getActiveRuntime();
  const peers = runtime.presence.listPeers();

  const shortlistSet = useMemo(() => new Set(rawShortlistIds ?? []), [rawShortlistIds]);
  const guideSet = useMemo(() => new Set(guideHighlightedIds), [guideHighlightedIds]);
  const disruptedIds = useMemo(() => {
    const set = new Set<string>();
    if (viewMode === 'on_trip' && l5Ctx?.activeDisruption) {
      const rippleSegIds = new Set(l5Ctx.activeDisruption.rippleChain.map((step) => step.segmentId));
      for (const seg of tripSegments) {
        if (rippleSegIds.has(seg.id)) set.add(seg.itemId);
      }
    }
    return set;
  }, [l5Ctx?.activeDisruption, tripSegments, viewMode]);

  const worldW = Math.max(1, layout.worldWidth);
  const worldH = Math.max(1, layout.worldHeight);
  const scaleX = MINIMAP_WIDTH / worldW;
  const scaleY = MINIMAP_HEIGHT / worldH;

  const vpBox = useMemo(
    () => computeMinimapViewportBox({ camera, viewport, worldWidth: worldW, worldHeight: worldH }),
    [camera, viewport, worldW, worldH],
  );

  const flatRects = useMemo(() => {
    const out: LayoutRect[] = [];
    for (const tile of layout.tiles) {
      for (const r of tile.items) out.push(r);
    }
    return out;
  }, [layout.tiles]);

  const isFullCanvasReplaced =
    routeMapMode || (viewMode === 'advisor_pro' && advisorSubMode === 'mission_control');

  if (!minimapOpen || focusedItemId || compareOverlayOpen || isFullCanvasReplaced) return null;

  const targetFromEvent = (e: React.PointerEvent<SVGSVGElement>): CameraState => {
    const bounds = e.currentTarget.getBoundingClientRect();
    const normX = (e.clientX - bounds.left) / Math.max(1, bounds.width);
    const normY = (e.clientY - bounds.top) / Math.max(1, bounds.height);
    return computeMinimapCameraTarget({
      normX,
      normY,
      camera,
      viewport,
      worldWidth: worldW,
      worldHeight: worldH,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    commandBus.signalHumanInterrupt();
    draggingRef.current = { active: true, moved: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    onGlideToWorld(targetFromEvent(e));
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current.active) return;
    e.stopPropagation();
    draggingRef.current.moved = true;
    commandBus.signalHumanInterrupt();
    onImmediatePanToWorld(targetFromEvent(e));
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current.active) return;
    e.stopPropagation();
    draggingRef.current = { active: false, moved: false };
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };

  return (
    <aside
      data-testid="spatial-minimap"
      data-trip-id={activeTripId}
      data-scroll-isolated="true"
      className={`pointer-events-auto fixed top-14 z-[28] oasis-glass rounded-2xl p-2.5 space-y-1.5 transition-[right] duration-200 ${
        tripDockOpen ? 'right-[340px]' : 'right-3'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[9.5px] font-semibold uppercase tracking-wider text-zinc-300">
          MiniMap · {layout.totalItems}
        </span>
        <button
          type="button"
          aria-label="Collapse minimap"
          onClick={() => setMinimapOpen(false)}
          className="rounded-md p-0.5 text-zinc-400 hover:bg-white/10 hover:text-zinc-100 cursor-pointer"
        >
          <X className="h-3 w-3" />
        </button>
      </div>

      <svg
        data-testid="spatial-minimap-svg"
        width={MINIMAP_WIDTH}
        height={MINIMAP_HEIGHT}
        viewBox={`0 0 ${MINIMAP_WIDTH} ${MINIMAP_HEIGHT}`}
        aria-label="Spatial density minimap"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="block rounded-lg bg-zinc-950/90 border border-white/10 cursor-crosshair touch-none select-none"
      >
        {/* Macro chunk boundary grid */}
        {layout.tiles.map((tile) => (
          <rect
            key={`chunk-${tile.key}`}
            x={tile.originX * scaleX}
            y={tile.originY * scaleY}
            width={tile.width * scaleX}
            height={tile.height * scaleY}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={0.75}
          />
        ))}

        {/* Proportional V2 Treemap Tile Rectangles */}
        {flatRects.map((rect) => {
          const w = Math.max(1.4, rect.width * scaleX - 0.6);
          const h = Math.max(1.4, rect.height * scaleY - 0.6);
          return (
            <rect
              key={`mt-${rect.id}`}
              data-minimap-tile={rect.id}
              x={rect.x * scaleX + 0.3}
              y={rect.y * scaleY + 0.3}
              width={w}
              height={h}
              rx={0.9}
              fill={getMinimapTileFill({
                rect,
                isShortlisted: shortlistSet.has(rect.id),
                isDisrupted: disruptedIds.has(rect.id),
                isGuided: guideSet.has(rect.id),
              })}
            />
          );
        })}

        {/* Collaborator Viewport Ghost Rectangles */}
        {peers.map((peer) =>
          peer.viewportBounds ? (
            <rect
              key={`ghost-${peer.peerId}`}
              data-minimap-peer={peer.peerId}
              x={Math.max(0, peer.viewportBounds.x * scaleX)}
              y={Math.max(0, peer.viewportBounds.y * scaleY)}
              width={Math.max(8, Math.min(MINIMAP_WIDTH, peer.viewportBounds.width * scaleX))}
              height={Math.max(6, Math.min(MINIMAP_HEIGHT, peer.viewportBounds.height * scaleY))}
              rx={1.5}
              fill="none"
              stroke={peer.avatarColor}
              strokeWidth={1.25}
              strokeDasharray="3 2"
            />
          ) : null,
        )}

        {/* Active User Viewport Box */}
        <rect
          data-testid="minimap-viewport-rect"
          x={vpBox.x}
          y={vpBox.y}
          width={vpBox.width}
          height={vpBox.height}
          rx={2}
          fill="rgba(245,158,11,0.16)"
          stroke="#F59E0B"
          strokeWidth={1.5}
        />
      </svg>

      <div className="flex items-center justify-between text-[8.5px] font-mono-tabular text-zinc-400">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-zinc-300/70" />
          Core
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-sky-400/80" />
          Edge
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
          ★
        </span>
        <span>
          {peers.length > 0 ? `${peers.length} peers · ` : ''}
          {Math.round(camera.scale * 100)}%
        </span>
      </div>
    </aside>
  );
});
