import WebSocket from 'ws';
import { afterEach, describe, expect, it } from 'vitest';
import {
  advisorBackstageDocId,
  MultiDocTripRoom,
  publicRoomDocId,
  wrapBackstageOnly,
  type CrdtActor,
} from '@oasis/shared';
import {
  buildPairingQrUri,
  CompanionRelayServer,
  decryptRoomSnapshot,
  issueSignedRoomToken,
  parsePairingQrUri,
} from '@oasis/companion-relay';
import {
  CrdtClientTransport,
  encodeUint8ToBase64,
} from '../../apps/web-pwa/src/pwa/mobilePairing';
import { OfflineMobileVault } from '../../apps/web-pwa/src/pwa/offlineVault';
import { shouldRegisterServiceWorker } from '../../apps/web-pwa/src/pwa/serviceWorkerRegistration';

function waitFor(predicate: () => boolean, label: string, timeoutMs = 3000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      if (predicate()) return resolve();
      if (Date.now() - start > timeoutMs) return reject(new Error(`waitFor timed out: ${label}`));
      setTimeout(tick, 20);
    };
    tick();
  });
}

describe('Companion Relay + Offline-First PWA Mobile Companion Sync', () => {
  let server: CompanionRelayServer | null = null;
  const transports: CrdtClientTransport[] = [];
  const rooms: MultiDocTripRoom[] = [];

  afterEach(async () => {
    for (const t of transports.splice(0, transports.length)) t.dispose();
    for (const r of rooms.splice(0, rooms.length)) r.destroy();
    if (server) {
      await server.stop();
      server = null;
    }
  });

  it('syncs Desktop and Mobile PWA peers via QR pairing across offline/reconnect cycles with E2E snapshots & lid-closed watchers', async () => {
    const secret = 'test-relay-secret-2027';
    server = new CompanionRelayServer(secret);
    const { wsUrl } = await server.start(0, '127.0.0.1');

    const tripId = 'trip-maui-relay';
    const desktopActor: CrdtActor = {
      peerId: 'desktop-maya',
      displayName: 'Maya Desktop',
      role: 'Organizer',
      archetype: 'vo_ts_vc_member',
    };
    const mobileActor: CrdtActor = {
      peerId: 'mobile-maya-pwa',
      displayName: 'Maya iPhone PWA',
      role: 'Editor',
      archetype: 'vo_ts_vc_member',
    };

    const desktopToken = issueSignedRoomToken({ tripId, ...desktopActor }, secret);
    const mobileToken = issueSignedRoomToken({ tripId, ...mobileActor }, secret);

    // QR Pairing round-trip
    const qrUri = buildPairingQrUri({ relayUrl: wsUrl, tripId, userId: mobileActor.peerId, token: mobileToken });
    const parsedQr = parsePairingQrUri(qrUri);
    expect(parsedQr).toEqual({ relayUrl: wsUrl, tripId, userId: mobileActor.peerId, token: mobileToken });

    const desktopRoom = new MultiDocTripRoom({
      tripId,
      title: 'Maui Villa & Island Hop',
      destination: 'Maui, HI',
      dates: 'Jul 12–19, 2027',
      constitution: { goals: ['Anniversary'], pace: 0.4 },
    });
    const mobileRoom = new MultiDocTripRoom({
      tripId,
      title: 'Maui Villa & Island Hop',
      destination: 'Maui, HI',
      dates: 'Jul 12–19, 2027',
      constitution: { goals: ['Anniversary'], pace: 0.4 },
    });
    rooms.push(desktopRoom, mobileRoom);

    const desktopVault = new OfflineMobileVault('desktop-test');
    const mobileVault = new OfflineMobileVault('mobile-test');
    const mobileAlerts: string[] = [];

    const wsFactory = (u: string) => new WebSocket(u) as unknown as any;
    const desktopTransport = new CrdtClientTransport({
      room: desktopRoom,
      actor: desktopActor,
      vault: desktopVault,
      relayUrl: wsUrl,
      roomToken: desktopToken,
      wsFactory,
    });
    const mobileTransport = new CrdtClientTransport({
      room: mobileRoom,
      actor: mobileActor,
      vault: mobileVault,
      relayUrl: parsedQr!.relayUrl,
      roomToken: parsedQr!.token,
      wsFactory,
      onWatcherAlert: (a) => mobileAlerts.push(a.message),
    });
    transports.push(desktopTransport, mobileTransport);

    await desktopTransport.connect();
    await mobileTransport.connect();

    // Live online sync Desktop -> Mobile
    desktopRoom.castVote(desktopActor, 'mvc-maui-ocean-club', 'upvote');
    await waitFor(
      () => mobileRoom.getPublicSnapshot().votes['mvc-maui-ocean-club']?.upvotes.includes('desktop-maya') ?? false,
      'initial desktop->mobile vote sync',
    );

    // Relay persists E2E-encrypted snapshot (ciphertext opaque without secret)
    const encEnv = server.getEncryptedSnapshot(publicRoomDocId(tripId));
    expect(encEnv).not.toBeNull();
    expect(encEnv!.ciphertextBase64).not.toContain('desktop-maya');
    expect(decryptRoomSnapshot(encEnv!, secret).byteLength).toBeGreaterThan(0);

    // Simulate Mobile PWA going OFFLINE (airplane mode)
    await mobileTransport.setOffline(true);

    // Concurrent edits while Mobile is offline:
    //  1) Mobile queues a comment into OfflineMobileVault
    //  2) Desktop adds a vote on Bonvoy bridge
    //  3) Desktop goes offline too and lid-closed watcher fires!
    mobileRoom.addCardComment(mobileActor, 'mvc-maui-ocean-club', 'Queued offline from plane');
    await waitFor(() => mobileVault.getQueueCountSync(tripId) >= 1, 'mobile offline queue >= 1');

    desktopRoom.castVote(desktopActor, 'bonvoy-ritz-carlton-maui', 'upvote');
    await new Promise((r) => setTimeout(r, 80));
    await desktopTransport.setOffline(true);
    await waitFor(() => server!.getConnectedPeerCount() === 0, 'all peers disconnected');

    server.registerWatcher({
      id: 'w-banking-cliff',
      tripId,
      kind: 'banking_cliff',
      thresholdSummary: '3,500 Abound pts banking deadline in 7 days',
    });
    const swept = server.runWatcherSweep(tripId);
    expect(swept.length).toBe(1);

    // Reconnect Mobile PWA + Desktop -> queued offline CRDT mutations flush & converge conflict-free + buffered watcher alert arrives!
    await mobileTransport.setOffline(false);
    await desktopTransport.setOffline(false);

    await waitFor(() => mobileAlerts.length === 1, 'mobileAlerts.length === 1');
    expect(mobileAlerts[0]).toContain('banking_cliff');

    await waitFor(
      () =>
        mobileRoom.getPublicSnapshot().votes['bonvoy-ritz-carlton-maui']?.upvotes.includes('desktop-maya') === true &&
        (desktopRoom.getPublicSnapshot().comments['mvc-maui-ocean-club']?.some(
          (c) => c.body === 'Queued offline from plane',
        ) ??
          false),
      'bidirectional offline convergence',
    );
    expect(mobileVault.getQueueCountSync(tripId)).toBe(0);
  });

  it('rejects unauthorized advisorBackstageDoc access on relay and enforces Service Worker protocol guard', async () => {
    const secret = 'test-relay-secret-b2b';
    server = new CompanionRelayServer(secret);
    const { wsUrl } = await server.start(0, '127.0.0.1');

    const tripId = 'trip-b2b-guard';
    const nonAdvisorToken = issueSignedRoomToken(
      { tripId, peerId: 'maya', role: 'Editor', archetype: 'vo_ts_vc_member' },
      secret,
    );

    const errorReason = await new Promise<string>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => reject(new Error('timeout')), 3000);
      ws.on('open', () => ws.send(JSON.stringify({ type: 'join', token: nonAdvisorToken })));
      ws.on('message', (raw) => {
        const msg = JSON.parse(String(raw)) as { type: string; reason?: string };
        if (msg.type === 'joined') {
          const fakeRoom = new MultiDocTripRoom({
            tripId,
            title: 'B2B',
            destination: 'Maui',
            dates: '2027',
            constitution: { goals: [], pace: 0.5 },
          });
          const advisor: CrdtActor = { peerId: 'elena', role: 'Organizer', archetype: 'travel_agent' };
          fakeRoom.setBackstageFinancials(
            advisor,
            'mvc-maui-ocean-club',
            wrapBackstageOnly({
              commissionPercent: 15,
              grossClientRate: 1000,
              netRate: 850,
              agencyMarkup: 50,
              hostSplitPercent: 85,
              gdsBookingClass: 'STARS',
              consortiumProgram: 'STARS',
              clientConsortiumPerks: [],
              internalSupplierNotes: 'confidential',
            }),
          );
          const updateBase64 = encodeUint8ToBase64(fakeRoom.exportScopedUpdate('advisor_backstage', advisor));
          fakeRoom.destroy();
          ws.send(
            JSON.stringify({
              type: 'crdt_update',
              docScope: 'advisor_backstage',
              docId: advisorBackstageDocId(tripId),
              updateBase64,
            }),
          );
        } else if (msg.type === 'error') {
          clearTimeout(timer);
          ws.close();
          resolve(msg.reason ?? '');
        }
      });
    });

    expect(errorReason).toContain('Forbidden');

    // Service Worker Protocol Guard: NEVER registers on file:// or inside Electron window.oasisDesktop
    expect(
      shouldRegisterServiceWorker({
        protocol: 'file:',
        hostname: '',
        hasOasisDesktop: true,
        hasServiceWorkerApi: true,
      }),
    ).toBe(false);
    expect(
      shouldRegisterServiceWorker({
        protocol: 'http:',
        hostname: 'localhost',
        hasOasisDesktop: true,
        hasServiceWorkerApi: true,
      }),
    ).toBe(false);
    expect(
      shouldRegisterServiceWorker({
        protocol: 'https:',
        hostname: 'app.oasis.travel',
        hasOasisDesktop: false,
        hasServiceWorkerApi: true,
      }),
    ).toBe(true);
    expect(
      shouldRegisterServiceWorker({
        protocol: 'http:',
        hostname: 'localhost',
        hasOasisDesktop: false,
        hasServiceWorkerApi: true,
      }),
    ).toBe(true);
  });
});
