import React, { useEffect } from 'react';
import { Square, X } from 'lucide-react';
import { stopOasis } from '../../flight/askOasis';
import { acceptOffer, undoFlight } from '../../flight/runFlight';
import { useReplyStore } from '../../flight/useReplyStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';

const ACTION = 'btn-glass min-h-6 max-w-full truncate px-2.5 text-[12px] font-medium cursor-pointer';
const ROUND = 'btn-glass flex h-6 w-6 shrink-0 items-center justify-center cursor-pointer';

/** Oasis's answer as it arrives: the words, who answered, and anything that waits for a tap. */
export const ReplyPill = React.memo(function ReplyPill({ className }: { className: string }) {
  const { status, text, asking, model, note, hint, offers, did, dismiss } = useReplyStore();
  const working = status === 'thinking' || status === 'answering';

  useEffect(() => {
    if (status !== 'stopped' || did.length) return;
    const t = window.setTimeout(dismiss, 2500);
    return () => window.clearTimeout(t);
  }, [status, did, dismiss]);

  if (status === 'idle') return null;

  const close = () => {
    dismiss();
    useGovernanceUiStore.getState().clearGuideHighlights();
  };
  const waiting = asking ? `Asking ${asking}` : 'Thinking';
  // The quick model answered, but the one it wanted to hand over to did not.
  const from = model ? (note ? `${model}. Deep thinking didn’t answer.` : model) : note ? `Built-in answer. ${note}` : 'Built-in answer';

  return (
    <div data-testid="reply-pill" data-status={status} className={`flex max-w-full items-start gap-2 text-[13px] ${className}`}>
      <div className="min-w-0 flex-1 space-y-1 py-0.5">
        <p role="status" aria-busy={working} className="oasis-scroll max-h-[30vh] overflow-y-auto whitespace-pre-line break-words leading-snug">
          {status === 'stopped' ? 'Stopped' : text || (working ? waiting : '')}
          {status === 'thinking' && <span aria-hidden="true" className="ml-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-white" />}
        </p>
        {status === 'done' && text && (
          <p data-testid="reply-source" className="text-[12px] leading-snug text-ink-soft">{from}</p>
        )}
        {(offers.length > 0 || did.length > 0 || hint) && (
          <div className="flex flex-wrap gap-1.5 pb-0.5 pt-0.5">
            {offers.map((o) => (
              <button key={o.id} type="button" title={o.label} onClick={() => acceptOffer(o.id)} className={ACTION}>{o.label}</button>
            ))}
            {did.length > 0 && (
              <button type="button" title={did.join(', ')} onClick={undoFlight} className={ACTION}>Undo changes</button>
            )}
            {hint && (
              <button type="button" onClick={() => useGovernanceUiStore.getState().setProviderHubOpen(true)} className={ACTION}>
                Connect your own AI for fuller answers
              </button>
            )}
          </div>
        )}
      </div>
      {working ? (
        <button type="button" aria-label="Stop" title="Stop (Esc twice)" onClick={stopOasis} className={ROUND}>
          <Square className="h-2.5 w-2.5 fill-current" />
        </button>
      ) : (status === 'done' || did.length > 0) && (
        <button type="button" aria-label="Close answer" onClick={close} className={ROUND}>
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
});
