import type { VaultAutofillContext } from '../vault/vaultTypes';

export type ComputerNodeTarget = 'local_machine' | 'cloud_computer';

export type ComputerNodeStatus = 'online' | 'degraded' | 'offline' | 'paused';

export type ComputerTaskKind =
  | 'scout_verify'
  | 'dom_distill'
  | 'browser_autofill'
  | 'awardwallet_sync'
  | 'mcp_probe'
  | 'price_watch'
  | 'remote_session';

export interface ComputerNodeState {
  target: ComputerNodeTarget;
  label: string;
  status: ComputerNodeStatus;
  cpuPct: number;
  tokensPerMin: number;
  activeDuties: string[];
  endpointUrl: string;
  lastHeartbeatAt: number;
  activeSessionIds: string[];
}

export interface RemotePipFrame {
  sessionId: string;
  nodeTarget: ComputerNodeTarget;
  url: string;
  title: string;
  viewportWidth: number;
  viewportHeight: number;
  capturedAt: number;
  requiresHumanAssist: boolean;
  wafSignature: string | null;
  statusMessage: string;
  frameDataUrl?: string;
}

export interface ComputerTaskRequest {
  taskId: string;
  sessionId?: string;
  kind: ComputerTaskKind;
  title: string;
  url?: string;
  preferredTarget?: ComputerNodeTarget;
  payload?: Record<string, unknown>;
  credentialContext?: VaultAutofillContext;
  containsCredentials?: boolean;
  rawHtmlHint?: string;
}

export interface ComputerTaskResult {
  ok: boolean;
  taskId: string;
  sessionId: string;
  executedOn: ComputerNodeTarget;
  usedFailover: boolean;
  failoverReason?: string;
  durationMs: number;
  tokensUsed: number;
  pipFrame?: RemotePipFrame;
  output?: Record<string, unknown>;
  error?: string;
}

export type ComputerTaskRunner = (
  req: ComputerTaskRequest,
  node: ComputerNodeState,
) => Promise<{
  output?: Record<string, unknown>;
  tokensUsed?: number;
  rawHtml?: string;
  pipFrame?: Partial<RemotePipFrame>;
}>;

export interface FleetRoutingConfig {
  globalTarget: ComputerNodeTarget;
  taskOverrides: Partial<Record<ComputerTaskKind, ComputerNodeTarget>>;
  failoverEnabled: boolean;
}
