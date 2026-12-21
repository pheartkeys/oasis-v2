import React from 'react';
import {
  ArrowLeftRight,
  Layers,
  Minus,
  Pin,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Sparkles,
  Undo2,
} from 'lucide-react';
import {
  AXIS_META,
  commandBus,
  LOD_STAGE_META,
  type AxisKey,
  type InventoryRing,
} from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';

interface Layer1TopBarProps {
  onStepZoom: (direction: -1 | 1) => void;
  onResetCamera: () => void;
}

const AXIS_OPTIONS: AxisKey[] = [
  'price',
  'effectiveCost',
  'rating',
  'durationHours',
  'avgTempF',
  'distanceToCenterMi',
];

export const Layer1TopBar = React.memo(function Layer1TopBar({
  onStepZoom,
  onResetCamera,
}: Layer1TopBarProps) {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const xAxis = useSpatialStore((s) => s.xAxis);
  const yAxis = useSpatialStore((s) => s.yAxis);
  const effectiveCostMode = useSpatialStore((s) => s.effectiveCostMode);
  const filters = useSpatialStore((s) => s.filters);
  const lodStage = useSpatialStore((s) => s.lodStage);
  const cameraScale = useSpatialStore((s) => s.camera.scale);
  const layoutTotal = useSpatialStore((s) => s.layout.totalItems);
  const compareTrayIds = useSpatialStore((s) => s.compareTrayIds);
  const tripSegmentsCount = useSpatialStore((s) => s.tripSegments.length);
  const tripDockOpen = useSpatialStore((s) => s.tripDockOpen);
  const historyRevision = useSpatialStore((s) => s.historyRevision);
  const setAxes = useSpatialStore((s) => s.setAxes);
  const toggleEffectiveCostMode = useSpatialStore((s) => s.toggleEffectiveCostMode);
  const updateFilters = useSpatialStore((s) => s.updateFilters);
  const openCompareOverlay = useSpatialStore((s) => s.openCompareOverlay);
  const setTripDockOpen = useSpatialStore((s) => s.setTripDockOpen);
  const undoActiveTrip = useSpatialStore((s) => s.undoActiveTrip);
  const redoActiveTrip = useSpatialStore((s) => s.redoActiveTrip);

  void historyRevision;
  const history = commandBus.getTripHistorySnapshot(activeTripId);

  const toggleRingFilter = (ring: InventoryRing) => {
    const exists = filters.rings.includes(ring);
    const next = exists ? filters.rings.filter((r) => r !== ring) : [...filters.rings, ring];
    updateFilters({ rings: next });
  };

  return (
    <header className="pointer-events-none fixed top-3 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2">
      {/* LEFT POD: BRAND + SEARCH + RING FILTERS */}
      <div className="pointer-events-auto oasis-glass rounded-2xl px-3 py-2 flex items-center gap-2.5">
        <div className="flex items-center gap-2 pr-2 border-r border-white/12">
          <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-amber-400 text-[#090A0F] font-bold text-xs">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="text-[13px] font-bold text-white leading-none">Oasis v2</div>
            <div className="text-[10px] text-zinc-400 font-mono-tabular">
              {layoutTotal} Halo · 6×6 Micro
            </div>
          </div>
        </div>

        <label className="flex items-center gap-1.5 rounded-xl bg-[#090A0F]/80 border border-white/12 px-2.5 py-1 text-[12px]">
          <Search className="h-3.5 w-3.5 text-zinc-400" />
          <input
            type="text"
            value={filters.query}
            onChange={(e) => updateFilters({ query: e.target.value })}
            placeholder="Filter Maui, Abound, Cruise…"
            aria-label="Filter spatial catalog"
            className="w-36 sm:w-44 bg-transparent text-white placeholder:text-zinc-500 outline-none"
          />
        </label>

        <div className="hidden md:flex items-center gap-1">
          {([1, 2, 3] as InventoryRing[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => toggleRingFilter(r)}
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border cursor-pointer ${
                filters.rings.includes(r)
                  ? 'bg-amber-400 text-[#090A0F] border-amber-300'
                  : 'bg-white/[0.05] text-zinc-300 border-white/12 hover:border-white/25'
              }`}
            >
              R{r}
            </button>
          ))}
        </div>
      </div>

      {/* CENTER POD: X / Y AXES + EFFECTIVE COST + UNDO/REDO */}
      <div className="pointer-events-auto oasis-glass rounded-2xl px-3 py-2 flex items-center gap-2 text-[11px]">
        <Layers className="h-3.5 w-3.5 text-amber-400" />
        <label className="flex items-center gap-1 text-zinc-400">
          <span>X:</span>
          <select
            aria-label="X Axis"
            value={xAxis}
            onChange={(e) => setAxes(e.target.value as AxisKey, yAxis)}
            className="rounded-lg bg-[#090A0F] border border-white/12 px-2 py-0.5 text-white outline-none"
          >
            {AXIS_OPTIONS.map((k) => (
              <option key={k} value={k}>
                {AXIS_META[k].shortLabel}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-1 text-zinc-400">
          <span>Y:</span>
          <select
            aria-label="Y Axis"
            value={yAxis}
            onChange={(e) => setAxes(xAxis, e.target.value as AxisKey)}
            className="rounded-lg bg-[#090A0F] border border-white/12 px-2 py-0.5 text-white outline-none"
          >
            {AXIS_OPTIONS.map((k) => (
              <option key={k} value={k}>
                {AXIS_META[k].shortLabel}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={() => toggleEffectiveCostMode()}
          className={`rounded-full px-2.5 py-0.5 font-semibold border cursor-pointer ${
            effectiveCostMode
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/45'
              : 'bg-white/[0.06] text-zinc-300 border-white/12'
          }`}
        >
          {effectiveCostMode ? 'Effective Cost' : 'Retail Price'}
        </button>

        <div className="flex items-center gap-1 pl-1 border-l border-white/12">
          <button
            type="button"
            onClick={undoActiveTrip}
            disabled={history.undoCount === 0}
            aria-label="Undo (Cmd+Z)"
            title={history.lastUndoLabel ? `Undo: ${history.lastUndoLabel}` : 'Undo (Cmd+Z)'}
            className="rounded-lg bg-white/[0.06] p-1 text-zinc-200 disabled:opacity-35 hover:bg-white/15 cursor-pointer disabled:cursor-not-allowed"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={redoActiveTrip}
            disabled={history.redoCount === 0}
            aria-label="Redo (Cmd+Shift+Z)"
            title={history.lastRedoLabel ? `Redo: ${history.lastRedoLabel}` : 'Redo (Cmd+Shift+Z)'}
            className="rounded-lg bg-white/[0.06] p-1 text-zinc-200 disabled:opacity-35 hover:bg-white/15 cursor-pointer disabled:cursor-not-allowed"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* RIGHT POD: MONOTONIC ZOOM STEPPER + COMPARE TRAY + TRIP DOCK */}
      <div className="pointer-events-auto oasis-glass rounded-2xl px-2.5 py-1.5 flex items-center gap-1.5 text-[11px]">
        <button
          type="button"
          aria-label="Zoom out one LOD step"
          onClick={() => onStepZoom(-1)}
          className="rounded-lg bg-white/10 hover:bg-white/20 p-1.5 text-white cursor-pointer"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <div
          data-testid="lod-badge"
          className="px-2 py-0.5 text-center font-mono-tabular min-w-[104px]"
        >
          <div className="text-[11px] font-bold text-amber-300 leading-tight">{lodStage}</div>
          <div className="text-[9.5px] text-zinc-400 leading-tight">
            {LOD_STAGE_META[lodStage].name} · {cameraScale.toFixed(2)}x
          </div>
        </div>

        <button
          type="button"
          aria-label="Zoom in one LOD step"
          onClick={() => onStepZoom(1)}
          className="rounded-lg bg-white/10 hover:bg-white/20 p-1.5 text-white cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          aria-label="Reset camera"
          onClick={onResetCamera}
          className="rounded-lg bg-white/[0.06] hover:bg-white/15 p-1.5 text-zinc-300 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        {compareTrayIds.length >= 2 && (
          <button
            type="button"
            onClick={() => openCompareOverlay(compareTrayIds)}
            className="inline-flex items-center gap-1 rounded-full bg-sky-400 px-2.5 py-1 text-[11px] font-bold text-[#090A0F] cursor-pointer"
          >
            <ArrowLeftRight className="h-3 w-3" />
            Compare ({compareTrayIds.length})
          </button>
        )}

        <button
          type="button"
          onClick={() => setTripDockOpen(!tripDockOpen)}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
            tripSegmentsCount > 0 ? 'oasis-amber-btn' : 'bg-white/10 text-zinc-200 hover:bg-white/15'
          }`}
        >
          <Pin className="h-3 w-3" />
          Trip ({tripSegmentsCount})
        </button>
      </div>
    </header>
  );
});
