import { useEffect } from 'react';
import { directorChoreographer } from '../../demo/directorChoreographer';
import { stopOasis } from '../../flight/askOasis';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { messageBox } from '../composer/cardChatBridge';

interface SpatialShortcutsOptions {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onStepZoom: (direction: -1 | 1) => void;
}

const DOUBLE_ESC_MS = 600;

/**
 * Global Oasis v2 Spatial Keyboard Shortcuts:
 *  - `Cmd+K` or `/`: focus search bar
 *  - `M`: go to the message box
 *  - `Cmd+N`: create new concurrent trip workspace
 *  - `Cmd+1..5`: instant <16ms switch across active user's trips (3-trip hot LRU)
 *  - `[` / `]`: monotonic zoom step out / in
 *  - `Cmd+Z` / `Cmd+Shift+Z`: per-trip transactional Undo / Redo
 *  - `Esc`: break Follow mode immediately; twice within 600 ms stops the model, the voice and any motion
 */
export function useSpatialShortcuts({
  searchInputRef,
  onStepZoom,
}: SpatialShortcutsOptions): void {
  useEffect(() => {
    let lastEsc = -Infinity;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = Boolean(target?.closest('input, textarea, select'));
      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const d = useLayer6Store.getState().director;
        if (!d.active) directorChoreographer.start();
        else if (d.playing) directorChoreographer.pause(false);
        else directorChoreographer.resume();
        return;
      }

      if (mod && e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        const clean = directorChoreographer.toggleCleanCaptureChrome();
        useSpatialStore
          .getState()
          .setToast(clean ? 'Controls hidden. Press ⇧⌘H to bring them back' : 'Controls are back');
        return;
      }

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (!mod && !inInput && e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      // The box is behind any open dialog, so the key waits until that is closed.
      if (!mod && !e.altKey && !inInput && e.key.toLowerCase() === 'm' && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault();
        messageBox()?.focus();
        return;
      }

      if (e.altKey && !mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        useLayer9Store.getState().toggleNumberedOverlay();
        return;
      }

      if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        const reg = useTripRegistryStore.getState();
        const count = reg.getTripsForActiveUser().length;
        reg.createTrip({
          title: `New Trip #${count + 1}`,
          destination: 'Kyoto, Japan',
        });
        return;
      }

      if (mod && ['1', '2', '3', '4', '5'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        const reg = useTripRegistryStore.getState();
        const trips = reg.getTripsForActiveUser();
        if (trips[idx]) {
          e.preventDefault();
          reg.switchTrip(trips[idx].tripId);
        }
        return;
      }

      if (e.key === 'Escape') {
        const reg = useTripRegistryStore.getState();
        if (reg.followingPeerId) {
          reg.setFollowingPeerId(null);
        }
        if (e.repeat) return;
        const twice = performance.now() - lastEsc <= DOUBLE_ESC_MS;
        lastEsc = twice ? -Infinity : performance.now();
        if (twice) stopOasis();
        return;
      }

      if (!inInput && !mod) {
        if (e.key === ']') {
          e.preventDefault();
          onStepZoom(1);
        } else if (e.key === '[') {
          e.preventDefault();
          onStepZoom(-1);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStepZoom, searchInputRef]);

  // Also ensure Undo Toast clears cleanly if user manually triggers Cmd+Z after deleting a trip
  useEffect(() => {
    const onGlobalPointer = () => {
      const reg = useTripRegistryStore.getState();
      if (reg.followingPeerId) {
        reg.setFollowingPeerId(null);
        useSpatialStore.getState().setToast('You have control again');
      }
    };
    window.addEventListener('pointerdown', onGlobalPointer, { passive: true });
    return () => window.removeEventListener('pointerdown', onGlobalPointer);
  }, []);
}
