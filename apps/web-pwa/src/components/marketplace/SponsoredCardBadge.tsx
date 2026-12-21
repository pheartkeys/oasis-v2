import React, { useState } from 'react';
import { Gift, ShieldCheck, Sparkles, Store, Tag, X } from 'lucide-react';
import type { SponsoredCardMetadata } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer10Store } from '../../state/useLayer10Store';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useSpatialStore } from '../../state/useSpatialStore';

export interface SponsoredCardBadgeProps {
  itemId: string;
  compact?: boolean;
}

function getBadgeStyle(meta: SponsoredCardMetadata): string {
  if (meta.kind === 'sweepstakes') return 'bg-amber-400/20 border-amber-400/55 text-amber-200';
  if (meta.kind === 'promo_deal') return 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200';
  if (meta.kind === 'p2p_local_offer') return 'bg-sky-500/20 border-sky-400/50 text-sky-200';
  return 'bg-amber-500/18 border-amber-400/45 text-amber-100';
}

function renderIcon(meta: SponsoredCardMetadata) {
  if (meta.kind === 'sweepstakes') return <Gift className="h-2.5 w-2.5 shrink-0" />;
  if (meta.kind === 'promo_deal') return <Tag className="h-2.5 w-2.5 shrink-0" />;
  if (meta.kind === 'p2p_local_offer') return <Store className="h-2.5 w-2.5 shrink-0" />;
  return <Sparkles className="h-2.5 w-2.5 shrink-0" />;
}

/**
 * Unmistakable commercial disclosure badge with "Why you're seeing this" popover,
 * consent opt-out suppression, Memories/Crisis/Portfolio/Frontstage guards, and dismiss control.
 */
export const SponsoredCardBadge = React.memo(function SponsoredCardBadge({
  itemId,
  compact = true,
}: SponsoredCardBadgeProps) {
  const [whyOpen, setWhyOpen] = useState(false);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const viewMode = useTripRegistryStore((s) => s.viewMode);
  const partnerScopeMode = useLayer4Store((s) => s.contexts[activeTripId]?.partnerScopeMode ?? 'all_market_enriched');
  const isCrisisTriage = useLayer5Store((s) => Boolean(s.contexts[activeTripId]?.activeDisruption));
  const clientFrontstagePreview = useLayer6Store((s) => s.clientFrontstagePreview);

  const consent = useLayer10Store((s) => s.consent);
  const dismissedCommercialIds = useLayer10Store((s) => s.dismissedCommercialIds);
  const meta = useLayer10Store((s) => s.sponsoredEntries.find((e) => e.item.id === itemId)?.commercial ?? null);
  const dismissCommercialCard = useLayer10Store((s) => s.dismissCommercialCard);
  const openSweepstakesDrawer = useLayer10Store((s) => s.openSweepstakesDrawer);

  if (!meta || dismissedCommercialIds.includes(itemId)) return null;
  if (viewMode === 'memories' || isCrisisTriage || partnerScopeMode === 'member_portfolio_only' || clientFrontstagePreview) {
    return null;
  }
  const allOff = !consent.sponsoredOffersEnabled && !consent.sweepstakesEnabled && !consent.localBusinessOffersEnabled && !consent.nativeAdsEnabled;
  if (allOff) return null;
  if (meta.kind === 'promo_deal' && !consent.sponsoredOffersEnabled) return null;
  if (meta.kind === 'native_ad' && (!consent.sponsoredOffersEnabled || !consent.nativeAdsEnabled)) return null;
  if (meta.kind === 'sweepstakes' && !consent.sweepstakesEnabled) return null;
  if (meta.kind === 'p2p_local_offer' && !consent.localBusinessOffersEnabled) return null;

  const promoLabel = meta.transferBonusLabel ?? (meta.promoDiscountUsd ? `-$${meta.promoDiscountUsd}` : null);

  return (
    <div data-testid="sponsored-card-badge" onClick={(e) => e.stopPropagation()} className="relative inline-flex flex-wrap items-center gap-1">
      <span className={`inline-flex items-center gap-1 rounded-full border font-semibold ${compact ? 'px-1.5 py-0.5 text-[9.5px]' : 'px-2.5 py-0.5 text-[10.5px]'} ${getBadgeStyle(meta)}`}>
        {renderIcon(meta)}
        <span>{meta.disclosureLabel}</span>
        {promoLabel && !compact && <span className="font-mono-tabular opacity-90">· {promoLabel}</span>}
        <button type="button" data-testid="why-seeing-this-btn" aria-expanded={whyOpen} aria-label="Why you're seeing this"
          onClick={() => setWhyOpen((o) => !o)}
          className="ml-0.5 rounded-full bg-black/35 px-1 text-[9px] font-semibold underline decoration-dotted hover:bg-black/60 cursor-pointer"
        >Why?</button>
        <button type="button" aria-label={`Dismiss ${meta.disclosureLabel} card`} onClick={() => dismissCommercialCard(itemId)}
          className="rounded-full p-0.5 hover:bg-black/45 cursor-pointer"
        ><X className="h-2.5 w-2.5" /></button>
      </span>

      {promoLabel && compact && (
        <span className="rounded-full bg-emerald-500/15 border border-emerald-400/35 px-1.5 py-0.5 text-[9px] font-mono-tabular font-semibold text-emerald-200">
          {promoLabel}
        </span>
      )}

      {meta.kind === 'sweepstakes' && (
        <button type="button" data-testid="badge-rules-enter-btn" onClick={() => openSweepstakesDrawer(itemId)}
          className="rounded-full bg-amber-400 px-2 py-0.5 text-[9.5px] font-bold text-[#090A0F] hover:bg-amber-300 cursor-pointer"
        >Rules &amp; Enter</button>
      )}

      {whyOpen && (
        <div data-testid="why-seeing-this-popover" role="dialog" aria-label="Why you're seeing this"
          className="absolute left-0 top-full mt-1.5 z-50 w-60 rounded-xl bg-[#12141C]/95 backdrop-blur-2xl border border-white/15 p-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)] text-[10.5px] text-zinc-200 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-white">Why you&apos;re seeing this</span>
            <button type="button" onClick={() => setWhyOpen(false)} className="text-zinc-400 hover:text-white cursor-pointer"><X className="h-3 w-3" /></button>
          </div>
          <div className="text-[10px] text-amber-200 font-medium">{meta.sponsorName}</div>
          <p className="text-[10px] leading-relaxed text-zinc-300">{meta.whyYouAreSeeingThis}</p>
          {meta.couponCode && <div className="font-mono-tabular text-[10px] text-emerald-300">Code: {meta.couponCode}</div>}
          {meta.injectionSanitized && (
            <div className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2 py-0.5 text-[9.5px] text-emerald-200">
              <ShieldCheck className="h-2.5 w-2.5" /> Tier X Zero-Tool Sanitized
            </div>
          )}
        </div>
      )}
    </div>
  );
});
