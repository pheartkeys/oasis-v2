import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, Gift, Home, Lock, Plane, Scale, ShieldCheck, Sparkles, Users, Vote, X } from 'lucide-react';
import type { BedroomEquityAssignment, BedroomRoomTier, OriginTravelerInput } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useSpatialStore } from '../../state/useSpatialStore';

type MediatorTab = 'shuttle' | 'deadlock' | 'equity';
const SURPRISE_TARGETS = [
  { id: 'user-alex', label: 'Alex (user-alex)' }, { id: 'peer-sarah', label: 'Sarah (peer-sarah)' },
  { id: 'peer-marcus', label: 'Marcus (peer-marcus)' }, { id: 'user-jordan', label: 'Jordan (user-jordan)' },
] as const;
const ROOM_TIERS: ReadonlyArray<{ id: BedroomRoomTier; label: string }> = [
  { id: 'master_king', label: 'Master King (1.38x)' }, { id: 'guest_queen', label: 'Guest Queen (1.00x)' },
  { id: 'studio_lockoff', label: 'Studio Lock-Off (0.72x)' },
];
const fmtUtc = (iso: string): string => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${d.toISOString().slice(11, 16)} UTC`; };

export const GroupMediatorModal = React.memo(function GroupMediatorModal() {
  const open = useLayer5Store((s) => s.mediatorOpen);
  const setMediatorOpen = useLayer5Store((s) => s.setMediatorOpen);
  const getContext = useLayer5Store((s) => s.getContext);
  const whisperToOasis = useLayer5Store((s) => s.whisperToOasis);
  const addSurprisePlan = useLayer5Store((s) => s.addSurprisePlan);
  const revealSurprise = useLayer5Store((s) => s.revealSurprise);
  const recordFairnessDay = useLayer5Store((s) => s.recordFairnessDay);
  const runDeadlockResolution = useLayer5Store((s) => s.runDeadlockResolution);
  const runRankedChoiceVote = useLayer5Store((s) => s.runRankedChoiceVote);
  const updateOriginTravelers = useLayer5Store((s) => s.updateOriginTravelers);
  const updateVillaEquity = useLayer5Store((s) => s.updateVillaEquity);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const items = useSpatialStore((s) => s.items);
  const ctx = useLayer5Store((s) => s.contexts[activeTripId]) ?? getContext(activeTripId);

  const [tab, setTab] = useState<MediatorTab>('shuttle');
  const [maxNightlyUsd, setMaxNightlyUsd] = useState('420');
  const [pacingNote, setPacingNote] = useState('Prefer unhurried mornings before 10am');
  const [dietaryNote, setDietaryNote] = useState('Tree-nut safe dining options');
  const [publicCap, setPublicCap] = useState<number | null>(() => useTripRegistryStore.getState().getActiveRuntime().multiDoc.getPublicSnapshot().anonymousComfortCap);
  const [surpriseItemId, setSurpriseItemId] = useState(() => items[0]?.id ?? '');
  const [hiddenTargets, setHiddenTargets] = useState<string[]>(['user-alex', 'peer-sarah']);

  const itemTitleById = useMemo(() => new Map(items.map((i) => [i.id, i.title])), [items]);
  const liveCap = publicCap ?? useTripRegistryStore.getState().getActiveRuntime().multiDoc.getPublicSnapshot().anonymousComfortCap;
  if (!open) return null;

  const handleWhisperSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(maxNightlyUsd);
    setPublicCap(whisperToOasis({ maxNightlyUsd: Number.isFinite(n) && n > 0 ? n : undefined, pacingNote: pacingNote.trim() || undefined, dietaryNote: dietaryNote.trim() || undefined }));
  };
  const handleAddSurprise = () => {
    const picked = items.find((i) => i.id === surpriseItemId) ?? items[0];
    if (picked && hiddenTargets.length > 0) addSurprisePlan(picked, hiddenTargets);
  };
  const toggleTarget = (uid: string) => setHiddenTargets((p) => (p.includes(uid) ? p.filter((id) => id !== uid) : [...p, uid]));
  const handleRankedVote = () => {
    const cands = ctx.deadlockResolution?.rankedChoiceCandidateIds ?? items.slice(0, 3).map((i) => i.id);
    if (cands.length === 0) return;
    const rev = [...cands].reverse();
    runRankedChoiceVote({ 'user-maya': cands, 'peer-marcus': cands, 'user-alex': rev, 'peer-sarah': rev });
  };
  const handleOriginChange = (idx: number, originIata: string) => {
    const next: OriginTravelerInput[] = ctx.originTravelers.map((t, i) => (i === idx ? { ...t, originIata: originIata.toUpperCase().slice(0, 3) } : t));
    updateOriginTravelers(next);
  };
  const patchEquity = (idx: number, patch: Partial<BedroomEquityAssignment>) => {
    updateVillaEquity(ctx.villaType, ctx.bedroomEquity.totalCostUsd, ctx.bedroomAssignments.map((a, i) => (i === idx ? { ...a, ...patch } : a)));
  };
  const boostEntries = Object.entries(ctx.fairnessBoosts);

  return (
    <div role="dialog" aria-modal="true" aria-label="Group Mediator, Convergence and Villa Equity" data-testid="group-mediator-modal"
      onClick={() => setMediatorOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4"
    >
      <div data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[900px] max-h-[86vh] flex flex-col overflow-hidden rounded-[22px] bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-[12px] text-white"
      >
        <div className="flex items-center justify-between border-b border-white/12 px-5 py-3.5 gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {([['shuttle', 'Shuttle Diplomacy & Surprises', Lock], ['deadlock', 'Deadlock & Fairness', Scale], ['equity', 'Multi-Origin & Villa Equity', Plane]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold cursor-pointer ${tab === id ? 'bg-amber-400 text-[#090A0F]' : 'bg-white/[0.07] text-zinc-300 hover:text-white'}`}
              ><Icon className="h-3.5 w-3.5" /> {label}</button>
            ))}
          </div>
          <button type="button" aria-label="Close group mediator" onClick={() => setMediatorOpen(false)} className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"><X className="h-4 w-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
          {tab === 'shuttle' && (
            <>
              <form onSubmit={handleWhisperSubmit} className="rounded-2xl bg-black/45 border border-white/12 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-amber-400" /> Whisper to Oasis (Shuttle Diplomacy)</span>
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-200">
                    {typeof liveCap === 'number' ? `anonymousComfortCap: <= $${liveCap}/night` : 'anonymousComfortCap: Unset'}
                  </span>
                </div>
                <div className="rounded-xl bg-amber-400/10 border border-amber-400/30 px-3 py-1.5 text-[11px] text-amber-100">
                  Zero sender identity ever written to publicRoomDoc — private DM isolated in pairwiseDmDocs.
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="flex flex-col gap-1"><span className="text-[10.5px] text-zinc-400">Max Nightly (USD)</span><input type="number" value={maxNightlyUsd} onChange={(e) => setMaxNightlyUsd(e.target.value)} className="bg-[#090A0F] rounded-lg px-2.5 py-1.5 border border-white/12 font-mono-tabular" /></label>
                  <label className="flex flex-col gap-1"><span className="text-[10.5px] text-zinc-400">Pacing Note</span><input type="text" value={pacingNote} onChange={(e) => setPacingNote(e.target.value)} className="bg-[#090A0F] rounded-lg px-2.5 py-1.5 border border-white/12" /></label>
                  <label className="flex flex-col gap-1"><span className="text-[10.5px] text-zinc-400">Dietary Note</span><input type="text" value={dietaryNote} onChange={(e) => setDietaryNote(e.target.value)} className="bg-[#090A0F] rounded-lg px-2.5 py-1.5 border border-white/12" /></label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button type="submit" className="rounded-full bg-[#F59E0B] hover:bg-amber-400 text-[#090A0F] font-semibold px-4 py-1.5 text-[11.5px] cursor-pointer">Whisper to Oasis</button>
                  {ctx.lastWhisperSummary && <span className="text-[11px] text-zinc-300 truncate">{ctx.lastWhisperSummary}</span>}
                </div>
              </form>

              <div className="rounded-2xl bg-black/45 border border-white/12 p-4 space-y-3">
                <div className="font-semibold flex items-center gap-1.5"><Gift className="h-4 w-4 text-amber-400" /> +surprise_element Masking Panel</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1"><span className="text-[10.5px] text-zinc-400">Catalog Item</span>
                    <select value={surpriseItemId} onChange={(e) => setSurpriseItemId(e.target.value)} className="bg-[#090A0F] rounded-lg px-2.5 py-1.5 border border-white/12">
                      {items.slice(0, 20).map((it) => <option key={it.id} value={it.id}>{it.title} ({it.location})</option>)}
                    </select>
                  </label>
                  <div className="flex flex-col gap-1"><span className="text-[10.5px] text-zinc-400">Hide From Recipients</span>
                    <div className="flex flex-wrap gap-1.5">
                      {SURPRISE_TARGETS.map((t) => (
                        <button key={t.id} type="button" onClick={() => toggleTarget(t.id)}
                          className={`rounded-full px-2.5 py-1 text-[10.5px] border cursor-pointer ${hiddenTargets.includes(t.id) ? 'bg-amber-400/20 border-amber-400/50 text-amber-200' : 'bg-[#090A0F] border-white/12 text-zinc-400'}`}
                        >{t.label}</button>
                      ))}
                    </div>
                  </div>
                </div>
                <button type="button" onClick={handleAddSurprise} className="rounded-full bg-white/10 hover:bg-white/15 border border-white/15 px-3.5 py-1.5 text-[11.5px] font-semibold cursor-pointer">Mask +surprise_element</button>
                <div className="space-y-1.5">
                  {ctx.surprises.length === 0 ? <div className="text-[11px] text-zinc-400">No active masked surprises yet.</div> : ctx.surprises.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-3 rounded-xl bg-[#090A0F]/80 border border-white/10 px-3 py-2">
                      <div className="min-w-0">
                        <div className="font-semibold truncate flex items-center gap-1.5">{s.revealed ? <Eye className="h-3.5 w-3.5 text-emerald-400" /> : <EyeOff className="h-3.5 w-3.5 text-amber-400" />} {s.title}</div>
                        <div className="text-[10.5px] text-zinc-400">Hidden from: {s.hiddenFromUserIds.join(', ')} · {s.revealed ? 'Revealed' : 'Masked'}</div>
                      </div>
                      {!s.revealed && <button type="button" onClick={() => revealSurprise(s.id)} className="rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 px-3 py-1 text-[11px] font-semibold text-emerald-200 cursor-pointer shrink-0">Reveal Surprise</button>}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'deadlock' && (
            <>
              <div className="rounded-2xl bg-black/45 border border-white/12 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold flex items-center gap-1.5"><Users className="h-4 w-4 text-amber-400" /> Cross-Day Fairness Ledger (+12%–+30% Boosts)</span>
                  <button type="button" onClick={() => recordFairnessDay(['user-maya', 'peer-marcus'], ['user-alex', 'peer-sarah'])} className="rounded-full bg-white/10 hover:bg-white/15 border border-white/15 px-3 py-1 text-[11px] font-semibold cursor-pointer">Record Day 1 Concession (Alex/Sarah conceded)</button>
                </div>
                <div className="flex flex-wrap gap-2 font-mono-tabular text-[11px]">
                  {boostEntries.length === 0 ? <span className="text-zinc-400">No day concessions logged yet (all voters 1.00x).</span> : boostEntries.map(([uid, boost]) => (
                    <span key={uid} className={`rounded-full px-2.5 py-0.5 border ${boost > 0 ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200' : 'bg-white/[0.06] border-white/12 text-zinc-300'}`}>{uid}: +{Math.round(boost * 100)}%</span>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-black/45 border border-white/12 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold flex items-center gap-1.5"><Sparkles className="h-4 w-4 text-amber-400" /> Camp A (Dawn Hikers) vs. Camp B (Spa &amp; Culinary)</span>
                  <button type="button" onClick={() => runDeadlockResolution('Dawn Hikers', 'Spa & Culinary')} className="rounded-full bg-[#F59E0B] hover:bg-amber-400 text-[#090A0F] font-semibold px-4 py-1.5 text-[11.5px] cursor-pointer">Resolve Camp A vs. Camp B Deadlock</button>
                </div>
                {ctx.deadlockResolution && (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-amber-200">1. Pareto Bridge (guide_highlight)</div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {ctx.deadlockResolution.paretoBridgeItems.map((it) => (
                          <div key={it.id} className="rounded-xl bg-[#090A0F]/80 border border-amber-400/35 p-2.5">
                            <div className="font-semibold truncate">{it.title}</div>
                            <div className="text-[10.5px] text-zinc-400 truncate">{it.location} · ★{it.rating} · ${it.effectiveCost}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#090A0F]/80 border border-white/12 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between text-[11px] gap-1">
                        <span className="font-semibold text-sky-200">2. Split-and-Rejoin ({ctx.deadlockResolution.splitAndRejoin.windowLabel})</span>
                        <span className="text-emerald-300 font-medium">Reunite @ {ctx.deadlockResolution.splitAndRejoin.reuniteAnchor.timeLabel} · {ctx.deadlockResolution.splitAndRejoin.reuniteAnchor.title}</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        {[ctx.deadlockResolution.splitAndRejoin.trackA, ctx.deadlockResolution.splitAndRejoin.trackB].map((tr) => (
                          <div key={tr.channelId} className="rounded-lg bg-white/[0.04] border border-white/10 p-2.5">
                            <div className="font-semibold">{tr.channelId} · {tr.label}</div>
                            <div className="text-zinc-400 text-[10.5px]">{tr.suggestedItems.map((x) => x.title).join(' · ') || 'Custom track'}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/12 p-3">
                      <div className="text-[11px]">
                        <div className="font-semibold flex items-center gap-1.5"><Vote className="h-3.5 w-3.5 text-amber-400" /> 3. Blind Ranked-Choice Tie-Breaker</div>
                        <div className="text-zinc-400">{ctx.rankedChoiceWinnerId ? `Fairness-Weighted Winner: ${itemTitleById.get(ctx.rankedChoiceWinnerId) ?? ctx.rankedChoiceWinnerId}` : 'Weighted IRV + Borda tie-breaker using Cross-Day Fairness boosts.'}</div>
                      </div>
                      <button type="button" onClick={handleRankedVote} className="rounded-full bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/45 px-3.5 py-1 text-[11px] font-semibold text-amber-200 cursor-pointer">Run Blind Ranked-Choice Vote</button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'equity' && (
            <>
              <div className="rounded-2xl bg-black/45 border border-white/12 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold flex items-center gap-1.5"><Plane className="h-4 w-4 text-amber-400" /> Multi-Origin Convergence → {ctx.convergence.destIata}</span>
                  <div className="flex flex-wrap gap-1.5 font-mono-tabular text-[10.5px]">
                    <span className={`rounded-full px-2.5 py-0.5 border ${ctx.convergence.withinOptimalWindow ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200' : 'bg-rose-500/15 border-rose-400/40 text-rose-200'}`}>{ctx.convergence.lod2bBadgeLabel}</span>
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-sky-200">Shared Transfer: {fmtUtc(ctx.convergence.sharedTransferPickupIso)}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ctx.originTravelers.map((t, idx) => (
                    <label key={t.userId} className="rounded-xl bg-[#090A0F]/80 border border-white/12 p-2 flex flex-col gap-1">
                      <span className="text-[10.5px] text-zinc-400">{t.name} Origin</span>
                      <input type="text" maxLength={3} value={t.originIata} onChange={(e) => handleOriginChange(idx, e.target.value)} className="bg-black/60 rounded-lg px-2 py-1 border border-white/12 font-mono-tabular uppercase" />
                    </label>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono-tabular text-[11px]">
                  {ctx.convergence.legs.map((leg) => (
                    <div key={leg.userId} className="flex items-center justify-between rounded-xl bg-white/[0.04] border border-white/10 px-3 py-1.5">
                      <div><div className="font-sans font-semibold">{leg.name} · {leg.originIata} → {leg.destIata}</div><div className="text-[10.5px] text-zinc-400">{leg.carrier} {leg.flightNumber} · Arr {fmtUtc(leg.arriveIso)}</div></div>
                      <span className="text-amber-200 font-semibold">${leg.priceUsd}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-black/45 border border-white/12 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold flex items-center gap-1.5"><Home className="h-4 w-4 text-amber-400" /> MVC Villa Bedroom Equity &amp; Family Subsidies</span>
                  <div className="flex items-center gap-2">
                    {(['2BR Lock-Off', '3BR Villa'] as const).map((vt) => (
                      <button key={vt} type="button" onClick={() => updateVillaEquity(vt, ctx.bedroomEquity.totalCostUsd, ctx.bedroomAssignments)}
                        className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${ctx.villaType === vt ? 'bg-amber-400 text-[#090A0F]' : 'bg-white/10 text-zinc-300'}`}
                      >{vt}</button>
                    ))}
                    <input type="number" aria-label="Total villa cost USD" value={ctx.bedroomEquity.totalCostUsd} onChange={(e) => updateVillaEquity(ctx.villaType, Math.max(0, Number(e.target.value) || 0), ctx.bedroomAssignments)} className="w-24 bg-[#090A0F] rounded-lg px-2 py-1 border border-white/12 font-mono-tabular text-right" />
                  </div>
                </div>
                <table className="w-full text-left font-mono-tabular text-[11px]">
                  <thead className="text-[10px] text-zinc-400 border-b border-white/10">
                    <tr><th className="py-1">Traveler</th><th>Room Tier</th><th>Sponsor $</th><th>Subsidy $</th><th className="text-right">Net USD</th><th className="text-right">Club Pts</th></tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {ctx.bedroomAssignments.map((a, idx) => {
                      const sh = ctx.bedroomEquity.shares[idx];
                      return (
                        <tr key={a.userId}>
                          <td className="py-1.5 font-sans font-semibold">{a.name}</td>
                          <td><select value={a.roomTier} onChange={(e) => patchEquity(idx, { roomTier: e.target.value as BedroomRoomTier })} className="bg-[#090A0F] rounded px-1.5 py-0.5 border border-white/12 text-[10.5px]">{ROOM_TIERS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></td>
                          <td><input type="number" value={a.sponsorContributionUsd ?? 0} onChange={(e) => patchEquity(idx, { sponsorContributionUsd: Math.max(0, Number(e.target.value) || 0) })} className="w-16 bg-[#090A0F] rounded px-1.5 py-0.5 border border-white/12" /></td>
                          <td><input type="number" value={a.familySubsidyReceivedUsd ?? 0} onChange={(e) => patchEquity(idx, { familySubsidyReceivedUsd: Math.max(0, Number(e.target.value) || 0) })} className="w-16 bg-[#090A0F] rounded px-1.5 py-0.5 border border-white/12" /></td>
                          <td className="text-right text-emerald-300 font-semibold">${sh?.netPayableUsd.toFixed(2) ?? '0.00'} ({sh?.effectiveSharePct ?? 0}%)</td>
                          <td className="text-right text-amber-200">{sh?.clubPointsShare?.toLocaleString() ?? 0} pts</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div className="flex justify-between text-[11px] font-mono-tabular text-zinc-300 border-t border-white/10 pt-2">
                  <span>Sponsor Pool: ${ctx.bedroomEquity.totalSponsorPoolUsd.toFixed(2)} · Subsidies: ${ctx.bedroomEquity.totalSubsidyAppliedUsd.toFixed(2)}</span>
                  <span className="font-semibold text-white">Total: ${ctx.bedroomEquity.sumPayableUsd.toFixed(2)} · {(ctx.bedroomEquity.sumClubPoints ?? 0).toLocaleString()} pts</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
});
