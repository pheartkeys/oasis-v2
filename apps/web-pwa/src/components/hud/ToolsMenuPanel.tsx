import React from 'react';
import { FREEFALL_MODE_META, FREEFALL_MODES } from '@oasis/shared';
import { directorChoreographer } from '../../demo/directorChoreographer';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer10Store } from '../../state/useLayer10Store';
import { useLayer11Store } from '../../state/useLayer11Store';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useLayer8Store } from '../../state/useLayer8Store';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { RoleShortcuts } from '../consoles/RoleShortcuts';
import { closeHudMenu, PANEL_HEADING, Segmented } from './HudMenu';

interface ToolItem {
  label: string;
  /** What it covers, in the words people may look for. */
  hint: string;
  testId: string;
  action: () => void;
  /** Present on switches only. */
  on?: boolean;
}

/** Every tool in the app, grouped by what you'd be trying to do. */
export const ToolsMenuPanel = React.memo(function ToolsMenuPanel({ onOpenAnalytics }: { onOpenAnalytics: () => void }) {
  const offline = useTripRegistryStore((s) => s.offlineSimMode);
  const setOffline = useTripRegistryStore((s) => s.setOfflineSimMode);
  const vaultUnlocked = useAuthVaultStore((s) => s.vaultUnlocked);
  const executionMode = useGovernanceUiStore((s) => s.agentExecutionMode);
  const setExecutionMode = useGovernanceUiStore((s) => s.setAgentExecutionMode);
  const offersOn = useLayer10Store((s) =>
    s.consent.sponsoredOffersEnabled || s.consent.sweepstakesEnabled ||
    s.consent.localBusinessOffersEnabled || s.consent.nativeAdsEnabled,
  );

  const groups: ReadonlyArray<{ title: string; items: ToolItem[] }> = [
    {
      title: 'Plan together',
      items: [
        { label: 'Accounts and invites', hint: 'Sign in, invite links', testId: 'intel-account-invites-btn', action: () => useAuthVaultStore.getState().setAuthModalOpen(true, 'signin') },
        { label: 'Settle it as a group', hint: 'Votes, fair shares, villa rooms', testId: 'intel-mediator-btn', action: () => useLayer5Store.getState().setMediatorOpen(true) },
        { label: 'Talk to Oasis', hint: 'Voice commands and group calls', testId: 'intel-voice-huddle-btn', action: () => useLayer5Store.getState().setVoiceBarOpen(true) },
        { label: 'Message a concierge', hint: 'Requests to hotels and hosts', testId: 'intel-concierge-btn', action: () => useLayer5Store.getState().setCommsDrawerOpen(true) },
        { label: 'Export and share', hint: 'Calendar file, public page', testId: 'intel-export-btn', action: () => useLayer5Store.getState().setExportModalOpen(true) },
      ],
    },
    {
      title: 'Points and savings',
      items: [
        { label: 'Loyalty wallet', hint: 'Points, perks, club membership', testId: 'open-wallet-btn', action: () => useLayer4Store.getState().setLoyaltyWalletOpen(true) },
        { label: 'Private vault', hint: vaultUnlocked ? 'Unlocked' : 'Gift cards and member numbers, encrypted', testId: 'open-vault-modal-btn', action: () => useAuthVaultStore.getState().setVaultModalOpen(true) },
        { label: 'Deals and sweepstakes', hint: 'Free to enter', testId: 'intel-sweepstakes-drawer-btn', action: () => useLayer10Store.getState().openSweepstakesDrawer() },
        { label: 'Sponsored offers', hint: 'Show paid placements, always labelled', testId: 'intel-sponsored-consent-toggle', on: offersOn, action: () => useLayer10Store.getState().toggleAllSponsoredOptIn(!offersOn) },
        { label: 'List your own place', hint: 'Homes and local businesses', testId: 'intel-submit-listing-btn', action: () => useLayer10Store.getState().setSubmitListingOpen(true) },
      ],
    },
    {
      title: 'Your results and data',
      items: [
        { label: 'What matters to you', hint: 'Tune what ranks first, trip graph', testId: 'intel-salience-btn', action: () => useLayer4Store.getState().setSalienceDrawerOpen(true) },
        { label: 'Import email and calendar', hint: 'Bookings, events, phone calls', testId: 'intel-digital-life-btn', action: () => useLayer9Store.getState().setDigitalLifeModalOpen(true) },
        { label: 'Connected accounts', hint: 'AwardWallet, chat bots, MCP', testId: 'intel-connectors-hub-btn', action: () => useLayer8Store.getState().setConnectorsHubOpen(true) },
        {
          label: 'Work offline', hint: offline ? 'On. Changes sync when you reconnect' : 'Try the app without a connection', testId: 'intel-offline-toggle', on: offline,
          action: () => {
            setOffline(!offline);
            useSpatialStore.getState().setToast(offline ? 'Back online. Your changes are synced.' : 'Working offline. Changes will sync when you reconnect.');
          },
        },
        { label: 'Privacy, terms and consent', hint: 'And the public home page', testId: 'intel-landing-consent-btn', action: () => useLayer11Store.getState().navigateRoute('landing') },
      ],
    },
    {
      title: 'Hands-free and helpers',
      items: [
        { label: 'Look and speak', hint: 'Gaze control and calibration', testId: 'intel-handsfree-gaze-btn', action: () => useLayer9Store.getState().setCalibrationOpen(true) },
        { label: 'Number every control', hint: 'Pick by number, ⌥N', testId: 'intel-numbered-overlay-btn', action: () => useLayer9Store.getState().toggleNumberedOverlay() },
        { label: 'Watch the scout bot', hint: 'See what it is checking', testId: 'intel-scout-pip-btn', action: () => useLayer4Store.getState().setScoutPipOpen(true) },
        { label: 'AI models and keys', hint: 'Use your own provider', testId: 'intel-provider-hub-btn', action: () => useGovernanceUiStore.getState().setProviderHubOpen(true) },
        { label: 'Computers', hint: 'Run helpers here or in the cloud', testId: 'intel-computer-fleet-btn', action: () => useLayer8Store.getState().setFleetPanelOpen(true) },
      ],
    },
    {
      title: 'For professionals',
      items: [
        { label: 'Role console', hint: 'Owner, agent, planner and staff views', testId: 'intel-role-console-btn', action: () => useLayer6Store.getState().setRoleConsoleOpen(true) },
        {
          label: 'Advisor desk', hint: 'Clients and commission ledger', testId: 'intel-advisor-btn',
          action: () => {
            useTripRegistryStore.getState().setViewMode('advisor_pro');
            useLayer6Store.getState().setAdvisorDrawerOpen(true);
          },
        },
        { label: 'Diagnostics', hint: 'Analytics, sync and speed', testId: 'intel-analytics-btn', action: onOpenAnalytics },
      ],
    },
    {
      title: 'Learn Oasis',
      items: [
        { label: 'Set up and take the tour', hint: 'Four short steps', testId: 'intel-onboarding-tour-btn', action: () => useLayer11Store.getState().openWizard(1) },
        { label: 'Watch the demo', hint: 'Two minutes, ⇧⌘D', testId: 'intel-director-btn', action: () => directorChoreographer.start() },
      ],
    },
  ];

  return (
    <div className="space-y-4">
      <RoleShortcuts />

      <Segmented
        label="What Oasis may do on its own"
        value={executionMode}
        onChange={setExecutionMode}
        options={FREEFALL_MODES.map((m) => ({ id: m, label: FREEFALL_MODE_META[m].label, testId: `intel-freefall-${m}` }))}
        hint={`${FREEFALL_MODE_META[executionMode].description} Paying always needs your approval.`}
      />

      <div className="space-y-4">
        {groups.map((group) => (
          <section key={group.title}>
            <h2 className={PANEL_HEADING}>{group.title}</h2>
            {group.items.map((item) => (
              <button
                key={item.testId}
                type="button"
                data-testid={item.testId}
                role={item.on === undefined ? undefined : 'switch'}
                aria-checked={item.on}
                onClick={(e) => { if (item.on === undefined) closeHudMenu(e); item.action(); }}
                className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-sunk cursor-pointer"
              >
                <span className="min-w-0">
                  <span className="block text-[14px] font-medium leading-snug">{item.label}</span>
                  <span className="block text-[12px] leading-snug text-muted">{item.hint}</span>
                </span>
                {item.on !== undefined && (
                  <span aria-hidden="true" className={`flex h-5 w-9 shrink-0 rounded-full p-0.5 ${item.on ? 'justify-end bg-emerald-600' : 'bg-line-strong'}`}>
                    <span className="h-4 w-4 rounded-full bg-white" />
                  </span>
                )}
              </button>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
});
