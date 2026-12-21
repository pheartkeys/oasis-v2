import type {
  AxisKey,
  MicroWidgetId,
  UserArchetypeId,
  VelocityMode,
} from '../types';
import type { CrdtDocScope, RoomRole } from '../crdt/crdtTypes';

export interface ArchetypePermissions {
  canViewAdvisorBackstage: boolean;
  canManageAgencyLedger: boolean;
  canBroadcastFollowMe: boolean;
  canAccessEnterpriseCohort: boolean;
  canAccessPlatformTelemetry: boolean;
  suppressCommissionTerminology: boolean;
}

export interface ArchetypeProfile {
  id: UserArchetypeId;
  label: string;
  shortBadge: string;
  description: string;
  defaultVelocityMode: VelocityMode;
  defaultXAxis: AxisKey;
  defaultYAxis: AxisKey;
  defaultEffectiveCostMode: boolean;
  defaultRoomRole: RoomRole;
  enclaveScopes: readonly CrdtDocScope[];
  permissions: ArchetypePermissions;
  knapsackBoosts: Partial<Record<MicroWidgetId, number>>;
}

/**
 * Canonical 7-Archetype Registry aligned with `skills/oasis-trip-orchestrator/archetypes/archetype-framing.md`.
 */
export const ARCHETYPE_REGISTRY: Record<UserArchetypeId, ArchetypeProfile> = {
  solo_traveler: {
    id: 'solo_traveler',
    label: 'Solo Traveler',
    shortBadge: 'Solo',
    description: 'Fast low-chrome personal taste precision, solo supplement clarity, and safe transit.',
    defaultVelocityMode: 'express',
    defaultXAxis: 'effectiveCost',
    defaultYAxis: 'rating',
    defaultEffectiveCostMode: true,
    defaultRoomRole: 'Organizer',
    enclaveScopes: ['public_room', 'local_enclave'],
    permissions: {
      canViewAdvisorBackstage: false,
      canManageAgencyLedger: false,
      canBroadcastFollowMe: false,
      canAccessEnterpriseCohort: false,
      canAccessPlatformTelemetry: false,
      suppressCommissionTerminology: true,
    },
    knapsackBoosts: {
      DualValuationLedger: 0.22,
      DateFlexSparkline: 0.18,
      MiniNeighborhoodMap: 0.16,
    },
  },
  solo_in_group: {
    id: 'solo_in_group',
    label: 'Solo in Group',
    shortBadge: 'Group Peer',
    description: 'Protects personal autonomy with My View vs. Group View contrast and private @oasis whispers.',
    defaultVelocityMode: 'campaign',
    defaultXAxis: 'effectiveCost',
    defaultYAxis: 'rating',
    defaultEffectiveCostMode: true,
    defaultRoomRole: 'Editor',
    enclaveScopes: ['public_room', 'pairwise_dm', 'local_enclave'],
    permissions: {
      canViewAdvisorBackstage: false,
      canManageAgencyLedger: false,
      canBroadcastFollowMe: false,
      canAccessEnterpriseCohort: false,
      canAccessPlatformTelemetry: false,
      suppressCommissionTerminology: true,
    },
    knapsackBoosts: {
      AttributionSteeringBar: 0.24,
      DualValuationLedger: 0.18,
      TraitPhysicsRow: 0.14,
    },
  },
  travel_agent: {
    id: 'travel_agent',
    label: 'Luxury Travel Advisor',
    shortBadge: 'Advisor Pro',
    description: 'Strict Frontstage/Backstage partitioning, curated consortium library, Closing Rooms, and Mission Control.',
    defaultVelocityMode: 'campaign',
    defaultXAxis: 'price',
    defaultYAxis: 'rating',
    defaultEffectiveCostMode: false,
    defaultRoomRole: 'Organizer',
    enclaveScopes: ['public_room', 'advisor_backstage', 'pairwise_dm', 'local_enclave'],
    permissions: {
      canViewAdvisorBackstage: true,
      canManageAgencyLedger: true,
      canBroadcastFollowMe: true,
      canAccessEnterpriseCohort: false,
      canAccessPlatformTelemetry: false,
      suppressCommissionTerminology: false,
    },
    knapsackBoosts: {
      DualValuationLedger: 0.28,
      ScrubbablePhotoStrip: 0.2,
      TraitPhysicsRow: 0.16,
    },
  },
  travel_coordinator: {
    id: 'travel_coordinator',
    label: 'Corporate / Event Coordinator',
    shortBadge: 'Coordinator',
    description: 'Multi-origin logistics (10–40 pax), per-diem policy compliance, arrival waves, and split-folio exports.',
    defaultVelocityMode: 'campaign',
    defaultXAxis: 'price',
    defaultYAxis: 'durationHours',
    defaultEffectiveCostMode: true,
    defaultRoomRole: 'Organizer',
    enclaveScopes: ['public_room', 'pairwise_dm', 'local_enclave'],
    permissions: {
      canViewAdvisorBackstage: false,
      canManageAgencyLedger: false,
      canBroadcastFollowMe: true,
      canAccessEnterpriseCohort: false,
      canAccessPlatformTelemetry: false,
      suppressCommissionTerminology: true,
    },
    knapsackBoosts: {
      TraitPhysicsRow: 0.28,
      DateFlexSparkline: 0.2,
      MiniNeighborhoodMap: 0.18,
    },
  },
  vo_ts_vc_member: {
    id: 'vo_ts_vc_member',
    label: 'VO / Vacation Club Member',
    shortBadge: 'Club Owner',
    description: 'Three-Ring inventory optimization: FIFO point burn, Sun–Thu villa points + weekend bridge arbitrage.',
    defaultVelocityMode: 'campaign',
    defaultXAxis: 'effectiveCost',
    defaultYAxis: 'rating',
    defaultEffectiveCostMode: true,
    defaultRoomRole: 'Organizer',
    enclaveScopes: ['public_room', 'pairwise_dm', 'local_enclave'],
    permissions: {
      canViewAdvisorBackstage: false,
      canManageAgencyLedger: false,
      canBroadcastFollowMe: false,
      canAccessEnterpriseCohort: false,
      canAccessPlatformTelemetry: false,
      suppressCommissionTerminology: true,
    },
    knapsackBoosts: {
      MvcSplitStayPill: 0.42,
      DualValuationLedger: 0.3,
      DateFlexSparkline: 0.16,
    },
  },
  vo_ts_vc_company_member: {
    id: 'vo_ts_vc_company_member',
    label: 'VO Enterprise Yield & Retention',
    shortBadge: 'VO Ops',
    description: 'Member cohort Banking/Holding cliffs, 61-day churn fill matching, and white-glove retention staging.',
    defaultVelocityMode: 'campaign',
    defaultXAxis: 'effectiveCost',
    defaultYAxis: 'rating',
    defaultEffectiveCostMode: true,
    defaultRoomRole: 'Organizer',
    enclaveScopes: ['public_room', 'pairwise_dm', 'local_enclave'],
    permissions: {
      canViewAdvisorBackstage: false,
      canManageAgencyLedger: false,
      canBroadcastFollowMe: true,
      canAccessEnterpriseCohort: true,
      canAccessPlatformTelemetry: false,
      suppressCommissionTerminology: true,
    },
    knapsackBoosts: {
      MvcSplitStayPill: 0.38,
      DateFlexSparkline: 0.24,
      DualValuationLedger: 0.22,
    },
  },
  oasis_company_member: {
    id: 'oasis_company_member',
    label: 'Oasis Platform & AI Fleet Ops',
    shortBadge: 'Fleet Ops',
    description: 'Full technical observability: Tier 0/X/Y/Z DAG traces, BYOS quota headroom, Scout savings, and schemas.',
    defaultVelocityMode: 'campaign',
    defaultXAxis: 'effectiveCost',
    defaultYAxis: 'durationHours',
    defaultEffectiveCostMode: true,
    defaultRoomRole: 'Organizer',
    enclaveScopes: ['public_room', 'pairwise_dm', 'local_enclave'],
    permissions: {
      canViewAdvisorBackstage: false,
      canManageAgencyLedger: false,
      canBroadcastFollowMe: true,
      canAccessEnterpriseCohort: false,
      canAccessPlatformTelemetry: true,
      suppressCommissionTerminology: true,
    },
    knapsackBoosts: {
      AttributionSteeringBar: 0.3,
      TraitPhysicsRow: 0.22,
      MiniNeighborhoodMap: 0.16,
    },
  },
};

export function getArchetypeProfile(id: UserArchetypeId): ArchetypeProfile {
  return ARCHETYPE_REGISTRY[id];
}

export function canArchetypeAccessDocScope(
  archetype: UserArchetypeId,
  role: RoomRole,
  scope: CrdtDocScope,
): boolean {
  if (scope === 'public_room' || scope === 'local_enclave' || scope === 'pairwise_dm') {
    return true;
  }
  if (scope === 'advisor_backstage') {
    const profile = ARCHETYPE_REGISTRY[archetype];
    return profile.permissions.canViewAdvisorBackstage && role === 'Organizer';
  }
  return false;
}
