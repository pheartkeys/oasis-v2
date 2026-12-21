import React, { useEffect, useState } from 'react';
import { ShieldCheck, Store, X } from 'lucide-react';
import type { CommercialListingSubmission, Vertical } from '@oasis/shared';
import { useLayer10Store, type SubmitListingResult } from '../../state/useLayer10Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const VERTICAL_OPTIONS: ReadonlyArray<{ value: Vertical; label: string }> = [
  { value: 'resort', label: 'Resort / Villa' },
  { value: 'hotel', label: 'Hotel' },
  { value: 'experience', label: 'Experience / Dining' },
  { value: 'airbnb_cabin', label: 'Cabin / Home' },
  { value: 'cruise', label: 'Cruise' },
  { value: 'private_jet', label: 'Private Jet' },
];

/** Self-service P2P / Local Business / Brand Partner listing portal routed through Tier X zero-tool sanitization. */
export const SubmitListingModal = React.memo(function SubmitListingModal() {
  const open = useLayer10Store((s) => s.submitListingOpen);
  const setSubmitListingOpen = useLayer10Store((s) => s.setSubmitListingOpen);
  const submitCommercialListing = useLayer10Store((s) => s.submitCommercialListing);
  const sponsoredEntries = useLayer10Store((s) => s.sponsoredEntries);
  const activeTripId = useSpatialStore((s) => s.activeTripId);

  const [origin, setOrigin] = useState<CommercialListingSubmission['listingOrigin']>('local_business');
  const [vertical, setVertical] = useState<Vertical>('experience');
  const [sponsorName, setSponsorName] = useState('');
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('Paia, Maui');
  const [priceUsd, setPriceUsd] = useState('160');
  const [discountUsd, setDiscountUsd] = useState('25');
  const [description, setDescription] = useState('');
  const [stepFree, setStepFree] = useState(true);
  const [refundable, setRefundable] = useState(true);
  const [lastResult, setLastResult] = useState<SubmitListingResult | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setSubmitListingOpen(false); } };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setSubmitListingOpen]);

  if (!open) return null;
  const submittedList = sponsoredEntries.filter((e) => e.item.id.startsWith('spon-sub-'));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = submitCommercialListing({
      tripId: activeTripId,
      kind: origin === 'brand_direct' ? 'promo_deal' : 'p2p_local_offer',
      listingOrigin: origin,
      sponsorName: sponsorName.trim() || 'Local Maui Partner',
      title: title.trim() || 'Verified Local Offer',
      location: location.trim() || 'Maui, Hawaii',
      vertical,
      priceUsd: Math.max(0, Number(priceUsd) || 0),
      promoDiscountUsd: Math.max(0, Number(discountUsd) || 0),
      description: description.trim() || 'Direct traveler offer sanitized via Oasis intake.',
      stepFree,
      refundable,
    });
    setLastResult(res);
    setTitle('');
    setDescription('');
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Submit P2P or Local Business Listing" data-testid="submit-listing-modal"
      onClick={() => setSubmitListingOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4 pb-20"
    >
      <div data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[640px] max-h-[82vh] flex flex-col overflow-hidden rounded-[22px] bg-[#12141C]/95 backdrop-blur-2xl border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-[12px]"
      >
        <div className="flex items-center justify-between border-b border-white/12 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-sky-500/20 border border-sky-400/45 text-sky-300"><Store className="h-4 w-4" /></span>
            <div>
              <div className="font-semibold text-white text-[13px]">Submit P2P / Local Listing</div>
              <div className="text-[10.5px] text-zinc-400">Tier X Zero-Tool Sanitized Marketplace Intake</div>
            </div>
          </div>
          <button type="button" aria-label="Close submit listing modal" onClick={() => setSubmitListingOpen(false)}
            className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          ><X className="h-4 w-4" /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-zinc-400">Listing Origin</span>
              <select data-testid="listing-origin-select" value={origin}
                onChange={(e) => setOrigin(e.target.value as CommercialListingSubmission['listingOrigin'])}
                className="rounded-lg bg-[#090A0F] border border-white/15 px-2.5 py-1.5 text-white outline-none"
              >
                <option value="local_business">Local Business</option>
                <option value="p2p_owner">P2P Owner Rental</option>
                <option value="brand_direct">Brand Partner Deal</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-zinc-400">Vertical</span>
              <select value={vertical} onChange={(e) => setVertical(e.target.value as Vertical)}
                className="rounded-lg bg-[#090A0F] border border-white/15 px-2.5 py-1.5 text-white outline-none"
              >{VERTICAL_OPTIONS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}</select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-zinc-400">Sponsor / Owner Name</span>
              <input data-testid="listing-sponsor-input" type="text" value={sponsorName} onChange={(e) => setSponsorName(e.target.value)}
                placeholder="e.g. Lahaina Kayak Co." className="rounded-lg bg-[#090A0F] border border-white/15 px-2.5 py-1.5 text-white outline-none" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-zinc-400">Location</span>
              <input data-testid="listing-location-input" type="text" value={location} onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Wailea, Maui" className="rounded-lg bg-[#090A0F] border border-white/15 px-2.5 py-1.5 text-white outline-none" />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[10.5px] text-zinc-400">Offer Title</span>
            <input data-testid="listing-title-input" type="text" value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Private Reef Tour with Gear Included" className="rounded-lg bg-[#090A0F] border border-white/15 px-2.5 py-1.5 text-white outline-none" />
          </label>

          <div className="grid grid-cols-2 gap-2.5 font-mono-tabular">
            <label className="flex flex-col gap-1">
              <span className="font-sans text-[10.5px] text-zinc-400">Price (USD)</span>
              <input data-testid="listing-price-input" type="number" min={0} value={priceUsd} onChange={(e) => setPriceUsd(e.target.value)}
                className="rounded-lg bg-[#090A0F] border border-white/15 px-2.5 py-1.5 text-white outline-none" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-sans text-[10.5px] text-zinc-400">Promo Discount (USD)</span>
              <input data-testid="listing-discount-input" type="number" min={0} value={discountUsd} onChange={(e) => setDiscountUsd(e.target.value)}
                className="rounded-lg bg-[#090A0F] border border-white/15 px-2.5 py-1.5 text-white outline-none" />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[10.5px] text-zinc-400">Description</span>
            <textarea data-testid="listing-description-input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe inclusions, availability, or cancellation rules..."
              className="rounded-lg bg-[#090A0F] border border-white/15 px-2.5 py-1.5 text-white outline-none resize-none" />
          </label>

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-300">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={stepFree} onChange={(e) => setStepFree(e.target.checked)} className="accent-amber-400" /> Step-free verified
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={refundable} onChange={(e) => setRefundable(e.target.checked)} className="accent-amber-400" /> Flexible refundable
            </label>
          </div>

          {lastResult && (
            <div data-testid="listing-sanitization-banner"
              className={`rounded-xl border p-3 text-[11px] space-y-1 ${lastResult.injectionDetected ? 'bg-amber-400/15 border-amber-400/45 text-amber-100' : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100'}`}
            >
              <div className="flex items-center gap-1.5 font-semibold"><ShieldCheck className="h-4 w-4 shrink-0" /> Tier X Zero-Tool Sanitized · {lastResult.entry.item.title}</div>
              <div className="text-[10.5px]">
                {lastResult.injectionDetected
                  ? `Stripped ${lastResult.strippedDirectives.length} prompt-injection directive(s): ${lastResult.strippedDirectives.join(', ') || 'suspicious payload neutralized'}`
                  : 'Passed sandbox cleanly and injected live onto the spatial canvas.'}
              </div>
            </div>
          )}

          <button type="submit" data-testid="listing-submit-btn" className="oasis-amber-btn w-full rounded-xl py-2.5 text-[12px] font-bold cursor-pointer">
            Sanitize &amp; Publish to Canvas
          </button>

          {submittedList.length > 0 && (
            <div className="pt-2 border-t border-white/10 space-y-1.5">
              <div className="text-[10.5px] font-semibold text-zinc-400 uppercase tracking-wider">Submitted Offers ({submittedList.length})</div>
              {submittedList.map((sub) => (
                <div key={sub.item.id} className="rounded-xl bg-black/45 border border-white/12 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-white">{sub.item.title}</div>
                    <div className="text-[10px] text-zinc-400 truncate">{sub.commercial.disclosureLabel} · {sub.commercial.sponsorName} · {sub.item.location}</div>
                  </div>
                  <span className="font-mono-tabular font-bold text-emerald-300 shrink-0">${sub.item.price}</span>
                </div>
              ))}
            </div>
          )}
        </form>
      </div>
    </div>
  );
});
