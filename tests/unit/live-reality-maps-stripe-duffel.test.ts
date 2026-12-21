import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildOasisMapLibreStyle,
  cancelDuffelOrder,
  CATALOG_ITEMS,
  convertCurrency,
  createDuffelHoldOrder,
  createOfflineRegionPackMetadata,
  detectWebGl2Support,
  fetchGooglePlacesGrounding,
  fetchLiveFlightTelemetry,
  fetchLiveFxRates,
  fetchOpenMeteoWeather,
  mintOpaquePaymentToken,
  OrderOrchestrator,
  payAndConfirmDuffelOrder,
  requestDuffelOrderChange,
  resetFxRatesToReference,
  StripeEscrowAdapter,
  updateLiveFxRates,
} from '@oasis/shared';
import {
  ConnectorsFleetSqliteStore,
  LATEST_SQLITE_SCHEMA_VERSION,
  OasisSqliteStore,
} from '../../apps/desktop-electron/src';

describe('Layer 8 — Live Reality Engine: MapLibre/PMTiles, Telemetry Feeds, Stripe Manual-Capture Escrow, Duffel v2 & SQLite v7', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    resetFxRatesToReference();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('1. enforces strict LOD 3+ commerce gate on Stripe and Duffel v2 (zero calls at LOD 0–2B)', async () => {
    const stripe = new StripeEscrowAdapter();
    let networkCalls = 0;
    const spyFetch: typeof fetch = (async () => {
      networkCalls += 1;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    await expect(
      stripe.authorizeSplitPaymentIntents({
        orderId: 'ord-lod1',
        tripId: 'trip-maui',
        lodStage: 'LOD 2B',
        compareOverlayOpen: false,
        inCheckout: false,
        shares: [{ participantUserId: 'u1', amountUsd: 500, paymentToken: mintOpaquePaymentToken('card_1') }],
        stripeSecretKey: 'sk_test_fake',
        fetchImpl: spyFetch,
      }),
    ).rejects.toThrow(/LOD_COMMERCE_GATE_BLOCKED/i);

    await expect(
      createDuffelHoldOrder({
        offerId: 'off_123',
        lodStage: 'LOD 1',
        passengers: [{ given_name: 'Maya', family_name: 'Lin', email: 'maya@oasis.travel' }],
        token: 'duffel_test_fake',
        fetchImpl: spyFetch,
      }),
    ).rejects.toThrow(/LOD_COMMERCE_GATE_BLOCKED/i);

    expect(networkCalls).toBe(0);
  });

  it('2. executes Stripe manual-capture authorize -> capture and automatic cancel-all rollback on partial failure + Duffel v2 lifecycle', async () => {
    const stripeCalls: string[] = [];
    const mockStripeFetch: typeof fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      stripeCalls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.endsWith('/payment_intents')) {
        return new Response(
          JSON.stringify({ id: `pi_live_${stripeCalls.length}`, status: 'requires_capture', capture_method: 'manual' }),
          { status: 200 },
        );
      }
      if (url.endsWith('/capture')) {
        return new Response(JSON.stringify({ id: 'pi_captured', status: 'succeeded' }), { status: 200 });
      }
      if (url.endsWith('/cancel')) {
        return new Response(JSON.stringify({ id: 'pi_canceled', status: 'canceled' }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const orch = new OrderOrchestrator();
    const seg = {
      id: 'seg-maui-1',
      tripId: 'trip-maui',
      itemId: CATALOG_ITEMS[0].id,
      title: CATALOG_ITEMS[0].title,
      vertical: CATALOG_ITEMS[0].vertical,
      ring: CATALOG_ITEMS[0].ring,
      location: CATALOG_ITEMS[0].location,
      checkIn: '2027-07-12',
      checkOut: '2027-07-17',
      guests: 2,
      price: 1600,
      effectiveCost: 1200,
      selectedTierName: 'Oceanfront',
      refundable: true,
      pinnedAt: Date.now(),
    };

    const orderOk = orch.stageOrder({
      tripId: 'trip-maui',
      segments: [seg],
      participants: [
        { userId: 'u-maya', name: 'Maya', vaultCardTokenHandle: mintOpaquePaymentToken('card_maya') },
        { userId: 'u-alex', name: 'Alex', vaultCardTokenHandle: mintOpaquePaymentToken('card_alex') },
      ],
      splitMode: 'equal',
    });

    const issued = await orch.issueAtomicOrderWithStripeEscrow({
      orderId: orderOk.orderId,
      lodStage: 'LOD 3',
      tier3HumanApprovalToken: 'tier3_approved_human_ok',
      stripeSecretKey: 'sk_test_live_mock',
      fetchImpl: mockStripeFetch,
    });
    expect(issued.order.status).toBe('issued');
    expect(issued.captureResult.capturedIds).toHaveLength(2);
    expect(issued.captureResult.canceledIds).toHaveLength(0);
    expect(stripeCalls.some((c) => c.includes('/v1/payment_intents'))).toBe(true);
    expect(stripeCalls.some((c) => c.includes('/capture'))).toBe(true);

    // Partial failure triggers automatic cancel-all authorizations rollback
    const orderFail = orch.stageOrder({
      tripId: 'trip-maui',
      segments: [seg],
      participants: [
        { userId: 'u-maya', name: 'Maya', vaultCardTokenHandle: mintOpaquePaymentToken('card_maya') },
        { userId: 'u-alex', name: 'Alex', vaultCardTokenHandle: mintOpaquePaymentToken('card_alex') },
      ],
      splitMode: 'equal',
    });
    const rolledBack = await orch.issueAtomicOrderWithStripeEscrow({
      orderId: orderFail.orderId,
      lodStage: 'LOD 3',
      tier3HumanApprovalToken: 'tier3_approved_human_ok',
      simulatePartialFailure: true,
      failAtIndex: 1,
    });
    expect(rolledBack.order.status).toBe('rolled_back');
    expect(rolledBack.captureResult.rolledBack).toBe(true);
    expect(rolledBack.captureResult.canceledIds.length).toBeGreaterThanOrEqual(1);

    // Full Duffel v2 sandbox lifecycle behind LOD 3+ & Tier 3 token
    const hold = await createDuffelHoldOrder({
      offerId: 'off_sbx_maui',
      lodStage: 'LOD 3',
      passengers: [{ given_name: 'Maya', family_name: 'Lin', email: 'maya@oasis.travel' }],
    });
    expect(hold.ok).toBe(true);
    expect(hold.orderStatus).toBe('held');

    await expect(
      payAndConfirmDuffelOrder({ orderId: hold.orderId, amountUsd: 820, currency: 'USD', lodStage: 'LOD 3' }),
    ).rejects.toThrow(/tier3_approved_/i);

    const paid = await payAndConfirmDuffelOrder({
      orderId: hold.orderId,
      amountUsd: 820,
      currency: 'USD',
      lodStage: 'LOD 3',
      tier3ApprovalToken: 'tier3_approved_duffel',
    });
    expect(paid.ok).toBe(true);
    expect(paid.orderStatus).toBe('confirmed');

    const changed = await requestDuffelOrderChange({
      orderId: hold.orderId,
      lodStage: 'LOD 3',
      tier3ApprovalToken: 'tier3_approved_duffel',
      slices: [{ origin: 'ORD', destination: 'OGG', departureDate: '2027-07-13' }],
    });
    expect(changed.ok).toBe(true);

    const cancelled = await cancelDuffelOrder({
      orderId: hold.orderId,
      lodStage: 'LOD 3',
      tier3ApprovalToken: 'tier3_approved_duffel',
    });
    expect(cancelled.ok).toBe(true);
    expect(cancelled.orderStatus).toBe('cancelled');
  });

  it('3. falls back gracefully for Weather/Flight/FX/Places telemetry, builds MapLibre PMTiles style, and migrates SQLite to v7', async () => {
    const offlineFetch: typeof fetch = (async () => {
      throw new Error('Network offline');
    }) as typeof fetch;

    const weather = await fetchOpenMeteoWeather({ lat: 20.918, lng: -156.695, fetchImpl: offlineFetch });
    expect(weather.source).toBe('offline_sandbox');
    expect(weather.tempF).toBeGreaterThan(40);

    const flight = await fetchLiveFlightTelemetry({ flightNumber: 'UA245', fetchImpl: offlineFetch });
    expect(flight.source).toBe('offline_sandbox');
    expect(flight.flightNumber).toBe('UA245');

    const fx = await fetchLiveFxRates({ fetchImpl: offlineFetch });
    expect(fx.source).toBe('offline_reference');
    updateLiveFxRates({ EUR: 1.2 });
    expect(convertCurrency(100, 'EUR', 'USD')).toBe(120);

    const places = await fetchGooglePlacesGrounding({ query: 'Maui Ocean Club', apiKey: 'fake', fetchImpl: offlineFetch });
    expect(places.source).toBe('offline_sandbox');
    expect(places.places.length).toBeGreaterThan(0);

    // MapLibre GL + PMTiles style & WebGL2 safe probe
    const style = buildOasisMapLibreStyle({ pmtilesUrl: 'pmtiles://https://tiles.oasis.travel/maui.pmtiles' });
    expect(style.version).toBe(8);
    expect(Object.keys(style.sources)).toContain('oasis-pmtiles');
    const pack = createOfflineRegionPackMetadata({ tripId: 'trip-maui', centerLat: 20.918, centerLng: -156.695, radiusKm: 25 });
    expect(pack.tripId).toBe('trip-maui');
    expect(typeof detectWebGl2Support()).toBe('boolean');

    // SQLite v7 schema + ConnectorsFleetSqliteStore persistence & PCI check
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-v7-sqlite-'));
    tempDirs.push(dir);
    const db = new OasisSqliteStore(path.join(dir, 'oasis-v2.sqlite'));
    expect(db.getUserVersion()).toBe(LATEST_SQLITE_SCHEMA_VERSION);
    expect(db.getUserVersion()).toBeGreaterThanOrEqual(7);

    const fleetStore = new ConnectorsFleetSqliteStore(db);
    fleetStore.upsertConnectorConfig({
      connectorId: 'mcp-resy',
      kind: 'mcp_server',
      name: 'Resy MCP',
      enabled: true,
      configJson: JSON.stringify({ scope: 'tier2_draft' }),
    });
    expect(fleetStore.listConnectorConfigs('mcp_server')).toHaveLength(1);

    fleetStore.upsertComputerNode({
      nodeId: 'cloud-1',
      target: 'cloud_computer',
      label: 'Fly.io Cloud Worker',
      endpointUrl: 'https://worker.oasis.travel',
      status: 'online',
      routingJson: JSON.stringify({ globalTarget: 'cloud_computer' }),
    });
    expect(fleetStore.listComputerNodes()).toHaveLength(1);

    expect(() =>
      fleetStore.upsertStripeEscrowIntent({
        intentId: 'pi_bad',
        orderId: 'ord-1',
        tripId: 'trip-maui',
        participantUserId: 'u1',
        amountUsd: 200,
        paymentToken: '4111-1111-1111-1111',
        status: 'requires_capture',
      }),
    ).toThrow(/PAN|tok_oasis/i);

    fleetStore.upsertStripeEscrowIntent({
      intentId: 'pi_ok_1',
      orderId: 'ord-1',
      tripId: 'trip-maui',
      participantUserId: 'u1',
      amountUsd: 200,
      paymentToken: 'tok_oasis_card_maya',
      status: 'requires_capture',
    });
    fleetStore.updateStripeEscrowStatus('pi_ok_1', 'captured');
    expect(fleetStore.getStripeEscrowIntent('pi_ok_1')?.status).toBe('captured');
    db.close();
  });
});
