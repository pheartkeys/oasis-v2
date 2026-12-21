import React, { useMemo, useState } from 'react';
import { AlertTriangle, Bot, CheckCircle2, Maximize2, Minimize2, ShieldAlert, X } from 'lucide-react';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useSpatialStore } from '../../state/useSpatialStore';

interface DesktopScoutBridge {
  scout?: { setHumanAssist?: (enabled: boolean) => unknown };
}

export const ScoutBotPipMonitor = React.memo(function ScoutBotPipMonitor() {
  const open = useLayer4Store((s) => s.scoutPipOpen);
  const setScoutPipOpen = useLayer4Store((s) => s.setScoutPipOpen);
  const runScoutAudit = useLayer4Store((s) => s.runScoutAudit);
  const triggerScoutWafDemo = useLayer4Store((s) => s.triggerScoutWafDemo);
  const resolveScoutHumanAssist = useLayer4Store((s) => s.resolveScoutHumanAssist);
  const setScoutTokenBudget = useLayer4Store((s) => s.setScoutTokenBudget);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const items = useSpatialStore((s) => s.items);
  const focusedItemId = useSpatialStore((s) => s.focusedItemId);
  const ctx = useLayer4Store((s) => s.contexts[activeTripId]);

  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);

  const targetItem = useMemo(
    () => items.find((i) => i.id === focusedItemId) ?? items[0],
    [focusedItemId, items],
  );

  if (!open) return null;

  const humanAssistPending = ctx?.scoutHumanAssistPending ?? false;
  const budget = ctx?.scoutTokenBudget ?? 2400;
  const findings = Object.values(ctx?.scoutFindings ?? {}).sort((a, b) => b.verifiedAt - a.verifiedAt);
  const isExpanded = expanded || humanAssistPending;

  const statusLabel = humanAssistPending
    ? 'Paused: Human Assist Required'
    : busy
      ? 'Auditing'
      : 'Idle';

  const handleToggleHumanAssist = () => {
    const next = !isExpanded;
    setExpanded(next);
    if (typeof window !== 'undefined') {
      (window as unknown as { oasisDesktop?: DesktopScoutBridge }).oasisDesktop?.scout?.setHumanAssist?.(next);
    }
  };

  return (
    <aside
      aria-label="Sandboxed Scout Workbot PIP Monitor"
      data-testid="scout-bot-pip"
      style={{
        width: isExpanded ? '480px' : '268px',
        height: isExpanded ? '380px' : '172px',
      }}
      className="fixed bottom-24 right-4 z-40 flex flex-col justify-between overflow-hidden rounded-2xl bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_20px_54px_rgba(0,0,0,0.72)] p-3 text-[11px] transition-[width,height] duration-200"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Bot className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span className="font-semibold text-white truncate">Scout Workbot</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold truncate ${
              humanAssistPending
                ? 'bg-rose-500/25 text-rose-200 border border-rose-400/45'
                : busy
                  ? 'bg-amber-400/20 text-amber-200'
                  : 'bg-emerald-500/15 text-emerald-200'
            }`}
          >
            {statusLabel}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title="Interactive Human-Assist / Solve CAPTCHA"
            aria-label="Toggle Interactive Human-Assist"
            onClick={handleToggleHumanAssist}
            className="rounded-lg bg-white/10 p-1 text-zinc-300 hover:text-white cursor-pointer"
          >
            {isExpanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
          </button>
          <button
            type="button"
            aria-label="Close Scout PIP"
            onClick={() => setScoutPipOpen(false)}
            className="rounded-lg bg-white/10 p-1 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Token-Bucket Pacer Slider */}
      <div className="flex items-center gap-2 font-mono-tabular text-[10px]">
        <span className="text-zinc-400 whitespace-nowrap">Pacer: {budget.toLocaleString()} tok/m</span>
        <input
          type="range"
          min={1000}
          max={5000}
          step={200}
          value={budget}
          onChange={(e) => setScoutTokenBudget(Number(e.target.value))}
          className="flex-1 accent-amber-400 h-1 cursor-pointer"
        />
      </div>

      {/* Live Findings Ticker */}
      <div className="flex-1 min-h-0 overflow-y-auto oasis-scroll my-1 space-y-1">
        {findings.length === 0 ? (
          <div className="text-[10px] text-zinc-400 truncate">
            Zero-Tool Tier X DOM distiller (&lt;=900 tok/page). Ready to verify fees &amp; specs.
          </div>
        ) : (
          findings.slice(0, isExpanded ? 5 : 1).map((f) => (
            <div
              key={f.taskId}
              className="flex items-center justify-between gap-1.5 rounded-lg bg-black/45 border border-white/10 px-2 py-1"
            >
              <span className="inline-flex items-center gap-1 text-emerald-200 truncate">
                <CheckCircle2 className="h-3 w-3 text-emerald-400 shrink-0" />
                <span className="truncate">{f.badgeText}</span>
              </span>
              <span className="font-mono-tabular text-[9.5px] text-zinc-400 shrink-0">
                {f.tokensUsed}&lt;=900t
              </span>
            </div>
          ))
        )}

        {/* Expanded Interactive Human-Assist Panel (Never auto-bypasses CAPTCHAs) */}
        {isExpanded && (
          <div className="mt-2 rounded-xl bg-rose-500/10 border border-rose-400/40 p-3 space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-rose-200">
              <ShieldAlert className="h-4 w-4 text-rose-400" />
              Interactive Human-Assist · WAF / CAPTCHA Gate
            </div>
            <p className="text-[11px] text-zinc-300 leading-snug">
              Sandboxed Scout strictly halts on Cloudflare Turnstile, reCAPTCHA, or bot challenges and never attempts automated bypass. Complete human verification directly, then resume distillation.
            </p>
            {humanAssistPending ? (
              <button
                type="button"
                onClick={async () => {
                  setBusy(true);
                  await resolveScoutHumanAssist();
                  setBusy(false);
                }}
                className="oasis-amber-btn w-full rounded-xl px-3 py-2 text-[11.5px] cursor-pointer"
              >
                Confirm Human Verification Complete — Resume Scout
              </button>
            ) : (
              <div className="inline-flex items-center gap-1 text-[10.5px] text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> No active CAPTCHA block.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-1.5 pt-1 border-t border-white/10">
        <button
          type="button"
          disabled={busy || humanAssistPending || !targetItem}
          onClick={async () => {
            if (!targetItem) return;
            setBusy(true);
            await runScoutAudit(targetItem);
            setBusy(false);
          }}
          className="flex-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/45 px-2 py-1 text-[10px] font-semibold text-amber-200 whitespace-nowrap cursor-pointer"
        >
          Audit Card
        </button>
        <button
          type="button"
          disabled={busy || !targetItem}
          onClick={async () => {
            if (!targetItem) return;
            setBusy(true);
            await triggerScoutWafDemo(targetItem);
            setBusy(false);
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-white/[0.08] hover:bg-white/15 border border-white/12 px-2 py-1 text-[10px] text-zinc-200 whitespace-nowrap cursor-pointer"
        >
          <AlertTriangle className="h-3 w-3 text-rose-400" />
          WAF Pause Sim
        </button>
      </div>
    </aside>
  );
});
