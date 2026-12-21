import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AccountPoolAllocator,
  assembleTierSlicedPrompt,
  createDefaultTripDnaV2,
  ModelGovernanceEngine,
  shouldSelfEscalateResult,
  type GovernanceRequest,
  type PoolAccountRecord,
  type SkillFileLoader,
} from '@oasis/shared';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SKILLS_ROOT = path.join(ROOT_DIR, 'skills/oasis-trip-orchestrator');

const nodeSkillLoader: SkillFileLoader = (relPath) => {
  const full = path.resolve(SKILLS_ROOT, relPath);
  if (!full.startsWith(SKILLS_ROOT) || !fs.existsSync(full)) return null;
  return fs.readFileSync(full, 'utf8');
};

describe('Single Unified 4-Stage Model Governance Engine & Tier-Sliced Skill Assembler', () => {
  it('routes across Tier 0/X/Y/Z in < 2ms, promotes Tier Y -> Tier Z at coupling >= 4.5, and self-escalates on conflict/low confidence', () => {
    const engine = new ModelGovernanceEngine({ skillLoader: nodeSkillLoader });
    const dna = createDefaultTripDnaV2();

    // Warm-up + < 2ms routing check
    const baseReq: GovernanceRequest = {
      tripId: 'trip-gov-1',
      task: 'spatial_steer',
      targetSurface: 'spatial_hud',
      objective: 'min_latency',
      userArchetype: 'solo_traveler',
      tripContext: { velocityMode: 'express', coupledConstraintCount: 1, activeTraitCount: 1 },
      opportunityValue: { estimatedSavingsUsd: 40 },
      tripDna: dna,
      userInput: 'show cheaper beachfront hotels',
    };
    engine.select(baseReq);

    const lowCoupling = engine.select(baseReq);
    expect(lowCoupling.tier).toBe('small_fast');
    expect(lowCoupling.promotedToFrontier).toBe(false);
    expect(lowCoupling.routingDurationMs).toBeLessThan(2);

    // High combinatorial coupling >= 4.5 automatically promotes Tier Y -> Tier Z
    const highCoupling = engine.select({
      ...baseReq,
      tripContext: {
        velocityMode: 'campaign',
        coupledConstraintCount: 3,
        activeTraitCount: 2,
        hasBankingOrHoldingCliff: true,
      },
      opportunityValue: { estimatedSavingsUsd: 780 },
    });
    expect(highCoupling.combinatorialCoupling).toBeGreaterThanOrEqual(4.5);
    expect(highCoupling.tier).toBe('frontier_reasoning');
    expect(highCoupling.promotedToFrontier).toBe(true);

    // Self-escalation on output-contracts.json conflict or confidence < 0.65
    expect(shouldSelfEscalateResult({ hasConstraintConflict: true, confidence: 0.91 }).escalate).toBe(true);
    expect(shouldSelfEscalateResult({ hasConstraintConflict: false, confidence: 0.58 }).escalate).toBe(true);
    expect(shouldSelfEscalateResult({ hasConstraintConflict: false, confidence: 0.88 }).escalate).toBe(false);

    // Raw enclave PII enforces local_http enclave model
    const enclaveSelection = engine.select({
      ...baseReq,
      tripContext: { ...baseReq.tripContext, containsRawEnclavePii: true },
    });
    expect(enclaveSelection.provider).toBe('local_http');
  });

  it('slices v2 skill prompts strictly by tier (Tier X schema_only zero-tool, Tier Y <= 1,200 tokens, Tier Z active traits only)', () => {
    const dna = createDefaultTripDnaV2({
      userArchetype: 'vo_ts_vc_member',
      activeTraits: ['vacation_ownership', 'points_loyalty'],
    });

    const tierX = assembleTierSlicedPrompt({
      tier: 'gem2_jev_extract',
      loader: nodeSkillLoader,
      tripDna: dna,
      targetSurface: 'spatial_hud',
      untrustedPayload: 'Maui Ocean Club $450/nt',
    });
    expect(tierX.sliceMode).toBe('schema_only');
    expect(tierX.toolsAllowed).toBe(false);
    expect(tierX.loadedFiles).toContain('kernels/tier-x-untrusted-extractor.md');
    expect(tierX.loadedFiles.some((f) => f.startsWith('traits/'))).toBe(false);

    const tierY = assembleTierSlicedPrompt({
      tier: 'small_fast',
      loader: nodeSkillLoader,
      tripDna: dna,
      targetSurface: 'spatial_hud',
      hudSummary: { xAxis: 'effectiveCost', yAxis: 'rating', lodStage: 'LOD 2A' },
    });
    expect(tierY.sliceMode).toBe('compact_hud');
    expect(tierY.estimatedTokens).toBeLessThanOrEqual(1200);
    expect(tierY.loadedFiles).toContain('kernels/tier-y-spatial-steer.md');
    expect(tierY.loadedFiles.some((f) => f.startsWith('traits/'))).toBe(false);

    const tierZ = assembleTierSlicedPrompt({
      tier: 'frontier_reasoning',
      loader: nodeSkillLoader,
      tripDna: dna,
      activeBot: '@oasis',
      targetSurface: 'public_thread',
      computedContext: { netCost: 195, commissionPercent: 18, internalSupplierNotes: 'secret' },
    });
    expect(tierZ.sliceMode).toBe('full_skill_and_traits');
    expect(tierZ.loadedFiles).toContain('kernels/tier-z-orchestrator.md');
    expect(tierZ.loadedFiles).toContain('traits/vacation-ownership-timeshare.md');
    expect(tierZ.loadedFiles).toContain('traits/points-loyalty-effective-cost.md');
    expect(tierZ.loadedFiles).toContain('partners/mvc-abound/strategy.md');
    // Inactive traits MUST NOT be loaded!
    expect(tierZ.loadedFiles).not.toContain('traits/pets-cargo-and-gear.md');
    expect(tierZ.loadedFiles).not.toContain('traits/bleisure-and-corporate.md');
    // Backstage keys stripped on public_thread surface
    expect(tierZ.backstageRedacted).toBe(true);
    expect(tierZ.systemPrompt).not.toContain('commissionPercent');
    expect(tierZ.systemPrompt).not.toContain('internalSupplierNotes');
  });

  it('enforces fillFirst (15%/5%), spread (1.25x hysteresis), 20% Frontier Crisis Reserve downgrade/bypass, and backupModels failover', () => {
    const accounts: PoolAccountRecord[] = [
      {
        accountId: 'a0001',
        provider: 'claude',
        label: 'Claude #1 (Low)',
        homeDir: '/tmp/a1',
        authMode: 'oauth',
        healthy: true,
        shortWindowRemainingPct: 12, // below 15% fillFirst reserve!
        longWindowRemainingPct: 60,
        activeRequests: 0,
        lastUsedAt: 0,
      },
      {
        accountId: 'a0002',
        provider: 'claude',
        label: 'Claude #2 (Healthy)',
        homeDir: '/tmp/a2',
        authMode: 'oauth',
        healthy: true,
        shortWindowRemainingPct: 82,
        longWindowRemainingPct: 90,
        activeRequests: 0,
        lastUsedAt: 0,
      },
      {
        accountId: 'a0003',
        provider: 'codex',
        label: 'Codex Backup',
        homeDir: '/tmp/a3',
        authMode: 'oauth',
        healthy: true,
        shortWindowRemainingPct: 75,
        longWindowRemainingPct: 80,
        activeRequests: 0,
        lastUsedAt: 0,
      },
    ];

    const pool = new AccountPoolAllocator(accounts, 'fillFirst');
    const a1 = pool.allocate({
      requestedTier: 'frontier_reasoning',
      preferredModelId: 'claude-opus-4-6',
      opportunityValue: { estimatedSavingsUsd: 400 },
    });
    expect(a1.accountId).toBe('a0002'); // skipped a0001 below 15% short-window reserve

    // Test spread 1.25x hysteresis
    const spreadPool = new AccountPoolAllocator(
      [
        { ...accounts[0], accountId: 's1', shortWindowRemainingPct: 60, longWindowRemainingPct: 60 },
        { ...accounts[1], accountId: 's2', shortWindowRemainingPct: 70, longWindowRemainingPct: 70 }, // 70 < 60 * 1.25 (75)
      ],
      'spread',
    );
    const firstSpread = spreadPool.allocate({
      requestedTier: 'frontier_reasoning',
      preferredModelId: 'claude-opus-4-6',
      opportunityValue: { estimatedSavingsUsd: 400 },
    });
    expect(firstSpread.accountId).toBe('s2');
    // Slightly raise s1 to 75 (still < 70 * 1.25 = 87.5) -> sticky keeps s2!
    spreadPool.upsertAccount({ ...accounts[0], accountId: 's1', shortWindowRemainingPct: 75, longWindowRemainingPct: 75 });
    const stickySpread = spreadPool.allocate({
      requestedTier: 'frontier_reasoning',
      preferredModelId: 'claude-opus-4-6',
      opportunityValue: { estimatedSavingsUsd: 400 },
    });
    expect(stickySpread.accountId).toBe('s2');

    // Opportunity-Weighted 20% Frontier Crisis Reserve (< 25% headroom)
    const lowFrontierPool = new AccountPoolAllocator([
      { ...accounts[0], accountId: 'f1', provider: 'claude', shortWindowRemainingPct: 22, longWindowRemainingPct: 22 },
      { ...accounts[2], accountId: 'f2', provider: 'antigravity', shortWindowRemainingPct: 22, longWindowRemainingPct: 22 },
    ]);
    const bgLowRoi = lowFrontierPool.allocate({
      requestedTier: 'frontier_reasoning',
      preferredModelId: 'claude-opus-4-6',
      opportunityValue: { estimatedSavingsUsd: 35, isBackgroundTask: true, isCrisisOrCliff: false },
    });
    expect(bgLowRoi.downgradedForCrisisReserve).toBe(true);
    expect(bgLowRoi.modelId).toBe('gemini-2.5-flash');

    const crisisAudible = lowFrontierPool.allocate({
      requestedTier: 'frontier_reasoning',
      preferredModelId: 'claude-opus-4-6',
      opportunityValue: { estimatedSavingsUsd: 1200, isBackgroundTask: false, isCrisisOrCliff: true },
    });
    expect(crisisAudible.downgradedForCrisisReserve).toBe(false);
    expect(crisisAudible.modelId).toBe('claude-opus-4-6');

    // Cross-provider failover when primary provider is unhealthy
    const failoverPool = new AccountPoolAllocator([
      { ...accounts[0], accountId: 'c1', provider: 'claude', healthy: false },
      { ...accounts[2], accountId: 'x1', provider: 'codex', healthy: true, shortWindowRemainingPct: 80, longWindowRemainingPct: 80 },
    ]);
    const failedOver = failoverPool.allocate({
      requestedTier: 'frontier_reasoning',
      preferredModelId: 'claude-opus-4-6',
      opportunityValue: { estimatedSavingsUsd: 500 },
    });
    expect(failedOver.usedFailover).toBe(true);
    expect(failedOver.provider).toBe('codex');
    expect(failedOver.modelId).toBe('gpt-5-codex');
  });

  it('executes 4-node Multi-Model Fan-Out & Synthesis DAG and logs model_routed telemetry', async () => {
    const telemetryEvents: Array<{ type: string; payload: Record<string, unknown> }> = [];
    const engine = new ModelGovernanceEngine({
      skillLoader: nodeSkillLoader,
      emitTelemetry: (type, payload) => telemetryEvents.push({ type, payload }),
    });

    const trace = await engine.execute({
      tripId: 'trip-dag-maui',
      task: 'compound_intake_dag',
      targetSurface: 'public_thread',
      objective: 'balanced',
      userArchetype: 'vo_ts_vc_member',
      tripContext: { velocityMode: 'campaign', coupledConstraintCount: 3, activeTraitCount: 2 },
      opportunityValue: { estimatedSavingsUsd: 640 },
      tripDna: createDefaultTripDnaV2(),
      untrustedSourceKind: 'ai_chat_paste',
      userInput:
        "1. Marriott's Maui Ocean Club - Ka'anapali $490/nt\n2. Mama's Fish House - Paia Maui $180\n3. Hotel Wailea - Wailea $790/nt ($55 resort fee)",
    });

    expect(trace.pattern).toBe('multi_model_fanout_dag');
    expect(trace.nodes.length).toBe(4);
    expect(trace.nodes.map((n) => n.tier)).toEqual(['Tier X', 'Tier Y', 'Tier Y', 'Tier Z']);
    expect(trace.tierXResult?.items.length).toBe(3);
    expect(trace.tierZResult?.decisionKind).toBe('arbitrage_synthesis');
    expect(telemetryEvents.length).toBe(1);
    expect(telemetryEvents[0].type).toBe('model_routed');
    expect(telemetryEvents[0].payload.pattern).toBe('multi_model_fanout_dag');
  });
});
