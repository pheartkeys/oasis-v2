import React, { useMemo } from 'react';
import { AXIS_META, type AxisKey } from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';
import {
  applyUnifiedAxisSelection,
  computeViewportYAxisTicks,
  UNIFIED_AXIS_GROUPS,
} from './axisRulerMath';

/**
 * Left-Edge Vertical Y-Axis Ruler matching V1 `SpatialHud.tsx` (lines 1893–1923)
 * with unified V1 + V2 axis options and reversible CommandBus transactions.
 */
export const YAxisRuler = React.memo(function YAxisRuler() {
  const yBreakpoints = useSpatialStore((s) => s.layout.yBreakpoints);
  const layoutYAxis = useSpatialStore((s) => s.layout.yAxis);
  const camera = useSpatialStore((s) => s.camera);
  const viewportHeight = useSpatialStore((s) => s.viewport.height);
  const yAxis = useSpatialStore((s) => s.yAxis);
  const tickAxis = layoutYAxis ?? yAxis;

  const ticks = useMemo(
    () =>
      computeViewportYAxisTicks({
        breakpoints: yBreakpoints,
        camera,
        viewportHeight,
        axis: tickAxis,
      }),
    [yBreakpoints, camera, viewportHeight, tickAxis],
  );

  return (
    <div
      data-testid="y-axis-ruler"
      className="pointer-events-none fixed left-2 top-24 sm:top-16 bottom-20 z-[25] flex flex-col items-start justify-between"
    >
      <div className="pointer-events-auto oasis-glass-subtle rounded-xl px-2 py-1 text-[10px]">
        <div className="text-[9px] uppercase tracking-wider text-zinc-400">Y-Axis ↑</div>
        <select
          data-testid="y-axis-ruler-select"
          aria-label="Select Y axis attribute"
          value={yAxis}
          onChange={(e) => applyUnifiedAxisSelection({ yAxis: e.target.value as AxisKey })}
          className="max-w-[144px] bg-transparent text-[11px] font-semibold text-amber-300 focus:outline-none cursor-pointer"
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

      <div data-testid="y-axis-ticks" className="flex flex-1 flex-col justify-evenly py-4">
        {ticks.map((tick) => (
          <div key={`y-tick-${tick.index}`} className="flex items-center gap-1.5">
            <div className="h-px w-2 bg-amber-400/60" />
            <span className="rounded bg-black/70 px-1.5 py-0.5 font-mono-tabular text-[10px] text-zinc-200 backdrop-blur-md border border-white/10">
              {tick.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
});
