import React, { useEffect, useState } from 'react';
import { LayoutGrid, Map as MapIcon, Search } from 'lucide-react';
import type { ViewMode } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useSpatialStore } from '../../state/useSpatialStore';
import { runViewTransition } from '../canvas/viewTransitions';
import { HUD_BUTTON, HUD_BUTTON_IDLE, HUD_LABEL } from './HudMenu';
import { HudFiltersMenu } from './HudFiltersMenu';

interface HudModePodProps {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

const MODES: ReadonlyArray<{ id: ViewMode; label: string }> = [
  { id: 'planning', label: 'Plan' },
  { id: 'on_trip', label: 'On trip' },
  { id: 'advisor_pro', label: 'Advisor' },
  { id: 'memories', label: 'Memories' },
];

/** Waits for a pause in typing, so one search is one layout and one undo step. */
const SEARCH_PAUSE_MS = 180;

/** Centre of the header: which part of the trip you're in, search, filters, Mosaic or map. */
export const HudModePod = React.memo(function HudModePod({ searchInputRef }: HudModePodProps) {
  const query = useSpatialStore((s) => s.filters.query);
  const updateFilters = useSpatialStore((s) => s.updateFilters);
  const viewMode = useTripRegistryStore((s) => s.viewMode);
  const setViewMode = useTripRegistryStore((s) => s.setViewMode);
  const routeMapMode = useTripRegistryStore((s) => s.routeMapMode);
  const toggleRouteMapMode = useTripRegistryStore((s) => s.toggleRouteMapMode);

  const [draft, setDraft] = useState(query);
  useEffect(() => setDraft(query), [query]);
  useEffect(() => {
    if (draft === query) return;
    const t = window.setTimeout(() => updateFilters({ query: draft }), SEARCH_PAUSE_MS);
    return () => window.clearTimeout(t);
  }, [draft, query, updateFilters]);

  const switchMode = (id: ViewMode) => runViewTransition(() => setViewMode(id));

  return (
    <div className="order-3 flex w-full min-w-0 items-center gap-1.5 xl:order-2 xl:w-auto xl:flex-1">
      <nav aria-label="Trip stage" className="hidden shrink-0 gap-0.5 rounded-full bg-sunk p-0.5 sm:flex">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={viewMode === m.id}
            onClick={() => switchMode(m.id)}
            className={`h-8 rounded-full px-3 text-[13px] font-semibold cursor-pointer transition-colors ${
              viewMode === m.id ? 'bg-on text-on-ink' : 'text-ink-soft hover:text-ink'
            }`}
          >
            {m.label}
          </button>
        ))}
      </nav>
      <select
        aria-label="Trip stage"
        value={viewMode}
        onChange={(e) => switchMode(e.target.value as ViewMode)}
        className="h-9 shrink-0 rounded-full bg-on px-3 text-[13px] font-semibold text-on-ink sm:hidden"
      >
        {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select>

      <label className="flex h-9 min-w-24 flex-1 items-center gap-2 rounded-full border border-line-strong bg-surface px-3 focus-within:border-ink">
        <Search className="h-4 w-4 shrink-0 text-muted" />
        <input
          ref={searchInputRef}
          type="search"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Search a place, hotel or activity"
          aria-label="Search places, hotels and activities"
          className="w-full min-w-0 text-ellipsis bg-transparent text-[14px] text-ink outline-none placeholder:text-muted"
        />
        <kbd aria-hidden="true" className="hidden shrink-0 rounded-md bg-sunk px-1.5 font-sans text-[12px] text-muted 2xl:inline">⌘K</kbd>
      </label>

      <HudFiltersMenu />

      <button
        type="button"
        data-testid="toggle-map-btn"
        onClick={() => runViewTransition(() => toggleRouteMapMode())}
        className={`${HUD_BUTTON} ${HUD_BUTTON_IDLE}`}
      >
        {routeMapMode ? <LayoutGrid className="h-4 w-4" /> : <MapIcon className="h-4 w-4" />}
        <span className={HUD_LABEL}>{routeMapMode ? 'Mosaic' : 'Map'}</span>
      </button>
    </div>
  );
});
