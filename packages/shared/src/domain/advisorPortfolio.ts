import type { MosaicItem, SubTriggerId, TraitId } from '../types';

export type PortfolioServiceTier =
  | 'UHNW_Retainer'
  | 'Virtuoso_VIP'
  | 'MVC_Chairman'
  | 'Corporate_Keynote'
  | 'Preferred';

export interface PortfolioRecoveryOption {
  title: string;
  summary: string;
  fareDeltaUsd: number;
}

export interface PortfolioClientTrip {
  clientTripId: string;
  clientName: string;
  householdLabel: string;
  serviceTier: PortfolioServiceTier;
  destination: string;
  activeTraits: TraitId[];
  subTriggers: SubTriggerId[];
  nextEventTitle: string;
  nextEventHoursFromNow: number;
  riskScore: number;
  urgencyWeight: number;
  activeDisruption: string | null;
  recoveryOptionA: PortfolioRecoveryOption;
  recoveryOptionB: PortfolioRecoveryOption;
  status: 'nominal' | 'watch' | 'disrupted_staged' | 'resolved';
}

export interface MissionControlTileRect {
  clientTripId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  normalizedX: number;
  normalizedY: number;
  urgencyArea: number;
}

const SERVICE_TIER_PRIORITY: Record<PortfolioServiceTier, number> = {
  UHNW_Retainer: 1.0,
  Corporate_Keynote: 0.85,
  MVC_Chairman: 0.72,
  Virtuoso_VIP: 0.58,
  Preferred: 0.35,
};

type SeedRow = readonly [
  clientTripId: string, clientName: string, householdLabel: string, serviceTier: PortfolioServiceTier,
  destination: string, activeTraits: TraitId[], subTriggers: SubTriggerId[], nextEventTitle: string,
  nextEventHoursFromNow: number, riskScore: number, urgencyWeight: number,
  status: PortfolioClientTrip['status'], optA: PortfolioRecoveryOption, optB: PortfolioRecoveryOption,
];

const SEED_ROWS: readonly SeedRow[] = [
  ['trip-chen-maui-mvc', 'Chen Multi-Gen Family', 'Chen Multi-Gen Family — Maui MVC 2BR Villa', 'MVC_Chairman', "Ka'anapali, Maui",
    ['vacation_ownership', 'group_mediation', 'accessibility_care_family'], ['club_points_active', 'lock_off_unit_available', 'frail_senior_support'],
    'Molokini Private Charter & MVC 2BR Lock-Off Check-In', 6, 44, 0.62, 'watch',
    { title: 'Shift Charter to Sheltered West Maui Leeward Cove', summary: 'Retains private crew with step-free pier boarding and sheltered bay mooring.', fareDeltaUsd: 165 },
    { title: 'Indoor Wailea Chef Table + Spa Cabana Pivot', summary: 'Zero-fee swap into accessible oceanfront culinary studio and hydrotherapy suite.', fareDeltaUsd: 0 }],
  ['trip-vance-london-keynote', 'Vance Corporate Keynote', 'Vance Corporate Keynote — London Bleisure', 'Corporate_Keynote', 'London, UK',
    ['bleisure_corporate', 'hard_anchor_crisis'], ['wedding_or_keynote_anchor', 'split_folio_bleisure', 'ea_delegated'],
    'LHR T5 Arrival & Mayfair Keynote Tech Rehearsal', 3, 52, 0.72, 'watch',
    { title: 'Rebook BA Concorde Room Standby + Direct Heli-Transfer', summary: 'Preserves 14:00 Mayfair stage check with UK261 statutory claim auto-staged.', fareDeltaUsd: 420 },
    { title: 'Switch to Early LGW Arrival + Express Black-Car Corridor', summary: 'Bypasses LHR ground stop via Gatwick FBO corridor at $0 fare difference.', fareDeltaUsd: 0 }],
  ['trip-rivera-amalfi-charter', 'Rivera Honeymoon', 'Rivera Honeymoon — Amalfi Charter', 'UHNW_Retainer', 'Amalfi Coast, Italy',
    ['points_loyalty'], ['elite_status_perks', 'surprise_element'],
    'Belmond Caruso Cliffside Suite & Riva Boat Boarding', 11, 28, 0.56, 'nominal',
    { title: 'Hold Private Riva Charter for Sunset Window', summary: 'Shifts coastal cruise 3 hours later with sommelier aperitivo onboard.', fareDeltaUsd: 180 },
    { title: 'Ravello Villa Cimbrone Private Garden Tasting', summary: 'Swaps marine slot for exclusive cliffside vineyard pairing at no delta.', fareDeltaUsd: 0 }],
  ['trip-patel-parkcity-ski', 'Patel Ski Group', 'Patel Ski Group — Park City Villas + Gear', 'Virtuoso_VIP', 'Park City, Utah',
    ['pets_cargo_gear', 'group_mediation', 'vacation_ownership'], ['oversized_sports_gear', 'villa_bedroom_equity', 'multi_origin_airports'],
    'SLC Gear Van Transfer & Summit Watch Villa Check-In', 9, 46, 0.64, 'watch',
    { title: 'Dispatch Chains-Equipped 4x4 Sprinter via Provo Canyon', summary: 'Reroutes 8 ski bags around Parleys Pass closure with ski-valet hold.', fareDeltaUsd: 240 },
    { title: 'Stage Overnight SLC Airport Luxury Suite + Dawn Transfer', summary: 'Holds first-tracks lift passes for Day 2 with complimentary gear storage.', fareDeltaUsd: 0 }],
  ['trip-okafor-alaska-rail', 'Okafor Accessible Alaska', 'Okafor Accessible Alaskan Cruise-to-Rail', 'Virtuoso_VIP', 'Juneau & Denali, Alaska',
    ['accessibility_care_family', 'hard_anchor_crisis'], ['powered_mobility_aid', 'cruise_embarkation_anchor', 'chronic_fatigue_pacing'],
    'Seward Dome Rail Lift Boarding & Ship Embarkation', 5, 55, 0.74, 'watch',
    { title: 'Charter ADA Hydraulic-Lift Coach Direct to Seward Pier', summary: 'Guarantees 90-minute embarkation buffer for powered wheelchair battery kit.', fareDeltaUsd: 290 },
    { title: 'Priority Port Authority Escort + Late Gangway Hold', summary: 'Coordinates cruise purser waiver and seated lounge rest at zero delta.', fareDeltaUsd: 0 }],
  ['trip-nakamura-kyoto-ryokan', 'Nakamura Anniversary', 'Nakamura Anniversary — Kyoto Ryokan & Kaiseki', 'UHNW_Retainer', 'Kyoto, Japan',
    ['points_loyalty'], ['elite_status_perks', 'severe_food_allergy'],
    'Aman Kyoto Private Onsen & Certified Allergen Kaiseki', 18, 22, 0.48, 'nominal',
    { title: 'Shift Shinkansen Green Car Seat Assignment', summary: 'Preserves Kyoto station greeter and private kaiseki seating.', fareDeltaUsd: 95 },
    { title: 'In-Pavilion Tea Master & Allergen-Verified Bento', summary: 'Zero-fee private dining pivot inside Aman forest pavilion.', fareDeltaUsd: 0 }],
  ['trip-mercer-turks-jet', 'Mercer Family Charter', 'Mercer Family — Turks & Caicos Private Jet Villa', 'UHNW_Retainer', 'Providenciales, TCI',
    ['pets_cargo_gear'], ['in_cabin_pet', 'island_or_intl_pet_quarantine'],
    'PLS FBO Customs & Amanyara Ocean Pavilion Arrival', 24, 31, 0.54, 'nominal',
    { title: 'Expedite FBO Vet Clearance & Direct Tarmac SUV', summary: 'Keeps cabin-pet health dossier cleared within 15 minutes of wheels down.', fareDeltaUsd: 185 },
    { title: 'Shift Arrival Slot + Complimentary FBO Pet Lounge', summary: 'Avoids peak ramp congestion with zero charter surcharge.', fareDeltaUsd: 0 }],
  ['trip-alvarez-scottsdale-mvc', 'Alvarez Golf Quartet', 'Alvarez Quartet — Scottsdale Westin Kierland Split-Stay', 'MVC_Chairman', 'Scottsdale, Arizona',
    ['vacation_ownership', 'points_loyalty'], ['holding_account_points', 'banking_cliff_imminent', 'hotel_points_fna'],
    'Kierland Villa Check-In & Championship Tee Time', 29, 24, 0.42, 'nominal',
    { title: 'Upgrade to Morning Twilight Tee & Club Storage', summary: 'Locks cooler tee slot and keeps Sun-Thu MVC points intact.', fareDeltaUsd: 110 },
    { title: 'Swap to Troon North Partner Reciprocal Slot', summary: 'Zero-fee reciprocal golf window with Bonvoy breakfast credit.', fareDeltaUsd: 0 }],
  ['trip-haddad-zurich-roadshow', 'Haddad Biotech Roadshow', 'Haddad Biotech — Zurich & Basel Investor Series', 'Corporate_Keynote', 'Zurich, Switzerland',
    ['bleisure_corporate'], ['client_meeting_anchor', 'remote_work_calls', 'corporate_policy_cap'],
    'Baur au Lac Boardroom Briefing & Basel SBB Transfer', 34, 30, 0.46, 'nominal',
    { title: 'Book Private Chauffeur Zurich-Basel Corridor', summary: 'Guarantees quiet call cabin during rail maintenance window.', fareDeltaUsd: 210 },
    { title: 'Reserve First-Class SBB Quiet Coach + Lounge Pass', summary: 'Compliant with corporate cap at zero incremental fare.', fareDeltaUsd: 0 }],
  ['trip-sorensen-zermatt-alps', 'Sorensen Alpine Family', 'Sorensen Family — Zermatt Glacier Express', 'Virtuoso_VIP', 'Zermatt, Switzerland',
    ['accessibility_care_family'], ['sensory_calm_routing', 'infant_car_seat_or_nap'],
    'Excellence Class Panorama Rail & Mont Cervin Arrival', 41, 26, 0.40, 'nominal',
    { title: 'Private Electro-Taxi & Early Quiet Suite Access', summary: 'Protects midday nap window with pre-warmed crib setup.', fareDeltaUsd: 120 },
    { title: 'Lounge Playroom Hold + Flexible Dining Voucher', summary: 'Zero-fee Virtuoso VIP family arrival cushion.', fareDeltaUsd: 0 }],
  ['trip-kessler-paris-art', 'Kessler Art Collectors', 'Kessler Collectors — Paris Private Salon Week', 'UHNW_Retainer', 'Paris, France',
    ['points_loyalty'], ['transferable_bank_points', 'elite_status_perks'],
    'Le Bristol Suite Check-In & Private Louvre Curator Tour', 47, 20, 0.44, 'nominal',
    { title: 'Add VIP CDG Tarmac Meet-and-Assist', summary: 'Cuts customs transit to 12 minutes ahead of gallery opening.', fareDeltaUsd: 310 },
    { title: 'Shift Private Curator Window to Evening Twilight', summary: 'Zero-delta museum timing shift with champagne reception.', fareDeltaUsd: 0 }],
  ['trip-delgado-cabo-wellness', 'Delgado Wellness Cohort', 'Delgado Cohort — Los Cabos Spa & Split-Pay', 'Preferred', 'Los Cabos, Mexico',
    ['group_mediation'], ['split_pay_escrow', 'divergent_pace_or_vibe', 'asymmetric_budget_whisper'],
    'SJD Group Arrival Wave & Oceanfront Villa Welcome', 53, 25, 0.34, 'nominal',
    { title: 'Add Staggered Second Suburban Transfer', summary: 'Prevents early arrivals from waiting 90 minutes at SJD.', fareDeltaUsd: 140 },
    { title: 'Complimentary Arrival Lounge & Tequila Tasting Hold', summary: 'Zero-fee hospitality hold while late flight converges.', fareDeltaUsd: 0 }],
  ['trip-bennett-borabora-stregis', 'Bennett Milestone Stay', 'Bennett Milestone — Bora Bora Overwater Villa', 'Virtuoso_VIP', 'Bora Bora, French Polynesia',
    ['points_loyalty'], ['hotel_points_fna', 'statement_credits_expiring'],
    'PPT Inter-Island Hop & St. Regis Lagoon Boat Transfer', 61, 27, 0.38, 'nominal',
    { title: 'Protect Same-Day Air Tahiti Priority Rebook', summary: 'Holds afternoon lagoon launch and overwater dinner table.', fareDeltaUsd: 195 },
    { title: 'STARS Day-Use Suite at Tahiti Pearl + Morning Boat', summary: 'Zero-fee overnight cushion with complimentary breakfast.', fareDeltaUsd: 0 }],
  ['trip-lin-reykjavik-aurora', 'Lin Documentary Crew', 'Lin Crew — Reykjavik Aurora & Cinema Gear', 'Preferred', 'Reykjavik, Iceland',
    ['pets_cargo_gear', 'bleisure_corporate'], ['commercial_film_carnet', 'home_timezone_overlap'],
    'KEF ATA Carnet Customs & Retreat Lagoon Basecamp', 68, 32, 0.36, 'nominal',
    { title: 'Pre-Stage Dedicated Customs Broker at KEF Cargo', summary: 'Expedites cinema lenses and drone batteries for dawn shoot.', fareDeltaUsd: 260 },
    { title: 'Shift Location Scout to Golden Hour + Hotel Fiber Room', summary: 'Zero-fee schedule reorder with verified 500 Mbps upload line.', fareDeltaUsd: 0 }],
];

export function createSeededAdvisorPortfolio(): PortfolioClientTrip[] {
  return SEED_ROWS.map((r) => ({
    clientTripId: r[0], clientName: r[1], householdLabel: r[2], serviceTier: r[3], destination: r[4],
    activeTraits: [...r[5]], subTriggers: [...r[6]], nextEventTitle: r[7], nextEventHoursFromNow: r[8],
    riskScore: r[9], urgencyWeight: r[10], activeDisruption: null, status: r[11],
    recoveryOptionA: { ...r[12] }, recoveryOptionB: { ...r[13] },
  }));
}

function overlaps(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }, gap: number): boolean {
  return !(a.x + a.width + gap <= b.x || b.x + b.width + gap <= a.x || a.y + a.height + gap <= b.y || b.y + b.height + gap <= a.y);
}

/**
 * Computes non-overlapping Mission Control mosaic tiles across:
 * X = Next Event Timestamp (0 -> 72h), Y = Service Tier / Risk Score, Area = Duty-of-Care Urgency.
 */
export function computeMissionControlMosaicLayout(
  clients: readonly PortfolioClientTrip[],
  worldWidth = 1440,
  worldHeight = 860,
): MissionControlTileRect[] {
  if (clients.length === 0) return [];
  const pad = 16;
  const gap = 8;
  const usableW = Math.max(240, worldWidth - pad * 2);
  const usableH = Math.max(200, worldHeight - pad * 2);

  const rawDims = clients.map((c) => {
    const u = Math.max(0.15, Math.min(1, c.urgencyWeight));
    const boost = c.status === 'disrupted_staged' ? 1.15 : 1.0;
    const width = Math.round((156 + u * 116) * boost);
    const height = Math.round((92 + u * 64) * boost);
    const nx = Math.max(0, Math.min(1, c.nextEventHoursFromNow / 72));
    const ny = Math.max(0, Math.min(1, (SERVICE_TIER_PRIORITY[c.serviceTier] ?? 0.5) * 0.45 + (c.riskScore / 100) * 0.55));
    return { client: c, width, height, nx, ny };
  });

  const totalArea = rawDims.reduce((s, d) => s + (d.width + gap) * (d.height + gap), 0);
  const scale = totalArea > usableW * usableH * 0.52 ? Math.sqrt((usableW * usableH * 0.52) / totalArea) : 1;
  const ordered = rawDims
    .map((d) => ({ ...d, width: Math.max(48, Math.round(d.width * scale)), height: Math.max(36, Math.round(d.height * scale)) }))
    .sort((a, b) => b.client.urgencyWeight - a.client.urgencyWeight || a.client.nextEventHoursFromNow - b.client.nextEventHoursFromNow);

  const placed: MissionControlTileRect[] = [];
  for (const item of ordered) {
    const maxX = Math.max(pad, worldWidth - pad - item.width);
    const maxY = Math.max(pad, worldHeight - pad - item.height);
    const desiredX = Math.round(pad + item.nx * (maxX - pad));
    const desiredY = Math.round(pad + (1 - item.ny) * (maxY - pad));
    let chosenX = desiredX;
    let chosenY = desiredY;
    let found = !placed.some((p) => overlaps({ x: chosenX, y: chosenY, width: item.width, height: item.height }, p, gap));

    if (!found) {
      let bestDist = Infinity;
      const stepX = Math.max(18, Math.round(item.width * 0.28));
      const stepY = Math.max(16, Math.round(item.height * 0.28));
      for (let cy = pad; cy <= maxY; cy += stepY) {
        for (let cx = pad; cx <= maxX; cx += stepX) {
          if (placed.some((p) => overlaps({ x: cx, y: cy, width: item.width, height: item.height }, p, gap))) continue;
          const dist = Math.hypot(cx - desiredX, cy - desiredY);
          if (dist < bestDist) { bestDist = dist; chosenX = cx; chosenY = cy; found = true; }
        }
      }
    }

    if (!found) {
      const cols = Math.max(1, Math.ceil(Math.sqrt(ordered.length * (worldWidth / worldHeight))));
      const rows = Math.max(1, Math.ceil(ordered.length / cols));
      const cellW = Math.floor((usableW - gap * (cols - 1)) / cols);
      const cellH = Math.floor((usableH - gap * (rows - 1)) / rows);
      return ordered.map((it, idx) => {
        const w = Math.min(it.width, cellW);
        const h = Math.min(it.height, cellH);
        return {
          clientTripId: it.client.clientTripId, x: pad + (idx % cols) * (cellW + gap),
          y: pad + Math.floor(idx / cols) * (cellH + gap), width: w, height: h,
          normalizedX: it.nx, normalizedY: it.ny, urgencyArea: w * h,
        };
      });
    }

    placed.push({
      clientTripId: item.client.clientTripId, x: chosenX, y: chosenY, width: item.width, height: item.height,
      normalizedX: item.nx, normalizedY: item.ny, urgencyArea: item.width * item.height,
    });
  }
  return placed;
}

const IROPS_WAVE_PATCHES: Record<string, { disruption: string; riskScore: number; urgencyWeight: number }> = {
  'trip-vance-london-keynote': { disruption: 'Vance London LHR Ground Stop — 175m ATC fog delay threatening Mayfair keynote rehearsal', riskScore: 96, urgencyWeight: 0.98 },
  'trip-chen-maui-mvc': { disruption: 'Chen Maui Kona Squall — Coastal wind advisory cancelling Molokini boat charter', riskScore: 89, urgencyWeight: 0.91 },
  'trip-okafor-alaska-rail': { disruption: 'Okafor Alaskan Rail Transfer Delay — Dome rail lift delay risking accessible cruise embarkation', riskScore: 93, urgencyWeight: 0.95 },
  'trip-patel-parkcity-ski': { disruption: 'Patel Park City Pass Closure — I-80 Parleys Canyon blizzard closure halting SLC gear van', riskScore: 87, urgencyWeight: 0.88 },
};

export function simulatePortfolioIrregularOpsWave(clients: readonly PortfolioClientTrip[]): PortfolioClientTrip[] {
  return clients.map((client) => {
    const patch = IROPS_WAVE_PATCHES[client.clientTripId];
    return patch
      ? { ...client, activeDisruption: patch.disruption, riskScore: Math.max(client.riskScore, patch.riskScore), urgencyWeight: Math.max(client.urgencyWeight, patch.urgencyWeight), status: 'disrupted_staged' }
      : { ...client };
  });
}

export function portfolioRecoveryToVirtualItems(client: PortfolioClientTrip, fallbackBase: MosaicItem): [MosaicItem, MosaicItem] {
  const { advisorBackstage: _stripped, ...safeBase } = fallbackBase;
  const build = (slot: 'audible_a' | 'audible_b', opt: PortfolioRecoveryOption): MosaicItem => ({
    ...safeBase,
    id: `virtual-${client.clientTripId}-${slot}`,
    title: `${slot === 'audible_a' ? 'Audible A' : 'Audible B'} · ${opt.title}`,
    location: client.destination,
    price: Math.max(0, safeBase.price + opt.fareDeltaUsd),
    effectiveCost: Math.max(0, safeBase.effectiveCost + opt.fareDeltaUsd),
    summary: `${client.householdLabel}: ${opt.summary}`,
    perkBadges: [
      slot === 'audible_a' ? 'Continuity Track' : 'Goal-Aligned Pivot',
      client.serviceTier.replace('_', ' '),
      opt.fareDeltaUsd > 0 ? `+$${opt.fareDeltaUsd} Tier 3 Gate` : '$0 Fare Delta',
    ],
    specs: { ...safeBase.specs, refundable: opt.fareDeltaUsd === 0 },
  });
  return [build('audible_a', client.recoveryOptionA), build('audible_b', client.recoveryOptionB)];
}
