import type Electron from 'electron';
import type {
  ConsentAuditRow,
  ConsentOnboardingSqliteStore,
  OnboardingStateRow,
} from '../consentOnboardingStore';

export interface RegisterConsentAndOnboardingIpcHandlersParams {
  ipcMain: Pick<Electron.IpcMain, 'handle'>;
  store: ConsentOnboardingSqliteStore;
}

export type SaveOnboardingStateRequest = Partial<OnboardingStateRow> & {
  tourCompletedIds?: string[];
};

function formatError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Registers Layer 11 Desktop IPC handlers for Consent Audit (`oasis:consent:*`)
 * and Onboarding State (`oasis:onboarding:*`).
 */
export function registerConsentAndOnboardingIpcHandlers(
  params: RegisterConsentAndOnboardingIpcHandlersParams,
): void {
  const { ipcMain, store } = params;

  ipcMain.handle('oasis:consent:appendAudit', (_ev, req?: Partial<ConsentAuditRow>) => {
    if (
      !req?.auditId ||
      !req?.userId ||
      !req?.category ||
      !req?.source ||
      !req?.policyVersion ||
      typeof req.granted !== 'boolean'
    ) {
      return {
        ok: false,
        error: 'auditId, userId, category, granted (boolean), source, and policyVersion are required',
      };
    }
    try {
      const record: ConsentAuditRow = {
        auditId: req.auditId.trim(),
        userId: req.userId.trim(),
        category: req.category.trim(),
        granted: req.granted,
        previousValue: typeof req.previousValue === 'boolean' ? req.previousValue : false,
        source: req.source.trim(),
        policyVersion: req.policyVersion.trim(),
        timestampIso: req.timestampIso?.trim() || new Date().toISOString(),
      };
      store.appendConsentAudit(record);
      return { ok: true, auditId: record.auditId, audit: record };
    } catch (err) {
      return { ok: false, error: formatError(err) };
    }
  });

  ipcMain.handle(
    'oasis:consent:listAudit',
    (_ev, req?: string | { userId?: string; limit?: number }) => {
      const userId = (typeof req === 'string' ? req : req?.userId)?.trim() || undefined;
      const limit = typeof req === 'object' && req !== null ? req.limit : undefined;
      return store.listConsentAudit(userId, limit);
    },
  );

  ipcMain.handle('oasis:consent:getLatest', (_ev, req?: string | { userId?: string }) => {
    const userId = (typeof req === 'string' ? req : req?.userId)?.trim() ?? '';
    if (!userId) return {};
    return store.getLatestConsentState(userId);
  });

  ipcMain.handle('oasis:onboarding:saveState', (_ev, req?: SaveOnboardingStateRequest) => {
    if (!req?.userId || !req.userId.trim()) {
      return { ok: false, error: 'userId is required' };
    }
    try {
      const record: OnboardingStateRow = {
        userId: req.userId.trim(),
        wizardStep: Number.isFinite(req.wizardStep) ? Number(req.wizardStep) : 1,
        wizardCompleted: Boolean(req.wizardCompleted),
        wizardSkipped: Boolean(req.wizardSkipped),
        tourCompletedIdsJson:
          req.tourCompletedIdsJson?.trim() ||
          JSON.stringify(Array.isArray(req.tourCompletedIds) ? req.tourCompletedIds : []),
        tourActive: Boolean(req.tourActive),
        updatedAt: Number.isFinite(req.updatedAt) ? Number(req.updatedAt) : Date.now(),
      };
      store.saveOnboardingState(record);
      return { ok: true, userId: record.userId, state: record };
    } catch (err) {
      return { ok: false, error: formatError(err) };
    }
  });

  ipcMain.handle('oasis:onboarding:loadState', (_ev, req?: string | { userId?: string }) => {
    const userId = (typeof req === 'string' ? req : req?.userId)?.trim() ?? '';
    if (!userId) return null;
    return store.loadOnboardingState(userId);
  });
}
