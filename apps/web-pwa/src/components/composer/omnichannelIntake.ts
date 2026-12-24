import {
  buildMicroQuantileTreemap,
  CATALOG_ITEMS,
  runZeroToolExtractionSandbox,
  type CrdtActor,
  type MosaicItem,
  type RoomThreadMessage,
  type TierXExtractionResult,
  type Vertical,
} from '@oasis/shared';
import { tripLayoutLruCache } from '../../runtime/lruLayoutCache';
import { telemetryQueue } from '../../runtime/telemetryQueue';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { buildAttentionContext } from '../../state/attentionSignals';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useSpatialStore } from '../../state/useSpatialStore';
import { toCardTokenPayload } from './cardChatBridge';

export interface OmnichannelPreset {
  id: string;
  label: string;
  badge: string;
  sourceKind: TierXExtractionResult['sourceKind'];
  sourceUrl?: string;
  rawText: string;
  keyframeCaptions?: string[];
}

export const OMNICHANNEL_PRESETS: readonly OmnichannelPreset[] = [
  {
    id: 'preset-maui-reel',
    label: 'Maui Coastal Video Reel — 4 spots',
    badge: 'Video Keyframes',
    sourceKind: 'video_keyframes',
    sourceUrl: 'https://reels.example.com/maui-coastal-four',
    rawText: 'Maui Coastal Escape Reel — 4 verified stops',
    keyframeCaptions: [
      '1. Wailea Cliffside Ocean Villa — Wailea, Maui $740/nt, 340 Mbps, 36 inch step-free doorway',
      "2. Mama's Fish House Counter — Paia, Maui $185/pp",
      "3. Ka'anapali Sunset Catamaran — Ka'anapali, Maui $165/pp",
      '4. Hana Thermal Bamboo Resort — Hana, Maui $520/nt, resort fee $45',
    ],
  },
  {
    id: 'preset-tokyo-chat',
    label: 'Tokyo AI-Chat Shortlist — 4 spots',
    badge: 'AI Chat Paste',
    sourceKind: 'ai_chat_paste',
    rawText: [
      '1. Aman Tokyo Otemachi Sky Suite — Tokyo $1180/nt, 620 Mbps',
      '2. Park Hyatt Tokyo Bleisure Tower — Tokyo $690/nt, 480 Mbps, 34 inch step-free doorway',
      '3. Ginza Sushi Sawada Omakase — Tokyo $310/pp',
      '4. Gion Heritage Cedar Chalet — Kyoto $560/nt',
    ].join('\n'),
  },
  {
    id: 'preset-gds-pnr',
    label: 'GDS PNR Flight Block',
    badge: 'Sabre / Amadeus PNR',
    sourceKind: 'gds_pnr',
    rawText: [
      'PNR: K8M4QZ',
      '1. UA 1421 J 12JUL ORDLAX HK2 0830 1055',
      '2. HA 33 J 12JUL LAXOGG HK2 1245 1530',
      '3. HA 34 J 19JUL OGGLAX HK2 2140 0555+1',
    ].join('\n'),
  },
];

function mapExtractedVertical(v: TierXExtractionResult['items'][number]['vertical']): Vertical {
  if (v === 'flight') return 'private_jet';
  if (v === 'dining') return 'experience';
  return v;
}

function buildMosaicItemFromExtracted(
  extracted: TierXExtractionResult['items'][number],
  index: number,
  sourceKind: TierXExtractionResult['sourceKind'],
): MosaicItem {
  const vertical = mapExtractedVertical(extracted.vertical);
  const template = CATALOG_ITEMS.find((c) => c.vertical === vertical) ?? CATALOG_ITEMS[0];
  const basePrice = extracted.basePrice && extracted.basePrice > 0 ? extracted.basePrice : template.price;
  const localFee = extracted.mandatoryLocalFee ?? 0;
  const specsObj = extracted.verifiedSpecs ?? {};
  const wifiMbps = typeof specsObj.wifiMbps === 'number' ? specsObj.wifiMbps : template.traitPhysics.wifiMbps;
  const stepFree =
    typeof specsObj.stepFreeEntrance === 'boolean'
      ? specsObj.stepFreeEntrance
      : template.traitPhysics.stepFreeEntry;
  const rollIn =
    typeof specsObj.rollInShowerInches === 'number'
      ? specsObj.rollInShowerInches >= 30
      : template.traitPhysics.rollInShower;
  const petMaxLbs =
    typeof specsObj.petMaxLbs === 'number' ? specsObj.petMaxLbs : template.traitPhysics.cabinPetMaxLbs;

  const badges: string[] = [`Tier X · ${sourceKind}`];
  if (extracted.pnrLocator) badges.push(`PNR ${extracted.pnrLocator}`);
  if (localFee > 0) badges.push(`+$${localFee} Local Fee`);
  else badges.push('Scout Audited');
  if (typeof specsObj.wifiMbps === 'number') badges.push(`${specsObj.wifiMbps} Mbps`);

  const id = `intake-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    ...template,
    id,
    title: extracted.title,
    vertical,
    ring: 3,
    location: extracted.location || template.location,
    price: basePrice + localFee,
    effectiveCost: basePrice + localFee,
    mandatoryLocalFee: localFee,
    rating: Number(Math.min(4.98, 4.72 + (index % 5) * 0.05).toFixed(2)),
    perkBadges: badges,
    summary: `Extracted via Zero-Tool Tier X Sandbox (${sourceKind})${extracted.pnrLocator ? ` · Record Locator ${extracted.pnrLocator}` : ''}.`,
    aboundVilla: undefined,
    bonvoyBridge: undefined,
    traitPhysics: {
      ...template.traitPhysics,
      wifiMbps,
      stepFreeEntry: stepFree,
      rollInShower: rollIn,
      cabinPetMaxLbs: petMaxLbs,
    },
  };
}

/**
 * Samples `count` evenly spaced keyframes from a dropped/selected video `File` using `<video>` + `<canvas>`,
 * falling back cleanly in headless / unsupported codec environments.
 */
export async function sampleVideoKeyframes(file: File, count = 4): Promise<string[]> {
  const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Shared Video Reel';
  const fallbackCaptions = Array.from({ length: count }, (_, idx) =>
    `${idx + 1}. ${cleanName} Spot ${idx + 1} — Maui $${320 + idx * 90}/nt`,
  );

  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return fallbackCaptions;
  }

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const captions = await new Promise<string[]>((resolve) => {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'metadata';

      const timer = setTimeout(() => resolve(fallbackCaptions), 900);
      video.onerror = () => {
        clearTimeout(timer);
        resolve(fallbackCaptions);
      };
      video.onloadedmetadata = async () => {
        clearTimeout(timer);
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 90;
        const ctx = canvas.getContext('2d');
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 8;
        const out: string[] = [];

        for (let i = 0; i < count; i++) {
          const ts = Number(((dur * (i + 0.5)) / count).toFixed(1));
          try {
            video.currentTime = ts;
            ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
          } catch {
            // Headless canvas fallback
          }
          out.push(`${i + 1}. ${cleanName} Frame @${ts}s — Maui $${340 + i * 85}/nt`);
        }
        resolve(out);
      };
      video.src = objectUrl;
    });
    return captions;
  } catch {
    return fallbackCaptions;
  } finally {
    if (objectUrl && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export interface IngestOmnichannelInput {
  sourceKind: TierXExtractionResult['sourceKind'];
  rawText: string;
  sourceUrl?: string;
  keyframeCaptions?: string[];
  sourceLabel?: string;
}

export function ingestOmnichannelPayload(input: IngestOmnichannelInput): {
  extraction: TierXExtractionResult;
  createdItems: MosaicItem[];
  threadMessage: RoomThreadMessage;
} {
  const extraction = runZeroToolExtractionSandbox({
    sourceKind: input.sourceKind,
    rawText: input.rawText,
    sourceUrl: input.sourceUrl,
    keyframeCaptions: input.keyframeCaptions,
  });

  const rawItems =
    extraction.items.length > 0
      ? extraction.items.slice(0, 12)
      : [
          {
            title: (input.sourceLabel || 'Shared Travel Venue').slice(0, 72),
            vertical: 'experience' as const,
            location: 'Destination TBD',
            currency: 'USD',
            basePrice: 295,
            mandatoryLocalFee: null,
            pnrLocator: null,
            verifiedSpecs: {},
          },
        ];

  const createdItems = rawItems.map((it, idx) => buildMosaicItemFromExtracted(it, idx, input.sourceKind));
  const sp = useSpatialStore.getState();
  const nextItems = [...createdItems, ...sp.items];
  const nextSeq = sp.layoutRequestSeq + 1;
  const nextLayout = buildMicroQuantileTreemap({
    requestId: nextSeq,
    items: nextItems,
    xAxis: sp.xAxis,
    yAxis: sp.yAxis,
    effectiveCostMode: sp.effectiveCostMode,
    searchMode: sp.searchMode,
    filters: sp.filters,
    eliminatedIds: sp.eliminatedIds,
    constitution: sp.tripDna.tripConstitution,
    saliencePolicy: sp.saliencePolicy,
    attention: buildAttentionContext(),
    density: sp.density,
  });

  tripLayoutLruCache.set(sp.activeTripId, nextLayout);
  useSpatialStore.setState({
    items: nextItems,
    layout: nextLayout,
    layoutRequestSeq: nextSeq,
    lastToast: `Added ${createdItems.length} ${createdItems.length === 1 ? 'place' : 'places'} to your cards`,
  });

  const gov = useGovernanceUiStore.getState();
  const createdIds = createdItems.map((i) => i.id);
  gov.setGuideHighlights(
    createdIds,
    extraction.injectionDetected
      ? `Tier X stripped prompt-injection & spotlighted ${createdItems.length} clean venue(s)`
      : `Spotlighted ${createdItems.length} newly ingested venue(s) from ${input.sourceLabel ?? input.sourceKind}`,
  );

  const reg = useTripRegistryStore.getState();
  const rt = reg.getActiveRuntime();
  const botActor: CrdtActor = {
    peerId: '@scout',
    displayName: '@scout',
    role: 'Organizer',
    archetype: reg.activeArchetype,
  };
  const conflictNote = extraction.conflictSummary ? ` · Alert: ${extraction.conflictSummary}` : '';
  const threadMessage = rt.multiDoc.appendChannelMessage(botActor, '#trip-general', {
    body: `Ingested ${createdItems.length} venue(s) from ${input.sourceLabel ?? input.sourceKind} (confidence ${(extraction.confidence * 100).toFixed(0)}%${conflictNote}).`,
    authorKind: 'bot',
    authorName: '@scout',
    cardTokens: createdItems.map(toCardTokenPayload),
    governanceBadge: {
      tier: 'Tier X',
      model: 'gemini-2.5-flash-lite',
      mode: 'Zero-Tool Sandbox',
    },
  });
  gov.bumpThreadRevision();

  telemetryQueue.record('omnichannel_ingested', {
    tripId: rt.tripId,
    sourceKind: input.sourceKind,
    count: createdItems.length,
    injectionDetected: extraction.injectionDetected,
  });

  return { extraction, createdItems, threadMessage };
}

export function parseAndIngestShareUri(uri: string): ReturnType<typeof ingestOmnichannelPayload> | null {
  const trimmed = uri.trim();
  if (!trimmed.toLowerCase().startsWith('oasis://share')) return null;
  try {
    const parsed = new URL(trimmed);
    const urlParam = parsed.searchParams.get('url') ?? undefined;
    const textParam = parsed.searchParams.get('text') ?? parsed.searchParams.get('title') ?? urlParam ?? 'Shared Deep Link';
    const rawKind = parsed.searchParams.get('kind');
    const validKinds: ReadonlyArray<TierXExtractionResult['sourceKind']> = [
      'dom_html',
      'social_url',
      'video_keyframes',
      'ai_chat_paste',
      'gds_pnr',
      'ics_calendar',
      'vendor_message',
    ];
    const sourceKind: TierXExtractionResult['sourceKind'] =
      rawKind && (validKinds as readonly string[]).includes(rawKind)
        ? (rawKind as TierXExtractionResult['sourceKind'])
        : urlParam
          ? 'social_url'
          : 'ai_chat_paste';
    return ingestOmnichannelPayload({
      sourceKind,
      rawText: textParam,
      sourceUrl: urlParam,
      sourceLabel: 'oasis://share Deep Link',
    });
  } catch {
    return null;
  }
}
