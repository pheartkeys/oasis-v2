import React, { useEffect, useRef, useState } from 'react';
import { Square, X } from 'lucide-react';
import { stopOasis } from '../../flight/askOasis';
import { undoFlight } from '../../flight/flightRecord';
import { acceptOffer } from '../../flight/runFlight';
import { useReplyStore, type ReplyState } from '../../flight/useReplyStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';

// Labels wrap: whatever a tap does must be readable before the tap.
const ACTION = 'btn-glass min-h-6 max-w-full rounded-[13px]! px-2.5 py-0.5 text-left text-[12px] leading-snug font-medium cursor-pointer';
const ACTIONS = 'flex flex-wrap gap-1.5 py-0.5 pointer-coarse:gap-y-4 pointer-coarse:py-2';
const ROUND = 'btn-glass flex h-6 w-6 shrink-0 items-center justify-center cursor-pointer';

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
          <div className="flex min-w-0 flex-1 flex-col gap-1 py-0.5 sm:flex-row sm:gap-2">
            {/* A long answer scrolls, so it leaves the cards, the tabs and the search in view. Undo stays put beside it. */}
            <div data-testid="reply-scroll" className="oasis-scroll max-h-27 min-w-0 space-y-1 overflow-y-auto overscroll-contain empty:hidden sm:flex-1">
              {(text || status !== 'done') && (
                <p className="whitespace-pre-line break-words leading-snug">
                  {status === 'stopped' ? 'Stopped' : text || waiting}
                  {status === 'thinking' && <span aria-hidden="true" className="ml-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-white" />}
                </p>
              )}
              {status === 'done' && (text || note) && (
                <p data-testid="reply-source" className="text-[12px] leading-snug text-ink-soft">{whoAnswered(reply)}</p>
              )}
              {(offers.length > 0 || hint) && (
                <div className={ACTIONS}>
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
            {did.length > 0 && (
              <div className="shrink-0 pointer-coarse:max-sm:py-2">
                <button type="button" title={did.join(', ')} onClick={andBack(undoFlight)} className={ACTION}>Undo changes</button>
              </div>
            )}
          </div>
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
      )}
    </>
  );
});
