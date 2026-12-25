import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  COMMAND_KINDS,
  NO_TOOLS,
  suggestedEffort,
  type CommandKind,
  type CommandModelChoice,
  type SubscriptionEffort,
  type SubscriptionInfo,
} from '@oasis/shared';
import {
  getSubscriptionsBridge,
  resolveChoices,
  stillListing,
  useCommandModelsStore,
  type ResolvedChoice,
  isChecking,
} from '../../state/useCommandModelsStore';
import { PANEL_HEADING } from '../hud/HudMenu';
import { ModelPicker, TOUCH } from './ModelPicker';

const KIND_META: Record<CommandKind, { name: string; hint: string }> = {
  voice: { name: 'Voice', hint: 'Quick spoken answers' },
  utility: { name: 'Everyday', hint: 'Typed requests and changes to your view' },
  reasoning: { name: 'Deep thinking', hint: 'Hard trade-offs, group plans, points' },
};

type TryResult = { state: 'running' } | { state: 'done'; text: string; timing: string | null } | { state: 'failed' };

const SMALL = `h-7 shrink-0 px-3 text-[12px] cursor-pointer ${TOUCH}`;

function KindRow({ kind, resolved, ready }: { kind: CommandKind; resolved: ResolvedChoice; ready: readonly SubscriptionInfo[] }) {
  const { name, hint } = KIND_META[kind];
  const { choice, source } = resolved;
  const setChoice = useCommandModelsStore((s) => s.setChoice);
  /** The saved pick's subscription is connected and its models are still on their way. */
  const pickLoading = useCommandModelsStore((s) => stillListing(s) || isChecking(s.subscriptions.find((i) => i.id === s.saved[kind]?.subscription), s.checking));
  const [efforts, setEfforts] = useState<SubscriptionEffort[]>([]);
  const [tried, setTried] = useState<TryResult | null>(null);
  /** The test that is running now. A reply to any other request is for a model no longer shown here. */
  const requestRef = useRef<string | null>(null);
  const rowRef = useRef<HTMLLIElement>(null);
  const subscription = choice?.subscription;
  const modelId = choice?.modelId;
  const pickedEffort = efforts.find((e) => e.id === choice?.effort);
  const suggested = suggestedEffort(kind, efforts);

  useEffect(() => {
    setEfforts([]);
    setTried(null);
    const bridge = getSubscriptionsBridge();
    if (!bridge || !subscription || !modelId) return;
    let current = true;
    bridge.efforts(subscription, modelId).then(
      (list) => current && setEfforts(Array.isArray(list) ? list.filter((e) => e && typeof e.id === 'string' && typeof e.name === 'string') : []),
      () => {}, // no effort picker is the right result when a provider can't say
    );
    // The model changed, its subscription went away or the screen closed: stop a test that is still running.
    return () => {
      current = false;
      const running = requestRef.current;
      requestRef.current = null;
      if (running) void bridge.cancel(running).catch(() => {});
    };
  }, [subscription, modelId]);

  const tryIt = async (c: CommandModelChoice) => {
    const bridge = getSubscriptionsBridge();
    if (!bridge || requestRef.current) return;
    const requestId = crypto.randomUUID();
    requestRef.current = requestId;
    const mine = () => requestRef.current === requestId;
    setTried({ state: 'running' });
    try {
      const res = await bridge.prompt({
        requestId,
        choice: c,
        system: `${NO_TOOLS}\nThis is a quick connection test. Reply with one short, friendly sentence.`,
        text: 'Say hello.',
        timeoutMs: 30_000,
      });
      const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
      const timing =
        typeof res.firstTokenMs === 'number' ? `First word in ${seconds(res.firstTokenMs)}`
        : typeof res.totalMs === 'number' ? `Answered in ${seconds(res.totalMs)}`
        : null;
      if (!mine()) return;
      if (!res.ok || typeof res.text !== 'string' || !res.text.trim()) setTried({ state: 'failed' });
      else setTried({ state: 'done', text: res.text.trim().slice(0, 280), timing });
    } catch {
      if (mine()) setTried({ state: 'failed' });
    } finally {
      if (mine()) requestRef.current = null;
    }
  };

  return (
    <li ref={rowRef} data-testid={`command-model-${kind}`} className="px-3 py-2">
      <div className="grid items-start gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-semibold text-ink">{name}</span>
            {choice && source === 'suggested' && (
              <span className="rounded-full border border-line px-1.5 text-[11px] leading-5 text-ink-soft">Suggested</span>
            )}
          </div>
          <div className="text-[11px] text-ink-soft">{hint}</div>
        </div>

        {choice ? (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 pointer-coarse:gap-y-3">
            <ModelPicker
              label={`${name} model`}
              subscriptions={ready}
              value={choice}
              onPick={(next) => setChoice(kind, next)}
              testId={`command-model-${kind}-picker`}
            />
            {efforts.length > 0 && (
              <select
                aria-label={`${name} effort`}
                data-testid={`command-model-${kind}-effort`}
                value={(pickedEffort ?? suggested)?.id ?? ''}
                onChange={({ target: { value } }) => setChoice(kind, { subscription: choice.subscription, modelId: choice.modelId, ...(value && value !== suggested?.id ? { effort: value } : {}) })}
                className="btn-glass h-8 max-w-[11rem] cursor-pointer px-2.5 text-[12px] pointer-coarse:h-10"
              >
                {!suggested && <option value="">Usual effort</option>}
                {efforts.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}{e === suggested && ' (suggested)'}</option>
                ))}
              </select>
            )}
            <button
              type="button"
              data-testid={`command-model-${kind}-try`}
              aria-label={`Try the ${name.toLowerCase()} model`}
              aria-disabled={tried?.state === 'running'}
              onClick={() => void tryIt(choice)}
              className={`btn-glass aria-disabled:opacity-45 ${SMALL}`}
            >
              {tried?.state === 'running' ? 'Asking…' : 'Try it'}
            </button>
          </div>
        ) : (
          <span className="text-[12px] text-ink-soft">Built-in answers</span>
        )}
      </div>

      {source === 'unavailable' && (
        <p data-testid={`command-model-${kind}-note`} className="mt-1 text-[12px] text-ink-soft">
          {pickLoading
            ? 'Checking your subscription… The model you picked comes back in a moment.'
            : choice
              ? "The model you picked isn't available right now, so Oasis is using this one. Your pick comes back when it does."
              : "The model you picked needs a subscription that isn't connected right now, so Oasis is using its built-in answers. Your pick comes back when it does."}
        </p>
      )}
      {choice && source === 'chosen' && (
        <button
          type="button"
          onClick={() => {
            setChoice(kind, null);
            rowRef.current?.querySelector('button')?.focus(); // this link is about to go, so hand focus to the picker
          }}
          className="mt-1 cursor-pointer text-[11px] text-ink-soft underline underline-offset-2 hover:text-ink pointer-coarse:min-h-10">
          Use the suggestion instead
        </button>
      )}
      <div aria-live="polite" data-testid={`command-model-${kind}-result`}>
        {tried?.state === 'done' && (
          <p className="mt-1.5 rounded-xl bg-sunk px-2.5 py-1.5 text-[12px] text-ink">
            “{tried.text}”
            {tried.timing && <span className="ml-2 whitespace-nowrap text-ink-soft font-mono-tabular">{tried.timing}</span>}
          </p>
        )}
        {tried?.state === 'failed' && (
          <p className="mt-1.5 text-[12px] text-rose-800">No reply this time. Check the subscription above is ready, then try again.</p>
        )}
      </div>
    </li>
  );
}

export const CommandModelsPart = React.memo(function CommandModelsPart() {
  const subscriptions = useCommandModelsStore((s) => s.subscriptions);
  const saved = useCommandModelsStore((s) => s.saved);
  const resolved = useMemo(() => resolveChoices(subscriptions, saved), [subscriptions, saved]);
  const ready = useMemo(() => subscriptions.filter((s) => s.status === 'ready'), [subscriptions]);
  const anyChecking = useCommandModelsStore((s) => stillListing(s) || s.subscriptions.some((i) => isChecking(i, s.checking)));

  return (
    <section aria-labelledby="ai-models-kinds" data-testid="ai-models-kinds">
      <h3 id="ai-models-kinds" className={PANEL_HEADING}>Which model does what</h3>
      {ready.length === 0 && (
        <p className="mb-1.5 text-[12px] text-ink-soft">
          {anyChecking
            ? 'Oasis is checking your subscriptions. Until it knows, it uses its built-in answers.'
            : 'Connect a subscription to choose a model for each kind of request. Until then Oasis uses its built-in answers.'}
        </p>
      )}
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {COMMAND_KINDS.map((kind) => (
          <KindRow key={kind} kind={kind} resolved={resolved[kind]} ready={ready} />
        ))}
      </ul>
    </section>
  );
});
