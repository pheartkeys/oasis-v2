import React from 'react';
import { SlidersHorizontal, Sparkles } from 'lucide-react';
import { ARCHETYPE_REGISTRY, getArchetypeExperienceConfig } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useSpatialStore } from '../../state/useSpatialStore';

export const ArchetypeQuickStrip = React.memo(function ArchetypeQuickStrip() {
  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);
  const viewMode = useTripRegistryStore((s) => s.viewMode);

  const cleanCaptureChrome = useLayer6Store((s) => s.director.cleanCaptureChrome);
  const soloInGroupView = useLayer6Store((s) => s.soloInGroupView);
  const clientFrontstagePreview = useLayer6Store((s) => s.clientFrontstagePreview);
  const portfolioClients = useLayer6Store((s) => s.portfolioClients);
  const setSoloInGroupView = useLayer6Store((s) => s.setSoloInGroupView);
  const setClientFrontstagePreview = useLayer6Store((s) => s.setClientFrontstagePreview);
  const setAdvisorSubMode = useLayer6Store((s) => s.setAdvisorSubMode);
  const setAdvisorDrawerOpen = useLayer6Store((s) => s.setAdvisorDrawerOpen);
  const setAdvisorLedgerOpen = useLayer6Store((s) => s.setAdvisorLedgerOpen);
  const setRoleConsoleOpen = useLayer6Store((s) => s.setRoleConsoleOpen);

  const updateFilters = useSpatialStore((s) => s.updateFilters);
  const setToast = useSpatialStore((s) => s.setToast);
  const setPartnerScopeMode = useLayer4Store((s) => s.setPartnerScopeMode);
  const setLoyaltyWalletOpen = useLayer4Store((s) => s.setLoyaltyWalletOpen);
  const setActiveComposerTarget = useGovernanceUiStore((s) => s.setActiveComposerTarget);
  const setThreadSheetOpen = useGovernanceUiStore((s) => s.setThreadSheetOpen);

  if (cleanCaptureChrome || viewMode === 'on_trip') return null;

  const config = getArchetypeExperienceConfig(activeArchetype);
  const meta = ARCHETYPE_REGISTRY[activeArchetype];

  const handleQuickChip = (chipId: string) => {
    if (chipId === 'solo-waiver') {
      updateFilters({ maxPrice: 750 });
      setToast('Filtered 0% Solo Supplement waivers');
    } else if (chipId === 'solo-transit') {
      updateFilters({ onlyStepFree: true });
      setToast('Prioritized Safe Late Arrival (24/7 concierge · <=20m transit)');
    } else if (chipId === 'sig-contrast') {
      const next = soloInGroupView === 'my_view' ? 'group_view' : 'my_view';
      setSoloInGroupView(next);
      setToast(`Switched to ${next === 'my_view' ? 'My View (Personal)' : 'Group View (Consensus)'}`);
    } else if (chipId === 'sig-whisper') {
      setActiveComposerTarget('dm:@oasis');
      setThreadSheetOpen(true);
    } else if (chipId === 'ta-closing') {
      setAdvisorSubMode('closing_room');
      setAdvisorDrawerOpen(true);
    } else if (chipId === 'ta-autopilot') {
      setAdvisorSubMode('mission_control');
      setAdvisorDrawerOpen(true);
    } else if (chipId === 'tc-policy') {
      updateFilters({ onlyRefundable: true });
      setRoleConsoleOpen(true);
    } else if (chipId === 'vo-fifo') {
      setLoyaltyWalletOpen(true);
    } else if (chipId === 'vo-bridge') {
      setPartnerScopeMode('member_portfolio_only');
      setToast('FIFO & Sun–Thu Points + Weekend Bridge filter active (Ring 1–2)');
    } else {
      setRoleConsoleOpen(true);
    }
  };

  return (
    <div
      data-testid="archetype-quick-strip"
      data-scroll-isolated="true"
      className="pointer-events-auto fixed top-12 left-1/2 -translate-x-1/2 z-25 max-w-[96vw] flex items-center gap-1.5 rounded-full bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 px-2.5 py-1 shadow-[0_14px_36px_rgba(0,0,0,0.55)] text-[10.5px]"
    >
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-400/40 px-2 py-0.5 font-semibold text-amber-200 whitespace-nowrap">
        <Sparkles className="h-3 w-3 text-amber-400" />
        {meta.shortBadge}
      </span>

      <div className="flex items-center gap-1 overflow-x-auto oasis-scroll">
        {config.quickChips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            title={chip.promptOrAction}
            onClick={() => handleQuickChip(chip.id)}
            className="rounded-full bg-white/[0.06] hover:bg-white/14 border border-white/12 px-2.5 py-0.5 text-zinc-200 hover:text-white font-medium whitespace-nowrap cursor-pointer"
          >
            {chip.id === 'sig-contrast' ? `My View <-> Group View (${soloInGroupView === 'my_view' ? 'Mine' : 'Group'})` : chip.label}
          </button>
        ))}

        {activeArchetype === 'travel_agent' && (
          <>
            <button type="button" onClick={() => setClientFrontstagePreview(!clientFrontstagePreview)}
              className="rounded-full bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/40 px-2.5 py-0.5 text-purple-200 font-semibold whitespace-nowrap cursor-pointer"
            >{clientFrontstagePreview ? 'Frontstage -> Backstage' : 'Backstage <-> Frontstage'}</button>
            <button type="button" onClick={() => { setAdvisorSubMode('mission_control'); setAdvisorDrawerOpen(true); }}
              className="rounded-full bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 px-2.5 py-0.5 text-sky-200 font-semibold whitespace-nowrap cursor-pointer"
            >Mission Control ({portfolioClients.length})</button>
            <button type="button" onClick={() => setAdvisorLedgerOpen(true)}
              className="rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 px-2.5 py-0.5 text-emerald-200 font-semibold whitespace-nowrap cursor-pointer"
            >Ledger</button>
          </>
        )}
      </div>

      <button type="button" data-testid="open-role-console-btn" onClick={() => setRoleConsoleOpen(true)}
        className="oasis-amber-btn inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] whitespace-nowrap cursor-pointer shrink-0"
      >
        <SlidersHorizontal className="h-3 w-3" /> Open Role Console
      </button>
    </div>
  );
});
