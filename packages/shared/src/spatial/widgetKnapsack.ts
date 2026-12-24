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

/** `pixelHeightCost` is the height each widget really takes in the browser. Measure again if a widget's design changes. */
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
    pixelHeightCost: 60,
    minWidthPx: 230,
    computeSignal: (item) => (item.dateFlexCurve.length >= 7 ? 0.94 : 0),
  },
  {
    id: 'DualValuationLedger',
    minLod: 'LOD 2B',
    pixelHeightCost: 28,
    minWidthPx: 240,
    computeSignal: (item) => {
      const savings = item.price - item.effectiveCost;
      return item.ring === 1 ? 1.1 : savings > 120 ? 0.96 : 0.74;
    },
  },
  {
    id: 'TraitPhysicsRow',
    minLod: 'LOD 2B',
    pixelHeightCost: 28,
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
    pixelHeightCost: 80,
    minWidthPx: 260,
    computeSignal: (item) => (item.miniMap ? 0.88 : 0),
  },
  // On a trip the pass comes first, then allergy (if severe), taxi and villa notes, ahead of planning details.
  {
    id: 'OnTripQrPass',
    minLod: 'LOD 2A',
    pixelHeightCost: 92,
    minWidthPx: 210,
    onTripOnly: true,
    computeSignal: (_item, ctx) => (ctx?.viewMode === 'on_trip' ? 5.1 : 0),
  },
  {
    id: 'LocalLanguageTaxiCard',
    minLod: 'LOD 2B',
    pixelHeightCost: 176,
    minWidthPx: 300,
    onTripOnly: true,
    computeSignal: (_item, ctx) => (ctx?.viewMode === 'on_trip' ? 8.8 : 0),
  },
  {
    id: 'MultilingualAllergyCard',
    minLod: 'LOD 2B',
    pixelHeightCost: 132,
    minWidthPx: 220,
    onTripOnly: true,
    computeSignal: (_item, ctx) =>
      ctx?.viewMode === 'on_trip'
        ? ctx.subTriggers?.includes('severe_food_allergy')
          ? 7.2
          : 4.2
        : 0,
  },
  {
    id: 'MvcVillaUtilityNote',
    minLod: 'LOD 2B',
    pixelHeightCost: 120,
    minWidthPx: 220,
    onTripOnly: true,
    computeSignal: (item, ctx) =>
      ctx?.viewMode === 'on_trip' && (item.ring === 1 || Boolean(item.aboundVilla)) ? 5.5 : 0,
  },
];

/** Room inside a detailed card's text area for padding, title, location, price and the trip button. */
const PANEL_TEXT_PX = 84;
/** Wide cards also carry their labels there, and give the location its own line. */
const PANEL_LABELS_PX = 56;

/** Splits a detailed card into a clear stretch of photo and a text area on the photo's fade; wide cards put the text on the left. */
export function computeCardFrame(widthPx: number, heightPx: number) {
  const photoBeside = widthPx >= 420 && widthPx / Math.max(1, heightPx) >= 1.6;
  const photoPx = photoBeside ? Math.round(widthPx * 0.42) : Math.max(72, Math.round(heightPx * 0.38));
  return {
    photoBeside,
    photoPx,
    panelWidthPx: photoBeside ? widthPx - photoPx : widthPx,
    panelHeightPx: photoBeside ? heightPx : heightPx - photoPx,
  };
}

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
  const frame = computeCardFrame(screenW, screenH);
  const usableWidthPx = Math.max(0, Math.floor(frame.panelWidthPx - 24));
  const usableHeightPx = Math.max(0, Math.floor(frame.panelHeightPx - PANEL_TEXT_PX - (frame.photoBeside ? PANEL_LABELS_PX : 0)));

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
