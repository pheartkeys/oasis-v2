import React from 'react';
import { Map as MapIcon, Redo2, Search, Undo2 } from 'lucide-react';
import {
  AXIS_META,
  commandBus,
  type AxisKey,
  type ViewMode,
} from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { runViewTransition } from '../canvas/viewTransitions';
import {
  applyUnifiedAxisSelection,
  resolveEffectiveXAxis,
  UNIFIED_AXIS_GROUPS,
} from './axisRulerMath';

interface HudAxisModePodProps {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

const LIFECYCLE_MODES: ReadonlyArray<{ id: ViewMode; label: string }> = [
  { id: 'planning', label: 'Plan' },
  { id: 'on_trip', label: 'On-Trip' },
  { id: 'advisor_pro', label: 'Pro' },
  { id: 'memories', label: 'Mem' },
];

/**
 * Top-Center HUD Pod:
 * Lifecycle Mode (Planning · On-Trip · Pro Console), X/Y Axis & Effective Cost pill,
 * Partner Scope pill, Mosaic <-> Route Map toggle, quick search, and Undo/Redo.
 */
export const HudAxisModePod = React.memo(function HudAxisModePod({
  searchInputRef,
}: HudAxisModePodProps) {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const xAxis = useSpatialStore((s) => s.xAxis);
  const yAxis = useSpatialStore((s) => s.yAxis);
  const effectiveCostMode = useSpatialStore((s) => s.effectiveCostMode);
  const filters = useSpatialStore((s) => s.filters);
  const historyRevision = useSpatialStore((s) => s.historyRevision);
  const updateFilters = useSpatialStore((s) => s.updateFilters);
  const undoActiveTrip = useSpatialStore((s) => s.undoActiveTrip);
  const redoActiveTrip = useSpatialStore((s) => s.redoActiveTrip);
  const resolvedX = resolveEffectiveXAxis(xAxis, effectiveCostMode);

  const viewMode = useTripRegistryStore((s) => s.viewMode);
  const routeMapMode = useTripRegistryStore((s) => s.routeMapMode);
  const partnerScope = useTripRegistryStore((s) => s.partnerScope);
  const setViewMode = useTripRegistryStore((s) => s.setViewMode);
  const toggleRouteMapMode = useTripRegistryStore((s) => s.toggleRouteMapMode);
  const togglePartnerScope = useTripRegistryStore((s) => s.togglePartnerScope);
  const advisorSubMode = useLayer6Store((s) => s.advisorSubMode);
  const setAdvisorSubMode = useLayer6Store((s) => s.setAdvisorSubMode);
  const clientFrontstagePreview = useLayer6Store((s) => s.clientFrontstagePreview);
  const setClientFrontstagePreview = useLayer6Store((s) => s.setClientFrontstagePreview);

  void historyRevision;
  const history = commandBus.getTripHistorySnapshot(activeTripId);

  return (
    <div className="pointer-events-auto oasis-glass rounded-2xl px-2 py-1 flex items-center gap-1.5 text-[10.5px] shrink-0">
      {/* Lifecycle Mode Segmented Control */}
      <div className="flex items-center gap-0.5 rounded-full bg-[#090A0F]/80 p-0.5 border border-white/12 whitespace-nowrap">
        {LIFECYCLE_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => runViewTransition(() => setViewMode(m.id))}
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium transition cursor-pointer ${
              viewMode === m.id
                ? 'bg-amber-400 text-[#090A0F] font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {viewMode === 'advisor_pro' && (
        <div className="flex items-center gap-1 whitespace-nowrap">
          <button
            type="button"
            onClick={() =>
              runViewTransition(() =>
                setAdvisorSubMode(advisorSubMode === 'mission_control' ? 'closing_room' : 'mission_control'),
              )
            }
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border cursor-pointer ${
              advisorSubMode === 'mission_control'
                ? 'bg-rose-500/25 text-rose-200 border-rose-400/50'
                : 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/45'
            }`}
          >
            {advisorSubMode === 'mission_control' ? 'Mission (14)' : 'Closing'}
          </button>
          <button
            type="button"
            onClick={() => setClientFrontstagePreview(!clientFrontstagePreview)}
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border cursor-pointer ${
              clientFrontstagePreview
                ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/50'
                : 'bg-white/[0.06] text-zinc-200 border-white/15'
            }`}
          >
            {clientFrontstagePreview ? 'Client View' : 'Backstage'}
          </button>
        </div>
      )}

      {/* Quick Filter (Cmd+K / /) */}
      <label className="hidden 2xl:flex items-center gap-1 rounded-xl bg-[#090A0F]/80 border border-white/12 px-2 py-0.5">
        <Search className="h-3 w-3 text-zinc-400" />
        <input
          ref={searchInputRef}
          type="text"
          value={filters.query}
          onChange={(e) => updateFilters({ query: e.target.value })}
          placeholder="Search (⌘K)"
          aria-label="Filter spatial catalog"
          className="w-24 bg-transparent text-[10.5px] text-white placeholder:text-zinc-500 outline-none"
        />
      </label>

      {/* X / Y Axis Selectors + Effective Cost */}
      <div className="flex items-center gap-1">
        <select
          data-testid="hud-x-axis-select"
          aria-label="X Axis"
          value={resolvedX}
          onChange={(e) => applyUnifiedAxisSelection({ xAxis: e.target.value as AxisKey })}
          className="max-w-[82px] rounded-lg bg-[#090A0F] border border-white/12 px-1 py-0.5 text-[10px] text-white outline-none"
        >
          {UNIFIED_AXIS_GROUPS.map((group) => (
            <optgroup key={group.id} label={group.label}>
              {group.keys.map((k) => (
                <option key={k} value={k}>
                  X: {AXIS_META[k].shortLabel}
                </option>
              ))}
            </optgroup>
          ))}
        </select>

        <select
          data-testid="hud-y-axis-select"
          aria-label="Y Axis"
          value={yAxis}
          onChange={(e) => applyUnifiedAxisSelection({ yAxis: e.target.value as AxisKey })}
          className="max-w-[82px] rounded-lg bg-[#090A0F] border border-white/12 px-1 py-0.5 text-[10px] text-white outline-none"
        >
          {UNIFIED_AXIS_GROUPS.map((group) => (
            <optgroup key={group.id} label={group.label}>
              {group.keys.map((k) => (
                <option key={k} value={k}>
                  Y: {AXIS_META[k].shortLabel}
                </option>
              ))}
            </optgroup>
          ))}
        </select>

        <button
          type="button"
          data-testid="hud-effective-cost-toggle"
          onClick={() => applyUnifiedAxisSelection({ effectiveCostMode: !effectiveCostMode })}
          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold border cursor-pointer whitespace-nowrap ${
            effectiveCostMode
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/45'
              : 'bg-white/[0.06] text-zinc-300 border-white/12'
          }`}
        >
          {effectiveCostMode ? 'Effective' : 'Retail'}
        </button>
      </div>

      {/* Partner Scope ("Enrich, Don't Wall Off") */}
      <button
        type="button"
        onClick={togglePartnerScope}
        title="Toggle Open Market + Member Perks vs. Member Portfolio Only"
        className={`hidden 2xl:inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold border cursor-pointer whitespace-nowrap ${
          partnerScope === 'member_portfolio_only'
            ? 'bg-amber-400/20 text-amber-200 border-amber-400/50'
            : 'bg-white/[0.05] text-zinc-300 border-white/12 hover:border-white/25'
        }`}
      >
        {partnerScope === 'member_portfolio_only' ? 'Ring 1–2' : 'All + Perks'}
      </button>

      {/* Mosaic <-> Route Map Toggle */}
      <button
        type="button"
        onClick={() => runViewTransition(() => toggleRouteMapMode())}
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border cursor-pointer whitespace-nowrap ${
          routeMapMode
            ? 'bg-sky-400 text-[#090A0F] border-sky-300'
            : 'bg-white/[0.06] text-zinc-200 border-white/12 hover:border-white/25'
        }`}
      >
        <MapIcon className="h-3 w-3" />
        <span>{routeMapMode ? 'Map' : 'Mosaic'}</span>
      </button>

      {/* Reversible Per-Trip Undo / Redo */}
      <div className="flex items-center gap-0.5 pl-1 border-l border-white/12">
        <button
          type="button"
          onClick={undoActiveTrip}
          disabled={history.undoCount === 0}
          aria-label="Undo (Cmd+Z)"
          title={history.lastUndoLabel ? `Undo: ${history.lastUndoLabel}` : 'Undo (Cmd+Z)'}
          className="rounded-lg bg-white/[0.06] p-1 text-zinc-200 disabled:opacity-30 hover:bg-white/15 cursor-pointer disabled:cursor-not-allowed"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={redoActiveTrip}
          disabled={history.redoCount === 0}
          aria-label="Redo (Cmd+Shift+Z)"
          title={history.lastRedoLabel ? `Redo: ${history.lastRedoLabel}` : 'Redo (Cmd+Shift+Z)'}
          className="rounded-lg bg-white/[0.06] p-1 text-zinc-200 disabled:opacity-30 hover:bg-white/15 cursor-pointer disabled:cursor-not-allowed"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
});
