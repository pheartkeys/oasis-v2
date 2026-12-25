import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { VERTICAL_LABELS, type MosaicDensity, type SearchFilters, type Vertical } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useSpatialStore } from '../../state/useSpatialStore';
import { applyUnifiedAxisSelection } from './axisRulerMath';
import { closeHudMenu, HUD_BUTTON, HUD_BUTTON_IDLE, HUD_BUTTON_ON, HUD_LABEL, HudMenu, Segmented } from './HudMenu';

const MUST_HAVES = [
  ['onlyRefundable', 'Refundable'],
  ['onlyStepFree', 'Step-free entrance'],
  ['onlyCabinPetOk', 'Pets welcome'],
  ['onlyFastWifi', 'Fast Wi-Fi (150+ Mbps)'],
] as const;

const PRICE_CAPS = [200, 400, 750, 1500, 3000];

const DENSITIES: ReadonlyArray<{ id: MosaicDensity; label: string }> = [
  { id: 'survey', label: 'More' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'focus', label: 'Fewer' },
];

export function countActiveFilters(f: SearchFilters): number {
  return f.verticals.length + (f.maxPrice ? 1 : 0) + MUST_HAVES.filter(([key]) => f[key]).length;
}

/** What the Mosaic shows, and how densely. */
export const HudFiltersMenu = React.memo(function HudFiltersMenu() {
  const filters = useSpatialStore((s) => s.filters);
  const updateFilters = useSpatialStore((s) => s.updateFilters);
  const resetFilters = useSpatialStore((s) => s.resetFilters);
  const hiddenCount = useSpatialStore((s) => s.eliminatedIds.length);
  const density = useSpatialStore((s) => s.density);
  const setDensity = useSpatialStore((s) => s.setDensity);
  const effectiveCostMode = useSpatialStore((s) => s.effectiveCostMode);
  const partnerScope = useTripRegistryStore((s) => s.partnerScope);
  const togglePartnerScope = useTripRegistryStore((s) => s.togglePartnerScope);

  const membersOnly = partnerScope === 'member_portfolio_only';
  const active = countActiveFilters(filters) + (membersOnly ? 1 : 0);
  const caps = filters.maxPrice && !PRICE_CAPS.includes(filters.maxPrice)
    ? [...PRICE_CAPS, filters.maxPrice].sort((a, b) => a - b)
    : PRICE_CAPS;

  const toggleVertical = (v: Vertical) =>
    updateFilters({
      verticals: filters.verticals.includes(v) ? filters.verticals.filter((x) => x !== v) : [...filters.verticals, v],
    });

  const clearAll = () => {
    if (membersOnly) togglePartnerScope();
    resetFilters();
  };

  return (
    <HudMenu
      id="hud-filters"
      label="Filters"
      testId="open-filters-btn"
      className="w-[min(94vw,360px)]"
      triggerClassName={`${HUD_BUTTON} ${active > 0 ? HUD_BUTTON_ON : HUD_BUTTON_IDLE}`}
      trigger={
        <>
          <SlidersHorizontal className="h-4 w-4" />
          <span className={HUD_LABEL}>Filters</span>
          {active > 0 && <span className="font-mono-tabular">({active})</span>}
        </>
      }
    >
      <div className="space-y-3">
        <fieldset className="space-y-1.5">
          <legend className="text-[13px] font-semibold">What you're looking for</legend>
          <div className="flex flex-wrap gap-1.5 pointer-coarse:gap-y-4">
            {(Object.keys(VERTICAL_LABELS) as Vertical[]).map((v) => {
              const on = filters.verticals.includes(v);
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleVertical(v)}
                  className={`min-h-6 rounded-full border px-2.5 text-[12px] font-medium cursor-pointer ${
                    on ? HUD_BUTTON_ON : 'border-line-strong bg-surface text-ink hover:bg-sunk'
                  }`}
                >
                  {VERTICAL_LABELS[v]}
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-semibold">Highest price</span>
          <select
            value={filters.maxPrice ?? ''}
            onChange={(e) => updateFilters({ maxPrice: e.target.value ? Number(e.target.value) : null })}
            className="h-7 rounded-xl border border-line-strong bg-surface px-2.5 text-[13px] cursor-pointer"
          >
            <option value="">Any price</option>
            {caps.map((cap) => (
              <option key={cap} value={cap}>{`Up to $${cap.toLocaleString()}`}</option>
            ))}
          </select>
        </label>

        <fieldset className="space-y-0.5">
          <legend className="text-[13px] font-semibold">Must have</legend>
          {MUST_HAVES.map(([key, label]) => (
            <label key={key} className="flex min-h-8 pointer-coarse:min-h-10 items-center gap-2.5 text-[13px] cursor-pointer">
              <input
                type="checkbox"
                checked={filters[key]}
                onChange={(e) => updateFilters({ [key]: e.target.checked })}
                className="h-4 w-4 accent-coral"
              />
              {label}
            </label>
          ))}
          <label className="flex min-h-8 pointer-coarse:min-h-10 items-center gap-2.5 text-[13px] cursor-pointer">
            <input
              type="checkbox"
              data-testid="hud-partner-scope-toggle"
              checked={membersOnly}
              onChange={togglePartnerScope}
              className="h-4 w-4 accent-coral"
            />
            Only my club and hotel programs
          </label>
        </fieldset>

        <Segmented
          label="Prices"
          value={effectiveCostMode ? 'effective' : 'list'}
          onChange={(next) => applyUnifiedAxisSelection({ effectiveCostMode: next === 'effective' })}
          options={[
            { id: 'list', label: 'List price' },
            { id: 'effective', label: 'Effective cost', testId: 'hud-effective-cost-toggle' },
          ]}
          hint="Effective cost is what you pay after points, credits and perks."
        />

        <Segmented label="Cards on screen" value={density} onChange={setDensity} options={DENSITIES} />

        {(active > 0 || hiddenCount > 0) && (
          <button
            type="button"
            data-testid="clear-filters-btn"
            onClick={(e) => { clearAll(); closeHudMenu(e); }}
            className="h-7 w-full rounded-xl border border-line-strong text-[13px] font-semibold hover:bg-sunk cursor-pointer"
          >
            {hiddenCount > 0 ? `Clear filters and bring back ${hiddenCount} hidden` : 'Clear filters'}
          </button>
        )}
      </div>
    </HudMenu>
  );
});
