import { describe, expect, it } from 'vitest';
import {
  CrdtPrivacyError,
  EphemeralPresenceHub,
  MultiDocTripRoom,
  pairwiseDmDocId,
  wrapBackstageOnly,
  type CrdtActor,
} from '@oasis/shared';

describe('Topological 4-Scope Multi-Doc Yjs CRDT Privacy & Ephemeral Presence', () => {
  const advisorOrganizer: CrdtActor = {
    peerId: 'elena-advisor',
    displayName: 'Elena Vance',
    role: 'Organizer',
    archetype: 'travel_agent',
  };
  const editorMaya: CrdtActor = {
    peerId: 'maya-member',
    displayName: 'Maya Lin',
    role: 'Editor',
    archetype: 'vo_ts_vc_member',
  };
  const editorAlex: CrdtActor = {
    peerId: 'alex-peer',
    displayName: 'Alex Rivera',
    role: 'Editor',
    archetype: 'solo_in_group',
  };
  const viewerMarcus: CrdtActor = {
    peerId: 'marcus-viewer',
    displayName: 'Marcus',
    role: 'Viewer',
    archetype: 'solo_in_group',
  };

  function makeRoom() {
    return new MultiDocTripRoom({
      tripId: 'trip-maui-priv',
      title: 'Maui Villa',
      destination: 'Maui, HI',
      dates: 'Jul 12–19, 2027',
      constitution: { goals: ['Anniversary', 'Culinary'], pace: 0.4 },
    });
  }

  it('isolates advisorBackstageDoc strictly from non-advisor peers with zero byte leakage into publicRoomDoc', () => {
    const room = makeRoom();
    const secretMarker = 'SECRET_NET_RATE_814_COMM_16PCT_INTERNAL_NOTE';

    room.setBackstageFinancials(
      advisorOrganizer,
      'mvc-maui-ocean-club',
      wrapBackstageOnly({
        commissionPercent: 16,
        grossClientRate: 3850,
        netRate: 3120,
        agencyMarkup: 250,
        hostSplitPercent: 85,
        gdsBookingClass: 'STARS-VIP',
        consortiumProgram: 'Marriott STARS',
        clientConsortiumPerks: ['Daily Breakfast', '$100 Credit'],
        internalSupplierNotes: secretMarker,
      }),
    );

    // Non-advisors and Viewers are strictly blocked from reading or exporting advisorBackstageDoc
    expect(() => room.getBackstageFinancials(editorMaya, 'mvc-maui-ocean-club')).toThrow(CrdtPrivacyError);
    expect(() => room.getBackstageFinancials(viewerMarcus, 'mvc-maui-ocean-club')).toThrow(CrdtPrivacyError);
    expect(() => room.exportScopedUpdate('advisor_backstage', editorMaya)).toThrow(CrdtPrivacyError);

    // Binary publicRoomDoc update contains ZERO bytes of confidential backstage strings
    const publicBytes = room.exportScopedUpdate('public_room', viewerMarcus);
    const decodedPublic = Buffer.from(publicBytes).toString('utf8');
    expect(decodedPublic).not.toContain(secretMarker);
    expect(decodedPublic).not.toContain('STARS-VIP');
    expect(decodedPublic).not.toContain('commissionPercent');

    // Authorized Advisor can replicate advisorBackstageDoc cleanly to another advisor peer
    const b2bUpdate = room.exportScopedUpdate('advisor_backstage', advisorOrganizer);
    const mirror = makeRoom();
    mirror.applyScopedUpdate('advisor_backstage', b2bUpdate, advisorOrganizer);
    expect(mirror.getBackstageFinancials(advisorOrganizer, 'mvc-maui-ocean-club')).not.toBeNull();

    room.destroy();
    mirror.destroy();
  });

  it('isolates pairwiseDmDocs (Shuttle Diplomacy & +surprise_element) with zero sender-ID leak in publicRoomDoc', () => {
    const room = makeRoom();

    // Alex whispers private comfort ceiling to @oasis
    const whisper = room.sendDirectMessage(editorAlex, '@oasis', {
      body: 'Please keep my nightly ceiling under $240 without telling anyone.',
      whisperCapUsd: 240,
    });
    expect(whisper.docId).toBe(pairwiseDmDocId('trip-maui-priv', editorAlex.peerId, '@oasis'));

    // Maya sends a +surprise_element plan in 1:1 DM to Elena
    room.sendDirectMessage(editorMaya, advisorOrganizer.peerId, {
      body: 'Secret sunset yacht charter surprise for Alex!',
      isSurpriseElement: true,
      hiddenFromUserIds: [editorAlex.peerId],
    });

    // Public room receives ONLY derived scalar anonymousComfortCap (240) with ZERO sender ID or DM text!
    expect(room.getPublicSnapshot().anonymousComfortCap).toBe(240);
    const publicRaw = Buffer.from(room.exportScopedUpdate('public_room', viewerMarcus)).toString('utf8');
    expect(publicRaw).not.toContain('alex-peer');
    expect(publicRaw).not.toContain('without telling anyone');
    expect(publicRaw).not.toContain('sunset yacht charter surprise');

    // Third parties cannot read or export pairwiseDmDocs
    expect(() => room.readDirectMessages(viewerMarcus, editorAlex.peerId, '@oasis')).toThrow(CrdtPrivacyError);
    expect(() => room.readDirectMessages(editorAlex, editorMaya.peerId, advisorOrganizer.peerId)).toThrow(CrdtPrivacyError);
    expect(() =>
      room.exportScopedUpdate('pairwise_dm', viewerMarcus, [editorAlex.peerId, '@oasis']),
    ).toThrow(CrdtPrivacyError);

    // Authorized DM participants can read their own isolated channel
    expect(room.readDirectMessages(editorAlex, editorAlex.peerId, '@oasis').length).toBe(1);
    expect(room.readDirectMessages(editorMaya, editorMaya.peerId, advisorOrganizer.peerId).length).toBe(1);

    room.destroy();
  });

  it('enforces Organizer/Editor/Viewer mutation guards, localEnclaveStore isolation, Yjs compaction, and presence throttle', () => {
    const room = makeRoom();

    // Viewer cannot mutate publicRoomDoc
    expect(() => room.castVote(viewerMarcus, 'mvc-maui-ocean-club', 'upvote')).toThrow(CrdtPrivacyError);
    expect(() => room.updatePublicMeta(viewerMarcus, { title: 'Hacked' })).toThrow(CrdtPrivacyError);

    // Editor can cast votes & comment; compaction preserves full state
    for (let i = 0; i < 12; i++) {
      room.castVote(editorMaya, 'mvc-maui-ocean-club', i % 2 === 0 ? 'upvote' : 'clear');
    }
    room.castVote(editorMaya, 'mvc-maui-ocean-club', 'upvote');
    room.addCardComment(editorMaya, 'mvc-maui-ocean-club', 'Great oceanfront lock-off!');

    const compacted = room.compactPublicDoc();
    expect(compacted.afterBytes).toBeGreaterThan(0);
    expect(compacted.afterBytes).toBeLessThanOrEqual(compacted.beforeBytes);
    expect(room.getPublicSnapshot().votes['mvc-maui-ocean-club']?.upvotes).toContain(editorMaya.peerId);

    // Local enclave stores opaque tokens & private medical notes strictly outside CRDT
    const tok = room.addLocalPaymentToken('escrow_9944ab');
    room.addLocalEnclaveNote('Severe peanut allergy + roll-in shower needed');
    expect(room.getLocalEnclaveSnapshot().paymentTokens).toEqual([tok]);
    const pubStr = Buffer.from(room.exportScopedUpdate('public_room', editorMaya)).toString('utf8');
    expect(pubStr).not.toContain('escrow_9944ab');
    expect(pubStr).not.toContain('Severe peanut allergy');

    // EphemeralPresenceHub 30-60Hz throttle & simulated co-planners (Sarah & Marcus)
    const hub = new EphemeralPresenceHub(25);
    expect(
      hub.publishLocalPresence(
        {
          peerId: 'maya',
          displayName: 'Maya',
          avatarColor: '#F59E0B',
          role: 'Organizer',
          archetype: 'vo_ts_vc_member',
          cursor: { worldX: 100, worldY: 200 },
          viewportBounds: null,
          currentLod: 'LOD 1',
          focusedItemId: null,
          hoverId: null,
          updatedAt: 1000,
        },
        1000,
      ),
    ).toBe(true);
    // Immediate 5ms duplicate throttled
    expect(
      hub.publishLocalPresence(
        {
          peerId: 'maya',
          displayName: 'Maya',
          avatarColor: '#F59E0B',
          role: 'Organizer',
          archetype: 'vo_ts_vc_member',
          cursor: { worldX: 105, worldY: 205 },
          viewportBounds: null,
          currentLod: 'LOD 1',
          focusedItemId: null,
          hoverId: null,
          updatedAt: 1005,
        },
        1005,
      ),
    ).toBe(false);

    hub.setSimulateCoPlanners(true);
    const simNames = hub.listPeers().map((p) => p.displayName);
    expect(simNames).toContain('Sarah');
    expect(simNames).toContain('Marcus');
    hub.dispose();
    room.destroy();
  });
});
