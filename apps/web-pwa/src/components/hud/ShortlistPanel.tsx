import React, { useMemo } from 'react';
import { ArrowLeftRight, Eye, Filter, Pin } from 'lucide-react';
import { cameraReturnStack, VERTICAL_LABELS } from '@oasis/shared';
import { useGestureStore } from '../../state/useGestureStore';
import { useSpatialStore } from '../../state/useSpatialStore';
import { runViewTransition } from '../canvas/viewTransitions';
import { PhotoRow } from './PhotoRow';

/** Cards you've put a heart on: open, compare, add to the trip, or show only these. */
export const ShortlistPanel = React.memo(function ShortlistPanel() {
  const removeFromShortlist = useGestureStore((s) => s.removeFromShortlist);
  const toggleShortlistFilter = useGestureStore((s) => s.toggleShortlistFilter);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const items = useSpatialStore((s) => s.items);
  const pinTripSegment = useSpatialStore((s) => s.pinTripSegment);
  const openCompareOverlay = useSpatialStore((s) => s.openCompareOverlay);
  const setFocusedItem = useSpatialStore((s) => s.setFocusedItem);
  const setSidePanel = useSpatialStore((s) => s.setSidePanel);

  const rawShortlist = useGestureStore((s) => s.shortlistByTrip[activeTripId]);
  const filterOnly = useGestureStore((s) => s.shortlistFilterOnlyByTrip[activeTripId] ?? false);

  const shortlistedItems = useMemo(() => {
    const ids = rawShortlist ?? [];
    if (ids.length === 0) return [];
    const byId = new Map(items.map((it) => [it.id, it]));
    return ids.map((id) => byId.get(id)).filter((it): it is NonNullable<typeof it> => Boolean(it));
  }, [items, rawShortlist]);

  const pushCurrentCamera = (sourceItemId: string | null) => {
    const sp = useSpatialStore.getState();
    cameraReturnStack.pushOnEntry(
      sp.activeTripId,
      {
        x: sp.camera.x,
        y: sp.camera.y,
        scale: sp.camera.scale,
        committedScale: sp.committedScale,
        lodStage: sp.lodStage,
        sourceItemId,
        capturedAt: Date.now(),
      },
      Boolean(sp.focusedItemId || sp.compareOverlayOpen),
    );
  };

  const handleCompareShortlisted = () => {
    if (shortlistedItems.length < 2) return;
    const ids = shortlistedItems.slice(0, 3).map((i) => i.id);
    pushCurrentCamera(ids[0]);
    setSidePanel(null);
    runViewTransition(() => openCompareOverlay(ids));
  };

  return (
    <div data-testid="shortlist-drawer" className="flex min-h-0 flex-1 flex-col">
      {(shortlistedItems.length > 0 || filterOnly) && (
        <div className="grid grid-cols-2 gap-2 p-4 pb-0">
          <button
            type="button"
            data-testid="shortlist-filter-toggle"
            aria-pressed={filterOnly}
            onClick={() => toggleShortlistFilter(activeTripId)}
            className={`btn-glass inline-flex h-9 items-center justify-center gap-1.5 text-[13px] cursor-pointer ${filterOnly ? 'border-white/80! bg-white/30!' : ''}`}
          >
            <Filter className="h-3.5 w-3.5" />
            {filterOnly ? 'Showing only these' : 'Show only these'}
          </button>
          <button
            type="button"
            data-testid="shortlist-compare-btn"
            disabled={shortlistedItems.length < 2}
            onClick={handleCompareShortlisted}
            className="btn-glass inline-flex h-9 items-center justify-center gap-1.5 text-[13px] cursor-pointer"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Compare{shortlistedItems.length > 1 ? ` ${Math.min(3, shortlistedItems.length)}` : ''}
          </button>
        </div>
      )}

      {shortlistedItems.length === 0 ? (
        <p className="m-4 rounded-2xl border border-line bg-surface p-4 text-[13px] text-ink-soft">
          Nothing here yet. Tap the heart on any card to keep it for later.
        </p>
      ) : (
        <ul className="oasis-scroll min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
          {shortlistedItems.map((item) => (
            <PhotoRow
              key={item.id}
              testId={`shortlist-item-${item.id}`}
              item={item}
              title={item.title}
              detail={`${VERTICAL_LABELS[item.vertical]} · ${item.location}`}
              price={item.effectiveCost}
              onRemove={() => removeFromShortlist(item.id)}
              removeLabel={`Remove ${item.title} from shortlist`}
            >
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    pushCurrentCamera(item.id);
                    setSidePanel(null);
                    runViewTransition(() => setFocusedItem(item.id, 3));
                  }}
                  className="btn-glass inline-flex h-8 items-center justify-center gap-1.5 text-[13px] cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" /> Open
                </button>
                <button
                  type="button"
                  onClick={() => pinTripSegment(item)}
                  className="btn-glass inline-flex h-8 items-center justify-center gap-1.5 text-[13px] cursor-pointer"
                >
                  <Pin className="h-3.5 w-3.5" /> Add to trip
                </button>
              </div>
            </PhotoRow>
          ))}
        </ul>
      )}
    </div>
  );
});
