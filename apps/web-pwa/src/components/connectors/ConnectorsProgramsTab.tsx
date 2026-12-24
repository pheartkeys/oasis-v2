import React, { useState } from 'react';
import { CheckCircle2, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { MembershipCategory } from '@oasis/shared';
import { useLayer8Store } from '../../state/useLayer8Store';

const CATEGORY_LABELS: Record<MembershipCategory, string> = {
  vacation_club: 'Vacation Clubs',
  airport_security: 'Airport & Security',
  dining_experience: 'Dining & Experience',
  credit_card_benefit: 'Credit Card Benefits',
  ai_subscription: 'BYOS AI Subscriptions',
};

export const ConnectorsProgramsTab = React.memo(function ConnectorsProgramsTab() {
  const memberships = useLayer8Store((s) => s.memberships);
  const totalCreditUsd = useLayer8Store((s) => s.membershipTotalCreditUsd);
  const addMembership = useLayer8Store((s) => s.addMembership);
  const toggleMembership = useLayer8Store((s) => s.toggleMembership);
  const removeMembership = useLayer8Store((s) => s.removeMembership);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<MembershipCategory>('airport_security');
  const [tier, setTier] = useState('Active Member');
  const [creditUsd, setCreditUsd] = useState('100');
  const [pillLabel, setPillLabel] = useState('');
  const [perkText, setPerkText] = useState('');
  const [filterCat, setFilterCat] = useState<MembershipCategory | 'all'>('all');

  const visible = filterCat === 'all' ? memberships : memberships.filter((m) => m.category === filterCat);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const cleanId = `mem-${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36).slice(-3)}`;
    addMembership({
      id: cleanId,
      category,
      name: name.trim(),
      tier: tier.trim() || 'Active',
      active: true,
      annualCreditUsd: Math.max(0, Number(creditUsd) || 0),
      perks: perkText.trim() ? perkText.split(',').map((p) => p.trim()).filter(Boolean) : ['Active Member Benefit'],
      lodPillLabel: pillLabel.trim() || name.trim().slice(0, 14),
    });
    setName('');
    setPillLabel('');
    setPerkText('');
  };

  return (
    <div data-testid="connectors-programs-tab" className="space-y-4">
      {/* Total Active Credits Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 border border-emerald-300 px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-[13px] text-emerald-800">
          <Sparkles className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>
            Active Membership &amp; Perk Credits:{' '}
            <strong data-testid="programs-total-credit" className="font-mono-tabular text-ink">
              ${totalCreditUsd.toLocaleString()}/yr
            </strong>{' '}
            ({memberships.filter((m) => m.active).length}/{memberships.length} active)
          </span>
        </div>
        <select
          value={filterCat}
          onChange={(e) => setFilterCat(e.target.value as MembershipCategory | 'all')}
          className="rounded-lg bg-surface border border-line-strong px-2.5 py-1 text-[12px] text-ink outline-none"
        >
          <option value="all">All Categories</option>
          {(Object.keys(CATEGORY_LABELS) as MembershipCategory[]).map((k) => (
            <option key={k} value={k}>{CATEGORY_LABELS[k]}</option>
          ))}
        </select>
      </div>

      {/* Add Program Form */}
      <form onSubmit={handleAdd} className="rounded-xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="text-[12px] font-semibold text-ink">Track New Membership / Benefit Program</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            required
            data-testid="program-name-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Program (e.g. Centurion Lounge)"
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink placeholder:text-muted outline-none focus:border-ink"
          />
          <select
            data-testid="program-category-select"
            value={category}
            onChange={(e) => setCategory(e.target.value as MembershipCategory)}
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink outline-none"
          >
            {(Object.keys(CATEGORY_LABELS) as MembershipCategory[]).map((k) => (
              <option key={k} value={k}>{CATEGORY_LABELS[k]}</option>
            ))}
          </select>
          <input
            type="number"
            min={0}
            data-testid="program-credit-input"
            value={creditUsd}
            onChange={(e) => setCreditUsd(e.target.value)}
            placeholder="Annual credit ($)"
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 font-mono-tabular text-[13px] text-ink outline-none"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={tier}
            onChange={(e) => setTier(e.target.value)}
            placeholder="Tier (e.g. Executive / Reserve)"
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink outline-none"
          />
          <input
            type="text"
            value={pillLabel}
            onChange={(e) => setPillLabel(e.target.value)}
            placeholder="LOD Card Pill (e.g. Priority Pass)"
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink outline-none"
          />
          <input
            type="text"
            value={perkText}
            onChange={(e) => setPerkText(e.target.value)}
            placeholder="Perks (comma-separated)"
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink outline-none"
          />
        </div>
        <button
          type="submit"
          data-testid="program-add-btn"
          className="btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Add Program &amp; Apply Perks
        </button>
      </form>

      {/* Memberships Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {visible.map((m) => (
          <div
            key={m.id}
            data-testid={`membership-card-${m.id}`}
            className="flex flex-col justify-between gap-2 rounded-xl bg-sunk border border-line p-3"
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-semibold text-ink truncate">{m.name}</span>
                <span className="rounded-full bg-ink/[0.06] px-2 py-0.5 text-[11px] text-ink-soft shrink-0">
                  {CATEGORY_LABELS[m.category]}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-tabular">
                <span className="text-ink">{m.tier}</span>
                {m.annualCreditUsd ? (
                  <span className="text-emerald-800">${m.annualCreditUsd.toLocaleString()}/yr credit</span>
                ) : null}
                <span className="rounded-md bg-ink/[0.07] px-1.5 py-0.5 text-ink">
                  Pill: {m.lodPillLabel}
                </span>
              </div>
              <div className="text-[12px] text-muted leading-snug">{m.perks.join(' · ')}</div>
            </div>

            <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-line">
              <button
                type="button"
                data-testid={`membership-toggle-${m.id}`}
                onClick={() => toggleMembership(m.id)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold cursor-pointer ${
                  m.active
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : 'bg-ink/[0.06] text-muted border border-line'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" /> {m.active ? 'Active' : 'Paused'}
              </button>
              <button
                type="button"
                aria-label={`Remove ${m.name}`}
                onClick={() => removeMembership(m.id)}
                className="rounded-full bg-sunk hover:bg-rose-100 p-1.5 text-muted hover:text-rose-800 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});
