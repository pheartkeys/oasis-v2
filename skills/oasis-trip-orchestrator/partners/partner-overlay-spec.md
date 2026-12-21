# Oasis Partner Member Overlay Cartridge Specification (v2)

## 1. Non-Silo Principle ("Enrich, Don't Wall Off")
Partner overlays enrich Oasis's open 4D Spatial Mosaic without trapping travelers inside closed inventory:
- Member inventory receives verified Three-Ring badges, exact point/perk valuation, and configurable salience weighting when genuinely value-accretive.
- Ring 3 open-market flights, independent boutique stays, dining, cruises, and excursions stay live on the same canvas and `TripDock`.
- Users toggle `canvasScope` anytime between `open_market_plus_member` (default) and `member_portfolio_only`.

## 2. Hybrid Two-File Cartridge Contract (`partners/<slug>/`)
To eliminate drift between code and prompts, every partner overlay ships two files validated in CI against `references/partner-cartridge-schema.json`:
1. **`cartridge.json` (Single Source of Truth for Code):** Machine-readable tier thresholds, linked hotel/airline statuses, advance booking windows, discount curves, banking deadlines, dues/valuation baselines, FIFO bucket order, conversion dilution thresholds, and proactive watcher offsets. Imported directly by `loyaltyEngine.ts`, `proactiveWatchers.ts`, and `ArchetypeConsoleDrawer`.
2. **`strategy.md` (`<= 450` tokens for `Tier Z` Prompts):** Pure qualitative guidance on trade-off framing (room-move friction, split-stay comparisons, value-dilution communication, and rollout caveats). Never duplicate raw JSON tables in Markdown prose.
