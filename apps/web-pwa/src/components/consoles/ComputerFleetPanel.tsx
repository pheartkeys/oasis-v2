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
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-4"
    >
      <div
        data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[820px] max-h-[88vh] flex flex-col overflow-hidden rounded-[22px] bg-surface backdrop-blur-2xl border border-line shadow-panel text-[13px]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-100 border border-sky-300 text-sky-800">
              <Cpu className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-ink leading-tight">Hybrid Computer Fleet · Local Machine ↔ Always-On Cloud</h2>
              <div className="text-[12px] text-muted font-mono-tabular">Zero-Knowledge Credential Isolation · Live PIP Telemetry · Auto-Failover</div>
            </div>
          </div>
          <button type="button" aria-label="Close Computer Fleet Panel" onClick={() => setOpen(false)}
            className="rounded-full bg-ink/[0.06] p-1.5 text-ink-soft hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface border border-line px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] font-semibold text-ink-soft mr-1">Global Target:</span>
              <button type="button" data-testid="fleet-global-target-local" onClick={() => setGlobalTarget('local_machine')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold cursor-pointer ${
                  globalTarget === 'local_machine' ? 'bg-on text-on-ink' : 'bg-ink/[0.06] text-ink-soft hover:text-ink'
                }`}
              >
                <Laptop className="h-3.5 w-3.5" /> Local Machine
              </button>
              <button type="button" data-testid="fleet-global-target-cloud" onClick={() => setGlobalTarget('cloud_computer')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold cursor-pointer ${
                  globalTarget === 'cloud_computer' ? 'bg-sky-400 text-ink' : 'bg-ink/[0.06] text-ink-soft hover:text-ink'
                }`}
              >
                <Cloud className="h-3.5 w-3.5" /> Always-On Cloud Computer
              </button>
            </div>
            <button type="button" data-testid="fleet-failover-toggle" onClick={() => setFailoverEnabled(!failoverEnabled)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold cursor-pointer border ${
                failoverEnabled ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-sunk text-muted border-line'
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
                  className={`rounded-2xl bg-sunk border p-4 space-y-3 ${globalTarget === node.target ? 'border-ink/50' : 'border-line'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {isCloud ? <Cloud className="h-4 w-4 text-sky-700 shrink-0" /> : <Laptop className="h-4 w-4 text-ink-soft shrink-0" />}
                      <span className="font-bold text-ink truncate">{isCloud ? 'Always-On Cloud Computer' : 'Local Machine'}</span>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      node.status === 'online' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : isPaused ? 'bg-ink/[0.07] text-ink border border-line-strong' : 'bg-rose-100 text-rose-800 border border-rose-300'
                    }`}>{node.status}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 font-mono-tabular text-[12px]">
                    <div className="rounded-xl bg-surface border border-line px-2.5 py-2">
                      <div className="text-[11px] text-muted">CPU Load</div>
                      <div className="text-[14px] font-bold text-ink">{node.cpuPct}%</div>
                    </div>
                    <div className="rounded-xl bg-surface border border-line px-2.5 py-2">
                      <div className="text-[11px] text-muted">Token Trickle</div>
                      <div className="text-[14px] font-bold text-ink">{node.tokensPerMin.toLocaleString()} tok/m</div>
                    </div>
                  </div>

                  <div className="truncate font-mono-tabular text-[11px] text-muted">{node.endpointUrl}</div>

                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-ink-soft">Active Duties ({node.activeDuties.length})</div>
                    {node.activeSessionIds.length === 0 ? (
                      <div className="text-[12px] text-muted">Idle · Ready for Scout or background watch.</div>
                    ) : node.activeSessionIds.map((sid) => (
                      <div key={sid} className="flex items-center justify-between gap-2 rounded-lg bg-surface border border-line px-2 py-1 text-[11px]">
                        <span className="truncate font-mono-tabular text-sky-800">{sid}</span>
                        <button type="button" data-testid={`fleet-terminate-${sid}`} onClick={() => terminateFleetSession(sid)}
                          className="inline-flex items-center gap-1 rounded bg-rose-100 hover:bg-rose-200 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800 cursor-pointer"
                        >
                          <Square className="h-2.5 w-2.5" /> Terminate
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 pt-1 border-t border-line">
                    <button type="button" data-testid={`fleet-pause-resume-${node.target}`}
                      onClick={() => (isPaused ? resumeFleetNode(node.target) : pauseFleetNode(node.target))}
                      className="inline-flex items-center gap-1 rounded-xl bg-ink/[0.06] hover:bg-ink/10 border border-line px-3 py-1.5 text-[12px] font-semibold text-ink cursor-pointer"
                    >
                      {isPaused ? <Play className="h-3.5 w-3.5 text-emerald-800" /> : <Pause className="h-3.5 w-3.5 text-ink" />}
                      {isPaused ? 'Resume Node' : 'Pause Node'}
                    </button>
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                      <ShieldCheck className="h-3 w-3 text-emerald-700" /> Vault secrets stay isolated
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl bg-surface border border-line p-3.5 space-y-2">
            <div className="text-[12px] font-semibold text-ink">Per-Task Execution Routing Overrides</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {TASK_ROWS.map((row) => (
                <div key={row.kind} className="flex items-center justify-between gap-2 rounded-lg bg-sunk border border-line px-2.5 py-1.5">
                  <span className="text-[12px] text-ink truncate">{row.label}</span>
                  <select data-testid={`fleet-task-override-${row.kind}`} value={taskTargets[row.kind] ?? ''}
                    onChange={(e) => setTaskTarget(row.kind, e.target.value ? (e.target.value as ComputerNodeTarget) : null)}
                    className="rounded-lg bg-surface border border-line-strong px-2 py-1 text-[12px] text-ink outline-none"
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
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-50 border border-sky-300 px-3.5 py-2 text-[12px]">
              <div className="flex items-center gap-2 min-w-0">
                <Activity className="h-3.5 w-3.5 text-sky-800 shrink-0" />
                <span className="truncate text-sky-800">
                  Latest PIP ({latestPipFrame.nodeTarget === 'cloud_computer' ? 'Cloud 24/7' : 'Local'}):{' '}
                  <strong>{latestPipFrame.title}</strong> — {latestPipFrame.statusMessage}
                </span>
              </div>
              <button type="button" onClick={() => terminateFleetSession(latestPipFrame.sessionId)}
                className="rounded-lg bg-rose-100 hover:bg-rose-200 border border-rose-300 px-2 py-0.5 text-[11px] font-semibold text-rose-800 cursor-pointer"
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
