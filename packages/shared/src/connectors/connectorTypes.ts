import type { GovernanceTierLabel } from '../governance/governanceTypes';
import type { McpToolDefinition, McpToolInputSchema } from '../mcp/mcpTypes';

export type ExternalMcpTransport = 'stdio' | 'http_sse';
export type ExternalMcpPermissionScope = 'read_only' | 'spatial_steer' | 'tier2_draft';

export interface ExternalMcpServerConfig {
  id: string;
  name: string;
  description?: string;
  transport: ExternalMcpTransport;
  endpoint?: string;
  command?: string;
  args?: string[];
  envKeys?: string[];
  permissionScope: ExternalMcpPermissionScope;
  enabled: boolean;
  authHeaderName?: string;
  createdAt?: number;
}

export interface DiscoveredExternalTool {
  serverId: string;
  rawName: string;
  namespacedName: string;
  description: string;
  permissionScope: ExternalMcpPermissionScope;
  autonomyTier: 1 | 2;
  requiresTier3Approval: false;
  inputSchema: McpToolInputSchema;
}

export interface MergedMcpToolDefinition extends McpToolDefinition {
  source: 'core' | 'external';
  serverId?: string;
  permissionScope?: ExternalMcpPermissionScope;
  requiresTier3Approval: boolean;
}

export interface ExternalMcpHealthResult {
  serverId: string;
  ok: boolean;
  status: 'online' | 'sandbox_fallback' | 'offline' | 'rejected';
  transport: ExternalMcpTransport;
  latencyMs: number;
  toolCount: number;
  discoveredTools: DiscoveredExternalTool[];
  checkedAt: number;
  error?: string;
}

export type BotChannelScope =
  | 'public_thread'
  | 'pairwise_dm'
  | 'spatial_hud'
  | 'advisor_backstage'
  | 'all';

export interface BotDirectoryEntry {
  id: string;
  handle: string;
  name: string;
  isBuiltIn: boolean;
  channelScope: BotChannelScope[];
  governanceTierCap: GovernanceTierLabel;
  systemBrief: string;
  muted: boolean;
  createdAt: number;
}

export type AwardWalletProgramKind =
  | 'hotel'
  | 'airline'
  | 'bank_points'
  | 'rental_car'
  | 'cruise'
  | 'other';

export interface AwardWalletAccountBalance {
  accountId: string;
  providerCode: string;
  programName: string;
  kind: AwardWalletProgramKind;
  memberNumber: string;
  balance: number;
  unit: 'points' | 'miles' | 'credits';
  eliteTier: string;
  freeNightAwards?: number;
  pointValueUsd: number;
  expirationDate?: string;
  lastSyncedAt: number;
}

export interface AwardWalletParsedReservation {
  id: string;
  kind: 'flight' | 'hotel' | 'car' | 'dining' | 'cruise';
  providerName: string;
  confirmationCode: string;
  title: string;
  location: string;
  startIso: string;
  endIso: string;
  estimatedValueUsd?: number;
}

export interface AwardWalletSyncResult {
  userId: string;
  source: 'awardwallet_live' | 'sandbox_deterministic';
  syncedAt: number;
  accounts: AwardWalletAccountBalance[];
  reservations: AwardWalletParsedReservation[];
  warnings: string[];
}

export type MembershipCategory =
  | 'vacation_club'
  | 'airport_security'
  | 'dining_experience'
  | 'credit_card_benefit'
  | 'ai_subscription';

export interface ProgramMembershipEntry {
  id: string;
  category: MembershipCategory;
  name: string;
  tier: string;
  active: boolean;
  annualCreditUsd?: number;
  perks: string[];
  lodPillLabel: string;
  expiresAt?: string;
  linkedProvider?: string;
}

export interface MembershipPerkAdjustment {
  totalCreditUsd: number;
  activePerkPills: string[];
  notes: string[];
}
