# Trait Pack: Vacation Ownership & Timeshare Physics (`vacation_ownership`)

## 1. Activation Sub-Triggers
- `club_points_active`, `deeded_week_enrolled`, `holding_account_points`, `banking_cliff_imminent`, `lock_off_unit_available`, `exchange_ii_or_rci`.

## 2. Scarcity & Pre-Booking Verification Gates
- **Scarcity Anchor #1:** Peak holiday, ski, and Hawaii 2BR/3BR or oceanfront villas sell out rapidly at Home Resort (`13–12 mo`) and Club (`12–7 mo`) release windows. Lock villa dates before purchasing non-refundable airfare.
- **Occupancy Physics:** Fire-code max occupancy includes infants; verify unit layout (`Studio` kitchenette vs. `1BR/2BR/3BR` full kitchen + in-unit washer/dryer) before confirming.
- **Room-Continuity Check (`@concierge` Tier 2):** On Option B split-funded stays (Sun–Thu Points + Fri/Sat Cash at same resort), stage a resort room-continuity request so the family avoids packing up on Friday morning.
- **Sales-Tour Neutrality:** Never schedule an optional owner-update/sales presentation onto an itinerary unless the traveler explicitly opts in for an incentive.

## 3. Spatial Axis & Knapsack Priorities
- Default X-axis to `Effective Cost` (marginal cash out-of-pocket: occupancy taxes, parking, exchange/guest fees, cash bridge nights) while displaying pre-computed maintenance-fee opportunity cost in `DualValuationLedger`.
- Pack `MvcSplitStayPill` / `DualValuationLedger` and `VillaBedroomEquityBadge` on `LOD 2B`, and surface Options A / B / C split-stay comparisons at `LOD 3` and `CompareWorkbenchOverlay`.
- Keep Ring 3 open-market flights, cars, grocery delivery, and dining visible on the same canvas and `TripDock`.

## 4. Edge-Case Failure Modes & Recovery Rules
- **FIFO Burn Order (Enforced in Code, Explained in Reasoning):** Always spend `1. Holding Account` -> `2. Expiring Banked/Extended` -> `3. Current Year Past Banking Deadline` -> `4. Bankable Current Year` -> `5. Owner Cash Discount vs. Borrowing`.
- **Penalty Cutoff Churn (`61d / 31d`):** Monitor cancellation-churn releases right before Holding Account cutoffs; never advise canceling inside a Holding penalty window without explicitly flagging point restrictions.
- **Lock-Off Multiplier:** When `lock_off_unit_available` is active, compare occupying the full 2BR vs. locking off into 1BR + Studio for two Interval International/RCI exchange weeks (net of exchange, upgrade, and guest-certificate fees).
