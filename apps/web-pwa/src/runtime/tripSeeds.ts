import {
  CATALOG_ITEMS,
  createDefaultTripDnaV2,
  type PartnerOverlayConfig,
  type RoomRole,
  type TripDnaV2,
  type TripSegment,
  type UserArchetypeId,
} from '@oasis/shared';

export interface UserAccount {
  id: string;
  name: string;
  avatar: string;
  avatarColor: string;
  archetype: UserArchetypeId;
  role: RoomRole;
  loyaltyAndOverlays: PartnerOverlayConfig[];
}

export interface StarterTripSeed {
  tripId: string;
  title: string;
  destination: string;
  dates: string;
  queryFilter: string;
  tripDna: TripDnaV2;
  initialSegments: TripSegment[];
}

const DEFAULT_MVC_OVERLAY: PartnerOverlayConfig = {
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
};

export const DEMO_USER_ACCOUNTS: readonly UserAccount[] = [
  {
    id: 'user-maya',
    name: 'Maya Lin',
    avatar: 'ML',
    avatarColor: '#F59E0B',
    archetype: 'vo_ts_vc_member',
    role: 'Organizer',
    loyaltyAndOverlays: [DEFAULT_MVC_OVERLAY],
  },
  {
    id: 'user-elena',
    name: 'Elena Vance',
    avatar: 'EV',
    avatarColor: '#A78BFA',
    archetype: 'travel_agent',
    role: 'Organizer',
    loyaltyAndOverlays: [DEFAULT_MVC_OVERLAY],
  },
  {
    id: 'user-alex',
    name: 'Alex Rivera',
    avatar: 'AR',
    avatarColor: '#38BDF8',
    archetype: 'solo_in_group',
    role: 'Editor',
    loyaltyAndOverlays: [],
  },
  {
    id: 'user-jordan',
    name: 'Jordan Patel',
    avatar: 'JP',
    avatarColor: '#34D399',
    archetype: 'travel_coordinator',
    role: 'Organizer',
    loyaltyAndOverlays: [],
  },
];

function makeStarterSegment(tripId: string, itemId: string, checkIn: string, checkOut: string): TripSegment {
  const item = CATALOG_ITEMS.find((i) => i.id === itemId) ?? CATALOG_ITEMS[0];
  return {
    id: `seg-seed-${tripId}-${item.id}`,
    tripId,
    itemId: item.id,
    title: item.title,
    vertical: item.vertical,
    ring: item.ring,
    location: item.location,
    checkIn,
    checkOut,
    guests: Math.min(4, item.specs.maxGuests),
    price: item.price,
    effectiveCost: item.effectiveCost,
    selectedTierName: item.specs.tiers[0]?.name ?? 'Standard Rate',
    selectedVillaLayout: item.aboundVilla ? '1BR' : undefined,
    refundable: item.specs.refundable,
    pinnedAt: 1766000000000,
  };
}

/**
 * Seeds 2 distinct starter trips per demo user:
 *  1. "Maui Villa & Island Hop"
 *  2. "Tokyo Bleisure Sprint"
 */
export function buildStarterTripsForUser(user: UserAccount): StarterTripSeed[] {
  const mauiTripId = `trip-${user.id}-maui`;
  const tokyoTripId = `trip-${user.id}-tokyo`;

  return [
    {
      tripId: mauiTripId,
      title: 'Maui Villa & Island Hop',
      destination: 'Maui, Hawaii',
      dates: 'Jul 12 – Jul 19, 2027',
      queryFilter: '',
      tripDna: createDefaultTripDnaV2({
        userArchetype: user.archetype,
        velocityMode: 'campaign',
        scarcityAnchor: 'club_or_villa_window',
        originAirports: ['ORD', 'LAX', 'JFK'],
        activeTraits: ['vacation_ownership', 'points_loyalty', 'group_mediation'],
        subTriggers: ['club_points_active', 'lock_off_unit_available', 'elite_status_perks'],
        partnerOverlays: user.loyaltyAndOverlays,
        tripConstitution: { goals: ['Anniversary', 'Wellness & Spa', 'Culinary'], pace: 0.38 },
      }),
      initialSegments: [
        makeStarterSegment(mauiTripId, 'mvc-maui-ocean-club', '2027-07-12', '2027-07-17'),
      ],
    },
    {
      tripId: tokyoTripId,
      title: 'Tokyo Bleisure Sprint',
      destination: 'Tokyo & Kyoto, Japan',
      dates: 'Oct 4 – Oct 10, 2027',
      queryFilter: '',
      tripDna: createDefaultTripDnaV2({
        userArchetype: user.archetype,
        velocityMode: 'express',
        scarcityAnchor: 'hard_event_or_permit',
        originAirports: ['SFO', 'ORD'],
        activeTraits: ['bleisure_corporate', 'points_loyalty'],
        subTriggers: ['remote_work_calls', 'home_timezone_overlap', 'split_folio_bleisure'],
        partnerOverlays: user.loyaltyAndOverlays,
        tripConstitution: { goals: ['Client Hosting', 'Culinary', 'Adventure'], pace: 0.72 },
      }),
      initialSegments: [
        makeStarterSegment(tokyoTripId, 'hero-manhattan-grand-penthouse', '2027-10-04', '2027-10-08'),
      ],
    },
  ];
}
