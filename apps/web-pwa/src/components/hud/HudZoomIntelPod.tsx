import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Cpu,
  Crosshair,
  Lock,
  Minus,
  Pin,
  Plus,
  RotateCcw,
  ShieldCheck,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { FREEFALL_MODE_META, FREEFALL_MODES, cameraReturnStack, LOD_STAGE_META } from '@oasis/shared';
import { directorChoreographer } from '../../demo/directorChoreographer';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';
import { useGestureStore } from '../../state/useGestureStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer10Store } from '../../state/useLayer10Store';
import { useLayer11Store } from '../../state/useLayer11Store';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useLayer8Store } from '../../state/useLayer8Store';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';

interface HudZoomIntelPodProps {
  onStepZoom: (direction: -1 | 1) => void;
  onResetCamera: () => void;
  onOpenAnalytics: (tab: 'crdt' | 'wallet' | 'telemetry') => void;
}

/**
 * Top-Right HUD Pod:
 * Monotonic [- LOD Badge + Reset] stepper, Spatial MiniMap toggle,
 * consolidated Intelligence menu, Wallet & Overlays, and TripDock toggle.
 */
export const HudZoomIntelPod = React.memo(function HudZoomIntelPod({
  onStepZoom,
  onResetCamera,
  onOpenAnalytics,
}: HudZoomIntelPodProps) {
  const lodStage = useSpatialStore((s) => s.lodStage);
  const camera = useSpatialStore((s) => s.camera);
  const compareTrayIds = useSpatialStore((s) => s.compareTrayIds);
  const tripSegmentsCount = useSpatialStore((s) => s.tripSegments.length);
  const tripDockOpen = useSpatialStore((s) => s.tripDockOpen);
  const openCompareOverlay = useSpatialStore((s) => s.openCompareOverlay);
  const setTripDockOpen = useSpatialStore((s) => s.setTripDockOpen);
  const setToast = useSpatialStore((s) => s.setToast);

  const offlineSimMode = useTripRegistryStore((s) => s.offlineSimMode);
  const setOfflineSimMode = useTripRegistryStore((s) => s.setOfflineSimMode);
  const comparePillFlash = useGestureStore((s) => s.comparePillFlash);
  const minimapOpen = useGestureStore((s) => s.minimapOpen);
  const toggleMinimap = useGestureStore((s) => s.toggleMinimap);
  const vaultUnlocked = useAuthVaultStore((s) => s.vaultUnlocked);
  const setVaultModalOpen = useAuthVaultStore((s) => s.setVaultModalOpen);
  const setAuthModalOpen = useAuthVaultStore((s) => s.setAuthModalOpen);
  const agentExecutionMode = useGovernanceUiStore((s) => s.agentExecutionMode);
  const setAgentExecutionMode = useGovernanceUiStore((s) => s.setAgentExecutionMode);
  const anyCommercialOn = useLayer10Store((s) =>
    s.consent.sponsoredOffersEnabled || s.consent.sweepstakesEnabled ||
    s.consent.localBusinessOffersEnabled || s.consent.nativeAdsEnabled,
  );

  const [intelOpen, setIntelOpen] = useState(false);

  return (
    <div className="pointer-events-auto relative flex items-center gap-1 shrink-0">
      <div className="oasis-glass rounded-2xl px-1.5 py-1 flex items-center gap-1 text-[10.5px]">
        {/* Monotonic Zoom Stepper */}
        <button
          type="button"
          aria-label="Zoom out one LOD step"
          onClick={() => onStepZoom(-1)}
          className="rounded-lg bg-white/10 hover:bg-white/20 p-1 text-white cursor-pointer"
        >
          <Minus className="h-3 w-3" />
        </button>

        <div data-testid="lod-badge" className="px-1 text-center font-mono-tabular min-w-[74px]">
          <div className="text-[10.5px] font-bold text-amber-300 leading-tight">{lodStage}</div>
          <div className="text-[9px] text-zinc-400 leading-tight">
            {LOD_STAGE_META[lodStage].name} · {camera.scale.toFixed(2)}x
          </div>
        </div>

        <button
          type="button"
          aria-label="Zoom in one LOD step"
          onClick={() => onStepZoom(1)}
          className="rounded-lg bg-white/10 hover:bg-white/20 p-1 text-white cursor-pointer"
        >
          <Plus className="h-3 w-3" />
        </button>

        <button
          type="button"
          aria-label="Reset camera"
          onClick={onResetCamera}
          className="rounded-lg bg-white/[0.06] hover:bg-white/15 p-1 text-zinc-300 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
        </button>

        {/* Collapsible Spatial MiniMap Toggle (V1 Crosshair parity) */}
        <button
          type="button"
          data-testid="toggle-minimap-btn"
          aria-label="Toggle density minimap"
          title="Spatial Density MiniMap"
          onClick={toggleMinimap}
          className={`rounded-lg p-1 cursor-pointer transition border ${
            minimapOpen
              ? 'bg-amber-400/20 text-amber-300 border-amber-400/40'
              : 'bg-white/[0.06] hover:bg-white/15 text-zinc-300 border-transparent'
          }`}
        >
          <Crosshair className="h-3 w-3" />
        </button>

        {/* Consolidated Intelligence Menu */}
        <button
          type="button"
          aria-label="Intel"
          onClick={() => setIntelOpen((o) => !o)}
          className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10.5px] font-semibold border cursor-pointer ${
            offlineSimMode
              ? 'bg-rose-500/20 text-rose-200 border-rose-400/50'
              : 'bg-white/[0.06] text-zinc-200 border-white/12 hover:border-amber-400/50'
          }`}
        >
          {offlineSimMode ? <WifiOff className="h-3 w-3" /> : <Cpu className="h-3 w-3 text-amber-400" />}
          <span className="hidden sm:inline">Intel</span>
        </button>

        {/* Wallet & Overlays */}
        <button
          type="button"
          onClick={() => useLayer4Store.getState().setLoyaltyWalletOpen(true)}
          aria-label="Wallet and Overlays"
          title="Wallet & Overlays"
          className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/12 px-1.5 py-1 text-[10px] text-zinc-200 cursor-pointer whitespace-nowrap"
        >
          <Wallet className="h-3 w-3 text-amber-400" />
          <span className="hidden 2xl:inline">Wallet</span>
        </button>

        {/* Zero-Knowledge Encrypted Vault */}
        <button
          type="button"
          data-testid="open-vault-modal-btn"
          onClick={() => setVaultModalOpen(true)}
          aria-label="Zero-Knowledge Vault"
          title={vaultUnlocked ? 'Vault Unlocked (AES-256-GCM)' : 'Open Zero-Knowledge Vault'}
          className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-1 text-[10px] cursor-pointer whitespace-nowrap ${
            vaultUnlocked
              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
              : 'bg-white/[0.06] hover:bg-white/15 text-zinc-200 border-white/12'
          }`}
        >
          {vaultUnlocked ? <ShieldCheck className="h-3 w-3 text-emerald-400" /> : <Lock className="h-3 w-3 text-emerald-400" />}
          <span className="hidden 2xl:inline">Vault</span>
        </button>

        {compareTrayIds.length >= 1 && (
          <button
            type="button"
            data-testid="hud-compare-pill"
            onClick={() => {
              if (compareTrayIds.length < 2) {
                setToast('1/2 in Compare · Swipe another card left to compare');
                return;
              }
              const sp = useSpatialStore.getState();
              cameraReturnStack.pushOnEntry(
                sp.activeTripId,
                { x: sp.camera.x, y: sp.camera.y, scale: sp.camera.scale, committedScale: sp.committedScale, lodStage: sp.lodStage, sourceItemId: compareTrayIds[0] ?? null, capturedAt: Date.now() },
                Boolean(sp.focusedItemId || sp.compareOverlayOpen),
              );
              openCompareOverlay(compareTrayIds);
            }}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold cursor-pointer transition-all ${
              compareTrayIds.length >= 2
                ? 'bg-sky-400 text-[#090A0F]'
                : 'bg-sky-400/20 text-sky-200 border border-sky-400/55'
            } ${comparePillFlash ? 'ring-2 ring-amber-400 scale-105' : ''}`}
          >
            <ArrowLeftRight className="h-3 w-3" />
            {compareTrayIds.length >= 2 ? `Cmp (${compareTrayIds.length})` : 'Cmp (1/2)'}
          </button>
        )}

        <button
          type="button"
          onClick={() => setTripDockOpen(!tripDockOpen)}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${
            tripSegmentsCount > 0 ? 'oasis-amber-btn' : 'bg-white/10 text-zinc-200 hover:bg-white/15'
          }`}
        >
          <Pin className="h-3 w-3" />
          <span>{tripSegmentsCount}</span>
        </button>
      </div>

      {intelOpen && (
        <div
          data-scroll-isolated="true"
          className="oasis-glass absolute top-12 right-0 z-50 w-56 max-h-[62vh] overflow-y-auto oasis-scroll rounded-2xl p-2 space-y-1 text-[11.5px]"
        >
          <div className="px-1.5 pt-0.5 pb-1.5 border-b border-white/10 space-y-1">
            <div className="text-[9.5px] uppercase tracking-wider text-zinc-400 font-semibold">FreeFall Mode</div>
            <div className="grid grid-cols-4 gap-1">
              {FREEFALL_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  data-testid={`intel-freefall-${m}`}
                  onClick={() => {
                    setAgentExecutionMode(m);
                    setToast(`FreeFall mode: ${FREEFALL_MODE_META[m].label}`);
                  }}
                  className={`rounded-lg py-1 text-[10px] font-semibold border cursor-pointer ${
                    agentExecutionMode === m
                      ? 'bg-amber-400 text-[#090A0F] border-amber-300'
                      : 'bg-white/[0.06] text-zinc-300 border-white/12 hover:bg-white/15'
                  }`}
                >
                  {FREEFALL_MODE_META[m].shortLabel}
                </button>
              ))}
            </div>
          </div>
          {[
            {
              label: 'Hands-Free Gaze & Calibration',
              testId: 'intel-handsfree-gaze-btn',
              action: () => useLayer9Store.getState().setCalibrationOpen(true),
            },
            {
              label: 'Numbered Controls (Alt+N)',
              testId: 'intel-numbered-overlay-btn',
              action: () => useLayer9Store.getState().toggleNumberedOverlay(),
            },
            {
              label: 'Digital Life Sync (Email / Cal / SIP)',
              testId: 'intel-digital-life-btn',
              action: () => useLayer9Store.getState().setDigitalLifeModalOpen(true),
            },
            {
              label: 'Post-Trip Memories & IOU Mode',
              testId: 'intel-memories-mode-btn',
              action: () => {
                useTripRegistryStore.getState().setViewMode('memories');
                useLayer9Store.getState().refreshMemoriesJournal();
              },
            },
            { label: 'Zero-Knowledge Vault', action: () => setVaultModalOpen(true) },
            { label: 'Account & Trip Invites', action: () => setAuthModalOpen(true, 'signin') },
            {
              label: 'Connectors Hub (MCP, Bots, AwardWallet)',
              testId: 'intel-connectors-hub-btn',
              action: () => useLayer8Store.getState().setConnectorsHubOpen(true),
            },
            {
              label: 'Computer Fleet (Local / Cloud)',
              testId: 'intel-computer-fleet-btn',
              action: () => useLayer8Store.getState().setFleetPanelOpen(true),
            },
            { label: 'Role Console (7 Archetypes)', action: () => useLayer6Store.getState().setRoleConsoleOpen(true) },
            {
              label: 'Advisor Pro & Commission Ledger',
              action: () => {
                useTripRegistryStore.getState().setViewMode('advisor_pro');
                useLayer6Store.getState().setAdvisorDrawerOpen(true);
              },
            },
            { label: 'Model Governance & BYOS Hub', action: () => useGovernanceUiStore.getState().setProviderHubOpen(true) },
            { label: 'Salience Mix & Trip Graph', action: () => useLayer4Store.getState().setSalienceDrawerOpen(true) },
            { label: 'Group Mediator & Villa Equity', action: () => useLayer5Store.getState().setMediatorOpen(true) },
            { label: 'Voice Huddle & Reflex VAD', action: () => useLayer5Store.getState().setVoiceBarOpen(true) },
            { label: 'Concierge Comms (Tier 1–3)', action: () => useLayer5Store.getState().setCommsDrawerOpen(true) },
            { label: 'Scout Bot PIP Monitor', action: () => useLayer4Store.getState().setScoutPipOpen(true) },
            { label: 'Loyalty Wallet & MVC Abound', action: () => useLayer4Store.getState().setLoyaltyWalletOpen(true) },
            {
              label: 'Submit P2P / Local Listing',
              testId: 'intel-submit-listing-btn',
              action: () => useLayer10Store.getState().setSubmitListingOpen(true),
            },
            {
              label: 'Sponsored Deals & Sweepstakes',
              testId: 'intel-sweepstakes-drawer-btn',
              action: () => useLayer10Store.getState().openSweepstakesDrawer(),
            },
            {
              label: anyCommercialOn ? 'Sponsored Offers: ON' : 'Sponsored Offers: OFF',
              testId: 'intel-sponsored-consent-toggle',
              action: () => useLayer10Store.getState().toggleAllSponsoredOptIn(!anyCommercialOn),
            },
            { label: 'Export & Publish (.ics / .oasis)', action: () => useLayer5Store.getState().setExportModalOpen(true) },
            { label: 'Analytics & CRDT Inspector', action: () => onOpenAnalytics('telemetry') },
            {
              label: offlineSimMode ? 'Offline Sim: ON (Reconnect)' : 'Offline Sim: OFF (Airplane)',
              action: () => {
                setOfflineSimMode(!offlineSimMode);
                setToast(!offlineSimMode ? 'PWA Offline Vault queuing CRDT updates' : 'Reconnected · Reconciling CRDT queue');
              },
            },
            {
              label: 'Demo Director (120s Showcase ⌘⇧D)',
              action: () => directorChoreographer.start(),
            },
            {
              label: 'Onboarding Wizard & Gesture Tour',
              testId: 'intel-onboarding-tour-btn',
              action: () => useLayer11Store.getState().openWizard(1),
            },
            {
              label: 'Public Landing, Legal & Consent',
              testId: 'intel-landing-consent-btn',
              action: () => useLayer11Store.getState().navigateRoute('landing'),
            },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              data-testid={'testId' in item ? item.testId : undefined}
              onClick={() => {
                item.action();
                setIntelOpen(false);
              }}
              className="w-full rounded-xl px-2.5 py-1.5 text-left text-zinc-200 hover:bg-white/10 hover:text-amber-200 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
