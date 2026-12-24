import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020Module from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import {
  ALL_SUB_TRIGGERS,
  ALL_USER_ARCHETYPES,
  CATALOG_ITEMS,
  createDefaultSaliencePolicy,
  createDefaultTripDnaV2,
  markFrontstageSafe,
  mintOpaquePaymentToken,
  sealEnclaveSanitizedPolicy,
  toFrontstageSafeItem,
  unwrapBackstageOnly,
  wrapBackstageOnly,
  type TierXExtractionResult,
  type TierYSpatialSteerResult,
  type TierZDecisionResult,
  type TripDnaV2,
} from '@oasis/shared';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SKILL_DIR = path.join(ROOT_DIR, 'skills/oasis-trip-orchestrator');

const Ajv2020 =
  (Ajv2020Module as unknown as { default?: new (opts?: Record<string, unknown>) => any }).default ??
  (Ajv2020Module as unknown as new (opts?: Record<string, unknown>) => any);
const addFormats =
  (addFormatsModule as unknown as { default?: (ajv: unknown) => void }).default ??
  (addFormatsModule as unknown as (ajv: unknown) => void);

function readJson(relPath: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path.join(SKILL_DIR, relPath), 'utf8')) as Record<string, unknown>;
}

function listFilesRecursive(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listFilesRecursive(full, out);
    else out.push(full);
  }
  return out;
}

describe('V2 Skill Mount, JSON Schemas & Branded Privacy Types', () => {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);

  const cartridgeSchema = readJson('references/partner-cartridge-schema.json');
  const traitDnaSchema = readJson('references/trait-dna-schema.json');
  const outputContractsSchema = readJson('references/output-contracts.json');
  ajv.addSchema(outputContractsSchema);

  it('verifies all 26 unpacked v2 skill files and both agent discovery symlinks exist', () => {
    const files = listFilesRecursive(SKILL_DIR);
    expect(files.length).toBe(26);
    expect(files).toContain(path.join(SKILL_DIR, 'kernels/freefall-flight.md'));
    expect(fs.existsSync(path.join(SKILL_DIR, 'SKILL.md'))).toBe(true);
    for (const partnerDir of ['mvc-abound', 'hgv-max', 'amex-fhr-chase-edit', 'virtuoso-stars']) {
      expect(fs.existsSync(path.join(SKILL_DIR, `partners/${partnerDir}/cartridge.json`))).toBe(true);
      expect(fs.existsSync(path.join(SKILL_DIR, `partners/${partnerDir}/strategy.md`))).toBe(true);
    }

    for (const linkRel of ['.agents/skills/oasis-trip-orchestrator', '.claude/skills/oasis-trip-orchestrator']) {
      const linkPath = path.join(ROOT_DIR, linkRel);
      expect(fs.lstatSync(linkPath).isSymbolicLink()).toBe(true);
      expect(fs.existsSync(path.join(linkPath, 'SKILL.md'))).toBe(true);
    }
  });

  it('validates all 4 partner cartridge.json packs against partner-cartridge-schema.json', () => {
    const validate = ajv.compile(cartridgeSchema);
    const expectedPacks = [
      { dir: 'mvc-abound', overlayId: 'partner:mvc_abound', minTiers: 7 },
      { dir: 'hgv-max', overlayId: 'partner:hgv_max', minTiers: 1 },
      { dir: 'amex-fhr-chase-edit', overlayId: 'partner:amex_fhr_chase_edit', minTiers: 1 },
      { dir: 'virtuoso-stars', overlayId: 'partner:virtuoso_stars', minTiers: 1 },
    ];
    for (const pack of expectedPacks) {
      const cartridge = readJson(`partners/${pack.dir}/cartridge.json`);
      const valid = validate(cartridge);
      expect(valid, `${pack.dir}: ${JSON.stringify(validate.errors, null, 2)}`).toBe(true);
      expect(cartridge.overlayId).toBe(pack.overlayId);
      expect((cartridge.tiers as unknown[]).length).toBeGreaterThanOrEqual(pack.minTiers);
    }
  });

  it('validates TripDnaV2 across all 7 archetypes and all 44 granular subTriggers[]', () => {
    const validate = ajv.compile(traitDnaSchema);
    expect(ALL_USER_ARCHETYPES.length).toBe(7);
    expect(ALL_SUB_TRIGGERS.length).toBe(44);

    for (const archetype of ALL_USER_ARCHETYPES) {
      const sample: TripDnaV2 = createDefaultTripDnaV2({
        userArchetype: archetype,
        homeTimezone: 'America/Los_Angeles',
        displayCurrency: 'USD',
        originAirports: ['LAX', 'ORD', 'JFK'],
        activeTraits: [
          'vacation_ownership',
          'points_loyalty',
          'group_mediation',
          'bleisure_corporate',
          'accessibility_care_family',
          'pets_cargo_gear',
          'hard_anchor_crisis',
        ],
        subTriggers: [...ALL_SUB_TRIGGERS],
      });
      const ok = validate(sample);
      expect(ok, `Archetype ${archetype} errors: ${JSON.stringify(validate.errors)}`).toBe(true);
    }

    // Negative test: invalid archetype & unknown subTrigger must fail
    const invalidPayload = {
      ...createDefaultTripDnaV2(),
      userArchetype: 'invalid_role',
      subTriggers: ['not_a_real_subtrigger'],
    };
    expect(validate(invalidPayload)).toBe(false);
  });

  it('validates Tier X, Tier Y, and Tier Z payloads against references/output-contracts.json', () => {
    const validateTierX = ajv.getSchema('https://oasis.travel/schemas/output-contracts-v2.json#/$defs/TierXExtractionResult');
    const validateTierY = ajv.getSchema('https://oasis.travel/schemas/output-contracts-v2.json#/$defs/TierYSpatialSteerResult');
    const validateTierZ = ajv.getSchema('https://oasis.travel/schemas/output-contracts-v2.json#/$defs/TierZDecisionResult');

    expect(validateTierX).toBeTruthy();
    expect(validateTierY).toBeTruthy();
    expect(validateTierZ).toBeTruthy();

    const sampleX: TierXExtractionResult = {
      sourceKind: 'video_keyframes',
      items: [
        {
          title: "Marriott's Maui Ocean Club",
          vertical: 'resort',
          location: 'Ka’anapali, Maui, Hawaii',
          currency: 'USD',
          basePrice: 780,
          mandatoryLocalFee: 28,
          pnrLocator: null,
          verifiedSpecs: { rollInShower: true },
        },
      ],
      confidence: 0.94,
      hasConstraintConflict: false,
      injectionDetected: false,
      conflictSummary: null,
    };
    expect(validateTierX!(sampleX), JSON.stringify(validateTierX!.errors)).toBe(true);

    const sampleY: TierYSpatialSteerResult = {
      intentMode: 'spatial_steer',
      velocityMode: 'campaign',
      scarcityAnchor: 'club_or_villa_window',
      activeTraits: ['vacation_ownership'],
      subTriggers: ['club_points_active', 'lock_off_unit_available'],
      spatialSteer: { xAxis: 'effectiveCost', yAxis: 'rating', effectiveCostMode: true, searchMode: 'reflow' },
      needsFrontierEscalation: false,
      escalationReason: null,
      shortReply: 'Sorted Maui villas by Net Effective Cost and rating.',
      confidence: 0.91,
      hasConstraintConflict: false,
    };
    expect(validateTierY!(sampleY), JSON.stringify(validateTierY!.errors)).toBe(true);

    const sampleZ: TierZDecisionResult = {
      decisionKind: 'arbitrage_synthesis',
      summary: 'Sun–Thu Abound Club points plus 2-night Bonvoy bridge saves 1,400 points.',
      recommendations: [{ option: 'Option B', netSavingsUsd: 640 }],
      mcpActions: [{ tool: 'compare_items', ids: ['mvc-maui-ocean-club', 'bonvoy-ritz-carlton-maui'] }],
      stagedCommsDrafts: [],
      tier3GateRequired: false,
      tier3Reason: null,
      confidence: 0.93,
      hasConstraintConflict: false,
    };
    expect(validateTierZ!(sampleZ), JSON.stringify(validateTierZ!.errors)).toBe(true);

    const priority = { ref: '#1', urgency: 1, reason: 'Only two rooms left' };
    for (const [validate, sample] of [[validateTierY, sampleY], [validateTierZ, sampleZ]] as const) {
      expect(validate({ ...sample, mosaicPriorities: [priority, { ...priority, ref: 'villa', urgency: 0 }] })).toBe(true);
      for (const invalid of [
        Array(6).fill(priority), [{ ...priority, urgency: 1.1 }], [{ ...priority, urgency: -0.1 }],
        [{ ...priority, reason: 'x'.repeat(61) }], [{ ...priority, ref: 1 }], [{ ref: '#1', urgency: 0.9 }],
      ]) {
        expect(validate({ ...sample, mosaicPriorities: invalid })).toBe(false);
      }
    }

    // Negative check: invalid confidence out of [0,1] fails
    expect(validateTierZ!({ ...sampleZ, confidence: 1.5 })).toBe(false);
  });

  it('enforces compile-time & runtime branded privacy guards', () => {
    const token = mintOpaquePaymentToken('escrow_9921a');
    expect(token).toBe('tok_oasis_escrow_9921a');
    expect(() => mintOpaquePaymentToken('4111-1111-1111-1111')).toThrow();

    const backstage = wrapBackstageOnly({ commissionPercent: 14, netRate: 820 });
    expect(unwrapBackstageOnly(backstage, 'advisor_backstage').commissionPercent).toBe(14);

    const heroWithBackstage = CATALOG_ITEMS[0];
    const safeItem = toFrontstageSafeItem(heroWithBackstage);
    expect('advisorBackstage' in safeItem).toBe(false);
    expect(() => markFrontstageSafe({ title: 'Leak', commissionPercent: 12 })).toThrow();

    const policy = createDefaultSaliencePolicy();
    expect(policy.version).toBe(1);
    expect(() =>
      sealEnclaveSanitizedPolicy({
        ...policy,
        whisperSenderId: 'alex-123',
      } as unknown as Parameters<typeof sealEnclaveSanitizedPolicy>[0]),
    ).toThrow();
  });
});
