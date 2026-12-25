import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Square, X } from 'lucide-react';
import { stopOasis } from '../../flight/askOasis';
import { undoFlight } from '../../flight/flightRecord';
import { acceptOffer } from '../../flight/runFlight';
import { useReplyStore, type ReplyState } from '../../flight/useReplyStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';

// Labels wrap: whatever a tap does must be readable before the tap.
const ACTION = 'btn-glass min-h-6 max-w-full rounded-[13px]! px-2.5 py-0.5 text-left text-[12px] leading-snug font-medium cursor-pointer';
// The padding leaves room for focus rings and touch areas, which a scroll area would cut off.
const ACTIONS = 'oasis-scroll relative -m-1 flex max-h-18.5 shrink-0 flex-wrap gap-1.5 overflow-y-auto overscroll-contain p-1 sm:max-h-27 pointer-coarse:-mt-2 pointer-coarse:gap-y-4 pointer-coarse:py-2';
const ROUND = 'btn-glass flex h-6 w-6 shrink-0 items-center justify-center cursor-pointer';

/** Two rows of buttons at most, one when they are tall. If there are more, the next row shows its top edge, so people see that it scrolls. */
function showRows(el: HTMLElement): void {
  el.style.maxHeight = '';
  const room = parseFloat(getComputedStyle(el).maxHeight);
  const [, second, third] = [...new Set([...el.children].map((b) => (b as HTMLElement).offsetTop))];
  if (!second || (!third && el.scrollHeight <= room)) return;
  el.style.maxHeight = `${(third && third + 10 <= room ? third : second) + 10}px`;
}

const whoAnswered = ({ model, note }: ReplyState) => [model ?? 'Built-in answer', note].filter(Boolean).join('. ');

/** The whole answer in one go, for a screen reader: the words, who wrote them, what changed and what can be tapped. */
function spokenSummary(s: ReplyState): string {
  if (s.status === 'stopped') return 'Stopped';
  if (s.status !== 'done') return '';
  return [
    s.text,
    s.text && whoAnswered(s),
    s.did.length > 0 && `Changed: ${s.did.join(', ')}. You can undo this`,
    s.offers.length > 0 && `You can choose: ${s.offers.map((o) => o.label).join('. ')}`,
  ].filter(Boolean).map((part) => String(part).replace(/[.\s]*$/, '.')).join(' ');
}

/** A button that goes away with its tap would leave the keyboard nowhere. On touch this would pop up the on-screen keyboard. */
function backToTyping(e: React.MouseEvent): void {
  if (e.detail && window.matchMedia('(pointer: coarse)').matches) return;
  (document.getElementById('voice-text') ?? document.getElementById('message-text'))?.focus();
}

/** Oasis's answer as it arrives: the words, who answered, and anything that waits for a tap. */
export const ReplyPill = React.memo(function ReplyPill({ className, wordsAbove }: { className: string; wordsAbove: boolean }) {
  const reply = useReplyStore();
  const { status, starting, asking, note, hint, offers, did, dismiss } = reply;
  // When the thread right above has the answer as a message, only what goes with it is left to show here.
  const text = wordsAbove ? '' : reply.text;
  const working = status === 'thinking' || status === 'answering';

  // Said once, when the answer is whole. The growing words are not a live region, or each piece would be read again.
  const [summary, setSummary] = useState('');
  const lastStatus = useRef(status);
  useEffect(() => {
    if (lastStatus.current === status) return;
    lastStatus.current = status;
    setSummary(spokenSummary(useReplyStore.getState()));
  }, [status]);

  useEffect(() => {
    if (status !== 'stopped' || did.length) return;
    const t = window.setTimeout(dismiss, 2500);
    return () => window.clearTimeout(t);
  }, [status, did, dismiss]);

  const actions = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = actions.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    showRows(el);
    const watch = new ResizeObserver(() => requestAnimationFrame(() => showRows(el)));
    watch.observe(el);
    return () => watch.disconnect();
  }, [offers, hint]);

  const close = () => {
    dismiss();
    useGovernanceUiStore.getState().clearGuideHighlights();
  };
  const andBack = (act: () => void) => (e: React.MouseEvent) => {
    act();
    backToTyping(e);
  };
  const waiting = starting ? `Starting ${starting} …` : asking ? `Asking ${asking}` : 'Thinking';

  return (
    <>
      <p aria-live="polite" data-testid="reply-announcement" className="sr-only">{summary}</p>
      {status !== 'idle' && (
        <div data-testid="reply-pill" data-status={status} className={`flex max-w-full items-start gap-2 text-[13px] ${className}`}>
          {/* Low enough to leave the cards, the tabs and the search in view. A long text scrolls, and what a tap can do stays in view under it. */}
          <div className="flex max-h-28 min-w-0 flex-1 flex-col gap-1 pt-0.5 sm:max-h-38">
            <div data-testid="reply-scroll" className="oasis-scroll more-below min-h-0 space-y-1 overflow-y-auto overscroll-contain empty:hidden">
              {(text || status !== 'done') && (
                <p className="whitespace-pre-line break-words leading-snug">
                  {status === 'stopped' ? 'Stopped' : text || waiting}
                  {status === 'thinking' && <span aria-hidden="true" className="ml-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-white" />}
                </p>
              )}
              {status === 'done' && (text || note) && (
                <p data-testid="reply-source" className="text-[12px] leading-snug text-ink-soft">{whoAnswered(reply)}</p>
              )}
            </div>
            {(offers.length > 0 || hint) && (
              <div ref={actions} className={ACTIONS}>
                {offers.map((o) => (
                  <button key={o.id} type="button" onClick={andBack(() => acceptOffer(o.id))} className={ACTION}>{o.label}</button>
                ))}
                {hint && (
                  <button type="button" onClick={() => useGovernanceUiStore.getState().setProviderHubOpen(true)} className={ACTION}>
                    Connect your own AI for fuller answers
                  </button>
                )}
              </div>
            )}
          </div>
          {/* Where the answer is narrow, Undo sits under Stop and close and leaves the buttons its room. */}
          <div className="flex shrink-0 gap-2 @max-md:flex-col-reverse @max-md:items-end @max-md:justify-end @max-md:self-stretch pointer-coarse:@max-md:gap-4">
            {did.length > 0 && (
              <button type="button" title={did.join(', ')} onClick={andBack(undoFlight)} className={`${ACTION} @max-md:mt-auto`}>Undo<span className="@max-md:sr-only"> changes</span></button>
            )}
            {working ? (
              <button type="button" aria-label="Stop" title="Stop (Esc twice)" onClick={andBack(stopOasis)} className={ROUND}>
                <Square className="h-2.5 w-2.5 fill-current" />
              </button>
            ) : (status === 'done' || did.length > 0) && (
              <button type="button" aria-label="Close answer" onClick={andBack(close)} className={ROUND}>
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
});
