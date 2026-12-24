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
      <div className="absolute top-[62px] left-1/2 -translate-x-1/2 max-w-[min(92vw,520px)] rounded-full bg-surface backdrop-blur-2xl border border-line-strong px-3.5 py-1 flex items-center gap-2 text-[12px] text-ink shadow-lift">
        <Eye className="h-3.5 w-3.5 text-ink-soft shrink-0" />
        <span className="truncate font-semibold">
          Gaze Focus: {focusedItem ? focusedItem.title : 'Scanning Canvas'}
        </span>
        <span className="rounded-full bg-ink/[0.07] border border-line-strong px-1.5 py-0.5 font-mono-tabular text-[11px] text-ink shrink-0">
          {dwellSnapshot.committed ? 'LOCKED' : `${dwellPct}%`}
        </span>
        <span className="text-[11px] font-mono-tabular text-muted shrink-0">
          {gazeBackend === 'mediapipe_m69' ? 'm69' : gazeBackend === 'eyetrax_sidecar' ? 'EyeTrax' : 'Sim'}
        </span>
        {lastLookAndSpeakSummary && (
          <span className="hidden md:inline truncate text-[11px] text-emerald-800 border-l border-line-strong pl-2">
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
        <svg viewBox="0 0 56 56" className="h-14 w-14 -rotate-90">
          <circle
            cx="28"
            cy="28"
            r={RING_RADIUS}
            fill="rgba(255,255,255,0.45)"
            stroke="#b4c0cd"
            strokeWidth="2.5"
          />
          <circle
            cx="28"
            cy="28"
            r={RING_RADIUS}
            fill="none"
            stroke={dwellSnapshot.committed ? '#34D399' : '#ff7a62'}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div
          className={`absolute h-2 w-2 rounded-full ${
            dwellSnapshot.committed ? 'bg-emerald-400' : 'bg-coral'
          } shadow-glow`}
        />
      </div>
    </div>
  );
});
