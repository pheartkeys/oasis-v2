import {
  CANDIDATE_MODELS,
  type ByosProviderId,
  type CandidateModelSpec,
  type GovernanceOpportunityValue,
  type GovernanceTier,
  type PoolAccountRecord,
  type PoolStrategy,
  type Stage3AllocationResult,
} from './governanceTypes';

const FILL_FIRST_SHORT_RESERVE_PCT = 15;
const FILL_FIRST_LONG_RESERVE_PCT = 5;
const SPREAD_SWITCH_HYSTERESIS = 1.25;
const FRONTIER_CRISIS_RESERVE_FLOOR_PCT = 20;
const FRONTIER_BACKGROUND_DOWNGRADE_PCT = 25;

export function createDefaultByosAccounts(): PoolAccountRecord[] {
  return [
    {
      accountId: 'a10f9c2e8b4d7101',
      provider: 'claude',
      label: 'Claude Max Primary',
      homeDir: '~/.oasis/provider-accounts/a10f9c2e8b4d7101',
      authMode: 'oauth',
      healthy: true,
      shortWindowRemainingPct: 78,
      longWindowRemainingPct: 84,
      activeRequests: 0,
      lastUsedAt: 0,
    },
    {
      accountId: 'a10f9c2e8b4d7102',
      provider: 'claude',
      label: 'Claude Agency Backup',
      homeDir: '~/.oasis/provider-accounts/a10f9c2e8b4d7102',
      authMode: 'oauth',
      healthy: true,
      shortWindowRemainingPct: 92,
      longWindowRemainingPct: 95,
      activeRequests: 0,
      lastUsedAt: 0,
    },
    {
      accountId: 'a20b4d1a9e3c7201',
      provider: 'codex',
      label: 'Codex Pro Primary',
      homeDir: '~/.oasis/provider-accounts/a20b4d1a9e3c7201',
      authMode: 'oauth',
      healthy: true,
      shortWindowRemainingPct: 85,
      longWindowRemainingPct: 88,
      activeRequests: 0,
      lastUsedAt: 0,
    },
    {
      accountId: 'a30c8e5f1a2b7301',
      provider: 'antigravity',
      label: 'Antigravity Ultra #1',
      homeDir: '~/.oasis/provider-accounts/a30c8e5f1a2b7301',
      authMode: 'oauth',
      healthy: true,
      shortWindowRemainingPct: 88,
      longWindowRemainingPct: 91,
      activeRequests: 0,
      lastUsedAt: 0,
    },
    {
      accountId: 'a40d7a6c2b1e7401',
      provider: 'grok',
      label: 'Grok SuperGrok #1',
      homeDir: '~/.oasis/provider-accounts/a40d7a6c2b1e7401',
      authMode: 'oauth',
      healthy: true,
      shortWindowRemainingPct: 81,
      longWindowRemainingPct: 86,
      activeRequests: 0,
      lastUsedAt: 0,
    },
    {
      accountId: 'a50e1b9d4c8a7501',
      provider: 'local_http',
      label: 'Ollama Local Enclave (127.0.0.1:11434)',
      homeDir: '~/.oasis/provider-accounts/a50e1b9d4c8a7501',
      authMode: 'local',
      healthy: true,
      shortWindowRemainingPct: 100,
      longWindowRemainingPct: 100,
      activeRequests: 0,
      lastUsedAt: 0,
    },
  ];
}

function getEffectiveHeadroom(acc: PoolAccountRecord): number {
  return Math.min(acc.shortWindowRemainingPct, acc.longWindowRemainingPct);
}

/**
 * Multi-Account BYOS Quota Pool Allocator supporting:
 *  - `fillFirst` (`15%` short-window / `5%` long-window reserves)
 *  - `spread` (`H_min / (N + 1)` fair-share floor + `1.25x` switching hysteresis)
 *  - Opportunity-Weighted `20%` Frontier (`Tier Z`) Crisis Reserve (`< 25%` downgrades low-ROI background tasks)
 *  - Cross-provider `backupModels` failover
 */
export class AccountPoolAllocator {
  private accounts: PoolAccountRecord[];
  private strategy: PoolStrategy;
  private stickyAccountByProvider = new Map<ByosProviderId, string>();

  constructor(accounts: PoolAccountRecord[] = createDefaultByosAccounts(), strategy: PoolStrategy = 'fillFirst') {
    this.accounts = accounts.map((a) => ({ ...a }));
    this.strategy = strategy;
  }

  public getStrategy(): PoolStrategy {
    return this.strategy;
  }

  public setStrategy(strategy: PoolStrategy): void {
    this.strategy = strategy;
  }

  public listAccounts(): PoolAccountRecord[] {
    return this.accounts.map((a) => ({ ...a }));
  }

  public upsertAccount(account: PoolAccountRecord): void {
    const providerCount = this.accounts.filter(
      (a) => a.provider === account.provider && a.accountId !== account.accountId,
    ).length;
    if (providerCount >= 100) {
      throw new Error(`Provider "${account.provider}" reached max 100 isolated accounts`);
    }
    const idx = this.accounts.findIndex((a) => a.accountId === account.accountId);
    if (idx >= 0) this.accounts[idx] = { ...account };
    else this.accounts.push({ ...account });
  }

  public removeAccount(accountId: string): boolean {
    const before = this.accounts.length;
    this.accounts = this.accounts.filter((a) => a.accountId !== accountId);
    return this.accounts.length < before;
  }

  public computeFrontierHeadroomPct(): number {
    const frontierProviders: ByosProviderId[] = ['claude', 'codex', 'antigravity', 'grok'];
    const pool = this.accounts.filter((a) => a.healthy && frontierProviders.includes(a.provider));
    if (pool.length === 0) return 0;
    const total = pool.reduce((sum, a) => sum + getEffectiveHeadroom(a), 0);
    return Math.round(total / pool.length);
  }

  private pickAccountForProvider(
    provider: ByosProviderId,
    allowCrisisReserve: boolean,
  ): PoolAccountRecord | null {
    const healthy = this.accounts.filter((a) => a.provider === provider && a.healthy);
    if (healthy.length === 0) return null;

    if (this.strategy === 'fillFirst') {
      const aboveReserve = healthy.filter(
        (a) =>
          a.shortWindowRemainingPct > FILL_FIRST_SHORT_RESERVE_PCT &&
          a.longWindowRemainingPct > FILL_FIRST_LONG_RESERVE_PCT,
      );
      if (aboveReserve.length > 0) return aboveReserve[0];
      if (allowCrisisReserve) {
        const sorted = [...healthy].sort((a, b) => getEffectiveHeadroom(b) - getEffectiveHeadroom(a));
        return sorted[0].shortWindowRemainingPct > 0 ? sorted[0] : null;
      }
      return null;
    }

    // `spread`: fair-share H_min / (N + 1) with 1.25x hysteresis
    const n = healthy.length;
    const minHeadroom = Math.min(...healthy.map(getEffectiveHeadroom));
    const fairShareFloor = allowCrisisReserve ? 0 : minHeadroom / (n + 1);
    const eligible = healthy.filter((a) => getEffectiveHeadroom(a) >= fairShareFloor && getEffectiveHeadroom(a) > 0);
    if (eligible.length === 0) return null;

    const best = [...eligible].sort((a, b) => getEffectiveHeadroom(b) - getEffectiveHeadroom(a))[0];
    const stickyId = this.stickyAccountByProvider.get(provider);
    const current = stickyId ? eligible.find((a) => a.accountId === stickyId) : undefined;
    if (current && getEffectiveHeadroom(best) < getEffectiveHeadroom(current) * SPREAD_SWITCH_HYSTERESIS) {
      return current;
    }
    this.stickyAccountByProvider.set(provider, best.accountId);
    return best;
  }

  public allocate(params: {
    requestedTier: GovernanceTier;
    preferredModelId: string;
    opportunityValue: GovernanceOpportunityValue;
    requireLocalEnclave?: boolean;
  }): Stage3AllocationResult {
    const { requestedTier, preferredModelId, opportunityValue, requireLocalEnclave } = params;
    const frontierHeadroomPct = this.computeFrontierHeadroomPct();

    if (requestedTier === 'reflex_zero') {
      return {
        strategy: this.strategy,
        provider: 'local_reflex',
        modelId: 'reflex-grammar-local',
        accountId: null,
        accountLabel: 'Deterministic Local Reflex',
        usedFailover: false,
        failoverChain: [],
        downgradedForCrisisReserve: false,
        frontierHeadroomPct,
        reason: 'Tier 0 reflex grammar executes locally at 0 tokens',
      };
    }

    // Opportunity-Weighted 20% Frontier Crisis Reserve Guard:
    // Downgrade low-ROI background tasks when frontier headroom < 25%, while passing crisis/cliff tasks!
    const isLowRoiBackground =
      Boolean(opportunityValue.isBackgroundTask) &&
      !opportunityValue.isCrisisOrCliff &&
      opportunityValue.estimatedSavingsUsd < 200;

    let effectiveModelId = preferredModelId;
    let downgradedForCrisisReserve = false;

    if (
      requestedTier === 'frontier_reasoning' &&
      frontierHeadroomPct < FRONTIER_BACKGROUND_DOWNGRADE_PCT &&
      isLowRoiBackground
    ) {
      effectiveModelId = requireLocalEnclave ? 'qwen-2.5-7b-local' : 'gemini-2.5-flash';
      downgradedForCrisisReserve = true;
    }

    const allowCrisisReserve =
      Boolean(opportunityValue.isCrisisOrCliff) || frontierHeadroomPct >= FRONTIER_CRISIS_RESERVE_FLOOR_PCT;

    const primarySpec = CANDIDATE_MODELS.find((m) => m.id === effectiveModelId) ?? CANDIDATE_MODELS[0];
    const candidateChain: CandidateModelSpec[] = [
      primarySpec,
      ...primarySpec.backupModels
        .map((id) => CANDIDATE_MODELS.find((m) => m.id === id))
        .filter((m): m is CandidateModelSpec => Boolean(m)),
    ].filter((m) => (!requireLocalEnclave ? true : m.supportsLocalEnclave));

    const failoverChain: string[] = [];
    for (let i = 0; i < candidateChain.length; i++) {
      const spec = candidateChain[i];
      const chosen = this.pickAccountForProvider(spec.provider, allowCrisisReserve);
      if (chosen) {
        chosen.lastUsedAt = Date.now();
        return {
          strategy: this.strategy,
          provider: spec.provider,
          modelId: spec.id,
          accountId: chosen.accountId,
          accountLabel: chosen.label,
          usedFailover: i > 0,
          failoverChain,
          downgradedForCrisisReserve,
          frontierHeadroomPct,
          reason: downgradedForCrisisReserve
            ? `Downgraded low-ROI background task to Tier Y to protect 20% Frontier Crisis Reserve (${frontierHeadroomPct}% headroom)`
            : i > 0
              ? `Cross-provider failover from ${primarySpec.id} -> ${spec.id} (${chosen.label})`
              : `Allocated ${spec.id} via ${this.strategy} on ${chosen.label}`,
        };
      }
      failoverChain.push(`${spec.id}:exhausted`);
    }

    // Ultimate deterministic local fallback
    return {
      strategy: this.strategy,
      provider: 'local_http',
      modelId: 'qwen-2.5-7b-local',
      accountId: null,
      accountLabel: 'Local Enclave Fallback',
      usedFailover: true,
      failoverChain,
      downgradedForCrisisReserve,
      frontierHeadroomPct,
      reason: 'All cloud provider pools exhausted; routed to local enclave fallback',
    };
  }
}
