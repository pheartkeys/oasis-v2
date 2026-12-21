import { describe, expect, it } from 'vitest';
import {
  CATALOG_ITEMS,
  createSurprisePlan,
  exportEncryptedOasisArchive,
  exportPrintableTripBriefHtml,
  exportReadOnlyWebShareSnapshot,
  exportTripToIcs,
  parseExportedIcsEvents,
  restoreEncryptedOasisArchive,
  type TripSegment,
} from '@oasis/shared';

const EXPORT_SEGMENTS: TripSegment[] = [
  {
    id: 'seg-maui-villa',
    tripId: 'trip-maui',
    itemId: CATALOG_ITEMS[0].id,
    title: CATALOG_ITEMS[0].title,
    vertical: CATALOG_ITEMS[0].vertical,
    ring: CATALOG_ITEMS[0].ring,
    location: CATALOG_ITEMS[0].location,
    checkIn: '2027-07-12T15:00:00',
    checkOut: '2027-07-17T11:00:00',
    guests: 4,
    price: CATALOG_ITEMS[0].price,
    effectiveCost: CATALOG_ITEMS[0].effectiveCost,
    selectedTierName: '2BR Lock-Off',
    refundable: true,
    pinnedAt: 1700000000000,
  },
  {
    id: 'seg-secret-dinner',
    tripId: 'trip-maui',
    itemId: CATALOG_ITEMS[1].id,
    title: 'Secret Anniversary Yacht Dinner',
    vertical: 'experience',
    ring: 3,
    location: 'Wailea, Maui',
    checkIn: '2027-07-14T18:30:00',
    checkOut: '2027-07-14T21:30:00',
    guests: 2,
    price: 950,
    effectiveCost: 950,
    selectedTierName: 'Private Charter',
    refundable: true,
    pinnedAt: 1700000001000,
  },
];

describe('Layer 5 — Outbound Artifact Exports (.ics, Printable Frontstage HTML Brief, Web Share Snapshot & Encrypted .oasis Archive)', () => {
  it('exports RFC-5545 timezone-accurate .ics calendar feeds and masks hidden surprises for masked viewers', () => {
    const surprise = createSurprisePlan({
      itemId: CATALOG_ITEMS[1].id,
      segmentId: 'seg-secret-dinner',
      title: 'Secret Anniversary Yacht Dinner',
      organizerId: 'user-maya',
      hiddenFromUserIds: ['user-alex'],
    });

    const icsForAlex = exportTripToIcs({
      tripId: 'trip-maui',
      title: 'Maui Villa & Island Hop',
      timezone: 'Pacific/Honolulu',
      segments: EXPORT_SEGMENTS,
      surprises: [surprise],
      viewerUserId: 'user-alex',
    });

    expect(icsForAlex).toContain('BEGIN:VCALENDAR\r\n');
    expect(icsForAlex).toContain('DTSTART;TZID=Pacific/Honolulu:20270712T150000');
    expect(icsForAlex).toContain('END:VCALENDAR');
    const parsedAlex = parseExportedIcsEvents(icsForAlex);
    expect(parsedAlex).toHaveLength(1);
    expect(parsedAlex[0].summary).not.toContain('Secret Anniversary');

    const icsForMaya = exportTripToIcs({
      tripId: 'trip-maui',
      title: 'Maui Villa & Island Hop',
      timezone: 'Pacific/Honolulu',
      segments: EXPORT_SEGMENTS,
      surprises: [surprise],
      viewerUserId: 'user-maya',
    });
    expect(parseExportedIcsEvents(icsForMaya)).toHaveLength(2);
  });

  it('produces strictly FrontstageSafe printable HTML/PDF brief and Read-Only Web Share Snapshot with zero BackstageOnly leaks', () => {
    const html = exportPrintableTripBriefHtml({
      tripId: 'trip-maui',
      title: 'Maui Villa & Island Hop',
      destination: 'Maui, Hawaii',
      dates: 'Jul 12–17, 2027',
      segments: EXPORT_SEGMENTS,
      items: CATALOG_ITEMS.slice(0, 4),
      allergyCardText: 'SEVERE ALLERGY: Tree nuts & shellfish',
    });

    expect(html).toContain('@media print');
    expect(html).toContain('<svg');
    expect(html).toContain('SEVERE ALLERGY');
    expect(html).not.toContain('commissionPercent');
    expect(html).not.toContain('agencyMarkup');
    expect(html).not.toContain('advisorBackstage');

    const share = exportReadOnlyWebShareSnapshot({
      tripId: 'trip-maui',
      title: 'Maui Villa & Island Hop',
      destination: 'Maui, Hawaii',
      dates: 'Jul 12–17, 2027',
      segments: EXPORT_SEGMENTS,
      items: CATALOG_ITEMS.slice(0, 4),
      activeBranchId: 'main',
    });
    expect(share.shareUri.startsWith('oasis://snapshot?')).toBe(true);
    const snapStr = JSON.stringify(share.snapshot);
    expect(snapStr).not.toContain('advisorBackstage');
    expect(snapStr).not.toContain('commissionPercent');
  });

  it('encrypts and losslessly restores .oasis AES-256-GCM workspace archives and rejects wrong passphrases', async () => {
    const payload = {
      schemaVersion: '2.0.0' as const,
      tripId: 'trip-maui',
      title: 'Maui Villa & Island Hop',
      destination: 'Maui, Hawaii',
      dates: 'Jul 12–17, 2027',
      exportedAt: '2027-07-01T12:00:00Z',
      segments: EXPORT_SEGMENTS,
      metadata: { branch: 'main', travelerCount: 4 },
    };

    const archive = await exportEncryptedOasisArchive(payload, 'oasis-secret-passphrase-2027');
    expect(archive).toContain('"magic":"OAS2"');
    expect(archive).not.toContain('Secret Anniversary Yacht Dinner');

    const restored = await restoreEncryptedOasisArchive(archive, 'oasis-secret-passphrase-2027');
    expect(restored.tripId).toBe('trip-maui');
    expect(restored.segments).toHaveLength(2);
    expect(restored.segments[1].title).toBe('Secret Anniversary Yacht Dinner');

    await expect(restoreEncryptedOasisArchive(archive, 'wrong-passphrase')).rejects.toThrow();
  });
});
