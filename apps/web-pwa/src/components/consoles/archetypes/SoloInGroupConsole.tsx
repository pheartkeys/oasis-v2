import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Lock, Plane, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import { computeSoloInGroupConsoleState } from '@oasis/shared';
import { useTripRegistryStore } from '../../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../../state/useGovernanceUiStore';
import { useLayer5Store } from '../../../state/useLayer5Store';
import { useLayer6Store } from '../../../state/useLayer6Store';
import { useSpatialStore } from '../../../state/useSpatialStore';

export const SoloInGroupConsole = React.memo(function SoloInGroupConsole() {
  const items = useSpatialStore((s) => s.items);
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const tripSegments = useSpatialStore((s) => s.tripSegments);
  const setFocusedItem = useSpatialStore((s) => s.setFocusedItem);

  const activeUserId = useTripRegistryStore((s) => s.activeUserId);
  const registryRevision = useTripRegistryStore((s) => s.registryRevision);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);

  const soloInGroupView = useLayer6Store((s) => s.soloInGroupView);
  const setSoloInGroupView = useLayer6Store((s) => s.setSoloInGroupView);

  const l5ContextSlice = useLayer5Store((s) => s.contexts[activeTripId]);
  const getLayer5Context = useLayer5Store((s) => s.getContext);
  const whisperToOasis = useLayer5Store((s) => s.whisperToOasis);

  const threadRevision = useGovernanceUiStore((s) => s.threadRevision);
  const setGuideHighlights = useGovernanceUiStore((s) => s.setGuideHighlights);
  const setActiveComposerTarget = useGovernanceUiStore((s) => s.setActiveComposerTarget);
  const setThreadSheetOpen = useGovernanceUiStore((s) => s.setThreadSheetOpen);

  const [capInput, setCapInput] = useState('240');

  const state = useMemo(() => {
    void registryRevision;
    void threadRevision;
    const pub = getActiveRuntime().multiDoc.getPublicSnapshot();
    const l5 = l5ContextSlice ?? getLayer5Context(activeTripId);
    const matchedOrigin = l5.originTravelers.find((t) => t.userId === activeUserId)?.originIata;
    const personalOriginIata = matchedOrigin && matchedOrigin !== 'ORD' ? matchedOrigin : 'LAX';
    const segTotal = tripSegments.reduce((sum, seg) => sum + seg.effectiveCost, 0);
    const personalShareUsd = segTotal > 0 ? Math.round(segTotal / 4) : 340;
    return computeSoloInGroupConsoleState({
      items, activeUserId, personalOriginIata,
      anonymousComfortCap: pub.anonymousComfortCap,
      votesByItemId: pub.votes, personalShareUsd,
    });
  }, [activeTripId, activeUserId, getActiveRuntime, getLayer5Context, items, l5ContextSlice, registryRevision, threadRevision, tripSegments]);

  const activePicks = soloInGroupView === 'my_view' ? state.personalTopPicks : state.groupTopPicks;

  const handleToggleView = (nextMode: 'my_view' | 'group_view') => {
    setSoloInGroupView(nextMode);
    const list = nextMode === 'my_view' ? state.personalTopPicks : state.groupTopPicks;
    setGuideHighlights(list.map((i) => i.id), nextMode === 'my_view' ? 'My Personal Top Picks (Autonomy View)' : 'Group Consensus Picks');
  };

  const handleSendWhisper = (e: React.FormEvent) => {
    e.preventDefault();
    const cap = Math.max(80, Math.round(Number(capInput) || 240));
    whisperToOasis({ maxNightlyUsd: cap, pacingNote: 'Solo downtime block requested' });
  };

  return (
    <div data-testid="solo-in-group-console" className="space-y-3.5 text-[13px]">
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-ink text-[14px] flex items-center gap-1.5">
            <ArrowLeftRight className="h-4 w-4 text-ink-soft" /> Autonomy Contrast Lens
          </span>
          <span className="rounded-full bg-ink/[0.07] border border-line-strong px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold text-ink">
            {state.divergenceScorePct}% Divergence
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-surface p-1 border border-line">
          <button type="button" data-testid="sig-toggle-my-view" onClick={() => handleToggleView('my_view')}
            className={`rounded-full py-1.5 text-[13px] font-semibold transition cursor-pointer ${soloInGroupView === 'my_view' ? 'btn-primary text-ink' : 'text-ink-soft hover:text-ink'}`}
          >My View (Personal)</button>
          <button type="button" data-testid="sig-toggle-group-view" onClick={() => handleToggleView('group_view')}
            className={`rounded-full py-1.5 text-[13px] font-semibold transition cursor-pointer ${soloInGroupView === 'group_view' ? 'btn-primary text-ink' : 'text-ink-soft hover:text-ink'}`}
          >Group View (Consensus)</button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span data-testid="sig-origin-badge" className="inline-flex items-center gap-1 rounded-full bg-sky-100 border border-sky-300 px-2.5 py-0.5 text-[12px] font-mono-tabular text-sky-800">
            <Plane className="h-3 w-3 text-sky-800" /> {state.originBadge}
          </span>
          <span data-testid="sig-split-pay-status" className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[12px] font-mono-tabular text-emerald-800">
            <Wallet className="h-3 w-3 text-emerald-800" /> {state.splitPayReadinessLabel}
          </span>
        </div>
      </section>

      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-ink text-[13px]">
            {soloInGroupView === 'my_view' ? 'My Personal Top Picks' : 'Group Consensus Leaders'}
          </span>
          <button type="button" onClick={() => handleToggleView(soloInGroupView)}
            className="inline-flex items-center gap-1 text-[12px] text-ink hover:text-ink font-semibold cursor-pointer"
          ><Sparkles className="h-3 w-3" /> Spotlight on Grid</button>
        </div>
        <div className="space-y-1.5">
          {activePicks.map((item) => (
            <button key={item.id} type="button" onClick={() => setFocusedItem(item.id, 3)}
              className="w-full flex items-center justify-between gap-2 rounded-xl bg-surface hover:bg-sunk border border-line px-3 py-2 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="truncate font-semibold text-ink text-[13px]">{item.title}</div>
                <div className="truncate text-[12px] text-muted">{item.location}</div>
              </div>
              <div className="text-right font-mono-tabular shrink-0">
                <div className="text-[13px] font-bold text-emerald-800">${item.effectiveCost}</div>
                <div className="text-[11px] text-muted">★ {item.rating.toFixed(2)}</div>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-2xl bg-surface border border-line-strong p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-ink text-[13px] flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-ink-soft" /> Private 1:1 DM @oasis Shuttle Diplomacy
          </span>
          <button type="button" onClick={() => { setActiveComposerTarget('dm:@oasis'); setThreadSheetOpen(true); }}
            className="rounded-full bg-ink/[0.06] hover:bg-ink/10 px-2.5 py-0.5 text-[11px] font-semibold text-ink cursor-pointer"
          >Open 1:1 Thread</button>
        </div>
        <div className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[12px] text-ink-soft flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
          <span>{state.comfortCapStatus}</span>
        </div>
        <form onSubmit={handleSendWhisper} className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 flex-1 rounded-xl bg-surface border border-line px-2.5 py-1.5">
            <span className="text-muted text-[12px]">Max $/nt</span>
            <input type="number" min={80} max={2500} value={capInput} onChange={(e) => setCapInput(e.target.value)}
              aria-label="Private comfort cap USD per night" className="w-full bg-transparent font-mono-tabular text-[13px] text-ink outline-none"
            />
          </label>
          <button type="submit" data-testid="sig-whisper-submit" className="btn-primary rounded-full px-3 py-1.5 text-[12px] cursor-pointer shrink-0">
            DM @oasis Cap
          </button>
        </form>
      </section>
    </div>
  );
});
