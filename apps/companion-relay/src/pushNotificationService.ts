import crypto from 'node:crypto';

export type PushTriggerType =
  | 'mvc_61d_churn_drop'
  | 'cash_price_drop'
  | 'flight_delay'
  | 'trip_general_mention'
  | 'watcher_alert';

export const VALID_PUSH_TRIGGERS: ReadonlySet<PushTriggerType> = new Set([
  'mvc_61d_churn_drop',
  'cash_price_drop',
  'flight_delay',
  'trip_general_mention',
  'watcher_alert',
]);

export interface WebPushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  tripId?: string;
  peerId?: string;
  userId?: string;
  triggers?: PushTriggerType[];
  userAgent?: string;
}

export interface RegisteredPushSubscription extends WebPushSubscriptionInput {
  id: string;
  createdAt: number;
}

export interface PushNotificationEvent {
  id?: string;
  tripId: string;
  trigger: PushTriggerType;
  title: string;
  body: string;
  targetPeerIds?: string[];
  deepLink?: string;
  data?: Record<string, unknown>;
  createdAt?: number;
}

export interface PushDeliveryRecord {
  id: string;
  eventId: string;
  tripId: string;
  trigger: PushTriggerType;
  title: string;
  body: string;
  deepLink?: string;
  data?: Record<string, unknown>;
  endpoint: string | null;
  peerId?: string;
  status: 'dispatched' | 'queued';
  deliveredAt: number;
}

export interface PushServiceOptions {
  vapidPublicKey?: string;
  vapidPrivateKey?: string;
  vapidSubject?: string;
  onDeliver?: (record: PushDeliveryRecord, subscription: RegisteredPushSubscription) => void | Promise<void>;
}

function generateDefaultVapidPublicKey(): string {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return ecdh.getPublicKey().toString('base64url');
}

export class PushNotificationService {
  private readonly vapidPublicKey: string;
  private readonly vapidSubject: string;
  private readonly onDeliver?: PushServiceOptions['onDeliver'];
  private readonly subscriptions = new Map<string, RegisteredPushSubscription>();
  private readonly userConsent = new Map<string, boolean>();
  private readonly queuedByTrip = new Map<string, PushDeliveryRecord[]>();
  private readonly deliveryHistory: PushDeliveryRecord[] = [];

  constructor(options: PushServiceOptions = {}) {
    this.vapidPublicKey =
      options.vapidPublicKey ?? process.env.VAPID_PUBLIC_KEY ?? generateDefaultVapidPublicKey();
    this.vapidSubject = options.vapidSubject ?? 'mailto:alerts@oasis.travel';
    this.onDeliver = options.onDeliver;
  }

  public getVapidPublicKey(): string {
    return this.vapidPublicKey;
  }

  public getVapidSubject(): string {
    return this.vapidSubject;
  }

  public subscribe(sub: WebPushSubscriptionInput): RegisteredPushSubscription {
    const endpoint = sub.endpoint?.trim();
    if (!endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
      throw new Error('PUSH_INVALID_SUBSCRIPTION: endpoint, keys.p256dh, and keys.auth are required');
    }
    if (sub.triggers?.some((trig) => !VALID_PUSH_TRIGGERS.has(trig))) {
      throw new Error('PUSH_INVALID_TRIGGER: Unsupported push trigger');
    }
    const existing = this.subscriptions.get(endpoint);
    const registered: RegisteredPushSubscription = {
      ...sub,
      endpoint,
      id: existing?.id ?? `pushsub_${crypto.randomBytes(8).toString('hex')}`,
      createdAt: existing?.createdAt ?? Date.now(),
    };
    this.subscriptions.set(endpoint, registered);
    return registered;
  }

  public unsubscribe(endpoint: string): boolean {
    return this.subscriptions.delete(endpoint);
  }

  public listSubscriptions(tripId?: string): RegisteredPushSubscription[] {
    const all = Array.from(this.subscriptions.values());
    return tripId ? all.filter((s) => s.tripId === tripId) : all;
  }

  public setUserPushConsent(userId: string, granted: boolean): void {
    const normalized = userId?.trim();
    if (normalized) this.userConsent.set(normalized, Boolean(granted));
  }

  public isUserPushConsentGranted(userId?: string): boolean {
    const normalized = userId?.trim();
    if (!normalized) return true;
    return this.userConsent.get(normalized) ?? true;
  }

  public dispatchNotification(event: PushNotificationEvent): PushDeliveryRecord[] {
    if (!VALID_PUSH_TRIGGERS.has(event.trigger)) {
      throw new Error(`PUSH_INVALID_TRIGGER: Unsupported trigger "${String(event.trigger)}"`);
    }
    if (!event.tripId?.trim()) throw new Error('PUSH_INVALID_EVENT: tripId is required');
    const eventUserId = typeof event.data?.userId === 'string' ? event.data.userId : undefined;
    if (eventUserId && !this.isUserPushConsentGranted(eventUserId)) return [];

    const now = event.createdAt ?? Date.now();
    const eventId = event.id ?? `pushevt_${crypto.randomBytes(8).toString('hex')}`;
    const makeRecord = (endpoint: string | null, status: 'dispatched' | 'queued', peerId?: string): PushDeliveryRecord => ({
      id: `pushrec_${crypto.randomBytes(8).toString('hex')}`,
      eventId,
      tripId: event.tripId,
      trigger: event.trigger,
      title: event.title,
      body: event.body,
      deepLink: event.deepLink,
      data: event.data,
      endpoint,
      peerId,
      status,
      deliveredAt: now,
    });

    let consentBlockedCount = 0;
    const matchingSubs = Array.from(this.subscriptions.values()).filter((sub) => {
      if (sub.tripId && sub.tripId !== event.tripId) return false;
      if (sub.triggers?.length && !sub.triggers.includes(event.trigger)) return false;
      if (event.targetPeerIds?.length && sub.peerId && !event.targetPeerIds.includes(sub.peerId)) return false;
      if (sub.userId && this.userConsent.get(sub.userId.trim()) === false) {
        consentBlockedCount += 1;
        return false;
      }
      return true;
    });

    if (matchingSubs.length === 0 && consentBlockedCount > 0) return [];

    const records: PushDeliveryRecord[] = [];
    if (matchingSubs.length === 0) {
      records.push(makeRecord(null, 'queued'));
    } else {
      for (const sub of matchingSubs) {
        const rec = makeRecord(sub.endpoint, 'dispatched', sub.peerId);
        records.push(rec);
        if (this.onDeliver) void Promise.resolve(this.onDeliver(rec, sub)).catch(() => {});
      }
    }

    const tripQueue = this.queuedByTrip.get(event.tripId) ?? [];
    tripQueue.push(...records);
    this.queuedByTrip.set(event.tripId, tripQueue);
    this.deliveryHistory.push(...records);
    return records;
  }

  public listQueuedNotifications(tripId?: string): PushDeliveryRecord[] {
    if (tripId) return [...(this.queuedByTrip.get(tripId) ?? [])];
    return Array.from(this.queuedByTrip.values()).flat();
  }

  public consumeQueuedNotifications(tripId: string): PushDeliveryRecord[] {
    const items = this.queuedByTrip.get(tripId) ?? [];
    this.queuedByTrip.delete(tripId);
    return [...items];
  }
}
