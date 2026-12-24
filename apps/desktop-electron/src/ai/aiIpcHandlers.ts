import { ipcMain } from 'electron';
import {
  AccountPoolAllocator,
  createDefaultByosAccounts,
  ModelGovernanceEngine,
  type ByosProviderId,
  type GovernanceRequest,
  type PoolAccountRecord,
  type PoolStrategy,
} from '@oasis/shared';
import type { OasisSqliteStore, PersistedProviderAccountRecord } from '../sqliteStore';
import { assertOwnPage } from '../subscriptions/subscriptionsIpcHandlers';
import type { AccountHomeManager } from './accountHomeManager';
import { runLiveProviderHealthCheck } from './liveHealthCheck';
import { createNodeSkillFileLoader } from './nodeSkillLoader';
import type { SecretStorageVault } from './secretStorage';
import { LoopbackSignInRelay } from './signInRelay';

export interface RegisterAiIpcHandlersParams {
  db: OasisSqliteStore;
  vault: SecretStorageVault;
  homeManager: AccountHomeManager;
  skillsRoot: string;
  /** The file or web address the main window shows. Only that page may change anything here. */
  page: string;
  ollamaUrl?: string;
}

export interface CreateAccountIpcInput {
  provider: ByosProviderId;
  label: string;
  authMode?: 'oauth' | 'device_code' | 'api_key' | 'local';
  poolStrategy?: PoolStrategy;
}

function isActiveRecord(rec: PersistedProviderAccountRecord): boolean {
  return rec.rateLimits?.removed !== true;
}

function toPoolAccount(rec: PersistedProviderAccountRecord): PoolAccountRecord {
  const shortPct = Number(rec.rateLimits?.shortWindowRemainingPct ?? 90);
  const longPct = Number(rec.rateLimits?.longWindowRemainingPct ?? 92);
  return {
    accountId: rec.accountId,
    provider: rec.provider as ByosProviderId,
    label: rec.label,
    homeDir: rec.homeDir,
    authMode: rec.authMode,
    healthy: rec.rateLimits?.healthy !== false,
    shortWindowRemainingPct: Number.isFinite(shortPct) ? shortPct : 90,
    longWindowRemainingPct: Number.isFinite(longPct) ? longPct : 92,
    activeRequests: 0,
    lastUsedAt: rec.updatedAt,
  };
}

function hydratePoolFromDb(db: OasisSqliteStore): AccountPoolAllocator {
  const persisted = db.listProviderAccounts().filter(isActiveRecord);
  const accounts = persisted.length > 0 ? persisted.map(toPoolAccount) : createDefaultByosAccounts();
  const strategy: PoolStrategy = persisted[0]?.poolStrategy ?? 'fillFirst';
  return new AccountPoolAllocator(accounts, strategy);
}

export function registerAiIpcHandlers(params: RegisterAiIpcHandlersParams): {
  governanceEngine: ModelGovernanceEngine;
  dispose: () => Promise<void>;
} {
  const { db, vault, homeManager, skillsRoot, page, ollamaUrl } = params;
  const pool = hydratePoolFromDb(db);
  const skillLoader = createNodeSkillFileLoader(skillsRoot);

  const governanceEngine = new ModelGovernanceEngine({
    skillLoader,
    pool,
    emitTelemetry: (eventType, payload) => {
      try {
        db.appendTelemetryEvent({
          id: `tel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          eventType,
          payload,
          createdAt: Date.now(),
        });
      } catch {
        // Non-fatal telemetry write error
      }
    },
  });

  let activeRelay: LoopbackSignInRelay | null = null;

  ipcMain.handle('oasis:ai:listAccounts', () => {
    const activePersisted = db.listProviderAccounts().filter(isActiveRecord);
    return {
      accounts: activePersisted.length > 0 ? activePersisted.map(toPoolAccount) : pool.listAccounts(),
      strategy: pool.getStrategy(),
      vaultBackendMode: vault.getBackendMode(),
      configuredSecretIds: vault.listSecretIds(),
    };
  });

  ipcMain.handle('oasis:ai:createAccount', (event, req: CreateAccountIpcInput) => {
    assertOwnPage(event, page);
    const activeAccounts = db.listProviderAccounts().filter(isActiveRecord);
    const existingCount = activeAccounts.filter((a) => a.provider === req.provider).length;
    const allocated = homeManager.allocateAccountHome(req.provider, existingCount);
    const authMode = req.authMode ?? (req.provider === 'local_http' ? 'local' : 'oauth');
    const poolStrategy = req.poolStrategy ?? pool.getStrategy();
    const now = Date.now();

    const record: PersistedProviderAccountRecord = {
      accountId: allocated.accountId,
      provider: req.provider,
      label: req.label.trim() || `${req.provider} (${allocated.accountId.slice(0, 7)})`,
      homeDir: allocated.homeDir,
      authMode,
      poolStrategy,
      rateLimits: {
        shortWindowRemainingPct: 100,
        longWindowRemainingPct: 100,
        healthy: true,
        envVarName: allocated.envVarName,
      },
      updatedAt: now,
    };

    db.upsertProviderAccount(record);
    const poolRecord = toPoolAccount(record);
    pool.upsertAccount(poolRecord);
    return {
      ok: true,
      account: poolRecord,
      envVarName: allocated.envVarName,
    };
  });

  ipcMain.handle('oasis:ai:removeAccount', (event, input: string | { accountId: string }) => {
    assertOwnPage(event, page);
    const accountId = typeof input === 'string' ? input : input.accountId;
    const existing = db.listProviderAccounts().find((a) => a.accountId === accountId);
    if (existing) {
      db.upsertProviderAccount({
        ...existing,
        rateLimits: { ...existing.rateLimits, removed: true, healthy: false },
        updatedAt: Date.now(),
      });
    }
    const removedFromPool = pool.removeAccount(accountId);
    const removedHomeDir = homeManager.removeAccountHome(accountId);
    return {
      ok: true,
      accountId,
      removedFromPool,
      removedHomeDir,
    };
  });

  ipcMain.handle(
    'oasis:ai:setSecret',
    (event, req: { id: string; value: string | null }) => {
      assertOwnPage(event, page);
      const id = req.id.trim();
      if (!id) {
        return { ok: false, error: 'Secret id must not be empty' };
      }
      if (req.value === null || req.value === '') {
        vault.deleteSecret(id);
      } else {
        vault.setSecret(id, req.value);
      }
      return {
        ok: true,
        id,
        configured: vault.hasSecret(id),
        backendMode: vault.getBackendMode(),
      };
    },
  );

  ipcMain.handle('oasis:ai:runHealthCheck', async (_event, opts?: { ollamaUrl?: string }) => {
    return runLiveProviderHealthCheck({
      vault,
      ollamaUrl: opts?.ollamaUrl ?? ollamaUrl,
    });
  });

  ipcMain.handle('oasis:ai:invokeGovernance', async (event, request: GovernanceRequest) => {
    assertOwnPage(event, page);
    return governanceEngine.execute(request);
  });

  ipcMain.handle(
    'oasis:ai:startSignInRelay',
    async (event, req?: { provider?: ByosProviderId }) => {
      assertOwnPage(event, page);
      if (activeRelay) {
        await activeRelay.stop();
        activeRelay = null;
      }
      const relay = new LoopbackSignInRelay();
      activeRelay = relay;
      const started = await relay.start();
      return {
        ok: true,
        provider: req?.provider ?? null,
        callbackUrl: started.callbackUrl,
        state: started.state,
      };
    },
  );

  return {
    governanceEngine,
    dispose: async () => {
      if (activeRelay) {
        await activeRelay.stop();
        activeRelay = null;
      }
    },
  };
}
