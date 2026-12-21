import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Cpu,
  Minus,
  Pin,
  Plus,
  RotateCcw,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { cameraReturnStack, LOD_STAGE_META, type CameraState } from '@oasis/shared';
import { directorChoreographer } from '../../demo/directorChoreographer';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGestureStore } from '../../state/useGestureStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useSpatialStore } from '../../state/useSpatialStore';

interface HudZoomIntelPodProps {
  onStepZoom: (direction: -1 | 1) => void;
  onResetCamera: () => void;
  onGlideToWorld: (target: CameraState) => void;
  onOpenAnalytics: (tab: 'crdt' | 'wallet' | 'telemetry') => void;
}

/**
 * Top-Right HUD Pod:
 * Monotonic [- LOD Badge + Reset] stepper, live Density Minimap with collaborator
 * viewport ghosts, consolidated Intelligence menu, Wallet & Overlays, and TripDock toggle.
 */
export const HudZoomIntelPod = React.memo(function HudZoomIntelPod({
  onStepZoom,
  onResetCamera,
  onGlideToWorld,
  onOpenAnalytics,
}: HudZoomIntelPodProps) {
  const lodStage = useSpatialStore((s) => s.lodStage);
  const camera = useSpatialStore((s) => s.camera);
  const viewport = useSpatialStore((s) => s.viewport);
  const layout = useSpatialStore((s) => s.layout);
  const compareTrayIds = useSpatialStore((s) => s.compareTrayIds);
  const tripSegmentsCount = useSpatialStore((s) => s.tripSegments.length);
  const tripDockOpen = useSpatialStore((s) => s.tripDockOpen);
  const openCompareOverlay = useSpatialStore((s) => s.openCompareOverlay);
  const setTripDockOpen = useSpatialStore((s) => s.setTripDockOpen);
  const setToast = useSpatialStore((s) => s.setToast);

  const offlineSimMode = useTripRegistryStore((s) => s.offlineSimMode);
  const setOfflineSimMode = useTripRegistryStore((s) => s.setOfflineSimMode);
  const registryRevision = useTripRegistryStore((s) => s.registryRevision);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);
  const comparePillFlash = useGestureStore((s) => s.comparePillFlash);

  void registryRevision;
  const peers = getActiveRuntime().presence.listPeers();
  const [intelOpen, setIntelOpen] = useState(false);

  const worldW = Math.max(1, layout.worldWidth);
  const worldH = Math.max(1, layout.worldHeight);
  const vpWorldX = -camera.x / Math.max(0.1, camera.scale);
  const vpWorldY = -camera.y / Math.max(0.1, camera.scale);
  const vpWorldW = viewport.width / Math.max(0.1, camera.scale);
  const vpWorldH = viewport.height / Math.max(0.1, camera.scale);

  const handleMinimapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const normX = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    const normY = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
    const targetWorldX = normX * worldW;
    const targetWorldY = normY * worldH;
    onGlideToWorld({
      x: viewport.width * 0.5 - targetWorldX * camera.scale,
      y: viewport.height * 0.5 - targetWorldY * camera.scale,
      scale: camera.scale,
    });
  };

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

        {/* Density Minimap with Collaborator Viewport Ghosts */}
        <svg
          viewBox={`0 0 ${worldW} ${worldH}`}
          onClick={handleMinimapClick}
          aria-label="Spatial density minimap"
          className="hidden 2xl:block w-16 h-8 rounded-lg bg-[#090A0F] border border-white/12 cursor-crosshair shrink-0"
        >
          {layout.tiles.map((tile) => (
            <rect
              key={tile.key}
              x={tile.originX + 30}
              y={tile.originY + 30}
              width={Math.max(20, tile.width - 60)}
              height={Math.max(20, tile.height - 60)}
              fill="rgba(255,255,255,0.06)"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth={30}
            />
          ))}
          {peers.map((p) =>
            p.viewportBounds ? (
              <rect
                key={`ghost-${p.peerId}`}
                x={p.viewportBounds.x}
                y={p.viewportBounds.y}
                width={p.viewportBounds.width}
                height={p.viewportBounds.height}
                fill="none"
                stroke={p.avatarColor}
                strokeWidth={55}
                strokeDasharray="110 70"
              />
            ) : null,
          )}
          <rect
            x={vpWorldX}
            y={vpWorldY}
            width={vpWorldW}
            height={vpWorldH}
            fill="rgba(245,158,11,0.14)"
            stroke="#F59E0B"
            strokeWidth={65}
          />
        </svg>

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
          className="oasis-glass absolute top-12 right-0 z-50 w-56 rounded-2xl p-2 space-y-1 text-[11.5px]"
        >
          {[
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
          ].map((item) => (
            <button
              key={item.label}
              type="button"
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
