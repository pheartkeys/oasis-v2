import React, { useLayoutEffect, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import { useReplyStore } from '../../flight/useReplyStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { ReplyPill } from './ReplyPill';

const NOTE = 'flex max-w-full items-center gap-2 text-[12px] leading-snug';
const CLEAR = 'btn-glass shrink-0 px-2.5 py-0.5 cursor-pointer';

/** Where the answer shows: in the voice bar or the open thread when one is in front, else in its own place. */
export function useReplyPlace(): 'voice' | 'thread' | 'dock' {
  const voice = useLayer5Store((s) => s.voiceBarOpen);
  const thread = useGovernanceUiStore((s) => s.threadSheetOpen);
  const covered = useSpatialStore((s) => s.focusedItemId !== null || s.compareOverlayOpen);
  return voice ? 'voice' : thread && !covered ? 'thread' : 'dock';
}

/** The answer and what goes with it: the cards it suggests, and in "Preview only" everything it would change. */
export const ReplyArea = React.memo(function ReplyArea({ className, showSuggested }: { className: string; showSuggested: boolean }) {
  const suggested = useGovernanceUiStore((s) => s.guideHighlightedIds.length);
  const why = useGovernanceUiStore((s) => s.guideRationale);
  const clearSuggested = useGovernanceUiStore((s) => s.clearGuideHighlights);
  const previewOnly = useGovernanceUiStore((s) => s.agentExecutionMode === 'dry_run');
  const preview = useLayer9Store((s) => s.dryRunGhostDiffs);
  const clearPreview = useLayer9Store((s) => s.clearDryRunDiffs);
  const replying = useReplyStore((s) => s.status !== 'idle');
  const posted = useReplyStore((s) => s.posted);
  const talkingIn = useGovernanceUiStore((s) => s.activeComposerTarget);
  const inThread = useReplyPlace() === 'thread';

  return (
    <>
      <ReplyPill className={className} wordsAbove={inThread && posted === talkingIn} />
      {previewOnly && preview.length > 0 && (
        <div data-testid="dryrun-ghost-diff-pill" className={`${NOTE} ${className}`}>
          <p className="oasis-scroll max-h-[20vh] min-w-0 flex-1 overflow-y-auto">
            <strong>Preview ({preview.length}):</strong> {preview.map((d) => d.summary).reverse().join('. ')}
          </p>
          <button type="button" onClick={clearPreview} className={CLEAR}>Clear</button>
        </div>
      )}
      {showSuggested && suggested > 0 && (why !== null || !replying) && (
        <div className={`${NOTE} ${className}`}>
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 flex-1"><strong>{suggested} suggested:</strong> {why ?? 'Good fits for this trip'}</span>
          <button type="button" onClick={clearSuggested} className={CLEAR}>Clear</button>
        </div>
      )}
    </>
  );
});

/**
 * The answer's own place: above the message box and the zoom row, and in front of a card or comparison that a
 * model opens, so Stop and Undo stay in reach. `--reply` is the room it takes, which the open card and the
 * notes leave free.
 */
export const ReplyDock = React.memo(function ReplyDock() {
  const place = useReplyPlace();
  const card = useSpatialStore((s) => s.focusedItemId !== null);
  const comparing = useSpatialStore((s) => s.compareOverlayOpen);
  const panel = useSpatialStore((s) => s.sidePanel !== null);
  const dock = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = dock.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement.style;
    const measure = new ResizeObserver(() => root.setProperty('--reply', el.offsetHeight ? `${el.offsetHeight + 8}px` : '0px'));
    measure.observe(el);
    return () => {
      measure.disconnect();
      root.removeProperty('--reply');
    };
  }, [place]);

  if (place !== 'dock') return null;
  // On a tablet the overview map and the side panel take the right side, so the answer keeps to the left. On a phone held
  // sideways it takes the map's corner instead, because anywhere else it covers the middle card's price.
  const at = comparing
    ? 'bottom-4 sm:bottom-6 [--dock:0rem]'
    : card
      ? 'bottom-4 sm:bottom-6 lg:bottom-[calc(4.5rem+var(--message))] [--dock:0rem]'
      : `bottom-(--hud-above) sm:max-lg:left-2 sm:max-lg:translate-x-0 sm:max-lg:items-start ${panel ? 'sm:max-lg:[--dock:21.5rem]' : 'sideways:left-auto sideways:right-2 sideways:w-[max(14rem,50vw-11rem)]'}`;
  return (
    <div
      ref={dock}
      data-scroll-isolated="true"
      className={`@container dock-center pointer-events-none fixed z-[45] flex w-[min(calc(100vw-var(--dock)-1rem),560px)] flex-col items-center gap-1.5 *:pointer-events-auto ${at}`}
    >
      <ReplyArea showSuggested={!card && !comparing} className="smoke rounded-[18px] py-1 pl-3.5 pr-1.5 @max-md:w-full" />
    </div>
  );
});
