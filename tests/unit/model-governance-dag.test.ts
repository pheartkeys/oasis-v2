import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AccountPoolAllocator,
  assembleTierSlicedPrompt,
  createDefaultTripDnaV2,
  createSubscriptionExecutor,
  ModelGovernanceEngine,
  shouldSelfEscalateResult,
  type GovernanceRequest,
  type PoolAccountRecord,
  type SkillFileLoader,
  type SubscriptionPromptRequest,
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
    expect(tierY.loadedFiles).not.toContain('kernels/freefall-flight.md');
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
    expect(tierZ.loadedFiles).toContain('kernels/freefall-flight.md');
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

  it('keeps both kernels and the contract intact when the numbered HUD is too long', () => {
    const cards = [
      '#1 Hotel Aria | $420 | Only 2 left',
      '#2 Beach Villa | $320 | Free cancellation',
      '#3 Palm House | $211 | Step free',
      '#4 Blue Bay | $260 | Pool',
      '#5 East Pier | $272 | Breakfast included',
      '#6 Coral Lodge | $190 | Near the station',
      '#7 The Plaza | $280 | Fast Wi-Fi',
      '#8 West Villa | $340 | Sleeps six',
      '#9 North Shore | $238 | Quiet rooms',
      '#10 Harbor Inn | $227 | Pets welcome',
      '#11 Palm Grove | $384 | Flexible dates',
      '#12 Sea House | $245 | Last room',
    ];
    const params = {
      loader: nodeSkillLoader, tripDna: createDefaultTripDnaV2(), targetSurface: 'spatial_hud',
      hudSummary: { cards, details: 'x'.repeat(6000), advisorBackstage: { netRate: 21 } },
    } as const;
    const defs = JSON.parse(nodeSkillLoader('references/output-contracts.json')!).$defs;
    const y = assembleTierSlicedPrompt({ ...params, tier: 'small_fast' });
    expect(y.estimatedTokens).toBeLessThanOrEqual(1200);
    expect(y.systemPrompt.length).toBeLessThanOrEqual(4800);
    for (const kernel of ['tier-y-spatial-steer', 'freefall-flight']) {
      const file = `kernels/${kernel}.md`;
      expect(y.loadedFiles).toContain(file);
      expect(y.systemPrompt).toContain(nodeSkillLoader(file)!.trim());
    }
    const { examples, description } = defs.TierYSpatialSteerResult;
    expect(y.systemPrompt).toContain(`## Final JSON\n${JSON.stringify(examples[0])}\n${description}`);
    // Nothing reads a `filters` field. Only the `filter` command changes what is on screen.
    expect(y.systemPrompt).not.toMatch(/[`"]filters[`"]/);
    expect(y.systemPrompt).toContain('filter max_price 400');
    const slice = JSON.parse(y.systemPrompt.split('## On screen now\n')[1]);
    expect(slice.cards).toEqual(cards);
    expect(slice).not.toHaveProperty('details');
    expect(slice).not.toHaveProperty('advisorBackstage');
    const z = assembleTierSlicedPrompt({ ...params, tier: 'frontier_reasoning' });
    expect(z.systemPrompt).toContain('## Output Contract (TierZDecisionResult)\n' + JSON.stringify(defs.TierZDecisionResult));
    expect(z.systemPrompt).toContain(cards[11]);
    expect(z.systemPrompt).not.toContain('advisorBackstage');
  });

  it('delegates a spoken escalation with a fresh reasoning prompt and attributes both nodes', async () => {
    const calls: SubscriptionPromptRequest[] = [];
    const executor = createSubscriptionExecutor({
      getChoice: (kind) => ({ subscription: 'claude', modelId: kind }),
      prompt: async (req) => {
        calls.push(req);
        return {
          ok: true, text: calls.length === 1 ? '{"confidence":0.3}' : '{"summary":"Try the train."}',
          modelId: req.choice.modelId, stopReason: null, firstTokenMs: 11, totalMs: 34,
        };
      },
    });
    const engine = new ModelGovernanceEngine({ skillLoader: nodeSkillLoader, executor });
    const trace = await engine.execute({
      tripId: 'trip-voice', task: 'spatial_steer', commandSource: 'voice', targetSurface: 'spatial_hud',
      objective: 'balanced', userArchetype: 'solo_traveler', tripDna: createDefaultTripDnaV2(),
      tripContext: { velocityMode: 'express', coupledConstraintCount: 1, activeTraitCount: 1 },
      opportunityValue: { estimatedSavingsUsd: 20 }, userInput: 'Help me get there',
      hudSummary: { cards: ['#1 Train | $40 | Nonstop'], extra: 'x'.repeat(1024) },
    });
    expect(calls.map((call) => call.timeoutMs)).toEqual([15000, 150000]);
    expect(calls[0].requestId).not.toBe(calls[1].requestId);
    expect(calls[0].system).toContain('"commandSource":"voice"');
    expect(calls[1].system).toContain('"commandSource":"voice"');
    expect(calls[1].system).toContain('## Output Contract (TierZDecisionResult)');
    expect(calls[1].system).toContain('#1 Train');
    expect(trace.escalatedToFrontier).toBe(true);
    expect(trace.nodes.map((node) => node.modelId)).toEqual(['voice', 'reasoning']);
    expect(trace.answeredBy).toEqual({ subscription: 'claude', modelId: 'reasoning' });
    expect(trace.replyText).toBe('Try the train.');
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
    expect(trace.answeredBy).toBeNull();
    expect(trace.note).toBeNull();
    expect(trace.nodes.length).toBe(4);
    expect(trace.nodes.map((n) => n.tier)).toEqual(['Tier X', 'Tier Y', 'Tier Y', 'Tier Z']);
    expect(trace.tierXResult?.items.length).toBe(3);
    expect(trace.tierZResult?.decisionKind).toBe('arbitrage_synthesis');
    expect(telemetryEvents.length).toBe(1);
    expect(telemetryEvents[0].type).toBe('model_routed');
    expect(telemetryEvents[0].payload.pattern).toBe('multi_model_fanout_dag');
  });
});
