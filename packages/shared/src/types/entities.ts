import type { AttentionContext, CardAttention } from '../intelligence/attentionTypes';
import type { TripConstitution } from './dna';
import type { BackstageOnly, EnclaveSanitizedPolicy } from './privacy';

export type Vertical =
  | 'resort'
  | 'hotel'
  | 'cruise'
  | 'private_jet'
  | 'airbnb_cabin'
  | 'experience';

export type InventoryRing = 1 | 2 | 3;

export type AxisKey =
  | 'price'
  | 'effectiveCost'
  | 'rating'
  | 'durationHours'
  | 'avgTempF'
  | 'distanceToCenterMi'
  | 'pointEfficiency'
  | 'perkValue'
  | 'salienceRank'
  | 'wifiMbps'
  | 'liveChronology'
  | 'liveGpsTransitMin'
  | 'nextEventHours'
  | 'clientServiceTier'
  | 'disruptionRiskScore';

export type AxisModeGroup = 'planning' | 'on_trip' | 'mission_control';

export type SearchMode = 'reflow' | 'spotlight';
export type ViewMode = 'planning' | 'on_trip' | 'advisor_pro' | 'memories';
export type VillaLayoutType = 'Studio' | '1BR' | '2BR Lock-Off';

export type AboundTierId =
  | 'Owner'
  | 'Select'
  | 'Executive'
  | 'Presidential'
  | 'Chairmans_Club'
  | 'Reserve'
  | 'Pinnacle';

export interface DateFlexPoint {
  offsetDays: number;
  label: string;
  price: number;
  isWeekend: boolean;
}

export interface MiniMapPoi {
  name: string;
  kind: 'transit' | 'dining' | 'landmark';
  x: number;
  y: number;
}

export interface MiniMapAnchorData {
  lat: number;
  lng: number;
  anchorX: number;
  anchorY: number;
  centerLabel: string;
  walkMin: number;
  transitMin: number;
  driveMin: number;
  pois: MiniMapPoi[];
}

export interface TraitPhysicsSpec {
  wifiMbps: number;
  workspaceType: 'private_office' | 'ergonomic_desk' | 'dining_table' | 'lounge_only';
  stepFreeEntry: boolean;
  stepFreeDoorWidthIn: number;
  rollInShower: boolean;
  showerClearanceIn: number;
  elevatorWidthIn: number;
  cabinPetMaxLbs: number;
  cabinPetQuotaRemaining: number;
}

export interface FloorplanZone {
  id: string;
  label: string;
  category: 'sleeping' | 'living' | 'bath' | 'outdoor' | 'cabin' | 'deck' | 'galley';
  x: number;
  y: number;
  width: number;
  height: number;
  sqft: number;
  dimensions: string;
  accessibilityNote: string;
}

export interface FloorplanSvgSchema {
  schemaKind: 'floorplan' | 'seat_map' | 'deck_plan';
  title: string;
  viewBox: string;
  outlinePath: string;
  zones: FloorplanZone[];
}

export interface PanoramaHotspot {
  id: string;
  label: string;
  detail: string;
  verifiedSpec: string;
  xPct: number;
  yPct: number;
}

export interface VillaUnitPointSchedule {
  sunThuPts: number;
  friSatPts: number;
  sqft: number;
  maxGuests: number;
}

export interface AboundVillaSpec {
  villaLayouts: VillaLayoutType[];
  sunThuPtsPerNight: number;
  friSatPtsPerNight: number;
  unitSchedules: Record<VillaLayoutType, VillaUnitPointSchedule>;
  marginalTaxPerNight: number;
  cashRackRateFriSat: number;
  nearbyBonvoyHotelName: string;
  nearbyBonvoyPtsPerNight: number;
  homeResortBrand: 'MVC' | 'Westin' | 'Sheraton' | 'Ritz-Carlton Club';
}

export interface BonvoyBridgeSpec {
  pointsPerNight: number;
  fifthNightFreeEligible: boolean;
  eliteBreakfastIncluded: boolean;
  elitePerks: string[];
  brand: string;
}

export interface AdvisorFinancials {
  commissionPercent: number;
  grossClientRate: number;
  netRate: number;
  agencyMarkup: number;
  hostSplitPercent: number;
  gdsBookingClass: string;
  consortiumProgram: string;
  clientConsortiumPerks: string[];
  internalSupplierNotes: string;
}

export interface LiveInventoryTier {
  id: string;
  name: string;
  priceDelta: number;
  perks: string[];
  remaining: number;
}

export interface MosaicItem {
  id: string;
  title: string;
  vertical: Vertical;
  ring: InventoryRing;
  location: string;
  region: string;
  price: number;
  effectiveCost: number;
  mandatoryLocalFee: number;
  rating: number;
  durationHours: number;
  avgTempF: number;
  distanceToCenterMi: number;
  basePriority: number;
  goalTags: string[];
  perkBadges: string[];
  summary: string;
  imageUrl: string;
  galleryUrls: string[];
  panoramaUrl: string;
  fallbackGradient: string;
  isHero?: boolean;
  dateFlexCurve: DateFlexPoint[];
  miniMap: MiniMapAnchorData;
  traitPhysics: TraitPhysicsSpec;
  floorplan: FloorplanSvgSchema;
  hotspots: PanoramaHotspot[];
  aboundVilla?: AboundVillaSpec;
  bonvoyBridge?: BonvoyBridgeSpec;
  advisorBackstage?: BackstageOnly<AdvisorFinancials>;
  specs: {
    maxGuests: number;
    bedrooms: number;
    sqft: number;
    vesselOrAircraft?: string;
    directFlight: boolean;
    refundable: boolean;
    style: string;
    conciergeName: string;
    conciergePhone: string;
    qrPassCode: string;
    localTaxiAddress: string;
    tiers: LiveInventoryTier[];
  };
}

export interface TripSegment {
  id: string;
  tripId: string;
  itemId: string;
  title: string;
  vertical: Vertical;
  ring: InventoryRing;
  location: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  price: number;
  effectiveCost: number;
  selectedTierName: string;
  selectedVillaLayout?: VillaLayoutType;
  refundable: boolean;
  pinnedAt: number;
}

export interface CameraState {
  x: number;
  y: number;
  scale: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export type SalienceDimensionKey =
  | 'effectiveCost'
  | 'rating'
  | 'durationHours'
  | 'avgTempF'
  | 'distanceToCenterMi'
  | 'perkValue'
  | 'pointEfficiency'
  | 'wifiMbps'
  | 'refundability'
  | 'groupConsensus';

export type PortfolioRole = 'core_fit' | 'pareto_contrast' | 'opportunity_probe';

export type MicroWidgetId =
  | 'AttributionSteeringBar'
  | 'ScrubbablePhotoStrip'
  | 'DateFlexSparkline'
  | 'MvcSplitStayPill'
  | 'DualValuationLedger'
  | 'TraitPhysicsRow'
  | 'MiniNeighborhoodMap'
  | 'OnTripQrPass'
  | 'LocalLanguageTaxiCard'
  | 'MultilingualAllergyCard'
  | 'MvcVillaUtilityNote';

export interface AttributionChip {
  key: string;
  label: string;
  dimension: SalienceDimensionKey;
  weightShare: number;
}

export interface SaliencePolicyPayload {
  version: number;
  requiredBitmask: number;
  numericCeilings: {
    maxPrice?: number;
    maxEffectiveCost?: number;
    minGuests?: number;
    minWifiMbps?: number;
    vetoedItemIds: string[];
  };
  featureWeights: Record<SalienceDimensionKey, number>;
  widgetSalience: Record<MicroWidgetId, number>;
  portfolioQuotas: {
    coreFitRatio: number;
    paretoContrastRatio: number;
    opportunityProbeRatio: number;
  };
  /** Optional Travel Advisor Curated Library boost (`1.15` to `1.60`) applied to `CURATED_PREFERRED` tiles. */
  agencyCuratedBoost?: number;
}

export interface SearchFilters {
  query: string;
  verticals: Vertical[];
  rings: InventoryRing[];
  maxPrice: number | null;
  onlyStepFree: boolean;
  onlyCabinPetOk: boolean;
  onlyFastWifi: boolean;
  onlyRefundable: boolean;
}

export interface LayoutRect {
  id: string;
  tileX: number;
  tileY: number;
  microCol: number;
  microRow: number;
  x: number;
  y: number;
  width: number;
  height: number;
  cellX: number;
  cellY: number;
  cellWidth: number;
  cellHeight: number;
  priorityScore: number;
  attributions: AttributionChip[];
  portfolioRole: PortfolioRole;
  isFeasible: boolean;
  rank: number;
  matchesSearch: boolean;
  attention?: CardAttention;
}

export interface TileChunk {
  key: string;
  tileX: number;
  tileY: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
  microCols: number;
  microRows: number;
  items: LayoutRect[];
}

export interface AxisBreakpoint {
  index: number;
  pixelStart: number;
  pixelEnd: number;
  minValue: number;
  maxValue: number;
}

/** Mosaic view preset: more, smaller cards (survey) through fewer, larger, more even cards (focus). */
export type MosaicDensity = 'survey' | 'balanced' | 'focus';

export interface TreemapWorkerRequest {
  requestId: number;
  items: readonly MosaicItem[];
  xAxis: AxisKey;
  yAxis: AxisKey;
  effectiveCostMode: boolean;
  searchMode: SearchMode;
  filters?: Partial<SearchFilters>;
  eliminatedIds?: readonly string[];
  constitution?: TripConstitution;
  saliencePolicy?: EnclaveSanitizedPolicy;
  tileWidth?: number;
  tileHeight?: number;
  gutter?: number;
  maxHaloItems?: number;
  density?: MosaicDensity;
  curatedPreferredIds?: readonly string[];
  attention?: AttentionContext;
}

export interface TreemapLayoutResult {
  requestId: number;
  tiles: TileChunk[];
  rectsById: Record<string, LayoutRect>;
  worldWidth: number;
  worldHeight: number;
  cols: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
  gutter: number;
  xBreakpoints: AxisBreakpoint[];
  yBreakpoints: AxisBreakpoint[];
  resolvedXAxis?: AxisKey;
  yAxis?: AxisKey;
  totalItems: number;
  matchedCount: number;
  leadItemId?: string | null;
  columnarEvalMs: number;
  layoutMs: number;
}
