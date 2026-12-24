import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Hash, ShieldAlert, X } from 'lucide-react';
import type { NumberedCard, NumberedOverlayTarget } from '@oasis/shared';
import { getNumberedCards } from '../../state/mosaicAttention';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';

/** Badges start under this layer's own bar, which hangs below the header and can wrap to two rows. */
const topSafePx = (): number => (document.querySelector('[data-testid="numbered-control-layer"] > div')?.getBoundingClientRect().bottom ?? 120) + 6;
const BOTTOM_SAFE_GAP_PX = 128;

/** Every badge is a card's one number from `getNumberedCards`, so what people see, say and ask about always agree. */
function collectVisibleOverlayTargets(cards: readonly NumberedCard[]): NumberedOverlayTarget[] {
  const { layout, camera } = useSpatialStore.getState();
  const maxX = window.innerWidth - 36;
  const topSafe = topSafePx();
  const maxY = Math.max(topSafe + 20, window.innerHeight - BOTTOM_SAFE_GAP_PX);
  return cards.flatMap(({ n, itemId, title }) => {
    const card = document.querySelector(`[data-item-id="${CSS.escape(itemId)}"]`)?.getBoundingClientRect();
    const r = layout.rectsById[itemId];
    if (!r) return [];
    const { left, top, width, height } = card ?? {
      left: r.x * camera.scale + camera.x, top: r.y * camera.scale + camera.y, width: r.width * camera.scale, height: r.height * camera.scale,
    };
    // Under the bar or the message box there is no room on the card for its badge, and off the side there is no card.
    if (top + height < topSafe || top > maxY || left + width < 0 || left > window.innerWidth) return [];
    return [{
      id: itemId, index: n, label: title, kind: 'card', mutating: false,
      rect: {
        // On the card's corner, so its label stays readable.
        x: Math.max(8, Math.min(maxX, Math.round(left - 8))),
        y: Math.max(topSafe, Math.min(maxY, Math.round(top - 8))),
        width: Math.round(width),
        height: Math.round(height),
      },
    }];
  });
}

export const NumberedControlLayer = React.memo(function NumberedControlLayer() {
  const open = useLayer9Store((s) => s.numberedOverlayOpen);
  const shown = useLayer5Store((s) => s.voiceBarOpen) || open;
  const targets = useLayer9Store((s) => s.numberedTargets);
  const pendingSafetyConfirm = useLayer9Store((s) => s.pendingSafetyConfirm);
  const refreshNumberedTargets = useLayer9Store((s) => s.refreshNumberedTargets);
  const closeNumberedOverlay = useLayer9Store((s) => s.closeNumberedOverlay);
  const activateNumberedIndex = useLayer9Store((s) => s.activateNumberedIndex);
  const resolveSafetyConfirmation = useLayer9Store((s) => s.resolveSafetyConfirmation);
  const runNumberedVoiceUtterance = useLayer9Store((s) => s.runNumberedVoiceUtterance);

  const camera = useSpatialStore((s) => s.camera);
  const layout = useSpatialStore((s) => s.layout);

  const [cmdInput, setCmdInput] = useState('');
  const typing = cmdInput.trim() !== '';
  const cardsRef = useRef<NumberedCard[]>([]);

  // While a command is being typed the badges move with their cards, but no number changes hands.
  const scan = useCallback(() => {
    if (!typing) cardsRef.current = getNumberedCards();
    refreshNumberedTargets(collectVisibleOverlayTargets(cardsRef.current));
  }, [refreshNumberedTargets, typing]);

  useEffect(() => {
    if (!shown) return;
    scan();
    const onResize = () => scan();
    const onKey = (e: KeyboardEvent) => {
      if (open && e.key === 'Escape') closeNumberedOverlay();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, shown, camera.x, camera.y, camera.scale, layout, scan, closeNumberedOverlay]);

  if (!shown) return null;

  const submitVoiceCmd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = cmdInput.trim();
    if (!trimmed) return;
    runNumberedVoiceUtterance(trimmed);
    setCmdInput('');
  };

  return (
    <div
      data-testid="numbered-control-layer"
      aria-label="Opensky Numbered Control Layer"
      className="fixed inset-0 pointer-events-none z-[35]"
    >
      {/* Floating Numbered Controls Voice Bar */}
      <div className="pointer-events-auto absolute top-(--hud-top) left-1/2 z-10 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[min(94vw,620px)]">
        <div hidden={!open} className="smoke rounded-2xl px-3 py-1.5 flex flex-wrap items-center gap-2 text-[12px] pointer-coarse:gap-4">
          <span className="inline-flex items-center gap-1 font-semibold text-ink whitespace-nowrap">
            <Hash className="h-3.5 w-3.5" />
            Numbered Controls Active (Alt+N)
          </span>
          <span className="font-mono-tabular text-[11px] text-muted">{targets.length} badges</span>
          <form onSubmit={submitVoiceCmd} className="flex items-center gap-1">
            <input
              type="text"
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
              placeholder='Try "click 1" or "pin 2"...'
              aria-label="Numbered overlay command"
              className="w-36 bg-surface border border-line-strong rounded-lg px-2 py-1 text-[12px] text-ink placeholder:text-muted outline-none pointer-coarse:h-10 pointer-coarse:text-[16px]"
            />
            <button
              type="submit"
              className="btn-glass rounded-full px-2 py-1 text-[11px] cursor-pointer"
            >
              Run
            </button>
          </form>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => activateNumberedIndex(1, 'click')}
              className="rounded-full bg-ink/[0.06] hover:bg-ink/10 border border-line px-2 py-0.5 text-[11px] text-ink cursor-pointer"
            >
              Click 1
            </button>
            <button
              type="button"
              onClick={() => activateNumberedIndex(2, 'focus')}
              className="rounded-full bg-ink/[0.06] hover:bg-ink/10 border border-line px-2 py-0.5 text-[11px] text-ink cursor-pointer"
            >
              Focus 2
            </button>
          </div>
          <button
            type="button"
            aria-label="Close numbered controls"
            onClick={closeNumberedOverlay}
            className="rounded-full bg-ink/[0.06] hover:bg-ink/10 p-1 text-ink-soft cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>

        {/* Allow / Cancel Safety Banner for mutating or sensitive actions */}
        {pendingSafetyConfirm && (
          <div
            data-testid="overlay-safety-banner"
            role="alertdialog"
            aria-label="Overlay action safety confirmation"
            className="rounded-2xl smoke border border-ink/50 px-3.5 py-2 flex flex-wrap items-center gap-2.5 text-[13px]"
          >
            <ShieldAlert className="h-4 w-4 text-ink-soft shrink-0" />
            <span className="text-ink font-medium">{pendingSafetyConfirm.message}</span>
            <button
              type="button"
              data-testid="overlay-safety-allow"
              onClick={() => resolveSafetyConfirmation(true)}
              className="btn-primary px-3 py-1 text-[12px] cursor-pointer"
            >
              Allow
            </button>
            <button
              type="button"
              data-testid="overlay-safety-cancel"
              onClick={() => resolveSafetyConfirmation(false)}
              className="rounded-full bg-ink/[0.06] hover:bg-ink/10 border border-line-strong text-ink font-semibold px-3 py-1 text-[12px] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* Crisp bordered numbered badges clamped clear of bottom OmniComposer & ruler */}
      {targets.map((target) => (
        <button
          key={`${target.id}-${target.index}`}
          type="button"
          data-testid={`overlay-badge-${target.index}`}
          onClick={() => activateNumberedIndex(target.index, 'click')}
          style={{ left: `${target.rect.x}px`, top: `${target.rect.y}px` }}
          title={`#${target.index}: ${target.label}`}
          className="pointer-events-auto absolute h-6 min-w-[24px] px-1.5 rounded-full bg-surface border-2 border-ink/50 text-ink font-mono-tabular text-[12px] font-bold shadow-lift hover:bg-line-strong hover:text-ink transition cursor-pointer flex items-center justify-center"
        >
          {target.index}
        </button>
      ))}
    </div>
  );
});
