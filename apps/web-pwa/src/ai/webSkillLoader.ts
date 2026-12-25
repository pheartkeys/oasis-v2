import type { SkillFileLoader } from '@oasis/shared';

import skillRootMd from '../../../../skills/oasis-trip-orchestrator/SKILL.md?raw';
import archetypeFramingMd from '../../../../skills/oasis-trip-orchestrator/archetypes/archetype-framing.md?raw';
import botPersonasMd from '../../../../skills/oasis-trip-orchestrator/bots/bot-personas.md?raw';
import freefallFlightMd from '../../../../skills/oasis-trip-orchestrator/kernels/freefall-flight.md?raw';
import tierXKernelMd from '../../../../skills/oasis-trip-orchestrator/kernels/tier-x-untrusted-extractor.md?raw';
import tierYKernelMd from '../../../../skills/oasis-trip-orchestrator/kernels/tier-y-spatial-steer.md?raw';
import tierZKernelMd from '../../../../skills/oasis-trip-orchestrator/kernels/tier-z-orchestrator.md?raw';
import mvcCartridgeJson from '../../../../skills/oasis-trip-orchestrator/partners/mvc-abound/cartridge.json?raw';
import mvcStrategyMd from '../../../../skills/oasis-trip-orchestrator/partners/mvc-abound/strategy.md?raw';
import hgvCartridgeJson from '../../../../skills/oasis-trip-orchestrator/partners/hgv-max/cartridge.json?raw';
import hgvStrategyMd from '../../../../skills/oasis-trip-orchestrator/partners/hgv-max/strategy.md?raw';
import amexFhrCartridgeJson from '../../../../skills/oasis-trip-orchestrator/partners/amex-fhr-chase-edit/cartridge.json?raw';
import amexFhrStrategyMd from '../../../../skills/oasis-trip-orchestrator/partners/amex-fhr-chase-edit/strategy.md?raw';
import virtuosoCartridgeJson from '../../../../skills/oasis-trip-orchestrator/partners/virtuoso-stars/cartridge.json?raw';
import virtuosoStrategyMd from '../../../../skills/oasis-trip-orchestrator/partners/virtuoso-stars/strategy.md?raw';
import partnerOverlaySpecMd from '../../../../skills/oasis-trip-orchestrator/partners/partner-overlay-spec.md?raw';
import outputContractsJson from '../../../../skills/oasis-trip-orchestrator/references/output-contracts.json?raw';
import partnerCartridgeSchemaJson from '../../../../skills/oasis-trip-orchestrator/references/partner-cartridge-schema.json?raw';
import traitDnaSchemaJson from '../../../../skills/oasis-trip-orchestrator/references/trait-dna-schema.json?raw';
import traitAccessibilityMd from '../../../../skills/oasis-trip-orchestrator/traits/accessibility-care-and-family.md?raw';
import traitBleisureMd from '../../../../skills/oasis-trip-orchestrator/traits/bleisure-and-corporate.md?raw';
import traitCrisisMd from '../../../../skills/oasis-trip-orchestrator/traits/hard-anchor-and-crisis-triage.md?raw';
import traitGroupMediationMd from '../../../../skills/oasis-trip-orchestrator/traits/multi-origin-group-mediation.md?raw';
import traitPetsCargoMd from '../../../../skills/oasis-trip-orchestrator/traits/pets-cargo-and-gear.md?raw';
import traitPointsLoyaltyMd from '../../../../skills/oasis-trip-orchestrator/traits/points-loyalty-effective-cost.md?raw';
import traitVacationOwnershipMd from '../../../../skills/oasis-trip-orchestrator/traits/vacation-ownership-timeshare.md?raw';

const RAW_SKILL_BUNDLE: Readonly<Record<string, string>> = {
  'SKILL.md': skillRootMd,
  'archetypes/archetype-framing.md': archetypeFramingMd,
  'bots/bot-personas.md': botPersonasMd,
  'kernels/freefall-flight.md': freefallFlightMd,
  'kernels/tier-x-untrusted-extractor.md': tierXKernelMd,
  'kernels/tier-y-spatial-steer.md': tierYKernelMd,
  'kernels/tier-z-orchestrator.md': tierZKernelMd,
  'partners/mvc-abound/cartridge.json': mvcCartridgeJson,
  'partners/mvc-abound/strategy.md': mvcStrategyMd,
  'partners/hgv-max/cartridge.json': hgvCartridgeJson,
  'partners/hgv-max/strategy.md': hgvStrategyMd,
  'partners/amex-fhr-chase-edit/cartridge.json': amexFhrCartridgeJson,
  'partners/amex-fhr-chase-edit/strategy.md': amexFhrStrategyMd,
  'partners/virtuoso-stars/cartridge.json': virtuosoCartridgeJson,
  'partners/virtuoso-stars/strategy.md': virtuosoStrategyMd,
  'partners/partner-overlay-spec.md': partnerOverlaySpecMd,
  'references/output-contracts.json': outputContractsJson,
  'references/partner-cartridge-schema.json': partnerCartridgeSchemaJson,
  'references/trait-dna-schema.json': traitDnaSchemaJson,
  'traits/accessibility-care-and-family.md': traitAccessibilityMd,
  'traits/bleisure-and-corporate.md': traitBleisureMd,
  'traits/hard-anchor-and-crisis-triage.md': traitCrisisMd,
  'traits/multi-origin-group-mediation.md': traitGroupMediationMd,
  'traits/pets-cargo-and-gear.md': traitPetsCargoMd,
  'traits/points-loyalty-effective-cost.md': traitPointsLoyaltyMd,
  'traits/vacation-ownership-timeshare.md': traitVacationOwnershipMd,
};

export const WEB_SKILL_FILES: readonly string[] = Object.keys(RAW_SKILL_BUNDLE);

export const WEB_SKILL_FILE_COUNT = WEB_SKILL_FILES.length;

/**
 * Pure browser-safe V2 skill loader backed by static Vite `?raw` imports (zero `node:fs`).
 */
export const webSkillFileLoader: SkillFileLoader = (relativePath: string): string | null => {
  const normalized = relativePath.trim().replace(/^\.?\//, '');
  return RAW_SKILL_BUNDLE[normalized] ?? null;
};
