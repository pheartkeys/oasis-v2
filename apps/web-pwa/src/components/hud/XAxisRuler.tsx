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
      className="fixed inset-x-0 bottom-0 z-[26] flex h-9 items-center gap-2 border-t border-line bg-surface px-2"
    >
      <label className="relative flex h-7 items-center gap-1 rounded-lg px-2 text-[13px] hover:bg-sunk focus-within:bg-sunk">
        <ArrowRight className="h-3.5 w-3.5 text-muted" />
        <select
          data-testid="x-axis-ruler-select"
          aria-label="Left to right: what the cards are sorted by"
          title="Cards further right have more of this"
          value={resolvedX}
          onChange={(e) => applyUnifiedAxisSelection({ xAxis: e.target.value as AxisKey })}
          className="max-w-[164px] bg-transparent font-semibold text-ink focus:outline-none cursor-pointer"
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
        className={`h-7 whitespace-nowrap rounded-lg px-2.5 text-[13px] font-medium cursor-pointer ${
          effectiveCostMode ? 'bg-emerald-100 text-emerald-900' : 'bg-sunk text-ink-soft hover:bg-line'
        }`}
      >
        {effectiveCostMode ? 'Effective Cost: ON' : 'Effective Cost'}
      </button>

      <div data-testid="x-axis-ticks" className="pointer-events-none hidden font-mono-tabular text-[12px] text-ink-soft lg:block">
        {ticks.map((tick) => (
          <span
            key={`x-tick-${tick.index}`}
            style={{ left: `${tick.fraction * 100}%` }}
            className="absolute top-0 -translate-x-1/2 whitespace-nowrap border-t-[3px] border-ink/50 pt-1.5"
          >
            {tick.label}
          </span>
        ))}
      </div>
    </div>
  );
});
