import type {
  FeeTaxonomyBreakdown,
  FxCurrency,
  IouSettlement,
  SharedExpenseEntry,
} from './domainTypes';

/**
 * Deterministic reference FX table (value of 1 unit of currency in USD).
 */
export const FX_RATES_TO_USD: Readonly<Record<FxCurrency, number>> = {
  USD: 1.0,
  EUR: 1.09,
  JPY: 0.0066,
  GBP: 1.28,
  CAD: 0.73,
  CHF: 1.13,
};

let activeFxRates: Record<FxCurrency, number> = { ...FX_RATES_TO_USD };

/** Updates active FX rates (value of 1 unit in USD) from live ECB/ExchangeRate feeds. */
export function updateLiveFxRates(
  rates: Partial<Record<FxCurrency, number>>,
): Readonly<Record<FxCurrency, number>> {
  for (const key of Object.keys(FX_RATES_TO_USD) as FxCurrency[]) {
    if (key === 'USD') {
      activeFxRates.USD = 1.0;
      continue;
    }
    const val = rates[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      activeFxRates[key] = val;
    }
  }
  return { ...activeFxRates };
}

export function getActiveFxRates(): Readonly<Record<FxCurrency, number>> {
  return { ...activeFxRates };
}

export function resetFxRatesToReference(): Readonly<Record<FxCurrency, number>> {
  activeFxRates = { ...FX_RATES_TO_USD };
  return { ...activeFxRates };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Converts a monetary amount between supported FX currencies (`USD`, `EUR`, `JPY`, `GBP`, `CAD`, `CHF`).
 */
export function convertCurrency(
  amount: number,
  from: FxCurrency,
  to: FxCurrency,
): number {
  if (!Number.isFinite(amount)) return 0;
  if (from === to) return round2(amount);
  const usdValue = amount * activeFxRates[from];
  return round2(usdValue / activeFxRates[to]);
}

/**
 * Explicitly separates points-eligible upfront fare from non-points-eligible
 * mandatory pay-at-property local taxes / resort fees, converted to `displayCurrency`.
 */
export function separateFareAndLocalTax(params: {
  baseFare: number;
  mandatoryLocalFee: number;
  currency: FxCurrency;
  displayCurrency: FxCurrency;
}): FeeTaxonomyBreakdown {
  const safeBase = Math.max(0, params.baseFare);
  const safeLocalFee = Math.max(0, params.mandatoryLocalFee);
  const displayBase = convertCurrency(safeBase, params.currency, params.displayCurrency);
  const displayLocal = convertCurrency(safeLocalFee, params.currency, params.displayCurrency);

  return {
    upfrontFare: {
      amount: round2(safeBase),
      currency: params.currency,
      displayAmount: displayBase,
      displayCurrency: params.displayCurrency,
      pointsEligible: true,
    },
    mandatoryPayAtPropertyTax: {
      amount: round2(safeLocalFee),
      currency: params.currency,
      displayAmount: displayLocal,
      displayCurrency: params.displayCurrency,
      pointsEligible: false,
    },
    totalAllInDisplay: round2(displayBase + displayLocal),
    displayCurrency: params.displayCurrency,
  };
}

/**
 * Tracks ad-hoc multi-currency shared trip expenses and computes minimal-transfer
 * net IOU settlements across participants.
 */
export class FxAndExpenseLedger {
  private readonly expenses: SharedExpenseEntry[] = [];
  private seq = 1;

  addExpense(
    input: Omit<SharedExpenseEntry, 'id' | 'createdAt'> & {
      id?: string;
      createdAt?: number;
    },
  ): SharedExpenseEntry {
    if (input.amount <= 0) {
      throw new Error('Expense amount must be positive');
    }
    const uniqueSplitters = Array.from(new Set(input.splitAmongUserIds));
    if (uniqueSplitters.length === 0) {
      throw new Error('Expense must specify at least one participant in splitAmongUserIds');
    }

    const entry: SharedExpenseEntry = {
      id: input.id ?? `exp-${this.seq++}`,
      tripId: input.tripId,
      title: input.title,
      paidByUserId: input.paidByUserId,
      amount: round2(input.amount),
      currency: input.currency,
      splitAmongUserIds: uniqueSplitters,
      createdAt: input.createdAt ?? Date.now(),
      category: input.category,
    };
    this.expenses.push(entry);
    return entry;
  }

  listExpenses(tripId?: string): SharedExpenseEntry[] {
    if (!tripId) return [...this.expenses];
    return this.expenses.filter((e) => e.tripId === tripId);
  }

  removeExpense(expenseId: string): boolean {
    const idx = this.expenses.findIndex((e) => e.id === expenseId);
    if (idx < 0) return false;
    this.expenses.splice(idx, 1);
    return true;
  }

  /**
   * Computes minimal-transfer `IouSettlement[]` in `displayCurrency` using a greedy
   * largest-debtor to largest-creditor settlement match.
   */
  computeNetIouSettlements(
    displayCurrency: FxCurrency = 'USD',
    tripId?: string,
  ): IouSettlement[] {
    const scoped = this.listExpenses(tripId);
    if (scoped.length === 0) return [];

    // Net balance in cents (integer arithmetic avoids floating-point drift)
    const netCents = new Map<string, number>();
    const bump = (userId: string, deltaCents: number) => {
      netCents.set(userId, (netCents.get(userId) ?? 0) + deltaCents);
    };

    for (const exp of scoped) {
      const converted = convertCurrency(exp.amount, exp.currency, displayCurrency);
      const totalCents = Math.round(converted * 100);
      const n = exp.splitAmongUserIds.length;
      const baseShareCents = Math.floor(totalCents / n);
      let remainder = totalCents - baseShareCents * n;

      bump(exp.paidByUserId, totalCents);
      for (const participantId of exp.splitAmongUserIds) {
        const extra = remainder > 0 ? 1 : 0;
        if (remainder > 0) remainder -= 1;
        bump(participantId, -(baseShareCents + extra));
      }
    }

    const debtors: Array<{ userId: string; cents: number }> = [];
    const creditors: Array<{ userId: string; cents: number }> = [];

    for (const [userId, cents] of netCents.entries()) {
      if (cents < -1) debtors.push({ userId, cents: -cents });
      else if (cents > 1) creditors.push({ userId, cents });
    }

    debtors.sort((a, b) => b.cents - a.cents || a.userId.localeCompare(b.userId));
    creditors.sort((a, b) => b.cents - a.cents || a.userId.localeCompare(b.userId));

    const settlements: IouSettlement[] = [];
    let di = 0;
    let ci = 0;

    while (di < debtors.length && ci < creditors.length) {
      const debtor = debtors[di];
      const creditor = creditors[ci];
      const transferCents = Math.min(debtor.cents, creditor.cents);
      if (transferCents > 0) {
        settlements.push({
          fromUserId: debtor.userId,
          toUserId: creditor.userId,
          amount: round2(transferCents / 100),
          currency: displayCurrency,
        });
      }
      debtor.cents -= transferCents;
      creditor.cents -= transferCents;
      if (debtor.cents <= 0) di += 1;
      if (creditor.cents <= 0) ci += 1;
    }

    return settlements;
  }
}
