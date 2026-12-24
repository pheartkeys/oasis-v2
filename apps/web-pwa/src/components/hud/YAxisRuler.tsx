import React, { useMemo } from 'react';
import { ArrowUp } from 'lucide-react';
import { AXIS_META, type AxisKey } from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';
import {
  applyUnifiedAxisSelection,
  computeViewportYAxisTicks,
  UNIFIED_AXIS_GROUPS,
} from './axisRulerMath';

/** Left edge of the chart: what bottom-to-top means, with the value beside each point. */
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
      className="smoke fixed bottom-13 left-2 top-(--hud-top) max-sm:bottom-[calc(var(--zoom-y)+3rem)] z-[25] flex w-14 flex-col overflow-hidden rounded-3xl sm:w-[76px]"
    >
      {/* The strip is narrow, so it shows the short name while the real picker sits on top of it. */}
      <label className="relative m-1 flex h-8 items-center justify-center gap-0.5 rounded-full text-[12px] font-semibold text-ink hover:bg-surface focus-within:outline-2 focus-within:outline-ink sm:text-[13px]">
        <ArrowUp className="h-3.5 w-3.5 shrink-0 text-muted max-sm:hidden" />
        <span aria-hidden="true" className="truncate">{AXIS_META[yAxis].shortLabel}</span>
        <select
          data-testid="y-axis-ruler-select"
          aria-label="Bottom to top: what the cards are sorted by"
          title={`${AXIS_META[yAxis].label}: cards further up have more of this`}
          value={yAxis}
          onChange={(e) => applyUnifiedAxisSelection({ yAxis: e.target.value as AxisKey })}
          className="absolute inset-0 w-full cursor-pointer opacity-0"
        >
          {UNIFIED_AXIS_GROUPS.map((group) => (
            <optgroup key={group.id} label={group.label}>
              {group.keys.map((k) => (
                <option key={k} value={k}>{AXIS_META[k].label}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>

      {/* Numbers sit at their height on the screen; the box starts under the picker (2.5rem) and cuts off any that would cover it. */}
      <div data-testid="y-axis-ticks" className="pointer-events-none relative flex-1 overflow-hidden mask-y-from-[calc(100%-1.25rem)] font-mono-tabular text-[12px] text-ink-soft">
        {ticks.map((tick) => (
          <span
            key={`y-tick-${tick.index}`}
            style={{ top: `calc(${tick.fraction * viewportHeight}px - var(--hud-top) - 2.5rem - 1px)` }}
            className="absolute inset-x-0 -translate-y-1/2 border-r-[3px] border-ink/50 pr-1.5 text-right"
          >
            {tick.label}
          </span>
        ))}
      </div>
    </div>
  );
});
