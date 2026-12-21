# Trait Pack: Pets, Oversized Gear & Cargo Physics (`pets_cargo_gear`)

## 1. Activation Sub-Triggers
Trigger verifications ONLY for active sub-triggers:
- `in_cabin_pet`, `service_animal`, `island_or_intl_pet_quarantine`, `oversized_sports_gear` (skis, surfboards, bikes, dive gear), `fragile_instrument_cbbg`, `commercial_film_carnet`.

## 2. Scarcity & Pre-Booking Verification Gates
- **In-Cabin Pet Quota (`Scarcity Anchor #1` when `in_cabin_pet` active):** Flights cap total in-cabin pets per cabin. Queue `@concierge` Tier 1 verification of live per-flight pet quota, carrier under-seat dimensions, combined pet+carrier weight limits, and bulkhead/lie-flat pod exclusions *before* locking hotels.
- **Quarantine & Veterinary Lead Times:** When `island_or_intl_pet_quarantine` applies (e.g., Hawaii FAVN rabies titer, UK/EU/Japan USDA endorsements), enforce compliance timeline as an absolute Pre-Booking Gate.
- **Weakest-Link Cargo Chain:** When `oversized_sports_gear`, `fragile_instrument_cbbg`, or `commercial_film_carnet` is active, validate dimensions across every transfer leg—regional commuter jet holds, high-speed rail oversized-baggage reservations (or luggage forwarding like Yamato Takkyubin), and rental vehicle trunk length with all passengers seated.
- **Lodging Pet Rules (`@scout`):** Verify weight caps, nightly pet fees, breed restrictions, and `"unattended pet in room"` policies.

## 3. Spatial Axis & Knapsack Priorities
- Surface `CABIN_PET_OK` and cargo clearance indicators in `TraitPhysicsRow` (`LOD 2B`) and include pet/oversized-baggage fees inside `Effective Cost` comparisons.

## 4. Edge-Case Failure Modes & Recovery Rules
- **Equipment Swap Risk:** Flag narrow-body/regional aircraft swaps that shrink under-seat height or cargo-door clearance; prefer single-carrier nonstop legs.
- **Customs & Cabin-Seat Instruments:** Flag ATA Carnet requirements for commercial production cases crossing borders and cabin-seat (`CBBG`) booking procedures for cellos or vintage instruments.
