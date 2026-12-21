import { useEffect, useRef, useState } from 'react';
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
import { ArchetypeQuickStrip } from './components/consoles/ArchetypeQuickStrip';
import { ComputerFleetPanel } from './components/consoles/ComputerFleetPanel';
import { ConnectorsHubModal } from './components/connectors/ConnectorsHubModal';
import { ProviderHubModal } from './components/governance/ProviderHubModal';
import { GazeCalibrationOverlay } from './components/handsfree/GazeCalibrationOverlay';
import { HandsFreeFocusRing } from './components/handsfree/HandsFreeFocusRing';
import { NumberedControlLayer } from './components/handsfree/NumberedControlLayer';
import { AnalyticsInspectorModal } from './components/hud/AnalyticsInspectorModal';
import { HudAxisModePod } from './components/hud/HudAxisModePod';
import { HudWorkspacePod } from './components/hud/HudWorkspacePod';
import { HudZoomIntelPod } from './components/hud/HudZoomIntelPod';
import { MobilePairingModal } from './components/hud/MobilePairingModal';
import { ShortlistDrawer } from './components/hud/ShortlistDrawer';
import { SpatialMinimap } from './components/hud/SpatialMinimap';
import { TripDock } from './components/hud/TripDock';
import { useSpatialShortcuts } from './components/hud/useSpatialShortcuts';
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
      <main className="relative h-screen w-screen overflow-hidden bg-[#090A0F] text-zinc-100">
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
            className="oasis-glass fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-full px-4 py-1.5 text-[12px] font-medium text-amber-200 border border-amber-400/35"
          >
            {lastToast}
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#090A0F] text-zinc-100">
      {/* MODULAR 4-POD OASIS-UI SPATIAL HUD */}
      <header className="pointer-events-none fixed top-2.5 left-2.5 right-2.5 z-40 flex flex-wrap lg:flex-nowrap items-center justify-between gap-1.5">
        <HudWorkspacePod onOpenPairing={() => setPairingOpen(true)} />
        <HudAxisModePod searchInputRef={searchInputRef} />
        <HudZoomIntelPod
          onStepZoom={physics.stepZoom}
          onResetCamera={physics.resetCamera}
          onOpenAnalytics={(tab) => setAnalyticsModal({ open: true, tab })}
        />
      </header>

      <SpatialCanvas physics={physics} worldRef={worldRef} />
      <MemoriesJournalView />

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

      <ArchetypeQuickStrip />
      <OnTripTimeScrubberBar />
      <NowLockedBar />
      <AudibleAlertDrawer />

      <TripDock />
      <ShortlistDrawer />

      {/* UNIFIED BOTTOM-CENTER OMNICOMPOSER, THREAD DROP DOCK, THREAD SHEET & OMNICHANNEL DROP OVERLAY */}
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
          className="oasis-glass fixed bottom-24 left-1/2 -translate-x-1/2 z-40 rounded-full px-4 py-1.5 flex items-center gap-2.5 text-[12px] font-medium text-amber-200 border border-amber-400/35"
        >
          <span>{lastToast}</span>
          {deletedTripUndo && (
            <button
              type="button"
              onClick={() => undoDeleteTrip()}
              className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-[#090A0F] cursor-pointer"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </main>
  );
}
