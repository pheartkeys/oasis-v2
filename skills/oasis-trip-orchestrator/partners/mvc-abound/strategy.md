# Partner Strategy Brief: Marriott Vacation Club — Abound (`partner:mvc_abound`)

All numeric tier thresholds, banking deadlines, discounts, and `$0.8148/pt` dues math are pre-computed from `partners/mvc-abound/cartridge.json` by `loyaltyEngine.ts` and `splitStayArbitrage.ts`. Use this brief purely for qualitative decision synthesis.

## 1. Three-Ring Open-Canvas Framing
- **Ring 1 (Club Villas):** MVC, Sheraton, Westin/Vistana, and eligible Ritz-Carlton Club villas. Lead with full-kitchen/laundry family value, FIFO point survival, and marginal cash savings vs. rack rate.
- **Ring 2 (Marriott Bonvoy Bridge):** Full-service Bonvoy properties inheriting the owner's linked Elite tier (`Gold`/`Platinum`/`Titanium` breakfast, 4 PM late checkout subject to resort rules, 5th-Night-Free awards, and Owner Cash Discounts).
- **Ring 3 (Open Market):** Keep commercial flights, rental cars, non-Marriott boutique lodges (where MVC has no footprint), dining, and tours integrated in the same trip.

## 2. Sun–Thu Split-Stay Trade-Off Guidance
When `splitStayArbitrage.ts` supplies Options A / B / C, weigh them against `TripConstitution.pace` and party friction:
- **Option A (Pure Club Points, 7 nights):** Recommend for families with infants, mobility aids, or `Slow / Restorative` pace where avoiding a Friday room change outweighs higher weekend point burn.
- **Option B (Same-Resort Cash Bridge, Sun–Thu Points + Fri/Sat Owner Cash Discount):** Strongest default when preserving points without changing resorts; always stage a `@concierge` Tier 2 room-continuity request.
- **Option C (Two-Neighborhood Bonvoy Bridge):** Best for couples or `Culinary / Exploration` goals—5 nights beachfront villa + 2 walkable city/resort weekend nights on Bonvoy points/FNA.

## 3. Arbitrage & Dilution Guardrails
- **Enrolled Deeded Weeks:** Prior to the tier election deadline, weigh (1) Occupy Home Week (highest peak-week certainty), (2) Elect Abound Points (multi-resort flexibility), or (3) Lock-Off + Interval International deposit (stretching 1 week into 2 via ongoing searches up to 24 mo out).
- **Bonvoy Conversion Warning:** Trading Club Points to Bonvoy points (`45:1`–`75:1`) usually dilutes maintenance-fee value; recommend it primarily to rescue unbankable expiring points or top off a high-value 5th-Night-Free stay.
- **Rollout Verification:** For `Reserve` / `Pinnacle` perks (auto-banking, 120-day Holding Account, 60-day discounts), remind the member to verify live activation dates and developer-qualifying point eligibility on their Abound dashboard before irreversible elections (Tier 3 Gate).
