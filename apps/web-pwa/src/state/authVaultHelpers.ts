import {
  buildMicroQuantileTreemap,
  computeVaultEffectiveCostAdjustment,
  ZeroKnowledgeVaultService,
  type EncryptedVaultEnvelope,
  type InviteAcceptanceResult,
  type LoyaltyWalletProfile,
  type VaultAutofillScope,
  type VaultGiftCardItem,
  type VaultItem,
  type VaultLoginItem,
  type VaultLoyaltyItem,
} from '@oasis/shared';
import type { TripRuntime } from '../runtime/tripRegistry';
import { useLayer4Store } from './useLayer4Store';
import { buildAttentionContext } from './attentionSignals';
import { useSpatialStore } from './useSpatialStore';

export type AuthModalTab = 'signin' | 'signup' | 'forgot' | 'invite';

export interface AddLoginItemInput {
  label?: string; providerDomain: string; username: string; password: string;
  totpSeed?: string; autofillScope: VaultAutofillScope; notes?: string;
}

export interface AddGiftCardItemInput {
  label?: string; merchant: string; faceValueUsd: number; remainingBalanceUsd: number;
  maskedCode: string; encryptedPin?: string; barcodeValue?: string; expiresAt?: string; notes?: string;
}

export interface AddLoyaltyItemInput {
  label?: string; programName: string; memberNumber: string; pointsBalance: number;
  eliteTier: string; freeNightAwards: number; pointValueUsd?: number; expirationCliffDate?: string; notes?: string;
}

export interface DesktopAuthVaultBridge {
  vault?: { saveItem?: (item: unknown) => Promise<unknown>; deleteItem?: (req: { itemId: string }) => Promise<unknown> };
  auth?: { saveSession?: (session: unknown) => Promise<unknown>; revokeAllSessions?: (req: { userId: string }) => Promise<unknown> };
  invites?: { save?: (invite: unknown) => Promise<unknown>; accept?: (req: { inviteId: string; userId: string }) => Promise<unknown> };
}

export const VAULT_STORAGE_KEY = 'oasis_v2_vault_envelopes';
export const GUEST_VAULT_USER_ID = 'guest-local';
export const CLIPBOARD_CLEAR_SECONDS = 30;

const BONVOY_TIERS: ReadonlySet<LoyaltyWalletProfile['marriottBonvoyTier']> = new Set([
  'None', 'Silver', 'Gold', 'Platinum', 'Titanium', 'Ambassador',
]);
const HYATT_TIERS: ReadonlySet<LoyaltyWalletProfile['hyattTier']> = new Set([
  'None', 'Discoverist', 'Explorist', 'Globalist',
]);
const baselineEffectiveCostById = new Map<string, number>();

export const getDesktopAuthVaultBridge = (): DesktopAuthVaultBridge | undefined =>
  typeof window !== 'undefined'
    ? (window as unknown as { oasisDesktop?: DesktopAuthVaultBridge }).oasisDesktop
    : undefined;

const makeId = (prefix: string): string =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export function buildLoginVaultItem(input: AddLoginItemInput): VaultLoginItem {
  const now = Date.now();
  return {
    id: makeId('vlogin'), category: 'login',
    label: input.label?.trim() || input.providerDomain.trim(),
    providerDomain: input.providerDomain.trim(), username: input.username.trim(),
    password: input.password, totpSeed: input.totpSeed?.trim() || undefined,
    autofillScope: input.autofillScope, notes: input.notes?.trim() || undefined,
    createdAt: now, updatedAt: now,
  };
}

export function buildGiftCardVaultItem(input: AddGiftCardItemInput): VaultGiftCardItem {
  const now = Date.now();
  return {
    id: makeId('vgc'), category: 'gift_card',
    label: input.label?.trim() || `${input.merchant.trim()} Gift Card`,
    merchant: input.merchant.trim(),
    faceValueUsd: Math.max(0, Number(input.faceValueUsd) || 0),
    remainingBalanceUsd: Math.max(0, Number(input.remainingBalanceUsd) || 0),
    maskedCode: input.maskedCode.trim(), encryptedPin: input.encryptedPin?.trim() || undefined,
    barcodeValue: input.barcodeValue?.trim() || input.maskedCode.replace(/[^A-Z0-9]/gi, '') || 'OASISGC0001',
    expiresAt: input.expiresAt?.trim() || undefined, notes: input.notes?.trim() || undefined,
    createdAt: now, updatedAt: now,
  };
}

export function buildLoyaltyVaultItem(input: AddLoyaltyItemInput): VaultLoyaltyItem {
  const now = Date.now();
  return {
    id: makeId('vloy'), category: 'loyalty',
    label: input.label?.trim() || input.programName.trim(),
    programName: input.programName.trim(), memberNumber: input.memberNumber.trim(),
    pointsBalance: Math.max(0, Math.round(Number(input.pointsBalance) || 0)),
    eliteTier: input.eliteTier.trim() || 'Member',
    freeNightAwards: Math.max(0, Math.round(Number(input.freeNightAwards) || 0)),
    pointValueUsd: input.pointValueUsd, expirationCliffDate: input.expirationCliffDate?.trim() || undefined,
    notes: input.notes?.trim() || undefined, createdAt: now, updatedAt: now,
  };
}

export function readStoredEnvelopes(): EncryptedVaultEnvelope[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as EncryptedVaultEnvelope[]) : [];
  } catch {
    return [];
  }
}

export function persistEnvelopesForUser(userId: string, userEnvelopes: EncryptedVaultEnvelope[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const others = readStoredEnvelopes().filter((e) => e.userId !== userId);
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify([...others, ...userEnvelopes]));
  } catch { /* ignore quota errors */ }
}

export function clearStoredEnvelopes(): void {
  if (typeof localStorage === 'undefined') return;
  try { localStorage.removeItem(VAULT_STORAGE_KEY); } catch { /* noop */ }
}

export function createHydratedVaultForUser(userId: string): {
  service: ZeroKnowledgeVaultService;
  envelopes: EncryptedVaultEnvelope[];
} {
  const service = new ZeroKnowledgeVaultService({ userId });
  const stored = readStoredEnvelopes().filter((e) => e.userId === userId);
  if (stored.length > 0) void service.importEncryptedEnvelopes(stored).catch(() => {});
  return { service, envelopes: stored };
}

export function estimateVaultSavingsUsd(items: readonly VaultItem[]): number {
  let total = 0;
  for (const item of items) {
    if (item.category === 'gift_card') {
      if (!item.expiresAt || Date.parse(item.expiresAt) >= Date.now()) total += Math.max(0, item.remainingBalanceUsd);
    } else if (item.category === 'loyalty') {
      const pVal = item.pointValueUsd ?? (item.programName.toLowerCase().includes('hyatt') ? 0.018 : 0.0085);
      total += item.pointsBalance * pVal + item.freeNightAwards * 350;
    } else if (item.category === 'card') {
      for (const c of item.annualCredits) total += Math.max(0, c.remainingUsd);
    }
  }
  return Math.round(total);
}

export function syncLoyaltyToLayer4Wallet(item: VaultLoyaltyItem): void {
  const lower = item.programName.toLowerCase();
  const patch: Partial<LoyaltyWalletProfile> = {};
  if (lower.includes('marriott') || lower.includes('bonvoy')) {
    const tier = item.eliteTier as LoyaltyWalletProfile['marriottBonvoyTier'];
    if (BONVOY_TIERS.has(tier)) patch.marriottBonvoyTier = tier;
    patch.bonvoyPointsBalance = item.pointsBalance;
    patch.bonvoyFnaCount = item.freeNightAwards;
  } else if (lower.includes('hyatt')) {
    const tier = item.eliteTier as LoyaltyWalletProfile['hyattTier'];
    if (HYATT_TIERS.has(tier)) patch.hyattTier = tier;
  }
  if (Object.keys(patch).length > 0) useLayer4Store.getState().updateWallet(patch);
}

export function enrollAcceptedPeerInRuntime(rt: TripRuntime, res: InviteAcceptanceResult): void {
  if (!res.accepted || !res.actor) return;
  rt.presence.upsertRemotePeer({
    peerId: res.actor.peerId, displayName: res.actor.displayName ?? res.actor.peerId,
    avatarColor: '#10B981', role: res.actor.role, archetype: res.actor.archetype,
    cursor: { worldX: 1800, worldY: 1400 },
    viewportBounds: { x: 1200, y: 900, width: 1200, height: 800, scale: 1 },
    currentLod: 'LOD 1', focusedItemId: null, hoverId: null, updatedAt: Date.now(),
  });
}

export function applyVaultEffectiveCostToSpatialStore(vaultItems: readonly VaultItem[]): void {
  const sp = useSpatialStore.getState();
  const updatedItems = sp.items.map((item) => {
    if (!baselineEffectiveCostById.has(item.id)) baselineEffectiveCostById.set(item.id, item.effectiveCost);
    const baseline = baselineEffectiveCostById.get(item.id)!;
    const adj = vaultItems.length > 0 ? computeVaultEffectiveCostAdjustment(vaultItems, item) : null;
    const nextEff = adj ? Math.max(0, Math.round(baseline - adj.totalVaultOffsetUsd)) : baseline;
    return nextEff === item.effectiveCost ? item : { ...item, effectiveCost: nextEff };
  });
  if (!updatedItems.some((it, i) => it !== sp.items[i])) return;
  const nextReqId = sp.layoutRequestSeq + 1;
  const nextLayout = buildMicroQuantileTreemap({
    requestId: nextReqId, items: updatedItems, xAxis: sp.xAxis, yAxis: sp.yAxis,
    effectiveCostMode: sp.effectiveCostMode, searchMode: sp.searchMode, filters: sp.filters,
    eliminatedIds: sp.eliminatedIds, constitution: sp.tripDna.tripConstitution, saliencePolicy: sp.saliencePolicy,
    attention: buildAttentionContext(),
  });
  useSpatialStore.setState({ items: updatedItems, layout: nextLayout, layoutRequestSeq: nextReqId });
}

export function resetVaultBaselineMap(): void {
  baselineEffectiveCostById.clear();
}
