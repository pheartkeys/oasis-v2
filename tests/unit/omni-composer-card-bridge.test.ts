import { beforeEach, describe, expect, it } from 'vitest';
import {
  CATALOG_ITEMS,
  publicRoomDocId,
  type CrdtActor,
} from '@oasis/shared';
import {
  dropTokenToTripDock,
  executeCardTransferCommand,
  postBridgedCardComment,
  pullTokenToSpatialGrid,
  replyToBridgedThreadMessage,
  shareCardToTarget,
} from '../../apps/web-pwa/src/components/composer/cardChatBridge';
import { submitOmniComposerInput } from '../../apps/web-pwa/src/components/composer/composerIntentRouter';
import {
  ingestOmnichannelPayload,
  OMNICHANNEL_PRESETS,
  parseAndIngestShareUri,
} from '../../apps/web-pwa/src/components/composer/omnichannelIntake';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { useGovernanceUiStore } from '../../apps/web-pwa/src/state/useGovernanceUiStore';
import { useSpatialStore } from '../../apps/web-pwa/src/state/useSpatialStore';

describe('Unified OmniComposer, Private 1:1 DM Anonymity, Bi-Directional Card <-> Thread Bridge & Omnichannel Intake', () => {
  beforeEach(() => {
    useTripRegistryStore.getState().resetForTesting();
    useGovernanceUiStore.getState().clearGuideHighlights();
    useGovernanceUiStore.getState().clearStagedCardTokens();
    useGovernanceUiStore.getState().setActiveComposerTarget('grid:@oasis');
  });

  it('isolates private 1:1 DM @oasis comfort-cap whispers in pairwiseDmDocs with zero sender leak in publicRoomDoc or #trip-general', async () => {
    // Active trip owned by Maya; Alex submits a private 1:1 DM whisper to @oasis on Maya's trip room
    const rt = useTripRegistryStore.getState().getActiveRuntime();
    const result = await submitOmniComposerInput({
      text: 'Keep my max under $240/nt please, money is tight this quarter',
      target: 'dm:@oasis',
    });
    expect(result.route).toBe('shuttle_whisper');

    // PublicRoomDoc receives ONLY the anonymous derived comfort cap scalar (240)
    const snap = rt.multiDoc.getPublicSnapshot();
    expect(snap.anonymousComfortCap).toBe(240);

    // Public room CRDT bytes MUST NOT contain raw whisper text, sender identity, or Maya's name!
    const publicActor: CrdtActor = { peerId: 'user-maya', role: 'Organizer', archetype: 'vo_ts_vc_member' };
    const pubBytes = rt.multiDoc.exportScopedUpdate('public_room', publicActor);
    const pubDecoded = Buffer.from(pubBytes).toString('utf8');
    expect(pubDecoded).not.toContain('Maya Lin');
    expect(pubDecoded).not.toContain('money is tight');
    expect(pubDecoded).not.toContain('whisperCapUsd');

    // #trip-general shows neutral group comfort notice with ZERO sender identity
    const generalMsgs = rt.multiDoc.listChannelMessages('#trip-general');
    expect(generalMsgs.some((m) => m.body.includes('$240') && !m.body.includes('Maya'))).toBe(true);

    // Meanwhile Maya <-> @oasis pairwise DM contains the private whisper and @oasis reply
    const dms = rt.multiDoc.readDirectMessages(publicActor, 'user-maya', '@oasis');
    expect(dms.length).toBeGreaterThanOrEqual(2);
    expect(dms[0].whisperCapUsd).toBe(240);

    // Cohort channel messages isolate cleanly inside publicRoomDoc
    await submitOmniComposerInput({ text: 'Meeting at 5:45am for Haleakala sunrise!', target: '#dawn-hike-crew' });
    expect(rt.multiDoc.listChannelMessages('#dawn-hike-crew').length).toBe(1);
    expect(rt.multiDoc.getScopeDiagnostics().publicDocId).toBe(publicRoomDocId(rt.tripId));
  });

  it('supports bi-directional Card -> Thread drag/slash, ChatCardToken -> Grid/TripDock, and bi-directional Card Comment <-> #trip-general reply sync', () => {
    const rt = useTripRegistryStore.getState().getActiveRuntime();
    const user = useTripRegistryStore.getState().getActiveUser();
    const actor: CrdtActor = {
      peerId: user.id,
      displayName: user.name,
      role: user.role,
      archetype: user.archetype,
    };
    const mauiVilla = CATALOG_ITEMS.find((i) => i.id === 'mvc-maui-ocean-club') ?? CATALOG_ITEMS[0];
    const penthouse = CATALOG_ITEMS.find((i) => i.id === 'hero-manhattan-grand-penthouse') ?? CATALOG_ITEMS[1];

    // 1) Card -> Thread share
    const shared = shareCardToTarget(rt, actor, mauiVilla, '#flights-and-stays', 'Check this Sun-Thu point rate');
    expect(shared.channelMessage?.cardTokens?.[0].itemId).toBe(mauiVilla.id);
    expect(rt.multiDoc.listChannelMessages('#flights-and-stays').length).toBe(1);

    // 2) Slash / natural-language card transfer commands
    useSpatialStore.getState().setFocusedItem(penthouse.id, 3);
    const dropCmd = executeCardTransferCommand('drop focused card into #trip-general', {
      rt,
      actor,
      target: '#trip-general',
    });
    expect(dropCmd.handled).toBe(true);
    expect(rt.multiDoc.listChannelMessages('#trip-general').some((m) => m.cardTokens?.[0]?.itemId === penthouse.id)).toBe(
      true,
    );

    // 3) ChatCardToken -> SpatialCanvas (/pull-to-grid restores eliminated card & spotlights)
    useSpatialStore.getState().eliminateItem(penthouse.id);
    expect(useSpatialStore.getState().eliminatedIds).toContain(penthouse.id);
    const pulled = pullTokenToSpatialGrid(penthouse.id);
    expect(pulled.found).toBe(true);
    expect(useSpatialStore.getState().eliminatedIds).not.toContain(penthouse.id);
    expect(useGovernanceUiStore.getState().guideHighlightedIds).toContain(penthouse.id);

    // 4) ChatCardToken -> TripDock drop pins segment to active trip & branch
    const pinned = dropTokenToTripDock(penthouse.id);
    expect(pinned.pinned).toBe(true);
    expect(useSpatialStore.getState().tripSegments.some((s) => s.itemId === penthouse.id)).toBe(true);

    // 5) Bi-directional Card Comment <-> #trip-general mirroring + reply sync back to card!
    const bridged = postBridgedCardComment(rt, actor, mauiVilla, 'Roll-in shower verified at 34 inches.');
    expect(rt.multiDoc.getPublicSnapshot().comments[mauiVilla.id]?.length).toBe(1);
    expect(bridged.message.bridgedItemId).toBe(mauiVilla.id);
    expect(bridged.message.bridgedCommentId).toBe(bridged.comment.id);

    const syncedReply = replyToBridgedThreadMessage(rt, actor, bridged.message, 'Confirmed for July 12 check-in!');
    expect(syncedReply.syncedComment?.itemId).toBe(mauiVilla.id);
    const allCardComments = rt.multiDoc.getPublicSnapshot().comments[mauiVilla.id] ?? [];
    expect(allCardComments.length).toBe(2);
    expect(allCardComments[1].body).toContain('Confirmed for July 12');
  });

  it('fans 1-12 omnichannel preset venues, PNRs, and oasis://share URIs through Zero-Tool Tier X Sandbox onto the mosaic', () => {
    const beforeCount = useSpatialStore.getState().items.length;

    // 1-click Maui Coastal Reel preset (4 spots)
    const reel = ingestOmnichannelPayload({
      sourceKind: OMNICHANNEL_PRESETS[0].sourceKind,
      rawText: OMNICHANNEL_PRESETS[0].rawText,
      sourceUrl: OMNICHANNEL_PRESETS[0].sourceUrl,
      keyframeCaptions: OMNICHANNEL_PRESETS[0].keyframeCaptions,
      sourceLabel: OMNICHANNEL_PRESETS[0].label,
    });
    expect(reel.createdItems.length).toBeGreaterThanOrEqual(4);
    expect(reel.createdItems.length).toBeLessThanOrEqual(12);
    expect(useSpatialStore.getState().items.length).toBe(beforeCount + reel.createdItems.length);
    expect(useGovernanceUiStore.getState().guideHighlightedIds.length).toBe(reel.createdItems.length);

    // oasis://share deep link intake
    const deep = parseAndIngestShareUri(
      'oasis://share?kind=text&title=Amalfi+List&text=1.+Belmond+Hotel+Caruso+Amalfi+$1450/nt%0A2.+Da+Adolfo+Beach+Club+Amalfi+$120',
    );
    expect(deep).not.toBeNull();
    expect(deep!.createdItems.length).toBe(2);
  });
});
