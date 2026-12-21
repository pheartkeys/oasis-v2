import type { AxisKey, MosaicItem, Vertical } from '../types';

export const ABOUND_MAINTENANCE_COST_PER_PT = 0.8148;

export const VERTICAL_LABELS: Record<Vertical, string> = {
  resort: 'Resort',
  hotel: 'Hotel',
  cruise: 'Cruise',
  private_jet: 'Private Jet',
  airbnb_cabin: 'Cabin',
  experience: 'Experience',
};

export const AXIS_META: Record<
  AxisKey,
  { label: string; shortLabel: string; unit: string }
> = {
  price: { label: 'Retail Price', shortLabel: 'Price', unit: '$' },
  effectiveCost: { label: 'Effective Cost', shortLabel: 'Net Cost', unit: '$' },
  rating: { label: 'Guest Rating', shortLabel: 'Rating', unit: '★' },
  durationHours: { label: 'Flight / Transit Time', shortLabel: 'Transit', unit: 'h' },
  avgTempF: { label: 'Avg Temperature', shortLabel: 'Climate', unit: '°F' },
  distanceToCenterMi: { label: 'Distance to Center', shortLabel: 'Proximity', unit: 'mi' },
};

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
  }
}

export function formatAxisValue(axis: AxisKey, value: number): string {
  switch (axis) {
    case 'price':
    case 'effectiveCost':
      return `$${Math.round(value).toLocaleString()}`;
    case 'rating':
      return `${value.toFixed(2)}★`;
    case 'durationHours':
      return `${value.toFixed(1)}h`;
    case 'avgTempF':
      return `${Math.round(value)}°F`;
    case 'distanceToCenterMi':
      return `${value.toFixed(1)}mi`;
  }
}
