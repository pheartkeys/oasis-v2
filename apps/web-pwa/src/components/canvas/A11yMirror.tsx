import React, { useMemo, useRef } from 'react';
import {
  findNextTileBy2DRaycast,
  resolveCardLodStage,
  type ArrowDirection,
  type LayoutRect,
  type MosaicItem,
} from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { reasonToShow } from '../../state/attentionSignals';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';

export interface A11yMirrorEntry {
  rect: LayoutRect;
  item: MosaicItem;
}

export interface A11yMirrorProps {
  entries?: readonly A11yMirrorEntry[];
  rects?: readonly LayoutRect[];
  items?: readonly MosaicItem[];
}

const ARROW_KEYS = new Set<string>(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const OVERSCAN_PX = 280;

/**
 * Synchronized Screen-Reader & OS-Agent (`sr-only` focusable `role="grid"`) DOM Mirror
 * backed by `findNextTileBy2DRaycast` 2D geometric spatial navigation.
 */
export const A11yMirror = React.memo(function A11yMirror({
  entries: propEntries,
  rects: propRects,
  items: propItems,
}: A11yMirrorProps = {}) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const cellRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const layout = useSpatialStore((s) => s.layout);
  const storeItems = useSpatialStore((s) => s.items);
  const camera = useSpatialStore((s) => s.camera);
  const committedScale = useSpatialStore((s) => s.committedScale);
  const maxGridScale = useSpatialStore((s) => s.maxGridScale);
  const lodStage = useSpatialStore((s) => s.lodStage);
  const viewport = useSpatialStore((s) => s.viewport);
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const setFocusedItem = useSpatialStore((s) => s.setFocusedItem);

  const registryRevision = useTripRegistryStore((s) => s.registryRevision);
  const threadRevision = useGovernanceUiStore((s) => s.threadRevision);
  const activeDisruption = useLayer5Store((s) => s.contexts[activeTripId]?.activeDisruption ?? null);
  const badgesShown = useLayer5Store((s) => s.voiceBarOpen);
  const numbered = useLayer9Store((s) => (badgesShown || s.numberedOverlayOpen ? s.numberedTargets : null));

  const visibleEntries = useMemo<A11yMirrorEntry[]>(() => {
    if (propEntries) return [...propEntries];
    const byId = new Map((propItems ?? storeItems).map((it) => [it.id, it]));
    if (propRects) {
      return propRects
        .map((rect) => (byId.has(rect.id) ? { rect, item: byId.get(rect.id)! } : null))
        .filter((e): e is A11yMirrorEntry => e !== null);
    }

    const s = Math.max(0.1, camera.scale);
    const minX = (-camera.x - OVERSCAN_PX) / s, maxX = (viewport.width - camera.x + OVERSCAN_PX) / s;
    const minY = (-camera.y - OVERSCAN_PX) / s, maxY = (viewport.height - camera.y + OVERSCAN_PX) / s;

    const out: A11yMirrorEntry[] = [];
    for (const tile of layout.tiles) {
      if (tile.originX + tile.width < minX || tile.originX > maxX || tile.originY + tile.height < minY || tile.originY > maxY) continue;
      for (const rect of tile.items) {
        if (rect.x + rect.width < minX || rect.x > maxX || rect.y + rect.height < minY || rect.y > maxY) continue;
        const item = byId.get(rect.id);
        if (item) out.push({ rect, item });
      }
    }
    return out;
  }, [camera.scale, camera.x, camera.y, layout.tiles, propEntries, propItems, propRects, storeItems, viewport.height, viewport.width]);

  const rects = useMemo(() => visibleEntries.map((e) => e.rect), [visibleEntries]);
  // The card that matters most is read first, as it is the one people see first.
  const readingOrder = useMemo(
    () => [...visibleEntries].sort((a, b) => Number(b.rect.attention?.lead ?? false) - Number(a.rect.attention?.lead ?? false)),
    [visibleEntries],
  );
  const roomSnap = useMemo(() => {
    void registryRevision;
    void threadRevision;
    return useTripRegistryStore.getState().getActiveRuntime().multiDoc.getPublicSnapshot();
  }, [activeTripId, registryRevision, threadRevision]);

  const atGridCap = camera.scale >= maxGridScale * 0.92;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentId: string) => {
    if (ARROW_KEYS.has(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      const nextId = findNextTileBy2DRaycast(rects, currentId, e.key as ArrowDirection);
      if (!nextId) return;
      const target = cellRefs.current.get(nextId)
        ?? gridRef.current?.querySelector<HTMLElement>(`[data-a11y-item-id="${nextId.replace(/"/g, '\\"')}"]`);
      target?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      setFocusedItem(currentId, 3);
    }
  };

  return (
    <div ref={gridRef} role="grid" aria-label="Oasis Spatial Travel Mosaic Accessibility Mirror" data-testid="a11y-mirror-grid" className="sr-only">
      <div role="row">
        {readingOrder.map(({ rect, item }) => {
          const cardLod = resolveCardLodStage({ cameraStage: lodStage, scale: committedScale, rectWidth: rect.width, rectHeight: rect.height, atGridCap });
          const voteRec = roomSnap.votes[item.id];
          const upvotes = voteRec?.upvotes.length ?? 0, vetoes = voteRec?.vetoes.length ?? 0;
          const poll = roomSnap.polls[item.id];
          const pollCount = poll ? 1 : 0;
          const pollVotes = poll ? poll.options.reduce((acc, o) => acc + o.voterIds.length, 0) : 0;
          const qrCode = item.specs.qrPassCode || `OAS-PASS-${item.id.toUpperCase()}`;
          const audibleStatus = !activeDisruption
            ? 'Audible nominal'
            : activeDisruption.audibleB.replacementItem?.id === item.id
              ? `Audible B pivot candidate (${activeDisruption.headline})`
              : activeDisruption.criticalAlertPill.itemId === item.id
                ? `Audible disrupted (${activeDisruption.headline})`
                : `Crisis triage active (${activeDisruption.kind.replace('_', ' ')})`;

          const number = numbered?.find((t) => t.id === item.id)?.index;

          const ariaLabel = [
            item.title,
            number && `Number ${number}`,
            rect.attention?.lead && 'Matters most right now',
            reasonToShow(rect.attention),
            `Stage ${cardLod}`,
            `Effective $${item.effectiveCost.toLocaleString()} / Retail $${item.price.toLocaleString()}`,
            `Role ${rect.portfolioRole.replace(/_/g, ' ')}`,
            `Votes +${upvotes} / -${vetoes}`,
            `Polls ${pollCount}${pollCount > 0 ? ` (${pollVotes} responses)` : ''}`,
            `QR Pass ${qrCode}`,
            audibleStatus,
          ].filter(Boolean).join(' · ');

          return (
            <button
              key={item.id}
              ref={(el) => { if (el) cellRefs.current.set(item.id, el); else cellRefs.current.delete(item.id); }}
              type="button"
              role="gridcell"
              data-a11y-item-id={item.id}
              aria-label={ariaLabel}
              onKeyDown={(e) => handleKeyDown(e, item.id)}
              onClick={() => setFocusedItem(item.id, 3)}
            >
              {ariaLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
});
