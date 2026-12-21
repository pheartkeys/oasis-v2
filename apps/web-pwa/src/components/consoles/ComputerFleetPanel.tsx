import React, { useEffect } from 'react';
import { Activity, Cloud, Cpu, Laptop, Pause, Play, RefreshCw, ShieldCheck, Square, X } from 'lucide-react';
import type { ComputerNodeTarget, ComputerTaskKind } from '@oasis/shared';
import { useLayer8Store } from '../../state/useLayer8Store';

const TASK_ROWS: ReadonlyArray<{ kind: ComputerTaskKind; label: string }> = [
  { kind: 'scout_verify', label: 'Scout DOM Verify' },
  { kind: 'dom_distill', label: 'Tier X Distillation' },
  { kind: 'awardwallet_sync', label: 'AwardWallet Sync' },
  { kind: 'price_watch', label: '24/7 Price & 61d Churn Watch' },
  { kind: 'browser_autofill', label: 'Isolated Browser Autofill' },
];

export const ComputerFleetPanel = React.memo(function ComputerFleetPanel() {
  const open = useLayer8Store((s) => s.fleetPanelOpen);
  const setOpen = useLayer8Store((s) => s.setFleetPanelOpen);
  const globalTarget = useLayer8Store((s) => s.globalTarget);
  const taskTargets = useLayer8Store((s) => s.taskTargets);
  const failoverEnabled = useLayer8Store((s) => s.failoverEnabled);
  const nodes = useLayer8Store((s) => s.nodes);
  const latestPipFrame = useLayer8Store((s) => s.latestPipFrame);
  const setGlobalTarget = useLayer8Store((s) => s.setGlobalTarget);
  const setTaskTarget = useLayer8Store((s) => s.setTaskTarget);
  const setFailoverEnabled = useLayer8Store((s) => s.setFailoverEnabled);
  const pauseFleetNode = useLayer8Store((s) => s.pauseFleetNode);
  const resumeFleetNode = useLayer8Store((s) => s.resumeFleetNode);
  const terminateFleetSession = useLayer8Store((s) => s.terminateFleetSession);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  return (
    <div
      role="dialog" aria-modal="true" aria-label="Hybrid Computer Fleet (Local / Cloud)" data-testid="computer-fleet-panel"
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4"
    >
      <div
        data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[820px] max-h-[88vh] flex flex-col overflow-hidden rounded-[22px] bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.72)] text-[12px]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/20 border border-sky-400/45 text-sky-300">
              <Cpu className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[14px] font-bold text-white leading-tight">Hybrid Computer Fleet · Local Machine ↔ Always-On Cloud</h2>
              <div className="text-[10.5px] text-zinc-400 font-mono-tabular">Zero-Knowledge Credential Isolation · Live PIP Telemetry · Auto-Failover</div>
            </div>
          </div>
          <button type="button" aria-label="Close Computer Fleet Panel" onClick={() => setOpen(false)}
            className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/45 border border-white/12 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-zinc-300 mr-1">Global Target:</span>
              <button type="button" data-testid="fleet-global-target-local" onClick={() => setGlobalTarget('local_machine')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  globalTarget === 'local_machine' ? 'bg-amber-400 text-[#090A0F]' : 'bg-white/[0.08] text-zinc-300 hover:text-white'
                }`}
              >
                <Laptop className="h-3.5 w-3.5" /> Local Machine
              </button>
              <button type="button" data-testid="fleet-global-target-cloud" onClick={() => setGlobalTarget('cloud_computer')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  globalTarget === 'cloud_computer' ? 'bg-sky-400 text-[#090A0F]' : 'bg-white/[0.08] text-zinc-300 hover:text-white'
                }`}
              >
                <Cloud className="h-3.5 w-3.5" /> Always-On Cloud Computer
              </button>
            </div>
            <button type="button" data-testid="fleet-failover-toggle" onClick={() => setFailoverEnabled(!failoverEnabled)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] font-semibold cursor-pointer border ${
                failoverEnabled ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45' : 'bg-white/[0.06] text-zinc-400 border-white/12'
              }`}
            >
              <RefreshCw className="h-3 w-3" /> Local ↔ Cloud Failover: {failoverEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {nodes.map((node) => {
              const isCloud = node.target === 'cloud_computer';
              const isPaused = node.status === 'paused';
              return (
                <div key={node.target} data-testid={`fleet-node-card-${node.target}`}
                  className={`rounded-2xl bg-white/[0.04] border p-4 space-y-3 ${globalTarget === node.target ? 'border-amber-400/50' : 'border-white/12'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {isCloud ? <Cloud className="h-4 w-4 text-sky-400 shrink-0" /> : <Laptop className="h-4 w-4 text-amber-400 shrink-0" />}
                      <span className="font-bold text-white truncate">{isCloud ? 'Always-On Cloud Computer' : 'Local Machine'}</span>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      node.status === 'online' ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                        : isPaused ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40' : 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                    }`}>{node.status}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 font-mono-tabular text-[11px]">
                    <div className="rounded-xl bg-black/45 border border-white/10 px-2.5 py-2">
                      <div className="text-[9.5px] text-zinc-400">CPU Load</div>
                      <div className="text-[13px] font-bold text-white">{node.cpuPct}%</div>
                    </div>
                    <div className="rounded-xl bg-black/45 border border-white/10 px-2.5 py-2">
                      <div className="text-[9.5px] text-zinc-400">Token Trickle</div>
                      <div className="text-[13px] font-bold text-amber-300">{node.tokensPerMin.toLocaleString()} tok/m</div>
                    </div>
                  </div>

                  <div className="truncate font-mono-tabular text-[10px] text-zinc-400">{node.endpointUrl}</div>

                  <div className="space-y-1">
                    <div className="text-[10px] font-semibold text-zinc-300">Active Duties ({node.activeDuties.length})</div>
                    {node.activeSessionIds.length === 0 ? (
                      <div className="text-[10.5px] text-zinc-500">Idle · Ready for Scout or background watch.</div>
                    ) : node.activeSessionIds.map((sid) => (
                      <div key={sid} className="flex items-center justify-between gap-2 rounded-lg bg-black/50 border border-white/10 px-2 py-1 text-[10px]">
                        <span className="truncate font-mono-tabular text-sky-200">{sid}</span>
                        <button type="button" data-testid={`fleet-terminate-${sid}`} onClick={() => terminateFleetSession(sid)}
                          className="inline-flex items-center gap-1 rounded bg-rose-500/25 hover:bg-rose-500/40 px-1.5 py-0.5 text-[9.5px] font-semibold text-rose-200 cursor-pointer"
                        >
                          <Square className="h-2.5 w-2.5" /> Terminate
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 pt-1 border-t border-white/10">
                    <button type="button" data-testid={`fleet-pause-resume-${node.target}`}
                      onClick={() => (isPaused ? resumeFleetNode(node.target) : pauseFleetNode(node.target))}
                      className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/15 border border-white/12 px-3 py-1.5 text-[11px] font-semibold text-zinc-100 cursor-pointer"
                    >
                      {isPaused ? <Play className="h-3.5 w-3.5 text-emerald-300" /> : <Pause className="h-3.5 w-3.5 text-amber-300" />}
                      {isPaused ? 'Resume Node' : 'Pause Node'}
                    </button>
                    <span className="inline-flex items-center gap-1 text-[10px] text-zinc-400">
                      <ShieldCheck className="h-3 w-3 text-emerald-400" /> Vault secrets stay isolated
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl bg-black/45 border border-white/12 p-3.5 space-y-2">
            <div className="text-[11px] font-semibold text-white">Per-Task Execution Routing Overrides</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {TASK_ROWS.map((row) => (
                <div key={row.kind} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5">
                  <span className="text-[11px] text-zinc-200 truncate">{row.label}</span>
                  <select data-testid={`fleet-task-override-${row.kind}`} value={taskTargets[row.kind] ?? ''}
                    onChange={(e) => setTaskTarget(row.kind, e.target.value ? (e.target.value as ComputerNodeTarget) : null)}
                    className="rounded-lg bg-[#090A0F] border border-white/15 px-2 py-1 text-[10.5px] text-amber-200 outline-none"
                  >
                    <option value="">Follow Global</option>
                    <option value="local_machine">Local Machine</option>
                    <option value="cloud_computer">Cloud 24/7</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {latestPipFrame && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-500/10 border border-sky-400/35 px-3.5 py-2 text-[11px]">
              <div className="flex items-center gap-2 min-w-0">
                <Activity className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                <span className="truncate text-sky-100">
                  Latest PIP ({latestPipFrame.nodeTarget === 'cloud_computer' ? 'Cloud 24/7' : 'Local'}):{' '}
                  <strong>{latestPipFrame.title}</strong> — {latestPipFrame.statusMessage}
                </span>
              </div>
              <button type="button" onClick={() => terminateFleetSession(latestPipFrame.sessionId)}
                className="rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 px-2 py-0.5 text-[10px] font-semibold text-rose-200 cursor-pointer"
              >
                End Session
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
