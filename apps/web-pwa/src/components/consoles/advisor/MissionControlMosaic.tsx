import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowLeftRight, CheckCircle2, Clock, Lock, Radar, ShieldAlert, ShieldCheck, X, XCircle,
} from 'lucide-react';
import { computeMissionControlMosaicLayout, type PortfolioClientTrip } from '@oasis/shared';
import { useTripRegistryStore } from '../../../runtime/tripRegistry';
import { useLayer6Store } from '../../../state/useLayer6Store';

const STATUS_TILE_STYLE: Record<PortfolioClientTrip['status'], string> = {
  disrupted_staged: 'bg-rose-50 border-rose-500 shadow-lift',
  watch: 'bg-ink/[0.05] border-ink/50',
  nominal: 'bg-surface border-line hover:border-line-strong',
  resolved: 'bg-emerald-50 border-emerald-500',
};

export const MissionControlMosaic = React.memo(function MissionControlMosaic() {
  const viewMode = useTripRegistryStore((s) => s.viewMode);
  const advisorSubMode = useLayer6Store((s) => s.advisorSubMode);
  const setAdvisorSubMode = useLayer6Store((s) => s.setAdvisorSubMode);
  const portfolioClients = useLayer6Store((s) => s.portfolioClients);
  const autopilotActions = useLayer6Store((s) => s.autopilotActions);
  const focusedClientTripId = useLayer6Store((s) => s.focusedClientTripId);
  const setFocusedClientTripId = useLayer6Store((s) => s.setFocusedClientTripId);
  const triggerPortfolioIropsWave = useLayer6Store((s) => s.triggerPortfolioIropsWave);
  const openMissionControlCompare = useLayer6Store((s) => s.openMissionControlCompare);
  const approveAutopilotActionAsAdvisor = useLayer6Store((s) => s.approveAutopilotActionAsAdvisor);
  const rejectAutopilotAction = useLayer6Store((s) => s.rejectAutopilotAction);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 1360, height: 680 });
  const [tier3ConfirmedById, setTier3ConfirmedById] = useState<Record<string, boolean>>({});
  const [dispatchFeedback, setDispatchFeedback] = useState<Record<string, string>>({});

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 120 && r.height > 120) setStageSize({ width: Math.round(r.width), height: Math.round(r.height) });
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, [advisorSubMode, viewMode]);

  const clientById = useMemo(() => new Map(portfolioClients.map((c) => [c.clientTripId, c])), [portfolioClients]);
  const rects = useMemo(
    () => computeMissionControlMosaicLayout(portfolioClients, stageSize.width, stageSize.height),
    [portfolioClients, stageSize.height, stageSize.width],
  );
  const focusedClient = useMemo(() => (focusedClientTripId ? clientById.get(focusedClientTripId) ?? null : null), [clientById, focusedClientTripId]);
  const focusedActions = useMemo(() => (focusedClientTripId ? autopilotActions.filter((a) => a.clientTripId === focusedClientTripId) : []), [autopilotActions, focusedClientTripId]);
  const stagedCount = useMemo(() => autopilotActions.filter((a) => a.status === 'staged_advisor_approval').length, [autopilotActions]);

  if (viewMode !== 'advisor_pro' || advisorSubMode !== 'mission_control') return null;

  const handleApproveAction = (actionId: string, requiresTier3: boolean) => {
    if (requiresTier3 && !tier3ConfirmedById[actionId]) return;
    const res = approveAutopilotActionAsAdvisor(actionId, requiresTier3 ? `tier3_approved_${Date.now()}` : undefined);
    setDispatchFeedback((prev) => ({ ...prev, [actionId]: res.reason }));
    if (res.allowed && requiresTier3) setTier3ConfirmedById((prev) => ({ ...prev, [actionId]: false }));
  };

  return (
    <section aria-label="Duty of Care Mission Control Mosaic" data-testid="mission-control-mosaic"
      className="fixed inset-0 z-20 flex flex-col bg-ground/95 backdrop-blur-sm pt-[calc(var(--hud-top)+2.75rem)] pb-28 px-4 gap-3 text-ink"
    >
      <header className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-surface backdrop-blur-2xl border border-line px-4 py-2.5">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Radar className="h-4 w-4 text-ink-soft" />
            <h1 className="text-[15px] font-bold tracking-tight">Mission control: {portfolioClients.length} client trips</h1>
            <span data-testid="rule4-approval-badge" className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
              <ShieldCheck className="h-3 w-3" /> Nothing goes to a client without you ({stagedCount} waiting)
            </span>
          </div>
          <div className="text-[12px] font-mono-tabular text-muted">Left to right: what happens next. Higher up: more risk. Bigger: more urgent.</div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" data-testid="simulate-irops-wave-btn" onClick={triggerPortfolioIropsWave}
            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[13px] cursor-pointer">
            <AlertTriangle className="h-3.5 w-3.5" /> Try a travel disruption
          </button>
          <button type="button" data-testid="exit-to-closing-room-btn" onClick={() => { setFocusedClientTripId(null); setAdvisorSubMode('closing_room'); }}
            className="rounded-xl bg-ink/[0.06] hover:bg-ink/10 border border-line px-3 py-1.5 text-[13px] font-semibold cursor-pointer">
            Back to closing room
          </button>
        </div>
      </header>

      <div ref={stageRef} data-scroll-isolated="true" className="relative flex-1 min-h-0 overflow-hidden rounded-[22px] bg-surface border border-line">
        <div className="pointer-events-none absolute inset-x-4 bottom-2 flex justify-between text-[11px] font-mono-tabular text-muted">
          <span>Now</span><span>Tomorrow</span><span>In 2 days</span><span>In 3 days</span>
        </div>

        {rects.map((rect) => {
          const client = clientById.get(rect.clientTripId);
          if (!client) return null;
          const isDisrupted = client.status === 'disrupted_staged';
          const isFocused = focusedClientTripId === client.clientTripId;
          return (
            <div key={rect.clientTripId} data-testid={`mc-tile-${client.clientTripId}`} onClick={() => setFocusedClientTripId(client.clientTripId)}
              style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
              className={`absolute flex flex-col justify-between overflow-hidden rounded-2xl border p-2.5 backdrop-blur-2xl transition-all cursor-pointer ${STATUS_TILE_STYLE[client.status]} ${isFocused ? 'ring-2 ring-coral' : ''}`}
            >
              <div className="space-y-1 min-h-0">
                <div className="flex items-start justify-between gap-1">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {isDisrupted && <span className="h-2 w-2 rounded-full bg-rose-400 animate-pulse shrink-0" />}
                      <span className="font-bold text-[13px] leading-tight text-ink truncate">{client.clientName}</span>
                    </div>
                    <div className="text-[11px] text-ink-soft truncate">{client.destination}</div>
                  </div>
                  <div className="flex flex-col items-end shrink-0 font-mono-tabular text-[11px]">
                    <span className="inline-flex items-center gap-0.5 text-ink"><Clock className="h-2.5 w-2.5" />+{client.nextEventHoursFromNow}h</span>
                    <span className={client.riskScore >= 80 ? 'text-rose-800 font-bold' : client.riskScore >= 45 ? 'text-ink' : 'text-emerald-800'}>Risk {client.riskScore}</span>
                  </div>
                </div>
                <div className="flex h-[21px] flex-wrap gap-1 overflow-hidden">
                  {client.activeTraits.slice(0, 2).map((t) => (
                    <span key={t} className="rounded-md bg-ink/[0.06] px-1.5 py-0.5 text-[11px] text-ink truncate max-w-[110px]">{t.replace(/_/g, ' ')}</span>
                  ))}
                </div>
                {client.activeDisruption && rect.height >= 92 && (
                  <div className="text-[11px] leading-tight text-rose-800 line-clamp-2">{client.activeDisruption}</div>
                )}
              </div>

              <div className="flex items-center gap-1 pt-1">
                <button type="button" data-testid={`mc-compare-${client.clientTripId}`}
                  onClick={(e) => { e.stopPropagation(); openMissionControlCompare(client.clientTripId); }}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-ink/[0.06] hover:bg-ink/10 border border-line px-1.5 py-1 text-[11px] font-semibold truncate cursor-pointer">
                  <ArrowLeftRight className="h-2.5 w-2.5 shrink-0" /> Compare
                </button>
                <button type="button" data-testid={`mc-review-${client.clientTripId}`}
                  onClick={(e) => { e.stopPropagation(); setFocusedClientTripId(client.clientTripId); }}
                  className="flex-1 rounded-lg bg-ink/[0.07] hover:bg-ink/[0.14] border border-line-strong px-1.5 py-1 text-[11px] font-semibold text-ink truncate cursor-pointer">
                  Review
                </button>
              </div>
            </div>
          );
        })}

        {focusedClient && (
          <aside role="dialog" aria-label="Actions waiting for your approval" data-testid="autopilot-workbench" data-scroll-isolated="true"
            className="absolute top-3 right-3 bottom-3 z-30 w-full max-w-[440px] flex flex-col overflow-hidden rounded-[20px] bg-surface backdrop-blur-2xl border border-line-strong shadow-panel text-[13px]"
          >
            <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-ink">Waiting for your OK</div>
                <div className="text-[14px] font-bold text-ink truncate">{focusedClient.householdLabel}</div>
                <div className="text-[12px] text-muted">{focusedClient.destination} · {focusedClient.serviceTier.replace(/_/g, ' ')} · Risk {focusedClient.riskScore}</div>
              </div>
              <button type="button" aria-label="Close autopilot workbench" onClick={() => setFocusedClientTripId(null)}
                className="rounded-full bg-ink/[0.06] p-1.5 text-ink-soft hover:text-ink cursor-pointer"><X className="h-4 w-4" /></button>
            </div>

            <div className="flex-1 overflow-y-auto oasis-scroll p-4 space-y-3">
              {focusedClient.activeDisruption && (
                <div className="rounded-xl bg-rose-100 border border-rose-300 p-2.5 text-rose-800 flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 text-rose-800 shrink-0 mt-0.5" />
                  <span className="text-[12px] leading-snug">{focusedClient.activeDisruption}</span>
                </div>
              )}

              <button type="button" data-testid="workbench-compare-btn" onClick={() => openMissionControlCompare(focusedClient.clientTripId)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-ink/[0.06] hover:bg-ink/10 border border-line py-2 text-[13px] font-semibold cursor-pointer">
                <ArrowLeftRight className="h-3.5 w-3.5 text-ink" /> Compare Recovery A vs. B
              </button>

              {focusedActions.length === 0 && (
                <div className="rounded-xl bg-surface border border-line p-3 text-muted text-center">
                  Nothing waiting for this client.
                </div>
              )}

              {focusedActions.map((act) => {
                const requiresTier3 = act.fareDeltaUsd > 0 || act.irreversiblePoints || act.cancelsPnr;
                const isStaged = act.status === 'staged_advisor_approval';
                const confirmed = Boolean(tier3ConfirmedById[act.id]);
                return (
                  <div key={act.id} data-testid={`autopilot-action-${act.id}`} className="rounded-2xl bg-surface border border-line p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-ink/[0.06] px-2 py-0.5 text-[11px] font-mono-tabular text-ink">{act.kind.replace(/_/g, ' ')}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${act.status === 'dispatched_with_advisor_signoff' ? 'bg-emerald-100 text-emerald-800' : act.status === 'rejected' ? 'bg-rose-100 text-rose-800' : 'bg-ink/[0.07] text-ink'}`}>
                        {act.status === 'dispatched_with_advisor_signoff' ? 'Sent' : act.status === 'rejected' ? 'Rejected' : 'Waiting for you'}
                      </span>
                    </div>
                    <div className="font-semibold text-[13px] text-ink">{act.title}</div>
                    <div className="rounded-xl bg-sunk border border-line p-2 text-[12px] text-ink-soft leading-relaxed">
                      <div className="text-[11px] text-muted mb-0.5">Message to the client</div>
                      {act.clientNotificationDraft}
                    </div>

                    {isStaged && requiresTier3 && (
                      <label className="flex items-center gap-2 rounded-xl bg-ink/[0.05] border border-line-strong px-2.5 py-1.5 text-[12px] text-ink cursor-pointer">
                        <input type="checkbox" data-testid={`tier3-confirm-${act.id}`} checked={confirmed}
                          onChange={(e) => setTier3ConfirmedById((p) => ({ ...p, [act.id]: e.target.checked }))} className="accent-coral" />
                        <Lock className="h-3 w-3 text-ink shrink-0" />
                        <span>I approve{act.fareDeltaUsd > 0 ? ` $${act.fareDeltaUsd} more` : ''}{act.cancelsPnr ? ' and cancelling the old booking' : ''}</span>
                      </label>
                    )}

                    {isStaged && (
                      <div className="flex items-center gap-2">
                        <button type="button" data-testid={`approve-action-${act.id}`} disabled={requiresTier3 && !confirmed}
                          onClick={() => handleApproveAction(act.id, requiresTier3)}
                          className="btn-primary flex-1 inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[12px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Dispatch (Rule 4)
                        </button>
                        <button type="button" data-testid={`reject-action-${act.id}`} onClick={() => rejectAutopilotAction(act.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-ink/[0.06] hover:bg-rose-100 border border-line px-2.5 py-1.5 text-[12px] text-ink-soft hover:text-rose-800 cursor-pointer">
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      </div>
                    )}
                    {dispatchFeedback[act.id] && <div className="text-[11px] text-emerald-800 font-mono-tabular">{dispatchFeedback[act.id]}</div>}
                  </div>
                );
              })}
            </div>
          </aside>
        )}
      </div>
    </section>
  );
});
