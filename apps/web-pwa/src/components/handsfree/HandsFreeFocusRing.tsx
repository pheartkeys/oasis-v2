import React from 'react';
import { Eye } from 'lucide-react';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const RING_RADIUS = 22;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const HandsFreeFocusRing = React.memo(function HandsFreeFocusRing() {
  const gazeEnabled = useLayer9Store((s) => s.gazeEnabled);
  const simulateGazePointer = useLayer9Store((s) => s.simulateGazePointer);
  const gazeBackend = useLayer9Store((s) => s.gazeBackend);
  const smoothedGaze = useLayer9Store((s) => s.smoothedGaze);
  const gazeFocusedItemId = useLayer9Store((s) => s.gazeFocusedItemId);
  const dwellSnapshot = useLayer9Store((s) => s.dwellSnapshot);
  const lastLookAndSpeakSummary = useLayer9Store((s) => s.lastLookAndSpeakSummary);

  const items = useSpatialStore((s) => s.items);
  const viewport = useSpatialStore((s) => s.viewport);

  if (!gazeEnabled && !simulateGazePointer) return null;

  const gx = smoothedGaze?.x ?? viewport.width * 0.5;
  const gy = smoothedGaze?.y ?? viewport.height * 0.45;
  const clampedX = Math.max(28, Math.min(viewport.width - 28, gx));
  const clampedY = Math.max(28, Math.min(viewport.height - 124, gy));

  const focusedItem = gazeFocusedItemId ? items.find((i) => i.id === gazeFocusedItemId) : null;
  const progress = Math.max(0, Math.min(1, dwellSnapshot.progress));
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress);
  const dwellPct = Math.round(progress * 100);

  return (
    <div
      data-testid="handsfree-focus-ring"
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-[34] overflow-hidden"
    >
      {/* Top-center compact Gaze Focus chip below HUD */}
      <div className="absolute top-[62px] left-1/2 -translate-x-1/2 max-w-[min(92vw,520px)] rounded-full bg-[#12141C]/88 backdrop-blur-2xl border border-amber-400/40 px-3.5 py-1 flex items-center gap-2 text-[11px] text-amber-100 shadow-[0_10px_28px_rgba(0,0,0,0.6)]">
        <Eye className="h-3.5 w-3.5 text-amber-400 shrink-0" />
        <span className="truncate font-semibold">
          Gaze Focus: {focusedItem ? focusedItem.title : 'Scanning Canvas'}
        </span>
        <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-1.5 py-0.5 font-mono-tabular text-[9.5px] text-amber-300 shrink-0">
          {dwellSnapshot.committed ? 'LOCKED' : `${dwellPct}%`}
        </span>
        <span className="text-[9.5px] font-mono-tabular text-zinc-400 shrink-0">
          {gazeBackend === 'mediapipe_m69' ? 'm69' : gazeBackend === 'eyetrax_sidecar' ? 'EyeTrax' : 'Sim'}
        </span>
        {lastLookAndSpeakSummary && (
          <span className="hidden md:inline truncate text-[10px] text-emerald-300 border-l border-white/15 pl-2">
            {lastLookAndSpeakSummary}
          </span>
        )}
      </div>

      {/* Liquid-glass gaze reticle with 450ms radial SVG dwell ring */}
      <div
        style={{
          transform: `translate3d(${Math.round(clampedX - 28)}px, ${Math.round(clampedY - 28)}px, 0)`,
        }}
        className="absolute top-0 left-0 h-14 w-14 flex items-center justify-center transition-transform duration-75 ease-out"
      >
        <svg viewBox="0 0 56 56" className="h-14 w-14 -rotate-90 drop-shadow-[0_0_10px_rgba(245,158,11,0.55)]">
          <circle
            cx="28"
            cy="28"
            r={RING_RADIUS}
            fill="rgba(18,20,28,0.18)"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="2.5"
          />
          <circle
            cx="28"
            cy="28"
            r={RING_RADIUS}
            fill="none"
            stroke={dwellSnapshot.committed ? '#34D399' : '#F59E0B'}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div
          className={`absolute h-2 w-2 rounded-full ${
            dwellSnapshot.committed ? 'bg-emerald-400' : 'bg-amber-400'
          } shadow-[0_0_8px_rgba(245,158,11,0.9)]`}
        />
      </div>
    </div>
  );
});
