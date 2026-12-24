import React from 'react';
import { CircleAlert } from 'lucide-react';
import { SUBSCRIPTION_IDS, SUBSCRIPTION_META, type SubscriptionId, type SubscriptionInfo } from '@oasis/shared';
import { getSubscriptionsBridge, isChecking, useCommandModelsStore } from '../../state/useCommandModelsStore';
import { PANEL_HEADING } from '../hud/HudMenu';
import { TOUCH } from './ModelPicker';

type RowAction = 'connect' | 'disconnect' | 'installConnector' | 'recheck';

/** What a row says and the one thing its button does. */
function describe(id: SubscriptionId, info: SubscriptionInfo | undefined): { state: string; button?: string; action?: RowAction; note?: string } {
  const { app } = SUBSCRIPTION_META[id];
  switch (info?.status) {
    case 'ready': {
      const n = info.models.length;
      return { state: `Ready · ${n} ${n === 1 ? 'model' : 'models'}`, button: 'Disconnect', action: 'disconnect' };
    }
    case 'available':
      return { state: 'Found on this Mac', button: 'Connect', action: 'connect' };
    case 'signed_out':
      return { state: 'Signed out', button: 'Sign in', action: 'connect' };
    case 'needs_connector':
      return {
        state: 'Needs a small connector',
        button: 'Add connector',
        action: 'installConnector',
        note: `Add connector downloads ${info.connector ? `${info.connector.name} ${info.connector.version}` : 'a small helper program'} from npm (registry.npmjs.org) into Oasis's own folder.`,
      };
    case 'not_installed':
      return { state: `${app} isn't on this Mac`, button: 'Try again', action: 'recheck', note: `Install ${app} and sign in to it, then try again.` };
    case 'error':
      return { state: 'Something went wrong', button: 'Try again', action: 'connect' };
    default:
      return { state: 'Not found' };
  }
}

const BUTTON = `h-7 shrink-0 px-3 text-[12px] cursor-pointer aria-disabled:opacity-45 ${TOUCH}`;

export const SubscriptionsPart = React.memo(function SubscriptionsPart() {
  const subscriptions = useCommandModelsStore((s) => s.subscriptions);
  const loaded = useCommandModelsStore((s) => s.loaded);
  const listError = useCommandModelsStore((s) => s.listError);
  const busy = useCommandModelsStore((s) => s.busy);
  const checking = useCommandModelsStore((s) => s.checking);
  const errors = useCommandModelsStore((s) => s.errors);
  const hasBridge = getSubscriptionsBridge() !== null;

  const rows = SUBSCRIPTION_IDS.map((id) => {
    const info = subscriptions.find((s) => s.id === id);
    // Not looked for yet, or connected with its models still coming (the first seconds of every launch):
    // nothing to say or press until its own check settles.
    const loading = isChecking(info, checking);
    return { id, info, loading, ...describe(id, info), ...(loading ? { button: undefined, action: undefined } : {}) };
  });
  // One coral button at most: the first thing to do when nothing is connected yet.
  const noneReady = !subscriptions.some((s) => s.status === 'ready');
  const mainId = noneReady ? rows.find((r) => r.action && r.action !== 'recheck' && r.action !== 'disconnect')?.id : undefined;

  const run = (id: SubscriptionId, action: RowAction) => {
    const store = useCommandModelsStore.getState();
    if (store.busy[id]) return; // the button stays focusable while it works, so it guards itself
    void store[action](id);
  };

  return (
    <section aria-labelledby="ai-models-subscriptions" data-testid="ai-models-subscriptions">
      <h3 id="ai-models-subscriptions" className={PANEL_HEADING}>Subscriptions</h3>
      {!hasBridge && (
        <p data-testid="ai-models-needs-mac-app" className="mb-1.5 text-[12px] text-ink-soft">
          Connecting your own subscriptions needs the Oasis Mac app. Here in the browser Oasis uses its built-in answers, and everything else works.
        </p>
      )}
      {listError && (
        <p role="alert" className="mb-1.5 flex flex-wrap items-center gap-2 text-[12px] text-rose-800">
          {listError}
          <button type="button" onClick={() => void useCommandModelsStore.getState().refresh()} className={`btn-glass ${BUTTON}`}>
            Check again
          </button>
        </p>
      )}

      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {rows.map(({ id, info, loading, state, button, action, note }) => {
          const working = busy[id] === true;
          const problem = errors[id] ?? (info?.status === 'error' ? info.detail : null);
          // The download notice always shows, whatever else the Mac app has to say about this row.
          const detail = info?.detail && info.detail !== problem ? info.detail : null;
          return (
            <li key={id} data-testid={`subscription-row-${id}`} className="px-3 py-1.5">
              {/* Phone: name, state, button, then the hint on its own line. Wider: name, hint, state, button. */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <span className="text-[13px] font-semibold text-ink">{SUBSCRIPTION_META[id].name}</span>
                <span className="order-last basis-full text-[11px] text-ink-soft sm:order-none sm:flex-1 sm:basis-0">
                  Uses {SUBSCRIPTION_META[id].app} with your own sign-in.
                </span>
                {hasBridge && (
                  <span className="inline-flex flex-1 items-center gap-1.5 text-[12px] text-ink sm:flex-none" aria-live="polite">
                    {info?.status === 'ready' && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-emerald-700" />}
                    {working ? 'Working…' : loading || checking[id] ? 'Checking…' : loaded ? state : listError ? 'Not checked' : 'Checking…'}
                  </span>
                )}
                {hasBridge && button && action && (
                  <button
                    type="button"
                    aria-disabled={working}
                    aria-label={`${button} ${SUBSCRIPTION_META[id].name}`}
                    onClick={() => run(id, action)}
                    className={`${id === mainId ? 'btn-primary' : 'btn-glass'} ${BUTTON}`}
                  >
                    {button}
                  </button>
                )}
              </div>
              {problem && (
                <p role="alert" className="mt-0.5 flex items-start gap-1.5 text-[12px] text-rose-800">
                  <CircleAlert aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700" />
                  {problem}
                </p>
              )}
              {hasBridge && note && <p data-testid={`subscription-note-${id}`} className="mt-0.5 text-[11px] text-ink-soft">{note}</p>}
              {hasBridge && detail && <p className="mt-0.5 text-[11px] text-ink-soft">{detail}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
});
