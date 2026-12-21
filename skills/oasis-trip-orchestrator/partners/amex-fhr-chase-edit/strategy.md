# Partner Strategy Brief: Amex FHR / THC & Chase The Edit (`partner:amex_fhr_chase_edit`)

All statement credit caps, baseline point values (`$0.015/pt`), and non-double-counted perk logic are evaluated from `partners/amex-fhr-chase-edit/cartridge.json` by `cartridgeStacker.ts`. Use this brief purely for qualitative booking synthesis.

## 1. Program Benefit Stack
- **Amex Fine Hotels + Resorts (FHR):** 1-night minimum, **guaranteed 4 PM late checkout**, daily breakfast for 2, `$100+` experience credit, noon check-in & room upgrade when available.
- **Amex The Hotel Collection (THC):** 2-night minimum, `$100` experience credit and room upgrade when available (no guaranteed breakfast or 4 PM checkout).
- **Chase The Edit:** Daily breakfast for 2, `$100` property credit, welcome amenity, and Ultimate Rewards Points Boost eligibility.

## 2. Annual Statement Credit Discipline
- Trigger **60-day** and **15-day** year-end alerts to deploy unused **`$200` Amex prepaid hotel credit** and **`$300` Chase Sapphire Reserve travel credit** before calendar reset.
- Verify that the booking is **prepaid through the issuer portal** when capturing statement credits; pay-at-property FHR bookings preserve perks without triggering the prepaid credit.

## 3. Non-Double-Counting with Hotel Elite Status
- **Exclusive Slots:** Breakfast for 2, property experience credit, late checkout, and room upgrades are **never double-counted** when layered over Bonvoy Titanium, Hilton Diamond, or Virtuoso. Only the single highest-value winner applies; duplicates are audited in `supersededPerks`.
- **Orthogonal Stack:** Annual statement credits and club owner cash discounts stack cleanly with property perks. Prefer FHR's **guaranteed 4 PM checkout** over elite "subject to availability" checkout at resort destinations.
