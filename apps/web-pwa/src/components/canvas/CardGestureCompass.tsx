import React from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, MessageSquare, Star, Trash2, ArrowLeftRight } from 'lucide-react';
import type { CardGestureDirection, CardGestureUiState } from './useCardHoldGesture';

interface CardGestureCompassProps {
  gesture: CardGestureUiState;
}

const DIRECTION_STYLES: Record<Exclude<CardGestureDirection, 'none'>, { active: string; idle: string }> = {
  up: {
    active: 'bg-rose-200 border-rose-500 text-rose-800 shadow-lift scale-105',
    idle: 'bg-surface border-line-strong text-ink-soft',
  },
  down: {
    active: 'bg-sky-200 border-sky-500 text-sky-800 shadow-lift scale-105',
    idle: 'bg-surface border-line-strong text-ink-soft',
  },
  left: {
    active: 'bg-sky-200 border-sky-500 text-sky-800 shadow-lift scale-105',
    idle: 'bg-surface border-line-strong text-ink-soft',
  },
  right: {
    active: 'bg-ink/[0.12] border-ink/50 text-ink shadow-glow scale-105',
    idle: 'bg-surface border-line-strong text-ink-soft',
  },
};

/**
 * Crisp dark-glass 4-way tactile gesture compass rendered when a card is armed (`>= 180ms` hold),
 * paired with a live floating card ghost tracking pointer motion.
 */
export const CardGestureCompass = React.memo(function CardGestureCompass({
  gesture,
}: CardGestureCompassProps) {
  if (
    gesture.phase !== 'armed' &&
    gesture.phase !== 'swiping' &&
    gesture.phase !== 'dragging_to_thread'
  ) {
    return null;
  }

  const pillClass = (dir: Exclude<CardGestureDirection, 'none'>) =>
    `inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-semibold backdrop-blur-2xl transition-all duration-150 whitespace-nowrap ${
      gesture.direction === dir ? DIRECTION_STYLES[dir].active : DIRECTION_STYLES[dir].idle
    }`;

  return (
    <div
      data-testid="card-gesture-compass"
      className="pointer-events-none fixed inset-0 z-40"
    >
      {/* 4-Way Directional Compass Halo */}
      <div
        style={{
          left: `${gesture.anchorX}px`,
          top: `${gesture.anchorY}px`,
          transform: 'translate(-50%, -50%)',
        }}
        className="fixed h-44 w-64"
      >
        <div className="absolute top-0 left-1/2 -translate-x-1/2">
          <span className={pillClass('up')}>
            <ArrowUp className="h-3 w-3" />
            <Trash2 className="h-3 w-3" />
            Not for me
          </span>
        </div>

        <div className="absolute bottom-0 left-1/2 -translate-x-1/2">
          <span className={pillClass('down')}>
            <ArrowDown className="h-3 w-3" />
            <MessageSquare className="h-3 w-3" />
            Send to chat
          </span>
        </div>

        <div className="absolute left-0 top-1/2 -translate-y-1/2">
          <span className={pillClass('left')}>
            <ArrowLeft className="h-3 w-3" />
            <ArrowLeftRight className="h-3 w-3" />
            Compare
          </span>
        </div>

        <div className="absolute right-0 top-1/2 -translate-y-1/2">
          <span className={pillClass('right')}>
            <Star className="h-3 w-3" />
            Shortlist
            <ArrowRight className="h-3 w-3" />
          </span>
        </div>
      </div>

      {/* Floating Card Ghost while swiping / dragging */}
      {gesture.item && Math.hypot(gesture.dx, gesture.dy) >= 14 && (
        <div
          data-testid="card-gesture-ghost"
          style={{
            left: `${gesture.pointerX}px`,
            top: `${gesture.pointerY}px`,
            transform: 'translate(-50%, -50%) scale(0.94)',
          }}
          className={`fixed max-w-[220px] rounded-xl bg-surface backdrop-blur-2xl px-3 py-2 shadow-panel border ${
            gesture.readyToCommit ? 'border-ink/50' : 'border-line-strong'
          }`}
        >
          <div className="truncate text-[13px] font-bold text-ink">{gesture.item.title}</div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-ink-soft font-mono-tabular">
            <span className="truncate">{gesture.item.location}</span>
            <span className="text-ink font-semibold">${gesture.item.effectiveCost.toLocaleString()}</span>
          </div>
        </div>
      )}
    </div>
  );
});
