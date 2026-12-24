import React, { useEffect, useMemo, useState } from 'react';
import { Bot, CheckCircle2, Clock, Sparkles } from 'lucide-react';
import {
  computeMvcSplitStayOptions, DEFAULT_LOYALTY_WALLET, separateFareAndLocalTax,
  type MosaicItem, type VillaLayoutType,
} from '@oasis/shared';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useSpatialStore } from '../../state/useSpatialStore';

export interface Lod3CheckoutPanelProps {
  item: MosaicItem;
  villaLayout?: VillaLayoutType;
  onSelectVillaLayout?: (layout: VillaLayoutType) => void;
  /** Extra price facts shown inside the panel. */
  children?: React.ReactNode;
}

const VILLA_LAYOUTS: readonly VillaLayoutType[] = ['Studio', '1BR', '2BR Lock-Off'];

export const Lod3CheckoutPanel = React.memo(function Lod3CheckoutPanel({
  item, villaLayout, onSelectVillaLayout, children,
}: Lod3CheckoutPanelProps) {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const lodStage = useSpatialStore((s) => s.lodStage);
  const compareOverlayOpen = useSpatialStore((s) => s.compareOverlayOpen);
  const tripDna = useSpatialStore((s) => s.tripDna);

  const ctx = useLayer4Store((s) => s.contexts[activeTripId]);
  const hydrateLod3Offer = useLayer4Store((s) => s.hydrateLod3Offer);
  const cancelLod3Hydration = useLayer4Store((s) => s.cancelLod3Hydration);
  const runScoutAudit = useLayer4Store((s) => s.runScoutAudit);

  const [localLayout, setLocalLayout] = useState<VillaLayoutType>('1BR');
  const [showMvcArbitrage, setShowMvcArbitrage] = useState(Boolean(item.aboundVilla) || item.ring === 1);
  const [selectedOptionId, setSelectedOptionId] = useState<'option_a' | 'option_b' | 'option_c'>('option_b');
  const [auditing, setAuditing] = useState(false);

  const activeLayout = villaLayout ?? localLayout;
  const handleLayout = (next: VillaLayoutType) => { setLocalLayout(next); onSelectVillaLayout?.(next); };

  useEffect(() => { setShowMvcArbitrage(Boolean(item.aboundVilla) || item.ring === 1); }, [item.aboundVilla, item.id, item.ring]);

  useEffect(() => {
    const effectiveStage = lodStage === 'LOD 3' || lodStage === 'LOD 4' ? lodStage : 'LOD 3';
    void hydrateLod3Offer(item, effectiveStage, compareOverlayOpen);
    return () => cancelLod3Hydration(item.id);
  }, [cancelLod3Hydration, compareOverlayOpen, hydrateLod3Offer, item, lodStage]);

  const offer = ctx?.hydratedOffers[item.id];
  const scoutFinding = ctx?.scoutFindings[item.id];
  const displayCurrency = ctx?.displayCurrency ?? 'USD';

  const feeTaxonomy = useMemo(
    () => separateFareAndLocalTax({
      baseFare: offer?.baseFare ?? item.price,
      mandatoryLocalFee: scoutFinding?.mandatoryLocalFee ?? offer?.mandatoryLocalFee ?? item.mandatoryLocalFee,
      currency: offer?.currency ?? 'USD',
      displayCurrency,
    }),
    [displayCurrency, item.mandatoryLocalFee, item.price, offer, scoutFinding?.mandatoryLocalFee],
  );

  const splitStayOptions = useMemo(() => {
    if (!showMvcArbitrage) return [];
    const wallet = ctx?.wallet ?? DEFAULT_LOYALTY_WALLET;
    return computeMvcSplitStayOptions({
      item, tierId: wallet.mvcAboundTier ?? 'Reserve', villaLayout: activeLayout, daysUntilCheckIn: 45,
      pointBuckets: wallet.mvcPointBuckets ?? DEFAULT_LOYALTY_WALLET.mvcPointBuckets!,
      pace: tripDna.tripConstitution.pace,
      hasInfantsOrMobility: tripDna.subTriggers.includes('infant_car_seat_or_nap') || tripDna.subTriggers.includes('powered_mobility_aid'),
      developerQualifying: wallet.mvcDeveloperQualifying ?? true,
    });
  }, [activeLayout, ctx?.wallet, item, showMvcArbitrage, tripDna]);

  const ttlSeconds = offer ? Math.max(0, Math.round((offer.expiresAt - Date.now()) / 1000)) : 300;
  const ttlLabel = `${Math.floor(ttlSeconds / 60)}m ${String(ttlSeconds % 60).padStart(2, '0')}s`;

  const chip = 'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold';
  const row = (label: string, amount: number, strong = false) => (
    <div className={`flex justify-between gap-3 py-1.5 ${strong ? 'font-semibold text-ink' : 'border-b border-line text-ink-soft'}`}>
      <dt>{label}</dt>
      <dd className="font-mono-tabular text-ink">{feeTaxonomy.displayCurrency} {amount.toLocaleString()}</dd>
    </div>
  );

  return (
    <section data-testid="lod3-checkout-panel" className="photo-glass space-y-2.5 rounded-[18px] p-4 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <h3 className="cap">Price details</h3>
        <span className={`${chip} ${offer?.source === 'duffel_live' ? 'border-emerald-300 bg-emerald-100 text-emerald-800' : 'border-line bg-surface text-ink'}`}>
          <Clock className="h-3 w-3" />
          {offer?.source === 'duffel_live' ? 'Live price' : 'Sample price'}, held for {ttlLabel}
        </span>
      </div>

      <dl>
        {row('Pay now (points OK)', feeTaxonomy.upfrontFare.displayAmount)}
        {row('Pay there (cash)', feeTaxonomy.mandatoryPayAtPropertyTax.displayAmount)}
        {row('Everything included', feeTaxonomy.totalAllInDisplay, true)}
      </dl>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`${chip} border-line bg-surface font-mono-tabular text-ink`}>
          {offer?.seatsOrRoomsLeft ?? 4} left · {(offer?.refundable ?? item.specs.refundable) ? 'Refundable' : 'Not refundable'}
        </span>
        {scoutFinding ? (
          <span className={`${chip} border-emerald-300 bg-emerald-100 text-emerald-800`}>
            <CheckCircle2 className="h-3 w-3" />
            {scoutFinding.badgeText}
          </span>
        ) : (
          <button
            type="button" disabled={auditing}
            onClick={async () => { setAuditing(true); await runScoutAudit(item); setAuditing(false); }}
            className={`${chip} btn-glass cursor-pointer`}
          >
            <Bot className="h-3 w-3" />
            {auditing ? 'Checking…' : 'Check for hidden fees'}
          </button>
        )}
      </div>

      {children}

      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <button type="button" aria-expanded={showMvcArbitrage} onClick={() => setShowMvcArbitrage((v) => !v)} className="inline-flex items-center gap-1.5 py-1 text-[13px] font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink cursor-pointer">
          <Sparkles className="h-3.5 w-3.5" />
          {showMvcArbitrage ? 'Ways to use club points' : 'Use club points for part of it'}
        </button>
        {showMvcArbitrage && (
          <div className="flex items-center gap-0.5 rounded-full border border-line bg-surface p-0.5">
            {VILLA_LAYOUTS.map((lay) => (
              <button key={lay} type="button" aria-pressed={activeLayout === lay} onClick={() => handleLayout(lay)}
                className={`rounded-full px-2 py-0.5 text-[12px] font-semibold cursor-pointer ${
                  activeLayout === lay ? 'bg-on text-on-ink' : 'text-ink-soft hover:text-ink'
                }`}
              >
                {lay}
              </button>
            ))}
          </div>
        )}
      </div>

      {showMvcArbitrage && (
        <div className="space-y-1.5">
          {splitStayOptions.map((opt) => (
            <button key={opt.optionId} type="button" aria-pressed={selectedOptionId === opt.optionId} onClick={() => setSelectedOptionId(opt.optionId)}
              className={`w-full rounded-xl border p-2.5 text-left transition cursor-pointer ${
                selectedOptionId === opt.optionId ? 'border-ink/70 bg-ink/15' : 'border-line bg-surface hover:border-line-strong'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[13px] font-semibold text-ink">{opt.label}</span>
                <span className="shrink-0 font-mono-tabular text-[13px] font-semibold text-ink">${opt.totalEffectiveUsd.toLocaleString()} eff.</span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-2 font-mono-tabular text-[12px] text-ink-soft">
                {opt.recommended && <span className="font-sans font-semibold text-emerald-800">Recommended</span>}
                <span>{opt.clubPointsUsed.toLocaleString()} club points</span>
                {opt.bonvoyPointsUsed > 0 && <span>· {opt.bonvoyPointsUsed.toLocaleString()} Bonvoy points</span>}
                <span>· ${opt.cashOutOfPocketUsd.toLocaleString()} cash</span>
                <span>· ${opt.duesEquivalentUsd.toLocaleString()} in dues</span>
                <span className="ml-auto text-muted">{opt.roomMoves} room move{opt.roomMoves === 1 ? '' : 's'}</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
});
