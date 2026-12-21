import type {
  EnclaveSanitizedPolicy,
  MicroWidgetId,
  MosaicItem,
  SubTriggerId,
  UserArchetypeId,
  ViewMode,
} from '../types';
import { getArchetypeProfile } from '../archetypes/archetypeRegistry';
import type { LodStage } from './lod';

export interface AllocatedWidget {
  id: MicroWidgetId;
  pixelHeightCost: number;
  utility: number;
  utilityPerPixel: number;
}

export interface WidgetAllocationResult {
  usableWidthPx: number;
  usableHeightPx: number;
  usedHeightPx: number;
  remainingHeightPx: number;
  widgets: AllocatedWidget[];
  widgetIds: Set<MicroWidgetId>;
}

interface WidgetCandidateSpec {
  id: MicroWidgetId;
  minLod: 'LOD 2A' | 'LOD 2B';
  pixelHeightCost: number;
  minWidthPx: number;
  onTripOnly?: boolean;
  computeSignal: (item: MosaicItem, ctx?: { viewMode?: ViewMode; subTriggers?: readonly SubTriggerId[] }) => number;
}

const WIDGET_SPECS: readonly WidgetCandidateSpec[] = [
  {
    id: 'AttributionSteeringBar',
    minLod: 'LOD 2A',
    pixelHeightCost: 24,
    minWidthPx: 210,
    computeSignal: () => 0.98,
  },
  {
    id: 'ScrubbablePhotoStrip',
    minLod: 'LOD 2A',
    pixelHeightCost: 26,
    minWidthPx: 220,
    computeSignal: (item) => (item.galleryUrls.length >= 2 ? 0.92 : 0),
  },
  {
    id: 'MvcSplitStayPill',
    minLod: 'LOD 2A',
    pixelHeightCost: 30,
    minWidthPx: 225,
    computeSignal: (item) =>
      item.ring === 1 && item.aboundVilla ? 1.18 : item.ring === 2 && item.bonvoyBridge ? 0.78 : 0,
  },
  {
    id: 'DateFlexSparkline',
    minLod: 'LOD 2A',
    pixelHeightCost: 52,
    minWidthPx: 230,
    computeSignal: (item) => (item.dateFlexCurve.length >= 7 ? 0.94 : 0),
  },
  {
    id: 'DualValuationLedger',
    minLod: 'LOD 2B',
    pixelHeightCost: 34,
    minWidthPx: 240,
    computeSignal: (item) => {
      const savings = item.price - item.effectiveCost;
      return item.ring === 1 ? 1.1 : savings > 120 ? 0.96 : 0.74;
    },
  },
  {
    id: 'TraitPhysicsRow',
    minLod: 'LOD 2B',
    pixelHeightCost: 30,
    minWidthPx: 240,
    computeSignal: (item) => {
      const bonus =
        (item.traitPhysics.wifiMbps >= 160 ? 0.18 : 0) +
        (item.traitPhysics.rollInShower ? 0.2 : 0.06) +
        (item.traitPhysics.cabinPetMaxLbs > 0 ? 0.12 : 0);
      return 0.76 + bonus;
    },
  },
  {
    id: 'MiniNeighborhoodMap',
    minLod: 'LOD 2B',
    pixelHeightCost: 72,
    minWidthPx: 260,
    computeSignal: (item) => (item.miniMap ? 0.88 : 0),
  },
  {
    id: 'OnTripQrPass',
    minLod: 'LOD 2A',
    pixelHeightCost: 58,
    minWidthPx: 210,
    onTripOnly: true,
    computeSignal: (_item, ctx) => (ctx?.viewMode === 'on_trip' ? 3.2 : 0),
  },
  {
    id: 'LocalLanguageTaxiCard',
    minLod: 'LOD 2B',
    pixelHeightCost: 46,
    minWidthPx: 220,
    onTripOnly: true,
    computeSignal: (_item, ctx) => (ctx?.viewMode === 'on_trip' ? 2.5 : 0),
  },
  {
    id: 'MultilingualAllergyCard',
    minLod: 'LOD 2B',
    pixelHeightCost: 44,
    minWidthPx: 220,
    onTripOnly: true,
    computeSignal: (_item, ctx) =>
      ctx?.viewMode === 'on_trip'
        ? ctx.subTriggers?.includes('severe_food_allergy')
          ? 2.4
          : 1.4
        : 0,
  },
  {
    id: 'MvcVillaUtilityNote',
    minLod: 'LOD 2B',
    pixelHeightCost: 34,
    minWidthPx: 220,
    onTripOnly: true,
    computeSignal: (item, ctx) =>
      ctx?.viewMode === 'on_trip' && (item.ring === 1 || Boolean(item.aboundVilla)) ? 2.0 : 0,
  },
];

/**
 * Sub-Card Pixel-Knapsack Solver:
 * Packs candidate micro-widgets by descending utility-per-pixel strictly inside
 * `usableHeightPx` so zero vertical overflow ever occurs at any card size or LOD.
 */
export function allocateCardWidgets(
  screenW: number,
  screenH: number,
  lodStage: LodStage,
  item: MosaicItem,
  policy: EnclaveSanitizedPolicy,
  options?: { archetypeId?: UserArchetypeId; viewMode?: ViewMode; subTriggers?: readonly SubTriggerId[] },
): WidgetAllocationResult {
  const horizontalChromePx = 20;
  // Reserve header badge bar + title/location + rating/price footer + card padding
  const verticalChromePx = lodStage === 'LOD 2B' ? 148 : 136;

  const usableWidthPx = Math.max(0, Math.floor(screenW - horizontalChromePx));
  const usableHeightPx = Math.max(0, Math.floor(screenH - verticalChromePx));

  if (lodStage === 'LOD 0' || lodStage === 'LOD 1' || usableHeightPx < 24 || usableWidthPx < 180) {
    return {
      usableWidthPx,
      usableHeightPx,
      usedHeightPx: 0,
      remainingHeightPx: usableHeightPx,
      widgets: [],
      widgetIds: new Set(),
    };
  }

  const allowLod2B = lodStage === 'LOD 2B' || lodStage === 'LOD 3' || lodStage === 'LOD 4';
  const archetypeBoosts = options?.archetypeId
    ? getArchetypeProfile(options.archetypeId).knapsackBoosts
    : undefined;
  const candidates: AllocatedWidget[] = [];

  for (const spec of WIDGET_SPECS) {
    if (spec.onTripOnly && options?.viewMode !== 'on_trip') continue;
    if (spec.minLod === 'LOD 2B' && !allowLod2B) continue;
    if (usableWidthPx < spec.minWidthPx) continue;
    const itemSignal = spec.computeSignal(item, options);
    if (itemSignal <= 0) continue;

    const salience = (policy.widgetSalience[spec.id] ?? 0.5) + (archetypeBoosts?.[spec.id] ?? 0);
    if (salience <= 0.1) continue;

    const utility = Number((salience * itemSignal).toFixed(4));
    const utilityPerPixel = Number((utility / spec.pixelHeightCost).toFixed(6));
    candidates.push({
      id: spec.id,
      pixelHeightCost: spec.pixelHeightCost,
      utility,
      utilityPerPixel,
    });
  }

  candidates.sort((a, b) => {
    if (b.utilityPerPixel !== a.utilityPerPixel) return b.utilityPerPixel - a.utilityPerPixel;
    if (b.utility !== a.utility) return b.utility - a.utility;
    return a.id.localeCompare(b.id);
  });

  const packed: AllocatedWidget[] = [];
  let usedHeightPx = 0;
  const gapPx = 6;

  for (const cand of candidates) {
    const cost = cand.pixelHeightCost + (packed.length > 0 ? gapPx : 0);
    if (usedHeightPx + cost <= usableHeightPx) {
      packed.push(cand);
      usedHeightPx += cost;
    }
  }

  return {
    usableWidthPx,
    usableHeightPx,
    usedHeightPx,
    remainingHeightPx: Math.max(0, usableHeightPx - usedHeightPx),
    widgets: packed,
    widgetIds: new Set(packed.map((w) => w.id)),
  };
}
