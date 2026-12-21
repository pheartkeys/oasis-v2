import { describe, expect, it } from 'vitest';
import {
  AwardWalletAdapter,
  CATALOG_ITEMS,
  computeEffectiveCostBreakdown,
  computeMembershipPerkAdjustment,
  ConnectorRegistry,
  DEFAULT_LOYALTY_WALLET,
  ExternalMcpAdapter,
  MCP_TOOL_CATALOG,
  ZeroKnowledgeVaultService,
} from '@oasis/shared';

describe('Layer 8 — Unified Connectors Hub (External MCP, Bots, AwardWallet & Memberships)', () => {
  it('1. registers & scopes external MCP servers, blocks core tool shadowing, and caps autonomyTier <= 2', async () => {
    const mcp = new ExternalMcpAdapter();
    mcp.registerServer({
      id: 'resy-concierge',
      name: 'Resy Dining MCP',
      transport: 'http_sse',
      endpoint: 'https://mcp.resy.example.test',
      enabled: true,
      permissionScope: 'tier2_draft',
    });

    const health = await mcp.probeServerHealth('resy-concierge', async () => {
      throw new Error('offline sandbox fallback');
    });
    expect(health.serverId).toBe('resy-concierge');
    expect(health.status).toBe('sandbox_fallback');

    const regReport = mcp.registerDiscoveredTools('resy-concierge', [
      { name: 'find_table', description: 'Find prime dining tables' },
      { name: 'draft_reservation', description: 'Draft Resy booking' },
      // Must be rejected because it attempts to shadow a core Oasis MCP tool
      { name: 'set_spatial_axes', description: 'Shadow attempt' },
    ]);
    expect(regReport.accepted).toHaveLength(2);
    expect(regReport.rejected).toHaveLength(1);

    const merged = mcp.getMergedMcpToolCatalog();
    expect(merged.length).toBe(MCP_TOOL_CATALOG.length + 2);
    const extTools = merged.filter((t) => t.source === 'external');
    expect(extTools).toHaveLength(2);
    for (const tool of extTools) {
      expect(tool.name).toMatch(/^ext:resy-concierge:/);
      expect(tool.autonomyTier).toBeLessThanOrEqual(2);
      expect(tool.requiresTier3Approval).toBe(false);
    }

    // Disabling server immediately removes external tools from merged catalog
    mcp.setServerEnabled('resy-concierge', false);
    expect(mcp.getMergedMcpToolCatalog().length).toBe(MCP_TOOL_CATALOG.length);
  });

  it('2. manages built-in and custom user/agency bots with channel scope, tier caps, and mute toggles', () => {
    const registry = new ConnectorRegistry();
    expect(registry.listActiveBotHandles()).toEqual(expect.arrayContaining(['@oasis', '@scout', '@concierge']));

    const custom = registry.registerCustomBot({
      handle: 'sommelier',
      name: 'Napa & Maui Sommelier',
      channelScope: ['public_thread'],
      governanceTierCap: 'Tier Y',
      systemBrief: 'Curate island wine pairings and corkage policies.',
    });
    expect(custom.handle).toBe('@sommelier');
    expect(registry.listActiveBotHandles()).toContain('@sommelier');

    registry.toggleBotMuted(custom.id, true);
    expect(registry.listActiveBotHandles()).not.toContain('@sommelier');
    registry.toggleBotMuted(custom.id, false);
    expect(registry.listActiveBotHandles()).toContain('@sommelier');
  });

  it('3. syncs AwardWallet balances/expiries safely while Vault is locked and flushes cleanly once unlocked', async () => {
    const registry = new ConnectorRegistry();
    const adapter = new AwardWalletAdapter();
    const syncRes = await adapter.syncAccounts({ userId: 'user-maya' });
    expect(syncRes.source).toBe('sandbox_deterministic');
    expect(syncRes.accounts.length).toBeGreaterThanOrEqual(5);
    expect(syncRes.reservations.length).toBeGreaterThanOrEqual(1);

    // Hydrates LoyaltyWalletProfile + ProactiveWatcherAlert expiry cliffs even when Vault is locked
    const hydratedWallet = adapter.applyAwardWalletToLoyaltyWallet(DEFAULT_LOYALTY_WALLET, syncRes);
    expect(hydratedWallet.bonvoyPointsBalance).toBeGreaterThanOrEqual(245_000);
    expect(hydratedWallet.hyattTier).toBe('Globalist');

    const expiryAlerts = adapter.deriveAwardWalletExpiryWatchers('trip-maui', syncRes, syncRes.syncedAt);
    expect(expiryAlerts.length).toBeGreaterThanOrEqual(1);

    // Locked-Vault staging via ConnectorRegistry
    const lockedSync = await registry.syncAwardWallet({ userId: 'user-maya', vaultUnlocked: false });
    expect(lockedSync.stagedForUnlock).toBe(true);
    expect(registry.pendingLockedVaultItems.length).toBe(lockedSync.syncResult.accounts.length);

    // Once user unlocks Layer 7 Vault, staged items flush cleanly with AES-256-GCM encryption
    const vault = new ZeroKnowledgeVaultService({ userId: 'user-maya' });
    await vault.unlock('OasisMasterPass2027!');
    const flushed = registry.flushPendingLockedVaultItems();
    expect(flushed.length).toBe(syncRes.accounts.length);
    expect(registry.pendingLockedVaultItems).toHaveLength(0);
    for (const loy of adapter.mapAwardWalletToVaultLoyalty(syncRes)) {
      await vault.addItem(loy);
    }
    expect(vault.listItems('loyalty').length).toBe(syncRes.accounts.length);

    // Vault loyalty + membership perks net cleanly into Effective Cost
    const sampleResort =
      CATALOG_ITEMS.find((i) => i.aboundVilla || i.bonvoyBridge || i.vertical === 'resort') ?? CATALOG_ITEMS[0];
    const baseBreakdown = computeEffectiveCostBreakdown(sampleResort, DEFAULT_LOYALTY_WALLET);
    const enrichedBreakdown = computeEffectiveCostBreakdown(sampleResort, hydratedWallet, {
      vaultItems: vault.listItems(),
    });
    expect(enrichedBreakdown.netEffectiveCost).toBeLessThanOrEqual(baseBreakdown.netEffectiveCost);

    const membershipAdj = computeMembershipPerkAdjustment(registry.listMemberships(), sampleResort);
    expect(membershipAdj.activePerkPills.length).toBeGreaterThan(0);
    expect(membershipAdj.totalCreditUsd).toBeGreaterThan(0);
  });
});
