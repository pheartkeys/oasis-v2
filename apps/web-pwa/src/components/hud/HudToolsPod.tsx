import React from 'react';
import { ArrowLeftRight, Heart, LogIn, Luggage, Redo2, Undo2, UserRound, WifiOff } from 'lucide-react';
import { cameraReturnStack, commandBus } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';
import { useGestureStore } from '../../state/useGestureStore';
import { useSpatialStore } from '../../state/useSpatialStore';
import { HUD_BUTTON, HUD_BUTTON_IDLE, HUD_BUTTON_ON, HUD_LABEL } from './HudMenu';

function openCompare(ids: string[]): void {
  const sp = useSpatialStore.getState();
  if (ids.length < 2) {
    sp.setToast('Pick one more card to compare');
    return;
  }
  cameraReturnStack.pushOnEntry(
    sp.activeTripId,
    {
      x: sp.camera.x, y: sp.camera.y, scale: sp.camera.scale, committedScale: sp.committedScale,
      lodStage: sp.lodStage, sourceItemId: ids[0] ?? null, capturedAt: Date.now(),
    },
    Boolean(sp.focusedItemId || sp.compareOverlayOpen),
  );
  sp.openCompareOverlay(ids);
}

/** Right of the header: undo, the side panel with everything you've saved, account. */
export const HudToolsPod = React.memo(function HudToolsPod() {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const historyRevision = useSpatialStore((s) => s.historyRevision);
  const undoActiveTrip = useSpatialStore((s) => s.undoActiveTrip);
  const redoActiveTrip = useSpatialStore((s) => s.redoActiveTrip);
  const compareTrayIds = useSpatialStore((s) => s.compareTrayIds);
  const tripCount = useSpatialStore((s) => s.tripSegments.length);
  const sidePanel = useSpatialStore((s) => s.sidePanel);
  const setSidePanel = useSpatialStore((s) => s.setSidePanel);
  const shortlistCount = useGestureStore((s) => s.shortlistByTrip[activeTripId]?.length ?? 0);
  const comparePillFlash = useGestureStore((s) => s.comparePillFlash);
  const offline = useTripRegistryStore((s) => s.offlineSimMode);
  const currentUser = useAuthVaultStore((s) => s.currentUser);
  const setAuthModalOpen = useAuthVaultStore((s) => s.setAuthModalOpen);

  void historyRevision;
  const history = commandBus.getTripHistorySnapshot(activeTripId);
  const iconButton = `${HUD_BUTTON} ${HUD_BUTTON_IDLE} w-9 px-0 disabled:opacity-35 disabled:cursor-not-allowed`;

  return (
    <div className="order-2 ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5 xl:order-3 xl:ml-0">
      <div className="flex gap-0.5">
        <button
          type="button"
          onClick={undoActiveTrip}
          disabled={history.undoCount === 0}
          aria-label="Undo (Cmd+Z)"
          title={history.lastUndoLabel ? `Undo: ${history.lastUndoLabel}` : 'Undo (⌘Z)'}
          className={`${iconButton} max-sm:disabled:hidden`}
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={redoActiveTrip}
          disabled={history.redoCount === 0}
          aria-label="Redo (Cmd+Shift+Z)"
          title={history.lastRedoLabel ? `Redo: ${history.lastRedoLabel}` : 'Redo (⇧⌘Z)'}
          className={`${iconButton} max-sm:hidden`}
        >
          <Redo2 className="h-4 w-4" />
        </button>
      </div>

      {compareTrayIds.length > 0 && (
        <button
          type="button"
          data-testid="hud-compare-pill"
          onClick={() => openCompare(compareTrayIds)}
          title={compareTrayIds.length < 2 ? 'Pick one more card to compare' : 'Compare side by side'}
          className={`${HUD_BUTTON} border-sky-600 ${compareTrayIds.length >= 2 ? 'bg-sky-300 text-ink' : 'bg-sky-50 text-ink'} ${
            comparePillFlash ? 'ring-2 ring-coral' : ''
          }`}
        >
          <ArrowLeftRight className="h-4 w-4" />
          <span><span className="max-2xl:sr-only">Compare </span>({compareTrayIds.length})</span>
        </button>
      )}

      <button
        type="button"
        data-testid="hud-trip-btn"
        onClick={() => setSidePanel(sidePanel ? null : 'trip')}
        aria-expanded={sidePanel !== null}
        title={offline ? 'Your trip, shortlist and tools (working offline)' : 'Your trip, shortlist and tools'}
        className={`${HUD_BUTTON} ${sidePanel ? HUD_BUTTON_ON : HUD_BUTTON_IDLE}`}
      >
        {offline ? <WifiOff className="h-4 w-4" /> : <Luggage className="h-4 w-4" />}
        <span className={HUD_LABEL}>My trip</span>
        <span className="font-mono-tabular">{tripCount}<span className="sr-only"> in this trip</span></span>
        <span data-testid="hud-shortlist-pill" className="font-mono-tabular inline-flex items-center gap-1 border-l border-current/25 pl-2">
          <Heart className={`h-3.5 w-3.5 ${shortlistCount > 0 ? 'fill-coral text-coral' : ''}`} />
          <span className="sr-only">Shortlist </span>{shortlistCount}
        </span>
      </button>

      <button
        type="button"
        data-testid="open-auth-modal-btn"
        onClick={() => setAuthModalOpen(true, 'signin')}
        title={currentUser ? `Signed in as ${currentUser.email}` : 'Sign in or create an account'}
        className={`${HUD_BUTTON} ${currentUser ? HUD_BUTTON_IDLE : 'border-transparent bg-on text-on-ink hover:bg-ink-soft'}`}
      >
        {currentUser ? <UserRound className="h-4 w-4" /> : <LogIn className="h-4 w-4 sm:hidden" />}
        <span className={`${HUD_LABEL} max-w-[80px] truncate`}>{currentUser ? currentUser.displayName.split(' ')[0] : 'Sign in'}</span>
      </button>
    </div>
  );
});
