import type { MosaicItem, TripSegment } from '../types';
import type { TripGraphSegmentInput } from './domainTypes';

export type OnTripSegmentStatus = 'completed' | 'active_now' | 'up_next' | 'upcoming' | 'delayed';

export interface OnTripSegmentRuntime {
  segmentId: string; itemId: string; title: string; status: OnTripSegmentStatus;
  startMs: number; endMs: number; countdownMinutes: number;
  liveGpsWalkMin: number; liveGpsTransitMin: number; urgencyAreaWeight: number;
  qrCode: string; localTaxiAddress: string;
}

export interface OnTripTimelineState {
  nowMs: number; activeSegmentId: string | null; nextUpSegmentId: string | null;
  segments: OnTripSegmentRuntime[]; urgencyWeightsByItemId: Record<string, number>;
}

export interface ScheduleGapFillerCandidate {
  item: MosaicItem; walkMin: number; estimatedDurationMin: number; fitsBuffer: boolean;
}

export interface ScheduleGapWindow {
  id: string; afterSegmentId: string; beforeSegmentId: string;
  startMs: number; endMs: number; gapMinutes: number; label: string;
  fillerCandidates: ScheduleGapFillerCandidate[];
}

export interface LocalLanguageTaxiCardData {
  localeCode: string; languageLabel: string; driverPromptLocal: string;
  localScriptAddress: string; phoneticPronunciation: string; landmarkCue: string; englishFallback: string;
}

export type AllergyLanguageCode = 'EN' | 'JA' | 'IT' | 'FR' | 'ES';

export interface MultilingualAllergyTranslation {
  lang: AllergyLanguageCode; headline: string; chefNotice: string; allergenListLocal: string;
}

export interface MultilingualAllergyCardData {
  allergens: string[]; emergencySeverity: 'anaphylaxis_critical';
  translations: Record<AllergyLanguageCode, MultilingualAllergyTranslation>;
  cards: MultilingualAllergyTranslation[];
}

export interface MvcVillaUtilityNoteData {
  isRing1Villa: boolean; groceryWindow: string; laundrySpec: string; shuttleCadence: string; lockOffAccessNote: string;
}

const URGENCY_WEIGHTS: Record<OnTripSegmentStatus, number> = {
  active_now: 1.55, delayed: 1.55, up_next: 1.3, upcoming: 1.0, completed: 0.85,
};

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const s = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function resolveSegmentWindow(seg: TripSegment, item: MosaicItem | undefined, index: number): { startMs: number; endMs: number } {
  const ext = seg as TripGraphSegmentInput;
  const isStay = seg.vertical === 'resort' || seg.vertical === 'hotel' || seg.vertical === 'airbnb_cabin';
  const sHour = isStay ? (ext.checkInHour ?? 15) : 9 + (index % 4) * 3;
  const eHour = isStay ? (ext.checkOutHour ?? 11) : sHour + 2;
  const rawStart = ext.departIso ?? (seg.checkIn.includes('T') ? seg.checkIn : `${seg.checkIn.slice(0, 10)}T${String(sHour).padStart(2, '0')}:00:00Z`);
  const rawEnd = ext.arriveIso ?? (seg.checkOut.includes('T') ? seg.checkOut : `${seg.checkOut.slice(0, 10)}T${String(eHour).padStart(2, '0')}:00:00Z`);
  const pStart = Date.parse(rawStart), pEnd = Date.parse(rawEnd);
  const startMs = Number.isFinite(pStart) ? pStart : seg.pinnedAt;
  const fallbackMin = item && item.durationHours <= 4 ? Math.max(45, Math.round(item.durationHours * 60)) : 120;
  return { startMs, endMs: Number.isFinite(pEnd) && pEnd > startMs ? pEnd : startMs + fallbackMin * 60_000 };
}

export function computeOnTripTimelineState(params: {
  segments: readonly TripSegment[]; catalog: readonly MosaicItem[]; nowMs: number; travelerGps?: { lat: number; lng: number };
}): OnTripTimelineState {
  const byId = new Map(params.catalog.map((c) => [c.id, c]));
  const enriched = params.segments
    .map((seg, i) => ({ seg, item: byId.get(seg.itemId), ...resolveSegmentWindow(seg, byId.get(seg.itemId), i) }))
    .sort((a, b) => a.startMs - b.startMs || a.seg.pinnedAt - b.seg.pinnedAt);

  let activeSegmentId: string | null = null, nextUpSegmentId: string | null = null;
  for (const e of enriched) {
    if (e.startMs <= params.nowMs && params.nowMs < e.endMs) activeSegmentId = e.seg.id;
    else if (e.startMs > params.nowMs && !nextUpSegmentId) nextUpSegmentId = e.seg.id;
  }

  const urgencyWeightsByItemId: Record<string, number> = {};
  const segments: OnTripSegmentRuntime[] = enriched.map(({ seg, item, startMs, endMs }) => {
    const ext = seg as { delayMinutes?: number; status?: string };
    const isDelayed = Boolean((ext.delayMinutes && ext.delayMinutes > 0) || ext.status === 'delayed');
    const status: OnTripSegmentStatus =
      isDelayed && endMs > params.nowMs ? 'delayed'
      : endMs <= params.nowMs ? 'completed'
      : startMs <= params.nowMs && params.nowMs < endMs ? 'active_now'
      : seg.id === nextUpSegmentId ? 'up_next' : 'upcoming';
    const distKm = params.travelerGps && item?.miniMap ? haversineKm(params.travelerGps, item.miniMap) : null;
    const liveGpsWalkMin = distKm !== null ? Math.max(1, Math.min(240, Math.round(distKm * 12.5))) : (item?.miniMap.walkMin ?? 8);
    const liveGpsTransitMin = distKm !== null ? Math.max(2, Math.min(180, Math.round(distKm * 2.7 + 4))) : (item?.miniMap.transitMin ?? 5);
    const countdownMinutes = status === 'completed' ? 0 : Math.max(0, Math.round(((status === 'active_now' ? endMs : startMs) - params.nowMs) / 60_000));
    const urgencyAreaWeight = URGENCY_WEIGHTS[status];
    urgencyWeightsByItemId[seg.itemId] = Math.max(urgencyWeightsByItemId[seg.itemId] ?? 0, urgencyAreaWeight);
    return {
      segmentId: seg.id, itemId: seg.itemId, title: seg.title, status, startMs, endMs, countdownMinutes,
      liveGpsWalkMin, liveGpsTransitMin, urgencyAreaWeight,
      qrCode: item?.specs.qrPassCode ?? `OAS-PASS-${seg.id.toUpperCase()}`,
      localTaxiAddress: item?.specs.localTaxiAddress ?? buildLocalLanguageTaxiCard(seg.location, seg.title).localScriptAddress,
    };
  });
  return { nowMs: params.nowMs, activeSegmentId, nextUpSegmentId, segments, urgencyWeightsByItemId };
}

function estimateFillerDurationMin(item: MosaicItem): number {
  if (item.durationHours > 0 && item.durationHours <= 3.5) return Math.max(30, Math.round(item.durationHours * 60));
  if (/tasting|cafe|sommelier|counter|lunch|dining/i.test(item.title)) return 60;
  return /spa|thermal|wellness|museum|artisan|workshop/i.test(item.title) ? 75 : 90;
}

export function detectScheduleGapsAndFillers(params: {
  segments: readonly TripSegment[]; catalog: readonly MosaicItem[]; nowMs?: number; minGapMinutes?: number;
}): ScheduleGapWindow[] {
  const minGap = params.minGapMinutes ?? 60;
  const byId = new Map(params.catalog.map((c) => [c.id, c]));
  const pinnedIds = new Set(params.segments.map((s) => s.itemId));
  const raw = params.segments.map((seg, i) => ({ seg, ...resolveSegmentWindow(seg, byId.get(seg.itemId), i) })).sort((a, b) => a.startMs - b.startMs);
  const windows = raw.map((w) => ({
    ...w,
    effectiveEndMs: w.endMs - w.startMs > 18 * 3_600_000 && raw.some((o) => o.seg.id !== w.seg.id && o.startMs > w.startMs && o.startMs < w.endMs)
      ? w.startMs + 60 * 60_000 : w.endMs,
  }));

  const gaps: ScheduleGapWindow[] = [];
  for (let i = 0; i < windows.length - 1; i++) {
    const curr = windows[i], next = windows[i + 1];
    const gapMinutes = Math.round((next.startMs - curr.effectiveEndMs) / 60_000);
    if (gapMinutes < minGap || gapMinutes > 960 || (params.nowMs !== undefined && next.startMs <= params.nowMs)) continue;
    const usableMin = gapMinutes - 20;
    const city = curr.seg.location.split(',')[0].trim().toLowerCase();
    const pref = params.catalog.filter((it) => !pinnedIds.has(it.id) && (it.vertical === 'experience' || /Culinary|Wellness & Spa/.test(it.goalTags.join(' '))));
    const pool = pref.length > 0 ? pref : params.catalog.filter((it) => !pinnedIds.has(it.id));
    const fillerCandidates = pool
      .map((item) => {
        const walkMin = item.miniMap?.walkMin ?? Math.max(4, Math.round(item.distanceToCenterMi * 12));
        const estimatedDurationMin = estimateFillerDurationMin(item);
        const fitsBuffer = estimatedDurationMin + Math.max(0, walkMin - 15) <= usableMin;
        const score = (fitsBuffer ? 100 : 0) + (city && item.location.toLowerCase().includes(city) ? 40 : 0) + item.rating * 8 - walkMin * 0.6;
        return { item, walkMin, estimatedDurationMin, fitsBuffer, score };
      })
      .sort((a, b) => b.score - a.score).slice(0, 4)
      .map(({ item, walkMin, estimatedDurationMin, fitsBuffer }) => ({ item, walkMin, estimatedDurationMin, fitsBuffer }));

    gaps.push({
      id: `gap-${curr.seg.id}-${next.seg.id}`, afterSegmentId: curr.seg.id, beforeSegmentId: next.seg.id,
      startMs: curr.effectiveEndMs, endMs: next.startMs, gapMinutes,
      label: `${gapMinutes}m open window between ${curr.seg.title} and ${next.seg.title}`, fillerCandidates,
    });
  }
  return gaps;
}

export function slotFillerIntoGap(segments: readonly TripSegment[], gap: ScheduleGapWindow, item: MosaicItem, tripId: string): TripSegment[] {
  const durMin = gap.fillerCandidates.find((c) => c.item.id === item.id)?.estimatedDurationMin ?? estimateFillerDurationMin(item);
  const startMs = gap.startMs + 10 * 60_000;
  const endMs = Math.max(startMs + 30 * 60_000, Math.min(gap.endMs - 10 * 60_000, startMs + durMin * 60_000));
  const newSeg: TripSegment = {
    id: `seg-filler-${item.id}-${gap.startMs}`, tripId, itemId: item.id, title: item.title, vertical: item.vertical,
    ring: item.ring, location: item.location, checkIn: new Date(startMs).toISOString(), checkOut: new Date(endMs).toISOString(),
    guests: segments[0]?.guests ?? 2, price: item.price, effectiveCost: item.effectiveCost,
    selectedTierName: item.specs.tiers[0]?.name ?? 'Gap Filler Slot', refundable: item.specs.refundable, pinnedAt: startMs,
  };
  const next = [...segments];
  const idx = next.findIndex((s) => s.id === gap.afterSegmentId);
  if (idx >= 0) next.splice(idx + 1, 0, newSeg); else next.push(newSeg);
  return next;
}

export function generateDeterministicQrSvg(payload: string, sizePx = 120): { code: string; matrix: boolean[][]; svgMarkup: string } {
  const code = payload.trim() || 'OASIS-QR-0000', N = 21;
  const matrix: boolean[][] = Array.from({ length: N }, () => Array<boolean>(N).fill(false));
  const reserved: boolean[][] = Array.from({ length: N }, () => Array<boolean>(N).fill(false));
  for (const [r0, c0] of [[0, 0], [0, 14], [14, 0]] as const) {
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
      const r = r0 + dr, c = c0 + dc;
      if (r < 0 || r >= N || c < 0 || c >= N) continue;
      reserved[r][c] = true;
      matrix[r][c] = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
    }
  }
  for (let i = 8; i <= 12; i++) { reserved[6][i] = reserved[i][6] = true; matrix[6][i] = matrix[i][6] = i % 2 === 0; }
  reserved[13][8] = matrix[13][8] = true;
  let h = 0x811c9dc5;
  for (let i = 0; i < code.length; i++) h = Math.imul(h ^ code.charCodeAt(i), 0x01000193) >>> 0;
  let state = h || 0x9e3779b9, pathD = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (!reserved[r][c]) { state = Math.imul(state ^ (r * 31 + c + 1), 0x01000193) >>> 0; state ^= state >>> 13; matrix[r][c] = (state & 1) === 1; }
    if (matrix[r][c]) pathD += `M${c + 2} ${r + 2}h1v1h-1z`;
  }
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 25" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="QR Pass ${code.replace(/["<>]/g, '')}"><rect width="25" height="25" fill="#FFFFFF"/><path d="${pathD}" fill="#090A0F"/></svg>`;
  return { code, matrix, svgMarkup };
}

export function buildLocalLanguageTaxiCard(location: string, title: string, fallbackAddress?: string): LocalLanguageTaxiCardData {
  const loc = location.toLowerCase(), addr = fallbackAddress ?? location, fb = `${title} — ${addr}`;
  if (/tokyo|kyoto|japan/.test(loc)) {
    const ky = loc.includes('kyoto');
    return {
      localeCode: 'JA', languageLabel: 'Japanese (漢字 / Romaji)', driverPromptLocal: `運転手さん、下記の「${title}」までお願いします。`,
      localScriptAddress: ky ? `〒605-0074 京都府京都市東山区祇園町 · ${title}` : `〒104-0061 東京都中央区銀座 · ${title}`,
      phoneticPronunciation: `${ky ? 'Kyōto-shi Higashiyama-ku Gion' : 'Tōkyō-to Chūō-ku Ginza'} — "${title}" made onegaishimasu`,
      landmarkCue: ky ? 'Near Yasaka Shrine / Gion Shijō' : 'Near Ginza Crossing / Marunouchi', englishFallback: fb,
    };
  }
  if (/amalfi|como|rome|italy/.test(loc)) return {
    localeCode: 'IT', languageLabel: 'Italian (Italiano)', driverPromptLocal: `Per favore, mi porti a "${title}". Grazie mille.`,
    localScriptAddress: `${title}, ${addr}`, phoneticPronunciation: `Pehr fah-VOH-reh, mee POR-tee ah "${title}"`,
    landmarkCue: loc.includes('como') ? 'Imbarcadero di Bellagio / Lungolago' : 'Marina Grande / Ingresso Principale', englishFallback: fb,
  };
  if (/paris|bora|polynesia|tahiti|france|barths/.test(loc)) return {
    localeCode: 'FR', languageLabel: 'French (Français)', driverPromptLocal: `Bonjour, pouvez-vous nous déposer à « ${title} », s’il vous plaît ?`,
    localScriptAddress: `${title}, ${addr}`, phoneticPronunciation: `Bohn-ZHOOR, poo-vay-VOO noo day-poh-ZAY ah "${title}"`,
    landmarkCue: loc.includes('bora') ? 'Quai de Vaitape / Navette Lagon' : 'Place Vendôme / Entrée Principale', englishFallback: fb,
  };
  if (/maui|oahu|hawaii/.test(loc)) return {
    localeCode: 'EN/HAW', languageLabel: 'English / ʻŌlelo Hawaiʻi', driverPromptLocal: `Aloha — Please drop off at ${title} (Makai Porte-Cochère). Mahalo!`,
    localScriptAddress: `${title}, ${addr}`, phoneticPronunciation: 'Ah-LOH-hah · Kah-ah-nah-PAH-lee / Koh Oh-LEE-nah',
    landmarkCue: 'Makai (Oceanfront) Resort Drive Porte-Cochère', englishFallback: fb,
  };
  return {
    localeCode: 'EN', languageLabel: 'English Dispatch', driverPromptLocal: `Please take us to ${title} main entrance.`,
    localScriptAddress: `${title}, ${addr}`, phoneticPronunciation: title, landmarkCue: `Main Porte-Cochère · ${location}`, englishFallback: fb,
  };
}

const ALLERGEN_LEXICON: Record<string, Record<AllergyLanguageCode, string>> = {
  peanuts: { EN: 'Peanuts', JA: '落花生（ピーナッツ）', IT: 'Arachidi', FR: 'Arachides', ES: 'Cacahuetes / Maní' },
  'tree nuts': { EN: 'Tree Nuts', JA: 'ナッツ類', IT: 'Frutta a guscio', FR: 'Fruits à coque', ES: 'Frutos secos' },
  shellfish: { EN: 'Shellfish', JA: '甲殻類・貝類', IT: 'Crostacei e molluschi', FR: 'Crustacés et fruits de mer', ES: 'Mariscos' },
  gluten: { EN: 'Gluten / Wheat', JA: '小麦・グルテン', IT: 'Glutine / Grano', FR: 'Gluten / Blé', ES: 'Gluten / Trigo' },
  dairy: { EN: 'Dairy / Milk', JA: '乳製品', IT: 'Latticini', FR: 'Produits laitiers', ES: 'Lácteos' },
};

export function buildMultilingualAllergyCard(allergens: readonly string[]): MultilingualAllergyCardData {
  const clean = allergens.length > 0 ? allergens.map((a) => a.trim()).filter(Boolean) : ['Peanuts', 'Shellfish'];
  const listFor = (lang: AllergyLanguageCode) => clean.map((a) => ALLERGEN_LEXICON[a.toLowerCase()]?.[lang] ?? a).join(', ');
  const translations: Record<AllergyLanguageCode, MultilingualAllergyTranslation> = {
    EN: { lang: 'EN', headline: 'SEVERE FOOD ALLERGY ALERT', chefNotice: `Life-threatening allergy to: ${listFor('EN')}. Prevent all cross-contact in utensils and oils.`, allergenListLocal: listFor('EN') },
    JA: { lang: 'JA', headline: '【重要】重度の食物アレルギーがあります', chefNotice: `私は（${listFor('JA')}）に命に関わるアレルギーがあります。調理器具や油の混入も避けてください。`, allergenListLocal: listFor('JA') },
    IT: { lang: 'IT', headline: 'AVVISO: GRAVE ALLERGIA ALIMENTARE', chefNotice: `Ho una grave allergia potenzialmente letale a: ${listFor('IT')}. Evitare ogni contaminazione crociata.`, allergenListLocal: listFor('IT') },
    FR: { lang: 'FR', headline: 'ALERTE : ALLERGIE ALIMENTAIRE SÉVÈRE', chefNotice: `Allergie grave engageant le pronostic vital à : ${listFor('FR')}. Merci d’éviter toute contamination croisée.`, allergenListLocal: listFor('FR') },
    ES: { lang: 'ES', headline: 'ALERTA DE ALERGIA ALIMENTARIA GRAVE', chefNotice: `Tengo una alergia alimentaria potencialmente mortal a: ${listFor('ES')}. Evite toda contaminación cruzada.`, allergenListLocal: listFor('ES') },
  };
  return { allergens: clean, emergencySeverity: 'anaphylaxis_critical', translations, cards: [translations.EN, translations.JA, translations.IT, translations.FR, translations.ES] };
}

export function buildMvcVillaUtilityNote(item: MosaicItem): MvcVillaUtilityNoteData {
  if (item.ring === 1 || item.aboundVilla) return {
    isRing1Villa: true,
    groceryWindow: 'Pre-arrival Villa Grocery Provisioning cutoff 48h prior · Marketplace 06:30–22:00',
    laundrySpec: 'In-villa Bosch washer/dryer + complimentary detergent pods in Master & 1BR suites',
    shuttleCadence: 'Complimentary resort & village shuttle every 20 min (07:00–22:30) from Porte-Cochère',
    lockOffAccessNote: 'Dual RFID keyless entries: 1BR Master + Studio Lock-Off share interconnecting foyer deadbolt',
  };
  return {
    isRing1Villa: false, groceryWindow: '24/7 In-Room Dining & lobby artisanal pantry',
    laundrySpec: 'Same-day valet pressing & laundry pickup before 09:00',
    shuttleCadence: `House car & concierge transfer dispatch (${item.miniMap.driveMin}m to ${item.miniMap.centerLabel})`,
    lockOffAccessNote: 'Single keycard suite entry (ask Front Desk for connecting door availability)',
  };
}
