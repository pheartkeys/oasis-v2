import React, { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { AXIS_META, type AxisKey } from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';
import {
  applyUnifiedAxisSelection,
  computeViewportXAxisTicks,
  resolveEffectiveXAxis,
  UNIFIED_AXIS_GROUPS,
} from './axisRulerMath';
import { AXIS_CHIP, AXIS_SELECT, TICK_CHIP } from './YAxisRuler';

/** Bottom edge of the chart: what left-to-right means, with the value under each point. */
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
      className="on-photo pointer-events-none fixed inset-x-0 bottom-0 z-[26] flex h-12 items-end gap-1.5 bg-linear-to-t from-black/45 to-transparent px-2 pb-1 pointer-coarse:pb-2.5"
    >
      <label className={`${AXIS_CHIP} rounded-full`}>
        <ArrowRight className="h-3 w-3 shrink-0 text-muted" />
        <span aria-hidden="true" className="max-w-[150px] truncate">{AXIS_META[resolvedX].label}</span>
        <select
          data-testid="x-axis-ruler-select"
          aria-label="Left to right: what the cards are sorted by"
          title="Cards further right have more of this"
          value={resolvedX}
          onChange={(e) => applyUnifiedAxisSelection({ xAxis: e.target.value as AxisKey })}
          className={`${AXIS_SELECT} pointer-coarse:-inset-y-3`}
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

      <button
        type="button"
        data-testid="x-axis-effective-cost-toggle"
        aria-pressed={effectiveCostMode}
        onClick={() => applyUnifiedAxisSelection({ effectiveCostMode: !effectiveCostMode })}
        title="What you pay after points, credits and perks"
        className={`tap pointer-events-auto h-5 whitespace-nowrap rounded-full border px-2 text-[11px] font-semibold cursor-pointer ${
          effectiveCostMode ? 'border-transparent bg-on text-on-ink' : 'border-line bg-chip text-ink hover:border-line-strong'
        }`}
      >
        {effectiveCostMode ? 'Effective Cost: ON' : 'Effective Cost'}
      </button>

      <div data-testid="x-axis-ticks" className="hidden lg:block">
        {ticks.map((tick) => (
          <span
            key={`x-tick-${tick.index}`}
            style={{ left: `${tick.fraction * viewportWidth}px` }}
            className="absolute bottom-0 flex -translate-x-1/2 flex-col items-center gap-px"
          >
            <span className={TICK_CHIP}>{tick.label}</span>
            <i className="h-1.5 w-px bg-white/70" />
          </span>
        ))}
      </div>
    </div>
  );
});
