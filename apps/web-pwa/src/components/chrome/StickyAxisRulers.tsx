import React from 'react';
import { AXIS_META, formatAxisValue, type AxisKey } from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';

/**
 * Sticky Bottom X-Axis and Left Y-Axis Live-Interpolated Rulers aligned with
 * the 3×3 macro + 6×6 micro-quantile world coordinates.
 */
export const StickyAxisRulers = React.memo(function StickyAxisRulers() {
  const layout = useSpatialStore((s) => s.layout);
  const camera = useSpatialStore((s) => s.camera);
  const viewport = useSpatialStore((s) => s.viewport);
  const xAxis = useSpatialStore((s) => s.xAxis);
  const yAxis = useSpatialStore((s) => s.yAxis);
  const effectiveCostMode = useSpatialStore((s) => s.effectiveCostMode);

  const resolvedX: AxisKey = xAxis === 'price' && effectiveCostMode ? 'effectiveCost' : xAxis;

  return (
    <>
      {/* BOTTOM STICKY X-AXIS RULER (Low -> High Left-to-Right) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-2.5 left-12 right-12 z-20 flex items-center justify-between rounded-full bg-[#12141C]/80 border border-white/12 px-4 py-1 backdrop-blur-2xl text-[10.5px]"
      >
        <span className="font-semibold text-amber-300 uppercase tracking-wider">
          X · {AXIS_META[resolvedX].label} →
        </span>
        <div className="flex items-center gap-4 font-mono-tabular text-zinc-300 overflow-hidden">
          {layout.xBreakpoints.map((bp) => {
            const centerScreenX = ((bp.pixelStart + bp.pixelEnd) * 0.5) * camera.scale + camera.x;
            const visible = centerScreenX >= -200 && centerScreenX <= viewport.width + 200;
            return (
              <span
                key={`x-${bp.index}`}
                className={visible ? 'text-white font-semibold' : 'text-zinc-500'}
              >
                {formatAxisValue(resolvedX, bp.minValue)}–{formatAxisValue(resolvedX, bp.maxValue)}
              </span>
            );
          })}
        </div>
      </div>

      {/* LEFT STICKY Y-AXIS RULER (Low -> High Bottom-to-Top) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-2.5 top-28 bottom-14 z-20 hidden lg:flex flex-col items-center justify-between rounded-full bg-[#12141C]/80 border border-white/12 px-1.5 py-3 backdrop-blur-2xl text-[10px] font-mono-tabular"
      >
        <span className="text-amber-300 font-bold">↑</span>
        <div className="flex flex-col items-center gap-3 text-zinc-300">
          {layout.yBreakpoints.map((bp) => (
            <span key={`y-${bp.index}`} className="text-zinc-200">
              {formatAxisValue(yAxis, bp.maxValue)}
            </span>
          ))}
        </div>
        <span
          className="text-zinc-400 uppercase tracking-wider"
          style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
        >
          Y · {AXIS_META[yAxis].shortLabel}
        </span>
      </div>
    </>
  );
});
