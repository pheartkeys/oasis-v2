import type Electron from 'electron';
import type { SecretStorageVault } from '../ai/secretStorage';
import type {
  AuthVaultSqliteStore,
  EncryptedVaultCategory,
  UpsertAuthSessionInput,
  UpsertEncryptedVaultItemInput,
  UpsertWorkspaceInviteInput,
} from '../authVaultStore';

export type WrapMasterKeyIpcInput =
  | string
  | { userId?: string; keyId?: string; masterKeyBase64?: string; masterKey?: string };

export type UnwrapMasterKeyIpcInput = string | { userId?: string; secretId?: string };

export interface DesktopPushNotifyInput {
  id?: string;
  title: string;
  body: string;
  category?: string;
  tripId?: string;
  urgent?: boolean;
  silent?: boolean;
}

export interface DesktopNotificationRecord {
  id: string;
  title: string;
  body: string;
  category: string;
  tripId?: string;
  deliveredNative: boolean;
  suppressedReason?: 'smoke_or_e2e' | 'unsupported' | 'error';
  createdAt: number;
}

export interface RegisterVaultIpcHandlersParams {
  ipcMain: Pick<Electron.IpcMain, 'handle'>;
  authVaultStore: AuthVaultSqliteStore;
  vault: SecretStorageVault;
  isSmoke?: boolean;
  notificationFactory?: (opts: { title: string; body: string; silent?: boolean }) => { show(): void } | null;
}

const MAX_NOTIFICATION_HISTORY = 100;

/**
 * Registers Layer 7 Desktop IPC handlers for Vault Master Key wrapping (`safeStorage` + `obk1`),
 * encrypted vault CRUD, local auth sessions, workspace invites, and macOS native notifications.
 */
export function registerVaultIpcHandlers(params: RegisterVaultIpcHandlersParams): {
  getNotificationHistory: () => DesktopNotificationRecord[];
} {
  const { ipcMain, authVaultStore, vault, isSmoke, notificationFactory } = params;
  const notificationHistory: DesktopNotificationRecord[] = [];

  ipcMain.handle('oasis:vault:wrapMasterKey', (_ev, req?: WrapMasterKeyIpcInput) => {
    const userId = typeof req === 'object' && req !== null ? req.userId?.trim() || req.keyId?.trim() || 'default' : 'default';
    const rawKey = typeof req === 'string' ? req.trim() : (req?.masterKeyBase64 ?? req?.masterKey ?? '').trim();
    if (!rawKey) return { ok: false, error: 'masterKey is required' };
    const secretId = `vault_master_key:${userId}`;
    vault.setSecret(secretId, rawKey);
    return { ok: true, userId, secretId, wrappedKeyId: secretId, backendMode: vault.getBackendMode() };
  });

  ipcMain.handle('oasis:vault:unwrapMasterKey', (_ev, req?: UnwrapMasterKeyIpcInput) => {
    const userId = typeof req === 'string' ? req.trim() || 'default' : req?.userId?.trim() || 'default';
    const secretId = typeof req === 'object' && req?.secretId?.trim() ? req.secretId.trim() : `vault_master_key:${userId}`;
    const unwrapped = vault.getSecret(secretId);
    const backendMode = vault.getBackendMode();
    if (unwrapped === null) {
      return { ok: false, userId, secretId, masterKeyBase64: null, masterKey: null, backendMode };
    }
    return { ok: true, userId, secretId, masterKeyBase64: unwrapped, masterKey: unwrapped, backendMode };
  });

  ipcMain.handle('oasis:vault:saveItem', (_ev, req?: UpsertEncryptedVaultItemInput) => {
    if (!req?.itemId || !req?.userId || !req?.category || !req?.label) {
      return { ok: false, error: 'itemId, userId, category, and label are required' };
    }
    try {
      authVaultStore.upsertVaultItemEncrypted(req);
      return { ok: true, itemId: req.itemId };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('oasis:vault:listItems', (_ev, req?: string | { userId?: string; category?: EncryptedVaultCategory }) => {
    const userId = typeof req === 'string' ? req.trim() : req?.userId?.trim() ?? '';
    if (!userId) return [];
    return authVaultStore.listVaultItemsEncrypted(userId, typeof req === 'object' && req ? req.category : undefined);
  });

  ipcMain.handle('oasis:vault:deleteItem', (_ev, req?: string | { itemId?: string }) => {
    const itemId = typeof req === 'string' ? req.trim() : req?.itemId?.trim() ?? '';
    if (!itemId) return { ok: false, deleted: false, error: 'itemId is required' };
    return { ok: true, itemId, deleted: authVaultStore.deleteVaultItemEncrypted(itemId) };
  });

  ipcMain.handle('oasis:auth:saveSession', (_ev, req?: UpsertAuthSessionInput) => {
    if (!req?.sessionId || !req?.userId || !req?.email || !req?.tokenHash) {
      return { ok: false, error: 'sessionId, userId, email, and tokenHash are required' };
    }
    authVaultStore.upsertAuthSession(req);
    return { ok: true, sessionId: req.sessionId };
  });

  ipcMain.handle('oasis:auth:listSessions', (_ev, req?: string | { userId?: string }) => {
    const userId = typeof req === 'string' ? req.trim() : req?.userId?.trim();
    return authVaultStore.listAuthSessions(userId || undefined);
  });

  ipcMain.handle('oasis:auth:revokeAllSessions', (_ev, req?: string | { userId?: string }) => {
    const userId = typeof req === 'string' ? req.trim() : req?.userId?.trim() ?? '';
    if (!userId) return { ok: false, revokedCount: 0, error: 'userId is required' };
    return { ok: true, userId, revokedCount: authVaultStore.revokeAllUserSessions(userId) };
  });

  ipcMain.handle('oasis:invites:save', (_ev, req?: UpsertWorkspaceInviteInput) => {
    if (!req?.inviteId || !req?.tripId || !req?.inviterUserId || !req?.role || !req?.tokenHash) {
      return { ok: false, error: 'inviteId, tripId, inviterUserId, role, and tokenHash are required' };
    }
    try {
      authVaultStore.upsertWorkspaceInvite(req);
      return { ok: true, inviteId: req.inviteId };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('oasis:invites:list', (_ev, req?: string | { tripId?: string }) => {
    const tripId = typeof req === 'string' ? req.trim() : req?.tripId?.trim();
    return authVaultStore.listWorkspaceInvites(tripId || undefined);
  });

  ipcMain.handle('oasis:invites:accept', (_ev, req?: { inviteId?: string; userId?: string }) => {
    const inviteId = req?.inviteId?.trim() ?? '';
    const userId = req?.userId?.trim() ?? '';
    if (!inviteId || !userId) return { ok: false, accepted: false, error: 'inviteId and userId are required' };
    const existing = authVaultStore.getWorkspaceInvite(inviteId);
    if (!existing) return { ok: false, accepted: false, error: 'Invite not found' };
    if (existing.revoked) return { ok: false, accepted: false, error: 'Invite has been revoked' };
    if (existing.expiresAt > 1_000_000_000_000 && existing.expiresAt <= Date.now()) {
      return { ok: false, accepted: false, error: 'Invite has expired' };
    }
    const accepted = authVaultStore.markInviteAccepted(inviteId, userId);
    return { ok: accepted, accepted, invite: authVaultStore.getWorkspaceInvite(inviteId) };
  });

  ipcMain.handle('oasis:push:notify', async (_ev, req?: DesktopPushNotifyInput) => {
    const rawTitle = typeof req?.title === 'string' ? req.title.trim() : '';
    const rawBody = typeof req?.body === 'string' ? req.body.trim() : '';
    if (!rawTitle && !rawBody) return { ok: false, error: 'Notification title or body is required' };
    const title = vault.redactText(rawTitle || 'Oasis');
    const body = vault.redactText(rawBody);
    const inSmokeOrE2e = Boolean(isSmoke || process.env.OASIS_SMOKE_TEST === '1' || process.env.OASIS_E2E_TEST === '1');

    let deliveredNative = false;
    let suppressedReason: DesktopNotificationRecord['suppressedReason'];

    if (inSmokeOrE2e) {
      suppressedReason = 'smoke_or_e2e';
    } else {
      try {
        if (notificationFactory) {
          const instance = notificationFactory({ title, body, silent: Boolean(req?.silent) });
          if (instance) {
            instance.show();
            deliveredNative = true;
          } else suppressedReason = 'unsupported';
        } else {
          const mod = (await import('electron')) as unknown as { Notification?: typeof Electron.Notification };
          const NotificationCtor = mod?.Notification;
          if (NotificationCtor && typeof NotificationCtor.isSupported === 'function' && NotificationCtor.isSupported()) {
            new NotificationCtor({ title, body, silent: Boolean(req?.silent) }).show();
            deliveredNative = true;
          } else suppressedReason = 'unsupported';
        }
      } catch {
        suppressedReason = 'error';
      }
    }

    const record: DesktopNotificationRecord = {
      id: req?.id?.trim() || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title,
      body,
      category: req?.category?.trim() || 'general',
      tripId: req?.tripId?.trim() || undefined,
      deliveredNative,
      suppressedReason,
      createdAt: Date.now(),
    };
    notificationHistory.unshift(record);
    if (notificationHistory.length > MAX_NOTIFICATION_HISTORY) notificationHistory.length = MAX_NOTIFICATION_HISTORY;
    return { ok: true, notification: record, historyCount: notificationHistory.length };
  });

  ipcMain.handle('oasis:push:listHistory', () => [...notificationHistory]);

  return { getNotificationHistory: () => [...notificationHistory] };
}
