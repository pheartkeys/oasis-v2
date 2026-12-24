import { useEffect, useRef, useState } from 'react';
import { Palmtree } from 'lucide-react';
import { commandBus, parseInviteTokenFromUrl } from '@oasis/shared';
import { AuthModal } from './components/auth/AuthModal';
import { InviteAcceptModal } from './components/auth/InviteAcceptModal';
import { SpatialCanvas } from './components/canvas/SpatialCanvas';
import { useCameraPhysics } from './components/canvas/useCameraPhysics';
import { OmniComposer } from './components/composer/OmniComposer';
import { ShareDropOverlay } from './components/composer/ShareDropOverlay';
import { ThreadDropDock } from './components/composer/ThreadDropDock';
import { ThreadSheet } from './components/composer/ThreadSheet';
import { AdvisorLedgerModal } from './components/consoles/advisor/AdvisorLedgerModal';
import { AdvisorWorkspaceDrawer } from './components/consoles/advisor/AdvisorWorkspaceDrawer';
import { ArchetypeConsoleDrawer } from './components/consoles/ArchetypeConsoleDrawer';
import { AdvisorModeBar } from './components/consoles/advisor/AdvisorModeBar';
import { ComputerFleetPanel } from './components/consoles/ComputerFleetPanel';
import { ConnectorsHubModal } from './components/connectors/ConnectorsHubModal';
import { ProviderHubModal } from './components/governance/ProviderHubModal';
import { GazeCalibrationOverlay } from './components/handsfree/GazeCalibrationOverlay';
import { HandsFreeFocusRing } from './components/handsfree/HandsFreeFocusRing';
import { NumberedControlLayer } from './components/handsfree/NumberedControlLayer';
import { AnalyticsInspectorModal } from './components/hud/AnalyticsInspectorModal';
import { AxisRulers } from './components/hud/AxisRulers';
import { HudModePod } from './components/hud/HudModePod';
import { HudToolsPod } from './components/hud/HudToolsPod';
import { MobilePairingModal } from './components/hud/MobilePairingModal';
import { SidePanel } from './components/hud/SidePanel';
import { SpatialMinimap } from './components/hud/SpatialMinimap';
import { ZoomControls } from './components/hud/ZoomControls';
import { useSpatialShortcuts } from './components/hud/useSpatialShortcuts';
import { setFlightCamera } from './flight/runFlight';
import { EliminationToast } from './components/layer4/EliminationToast';
import { LoyaltyWalletModal } from './components/layer4/LoyaltyWalletModal';
import { SalienceAndGraphDrawer } from './components/layer4/SalienceAndGraphDrawer';
import { ScoutBotPipMonitor } from './components/layer4/ScoutBotPipMonitor';
import { Tier3ApprovalModal } from './components/layer4/Tier3ApprovalModal';
import { SubmitListingModal } from './components/marketplace/SubmitListingModal';
import { SweepstakesEntryDrawer } from './components/marketplace/SweepstakesEntryDrawer';
import { ConciergeCommsDrawer } from './components/layer5/ConciergeCommsDrawer';
import { ExportTripModal } from './components/layer5/ExportTripModal';
import { GroupMediatorModal } from './components/layer5/GroupMediatorModal';
import { VoiceHuddleBar } from './components/layer5/VoiceHuddleBar';
import { AudibleAlertDrawer } from './components/modes/AudibleAlertDrawer';
import { DigitalLifeSyncModal } from './components/modes/DigitalLifeSyncModal';
import { MemoriesJournalView } from './components/modes/MemoriesJournalView';
import { NowLockedBar } from './components/modes/NowLockedBar';
import { OnTripTimeScrubberBar } from './components/modes/OnTripTimeScrubberBar';
import { VaultModal } from './components/vault/VaultModal';
import { InteractiveGestureTour } from './components/onboarding/InteractiveGestureTour';
import { OnboardingWizard } from './components/onboarding/OnboardingWizard';
import { LandingPage } from './pages/public/LandingPage';
import { OptInConsentCenter } from './pages/public/OptInConsentCenter';
import { PartnerInquiryModal } from './pages/public/PartnerInquiryModal';
import { PrivacyPage } from './pages/public/PrivacyPage';
import { TermsPage } from './pages/public/TermsPage';
import { directorChoreographer } from './demo/directorChoreographer';
import { DirectorHudBar } from './demo/DirectorHudBar';
import { useTreemapLayout } from './hooks/useTreemapLayout';
import { mountWindowMcpBridge } from './mcp/windowMcpBridge';
import { useTripRegistryStore } from './runtime/tripRegistry';
import { useAuthVaultStore } from './state/useAuthVaultStore';
import { useLayer11Store } from './state/useLayer11Store';
import { useLayer6Store } from './state/useLayer6Store';
import { useSpatialStore } from './state/useSpatialStore';

export default function App() {
  useTreemapLayout();
  const worldRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const physics = useCameraPhysics(worldRef);

  const [pairingOpen, setPairingOpen] = useState(false);
  const [analyticsModal, setAnalyticsModal] = useState<{
    open: boolean;
    tab: 'crdt' | 'wallet' | 'telemetry';
  }>({ open: false, tab: 'crdt' });

  const lastToast = useSpatialStore((s) => s.lastToast);
  const setToast = useSpatialStore((s) => s.setToast);
  const deletedTripUndo = useTripRegistryStore((s) => s.deletedTripUndo);
  const undoDeleteTrip = useTripRegistryStore((s) => s.undoDeleteTrip);
  const publicRoute = useLayer11Store((s) => s.publicRoute);
  const viewMode = useTripRegistryStore((s) => s.viewMode);
  const routeMapMode = useTripRegistryStore((s) => s.routeMapMode);
  const missionControl = useLayer6Store((s) => s.advisorSubMode === 'mission_control');
  // Rulers, zoom and overview describe the Mosaic, so they leave with it.
  const mosaicCovered = routeMapMode || viewMode === 'memories' || (viewMode === 'advisor_pro' && missionControl);

  useEffect(() => setFlightCamera(physics), [physics.stepZoom, physics.resetCamera, physics.glideTo]);

  useSpatialShortcuts({
    searchInputRef,
    onStepZoom: physics.stepZoom,
  });

  useEffect(() => {
    mountWindowMcpBridge();
    const desktopBridge = (
      window as Window & { oasisDesktop?: { onDeepLink?: (cb: (url: string) => void) => () => void } }
    ).oasisDesktop;
    const unsubDeepLink = desktopBridge?.onDeepLink?.((url: string) => {
      if (url === 'oasis://action/new-trip') {
        const reg = useTripRegistryStore.getState();
        reg.createTrip({ title: `New Trip #${reg.getTripsForActiveUser().length + 1}`, destination: 'Kyoto, Japan' });
      } else if (url === 'oasis://action/toggle-director') {
        const d = useLayer6Store.getState().director;
        if (!d.active) directorChoreographer.start();
        else if (d.playing) directorChoreographer.pause(false);
        else directorChoreographer.resume();
      } else if (url === 'oasis://action/toggle-clean-chrome') {
        directorChoreographer.toggleCleanCaptureChrome();
      } else {
        const inviteToken = parseInviteTokenFromUrl(url);
        if (inviteToken) {
          useAuthVaultStore.getState().setInviteModalOpen(true, inviteToken);
        }
      }
    });
    if (typeof window !== 'undefined') {
      const urlInviteToken = parseInviteTokenFromUrl(window.location.href);
      if (urlInviteToken) {
        useAuthVaultStore.getState().setInviteModalOpen(true, urlInviteToken);
      }
    }
    return () => {
      unsubDeepLink?.();
    };
  }, []);

  useEffect(() => {
    if (!lastToast) return;
    const t = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [lastToast, setToast]);

  if (publicRoute !== 'app') {
    return (
      <main className="relative h-screen w-screen overflow-hidden bg-ground text-ink">
        {publicRoute === 'privacy' ? <PrivacyPage />
          : publicRoute === 'terms' ? <TermsPage />
          : publicRoute === 'consent' ? <OptInConsentCenter />
          : <LandingPage onOpenPairing={() => setPairingOpen(true)} />}
        <AuthModal />
        <PartnerInquiryModal />
        <MobilePairingModal open={pairingOpen} onClose={() => setPairingOpen(false)} />
        <OnboardingWizard />
        {lastToast && (
          <div
            role="status"
            className="smoke fixed bottom-6 left-1/2 z-50 max-w-[92vw] -translate-x-1/2 rounded-full px-4 py-2 text-[14px] font-medium"
          >
            {lastToast}
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-ground text-ink">
      <header className="hud-bar smoke fixed inset-x-2 top-2 z-40 flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-3xl p-1 pointer-coarse:gap-y-3 xl:flex-nowrap xl:gap-x-2">
        <span className="order-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-coral">
          <Palmtree role="img" aria-label="Oasis" className="h-4 w-4" />
        </span>
        <HudModePod searchInputRef={searchInputRef} />
        <HudToolsPod />
      </header>

      <SpatialCanvas physics={physics} worldRef={worldRef} />
      <MemoriesJournalView />

      {!mosaicCovered && (
        <>
          <AxisRulers />
          <ZoomControls onStepZoom={physics.stepZoom} onResetCamera={physics.resetCamera} />
          <SpatialMinimap
            onGlideToWorld={(cam) => {
              commandBus.signalHumanInterrupt();
              physics.glideTo(cam, 240);
            }}
            onImmediatePanToWorld={(cam) => {
              commandBus.signalHumanInterrupt();
              physics.cancelActiveMotion();
              physics.cameraRef.current = cam;
              physics.applyGpuTransform(cam);
              physics.scheduleStoreSync();
            }}
          />
        </>
      )}

      <AdvisorModeBar />
      <OnTripTimeScrubberBar />
      <NowLockedBar />
      <AudibleAlertDrawer />

      <SidePanel
        onOpenPairing={() => setPairingOpen(true)}
        onOpenAnalytics={() => setAnalyticsModal({ open: true, tab: 'telemetry' })}
      />

      <ThreadDropDock />
      <ThreadSheet />
      <OmniComposer />
      <ShareDropOverlay />

      <ArchetypeConsoleDrawer />
      <AdvisorWorkspaceDrawer />
      <AdvisorLedgerModal />
      <DirectorHudBar />

      <ProviderHubModal />
      <ConnectorsHubModal />
      <ComputerFleetPanel />
      <AuthModal />
      <InviteAcceptModal />
      <VaultModal />
      <LoyaltyWalletModal />
      <Tier3ApprovalModal />
      <SalienceAndGraphDrawer />
      <ScoutBotPipMonitor />
      <EliminationToast />
      <GroupMediatorModal />
      <VoiceHuddleBar />
      <ConciergeCommsDrawer />
      <ExportTripModal />
      <HandsFreeFocusRing />
      <NumberedControlLayer />
      <GazeCalibrationOverlay />
      <DigitalLifeSyncModal />
      <SweepstakesEntryDrawer />
      <SubmitListingModal />
      <OnboardingWizard />
      <InteractiveGestureTour />
      <PartnerInquiryModal />

      <MobilePairingModal open={pairingOpen} onClose={() => setPairingOpen(false)} />

      <AnalyticsInspectorModal
        open={analyticsModal.open}
        initialTab={analyticsModal.tab}
        onClose={() => setAnalyticsModal((m) => ({ ...m, open: false }))}
      />

      {lastToast && (
        <div
          role="status"
          className="dock-center fixed bottom-[calc(max(7rem+var(--message),var(--zoom-y)+3rem)+var(--reply))] z-[46] flex w-max max-w-[92vw] items-center gap-3 rounded-full smoke px-4 py-2 text-[14px] font-medium"
        >
          <span>{lastToast}</span>
          {deletedTripUndo && (
            <button
              type="button"
              onClick={() => undoDeleteTrip()}
              className="btn-glass rounded-full px-2.5 py-0.5 text-[12px] cursor-pointer"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </main>
  );
}
