# Trait Pack: Points, Loyalty & Effective Cost (`points_loyalty`)

## 1. Activation Sub-Triggers
- `transferable_bank_points`, `airline_miles`, `hotel_points_fna`, `elite_status_perks`, `statement_credits_expiring`.

## 2. Scarcity & Pre-Booking Verification Gates
- **Phantom Award Check (`LOD 3+`):** Never advise or trigger a bank-to-airline/hotel point transfer (`Chase UR`, `Amex MR`, `Bilt`, `Capital One`, `Citi`) until live award inventory is verified at `LOD 3+` (confirming seats/rooms are actually bookable, not cached partner ghosts).
- **Irreversible Transfer Gate (Tier 3):** Every point transfer, certificate redemption, or mileage booking requires explicit human confirmation in `Tier3ApprovalModal`.
- **Expiration & Top-Off Audit:** Check Free Night Award (FNA) expiration dates and program top-off caps before burning flexible points.

## 3. Spatial Axis & Knapsack Priorities
- Default X-axis to `Effective Cost` using pre-computed netting (`cashOutOfPocket - statementCredits - quantifiedElitePerks`), keeping redeemed points and cents-per-point (`cpp`) hurdle rates transparent inside `DualValuationLedger`.
- Highlight multi-night award multipliers (`Marriott Bonvoy 5th Night Free`, `Hilton 5th Night Free`, `IHG/Citi 4th Night Free`), waived resort fees on award stays, and shared-PNR elite benefits (free bags, lounge guest passes, multi-room breakfast).

## 4. Edge-Case Failure Modes & Recovery Rules
- **One-Way Pricing Asymmetry:** For one-way international flights, compare award redemptions (which rarely carry steep cash one-way surcharges) against cash round-trips, while verifying onward-ticket immigration requirements.
- **Pay-at-Property Fee Leakage:** Flag carrier fuel surcharges (YQ/YR) and mandatory local tourist/resort taxes that cannot be offset with points, separating them clearly from point totals in `TripDock`.
- **Value-Dilution Guardrail:** Warn clearly whenever a proposed redemption falls below the traveler's baseline `cpp` floor unless rescuing expiring, non-extendable points.
