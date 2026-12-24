export const ALL_USER_ARCHETYPES = [
  'solo_traveler',
  'solo_in_group',
  'travel_agent',
  'travel_coordinator',
  'vo_ts_vc_member',
  'vo_ts_vc_company_member',
  'oasis_company_member',
] as const;

export type UserArchetypeId = (typeof ALL_USER_ARCHETYPES)[number];

export type VelocityMode = 'crisis_triage' | 'express' | 'campaign';

export type ScarcityAnchor =
  | 'club_or_villa_window'
  | 'award_flight_or_pet_quota'
  | 'hard_event_or_permit'
  | 'multi_origin_convergence'
  | 'standard_balanced';

export const ALL_TRAITS = [
  'vacation_ownership',
  'points_loyalty',
  'group_mediation',
  'bleisure_corporate',
  'accessibility_care_family',
  'pets_cargo_gear',
  'hard_anchor_crisis',
] as const;

export type TraitId = (typeof ALL_TRAITS)[number];

/**
 * All 44 canonical granular sub-triggers matching `references/trait-dna-schema.json`.
 */
export const ALL_SUB_TRIGGERS = [
  'club_points_active',
  'deeded_week_enrolled',
  'holding_account_points',
  'banking_cliff_imminent',
  'lock_off_unit_available',
  'exchange_ii_or_rci',
  'transferable_bank_points',
  'airline_miles',
  'hotel_points_fna',
  'elite_status_perks',
  'statement_credits_expiring',
  'multi_origin_airports',
  'asymmetric_budget_whisper',
  'divergent_pace_or_vibe',
  'villa_bedroom_equity',
  'surprise_element',
  'split_pay_escrow',
  'remote_work_calls',
  'home_timezone_overlap',
  'corporate_policy_cap',
  'split_folio_bleisure',
  'ea_delegated',
  'client_meeting_anchor',
  'powered_mobility_aid',
  'manual_wheelchair_or_step_free',
  'chronic_fatigue_pacing',
  'sensory_calm_routing',
  'severe_food_allergy',
  'pregnancy_travel',
  'infant_car_seat_or_nap',
  'frail_senior_support',
  'in_cabin_pet',
  'service_animal',
  'island_or_intl_pet_quarantine',
  'oversized_sports_gear',
  'fragile_instrument_cbbg',
  'commercial_film_carnet',
  'cruise_embarkation_anchor',
  'wedding_or_keynote_anchor',
  'medical_or_exam_anchor',
  'emergency_departure_24h',
  'active_flight_disruption',
  'severe_weather_washout',
  'venue_closure_or_pace_slip',
] as const;

export type SubTriggerId = (typeof ALL_SUB_TRIGGERS)[number];

export interface PointBuckets {
  holdingAccount?: number;
  bankedExpiring?: number;
  currentUseYear?: number;
  borrowableNextYear?: number;
  enrolledWeeksAvailable?: number;
  hotelLoyaltyPoints?: number;
}

export interface PartnerOverlayConfig {
  overlayId: `partner:${string}`;
  memberTier: string;
  linkedHotelTier?: string;
  useYearEnd?: string;
  developerQualifying?: boolean;
  pointBuckets?: PointBuckets;
  canvasScope: 'open_market_plus_member' | 'member_portfolio_only';
}

export interface TripConstitution {
  goals: string[];
  /** Normalized pace in [0, 1] (0 = slow restorative, 1 = packed) matching trait-dna-schema.json */
  pace: number;
}

export interface TripDnaV2 {
  schemaVersion: '2.0.0';
  userArchetype: UserArchetypeId;
  velocityMode: VelocityMode;
  scarcityAnchor: ScarcityAnchor;
  homeTimezone?: string;
  displayCurrency?: string;
  originAirports?: string[];
  activeTraits: TraitId[];
  subTriggers: SubTriggerId[];
  partnerOverlays?: PartnerOverlayConfig[];
  tripConstitution: TripConstitution;
}

export function createDefaultTripDnaV2(overrides?: Partial<TripDnaV2>): TripDnaV2 {
  return {
    schemaVersion: '2.0.0',
    userArchetype: 'vo_ts_vc_member',
    velocityMode: 'campaign',
    scarcityAnchor: 'club_or_villa_window',
    homeTimezone: 'America/Chicago',
    displayCurrency: 'USD',
    originAirports: ['ORD', 'LAX'],
    activeTraits: ['vacation_ownership', 'points_loyalty'],
    subTriggers: ['club_points_active', 'lock_off_unit_available', 'elite_status_perks'],
    partnerOverlays: [
      {
        overlayId: 'partner:mvc_abound',
        memberTier: 'Reserve',
        linkedHotelTier: 'Bonvoy_Titanium',
        useYearEnd: '2027-12-31',
        developerQualifying: true,
        pointBuckets: {
          holdingAccount: 1200,
          bankedExpiring: 3500,
          currentUseYear: 32000,
          borrowableNextYear: 10000,
          enrolledWeeksAvailable: 1,
          hotelLoyaltyPoints: 240000,
        },
        canvasScope: 'open_market_plus_member',
      },
    ],
    tripConstitution: {
      goals: ['Anniversary', 'Culinary', 'Wellness & Spa'],
      pace: 0.42,
    },
    ...overrides,
  };
}

export interface TierXExtractionResult {
  sourceKind:
    | 'dom_html'
    | 'social_url'
    | 'video_keyframes'
    | 'ai_chat_paste'
    | 'gds_pnr'
    | 'ics_calendar'
    | 'vendor_message';
  items: Array<{
    title: string;
    vertical:
      | 'resort'
      | 'hotel'
      | 'cruise'
      | 'private_jet'
      | 'airbnb_cabin'
      | 'experience'
      | 'flight'
      | 'dining';
    location: string;
    currency?: string;
    basePrice?: number | null;
    mandatoryLocalFee?: number | null;
    pnrLocator?: string | null;
    verifiedSpecs?: Record<string, unknown>;
  }>;
  confidence: number;
  hasConstraintConflict: boolean;
  injectionDetected: boolean;
  conflictSummary?: string | null;
}

/** A card the skill wants the person to see first. The mosaic turns it into place, size and one-tap actions. */
export interface MosaicPriority {
  /** `#3` (a card number from the HUD) or an item id. */
  ref: string;
  urgency: number;
  reason: string;
}

export interface TierYSpatialSteerResult {
  intentMode: 'spatial_steer' | 'ai_guide' | 'group_message' | 'compound_dag';
  velocityMode: VelocityMode;
  scarcityAnchor: string;
  activeTraits: string[];
  subTriggers: string[];
  filters?: Record<string, unknown>;
  spatialSteer?: {
    xAxis?: string;
    yAxis?: string;
    effectiveCostMode?: boolean;
    searchMode?: 'reflow' | 'spotlight';
    locationAnchorQuery?: string | null;
  };
  salienceNudges?: Record<string, number>;
  mosaicPriorities?: MosaicPriority[];
  needsFrontierEscalation: boolean;
  escalationReason?: string | null;
  shortReply?: string | null;
  confidence: number;
  hasConstraintConflict: boolean;
}

export interface TierZDecisionResult {
  decisionKind:
    | 'arbitrage_synthesis'
    | 'scenario_branch_compare'
    | 'group_mediation'
    | 'disruption_audibles'
    | 'supervised_autopilot';
  summary: string;
  recommendations?: Array<Record<string, unknown>>;
  mcpActions?: Array<Record<string, unknown>>;
  mosaicPriorities?: MosaicPriority[];
  stagedCommsDrafts?: Array<Record<string, unknown>>;
  tier3GateRequired: boolean;
  tier3Reason?: string | null;
  confidence: number;
  hasConstraintConflict: boolean;
}
