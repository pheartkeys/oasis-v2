import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cloud,
  Laptop,
  Maximize2,
  Minimize2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useLayer8Store } from '../../state/useLayer8Store';
import { useSpatialStore } from '../../state/useSpatialStore';

interface DesktopScoutBridge {
  scout?: { setHumanAssist?: (enabled: boolean) => unknown };
}

export const ScoutBotPipMonitor = React.memo(function ScoutBotPipMonitor() {
  const open = useLayer4Store((s) => s.scoutPipOpen);
  const setScoutPipOpen = useLayer4Store((s) => s.setScoutPipOpen);
  const triggerScoutWafDemo = useLayer4Store((s) => s.triggerScoutWafDemo);
  const resolveScoutHumanAssist = useLayer4Store((s) => s.resolveScoutHumanAssist);
  const setScoutTokenBudget = useLayer4Store((s) => s.setScoutTokenBudget);

  const globalTarget = useLayer8Store((s) => s.globalTarget);
  const latestPipFrame = useLayer8Store((s) => s.latestPipFrame);
  const setGlobalTarget = useLayer8Store((s) => s.setGlobalTarget);
  const runFleetScoutAudit = useLayer8Store((s) => s.runFleetScoutAudit);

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
  const isCloud = globalTarget === 'cloud_computer';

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

  const handleToggleNode = () => {
    setGlobalTarget(isCloud ? 'local_machine' : 'cloud_computer');
  };

  return (
    <aside
      aria-label="Sandboxed Scout Workbot PIP Monitor"
      data-testid="scout-bot-pip"
      style={{
        width: isExpanded ? '480px' : '296px',
        height: isExpanded ? '400px' : latestPipFrame ? '218px' : '182px',
      }}
      className="fixed bottom-24 right-4 z-40 flex flex-col justify-between overflow-hidden rounded-2xl bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_20px_54px_rgba(0,0,0,0.72)] p-3 text-[11px] transition-[width,height] duration-200"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Bot className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span className="font-semibold text-white truncate">Scout</span>
          <button
            type="button"
            data-testid="scout-pip-node-toggle"
            title="Switch Scout execution between Local Machine and Cloud 24/7"
            onClick={handleToggleNode}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-semibold cursor-pointer border shrink-0 ${
              isCloud
                ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
                : 'bg-amber-400/20 text-amber-200 border-amber-400/45'
            }`}
          >
            {isCloud ? <Cloud className="h-2.5 w-2.5" /> : <Laptop className="h-2.5 w-2.5" />}
            {isCloud ? 'Cloud 24/7' : 'Local Machine'}
          </button>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold truncate ${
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

      {/* Remote PIP Frame Thumbnail Preview */}
      {latestPipFrame && (
        <div
          data-testid="scout-remote-pip-preview"
          className="flex items-center gap-2 rounded-lg bg-black/55 border border-sky-400/30 px-2 py-1 my-0.5"
        >
          {latestPipFrame.frameDataUrl ? (
            <img
              src={latestPipFrame.frameDataUrl}
              alt={latestPipFrame.title}
              className="h-8 w-12 rounded object-cover border border-white/15 shrink-0"
            />
          ) : (
            <div className="flex h-8 w-12 items-center justify-center rounded bg-sky-500/15 border border-sky-400/30 font-mono-tabular text-[8.5px] text-sky-200 shrink-0">
              {latestPipFrame.nodeTarget === 'cloud_computer' ? 'CLOUD' : 'LOCAL'}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-[10px] font-semibold text-white">{latestPipFrame.title}</div>
            <div className="truncate font-mono-tabular text-[9px] text-zinc-400">{latestPipFrame.statusMessage}</div>
          </div>
        </div>
      )}

      {/* Live Findings Ticker */}
      <div className="flex-1 min-h-0 overflow-y-auto oasis-scroll my-1 space-y-1">
        {findings.length === 0 ? (
          <div className="text-[10px] text-zinc-400 truncate">
            Zero-Tool Tier X DOM distiller (&lt;=900 tok/page). Ready on {isCloud ? 'Cloud 24/7' : 'Local Machine'}.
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
              Sandboxed Scout strictly halts on Cloudflare Turnstile, reCAPTCHA, or bot challenges and never attempts
              automated bypass. Complete human verification directly, then resume distillation.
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
            await runFleetScoutAudit(targetItem);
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
