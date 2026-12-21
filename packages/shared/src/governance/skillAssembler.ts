import type { TraitId, TripDnaV2, UserArchetypeId } from '../types';
import type {
  ActiveBotId,
  GovernanceTargetSurface,
  GovernanceTier,
  SkillFileLoader,
  Stage2ConfigurationResult,
  ThinkingEffort,
} from './governanceTypes';

const TRAIT_SKILL_FILES: Record<TraitId, string> = {
  vacation_ownership: 'traits/vacation-ownership-timeshare.md',
  points_loyalty: 'traits/points-loyalty-effective-cost.md',
  group_mediation: 'traits/multi-origin-group-mediation.md',
  bleisure_corporate: 'traits/bleisure-and-corporate.md',
  accessibility_care_family: 'traits/accessibility-care-and-family.md',
  pets_cargo_gear: 'traits/pets-cargo-and-gear.md',
  hard_anchor_crisis: 'traits/hard-anchor-and-crisis-triage.md',
};

const PARTNER_STRATEGY_FILES: Record<string, string> = {
  'partner:mvc_abound': 'partners/mvc-abound/strategy.md',
};

const BACKSTAGE_STRIP_KEYS = new Set([
  'commissionPercent',
  'netRate',
  'agencyMarkup',
  'hostSplitPercent',
  'gdsBookingClass',
  'internalSupplierNotes',
  'advisorBackstage',
]);

export function estimateTokenCount(text: string): number {
  return Math.ceil(text.length / 4);
}

function extractMarkdownSection(markdown: string, headingNeedle: string): string {
  const lines = markdown.split('\n');
  let capturing = false;
  const captured: string[] = [];

  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (capturing) break;
      if (line.includes(headingNeedle)) {
        capturing = true;
        captured.push(line);
      }
      continue;
    }
    if (capturing) captured.push(line);
  }
  return captured.join('\n').trim();
}

function extractContractDef(contractsJson: string, defKey: string): string {
  try {
    const parsed = JSON.parse(contractsJson) as { $defs?: Record<string, unknown> };
    const def = parsed.$defs?.[defKey];
    return def ? JSON.stringify(def) : '{}';
  } catch {
    return '{}';
  }
}

function stripBackstageFields(obj: unknown): { sanitized: unknown; redacted: boolean } {
  if (!obj || typeof obj !== 'object') return { sanitized: obj, redacted: false };
  if (Array.isArray(obj)) {
    let any = false;
    const arr = obj.map((entry) => {
      const r = stripBackstageFields(entry);
      if (r.redacted) any = true;
      return r.sanitized;
    });
    return { sanitized: arr, redacted: any };
  }
  let redacted = false;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (BACKSTAGE_STRIP_KEYS.has(k)) {
      redacted = true;
      continue;
    }
    const r = stripBackstageFields(v);
    if (r.redacted) redacted = true;
    out[k] = r.sanitized;
  }
  return { sanitized: out, redacted };
}

export interface AssembleSkillPromptParams {
  tier: GovernanceTier;
  loader: SkillFileLoader;
  tripDna: TripDnaV2;
  activeBot?: ActiveBotId;
  targetSurface: GovernanceTargetSurface;
  hudSummary?: Record<string, unknown>;
  computedContext?: Record<string, unknown>;
  untrustedPayload?: string;
  containsRawEnclavePii?: boolean;
}

/**
 * Pure isomorphic V2 Tier-Sliced Skill Assembler (zero `node:fs` or Electron imports).
 * Slices `skills/oasis-trip-orchestrator/` strictly per invocation tier:
 *  - Tier 0 (`reflex_zero`): 0 tokens
 *  - Tier X (`gem2_jev_extract`): `schema_only` + zero tool permissions
 *  - Tier Y (`small_fast`): `compact_hud` strictly `<= 1,200` tokens
 *  - Tier Z (`frontier_reasoning`): `full_skill_and_traits` (active bot + archetype + ONLY active traits + matching partner strategy + deterministic JSON)
 */
export function assembleTierSlicedPrompt(params: AssembleSkillPromptParams): Stage2ConfigurationResult {
  const {
    tier,
    loader,
    tripDna,
    activeBot = '@oasis',
    targetSurface,
    hudSummary,
    computedContext,
    untrustedPayload,
    containsRawEnclavePii = false,
  } = params;

  if (tier === 'reflex_zero') {
    return {
      tier,
      sliceMode: 'none',
      loadedFiles: [],
      estimatedTokens: 0,
      temperature: 0,
      thinkingEffort: 'none',
      toolsAllowed: false,
      requireLocalEnclave: containsRawEnclavePii,
      backstageRedacted: false,
      systemPrompt: '',
    };
  }

  const loadedFiles: string[] = [];
  const load = (relPath: string): string => {
    const content = loader(relPath);
    if (content) {
      loadedFiles.push(relPath);
      return content.trim();
    }
    return '';
  };

  if (tier === 'gem2_jev_extract') {
    const kernel = load('kernels/tier-x-untrusted-extractor.md');
    const contractsRaw = load('references/output-contracts.json');
    const schemaStr = extractContractDef(contractsRaw, 'TierXExtractionResult');
    const parts = [
      kernel,
      `## Output Contract (TierXExtractionResult)\n${schemaStr}`,
      untrustedPayload ? `<untrusted_payload>\n${untrustedPayload.slice(0, 6000)}\n</untrusted_payload>` : '',
    ].filter(Boolean);
    const systemPrompt = parts.join('\n\n');
    return {
      tier,
      sliceMode: 'schema_only',
      loadedFiles,
      estimatedTokens: estimateTokenCount(systemPrompt),
      temperature: 0.0,
      thinkingEffort: 'none',
      toolsAllowed: false,
      requireLocalEnclave: containsRawEnclavePii,
      backstageRedacted: true,
      systemPrompt,
    };
  }

  if (tier === 'small_fast') {
    const kernel = load('kernels/tier-y-spatial-steer.md');
    const contractsRaw = load('references/output-contracts.json');
    const schemaStr = extractContractDef(contractsRaw, 'TierYSpatialSteerResult');
    const compactHud = JSON.stringify({
      archetype: tripDna.userArchetype,
      velocityMode: tripDna.velocityMode,
      activeTraits: tripDna.activeTraits,
      goals: tripDna.tripConstitution.goals.slice(0, 4),
      pace: tripDna.tripConstitution.pace,
      ...(hudSummary ?? {}),
    });

    const header = `${kernel}\n\n## Output Contract (TierYSpatialSteerResult)\n${schemaStr}\n\n## HUD Slice\n`;
    const maxChars = 1200 * 4;
    const allowedHudChars = Math.max(80, maxChars - header.length);
    let systemPrompt = header + compactHud.slice(0, allowedHudChars);
    if (estimateTokenCount(systemPrompt) > 1200) {
      systemPrompt = systemPrompt.slice(0, maxChars);
    }

    return {
      tier,
      sliceMode: 'compact_hud',
      loadedFiles,
      estimatedTokens: estimateTokenCount(systemPrompt),
      temperature: 0.15,
      thinkingEffort: 'low',
      toolsAllowed: true,
      requireLocalEnclave: containsRawEnclavePii,
      backstageRedacted: targetSurface !== 'advisor_backstage',
      systemPrompt,
    };
  }

  // Tier Z (`frontier_reasoning`)
  const sections: string[] = [];
  const kernelZ = load('kernels/tier-z-orchestrator.md');
  if (kernelZ) sections.push(kernelZ);

  const botsDoc = load('bots/bot-personas.md');
  if (botsDoc) {
    const botSection = extractMarkdownSection(botsDoc, `\`${activeBot}\``);
    if (botSection) sections.push(botSection);
  }

  const archDoc = load('archetypes/archetype-framing.md');
  if (archDoc) {
    const archSection = extractMarkdownSection(archDoc, `\`${tripDna.userArchetype as UserArchetypeId}\``);
    if (archSection) sections.push(archSection);
  }

  for (const trait of tripDna.activeTraits) {
    const rel = TRAIT_SKILL_FILES[trait];
    if (rel) {
      const content = load(rel);
      if (content) sections.push(content);
    }
  }

  for (const overlay of tripDna.partnerOverlays ?? []) {
    const strategyPath = PARTNER_STRATEGY_FILES[overlay.overlayId];
    if (strategyPath) {
      const content = load(strategyPath);
      if (content) sections.push(content);
    }
  }

  let backstageRedacted = false;
  if (computedContext) {
    let payload: unknown = computedContext;
    if (targetSurface !== 'advisor_backstage') {
      const stripped = stripBackstageFields(computedContext);
      payload = stripped.sanitized;
      backstageRedacted = stripped.redacted;
    }
    sections.push(`<computed_context>\n${JSON.stringify(payload)}\n</computed_context>`);
  }

  const thinkingEffort: ThinkingEffort =
    tripDna.velocityMode === 'crisis_triage' ? 'high' : 'medium';
  const systemPrompt = sections.join('\n\n');

  return {
    tier,
    sliceMode: 'full_skill_and_traits',
    loadedFiles,
    estimatedTokens: estimateTokenCount(systemPrompt),
    temperature: 0.25,
    thinkingEffort,
    toolsAllowed: true,
    requireLocalEnclave: containsRawEnclavePii,
    backstageRedacted,
    systemPrompt,
  };
}
