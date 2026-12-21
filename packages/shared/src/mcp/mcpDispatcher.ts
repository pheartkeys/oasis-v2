import { canArchetypeAccessDocScope } from '../archetypes/archetypeRegistry';
import { MCP_TOOLS_BY_NAME } from './mcpToolCatalog';
import type { McpCallResult, McpExecutionContext, McpToolDefinition, McpToolHandler } from './mcpTypes';

function validateToolArgs(tool: McpToolDefinition, args: Record<string, unknown>): string | null {
  for (const reqKey of tool.inputSchema.required ?? []) {
    if (args[reqKey] === undefined || args[reqKey] === null) {
      return `Missing required argument "${reqKey}" for tool "${tool.name}"`;
    }
  }
  for (const [k, prop] of Object.entries(tool.inputSchema.properties)) {
    const val = args[k];
    if (val === undefined || val === null) continue;
    if (prop.type === 'array' && !Array.isArray(val)) {
      return `Argument "${k}" must be an array`;
    }
    if (prop.type !== 'array' && typeof val !== prop.type) {
      return `Argument "${k}" must be of type ${prop.type}`;
    }
    if (prop.enum && typeof val === 'string' && !prop.enum.includes(val)) {
      return `Argument "${k}" must be one of: ${prop.enum.join(', ')}`;
    }
  }
  return null;
}

function requiresTier3HumanGate(tool: McpToolDefinition, args: Record<string, unknown>): {
  required: boolean;
  reason: string;
} {
  if (tool.autonomyTier === 3) {
    if (tool.name === 'apply_audible') {
      const fareDelta = Number(args.fareDeltaUsd ?? 0);
      const irrevPts = Boolean(args.irreversiblePoints);
      if (fareDelta > 0 || irrevPts) {
        return {
          required: true,
          reason: `Audible "${String(args.audibleId)}" involves $${fareDelta} fare delta or irreversible points (Tier 3 un-bypassable human confirmation required)`,
        };
      }
      // Zero-cost audibles still require Tier 3 confirmation unless explicitly waived by human UI
      return {
        required: true,
        reason: `Audible "${String(args.audibleId)}" modifies booked itinerary segments (Tier 3 confirmation required)`,
      };
    }
    return {
      required: true,
      reason: `Tool "${tool.name}" is Tier 3 gated and cannot auto-execute even in Drive Mode`,
    };
  }
  return { required: false, reason: '' };
}

/**
 * Validated, Governance-Enforcing MCP Dispatcher shared by Electron's `OasisMcpServer`
 * and Browser/PWA's `window.__OASIS_MCP__`.
 * Enforces:
 *  1. Declarative JSON schema validation
 *  2. `advisor_backstage` archetype & role permission checks
 *  3. Un-bypassable Tier 3 Human Confirmation Gates (even in Drive Mode!)
 *  4. Non-mutating `Guide Mode` vs. reversible `Drive Mode` semantics
 */
export async function executeMcpToolCall(params: {
  toolName: string;
  args?: Record<string, unknown>;
  context: McpExecutionContext;
  handler: McpToolHandler;
}): Promise<McpCallResult> {
  const { toolName, args = {}, context, handler } = params;
  const tool = MCP_TOOLS_BY_NAME.get(toolName);
  if (!tool) {
    return {
      ok: false,
      toolName,
      status: 'unknown_tool',
      message: `Unknown Oasis MCP tool: "${toolName}"`,
    };
  }

  const validationError = validateToolArgs(tool, args);
  if (validationError) {
    return {
      ok: false,
      toolName,
      status: 'validation_error',
      message: validationError,
    };
  }

  if (
    tool.requiredSurface === 'advisor_backstage' &&
    !canArchetypeAccessDocScope(context.actor.archetype, context.actor.role, 'advisor_backstage')
  ) {
    return {
      ok: false,
      toolName,
      status: 'forbidden_scope',
      message: `Tool "${toolName}" requires advisor_backstage privileges (travel_agent + Organizer)`,
    };
  }

  // Un-bypassable Tier 3 human gate — NEVER bypassed by Drive Mode or Voice!
  const tier3 = requiresTier3HumanGate(tool, args);
  if (tier3.required) {
    return {
      ok: false,
      toolName,
      status: 'tier3_human_gate_required',
      approvalRequestId: `tier3-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      message: tier3.reason,
      data: { stagedArgs: args },
    };
  }

  // Guide Mode etiquette: convert mutating spatial/dock calls into non-mutating guide_highlight spotlights
  if (context.executionMode === 'guide' && tool.guideModeBehavior === 'convert_to_spotlight') {
    const spotlightItemIds =
      typeof args.itemId === 'string'
        ? [args.itemId]
        : Array.isArray(args.itemIds)
          ? args.itemIds.map(String)
          : [];
    if (spotlightItemIds.length > 0) {
      await handler(
        'guide_highlight',
        { itemIds: spotlightItemIds, rationale: `Guide Mode staged ${toolName}` },
        context,
      );
    }
    return {
      ok: true,
      toolName,
      status: 'staged_in_guide_mode',
      spotlightItemIds,
      data: { stagedArgs: args, mutatedState: false },
      message: `Guide Mode active: staged "${toolName}" non-destructively as spotlight suggestion`,
    };
  }

  if (context.executionMode === 'guide' && tool.guideModeBehavior === 'block') {
    return {
      ok: false,
      toolName,
      status: 'staged_in_guide_mode',
      message: `Guide Mode blocked "${toolName}" until Drive Mode or human confirmation`,
    };
  }

  const data = await handler(toolName, args, context);
  return {
    ok: true,
    toolName,
    status: 'executed',
    data,
    message: `Executed "${toolName}" (${context.executionMode} mode)`,
  };
}
