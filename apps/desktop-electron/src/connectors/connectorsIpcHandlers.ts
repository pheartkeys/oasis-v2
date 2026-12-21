import type Electron from 'electron';
import { redactSecretsFromText, type SecretStorageVault } from '../ai/secretStorage';
import type {
  ConnectorConfigKind,
  ConnectorsFleetSqliteStore,
  UpsertComputerNodeInput,
  UpsertConnectorConfigInput,
  UpsertStripeEscrowIntentInput,
} from '../connectorsFleetStore';

export interface AwardWalletAccountSummary {
  providerCode: string;
  programName: string;
  tier: string;
  balance: number;
  expiringBalance?: number;
  updatedAt: number;
}

export interface RegisterConnectorsIpcHandlersParams {
  ipcMain: Pick<Electron.IpcMain, 'handle'>;
  store: ConnectorsFleetSqliteStore;
  vault: SecretStorageVault;
  isSmoke?: boolean;
  awardWalletFetcher?: (apiKey: string) => Promise<AwardWalletAccountSummary[]>;
}

function resolveVaultOrEnvSecret(vault: SecretStorageVault, key: string): string | null {
  const fromVault = vault.getSecret(key);
  if (fromVault && fromVault.trim()) return fromVault.trim();
  const fromEnv = process.env[key];
  return fromEnv && fromEnv.trim() ? fromEnv.trim() : null;
}

function scrubError(vault: SecretStorageVault, err: unknown, extraSecrets?: readonly string[]): string {
  const msg = err instanceof Error ? err.message : String(err);
  return vault.redactText(redactSecretsFromText(msg, extraSecrets));
}

function buildAwardWalletSnapshot(now: number): AwardWalletAccountSummary[] {
  return [
    { providerCode: 'marriott', programName: 'Marriott Bonvoy', tier: 'Titanium Elite', balance: 240_000, updatedAt: now },
    { providerCode: 'hyatt', programName: 'World of Hyatt', tier: 'Globalist', balance: 118_500, updatedAt: now },
    { providerCode: 'mvc_abound', programName: 'Marriott Vacation Club Abound', tier: 'Reserve', balance: 36_700, expiringBalance: 1_200, updatedAt: now },
    { providerCode: 'chase_ur', programName: 'Chase Ultimate Rewards', tier: 'Sapphire Reserve', balance: 184_000, updatedAt: now },
  ];
}

/**
 * Registers Layer 8 Desktop IPC handlers for Connectors Hub (`oasis:connectors:*`),
 * Hybrid Computer Fleet Nodes (`oasis:fleet:*`), and PCI-isolated Stripe Escrow Intents (`oasis:stripe:*`).
 */
export function registerConnectorsIpcHandlers(params: RegisterConnectorsIpcHandlersParams): void {
  const { ipcMain, store, vault, awardWalletFetcher } = params;

  ipcMain.handle('oasis:connectors:list', (_ev, req?: ConnectorConfigKind | { kind?: ConnectorConfigKind }) => {
    const kind = typeof req === 'string' ? req : req?.kind;
    return store.listConnectorConfigs(kind || undefined);
  });

  ipcMain.handle('oasis:connectors:save', (_ev, req?: UpsertConnectorConfigInput) => {
    if (!req?.connectorId || !req?.kind || !req?.name) {
      return { ok: false, error: 'connectorId, kind, and name are required' };
    }
    try {
      const connector = store.upsertConnectorConfig(req);
      return { ok: true, connectorId: connector.connectorId, connector };
    } catch (err) {
      return { ok: false, error: scrubError(vault, err) };
    }
  });

  ipcMain.handle('oasis:connectors:delete', (_ev, req?: string | { connectorId?: string }) => {
    const connectorId = typeof req === 'string' ? req.trim() : req?.connectorId?.trim() ?? '';
    if (!connectorId) return { ok: false, deleted: false, error: 'connectorId is required' };
    return { ok: true, connectorId, deleted: store.deleteConnectorConfig(connectorId) };
  });

  ipcMain.handle('oasis:connectors:syncAwardWallet', async () => {
    const apiKey = resolveVaultOrEnvSecret(vault, 'AWARDWALLET_API_KEY');
    const now = Date.now();
    const configured = Boolean(apiKey);
    try {
      const rawAccounts =
        apiKey && awardWalletFetcher ? await awardWalletFetcher(apiKey) : buildAwardWalletSnapshot(now);
      const accounts = rawAccounts.map((acc) => ({
        providerCode: vault.redactText(redactSecretsFromText(String(acc.providerCode), apiKey ? [apiKey] : undefined)),
        programName: vault.redactText(redactSecretsFromText(String(acc.programName), apiKey ? [apiKey] : undefined)),
        tier: vault.redactText(redactSecretsFromText(String(acc.tier), apiKey ? [apiKey] : undefined)),
        balance: Number(acc.balance) || 0,
        expiringBalance: typeof acc.expiringBalance === 'number' ? acc.expiringBalance : undefined,
        updatedAt: Number(acc.updatedAt) || now,
      }));
      store.upsertConnectorConfig({
        connectorId: 'awardwallet-primary',
        kind: 'awardwallet',
        name: 'AwardWallet Loyalty Sync',
        enabled: true,
        config: { configured, accountCount: accounts.length, lastSyncedAt: now },
        updatedAt: now,
      });
      return {
        ok: true,
        configured,
        mode: configured ? ('vault_authenticated' as const) : ('sandbox_preview' as const),
        syncedAt: now,
        accounts,
      };
    } catch (err) {
      return {
        ok: false,
        configured,
        error: scrubError(vault, err, apiKey ? [apiKey] : undefined),
        accounts: [],
      };
    }
  });

  ipcMain.handle('oasis:fleet:listNodes', () => store.listComputerNodes());

  ipcMain.handle('oasis:fleet:saveNode', (_ev, req?: UpsertComputerNodeInput) => {
    if (!req?.nodeId || !req?.target || !req?.label) {
      return { ok: false, error: 'nodeId, target, and label are required' };
    }
    try {
      const node = store.upsertComputerNode(req);
      return { ok: true, nodeId: node.nodeId, node };
    } catch (err) {
      return { ok: false, error: scrubError(vault, err) };
    }
  });

  ipcMain.handle('oasis:stripe:saveIntent', (_ev, req?: UpsertStripeEscrowIntentInput) => {
    if (!req?.intentId || !req?.orderId || !req?.tripId || !req?.participantUserId || !req?.paymentToken) {
      return { ok: false, error: 'intentId, orderId, tripId, participantUserId, and paymentToken are required' };
    }
    try {
      const intent = store.upsertStripeEscrowIntent(req);
      return { ok: true, intentId: intent.intentId, intent };
    } catch (err) {
      return { ok: false, error: scrubError(vault, err) };
    }
  });

  ipcMain.handle('oasis:stripe:listIntents', (_ev, req?: string | { orderId?: string }) => {
    const orderId = typeof req === 'string' ? req.trim() : req?.orderId?.trim();
    return store.listStripeEscrowIntents(orderId || undefined);
  });

  ipcMain.handle('oasis:stripe:updateIntentStatus', (_ev, req?: { intentId?: string; status?: string }) => {
    const intentId = req?.intentId?.trim() ?? '';
    const status = req?.status?.trim() ?? '';
    if (!intentId || !status) return { ok: false, updated: false, error: 'intentId and status are required' };
    const updated = store.updateStripeEscrowStatus(intentId, status);
    return { ok: updated, intentId, status, updated, intent: store.getStripeEscrowIntent(intentId) };
  });

  ipcMain.handle('oasis:stripe:hasLiveKey', (): boolean => {
    const stripeKey = resolveVaultOrEnvSecret(vault, 'STRIPE_SECRET_KEY');
    return Boolean(stripeKey && stripeKey.length > 0);
  });
}
