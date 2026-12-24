import React from 'react';
import { Briefcase, Eye, Receipt, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import { ARCHETYPE_REGISTRY, getArchetypeExperienceConfig } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer6Store } from '../../state/useLayer6Store';
import { OasisFleetOpsConsole } from './archetypes/OasisFleetOpsConsole';
import { SoloInGroupConsole } from './archetypes/SoloInGroupConsole';
import { SoloTravelerConsole } from './archetypes/SoloTravelerConsole';
import { TravelCoordinatorConsole } from './archetypes/TravelCoordinatorConsole';
import { VoEnterpriseConsole } from './archetypes/VoEnterpriseConsole';
import { VoMemberConsole } from './archetypes/VoMemberConsole';

export const ArchetypeConsoleDrawer = React.memo(function ArchetypeConsoleDrawer() {
  const open = useLayer6Store((s) => s.roleConsoleOpen);
  const setRoleConsoleOpen = useLayer6Store((s) => s.setRoleConsoleOpen);
  const setAdvisorDrawerOpen = useLayer6Store((s) => s.setAdvisorDrawerOpen);
  const setAdvisorLedgerOpen = useLayer6Store((s) => s.setAdvisorLedgerOpen);
  const setAdvisorSubMode = useLayer6Store((s) => s.setAdvisorSubMode);
  const portfolioClients = useLayer6Store((s) => s.portfolioClients);
  const autopilotActions = useLayer6Store((s) => s.autopilotActions);
  const clientFrontstagePreview = useLayer6Store((s) => s.clientFrontstagePreview);
  const agencyName = useLayer6Store((s) => s.branding.agencyName);

  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);

  if (!open) return null;

  const config = getArchetypeExperienceConfig(activeArchetype);
  const meta = ARCHETYPE_REGISTRY[activeArchetype];

  const openAdvisorView = (mode: 'closing_room' | 'mission_control') => {
    setAdvisorSubMode(mode);
    setAdvisorDrawerOpen(true);
    setRoleConsoleOpen(false);
  };

  return (
    <aside
      role="dialog"
      aria-label={config.consoleTitle}
      data-testid="archetype-console-drawer"
      data-scroll-isolated="true"
      className="fixed top-(--hud-top) right-3 bottom-4 z-40 w-full max-w-[475px] flex flex-col overflow-hidden rounded-[22px] bg-surface backdrop-blur-2xl border border-line shadow-panel text-[13px] text-ink"
    >
      <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="h-4 w-4 text-ink-soft shrink-0" />
            <span className="font-bold text-[14px] text-ink truncate">{config.consoleTitle}</span>
            <span className="rounded-full bg-ink/[0.07] border border-line-strong px-2 py-0.5 text-[11px] font-mono-tabular font-semibold text-ink shrink-0">
              {meta.shortBadge}
            </span>
          </div>
          <p className="text-[12px] text-muted mt-0.5 leading-snug">{config.consoleSubtitle}</p>
        </div>
        <button
          type="button"
          aria-label="Close role console drawer"
          onClick={() => setRoleConsoleOpen(false)}
          className="rounded-full bg-ink/[0.06] hover:bg-ink/10 p-1.5 text-ink-soft hover:text-ink cursor-pointer shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto oasis-scroll p-4">
        {activeArchetype === 'solo_traveler' && <SoloTravelerConsole />}
        {activeArchetype === 'solo_in_group' && <SoloInGroupConsole />}
        {activeArchetype === 'travel_coordinator' && <TravelCoordinatorConsole />}
        {activeArchetype === 'vo_ts_vc_member' && <VoMemberConsole />}
        {activeArchetype === 'vo_ts_vc_company_member' && <VoEnterpriseConsole />}
        {activeArchetype === 'oasis_company_member' && <OasisFleetOpsConsole />}
        {activeArchetype === 'travel_agent' && (
          <div data-testid="travel-agent-console-redirect" className="space-y-3 rounded-2xl bg-surface border border-line p-4">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ink text-[14px] flex items-center gap-1.5">
                <Briefcase className="h-4 w-4 text-ink-soft" /> {agencyName}
              </span>
              <span className="rounded-full bg-purple-100 border border-purple-300 px-2.5 py-0.5 font-mono-tabular text-[11px] text-purple-800">
                {clientFrontstagePreview ? 'Client Frontstage' : 'Advisor Backstage'}
              </span>
            </div>
            <p className="text-[12px] text-ink-soft leading-relaxed">
              {portfolioClients.length} active client itineraries · {autopilotActions.length} Rule 4 Supervised Autopilot actions staged.
            </p>
            <div className="grid grid-cols-1 gap-2 pt-1">
              <button type="button" onClick={() => openAdvisorView('closing_room')} className="btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-[13px] cursor-pointer">
                <Eye className="h-3.5 w-3.5" /> Open Advisor Closing Room
              </button>
              <button type="button" onClick={() => openAdvisorView('mission_control')} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-100 hover:bg-sky-200 border border-sky-300 py-2 text-[13px] font-semibold text-sky-800 cursor-pointer">
                <ShieldCheck className="h-3.5 w-3.5" /> Open Mission Control ({portfolioClients.length})
              </button>
              <button type="button" onClick={() => { setAdvisorLedgerOpen(true); setRoleConsoleOpen(false); }} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 py-2 text-[13px] font-semibold text-emerald-800 cursor-pointer">
                <Receipt className="h-3.5 w-3.5" /> Open Commission &amp; Split Ledger
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
});
