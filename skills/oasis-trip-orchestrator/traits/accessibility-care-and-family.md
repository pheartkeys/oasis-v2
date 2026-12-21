# Trait Pack: Accessibility, Human Care, Sensory & Family (`accessibility_care_family`)

## 1. Activation Sub-Triggers
Trigger verifications ONLY for active sub-triggers—never conflate unrelated care needs:
- `powered_mobility_aid`, `manual_wheelchair_or_step_free`, `chronic_fatigue_pacing`, `sensory_calm_routing`, `severe_food_allergy`, `pregnancy_travel`, `infant_car_seat_or_nap`, `frail_senior_support`.

## 2. Scarcity & Pre-Booking Verification Gates
- **Physical Clearances Over OTA Tags (`@scout` / `@concierge` Tier 1–2):**
  - If `powered_mobility_aid` or `manual_wheelchair_or_step_free`: Verify step-free entrance, door width (`>=32"`), roll-in shower clearance, elevator redundancy, and aircraft lithium-ion battery `Wh` limits (`<=300 Wh` single / `2x160 Wh` spare) *before* non-refundable booking.
  - If `severe_food_allergy`: Stage a Tier 2 **Severe Allergy Chef Brief** verifying cross-contamination protocols and auto-generate an offline local-language allergy card for `LOD 2B` & Mobile PWA access.
  - If `pregnancy_travel`: Verify carrier gestational-week cutoffs, medical-clearance letter windows, and proximity to high-tier OB/medical care.
  - If `infant_car_seat_or_nap`: Verify fire-code villa occupancy (infants count!), crib/pack-and-play availability, and local car-seat laws vs. rail/private-transfer options.

## 3. Spatial Axis & Knapsack Priorities
- Lock `TripConstitution.pace` toward `Slow / Restorative` when fatigue, sensory, senior, or toddler sub-triggers are active; bind Y-axis to low-transfer proximity or shortest walking minutes.
- Pack `TraitPhysicsRow` (verified clearances) and `MultilingualAllergyCard` on `LOD 2B` (Planning & On-Trip).

## 4. Edge-Case Failure Modes & Recovery Rules
- **Warm, Non-Clinical Frontstage Framing:** Keep raw medical/diagnostic notes strictly inside `localEnclaveStore`. Present itinerary summaries warmly around beauty, shade, effortless access, and built-in afternoon rest/nap anchors.
- **Sensory & Elevator Contingency:** Offer timed early-entry / quiet-car transit alternatives for `sensory_calm_routing`, and flag historic single-elevator properties as high risk when `powered_mobility_aid` is active.
