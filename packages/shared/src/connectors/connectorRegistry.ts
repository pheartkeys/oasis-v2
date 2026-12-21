import type { MosaicItem } from '../types';
import type { VaultLoyaltyItem } from '../vault/vaultTypes';
import { AwardWalletAdapter } from './awardWalletAdapter';
import type {
  AwardWalletSyncResult,
  BotChannelScope,
  BotDirectoryEntry,
  ExternalMcpServerConfig,
  MembershipCategory,
  MembershipPerkAdjustment,
  ProgramMembershipEntry,
} from './connectorTypes';
import { ExternalMcpAdapter } from './externalMcpAdapter';

const DEFAULT_EXTERNAL_SERVERS: readonly ExternalMcpServerConfig[] = [
  { id: 'opentable-concierge', name: 'OpenTable Concierge MCP', description: 'Live dining inventory & Tier 2 hold drafts.', transport: 'http_sse', endpoint: 'https://mcp.opentable.example/sse', permissionScope: 'tier2_draft', enabled: false },
  { id: 'flightaware-telemetry', name: 'FlightAware Telemetry MCP', description: 'Read-only live tail tracking & ATC delay indices.', transport: 'http_sse', endpoint: 'https://mcp.flightaware.example/sse', permissionScope: 'read_only', enabled: false },
];

const BUILT_IN_BOTS: readonly BotDirectoryEntry[] = [
  { id: 'bot-oasis', handle: '@oasis', name: 'Oasis Orchestrator', isBuiltIn: true, channelScope: ['all'], governanceTierCap: 'Tier Z', systemBrief: 'Primary spatial trip orchestrator for combinatorial planning, arbitrage, and group mediation.', muted: false, createdAt: 1700000000000 },
  { id: 'bot-scout', handle: '@scout', name: 'Scout Field Verifier', isBuiltIn: true, channelScope: ['spatial_hud', 'public_thread'], governanceTierCap: 'Tier X', systemBrief: 'Sandboxed DOM verifier for hidden resort fees, ADA specs, Wi-Fi speeds, and 61-day churn alerts.', muted: false, createdAt: 1700000000000 },
  { id: 'bot-concierge', handle: '@concierge', name: 'Concierge Trip Desk', isBuiltIn: true, channelScope: ['public_thread', 'pairwise_dm', 'advisor_backstage'], governanceTierCap: 'Tier Y', systemBrief: 'Fast execution assistant for dining requests, transfer staging, and on-trip recovery drafts.', muted: false, createdAt: 1700000000000 },
];

const DEFAULT_MEMBERSHIPS: readonly ProgramMembershipEntry[] = [
  { id: 'mem-mvc-abound', category: 'vacation_club', name: 'MVC Abound Reserve', tier: 'Reserve', active: true, annualCreditUsd: 150, perks: ['30% Last-Minute Point Discount', '13-Month Priority Window', 'No Resort Fee on Villa Stays'], lodPillLabel: 'MVC Reserve', linkedProvider: 'marriott_vacation_club' },
  { id: 'mem-priority-pass', category: 'airport_security', name: 'Priority Pass Select', tier: 'Select', active: true, annualCreditUsd: 35, perks: ['1,500+ Airport Lounges Worldwide', '2 Complimentary Guests'], lodPillLabel: 'Priority Pass', linkedProvider: 'priority_pass' },
  { id: 'mem-clear-plus', category: 'airport_security', name: 'CLEAR Plus', tier: 'Plus', active: true, annualCreditUsd: 199, perks: ['Biometric Airport Security Lane'], lodPillLabel: 'CLEAR Plus', linkedProvider: 'clear' },
  { id: 'mem-global-entry', category: 'airport_security', name: 'Global Entry / TSA PreCheck', tier: 'Trusted Traveler', active: true, annualCreditUsd: 120, perks: ['Expedited U.S. Customs', 'TSA PreCheck Lanes'], lodPillLabel: 'Global Entry', linkedProvider: 'cbp_ttp' },
  { id: 'mem-resy-gda', category: 'dining_experience', name: 'Resy Global Dining Access', tier: 'Global Dining Access', active: true, annualCreditUsd: 100, perks: ['Priority Table Releases', 'Exclusive Chef Counter Access'], lodPillLabel: 'Resy GDA', linkedProvider: 'resy' },
  { id: 'mem-costco-travel', category: 'vacation_club', name: 'Costco Travel Executive', tier: 'Executive', active: true, annualCreditUsd: 150, perks: ['2% Executive Travel Rebate', 'Resort & Cruise Credit Bundles'], lodPillLabel: 'Costco Exec', linkedProvider: 'costco_travel' },
  { id: 'mem-amex-fhr', category: 'credit_card_benefit', name: 'Amex Platinum Fine Hotels', tier: 'Platinum FHR', active: true, annualCreditUsd: 200, perks: ['$100 Property Credit', 'Daily Breakfast for 2', 'Guaranteed 4 PM Late Checkout'], lodPillLabel: 'Amex FHR', linkedProvider: 'amex_fhr' },
  { id: 'mem-claude-max', category: 'ai_subscription', name: 'Claude Max BYOS', tier: 'Max 20x', active: true, perks: ['Tier Z Frontier Reasoning Pool', 'Zero Marginal API Cost'], lodPillLabel: 'Claude Max', linkedProvider: 'claude' },
];

const round2 = (n: number): number => Math.round(Math.max(0, n) * 100) / 100;

function buildHaystack(item: MosaicItem): string {
  return [
    item.title, item.location, item.region, item.vertical, item.summary,
    item.aboundVilla?.homeResortBrand ?? '', item.bonvoyBridge?.brand ?? '',
    ...item.perkBadges, ...item.goalTags,
  ].join(' ').toLowerCase();
}

export function computeMembershipPerkAdjustment(
  memberships: readonly ProgramMembershipEntry[],
  item: MosaicItem,
): MembershipPerkAdjustment {
  const haystack = buildHaystack(item);
  const isLodging = item.vertical === 'hotel' || item.vertical === 'resort';
  const isAir = item.vertical === 'private_jet' || item.specs.directFlight || /flight|air|airport|charter/i.test(haystack);
  const isDining = item.vertical === 'experience' || /dining|restaurant|chef|omakase/i.test(haystack);
  const isMarriott = Boolean(item.aboundVilla || item.bonvoyBridge) || /marriott|bonvoy|westin|sheraton|ritz/i.test(haystack);

  let totalCreditUsd = 0;
  const activePerkPills: string[] = [];
  const notes: string[] = [];

  for (const m of memberships) {
    if (!m.active) continue;
    const tag = `${m.name} ${m.linkedProvider ?? ''}`.toLowerCase();
    if (m.category === 'vacation_club') {
      if (tag.includes('mvc') || tag.includes('abound')) {
        if (isLodging && isMarriott) {
          const offset = item.mandatoryLocalFee > 0 ? item.mandatoryLocalFee : Math.min(m.annualCreditUsd ?? 125, item.price);
          totalCreditUsd += offset;
          activePerkPills.push(m.lodPillLabel);
          notes.push(`${m.name}: -$${round2(offset)} owner villa fee/perk offset`);
        }
      } else if (isLodging || item.vertical === 'cruise') {
        const rebate = Math.min(m.annualCreditUsd ?? 150, round2(item.price * 0.02));
        if (rebate > 0) {
          totalCreditUsd += rebate;
          activePerkPills.push(m.lodPillLabel);
          notes.push(`${m.name}: -$${rebate} 2% executive rebate`);
        }
      }
    } else if (m.category === 'credit_card_benefit' && isLodging && item.price >= 250) {
      const credit = Math.min(m.annualCreditUsd ?? 200, item.price);
      if (credit > 0) {
        totalCreditUsd += credit;
        activePerkPills.push(m.lodPillLabel);
        notes.push(`${m.name}: -$${round2(credit)} FHR credit & perks`);
      }
    } else if (m.category === 'dining_experience' && isDining) {
      const credit = Math.min(m.annualCreditUsd ?? 100, round2(item.price * 0.5));
      if (credit > 0) {
        totalCreditUsd += credit;
        activePerkPills.push(m.lodPillLabel);
        notes.push(`${m.name}: -$${credit} dining priority credit`);
      }
    } else if (m.category === 'airport_security' && isAir) {
      activePerkPills.push(m.lodPillLabel);
      if (tag.includes('priority pass')) {
        const loungeVal = Math.min(m.annualCreditUsd ?? 35, item.price);
        totalCreditUsd += loungeVal;
        notes.push(`${m.name}: -$${round2(loungeVal)} lounge access value`);
      } else {
        notes.push(`${m.name}: expedited airport transit included`);
      }
    }
  }

  return {
    totalCreditUsd: round2(Math.min(Math.max(0, item.price), totalCreditUsd)),
    activePerkPills: Array.from(new Set(activePerkPills)),
    notes,
  };
}

export class ConnectorRegistry {
  public readonly mcp = new ExternalMcpAdapter();
  public readonly awardWallet = new AwardWalletAdapter();
  public lastSyncResult: AwardWalletSyncResult | null = null;
  public pendingLockedVaultItems: VaultLoyaltyItem[] = [];

  private bots = new Map<string, BotDirectoryEntry>();
  private memberships = new Map<string, ProgramMembershipEntry>();

  constructor() {
    for (const srv of DEFAULT_EXTERNAL_SERVERS) this.mcp.registerServer(srv);
    for (const bot of BUILT_IN_BOTS) this.bots.set(bot.id, { ...bot, channelScope: [...bot.channelScope] });
    for (const mem of DEFAULT_MEMBERSHIPS) this.memberships.set(mem.id, { ...mem, perks: [...mem.perks] });
  }

  public registerCustomBot(input: {
    id?: string;
    handle: string;
    name: string;
    channelScope?: BotChannelScope[];
    governanceTierCap?: BotDirectoryEntry['governanceTierCap'];
    systemBrief: string;
    muted?: boolean;
    nowMs?: number;
  }): BotDirectoryEntry {
    const cleanHandle = input.handle.trim().toLowerCase().replace(/^@*/, '@');
    if (cleanHandle.length < 2) throw new Error('BOT_INVALID_HANDLE: Bot handle is required');
    for (const b of this.bots.values()) {
      if (b.handle.toLowerCase() === cleanHandle) {
        throw new Error(`BOT_DUPLICATE_HANDLE: Handle "${cleanHandle}" is already registered`);
      }
    }
    const id = input.id?.trim() || `bot-custom-${cleanHandle.slice(1).replace(/[^a-z0-9_-]/g, '')}`;
    const entry: BotDirectoryEntry = {
      id, handle: cleanHandle, name: input.name.trim(), isBuiltIn: false,
      channelScope: input.channelScope?.length ? [...input.channelScope] : ['public_thread'],
      governanceTierCap: input.governanceTierCap ?? 'Tier Y',
      systemBrief: input.systemBrief.trim(), muted: Boolean(input.muted), createdAt: input.nowMs ?? Date.now(),
    };
    this.bots.set(id, entry);
    return { ...entry, channelScope: [...entry.channelScope] };
  }

  public updateBot(
    id: string,
    patch: Partial<Pick<BotDirectoryEntry, 'name' | 'channelScope' | 'governanceTierCap' | 'systemBrief' | 'muted'>>,
  ): BotDirectoryEntry | null {
    const existing = this.bots.get(id);
    if (!existing) return null;
    const updated: BotDirectoryEntry = {
      ...existing, ...patch, id: existing.id, handle: existing.handle, isBuiltIn: existing.isBuiltIn,
      channelScope: patch.channelScope ? [...patch.channelScope] : [...existing.channelScope],
    };
    this.bots.set(id, updated);
    return { ...updated, channelScope: [...updated.channelScope] };
  }

  public toggleBotMuted(id: string, muted?: boolean): BotDirectoryEntry | null {
    const existing = this.bots.get(id);
    return existing ? this.updateBot(id, { muted: muted ?? !existing.muted }) : null;
  }

  public removeCustomBot(id: string): boolean {
    const existing = this.bots.get(id);
    return existing && !existing.isBuiltIn ? this.bots.delete(id) : false;
  }

  public listBots(): BotDirectoryEntry[] {
    return Array.from(this.bots.values()).map((b) => ({ ...b, channelScope: [...b.channelScope] }));
  }

  public listActiveBotHandles(): string[] {
    return Array.from(this.bots.values()).filter((b) => !b.muted).map((b) => b.handle);
  }

  public async syncAwardWallet(params: {
    apiKey?: string;
    userId: string;
    vaultUnlocked: boolean;
    fetchImpl?: typeof fetch;
    nowMs?: number;
  }): Promise<{ syncResult: AwardWalletSyncResult; vaultItems: VaultLoyaltyItem[]; stagedForUnlock: boolean }> {
    const syncResult = await this.awardWallet.syncAccounts(params);
    this.lastSyncResult = syncResult;
    const vaultItems = this.awardWallet.mapAwardWalletToVaultLoyalty(syncResult);
    if (!params.vaultUnlocked) {
      const byId = new Map(this.pendingLockedVaultItems.map((i) => [i.id, i]));
      for (const item of vaultItems) byId.set(item.id, item);
      this.pendingLockedVaultItems = Array.from(byId.values());
      return { syncResult, vaultItems, stagedForUnlock: true };
    }
    this.pendingLockedVaultItems = [];
    return { syncResult, vaultItems, stagedForUnlock: false };
  }

  public flushPendingLockedVaultItems(): VaultLoyaltyItem[] {
    const flushed = this.pendingLockedVaultItems.map((i) => ({ ...i }));
    this.pendingLockedVaultItems = [];
    return flushed;
  }

  public addMembership(entry: ProgramMembershipEntry): ProgramMembershipEntry {
    if (!entry.id.trim() || !entry.name.trim()) throw new Error('MEMBERSHIP_INVALID: id and name are required');
    const stored: ProgramMembershipEntry = { ...entry, perks: [...entry.perks] };
    this.memberships.set(stored.id, stored);
    return { ...stored, perks: [...stored.perks] };
  }

  public toggleMembership(id: string, active?: boolean): ProgramMembershipEntry | null {
    const existing = this.memberships.get(id);
    if (!existing) return null;
    const updated: ProgramMembershipEntry = { ...existing, active: active ?? !existing.active, perks: [...existing.perks] };
    this.memberships.set(id, updated);
    return { ...updated, perks: [...updated.perks] };
  }

  public removeMembership(id: string): boolean {
    return this.memberships.delete(id);
  }

  public listMemberships(category?: MembershipCategory): ProgramMembershipEntry[] {
    return Array.from(this.memberships.values())
      .filter((m) => !category || m.category === category)
      .map((m) => ({ ...m, perks: [...m.perks] }));
  }

  public computePerkAdjustmentForItem(item: MosaicItem): MembershipPerkAdjustment {
    return computeMembershipPerkAdjustment(this.listMemberships(), item);
  }
}
