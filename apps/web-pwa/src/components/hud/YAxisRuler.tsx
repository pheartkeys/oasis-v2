import React, { useMemo } from 'react';
import { ArrowUp } from 'lucide-react';
import { AXIS_META, type AxisKey } from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';
import {
  applyUnifiedAxisSelection,
  computeViewportYAxisTicks,
  UNIFIED_AXIS_GROUPS,
} from './axisRulerMath';

/** The axes are loose chips over the photos, like v1: no strip behind them. */
export const AXIS_CHIP =
  'pointer-events-auto relative flex h-5 items-center gap-1 border border-line bg-chip px-2 text-[11px] font-semibold text-ink hover:border-line-strong focus-within:outline-2 focus-within:outline-ink';
export const AXIS_SELECT = 'absolute inset-0 w-full cursor-pointer opacity-0 pointer-coarse:w-auto';
export const TICK_CHIP = 'font-mono-tabular whitespace-nowrap rounded border border-line bg-[rgb(9_14_19/0.8)] px-1.5 backdrop-blur-md text-[11px] leading-4 text-ink';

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
      className="on-photo pointer-events-none fixed bottom-[calc(var(--zoom-y)+2.25rem)] left-0 top-(--hud-top) z-[25] flex flex-col items-start"
    >
      {/* A small chip with the short name; the real picker lies on top of it, a little bigger on touch screens. */}
      <label className={`${AXIS_CHIP} ml-2 rounded-xl`}>
        <ArrowUp className="h-3 w-3 shrink-0 text-muted" />
        <span aria-hidden="true">{AXIS_META[yAxis].shortLabel}</span>
        <select
          data-testid="y-axis-ruler-select"
          aria-label="Bottom to top: what the cards are sorted by"
          title={`${AXIS_META[yAxis].label}: cards further up have more of this`}
          value={yAxis}
          onChange={(e) => applyUnifiedAxisSelection({ yAxis: e.target.value as AxisKey })}
          className={`${AXIS_SELECT} pointer-coarse:-left-2 pointer-coarse:-right-3 pointer-coarse:-top-1.5 pointer-coarse:-bottom-5`}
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

      {/* Numbers float at their height on the screen; the box starts under the picker (1.25rem) and clips any that would cover it. */}
      <div data-testid="y-axis-ticks" className="relative w-24 flex-1 overflow-hidden">
        {ticks.map((tick) => (
          <span
            key={`y-tick-${tick.index}`}
            style={{ top: `calc(${tick.fraction * viewportHeight}px - var(--hud-top) - 1.25rem)` }}
            className="absolute left-0 flex -translate-y-1/2 items-center gap-1.5"
          >
            <i className="h-px w-2 bg-white/70" />
            {/* A phone has no room beside the top card, so there the numbers would sit on its title. */}
            <span className={`${TICK_CHIP} max-sm:hidden`}>{tick.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
});
