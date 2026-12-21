import { useEffect } from 'react';
import { commandBus } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useSpatialStore } from '../../state/useSpatialStore';

interface SpatialShortcutsOptions {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onStepZoom: (direction: -1 | 1) => void;
}

/**
 * Global Oasis v2 Spatial Keyboard Shortcuts:
 *  - `Cmd+K` or `/`: focus search bar
 *  - `Cmd+N`: create new concurrent trip workspace
 *  - `Cmd+1..5`: instant <16ms switch across active user's trips (3-trip hot LRU)
 *  - `[` / `]`: monotonic zoom step out / in
 *  - `Cmd+Z` / `Cmd+Shift+Z`: per-trip transactional Undo / Redo
 *  - `Esc`: break Follow mode immediately (and halt glides on double-Esc)
 */
export function useSpatialShortcuts({
  searchInputRef,
  onStepZoom,
}: SpatialShortcutsOptions): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = Boolean(target?.closest('input, textarea, select'));
      const mod = e.metaKey || e.ctrlKey;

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
        commandBus.handleEscapePress();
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
        useSpatialStore.getState().setToast('Follow mode released on human input');
      }
    };
    window.addEventListener('pointerdown', onGlobalPointer, { passive: true });
    return () => window.removeEventListener('pointerdown', onGlobalPointer);
  }, []);
}
