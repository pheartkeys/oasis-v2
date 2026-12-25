import { create } from 'zustand';
import {
  createSubscriptionExecutor,
  ModelGovernanceEngine,
  type AgentExecutionMode,
  type ByosProviderId,
  type ComposerTargetId,
  type EmbeddedCardTokenPayload,
  type PoolAccountRecord,
  type PoolStrategy,
  type Stage4DelegationTrace,
  type SubscriptionsBridge,
} from '@oasis/shared';
import { webSkillFileLoader } from '../ai/webSkillLoader';
import { telemetryQueue } from '../runtime/telemetryQueue';
import { getChoice, getSubscriptionsBridge } from './useCommandModelsStore';

export interface PendingTier3Approval {
  id: string;
  toolName: string;
  reason: string;
  createdAt: number;
}

export interface AddSimulatedAccountInput {
  provider: ByosProviderId;
  label: string;
  authMode?: PoolAccountRecord['authMode'];
  shortWindowRemainingPct?: number;
  longWindowRemainingPct?: number;
  apiKey?: string;
}

export interface GovernanceUiStoreState {
  engine: ModelGovernanceEngine;
  agentExecutionMode: AgentExecutionMode;
  guideHighlightedIds: string[];
  guideRationale: string | null;
  providerHubOpen: boolean;
  threadSheetOpen: boolean;
  activeComposerTarget: ComposerTargetId;
  stagedCardTokens: EmbeddedCardTokenPayload[];
  recentDagTraces: Stage4DelegationTrace[];
  pendingTier3Approvals: PendingTier3Approval[];
  poolRevision: number;
  threadRevision: number;

  setAgentExecutionMode: (mode: AgentExecutionMode) => void;
  setGuideHighlights: (itemIds: string[], rationale?: string | null) => void;
  clearGuideHighlights: () => void;
  setProviderHubOpen: (open: boolean) => void;
  setThreadSheetOpen: (open: boolean) => void;
  setActiveComposerTarget: (target: ComposerTargetId) => void;
  stageCardToken: (token: EmbeddedCardTokenPayload) => void;
  unstageCardToken: (itemId: string) => void;
  clearStagedCardTokens: () => void;
  recordDagTrace: (trace: Stage4DelegationTrace) => void;
  recordTier3Gate: (gate: { id: string; toolName: string; reason: string; createdAt?: number }) => void;
  dismissTier3Gate: (id: string) => void;
  setPoolStrategy: (strategy: PoolStrategy) => void;
  addSimulatedAccount: (input: AddSimulatedAccountInput) => PoolAccountRecord;
  removePoolAccount: (accountId: string) => boolean;
  bumpThreadRevision: () => void;
}

const askBridge: SubscriptionsBridge['prompt'] = async (req) => {
  const bridge = getSubscriptionsBridge();
  if (!bridge) throw new Error('No Mac app');
  return bridge.prompt(req);
};

/** Asks the model the person chose for each kind of command. With none chosen, Oasis answers by itself. */
export function createEngine(
  prompt = askBridge,
  pool?: ModelGovernanceEngine['pool'],
  choose: Parameters<typeof createSubscriptionExecutor>[0]['getChoice'] = getChoice,
): ModelGovernanceEngine {
  return new ModelGovernanceEngine({
    skillLoader: webSkillFileLoader,
    pool,
    executor: createSubscriptionExecutor({ getChoice: choose, prompt }),
    emitTelemetry: (type, payload) => {
      telemetryQueue.record(type, payload);
    },
  });
}

function make16HexId(): string {
  const ts = Date.now().toString(16).slice(-8);
  const rnd = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, '0');
  return `${ts}${rnd}`.slice(0, 16);
}

export const useGovernanceUiStore = create<GovernanceUiStoreState>((set, get) => ({
  engine: createEngine(),
  agentExecutionMode: 'guide',
  guideHighlightedIds: [],
  guideRationale: null,
  providerHubOpen: false,
  threadSheetOpen: false,
  activeComposerTarget: 'grid:@oasis',
  stagedCardTokens: [],
  recentDagTraces: [],
  pendingTier3Approvals: [],
  poolRevision: 0,
  threadRevision: 0,

  setAgentExecutionMode: (agentExecutionMode) => {
    telemetryQueue.record('agent_execution_mode_changed', { mode: agentExecutionMode });
    set({ agentExecutionMode });
  },

  setGuideHighlights: (itemIds, rationale = null) => {
    const unique = Array.from(new Set(itemIds)).slice(0, 12);
    set({ guideHighlightedIds: unique, guideRationale: rationale });
  },

  clearGuideHighlights: () => set({ guideHighlightedIds: [], guideRationale: null }),

  setProviderHubOpen: (providerHubOpen) => set({ providerHubOpen }),

  setThreadSheetOpen: (threadSheetOpen) => set({ threadSheetOpen }),

  setActiveComposerTarget: (activeComposerTarget) => set({ activeComposerTarget }),

  stageCardToken: (token) =>
    set((s) => {
      if (s.stagedCardTokens.some((t) => t.itemId === token.itemId)) return s;
      return { stagedCardTokens: [...s.stagedCardTokens, token].slice(-6) };
    }),

  unstageCardToken: (itemId) =>
    set((s) => ({
      stagedCardTokens: s.stagedCardTokens.filter((t) => t.itemId !== itemId),
    })),

  clearStagedCardTokens: () => set({ stagedCardTokens: [] }),

  recordDagTrace: (trace) =>
    set((s) => ({
      recentDagTraces: [trace, ...s.recentDagTraces].slice(0, 12),
      poolRevision: s.poolRevision + 1,
    })),

  recordTier3Gate: (gate) =>
    set((s) => ({
      pendingTier3Approvals: [
        {
          id: gate.id,
          toolName: gate.toolName,
          reason: gate.reason,
          createdAt: gate.createdAt ?? Date.now(),
        },
        ...s.pendingTier3Approvals,
      ].slice(0, 12),
    })),

  dismissTier3Gate: (id) =>
    set((s) => ({
      pendingTier3Approvals: s.pendingTier3Approvals.filter((g) => g.id !== id),
    })),

  setPoolStrategy: (strategy) => {
    get().engine.pool.setStrategy(strategy);
    telemetryQueue.record('pool_strategy_changed', { strategy });
    set((s) => ({ poolRevision: s.poolRevision + 1 }));
  },

  addSimulatedAccount: (input) => {
    const accountId = make16HexId();
    const record: PoolAccountRecord = {
      accountId,
      provider: input.provider,
      label: input.label.trim() || `${input.provider} Account`,
      homeDir: `~/.oasis/provider-accounts/${accountId}`,
      authMode: input.authMode ?? (input.apiKey ? 'api_key' : input.provider === 'local_http' ? 'local' : 'oauth'),
      healthy: true,
      shortWindowRemainingPct: input.shortWindowRemainingPct ?? 90,
      longWindowRemainingPct: input.longWindowRemainingPct ?? 94,
      activeRequests: 0,
      lastUsedAt: 0,
    };
    get().engine.pool.upsertAccount(record);

    if (input.apiKey && typeof window !== 'undefined') {
      const desktopAi = (
        window as unknown as {
          oasisDesktop?: {
            ai?: { storeApiKey?: (req: { accountId: string; provider: string; apiKey: string }) => Promise<unknown> };
          };
        }
      ).oasisDesktop?.ai;
      if (desktopAi?.storeApiKey) {
        void desktopAi.storeApiKey({ accountId, provider: input.provider, apiKey: input.apiKey }).catch(() => {});
      }
    }

    telemetryQueue.record('byos_account_added', { accountId, provider: input.provider, authMode: record.authMode });
    set((s) => ({ poolRevision: s.poolRevision + 1 }));
    return record;
  },

  removePoolAccount: (accountId) => {
    const removed = get().engine.pool.removeAccount(accountId);
    if (removed) {
      telemetryQueue.record('byos_account_removed', { accountId });
      set((s) => ({ poolRevision: s.poolRevision + 1 }));
    }
    return removed;
  },

  bumpThreadRevision: () => set((s) => ({ threadRevision: s.threadRevision + 1 })),
}));
