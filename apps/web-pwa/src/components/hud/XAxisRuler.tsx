import React, { useMemo } from 'react';
import { AXIS_META, type AxisKey } from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';
import {
  applyUnifiedAxisSelection,
  computeViewportXAxisTicks,
  resolveEffectiveXAxis,
  UNIFIED_AXIS_GROUPS,
} from './axisRulerMath';

/**
 * Bottom-Edge Horizontal X-Axis Ruler matching V1 `SpatialHud.tsx` (lines 1925–1973)
 * with unified V1 + V2 axis options, Effective Cost toggle, and live viewport ticks.
 */
export const XAxisRuler = React.memo(function XAxisRuler() {
  const xBreakpoints = useSpatialStore((s) => s.layout.xBreakpoints);
  const layoutXAxis = useSpatialStore((s) => s.layout.resolvedXAxis);
  const camera = useSpatialStore((s) => s.camera);
  const viewportWidth = useSpatialStore((s) => s.viewport.width);
  const xAxis = useSpatialStore((s) => s.xAxis);
  const effectiveCostMode = useSpatialStore((s) => s.effectiveCostMode);

  const resolvedX = resolveEffectiveXAxis(xAxis, effectiveCostMode);
  const tickAxis = layoutXAxis ?? resolvedX;

  const ticks = useMemo(
    () =>
      computeViewportXAxisTicks({
        breakpoints: xBreakpoints,
        camera,
        viewportWidth,
        axis: tickAxis,
      }),
    [xBreakpoints, camera, viewportWidth, tickAxis],
  );

  return (
    <div
      data-testid="x-axis-ruler"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[25] flex items-center justify-between bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-1.5 pt-4"
    >
      <div className="pointer-events-auto flex items-center gap-1.5">
        <div className="oasis-glass-subtle flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px]">
          <span className="uppercase tracking-wider text-zinc-400">X →</span>
          <select
            data-testid="x-axis-ruler-select"
            aria-label="Select X axis attribute"
            value={resolvedX}
            onChange={(e) => applyUnifiedAxisSelection({ xAxis: e.target.value as AxisKey })}
            className="max-w-[164px] bg-transparent text-[11px] font-semibold text-amber-300 focus:outline-none cursor-pointer"
          >
            {UNIFIED_AXIS_GROUPS.map((group) => (
              <optgroup key={group.id} label={group.label} className="bg-zinc-900 text-zinc-400">
                {group.keys.map((k) => (
                  <option key={k} value={k} className="bg-zinc-900 text-zinc-100">
                    {AXIS_META[k].label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <button
          type="button"
          data-testid="x-axis-effective-cost-toggle"
          onClick={() => applyUnifiedAxisSelection({ effectiveCostMode: !effectiveCostMode })}
          title="Net effective cost factoring loyalty points, resort credits, and elite perks"
          className={`rounded-full px-2.5 py-1 text-[10.5px] font-medium border transition cursor-pointer whitespace-nowrap ${
            effectiveCostMode
              ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
              : 'oasis-glass-subtle text-zinc-400 hover:text-zinc-200'
          }`}
        >
          {effectiveCostMode ? 'Effective Cost: ON' : 'Effective Cost'}
        </button>
      </div>

      <div
        data-testid="x-axis-ticks"
        className="hidden md:flex items-center gap-6 lg:gap-8 font-mono-tabular text-[10px] text-zinc-300"
      >
        {ticks.map((tick) => (
          <span
            key={`x-tick-${tick.index}`}
            className="rounded bg-black/65 px-1.5 py-0.5 border border-white/10 backdrop-blur-md"
          >
            {tick.label}
          </span>
        ))}
      </div>

      <div className="hidden 2xl:block text-[10px] text-zinc-400 font-mono-tabular">
        Drag/Scroll Pan · Pinch Zoom · Esc Step Out
      </div>
    </div>
  );
});
