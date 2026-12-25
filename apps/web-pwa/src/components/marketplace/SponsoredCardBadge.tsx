import React, { useId } from 'react';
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
  /** Only the label, in this many px. A label too long for a tiny card reads "Ad", so it is never cut. */
  labelOnlyPx?: number;
}

function getBadgeStyle(meta: SponsoredCardMetadata): string {
  if (meta.kind === 'sweepstakes') return 'bg-chip border-ink/50 text-ink';
  if (meta.kind === 'promo_deal') return 'bg-chip border-emerald-500 text-emerald-800';
  if (meta.kind === 'p2p_local_offer') return 'bg-chip border-sky-500 text-sky-800';
  return 'bg-chip border-line-strong text-ink';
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
  labelOnlyPx,
}: SponsoredCardBadgeProps) {
  const whyId = useId();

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

  const pill = `inline-flex items-center gap-1 whitespace-nowrap rounded-full border font-semibold ${compact ? 'px-1.5 py-0.5 fine' : 'px-2.5 py-0.5 text-[12px]'} ${getBadgeStyle(meta)}`;
  if (labelOnlyPx !== undefined) {
    const labelPx = meta.disclosureLabel.length * 6 + 14;
    return (
      <div data-testid="sponsored-card-badge" className="flex shrink-0" title={meta.disclosureLabel}>
        <span className={pill}>{labelOnlyPx >= labelPx + 14 && renderIcon(meta)}<span>{labelOnlyPx >= labelPx ? meta.disclosureLabel : 'Ad'}</span></span>
      </div>
    );
  }

  return (
    <div data-testid="sponsored-card-badge" onClick={(e) => e.stopPropagation()} className="relative inline-flex flex-wrap items-center gap-1">
      <span className={pill}>
        {renderIcon(meta)}
        <span>{meta.disclosureLabel}</span>
        {promoLabel && !compact && <span className="font-mono-tabular opacity-90">· {promoLabel}</span>}
        <button type="button" data-testid="why-seeing-this-btn" aria-label="Why you're seeing this"
          popoverTarget={whyId}
          className="ml-0.5 rounded-full bg-surface px-1 fine font-semibold underline decoration-dotted hover:bg-surface cursor-pointer"
        >Why?</button>
        <button type="button" aria-label={`Dismiss ${meta.disclosureLabel} card`} onClick={() => dismissCommercialCard(itemId)}
          className="rounded-full p-0.5 hover:bg-surface cursor-pointer"
        ><X className="h-2.5 w-2.5" /></button>
      </span>

      {promoLabel && compact && (
        <span className="rounded-full bg-chip border border-emerald-300 px-1.5 py-0.5 fine font-mono-tabular font-semibold text-emerald-800">
          {promoLabel}
        </span>
      )}

      {meta.kind === 'sweepstakes' && (
        <button type="button" data-testid="badge-rules-enter-btn" onClick={() => openSweepstakesDrawer(itemId)}
          className="btn-glass rounded-full px-2 py-0.5 fine cursor-pointer"
        >Rules &amp; Enter</button>
      )}

      <div id={whyId} popover="auto" data-testid="why-seeing-this-popover" role="dialog" aria-label="Why you're seeing this"
        className="card-note w-60 rounded-xl bg-surface border border-line-strong p-2.5 shadow-lift text-[12px] text-ink space-y-1.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-ink">Why you&apos;re seeing this</span>
          <button type="button" popoverTarget={whyId} popoverTargetAction="hide" aria-label="Close" className="text-muted hover:text-ink cursor-pointer"><X className="h-3 w-3" /></button>
        </div>
        <div className="fine text-ink font-medium">{meta.sponsorName}</div>
        <p className="fine leading-relaxed text-ink-soft">{meta.whyYouAreSeeingThis}</p>
        {meta.couponCode && <div className="font-mono-tabular fine text-emerald-800">Code: {meta.couponCode}</div>}
        {meta.injectionSanitized && (
          <div className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.5 fine text-emerald-800">
            <ShieldCheck className="h-2.5 w-2.5" /> Tier X Zero-Tool Sanitized
          </div>
        )}
      </div>
    </div>
  );
});
