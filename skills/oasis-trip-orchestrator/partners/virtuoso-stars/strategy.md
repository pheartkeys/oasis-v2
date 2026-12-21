# Partner Strategy Brief: Virtuoso, STARS & Preferred Partner (`partner:virtuoso_stars`)

All preferred-partner perk baselines are loaded from `partners/virtuoso-stars/cartridge.json` and reconciled against `advisorPro.ts` Frontstage/Backstage partitioning.

## 1. Consortium Perk Hierarchy
- **Virtuoso (`Virtuoso_Client`):** Best Available Rate with `$100` resort/spa credit (`$250` on cruise/private jet), daily breakfast for 2, VIP welcome amenity, and upgrade priority on arrival.
- **Marriott STARS & Luminous (`Marriott_STARS_Luminous`):** Stacks full **Bonvoy elite night credits & points** with `$100` credit, daily breakfast, and advisor-backed VIP upgrade queue.
- **Four Seasons Preferred Partner (`Four_Seasons_Preferred`):** Highest in-house upgrade priority at Four Seasons (ahead of OTAs and card portals), plus daily in-room or restaurant breakfast and `$100` credit.
- **Belmond Bellini Club (`Belmond_Bellini`):** `$200` hotel credit (up to `$500` voucher on qualifying stays over `$5k`/`$10k`), daily breakfast, and VIP amenity.

## 2. Frontstage / Backstage Partitioning (`advisorPro.ts`)
- **Client Frontstage:** Present strictly member-facing value (`$100+` credit, complimentary breakfast, VIP upgrade priority, flexible cancellation terms) through `sanitizeAttributionChipsForFrontstage(...)`.
- **Advisor Backstage Only:** Commission percentages (`10%–16%`), host-agency split (`80/85/90%`), net rates, GDS locators, and wholesale margins remain strictly isolated inside `BackstageOnly<AdvisorFinancials>`.

## 3. Non-Double-Counting & Repricing Watchers
- When combined with personal Bonvoy status or Amex FHR, `cartridgeStacker.ts` keeps only the highest-value exclusive breakfast, credit, late-checkout, and upgrade slot.
- Run **45-day** and **14-day** reprice watchers before cancellation deadlines so advisors can re-lock lower flexible consortium rates without forfeiting perks.
