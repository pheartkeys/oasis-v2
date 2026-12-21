import type { DatabaseSync } from 'node:sqlite';
import type { OasisSqliteStore } from './sqliteStore';

export type SponsoredListingKind = 'promo_deal' | 'sweepstakes' | 'p2p_local_offer' | 'native_ad';

export interface SponsoredListingRow {
  listingId: string;
  tripId: string;
  kind: SponsoredListingKind;
  disclosureLabel: string;
  sponsorName: string;
  payloadJson: string;
  createdAt: number;
}

export interface SweepstakesEntryRow {
  entryId: string;
  sweepstakesId: string;
  tripId: string;
  itemId: string;
  confirmationCode: string;
  noPurchaseAck: boolean;
  enteredAt: number;
}

export interface CustomPartnerCartridgeRow {
  overlayId: string;
  brandName: string;
  schemaVersion: string;
  cartridgeJson: string;
  updatedAt: number;
}

const VALID_LISTING_KINDS = new Set<SponsoredListingKind>([
  'promo_deal',
  'sweepstakes',
  'p2p_local_offer',
  'native_ad',
]);

function assertNonEmpty(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} is required`);
  }
  return value.trim();
}

function assertValidJsonString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} must be a non-empty JSON string`);
  }
  try {
    JSON.parse(value);
  } catch {
    throw new Error(`${field} must be valid JSON`);
  }
  return value;
}

function mapSponsoredListingRow(r: Record<string, unknown>): SponsoredListingRow {
  return {
    listingId: String(r.listing_id),
    tripId: String(r.trip_id),
    kind: String(r.kind) as SponsoredListingKind,
    disclosureLabel: String(r.disclosure_label),
    sponsorName: String(r.sponsor_name),
    payloadJson: String(r.payload_json),
    createdAt: Number(r.created_at),
  };
}

function mapSweepstakesEntryRow(r: Record<string, unknown>): SweepstakesEntryRow {
  return {
    entryId: String(r.entry_id),
    sweepstakesId: String(r.sweepstakes_id),
    tripId: String(r.trip_id),
    itemId: String(r.item_id),
    confirmationCode: String(r.confirmation_code),
    noPurchaseAck: Number(r.no_purchase_ack) !== 0,
    enteredAt: Number(r.entered_at),
  };
}

function mapCustomCartridgeRow(r: Record<string, unknown>): CustomPartnerCartridgeRow {
  return {
    overlayId: String(r.overlay_id),
    brandName: String(r.brand_name),
    schemaVersion: String(r.schema_version),
    cartridgeJson: String(r.cartridge_json),
    updatedAt: Number(r.updated_at),
  };
}

/**
 * Layer 10 SQLite store for `sponsored_listings`, `sweepstakes_entries`,
 * and `custom_partner_cartridges` (schema v9).
 */
export class MarketplaceSqliteStore {
  private readonly db: DatabaseSync;

  constructor(store: OasisSqliteStore) {
    this.db = store.getDatabase();
  }

  public saveSponsoredListing(row: SponsoredListingRow): void {
    const listingId = assertNonEmpty(row.listingId, 'listingId');
    const tripId = assertNonEmpty(row.tripId, 'tripId');
    if (!VALID_LISTING_KINDS.has(row.kind)) {
      throw new Error(`Invalid sponsored listing kind: ${String(row.kind)}`);
    }
    const disclosureLabel = assertNonEmpty(row.disclosureLabel, 'disclosureLabel');
    const sponsorName = assertNonEmpty(row.sponsorName, 'sponsorName');
    const payloadJson = assertValidJsonString(row.payloadJson, 'payloadJson');
    const createdAt = Number.isFinite(row.createdAt) ? Number(row.createdAt) : Date.now();

    this.db
      .prepare(`
        INSERT INTO sponsored_listings (
          listing_id, trip_id, kind, disclosure_label, sponsor_name, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(listing_id) DO UPDATE SET
          trip_id = excluded.trip_id,
          kind = excluded.kind,
          disclosure_label = excluded.disclosure_label,
          sponsor_name = excluded.sponsor_name,
          payload_json = excluded.payload_json,
          created_at = excluded.created_at
      `)
      .run(listingId, tripId, row.kind, disclosureLabel, sponsorName, payloadJson, createdAt);
  }

  public listSponsoredListings(tripId?: string): SponsoredListingRow[] {
    const trimmed = typeof tripId === 'string' ? tripId.trim() : '';
    const rows = (
      trimmed
        ? this.db
            .prepare('SELECT * FROM sponsored_listings WHERE trip_id = ? ORDER BY created_at DESC')
            .all(trimmed)
        : this.db.prepare('SELECT * FROM sponsored_listings ORDER BY created_at DESC').all()
    ) as Array<Record<string, unknown>>;
    return rows.map(mapSponsoredListingRow);
  }

  public deleteSponsoredListing(listingId: string): boolean {
    const trimmed = typeof listingId === 'string' ? listingId.trim() : '';
    if (!trimmed) return false;
    const res = this.db
      .prepare('DELETE FROM sponsored_listings WHERE listing_id = ?')
      .run(trimmed);
    return Number(res.changes ?? 0) > 0;
  }

  public saveSweepstakesEntry(row: SweepstakesEntryRow): void {
    const entryId = assertNonEmpty(row.entryId, 'entryId');
    const sweepstakesId = assertNonEmpty(row.sweepstakesId, 'sweepstakesId');
    const tripId = assertNonEmpty(row.tripId, 'tripId');
    const itemId = assertNonEmpty(row.itemId, 'itemId');
    const confirmationCode = assertNonEmpty(row.confirmationCode, 'confirmationCode');
    const noPurchaseAck = row.noPurchaseAck === undefined ? 1 : row.noPurchaseAck ? 1 : 0;
    const enteredAt = Number.isFinite(row.enteredAt) ? Number(row.enteredAt) : Date.now();

    this.db
      .prepare(`
        INSERT INTO sweepstakes_entries (
          entry_id, sweepstakes_id, trip_id, item_id, confirmation_code, no_purchase_ack, entered_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(entry_id) DO UPDATE SET
          sweepstakes_id = excluded.sweepstakes_id,
          trip_id = excluded.trip_id,
          item_id = excluded.item_id,
          confirmation_code = excluded.confirmation_code,
          no_purchase_ack = excluded.no_purchase_ack,
          entered_at = excluded.entered_at
      `)
      .run(entryId, sweepstakesId, tripId, itemId, confirmationCode, noPurchaseAck, enteredAt);
  }

  public listSweepstakesEntries(tripId?: string): SweepstakesEntryRow[] {
    const trimmed = typeof tripId === 'string' ? tripId.trim() : '';
    const rows = (
      trimmed
        ? this.db
            .prepare('SELECT * FROM sweepstakes_entries WHERE trip_id = ? ORDER BY entered_at DESC')
            .all(trimmed)
        : this.db.prepare('SELECT * FROM sweepstakes_entries ORDER BY entered_at DESC').all()
    ) as Array<Record<string, unknown>>;
    return rows.map(mapSweepstakesEntryRow);
  }

  public saveCustomCartridge(row: CustomPartnerCartridgeRow): void {
    const overlayId = assertNonEmpty(row.overlayId, 'overlayId');
    const brandName = assertNonEmpty(row.brandName, 'brandName');
    const schemaVersion = assertNonEmpty(row.schemaVersion, 'schemaVersion');
    const cartridgeJson = assertValidJsonString(row.cartridgeJson, 'cartridgeJson');
    const updatedAt = Number.isFinite(row.updatedAt) ? Number(row.updatedAt) : Date.now();

    this.db
      .prepare(`
        INSERT INTO custom_partner_cartridges (
          overlay_id, brand_name, schema_version, cartridge_json, updated_at
        ) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(overlay_id) DO UPDATE SET
          brand_name = excluded.brand_name,
          schema_version = excluded.schema_version,
          cartridge_json = excluded.cartridge_json,
          updated_at = excluded.updated_at
      `)
      .run(overlayId, brandName, schemaVersion, cartridgeJson, updatedAt);
  }

  public listCustomCartridges(): CustomPartnerCartridgeRow[] {
    const rows = this.db
      .prepare('SELECT * FROM custom_partner_cartridges ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapCustomCartridgeRow);
  }

  public deleteCustomCartridge(overlayId: string): boolean {
    const trimmed = typeof overlayId === 'string' ? overlayId.trim() : '';
    if (!trimmed) return false;
    const res = this.db
      .prepare('DELETE FROM custom_partner_cartridges WHERE overlay_id = ?')
      .run(trimmed);
    return Number(res.changes ?? 0) > 0;
  }
}
