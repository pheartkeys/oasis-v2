import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowLeftRight, CheckCircle2, Clock, Lock, Radar, ShieldAlert, ShieldCheck, X, XCircle,
} from 'lucide-react';
import { computeMissionControlMosaicLayout, type PortfolioClientTrip } from '@oasis/shared';
import { useTripRegistryStore } from '../../../runtime/tripRegistry';
import { useLayer6Store } from '../../../state/useLayer6Store';

const STATUS_TILE_STYLE: Record<PortfolioClientTrip['status'], string> = {
  disrupted_staged: 'bg-rose-950/60 border-rose-400/75 shadow-[0_0_24px_rgba(244,63,94,0.28)]',
  watch: 'bg-amber-950/35 border-amber-400/50',
  nominal: 'bg-[#12141C]/90 border-white/12 hover:border-white/25',
  resolved: 'bg-emerald-950/40 border-emerald-400/55',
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
      className="fixed inset-0 z-20 flex flex-col bg-[#090A0F]/95 backdrop-blur-xl pt-14 pb-4 px-4 gap-3 text-white"
    >
      <header className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 px-4 py-2.5">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Radar className="h-4 w-4 text-amber-400" />
            <h1 className="text-[14px] font-bold tracking-tight">Duty of Care Mission Control · {portfolioClients.length} Active Client Trips</h1>
            <span data-testid="rule4-approval-badge" className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
              <ShieldCheck className="h-3 w-3" /> Rule 4: Zero autonomous client dispatch ({stagedCount} staged)
            </span>
          </div>
          <div className="text-[10.5px] font-mono-tabular text-zinc-400">X = Next Event Now → +72h · Y = Service Tier / Risk · Area = Urgency</div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" data-testid="simulate-irops-wave-btn" onClick={triggerPortfolioIropsWave}
            className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[11.5px] cursor-pointer">
            <AlertTriangle className="h-3.5 w-3.5" /> Simulate Portfolio Irregular Ops Wave
          </button>
          <button type="button" data-testid="exit-to-closing-room-btn" onClick={() => { setFocusedClientTripId(null); setAdvisorSubMode('closing_room'); }}
            className="rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 px-3 py-1.5 text-[11.5px] font-semibold cursor-pointer">
            Exit to Closing Room
          </button>
        </div>
      </header>

      <div ref={stageRef} data-scroll-isolated="true" className="relative flex-1 min-h-0 overflow-hidden rounded-[22px] bg-[#090A0F] border border-white/12">
        <div className="pointer-events-none absolute inset-x-4 bottom-2 flex justify-between text-[10px] font-mono-tabular text-zinc-500">
          <span>NOW (+0h)</span><span>+24h</span><span>+48h</span><span>+72h HORIZON</span>
        </div>

        {rects.map((rect) => {
          const client = clientById.get(rect.clientTripId);
          if (!client) return null;
          const isDisrupted = client.status === 'disrupted_staged';
          const isFocused = focusedClientTripId === client.clientTripId;
          return (
            <div key={rect.clientTripId} data-testid={`mc-tile-${client.clientTripId}`} onClick={() => setFocusedClientTripId(client.clientTripId)}
              style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
              className={`absolute flex flex-col justify-between overflow-hidden rounded-2xl border p-2.5 backdrop-blur-2xl transition-all cursor-pointer ${STATUS_TILE_STYLE[client.status]} ${isFocused ? 'ring-2 ring-amber-400' : ''}`}
            >
              <div className="space-y-1 min-h-0">
                <div className="flex items-start justify-between gap-1">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {isDisrupted && <span className="h-2 w-2 rounded-full bg-rose-400 animate-pulse shrink-0" />}
                      <span className="font-bold text-[11.5px] leading-tight text-white truncate">{client.clientName}</span>
                    </div>
                    <div className="text-[10px] text-zinc-300 truncate">{client.destination}</div>
                  </div>
                  <div className="flex flex-col items-end shrink-0 font-mono-tabular text-[10px]">
                    <span className="inline-flex items-center gap-0.5 text-zinc-200"><Clock className="h-2.5 w-2.5" />+{client.nextEventHoursFromNow}h</span>
                    <span className={client.riskScore >= 80 ? 'text-rose-300 font-bold' : client.riskScore >= 45 ? 'text-amber-300' : 'text-emerald-300'}>R{client.riskScore}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {client.activeTraits.slice(0, 2).map((t) => (
                    <span key={t} className="rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[9px] text-zinc-200 truncate max-w-[110px]">{t.replace(/_/g, ' ')}</span>
                  ))}
                </div>
                {client.activeDisruption && rect.height >= 92 && (
                  <div className="text-[9.5px] leading-tight text-rose-200 line-clamp-2">{client.activeDisruption}</div>
                )}
              </div>

              <div className="flex items-center gap-1 pt-1">
                <button type="button" data-testid={`mc-compare-${client.clientTripId}`}
                  onClick={(e) => { e.stopPropagation(); openMissionControlCompare(client.clientTripId); }}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-white/[0.09] hover:bg-white/[0.16] border border-white/12 px-1.5 py-1 text-[9.5px] font-semibold truncate cursor-pointer">
                  <ArrowLeftRight className="h-2.5 w-2.5 shrink-0" /> Compare A vs. B
                </button>
                <button type="button" data-testid={`mc-review-${client.clientTripId}`}
                  onClick={(e) => { e.stopPropagation(); setFocusedClientTripId(client.clientTripId); }}
                  className="flex-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/45 px-1.5 py-1 text-[9.5px] font-semibold text-amber-200 truncate cursor-pointer">
                  Review Autopilot
                </button>
              </div>
            </div>
          );
        })}

        {focusedClient && (
          <aside role="dialog" aria-label="LOD 3-Focus Supervised Autopilot Workbench" data-testid="autopilot-workbench" data-scroll-isolated="true"
            className="absolute top-3 right-3 bottom-3 z-30 w-full max-w-[440px] flex flex-col overflow-hidden rounded-[20px] bg-[#12141C]/95 backdrop-blur-2xl border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.8)] text-[11.5px]"
          >
            <div className="flex items-start justify-between gap-2 border-b border-white/12 px-4 py-3">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">LOD 3-Focus · Supervised Autopilot</div>
                <div className="text-[13.5px] font-bold text-white truncate">{focusedClient.householdLabel}</div>
                <div className="text-[10.5px] text-zinc-400">{focusedClient.destination} · {focusedClient.serviceTier.replace(/_/g, ' ')} · Risk {focusedClient.riskScore}</div>
              </div>
              <button type="button" aria-label="Close autopilot workbench" onClick={() => setFocusedClientTripId(null)}
                className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"><X className="h-4 w-4" /></button>
            </div>

            <div className="flex-1 overflow-y-auto oasis-scroll p-4 space-y-3">
              {focusedClient.activeDisruption && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-400/45 p-2.5 text-rose-100 flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 text-rose-300 shrink-0 mt-0.5" />
                  <span className="text-[11px] leading-snug">{focusedClient.activeDisruption}</span>
                </div>
              )}

              <button type="button" data-testid="workbench-compare-btn" onClick={() => openMissionControlCompare(focusedClient.clientTripId)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 py-2 text-[11.5px] font-semibold cursor-pointer">
                <ArrowLeftRight className="h-3.5 w-3.5 text-amber-300" /> Compare Recovery A vs. B
              </button>

              {focusedActions.length === 0 && (
                <div className="rounded-xl bg-[#090A0F]/80 border border-white/10 p-3 text-zinc-400 text-center">
                  No staged autopilot actions for this client trip. Trigger an Irregular Ops Wave to stage Rule-4 recovery actions.
                </div>
              )}

              {focusedActions.map((act) => {
                const requiresTier3 = act.fareDeltaUsd > 0 || act.irreversiblePoints || act.cancelsPnr;
                const isStaged = act.status === 'staged_advisor_approval';
                const confirmed = Boolean(tier3ConfirmedById[act.id]);
                return (
                  <div key={act.id} data-testid={`autopilot-action-${act.id}`} className="rounded-2xl bg-[#090A0F]/85 border border-white/12 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-mono-tabular uppercase text-zinc-200">{act.kind.replace(/_/g, ' ')}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${act.status === 'dispatched_with_advisor_signoff' ? 'bg-emerald-500/20 text-emerald-200' : act.status === 'rejected' ? 'bg-rose-500/20 text-rose-200' : 'bg-amber-400/20 text-amber-200'}`}>
                        {act.status === 'dispatched_with_advisor_signoff' ? 'Dispatched (Rule 4)' : act.status === 'rejected' ? 'Rejected' : 'Staged · Awaiting Sign-Off'}
                      </span>
                    </div>
                    <div className="font-semibold text-[12px] text-white">{act.title}</div>
                    <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2 text-[10.5px] text-zinc-300 leading-relaxed">
                      <div className="text-[9.5px] uppercase tracking-wider text-zinc-400 mb-0.5">Client Notification Draft</div>
                      {act.clientNotificationDraft}
                    </div>

                    {isStaged && requiresTier3 && (
                      <label className="flex items-center gap-2 rounded-xl bg-amber-500/10 border border-amber-400/35 px-2.5 py-1.5 text-[10.5px] text-amber-100 cursor-pointer">
                        <input type="checkbox" data-testid={`tier3-confirm-${act.id}`} checked={confirmed}
                          onChange={(e) => setTier3ConfirmedById((p) => ({ ...p, [act.id]: e.target.checked }))} className="accent-amber-400" />
                        <Lock className="h-3 w-3 text-amber-300 shrink-0" />
                        <span>Tier 3 Human Gate: confirm {act.fareDeltaUsd > 0 ? `+$${act.fareDeltaUsd} fare delta` : ''}{act.cancelsPnr ? ' · PNR cancellation' : ''}</span>
                      </label>
                    )}

                    {isStaged && (
                      <div className="flex items-center gap-2">
                        <button type="button" data-testid={`approve-action-${act.id}`} disabled={requiresTier3 && !confirmed}
                          onClick={() => handleApproveAction(act.id, requiresTier3)}
                          className="oasis-amber-btn flex-1 inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Dispatch (Rule 4)
                        </button>
                        <button type="button" data-testid={`reject-action-${act.id}`} onClick={() => rejectAutopilotAction(act.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-white/[0.07] hover:bg-rose-500/20 border border-white/12 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:text-rose-200 cursor-pointer">
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      </div>
                    )}
                    {dispatchFeedback[act.id] && <div className="text-[10px] text-emerald-300 font-mono-tabular">{dispatchFeedback[act.id]}</div>}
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
