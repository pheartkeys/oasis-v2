import {
  markFrontstageSafe,
  toFrontstageSafeItem,
  type FrontstageSafe,
  type MosaicItem,
  type TripSegment,
} from '../types';
import { filterVisibleForViewer, type SurprisePlanRecord } from './groupMediator';

export interface ParsedIcsEvent {
  uid: string;
  summary: string;
  dtstart: string;
  dtend: string;
  location: string;
}

export interface ReadOnlyWebShareSnapshotPayload {
  schemaVersion: '2.0.0';
  tripId: string;
  title: string;
  destination: string;
  dates: string;
  activeBranchId: string;
  exportedAt: string;
  segments: TripSegment[];
  items: Array<FrontstageSafe<Omit<MosaicItem, 'advisorBackstage'>>>;
}

export interface OasisWorkspaceArchivePayload {
  schemaVersion: '2.0.0';
  tripId: string;
  title: string;
  exportedAt: string;
  destination?: string;
  dates?: string;
  segments: TripSegment[];
  items?: Array<Omit<MosaicItem, 'advisorBackstage'>>;
  metadata?: Record<string, unknown>;
}

interface EncryptedOasisEnvelope {
  magic: 'OAS2';
  version: 2;
  alg: 'PBKDF2-AES-256-GCM';
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
}

const PBKDF2_ITERATIONS = 60_000;

const escapeIcs = (v: string): string => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const unescapeIcs = (v: string): string => v.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
const escapeHtml = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function formatIcsLocalDateTime(raw: string, fallbackTime: string): string {
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return `${m[1]}${m[2]}${m[3]}T${m[4] && m[5] ? `${m[4]}${m[5]}${m[6] ?? '00'}` : fallbackTime}`;
  const d = new Date(raw);
  if (!Number.isNaN(d.getTime())) {
    return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}T${fallbackTime}`;
  }
  return `20260718T${fallbackTime}`;
}

/** Exports trip segments to RFC-5545 `VCALENDAR` (CRLF `\r\n`), masking hidden surprises for `viewerUserId`. */
export function exportTripToIcs(params: {
  tripId: string;
  title: string;
  timezone?: string;
  segments: readonly TripSegment[];
  surprises?: readonly SurprisePlanRecord[];
  viewerUserId?: string;
}): string {
  const tz = params.timezone?.trim() || 'UTC';
  const visible = filterVisibleForViewer(params.segments, params.surprises ?? [], params.viewerUserId);
  const dtstamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Oasis Travel OS v2//EN', 'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcs(params.title)}`, `X-WR-TIMEZONE:${escapeIcs(tz)}`,
  ];

  for (const seg of visible) {
    const desc = `Tier: ${seg.selectedTierName} | Guests: ${seg.guests} | Effective Cost: $${seg.effectiveCost} | ${seg.refundable ? 'Refundable' : 'Non-refundable'}`;
    lines.push(
      'BEGIN:VEVENT', `UID:${seg.id}@oasis-v2.local`, `DTSTAMP:${dtstamp}`,
      `DTSTART;TZID=${tz}:${formatIcsLocalDateTime(seg.checkIn, '150000')}`,
      `DTEND;TZID=${tz}:${formatIcsLocalDateTime(seg.checkOut, '110000')}`,
      `SUMMARY:${escapeIcs(seg.title)}`, `LOCATION:${escapeIcs(seg.location)}`, `DESCRIPTION:${escapeIcs(desc)}`, 'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR', '');
  return lines.join('\r\n');
}

export function parseExportedIcsEvents(icsText: string): ParsedIcsEvent[] {
  const lines = icsText.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const events: ParsedIcsEvent[] = [];
  let cur: ParsedIcsEvent | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = { uid: '', summary: '', dtstart: '', dtend: '', location: '' }; continue; }
    if (line === 'END:VEVENT') { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).split(';')[0].toUpperCase();
    const val = unescapeIcs(line.slice(idx + 1));
    if (key === 'UID') cur.uid = val;
    else if (key === 'SUMMARY') cur.summary = val;
    else if (key === 'DTSTART') cur.dtstart = val;
    else if (key === 'DTEND') cur.dtend = val;
    else if (key === 'LOCATION') cur.location = val;
  }
  return events;
}

function buildDeterministicQrSvg(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const cells: string[] = [];
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const corner = (r < 2 && c < 2) || (r < 2 && c > 4) || (r > 4 && c < 2);
      if (corner || (((h >>> ((r * 7 + c) % 29)) & 1) === 1)) {
        cells.push(`<rect x="${c * 6 + 4}" y="${r * 6 + 4}" width="5" height="5" fill="#0f172a"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50" viewBox="0 0 50 50" role="img" aria-label="QR Pass ${escapeHtml(seed)}"><rect width="50" height="50" fill="#ffffff" stroke="#cbd5e1"/>${cells.join('')}</svg>`;
}

/** Printable HTML trip brief with `@media print` CSS, inline QR SVGs, PNRs, local taxi cards, and stripped backstage data. */
export function exportPrintableTripBriefHtml(params: {
  tripId: string;
  title: string;
  destination: string;
  dates: string;
  segments: readonly TripSegment[];
  items: readonly MosaicItem[];
  allergyCardText?: string;
  surprises?: readonly SurprisePlanRecord[];
  viewerUserId?: string;
}): string {
  const surprises = params.surprises ?? [];
  const visibleSegments = filterVisibleForViewer(params.segments, surprises, params.viewerUserId);
  const safeItems = filterVisibleForViewer(params.items, surprises, params.viewerUserId).map((i) => toFrontstageSafeItem(i));
  const itemById = new Map(safeItems.map((i) => [i.id, i]));

  const cards = visibleSegments.map((seg) => {
    const matched = itemById.get(seg.itemId);
    const qrCode = matched?.specs.qrPassCode ?? `OASIS-${seg.id.slice(-6).toUpperCase()}`;
    const taxi = matched?.specs.localTaxiAddress ?? seg.location;
    const concierge = matched ? `${matched.specs.conciergeName} (${matched.specs.conciergePhone})` : 'Oasis 24/7 Desk (+1-800-555-0199)';
    return `<article class="seg-card"><div class="seg-qr">${buildDeterministicQrSvg(qrCode)}</div><div><h2>${escapeHtml(seg.title)}</h2><p><strong>Dates:</strong> ${escapeHtml(seg.checkIn)} &rarr; ${escapeHtml(seg.checkOut)} &middot; <strong>PNR / Pass:</strong> ${escapeHtml(qrCode)}</p><p><strong>Location:</strong> ${escapeHtml(seg.location)} &middot; <strong>Tier:</strong> ${escapeHtml(seg.selectedTierName)}</p><p><strong>Local Taxi Card:</strong> ${escapeHtml(taxi)}</p><p><strong>Concierge:</strong> ${escapeHtml(concierge)}</p></div></article>`;
  }).join('\n');

  const allergy = params.allergyCardText
    ? `<section class="allergy-box"><h2>Multilingual Allergy &amp; Dietary Card</h2><pre>${escapeHtml(params.allergyCardText)}</pre></section>`
    : '';

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(params.title)} — Oasis Trip Brief</title><style>body{font-family:system-ui,-apple-system,sans-serif;color:#0f172a;margin:24px;line-height:1.45}.seg-card{display:flex;gap:14px;border:1px solid #cbd5e1;border-radius:10px;padding:12px;margin:12px 0;break-inside:avoid}.allergy-box{border:2px solid #b91c1c;background:#fef2f2;padding:12px;border-radius:8px;margin-top:16px}.emergency{border-top:1px solid #cbd5e1;margin-top:20px;padding-top:12px;font-size:13px}@media print{body{margin:10mm}.seg-card,.allergy-box{page-break-inside:avoid}}</style></head><body><header><h1>${escapeHtml(params.title)}</h1><p>${escapeHtml(params.destination)} &middot; ${escapeHtml(params.dates)} &middot; Trip ID: ${escapeHtml(params.tripId)}</p></header><main>${cards || '<p>No confirmed segments yet.</p>'}${allergy}</main><footer class="emergency"><strong>Emergency Contacts:</strong> Local Emergency 112 / 911 &middot; Oasis Travel OS Support +1-800-555-0199</footer></body></html>`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
  }
  return globalThis.btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = globalThis.atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/** Produces a `FrontstageSafe` read-only web share snapshot and compact `oasis://snapshot?...` URI. */
export function exportReadOnlyWebShareSnapshot(params: {
  tripId: string;
  title: string;
  destination: string;
  dates: string;
  segments: readonly TripSegment[];
  items: readonly MosaicItem[];
  activeBranchId?: string;
  surprises?: readonly SurprisePlanRecord[];
  viewerUserId?: string;
}): { snapshot: FrontstageSafe<ReadOnlyWebShareSnapshotPayload>; shareUri: string } {
  const surprises = params.surprises ?? [];
  const snapshot = markFrontstageSafe<ReadOnlyWebShareSnapshotPayload>({
    schemaVersion: '2.0.0', tripId: params.tripId, title: params.title, destination: params.destination,
    dates: params.dates, activeBranchId: params.activeBranchId ?? 'main', exportedAt: new Date().toISOString(),
    segments: filterVisibleForViewer(params.segments, surprises, params.viewerUserId),
    items: filterVisibleForViewer(params.items, surprises, params.viewerUserId).map((i) => toFrontstageSafeItem(i)),
  });
  const encoded = bytesToBase64(new TextEncoder().encode(JSON.stringify(snapshot))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return { snapshot, shareUri: `oasis://snapshot?tripId=${encodeURIComponent(params.tripId)}&data=${encoded}` };
}

async function deriveArchiveAesKey(passphrase: string, salt: Uint8Array, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('WebCrypto SubtleCrypto API is unavailable in this runtime');
  const baseKey = await subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt: salt.buffer as ArrayBuffer, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage],
  );
}

/** Encrypts an Oasis workspace archive via isomorphic WebCrypto (`PBKDF2` SHA-256 60,000 iters -> `AES-256-GCM`). */
export async function exportEncryptedOasisArchive(payload: OasisWorkspaceArchivePayload, passphrase: string): Promise<string> {
  if (!passphrase) throw new Error('Passphrase is required to encrypt an .oasis archive');
  const salt = new Uint8Array(new ArrayBuffer(16));
  const iv = new Uint8Array(new ArrayBuffer(12));
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);
  const aesKey = await deriveArchiveAesKey(passphrase, salt, 'encrypt');
  const encryptedBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    aesKey,
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  const envelope: EncryptedOasisEnvelope = {
    magic: 'OAS2', version: 2, alg: 'PBKDF2-AES-256-GCM',
    saltB64: bytesToBase64(salt), ivB64: bytesToBase64(iv), ciphertextB64: bytesToBase64(new Uint8Array(encryptedBuf)),
  };
  return JSON.stringify(envelope);
}

/** Validates `OAS2` envelope and decrypts `.oasis` workspace archive; throws cleanly on wrong passphrase or tampering. */
export async function restoreEncryptedOasisArchive(archiveText: string, passphrase: string): Promise<OasisWorkspaceArchivePayload> {
  if (!passphrase) throw new Error('Passphrase is required to restore an .oasis archive');
  let parsed: Partial<EncryptedOasisEnvelope>;
  try {
    parsed = JSON.parse(archiveText) as Partial<EncryptedOasisEnvelope>;
  } catch {
    throw new Error('Invalid .oasis archive: malformed JSON envelope');
  }
  if (
    parsed.magic !== 'OAS2' || parsed.version !== 2 || parsed.alg !== 'PBKDF2-AES-256-GCM' ||
    typeof parsed.saltB64 !== 'string' || typeof parsed.ivB64 !== 'string' || typeof parsed.ciphertextB64 !== 'string'
  ) {
    throw new Error('Invalid .oasis archive: unrecognized OAS2 magic header or algorithm');
  }
  try {
    const salt = base64ToBytes(parsed.saltB64);
    const iv = base64ToBytes(parsed.ivB64);
    const ciphertext = base64ToBytes(parsed.ciphertextB64);
    const aesKey = await deriveArchiveAesKey(passphrase, salt, 'decrypt');
    const decryptedBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      aesKey,
      ciphertext.buffer as ArrayBuffer,
    );
    return JSON.parse(new TextDecoder().decode(decryptedBuf)) as OasisWorkspaceArchivePayload;
  } catch {
    throw new Error('Failed to decrypt .oasis archive: invalid passphrase or tampered ciphertext');
  }
}
