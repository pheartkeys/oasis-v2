import type { CrdtActor } from '../crdt/crdtTypes';
import type { DryRunGhostDiff, FreeFallOperatingMode } from '../handsfree/handsfreeTypes';

export type AgentExecutionMode = FreeFallOperatingMode;

export type McpToolCategory =
  | 'spatial'
  | 'compare'
  | 'salience'
  | 'trip_dock'
  | 'guide'
  | 'collaboration'
  | 'intake_scout'
  | 'lifecycle_ontrip'
  | 'advisor_pro';

export interface McpJsonSchemaProperty {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  description?: string;
  enum?: readonly string[];
  items?: { type: string };
}

export interface McpToolInputSchema {
  type: 'object';
  properties: Record<string, McpJsonSchemaProperty>;
  required?: readonly string[];
}

export interface McpToolDefinition {
  name: string;
  category: McpToolCategory;
  description: string;
  mutatesState: boolean;
  autonomyTier: 1 | 2 | 3;
  requiredSurface?: 'advisor_backstage';
  guideModeBehavior: 'allow' | 'convert_to_spotlight' | 'block';
  inputSchema: McpToolInputSchema;
}

export interface McpExecutionContext {
  tripId: string;
  actor: CrdtActor;
  executionMode: AgentExecutionMode;
  targetSurface?: 'client_frontstage' | 'advisor_backstage';
}

export interface McpCallResult {
  ok: boolean;
  toolName: string;
  status:
    | 'executed'
    | 'dry_run_preview'
    | 'deferred_in_background_mode'
    | 'staged_in_guide_mode'
    | 'tier3_human_gate_required'
    | 'forbidden_scope'
    | 'validation_error'
    | 'unknown_tool';
  data?: Record<string, unknown>;
  spotlightItemIds?: string[];
  approvalRequestId?: string;
  ghostDiff?: DryRunGhostDiff;
  message: string;
}

export type McpToolHandler = (
  toolName: string,
  args: Record<string, unknown>,
  ctx: McpExecutionContext,
) => Promise<Record<string, unknown>> | Record<string, unknown>;
