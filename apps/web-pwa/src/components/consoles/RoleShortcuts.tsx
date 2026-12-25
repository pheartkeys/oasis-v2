import React from 'react';
import { ARCHETYPE_REGISTRY, getArchetypeExperienceConfig } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { closeHudMenu } from '../hud/HudMenu';

const CHIP = 'min-h-8 pointer-coarse:min-h-10 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-medium hover:bg-sunk cursor-pointer';

function runQuickChip(chipId: string): void {
  const spatial = useSpatialStore.getState();
  const layer6 = useLayer6Store.getState();
  if (chipId === 'solo-waiver') {
    spatial.updateFilters({ maxPrice: 750 });
    spatial.setToast('Showing places with no solo surcharge');
  } else if (chipId === 'solo-transit') {
    spatial.updateFilters({ onlyStepFree: true });
    spatial.setToast('Showing places that are easy to reach late at night');
  } else if (chipId === 'sig-contrast') {
    const next = layer6.soloInGroupView === 'my_view' ? 'group_view' : 'my_view';
    layer6.setSoloInGroupView(next);
    spatial.setToast(`Switched to ${next === 'my_view' ? 'your picks' : 'the group\'s picks'}`);
  } else if (chipId === 'sig-whisper') {
    useGovernanceUiStore.getState().setActiveComposerTarget('dm:@oasis');
    useGovernanceUiStore.getState().setThreadSheetOpen(true);
  } else if (chipId === 'ta-closing') {
    layer6.setAdvisorSubMode('closing_room');
    layer6.setAdvisorDrawerOpen(true);
  } else if (chipId === 'ta-autopilot') {
    layer6.setAdvisorSubMode('mission_control');
    layer6.setAdvisorDrawerOpen(true);
  } else if (chipId === 'tc-policy') {
    spatial.updateFilters({ onlyRefundable: true });
    layer6.setRoleConsoleOpen(true);
  } else if (chipId === 'vo-fifo') {
    useLayer4Store.getState().setLoyaltyWalletOpen(true);
  } else if (chipId === 'vo-bridge') {
    useLayer4Store.getState().setPartnerScopeMode('member_portfolio_only');
    spatial.setToast('Showing club and partner stays, cheapest midweek');
  } else {
    layer6.setRoleConsoleOpen(true);
  }
}

/** Shortcuts for the kind of traveler or professional you are; shown at the top of the Tools menu. */
export const RoleShortcuts = React.memo(function RoleShortcuts() {
  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);
  const soloInGroupView = useLayer6Store((s) => s.soloInGroupView);
  const setAdvisorLedgerOpen = useLayer6Store((s) => s.setAdvisorLedgerOpen);
  const setRoleConsoleOpen = useLayer6Store((s) => s.setRoleConsoleOpen);

  return (
    <section data-testid="archetype-quick-strip" className="space-y-1.5">
      <h2 className="text-[13px] font-semibold">For you: {ARCHETYPE_REGISTRY[activeArchetype].label}</h2>
      <div className="flex flex-wrap gap-1.5">
        {getArchetypeExperienceConfig(activeArchetype).quickChips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            title={chip.promptOrAction}
            onClick={(e) => { closeHudMenu(e); runQuickChip(chip.id); }}
            className={CHIP}
          >
            {chip.id === 'sig-contrast' ? `Showing ${soloInGroupView === 'my_view' ? 'my' : 'group'} view` : chip.label}
          </button>
        ))}
        {activeArchetype === 'travel_agent' && (
          <button type="button" onClick={(e) => { closeHudMenu(e); setAdvisorLedgerOpen(true); }} className={CHIP}>
            Commission ledger
          </button>
        )}
        <button
          type="button"
          data-testid="open-role-console-btn"
          onClick={(e) => { closeHudMenu(e); setRoleConsoleOpen(true); }}
          className={CHIP}
        >
          Open my console
        </button>
      </div>
    </section>
  );
});
