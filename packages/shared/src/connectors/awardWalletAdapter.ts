import type { LoyaltyWalletProfile, ProactiveWatcherAlert } from '../domain/domainTypes';
import type { VaultLoyaltyItem } from '../vault/vaultTypes';
import type {
  AwardWalletAccountBalance,
  AwardWalletParsedReservation,
  AwardWalletSyncResult,
} from './connectorTypes';

export const AWARDWALLET_API_BASE = 'https://business.awardwallet.com/api/export/v1';

const DAY_MS = 86_400_000;
const SEVERITY_RANK: Record<ProactiveWatcherAlert['severity'], number> = { critical: 3, warning: 2, info: 1 };
const round2 = (n: number): number => Math.round(n * 100) / 100;
const isoDate = (nowMs: number, offsetDays: number): string => new Date(nowMs + offsetDays * DAY_MS).toISOString().slice(0, 10);

function isoDateTime(nowMs: number, offsetDays: number, hourUtc: number): string {
  const d = new Date(nowMs + offsetDays * DAY_MS);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d.toISOString();
}

function buildSandboxSync(userId: string, nowMs: number): AwardWalletSyncResult {
  const accounts: AwardWalletAccountBalance[] = [
    { accountId: 'aw-marriott-bonvoy', providerCode: 'marriott', programName: 'Marriott Bonvoy', kind: 'hotel', memberNumber: 'MB-8841-9204', balance: 245_000, unit: 'points', eliteTier: 'Titanium', freeNightAwards: 1, pointValueUsd: 0.0085, expirationDate: isoDate(nowMs, 42), lastSyncedAt: nowMs },
    { accountId: 'aw-world-of-hyatt', providerCode: 'hyatt', programName: 'World of Hyatt', kind: 'hotel', memberNumber: 'WOH-5519-0831', balance: 68_000, unit: 'points', eliteTier: 'Globalist', freeNightAwards: 0, pointValueUsd: 0.018, expirationDate: isoDate(nowMs, 240), lastSyncedAt: nowMs },
    { accountId: 'aw-delta-skymiles', providerCode: 'delta', programName: 'Delta SkyMiles', kind: 'airline', memberNumber: 'DL-7029-4418', balance: 94_500, unit: 'miles', eliteTier: 'Platinum', pointValueUsd: 0.013, lastSyncedAt: nowMs },
    { accountId: 'aw-chase-ur', providerCode: 'chase', programName: 'Chase Ultimate Rewards', kind: 'bank_points', memberNumber: 'CSR-4412', balance: 185_000, unit: 'points', eliteTier: 'Sapphire Reserve', pointValueUsd: 0.02, lastSyncedAt: nowMs },
    { accountId: 'aw-amex-mr', providerCode: 'amex', programName: 'Amex Membership Rewards', kind: 'bank_points', memberNumber: 'AMX-9004', balance: 142_000, unit: 'points', eliteTier: 'Platinum', pointValueUsd: 0.018, lastSyncedAt: nowMs },
  ];
  const reservations: AwardWalletParsedReservation[] = [
    { id: 'aw-res-dl142', kind: 'flight', providerName: 'Delta Air Lines', confirmationCode: 'H7K9QM', title: 'DL 142 ORD -> OGG (Comfort+)', location: 'Kahului, HI (OGG)', startIso: isoDateTime(nowMs, 35, 14), endIso: isoDateTime(nowMs, 35, 22), estimatedValueUsd: 780 },
    { id: 'aw-res-mvc-maui', kind: 'hotel', providerName: 'Marriott Bonvoy', confirmationCode: 'MB9481203', title: 'Wailea Beach Resort — Oceanfront King', location: 'Wailea, Maui, HI', startIso: isoDateTime(nowMs, 35, 23), endIso: isoDateTime(nowMs, 40, 18), estimatedValueUsd: 2650 },
  ];
  return { userId, source: 'sandbox_deterministic', syncedAt: nowMs, accounts, reservations, warnings: [] };
}

function normalizeBonvoyTier(raw: string): LoyaltyWalletProfile['marriottBonvoyTier'] {
  const l = raw.toLowerCase();
  if (l.includes('ambassador')) return 'Ambassador';
  if (l.includes('titanium')) return 'Titanium';
  if (l.includes('platinum')) return 'Platinum';
  if (l.includes('gold')) return 'Gold';
  if (l.includes('silver')) return 'Silver';
  return 'None';
}

function normalizeHyattTier(raw: string): LoyaltyWalletProfile['hyattTier'] {
  const l = raw.toLowerCase();
  if (l.includes('globalist')) return 'Globalist';
  if (l.includes('explorist')) return 'Explorist';
  if (l.includes('discoverist')) return 'Discoverist';
  return 'None';
}

function normalizeAirlineTier(raw: string): LoyaltyWalletProfile['airlineEliteTier'] {
  const l = raw.toLowerCase();
  if (l.includes('executive') || l.includes('diamond') || l.includes('1k')) return 'Executive';
  if (l.includes('platinum')) return 'Platinum';
  if (l.includes('gold')) return 'Gold';
  if (l.includes('silver')) return 'Silver';
  return 'None';
}

interface RawAwardWalletResponse {
  accounts?: Array<{
    accountId?: string | number; code?: string; displayName?: string; login?: string;
    number?: string; balanceRaw?: number; balance?: string | number; eliteLevel?: string; expirationDate?: string;
  }>;
  itineraries?: Array<{
    id?: string | number; type?: string; providerName?: string; confirmationNumber?: string;
    title?: string; address?: string; startDate?: string; endDate?: string;
  }>;
}

export class AwardWalletAdapter {
  public async syncAccounts(params: {
    apiKey?: string;
    userId: string;
    fetchImpl?: typeof fetch;
    nowMs?: number;
    timeoutMs?: number;
  }): Promise<AwardWalletSyncResult> {
    const nowMs = params.nowMs ?? Date.now();
    const apiKey = params.apiKey?.trim();
    const fetchFn = params.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
    if (!apiKey || !fetchFn) return buildSandboxSync(params.userId, nowMs);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 4500);
    try {
      const res = await fetchFn(`${AWARDWALLET_API_BASE}/connectedUser/${encodeURIComponent(params.userId)}`, {
        method: 'GET',
        signal: controller.signal,
        headers: { 'X-Authentication': apiKey, Accept: 'application/json' },
      });
      if (!res.ok) {
        const fb = buildSandboxSync(params.userId, nowMs);
        fb.warnings.push(`AwardWallet API HTTP ${res.status}; hydrated deterministic sandbox fallback.`);
        return fb;
      }
      const body = (await res.json()) as RawAwardWalletResponse;
      if (!Array.isArray(body.accounts) || body.accounts.length === 0) {
        const fb = buildSandboxSync(params.userId, nowMs);
        fb.warnings.push('AwardWallet API returned zero accounts; hydrated sandbox fallback.');
        return fb;
      }
      const accounts: AwardWalletAccountBalance[] = body.accounts.map((acc, idx) => {
        const name = acc.displayName ?? `Loyalty Program ${idx + 1}`;
        const lower = name.toLowerCase();
        const kind = /delta|united|american|air|miles/.test(lower)
          ? 'airline'
          : /chase|amex|capital one|citi/.test(lower)
            ? 'bank_points'
            : 'hotel';
        const rawNum = typeof acc.balanceRaw === 'number'
          ? acc.balanceRaw
          : Number(String(acc.balance ?? '0').replace(/[^0-9.]/g, '')) || 0;
        return {
          accountId: String(acc.accountId ?? `aw-live-${idx}`),
          providerCode: acc.code ?? lower.replace(/[^a-z0-9]+/g, '_'),
          programName: name,
          kind,
          memberNumber: acc.number ?? acc.login ?? `AW-${idx + 1000}`,
          balance: Math.max(0, Math.round(rawNum)),
          unit: kind === 'airline' ? 'miles' : 'points',
          eliteTier: acc.eliteLevel ?? 'Member',
          pointValueUsd: kind === 'bank_points' ? 0.018 : kind === 'airline' ? 0.013 : 0.01,
          expirationDate: acc.expirationDate,
          lastSyncedAt: nowMs,
        };
      });
      const reservations: AwardWalletParsedReservation[] = (body.itineraries ?? []).map((it, idx) => ({
        id: String(it.id ?? `aw-itin-${idx}`),
        kind: it.type === 'flight' ? 'flight' : it.type === 'dining' ? 'dining' : 'hotel',
        providerName: it.providerName ?? 'Partner',
        confirmationCode: it.confirmationNumber ?? 'PENDING',
        title: it.title ?? 'Synced Reservation',
        location: it.address ?? 'TBD',
        startIso: it.startDate ?? isoDateTime(nowMs, 14, 15),
        endIso: it.endDate ?? isoDateTime(nowMs, 17, 11),
      }));
      return { userId: params.userId, source: 'awardwallet_live', syncedAt: nowMs, accounts, reservations, warnings: [] };
    } catch (err) {
      const fb = buildSandboxSync(params.userId, nowMs);
      const reason = err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'network error';
      fb.warnings.push(`AwardWallet live sync failed (${reason}); hydrated sandbox fallback.`);
      return fb;
    } finally {
      clearTimeout(timer);
    }
  }

  public mapAwardWalletToVaultLoyalty(syncResult: AwardWalletSyncResult): VaultLoyaltyItem[] {
    return syncResult.accounts.map((acc) => ({
      id: `vault-aw-${acc.accountId}`,
      category: 'loyalty',
      label: `${acc.programName} (${acc.eliteTier})`,
      programName: acc.programName,
      memberNumber: acc.memberNumber,
      pointsBalance: acc.balance,
      eliteTier: acc.eliteTier,
      freeNightAwards: acc.freeNightAwards ?? 0,
      pointValueUsd: acc.pointValueUsd,
      expirationCliffDate: acc.expirationDate,
      notes: `Synced from AwardWallet (${syncResult.source})`,
      createdAt: syncResult.syncedAt,
      updatedAt: syncResult.syncedAt,
    }));
  }

  public applyAwardWalletToLoyaltyWallet(
    wallet: LoyaltyWalletProfile,
    syncResult: AwardWalletSyncResult,
  ): LoyaltyWalletProfile {
    const next: LoyaltyWalletProfile = {
      ...wallet,
      mvcPointBuckets: wallet.mvcPointBuckets ? { ...wallet.mvcPointBuckets } : undefined,
    };
    for (const acc of syncResult.accounts) {
      const lower = `${acc.providerCode} ${acc.programName}`.toLowerCase();
      if (lower.includes('marriott') || lower.includes('bonvoy')) {
        next.bonvoyPointsBalance = acc.balance;
        next.marriottBonvoyTier = normalizeBonvoyTier(acc.eliteTier);
        if (typeof acc.freeNightAwards === 'number') next.bonvoyFnaCount = acc.freeNightAwards;
        next.mvcPointBuckets = {
          holdingAccount: next.mvcPointBuckets?.holdingAccount ?? 0,
          bankedExpiring: next.mvcPointBuckets?.bankedExpiring ?? 0,
          currentUseYear: next.mvcPointBuckets?.currentUseYear ?? 0,
          borrowableNextYear: next.mvcPointBuckets?.borrowableNextYear ?? 0,
          enrolledWeeksAvailable: next.mvcPointBuckets?.enrolledWeeksAvailable ?? 0,
          hotelLoyaltyPoints: acc.balance,
        };
      } else if (lower.includes('hyatt')) {
        next.hyattTier = normalizeHyattTier(acc.eliteTier);
      } else if (acc.kind === 'airline') {
        next.airlineEliteTier = normalizeAirlineTier(acc.eliteTier);
      } else if (lower.includes('chase') && acc.eliteTier.toLowerCase().includes('reserve')) {
        next.hasChaseSapphireReserve = true;
      } else if (lower.includes('amex') && acc.eliteTier.toLowerCase().includes('platinum')) {
        next.hasAmexPlatinum = true;
      }
    }
    return next;
  }

  public deriveAwardWalletExpiryWatchers(
    tripId: string,
    syncResult: AwardWalletSyncResult,
    nowMs: number = Date.now(),
  ): ProactiveWatcherAlert[] {
    const alerts: ProactiveWatcherAlert[] = [];
    for (const acc of syncResult.accounts) {
      if (!acc.expirationDate) continue;
      const expiryMs = Date.parse(acc.expirationDate);
      if (!Number.isFinite(expiryMs)) continue;
      const daysRemaining = Math.max(0, Math.ceil((expiryMs - nowMs) / DAY_MS));
      if (daysRemaining > 90) continue;

      const fnaCount = acc.freeNightAwards ?? 0;
      const expectedValueUsd = round2(acc.balance * acc.pointValueUsd + fnaCount * 350);
      const severity: ProactiveWatcherAlert['severity'] =
        daysRemaining <= 21 ? 'critical' : daysRemaining <= 60 ? 'warning' : 'info';
      alerts.push({
        id: `watch-aw-expiry-${tripId}-${acc.accountId}`,
        tripId,
        category: 'banking_cliff',
        severity,
        title: `${acc.programName} expiry cliff in ${daysRemaining}d`,
        detail: `${acc.balance.toLocaleString()} ${acc.unit}${fnaCount > 0 ? ` + ${fnaCount} FNA` : ''} (~$${expectedValueUsd.toLocaleString()}) expire ${acc.expirationDate}.`,
        expectedValueUsd,
        daysRemaining,
        actionLabel: 'Protect Expiring Points',
      });
    }
    return alerts.sort(
      (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || a.daysRemaining - b.daysRemaining,
    );
  }
}
