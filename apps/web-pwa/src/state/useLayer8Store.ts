import { create } from 'zustand';
import {
  buildMicroQuantileTreemap, computeMembershipPerkAdjustment, ComputerExecutionRouter, ConnectorRegistry,
  fetchLiveFxRates, fetchOpenMeteoWeather, MCP_TOOL_CATALOG, updateLiveFxRates,
  type AwardWalletSyncResult, type BotChannelScope, type BotDirectoryEntry, type ComputerNodeState,
  type ComputerNodeTarget, type ComputerTaskKind, type ComputerTaskResult, type ExternalMcpHealthResult,
  type ExternalMcpServerConfig, type LiveFxRatesResult, type MosaicItem, type OpenMeteoWeatherResult,
  type ProactiveWatcherAlert, type ProgramMembershipEntry, type RemotePipFrame, type VaultLoyaltyItem,
} from '@oasis/shared';
import { useAuthVaultStore } from './useAuthVaultStore';
import { useLayer4Store } from './useLayer4Store';
import { buildAttentionContext } from './attentionSignals';
import { useSpatialStore } from './useSpatialStore';

export type ConnectorsHubTab = 'plugins_mcp' | 'bots' | 'awardwallet' | 'programs';

export interface RegisterCustomBotInput {
  id?: string; handle: string; name: string; channelScope?: BotChannelScope[];
  governanceTierCap?: BotDirectoryEntry['governanceTierCap']; systemBrief: string; muted?: boolean;
}

export interface Layer8StoreState {
  connectorsHubOpen: boolean; connectorsActiveTab: ConnectorsHubTab; fleetPanelOpen: boolean;
  mcpServers: ExternalMcpServerConfig[]; mcpHealthById: Record<string, ExternalMcpHealthResult>;
  coreMcpToolCount: number; mergedMcpToolCount: number;
  bots: BotDirectoryEntry[];
  lastAwardWalletSync: AwardWalletSyncResult | null; pendingLockedVaultItems: VaultLoyaltyItem[];
  awardWalletExpiryAlerts: ProactiveWatcherAlert[];
  memberships: ProgramMembershipEntry[]; membershipTotalCreditUsd: number;
  globalTarget: ComputerNodeTarget; taskTargets: Partial<Record<ComputerTaskKind, ComputerNodeTarget>>;
  failoverEnabled: boolean; nodes: ComputerNodeState[]; latestPipFrame: RemotePipFrame | null;
  liveWeather: OpenMeteoWeatherResult | null; liveFxSource: LiveFxRatesResult['source'] | null;

  setConnectorsHubOpen: (open: boolean, tab?: ConnectorsHubTab) => void;
  setConnectorsActiveTab: (tab: ConnectorsHubTab) => void;
  setFleetPanelOpen: (open: boolean) => void;
  registerMcpServer: (config: ExternalMcpServerConfig) => ExternalMcpServerConfig;
  toggleMcpServer: (id: string, enabled?: boolean) => ExternalMcpServerConfig | null;
  removeMcpServer: (id: string) => boolean;
  probeMcpServer: (id: string, fetchImpl?: typeof fetch) => Promise<ExternalMcpHealthResult>;
  registerCustomBot: (input: RegisterCustomBotInput) => BotDirectoryEntry;
  toggleBotMuted: (id: string, muted?: boolean) => BotDirectoryEntry | null;
  removeCustomBot: (id: string) => boolean;
  syncAwardWallet: (opts?: { apiKey?: string; userId?: string; fetchImpl?: typeof fetch }) =>
    Promise<{ syncResult: AwardWalletSyncResult; vaultItems: VaultLoyaltyItem[]; stagedForUnlock: boolean }>;
  flushPendingAwardWalletToVault: () => Promise<number>;
  addMembership: (entry: ProgramMembershipEntry) => ProgramMembershipEntry;
  toggleMembership: (id: string, active?: boolean) => ProgramMembershipEntry | null;
  removeMembership: (id: string) => boolean;
  setGlobalTarget: (target: ComputerNodeTarget) => void;
  setTaskTarget: (kind: ComputerTaskKind, target: ComputerNodeTarget | null) => void;
  setFailoverEnabled: (enabled: boolean) => void;
  pauseFleetNode: (target: ComputerNodeTarget) => void;
  resumeFleetNode: (target: ComputerNodeTarget) => void;
  terminateFleetSession: (sessionId: string) => boolean;
  runFleetScoutAudit: (item: MosaicItem, opts?: { rawHtmlHint?: string }) => Promise<ComputerTaskResult>;
  refreshLiveFeeds: (lat: number, lng: number, opts?: { locationLabel?: string; fetchImpl?: typeof fetch }) =>
    Promise<{ weather: OpenMeteoWeatherResult | null; fxSource: LiveFxRatesResult['source'] | null }>;
  resetLayer8ForTesting: () => void;
}

let registry = new ConnectorRegistry();
let router = new ComputerExecutionRouter();
const appliedMembershipOffsetById = new Map<string, number>();

export const getLayer8Registry = (): ConnectorRegistry => registry;
export const getLayer8Router = (): ComputerExecutionRouter => router;

const sumActiveCredits = (list: readonly ProgramMembershipEntry[]): number =>
  Math.round(list.filter((m) => m.active).reduce((acc, m) => acc + Math.max(0, m.annualCreditUsd ?? 0), 0));

async function writeLoyaltyItemsToVault(items: readonly VaultLoyaltyItem[]): Promise<{ written: number; failed: VaultLoyaltyItem[] }> {
  const failed: VaultLoyaltyItem[] = [];
  let written = 0;
  for (const item of items) {
    try {
      await useAuthVaultStore.getState().addLoyaltyItem({
        label: item.label, programName: item.programName, memberNumber: item.memberNumber,
        pointsBalance: item.pointsBalance, eliteTier: item.eliteTier, freeNightAwards: item.freeNightAwards,
        pointValueUsd: item.pointValueUsd, expirationCliffDate: item.expirationCliffDate, notes: item.notes,
      });
      written += 1;
    } catch {
      failed.push(item);
    }
  }
  return { written, failed };
}

function applyMembershipsToSpatialStore(memberships: readonly ProgramMembershipEntry[], clearOnly = false): void {
  const sp = useSpatialStore.getState();
  const updatedItems = sp.items.map((item) => {
    const prevOffset = appliedMembershipOffsetById.get(item.id) ?? 0;
    const restored = item.effectiveCost + prevOffset;
    const nextOffset = clearOnly ? 0 : Math.round(computeMembershipPerkAdjustment(memberships, item).totalCreditUsd);
    if (nextOffset === 0) appliedMembershipOffsetById.delete(item.id);
    else appliedMembershipOffsetById.set(item.id, nextOffset);
    const nextEff = Math.max(0, restored - nextOffset);
    return nextEff === item.effectiveCost ? item : { ...item, effectiveCost: nextEff };
  });
  if (!updatedItems.some((it, i) => it !== sp.items[i])) return;
  const nextReqId = sp.layoutRequestSeq + 1;
  const nextLayout = buildMicroQuantileTreemap({
    requestId: nextReqId, items: updatedItems, xAxis: sp.xAxis, yAxis: sp.yAxis,
    effectiveCostMode: sp.effectiveCostMode, searchMode: sp.searchMode, filters: sp.filters,
    eliminatedIds: sp.eliminatedIds, constitution: sp.tripDna.tripConstitution, saliencePolicy: sp.saliencePolicy,
    attention: buildAttentionContext(),
  });
  useSpatialStore.setState({ items: updatedItems, layout: nextLayout, layoutRequestSeq: nextReqId });
}

function buildInitialState() {
  const memberships = registry.listMemberships();
  const routing = router.getRoutingConfig();
  return {
    connectorsHubOpen: false, connectorsActiveTab: 'plugins_mcp' as ConnectorsHubTab, fleetPanelOpen: false,
    mcpServers: registry.mcp.listServers(), mcpHealthById: {} as Record<string, ExternalMcpHealthResult>,
    coreMcpToolCount: MCP_TOOL_CATALOG.length, mergedMcpToolCount: registry.mcp.getMergedMcpToolCatalog().length,
    bots: registry.listBots(),
    lastAwardWalletSync: null as AwardWalletSyncResult | null,
    pendingLockedVaultItems: [] as VaultLoyaltyItem[], awardWalletExpiryAlerts: [] as ProactiveWatcherAlert[],
    memberships, membershipTotalCreditUsd: sumActiveCredits(memberships),
    globalTarget: routing.globalTarget, taskTargets: routing.taskOverrides, failoverEnabled: routing.failoverEnabled,
    nodes: router.listNodes(), latestPipFrame: null as RemotePipFrame | null,
    liveWeather: null as OpenMeteoWeatherResult | null, liveFxSource: null as LiveFxRatesResult['source'] | null,
  };
}

export const useLayer8Store = create<Layer8StoreState>((set, get) => ({
  ...buildInitialState(),

  setConnectorsHubOpen: (open, tab) => set((s) => ({ connectorsHubOpen: open, connectorsActiveTab: tab ?? s.connectorsActiveTab })),
  setConnectorsActiveTab: (tab) => set({ connectorsActiveTab: tab }),
  setFleetPanelOpen: (open) => set({ fleetPanelOpen: open }),

  registerMcpServer: (config) => {
    const saved = registry.mcp.registerServer(config);
    set({ mcpServers: registry.mcp.listServers(), mergedMcpToolCount: registry.mcp.getMergedMcpToolCatalog().length });
    useSpatialStore.getState().setToast(`Registered MCP server "${saved.name}" (${saved.permissionScope})`);
    return saved;
  },

  toggleMcpServer: (id, enabled) => {
    const current = registry.mcp.listServers().find((s) => s.id === id);
    if (!current) return null;
    const updated = registry.mcp.setServerEnabled(id, enabled ?? !current.enabled);
    set({ mcpServers: registry.mcp.listServers(), mergedMcpToolCount: registry.mcp.getMergedMcpToolCatalog().length });
    return updated;
  },

  removeMcpServer: (id) => {
    const removed = registry.mcp.removeServer(id);
    if (removed) {
      set((s) => {
        const nextHealth = { ...s.mcpHealthById };
        delete nextHealth[id];
        return { mcpServers: registry.mcp.listServers(), mcpHealthById: nextHealth, mergedMcpToolCount: registry.mcp.getMergedMcpToolCatalog().length };
      });
    }
    return removed;
  },

  probeMcpServer: async (id, fetchImpl) => {
    const res = await registry.mcp.probeServerHealth(id, fetchImpl);
    set((s) => ({ mcpHealthById: { ...s.mcpHealthById, [id]: res }, mergedMcpToolCount: registry.mcp.getMergedMcpToolCatalog().length }));
    useSpatialStore.getState().setToast(
      res.ok ? `MCP probe ${id}: ${res.status} (${res.toolCount} tools, ${res.latencyMs}ms)` : `MCP probe ${id} failed: ${res.error ?? res.status}`,
    );
    return res;
  },

  registerCustomBot: (input) => {
    const bot = registry.registerCustomBot(input);
    set({ bots: registry.listBots() });
    useSpatialStore.getState().setToast(`Registered custom bot ${bot.handle} (${bot.governanceTierCap})`);
    return bot;
  },

  toggleBotMuted: (id, muted) => {
    const updated = registry.toggleBotMuted(id, muted);
    if (updated) set({ bots: registry.listBots() });
    return updated;
  },

  removeCustomBot: (id) => {
    const ok = registry.removeCustomBot(id);
    if (ok) set({ bots: registry.listBots() });
    return ok;
  },

  syncAwardWallet: async (opts) => {
    const auth = useAuthVaultStore.getState();
    const vaultUnlocked = auth.vaultUnlocked;
    const userId = opts?.userId ?? auth.currentUser?.id ?? 'guest-local';
    const res = await registry.syncAwardWallet({ apiKey: opts?.apiKey, userId, vaultUnlocked, fetchImpl: opts?.fetchImpl });

    const tripId = useSpatialStore.getState().activeTripId;
    const l4 = useLayer4Store.getState();
    const nextWallet = registry.awardWallet.applyAwardWalletToLoyaltyWallet(l4.getContext(tripId).wallet, res.syncResult);
    l4.updateWallet(nextWallet);

    const expiryAlerts = registry.awardWallet.deriveAwardWalletExpiryWatchers(tripId, res.syncResult);
    useLayer4Store.setState((s) => {
      const ctx = s.contexts[tripId];
      if (!ctx) return s;
      const nonAw = ctx.watcherAlerts.filter((a) => !a.id.startsWith('watch-aw-expiry-'));
      return { contexts: { ...s.contexts, [tripId]: { ...ctx, watcherAlerts: [...expiryAlerts, ...nonAw] } } };
    });

    let staged: VaultLoyaltyItem[] = [];
    if (vaultUnlocked) {
      const { failed } = await writeLoyaltyItemsToVault(res.vaultItems);
      staged = failed;
      if (staged.length > 0) registry.pendingLockedVaultItems = staged;
    } else {
      staged = registry.pendingLockedVaultItems.map((i) => ({ ...i }));
    }

    set({ lastAwardWalletSync: res.syncResult, pendingLockedVaultItems: staged, awardWalletExpiryAlerts: expiryAlerts });
    useSpatialStore.getState().setToast(
      staged.length > 0
        ? `AwardWallet synced ${res.syncResult.accounts.length} programs · ${staged.length} staged until Vault unlock`
        : `AwardWallet synced ${res.syncResult.accounts.length} programs into unlocked Vault & Loyalty Wallet`,
    );
    return res;
  },

  flushPendingAwardWalletToVault: async () => {
    if (!useAuthVaultStore.getState().vaultUnlocked) return 0;
    const fromRegistry = registry.flushPendingLockedVaultItems();
    const queued = fromRegistry.length > 0 ? fromRegistry : get().pendingLockedVaultItems;
    if (queued.length === 0) { set({ pendingLockedVaultItems: [] }); return 0; }
    const { written, failed } = await writeLoyaltyItemsToVault(queued);
    registry.pendingLockedVaultItems = failed;
    set({ pendingLockedVaultItems: failed });
    if (written > 0) useSpatialStore.getState().setToast(`Flushed ${written} staged AwardWallet item(s) into unlocked Vault`);
    return written;
  },

  addMembership: (entry) => {
    const saved = registry.addMembership(entry);
    const memberships = registry.listMemberships();
    applyMembershipsToSpatialStore(memberships);
    set({ memberships, membershipTotalCreditUsd: sumActiveCredits(memberships) });
    useSpatialStore.getState().setToast(`Added membership "${saved.name}"`);
    return saved;
  },

  toggleMembership: (id, active) => {
    const updated = registry.toggleMembership(id, active);
    if (!updated) return null;
    const memberships = registry.listMemberships();
    applyMembershipsToSpatialStore(memberships);
    set({ memberships, membershipTotalCreditUsd: sumActiveCredits(memberships) });
    return updated;
  },

  removeMembership: (id) => {
    if (!registry.removeMembership(id)) return false;
    const memberships = registry.listMemberships();
    applyMembershipsToSpatialStore(memberships);
    set({ memberships, membershipTotalCreditUsd: sumActiveCredits(memberships) });
    return true;
  },

  setGlobalTarget: (target) => {
    const cfg = router.setGlobalTarget(target);
    set({ globalTarget: cfg.globalTarget, nodes: router.listNodes() });
    useSpatialStore.getState().setToast(
      `Compute target switched to ${target === 'cloud_computer' ? 'Always-On Cloud Computer' : 'Local Machine'}`,
    );
  },

  setTaskTarget: (kind, target) => set({ taskTargets: router.setTaskTarget(kind, target).taskOverrides }),
  setFailoverEnabled: (enabled) => set({ failoverEnabled: router.setFailoverEnabled(enabled).failoverEnabled }),
  pauseFleetNode: (target) => { router.pauseNode(target); set({ nodes: router.listNodes() }); },
  resumeFleetNode: (target) => { router.resumeNode(target); set({ nodes: router.listNodes() }); },

  terminateFleetSession: (sessionId) => {
    const ok = router.terminateActiveSession(sessionId);
    set({ nodes: router.listNodes(), latestPipFrame: router.getLatestPipFrame() });
    return ok;
  },

  runFleetScoutAudit: async (item, opts) => {
    const res = await router.dispatchTask({
      taskId: `fleet-scout-${item.id}-${Date.now()}`, kind: 'scout_verify',
      title: `Audit ${item.title}`, url: `https://oasis.verify.local/${item.id}`, rawHtmlHint: opts?.rawHtmlHint,
    });
    set({ nodes: router.listNodes(), latestPipFrame: res.pipFrame ?? router.getLatestPipFrame() });
    void useLayer4Store.getState().runScoutAudit(item, { rawHtmlOverride: opts?.rawHtmlHint }).catch(() => {});
    return res;
  },

  refreshLiveFeeds: async (lat, lng, opts) => {
    try {
      const [weather, fx] = await Promise.all([
        fetchOpenMeteoWeather({ lat, lng, locationLabel: opts?.locationLabel, fetchImpl: opts?.fetchImpl }),
        fetchLiveFxRates({ fetchImpl: opts?.fetchImpl }),
      ]);
      updateLiveFxRates(fx.ratesToUsd);
      set({ liveWeather: weather, liveFxSource: fx.source });
      return { weather, fxSource: fx.source };
    } catch {
      return { weather: get().liveWeather, fxSource: get().liveFxSource };
    }
  },

  resetLayer8ForTesting: () => {
    if (appliedMembershipOffsetById.size > 0) applyMembershipsToSpatialStore([], true);
    appliedMembershipOffsetById.clear();
    registry = new ConnectorRegistry();
    router = new ComputerExecutionRouter();
    set(buildInitialState());
  },
}));
