import type { AxisKey, AxisModeGroup, MosaicItem, Vertical } from '../types';

export const ABOUND_MAINTENANCE_COST_PER_PT = 0.8148;

export const VERTICAL_LABELS: Record<Vertical, string> = {
  resort: 'Resort',
  hotel: 'Hotel',
  cruise: 'Cruise',
  private_jet: 'Private Jet',
  airbnb_cabin: 'Cabin',
  experience: 'Experience',
};

export interface AxisMetaEntry {
  key: AxisKey;
  label: string;
  shortLabel: string;
  unit: string;
  modeGroup: AxisModeGroup;
}

export const ALL_AXIS_KEYS: readonly AxisKey[] = [
  'price',
  'effectiveCost',
  'rating',
  'durationHours',
  'avgTempF',
  'distanceToCenterMi',
  'pointEfficiency',
  'perkValue',
  'salienceRank',
  'wifiMbps',
  'liveChronology',
  'liveGpsTransitMin',
  'nextEventHours',
  'clientServiceTier',
  'disruptionRiskScore',
];

export const AXIS_META: Record<AxisKey, AxisMetaEntry> = {
  price: { key: 'price', label: 'Price', shortLabel: 'Price', unit: '$', modeGroup: 'planning' },
  effectiveCost: { key: 'effectiveCost', label: 'Effective Cost', shortLabel: 'Net Cost', unit: '$', modeGroup: 'planning' },
  rating: { key: 'rating', label: 'Guest Rating', shortLabel: 'Rating', unit: '★', modeGroup: 'planning' },
  durationHours: { key: 'durationHours', label: 'Flight Time / Duration', shortLabel: 'Duration', unit: 'h', modeGroup: 'planning' },
  avgTempF: { key: 'avgTempF', label: 'Avg Temp', shortLabel: 'Avg Temp', unit: '°F', modeGroup: 'planning' },
  distanceToCenterMi: { key: 'distanceToCenterMi', label: 'Distance to Center', shortLabel: 'Distance', unit: 'mi', modeGroup: 'planning' },
  pointEfficiency: { key: 'pointEfficiency', label: 'Point Efficiency', shortLabel: 'Pt Value', unit: '¢/pt', modeGroup: 'planning' },
  perkValue: { key: 'perkValue', label: 'Member Perk Value', shortLabel: 'Perks $', unit: '$', modeGroup: 'planning' },
  salienceRank: { key: 'salienceRank', label: 'Salience Match Score', shortLabel: 'Salience', unit: 'pts', modeGroup: 'planning' },
  wifiMbps: { key: 'wifiMbps', label: 'Wi-Fi Speed', shortLabel: 'Wi-Fi', unit: 'Mbps', modeGroup: 'planning' },
  liveChronology: { key: 'liveChronology', label: 'Live Chronology', shortLabel: 'Chronology', unit: 'h', modeGroup: 'on_trip' },
  liveGpsTransitMin: { key: 'liveGpsTransitMin', label: 'Live GPS Transit', shortLabel: 'GPS Min', unit: 'm', modeGroup: 'on_trip' },
  nextEventHours: { key: 'nextEventHours', label: 'Next Event / Departure', shortLabel: 'Next Event', unit: 'h', modeGroup: 'mission_control' },
  clientServiceTier: { key: 'clientServiceTier', label: 'Client Service Tier', shortLabel: 'VIP Tier', unit: 'tier', modeGroup: 'mission_control' },
  disruptionRiskScore: { key: 'disruptionRiskScore', label: 'Disruption Risk Score', shortLabel: 'Risk', unit: '%', modeGroup: 'mission_control' },
};

export interface AxisModeGroupSpec {
  id: AxisModeGroup;
  label: string;
  keys: readonly AxisKey[];
}

export const AXIS_MODE_GROUPS: readonly AxisModeGroupSpec[] = [
  {
    id: 'planning',
    label: 'Planning (V1 + V2)',
    keys: [
      'price',
      'effectiveCost',
      'rating',
      'durationHours',
      'avgTempF',
      'distanceToCenterMi',
      'pointEfficiency',
      'perkValue',
      'salienceRank',
      'wifiMbps',
    ],
  },
  {
    id: 'on_trip',
    label: 'On-Trip 4D',
    keys: ['liveChronology', 'liveGpsTransitMin'],
  },
  {
    id: 'mission_control',
    label: 'Advisor Mission Control',
    keys: ['nextEventHours', 'clientServiceTier', 'disruptionRiskScore'],
  },
];

function stableItemHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getAxisValue(
  item: MosaicItem,
  axis: AxisKey,
  effectiveCostMode: boolean,
): number {
  switch (axis) {
    case 'price':
      return effectiveCostMode ? item.effectiveCost : item.price;
    case 'effectiveCost':
      return item.effectiveCost;
    case 'rating':
      return item.rating;
    case 'durationHours':
      return item.durationHours;
    case 'avgTempF':
      return item.avgTempF;
    case 'distanceToCenterMi':
      return item.distanceToCenterMi;
    case 'pointEfficiency': {
      if (item.aboundVilla) {
        return Number(
          Math.max(1.2, Math.min(6.5, (item.price / Math.max(200, item.aboundVilla.sunThuPtsPerNight)) * 1.4)).toFixed(2),
        );
      }
      if (item.bonvoyBridge) {
        return Number(
          Math.max(0.6, Math.min(4.2, (item.price * 100) / Math.max(12000, item.bonvoyBridge.pointsPerNight))).toFixed(2),
        );
      }
      const savingsRatio = Math.max(0, item.price - item.effectiveCost) / Math.max(100, item.price);
      return Number(Math.max(0.5, Math.min(3.0, savingsRatio * 8 + 0.8)).toFixed(2));
    }
    case 'perkValue':
      return Math.max(0, Math.round(item.price - item.effectiveCost) + item.perkBadges.length * 45);
    case 'salienceRank':
      return Math.min(99, Math.max(40, Math.round(item.basePriority * 18 + (item.rating - 4) * 16 + (item.isHero ? 6 : 0))));
    case 'wifiMbps':
      return item.traitPhysics.wifiMbps;
    case 'liveChronology':
      return Number((((stableItemHash(item.id) % 720) / 10)).toFixed(1));
    case 'liveGpsTransitMin':
      return item.miniMap.transitMin;
    case 'nextEventHours':
      return Number((((stableItemHash(`${item.id}:ev`) % 720) / 10)).toFixed(1));
    case 'clientServiceTier': {
      const ringBoost = item.ring === 1 ? 2.0 : item.ring === 2 ? 1.0 : 0.0;
      const priceBoost = item.price >= 1200 ? 1.5 : item.price >= 600 ? 0.8 : 0.2;
      const ratingBoost = item.rating >= 4.8 ? 0.5 : 0;
      return Number(Math.min(5, Math.max(1, 1 + ringBoost + priceBoost + ratingBoost)).toFixed(1));
    }
    case 'disruptionRiskScore': {
      const flightRisk = item.specs.directFlight ? 12 : 34;
      const refundRisk = item.specs.refundable ? 6 : 24;
      const jitter = stableItemHash(`${item.id}:risk`) % 18;
      return Math.min(98, Math.max(4, Math.round(flightRisk + refundRisk + item.durationHours * 2.5 + jitter)));
    }
  }
}

export function formatAxisValue(axis: AxisKey, value: number): string {
  switch (axis) {
    case 'price':
    case 'effectiveCost':
    case 'perkValue':
      return `$${Math.round(value).toLocaleString()}`;
    case 'rating':
      return `${value.toFixed(2)}★`;
    case 'durationHours':
      return `${value.toFixed(1)}h`;
    case 'avgTempF':
      return `${Math.round(value)}°F`;
    case 'distanceToCenterMi':
      return `${value.toFixed(1)}mi`;
    case 'pointEfficiency':
      return `${value.toFixed(1)}¢/pt`;
    case 'salienceRank':
      return `${Math.round(value)} pts`;
    case 'wifiMbps':
      return `${Math.round(value)} Mbps`;
    case 'liveChronology':
      if (value < 0.2) return 'Now';
      return value < 12 ? `+${value.toFixed(1)}h` : `+${Math.round(value)}h`;
    case 'liveGpsTransitMin':
      return `${Math.round(value)} min`;
    case 'nextEventHours':
      if (value < 0.2) return 'Now';
      return value < 12 ? `T+${value.toFixed(1)}h` : `T+${Math.round(value)}h`;
    case 'clientServiceTier':
      return `Tier ${value.toFixed(1)}`;
    case 'disruptionRiskScore':
      return `${Math.round(value)}% risk`;
  }
}
