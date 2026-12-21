import type Electron from 'electron';
import type {
  CustomPartnerCartridgeRow,
  MarketplaceSqliteStore,
  SponsoredListingRow,
  SweepstakesEntryRow,
} from '../marketplaceStore';

export interface RegisterMarketplaceIpcHandlersParams {
  ipcMain: Pick<Electron.IpcMain, 'handle'>;
  store: MarketplaceSqliteStore;
}

export type SaveSponsoredListingRequest = Partial<SponsoredListingRow> & {
  payload?: Record<string, unknown>;
};

export type SaveCustomCartridgeRequest = Partial<CustomPartnerCartridgeRow> & {
  cartridge?: Record<string, unknown>;
};

function formatError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Registers Layer 10 Desktop IPC handlers for Sponsored Marketplace Listings,
 * Sweepstakes Entries (`oasis:marketplace:*`), and Custom Partner Cartridges (`oasis:cartridges:*`).
 */
export function registerMarketplaceIpcHandlers(params: RegisterMarketplaceIpcHandlersParams): void {
  const { ipcMain, store } = params;

  ipcMain.handle('oasis:marketplace:listListings', (_ev, req?: string | { tripId?: string }) => {
    const tripId = (typeof req === 'string' ? req : req?.tripId)?.trim() || undefined;
    return store.listSponsoredListings(tripId);
  });

  ipcMain.handle('oasis:marketplace:saveListing', (_ev, req?: SaveSponsoredListingRequest) => {
    if (!req?.listingId || !req?.tripId || !req?.kind || !req?.disclosureLabel || !req?.sponsorName) {
      return {
        ok: false,
        error: 'listingId, tripId, kind, disclosureLabel, and sponsorName are required',
      };
    }
    try {
      const record: SponsoredListingRow = {
        listingId: req.listingId.trim(),
        tripId: req.tripId.trim(),
        kind: req.kind,
        disclosureLabel: req.disclosureLabel.trim(),
        sponsorName: req.sponsorName.trim(),
        payloadJson: req.payloadJson?.trim() || JSON.stringify(req.payload ?? {}),
        createdAt: Number.isFinite(req.createdAt) ? Number(req.createdAt) : Date.now(),
      };
      store.saveSponsoredListing(record);
      return { ok: true, listingId: record.listingId, listing: record };
    } catch (err) {
      return { ok: false, error: formatError(err) };
    }
  });

  ipcMain.handle('oasis:marketplace:deleteListing', (_ev, req?: string | { listingId?: string }) => {
    const listingId = (typeof req === 'string' ? req : req?.listingId)?.trim() ?? '';
    if (!listingId) return { ok: false, deleted: false, error: 'listingId is required' };
    return { ok: true, listingId, deleted: store.deleteSponsoredListing(listingId) };
  });

  ipcMain.handle('oasis:marketplace:saveSweepstakesEntry', (_ev, req?: Partial<SweepstakesEntryRow>) => {
    if (!req?.entryId || !req?.sweepstakesId || !req?.tripId || !req?.itemId || !req?.confirmationCode) {
      return {
        ok: false,
        error: 'entryId, sweepstakesId, tripId, itemId, and confirmationCode are required',
      };
    }
    try {
      const record: SweepstakesEntryRow = {
        entryId: req.entryId.trim(),
        sweepstakesId: req.sweepstakesId.trim(),
        tripId: req.tripId.trim(),
        itemId: req.itemId.trim(),
        confirmationCode: req.confirmationCode.trim(),
        noPurchaseAck: req.noPurchaseAck === undefined ? true : Boolean(req.noPurchaseAck),
        enteredAt: Number.isFinite(req.enteredAt) ? Number(req.enteredAt) : Date.now(),
      };
      store.saveSweepstakesEntry(record);
      return { ok: true, entryId: record.entryId, entry: record };
    } catch (err) {
      return { ok: false, error: formatError(err) };
    }
  });

  ipcMain.handle('oasis:marketplace:listSweepstakesEntries', (_ev, req?: string | { tripId?: string }) => {
    const tripId = (typeof req === 'string' ? req : req?.tripId)?.trim() || undefined;
    return store.listSweepstakesEntries(tripId);
  });

  ipcMain.handle('oasis:cartridges:listCustom', () => store.listCustomCartridges());

  ipcMain.handle('oasis:cartridges:saveCustom', (_ev, req?: SaveCustomCartridgeRequest) => {
    if (!req?.overlayId || !req?.brandName || !req?.schemaVersion) {
      return { ok: false, error: 'overlayId, brandName, and schemaVersion are required' };
    }
    try {
      const record: CustomPartnerCartridgeRow = {
        overlayId: req.overlayId.trim(),
        brandName: req.brandName.trim(),
        schemaVersion: req.schemaVersion.trim(),
        cartridgeJson: req.cartridgeJson?.trim() || JSON.stringify(req.cartridge ?? {}),
        updatedAt: Number.isFinite(req.updatedAt) ? Number(req.updatedAt) : Date.now(),
      };
      store.saveCustomCartridge(record);
      return { ok: true, overlayId: record.overlayId, cartridge: record };
    } catch (err) {
      return { ok: false, error: formatError(err) };
    }
  });

  ipcMain.handle('oasis:cartridges:deleteCustom', (_ev, req?: string | { overlayId?: string }) => {
    const overlayId = (typeof req === 'string' ? req : req?.overlayId)?.trim() ?? '';
    if (!overlayId) return { ok: false, deleted: false, error: 'overlayId is required' };
    return { ok: true, overlayId, deleted: store.deleteCustomCartridge(overlayId) };
  });
}
