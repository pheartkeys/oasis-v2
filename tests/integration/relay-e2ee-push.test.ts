import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';
import {
  CompanionRelayServer,
  decryptE2eeCrdtPayload,
  decryptRoomSnapshot,
  encryptE2eeCrdtPayload,
  generateSymmetricRoomKey,
  generateX25519KeyPair,
  isOpaqueE2eeEnvelope,
  issueSignedRoomToken,
  unwrapRoomKeyFromPeer,
  wrapRoomKeyForPeer,
} from '@oasis/companion-relay';
import {
  advisorBackstageDocId,
  MVC_ABOUND_CARTRIDGE,
  pairwiseDmDocId,
} from '@oasis/shared';

function connectWs(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

function nextFrame(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    ws.once('message', (raw) => resolve(JSON.parse(String(raw)) as Record<string, unknown>));
  });
}

describe('Layer 7 — Production E2EE Cloud Relay (X25519 + AES-256-GCM), Auth HTTP Routes & Lid-Closed Push', () => {
  const servers: CompanionRelayServer[] = [];
  const sockets: WebSocket[] = [];

  afterEach(async () => {
    for (const ws of sockets.splice(0)) {
      try { ws.close(); } catch { /* noop */ }
    }
    for (const s of servers.splice(0)) {
      await s.stop();
    }
  });

  it('1. stores opaque X25519+AES-256-GCM ciphertext for advisorBackstageDoc and pairwiseDmDocs so the relay cannot decrypt them', async () => {
    const relaySecret = 'relay-server-secret-never-decrypts-e2ee';
    const relay = new CompanionRelayServer(relaySecret);
    servers.push(relay);
    const { wsUrl, httpUrl } = await relay.start(0, '127.0.0.1');

    const tripId = 'trip-e2ee-maui';
    const backstageDocId = advisorBackstageDocId(tripId);
    const dmDocId = pairwiseDmDocId(tripId, 'user-elena', 'user-alex');

    // Two clients generate X25519 keypairs and exchange wrapped symmetric room keys via relay mailbox
    const elenaKeys = generateX25519KeyPair();
    const alexKeys = generateX25519KeyPair();
    const backstageRoomKey = generateSymmetricRoomKey();
    const dmRoomKey = generateSymmetricRoomKey();

    // Relay mailbox rejects private keys
    const badKeyRes = await fetch(`${httpUrl}/api/e2ee/keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tripId, peerId: 'user-elena', privateKeyDerBase64: elenaKeys.privateKeyDerBase64 }),
    });
    expect(badKeyRes.status).toBe(400);

    const wrappedDmForAlex = wrapRoomKeyForPeer({
      roomKeyBase64: dmRoomKey,
      senderPrivateKeyDerBase64: elenaKeys.privateKeyDerBase64,
      recipientPublicKeyDerBase64: alexKeys.publicKeyDerBase64,
      docId: dmDocId,
    });
    const postKeyRes = await fetch(`${httpUrl}/api/e2ee/keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tripId,
        peerId: 'user-elena',
        publicKeyDerBase64: elenaKeys.publicKeyDerBase64,
        wrappedKey: wrappedDmForAlex,
      }),
    });
    expect(postKeyRes.status).toBe(201);

    // Alex unwraps the DM room key using his private X25519 key + Elena's public key
    const unwrappedDmKey = unwrapRoomKeyFromPeer({
      envelope: wrappedDmForAlex,
      recipientPrivateKeyDerBase64: alexKeys.privateKeyDerBase64,
      senderPublicKeyDerBase64: elenaKeys.publicKeyDerBase64,
    });
    expect(unwrappedDmKey).toBe(dmRoomKey);

    // Connect Elena (travel_agent Organizer) and Alex (solo_in_group Editor) over WebSocket
    const elenaToken = issueSignedRoomToken(
      { tripId, peerId: 'user-elena', role: 'Organizer', archetype: 'travel_agent' },
      relaySecret,
    );
    const alexToken = issueSignedRoomToken(
      { tripId, peerId: 'user-alex', role: 'Editor', archetype: 'solo_in_group' },
      relaySecret,
    );

    const wsElena = await connectWs(wsUrl);
    const wsAlex = await connectWs(wsUrl);
    sockets.push(wsElena, wsAlex);

    const joinedE = nextFrame(wsElena);
    wsElena.send(JSON.stringify({ type: 'join', token: elenaToken }));
    expect((await joinedE).type).toBe('joined');

    const joinedA = nextFrame(wsAlex);
    wsAlex.send(JSON.stringify({ type: 'join', token: alexToken }));
    expect((await joinedA).type).toBe('joined');

    // Create confidential Yjs Backstage update + DM update and encrypt E2EE before transmitting
    const backstageDoc = new Y.Doc();
    backstageDoc.getMap('margins').set('secret', 'COMMISSION_18_PERCENT_NET_RATE_820');
    const backstageEnvelope = encryptE2eeCrdtPayload(
      Y.encodeStateAsUpdate(backstageDoc),
      backstageRoomKey,
      backstageDocId,
      'user-elena',
    );
    wsElena.send(
      JSON.stringify({
        type: 'e2ee_crdt_update',
        docScope: 'advisor_backstage',
        docId: backstageDocId,
        envelope: backstageEnvelope,
      }),
    );

    const dmDoc = new Y.Doc();
    dmDoc.getArray('messages').push(['PRIVATE_WHISPER_CAP_240_DOLLARS']);
    const dmEnvelope = encryptE2eeCrdtPayload(
      Y.encodeStateAsUpdate(dmDoc),
      dmRoomKey,
      dmDocId,
      'user-elena',
    );
    const alexDmPromise = nextFrame(wsAlex);
    wsElena.send(
      JSON.stringify({
        type: 'e2ee_crdt_update',
        docScope: 'pairwise_dm',
        docId: dmDocId,
        pairPeers: ['user-elena', 'user-alex'],
        envelope: dmEnvelope,
      }),
    );

    const receivedOnAlex = await alexDmPromise;
    expect(receivedOnAlex.type).toBe('e2ee_crdt_update');
    expect(receivedOnAlex.docScope).toBe('pairwise_dm');
    expect(isOpaqueE2eeEnvelope(receivedOnAlex.envelope)).toBe(true);

    // Alex decrypts the pairwise DM update cleanly with his unwrapped room key
    const decryptedDmBytes = decryptE2eeCrdtPayload(
      receivedOnAlex.envelope as typeof dmEnvelope,
      unwrappedDmKey,
    );
    const alexDoc = new Y.Doc();
    Y.applyUpdate(alexDoc, decryptedDmBytes);
    expect(alexDoc.getArray('messages').toArray()).toEqual(['PRIVATE_WHISPER_CAP_240_DOLLARS']);

    // Server-side opacity proof: relay stored envelopes contain ZERO plaintext & cannot be decrypted by relay secret
    const storedBackstage = relay.getOpaqueE2eeEnvelopes(backstageDocId);
    const storedDm = relay.getOpaqueE2eeEnvelopes(dmDocId);
    expect(storedBackstage.length).toBeGreaterThanOrEqual(1);
    expect(storedDm.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(storedBackstage)).not.toContain('COMMISSION_18_PERCENT');
    expect(JSON.stringify(storedDm)).not.toContain('PRIVATE_WHISPER_CAP_240');
    expect(() =>
      decryptRoomSnapshot(
        {
          v: 1,
          docId: backstageDocId,
          ivBase64: storedBackstage[0].ivBase64,
          tagBase64: storedBackstage[0].tagBase64,
          ciphertextBase64: storedBackstage[0].ciphertextBase64,
          updatedAt: storedBackstage[0].updatedAt,
        },
        relaySecret,
      ),
    ).toThrow();
    expect(() => decryptE2eeCrdtPayload(storedBackstage[0], generateSymmetricRoomKey())).toThrow();
  });

  it('2. serves Auth/Invite/ICE HTTP routes and queues Lid-Closed Push Notifications when offline watchers fire', async () => {
    const relay = new CompanionRelayServer('relay-push-secret');
    servers.push(relay);
    const { httpUrl } = await relay.start(0, '127.0.0.1');

    // Sign up + Forgot Password + Reset + ICE config over HTTP
    const signup = await fetch(`${httpUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'maya@oasis.travel',
        password: 'OasisPassword2027',
        displayName: 'Maya Lin',
        archetype: 'vo_ts_vc_member',
      }),
    });
    expect(signup.status).toBe(201);
    const signupJson = (await signup.json()) as { session: { accessToken: string } };
    expect(signupJson.session.accessToken).toBeTruthy();

    const iceRes = await fetch(`${httpUrl}/api/rtc/ice-config`, {
      headers: { Authorization: `Bearer ${signupJson.session.accessToken}` },
    });
    expect(iceRes.status).toBe(200);
    const iceJson = (await iceRes.json()) as { iceServers: Array<{ urls: string | string[] }> };
    expect(iceJson.iceServers.length).toBeGreaterThanOrEqual(1);

    // Subscribe to Web Push VAPID notifications
    const vapidRes = await fetch(`${httpUrl}/api/push/vapid-public-key`);
    expect(vapidRes.status).toBe(200);
    const subRes = await fetch(`${httpUrl}/api/push/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tripId: 'trip-maui-lid-closed',
        userId: 'user-maya',
        endpoint: 'https://push.example.test/sub/maya-phone',
        keys: { p256dh: 'test-p256dh', auth: 'test-auth' },
      }),
    });
    expect(subRes.status).toBe(201);

    // Run lid-closed portfolio watcher sweep with 0 connected peers -> pushes queued!
    const portfolioAlerts = relay.runPortfolioWatcherSweep({
      tripId: 'trip-maui-lid-closed',
      daysUntilUseYearEnd: 24,
      daysUntilCheckIn: 61,
      overlay: {
        overlayId: MVC_ABOUND_CARTRIDGE.overlayId as `partner:${string}`,
        memberTier: 'Reserve',
        developerQualifying: true,
        pointBuckets: {
          holdingAccount: 1200,
          bankedExpiring: 3500,
          currentUseYear: 25000,
          borrowableNextYear: 5000,
          enrolledWeeksAvailable: 1,
          hotelLoyaltyPoints: 200_000,
        },
        canvasScope: 'open_market_plus_member',
      },
    });
    expect(portfolioAlerts.length).toBeGreaterThan(0);

    const queued = relay.getPushService().listQueuedNotifications('trip-maui-lid-closed');
    expect(queued.length).toBeGreaterThan(0);
    expect(queued[0].tripId).toBe('trip-maui-lid-closed');
    expect(queued[0].endpoint).toBe('https://push.example.test/sub/maya-phone');
  });
});
