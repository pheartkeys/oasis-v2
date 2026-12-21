import type { DatabaseSync } from 'node:sqlite';
import type { OasisSqliteStore } from './sqliteStore';

export type ConnectorConfigKind = 'mcp_server' | 'plugin' | 'bot' | 'awardwallet' | 'membership';
export type ComputerNodeTarget = 'local_machine' | 'cloud_computer';

export interface PersistedConnectorConfigRecord {
  connectorId: string;
  kind: ConnectorConfigKind;
  name: string;
  enabled: boolean;
  config: Record<string, unknown>;
  configJson: string;
  updatedAt: number;
}

export interface UpsertConnectorConfigInput {
  connectorId: string;
  kind: ConnectorConfigKind;
  name: string;
  enabled?: boolean;
  config?: Record<string, unknown>;
  configJson?: string;
  updatedAt?: number;
}

export interface PersistedComputerNodeRecord {
  nodeId: string;
  target: ComputerNodeTarget;
  label: string;
  endpointUrl: string | null;
  status: string;
  routing: Record<string, unknown>;
  routingJson: string;
  updatedAt: number;
}

export interface UpsertComputerNodeInput {
  nodeId: string;
  target: ComputerNodeTarget;
  label: string;
  endpointUrl?: string | null;
  status?: string;
  routing?: Record<string, unknown>;
  routingJson?: string;
  updatedAt?: number;
}

export interface PersistedStripeEscrowIntentRecord {
  intentId: string;
  orderId: string;
  tripId: string;
  participantUserId: string;
  amountUsd: number;
  currency: string;
  paymentToken: string;
  captureMethod: string;
  status: string;
  updatedAt: number;
}

export interface UpsertStripeEscrowIntentInput {
  intentId: string;
  orderId: string;
  tripId: string;
  participantUserId: string;
  amountUsd: number;
  currency?: string;
  paymentToken: string;
  captureMethod?: string;
  status?: string;
  updatedAt?: number;
}

const VALID_CONNECTOR_KINDS = new Set<ConnectorConfigKind>(['mcp_server', 'plugin', 'bot', 'awardwallet', 'membership']);
const VALID_NODE_TARGETS = new Set<ComputerNodeTarget>(['local_machine', 'cloud_computer']);
const RAW_PAN_13_19_RE = /(?:\d[ -]*){12,18}\d/;
const OPAQUE_PAYMENT_TOKEN_RE = /^tok_oasis_[A-Za-z0-9_-]{3,96}$/;

export function assertSafeStripePaymentToken(paymentToken: string): void {
  if (typeof paymentToken !== 'string' || !paymentToken.trim()) {
    throw new Error('PCI safety violation: paymentToken is required');
  }
  const trimmed = paymentToken.trim();
  if (RAW_PAN_13_19_RE.test(trimmed)) {
    throw new Error('PCI safety violation: raw 13-19 digit PAN rejected in paymentToken');
  }
  if (!trimmed.startsWith('tok_oasis_') || !OPAQUE_PAYMENT_TOKEN_RE.test(trimmed)) {
    throw new Error('PCI safety violation: paymentToken must start with "tok_oasis_" opaque handle');
  }
}

function serializeJsonObject(jsonStr: string | undefined, obj: Record<string, unknown> | undefined, field: string): string {
  if (typeof jsonStr === 'string' && jsonStr.trim()) {
    const parsed = JSON.parse(jsonStr) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${field} must serialize a JSON object`);
    return jsonStr;
  }
  return JSON.stringify(obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {});
}

function parseJsonObjectSafe(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Layer 8 SQLite store for `connectors_config`, `computer_nodes`, and `stripe_escrow_intents` (v7). */
export class ConnectorsFleetSqliteStore {
  private readonly db: DatabaseSync;

  constructor(store: OasisSqliteStore) {
    this.db = store.getDatabase();
  }

  public upsertConnectorConfig(input: UpsertConnectorConfigInput): PersistedConnectorConfigRecord {
    if (!VALID_CONNECTOR_KINDS.has(input.kind)) throw new Error(`Invalid connector kind: ${String(input.kind)}`);
    const configJson = serializeJsonObject(input.configJson, input.config, 'configJson');
    const enabled = input.enabled ?? true;
    const updatedAt = input.updatedAt ?? Date.now();
    this.db
      .prepare(`INSERT INTO connectors_config (connector_id, kind, name, enabled, config_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(connector_id) DO UPDATE SET
          kind = excluded.kind, name = excluded.name, enabled = excluded.enabled,
          config_json = excluded.config_json, updated_at = excluded.updated_at`)
      .run(input.connectorId, input.kind, input.name, enabled ? 1 : 0, configJson, updatedAt);
    return { connectorId: input.connectorId, kind: input.kind, name: input.name, enabled, config: parseJsonObjectSafe(configJson), configJson, updatedAt };
  }

  public listConnectorConfigs(kind?: ConnectorConfigKind): PersistedConnectorConfigRecord[] {
    const rows = (
      kind
        ? this.db.prepare('SELECT * FROM connectors_config WHERE kind = ? ORDER BY updated_at DESC').all(kind)
        : this.db.prepare('SELECT * FROM connectors_config ORDER BY updated_at DESC').all()
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const configJson = String(r.config_json ?? '{}');
      return {
        connectorId: String(r.connector_id), kind: String(r.kind) as ConnectorConfigKind, name: String(r.name),
        enabled: Number(r.enabled) !== 0, config: parseJsonObjectSafe(configJson), configJson, updatedAt: Number(r.updated_at),
      };
    });
  }

  public deleteConnectorConfig(connectorId: string): boolean {
    return Number(this.db.prepare('DELETE FROM connectors_config WHERE connector_id = ?').run(connectorId).changes ?? 0) > 0;
  }

  public upsertComputerNode(input: UpsertComputerNodeInput): PersistedComputerNodeRecord {
    if (!VALID_NODE_TARGETS.has(input.target)) throw new Error(`Invalid computer node target: ${String(input.target)}`);
    const routingJson = serializeJsonObject(input.routingJson, input.routing, 'routingJson');
    const endpointUrl = input.endpointUrl != null && input.endpointUrl !== '' ? String(input.endpointUrl) : null;
    const status = input.status?.trim() || 'online';
    const updatedAt = input.updatedAt ?? Date.now();
    this.db
      .prepare(`INSERT INTO computer_nodes (node_id, target, label, endpoint_url, status, routing_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(node_id) DO UPDATE SET
          target = excluded.target, label = excluded.label, endpoint_url = excluded.endpoint_url,
          status = excluded.status, routing_json = excluded.routing_json, updated_at = excluded.updated_at`)
      .run(input.nodeId, input.target, input.label, endpointUrl, status, routingJson, updatedAt);
    return { nodeId: input.nodeId, target: input.target, label: input.label, endpointUrl, status, routing: parseJsonObjectSafe(routingJson), routingJson, updatedAt };
  }

  public listComputerNodes(): PersistedComputerNodeRecord[] {
    const rows = this.db.prepare('SELECT * FROM computer_nodes ORDER BY updated_at DESC').all() as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const routingJson = String(r.routing_json ?? '{}');
      return {
        nodeId: String(r.node_id), target: String(r.target) as ComputerNodeTarget, label: String(r.label),
        endpointUrl: r.endpoint_url != null ? String(r.endpoint_url) : null, status: String(r.status),
        routing: parseJsonObjectSafe(routingJson), routingJson, updatedAt: Number(r.updated_at),
      };
    });
  }

  public upsertStripeEscrowIntent(input: UpsertStripeEscrowIntentInput): PersistedStripeEscrowIntentRecord {
    assertSafeStripePaymentToken(input.paymentToken);
    if (!Number.isFinite(input.amountUsd) || input.amountUsd < 0) throw new Error('amountUsd must be a non-negative finite number');
    const paymentToken = input.paymentToken.trim();
    const currency = (input.currency?.trim() || 'USD').toUpperCase();
    const captureMethod = input.captureMethod?.trim() || 'manual';
    const status = input.status?.trim() || 'requires_capture';
    const updatedAt = input.updatedAt ?? Date.now();
    this.db
      .prepare(`INSERT INTO stripe_escrow_intents (
          intent_id, order_id, trip_id, participant_user_id, amount_usd, currency, payment_token, capture_method, status, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(intent_id) DO UPDATE SET
          order_id = excluded.order_id, trip_id = excluded.trip_id, participant_user_id = excluded.participant_user_id,
          amount_usd = excluded.amount_usd, currency = excluded.currency, payment_token = excluded.payment_token,
          capture_method = excluded.capture_method, status = excluded.status, updated_at = excluded.updated_at`)
      .run(input.intentId, input.orderId, input.tripId, input.participantUserId, input.amountUsd, currency, paymentToken, captureMethod, status, updatedAt);
    return { intentId: input.intentId, orderId: input.orderId, tripId: input.tripId, participantUserId: input.participantUserId, amountUsd: input.amountUsd, currency, paymentToken, captureMethod, status, updatedAt };
  }

  public getStripeEscrowIntent(intentId: string): PersistedStripeEscrowIntentRecord | null {
    const r = this.db.prepare('SELECT * FROM stripe_escrow_intents WHERE intent_id = ? LIMIT 1').get(intentId) as Record<string, unknown> | undefined;
    return r ? this.mapIntentRow(r) : null;
  }

  public listStripeEscrowIntents(orderId?: string): PersistedStripeEscrowIntentRecord[] {
    const rows = (
      orderId
        ? this.db.prepare('SELECT * FROM stripe_escrow_intents WHERE order_id = ? ORDER BY updated_at DESC').all(orderId)
        : this.db.prepare('SELECT * FROM stripe_escrow_intents ORDER BY updated_at DESC').all()
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapIntentRow(r));
  }

  public updateStripeEscrowStatus(intentId: string, status: string): boolean {
    return Number(this.db.prepare('UPDATE stripe_escrow_intents SET status = ?, updated_at = ? WHERE intent_id = ?').run(status.trim(), Date.now(), intentId).changes ?? 0) > 0;
  }

  private mapIntentRow(r: Record<string, unknown>): PersistedStripeEscrowIntentRecord {
    return {
      intentId: String(r.intent_id), orderId: String(r.order_id), tripId: String(r.trip_id),
      participantUserId: String(r.participant_user_id), amountUsd: Number(r.amount_usd),
      currency: String(r.currency), paymentToken: String(r.payment_token),
      captureMethod: String(r.capture_method), status: String(r.status), updatedAt: Number(r.updated_at),
    };
  }
}
