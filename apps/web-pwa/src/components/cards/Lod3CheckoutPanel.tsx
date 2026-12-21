import React, { useEffect, useMemo, useState } from 'react';
import { Bot, CheckCircle2, Clock, Lock, ShieldCheck, Sparkles } from 'lucide-react';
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
}

const VILLA_LAYOUTS: readonly VillaLayoutType[] = ['Studio', '1BR', '2BR Lock-Off'];

export const Lod3CheckoutPanel = React.memo(function Lod3CheckoutPanel({
  item, villaLayout, onSelectVillaLayout,
}: Lod3CheckoutPanelProps) {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const lodStage = useSpatialStore((s) => s.lodStage);
  const compareOverlayOpen = useSpatialStore((s) => s.compareOverlayOpen);
  const tripDna = useSpatialStore((s) => s.tripDna);

  const ctx = useLayer4Store((s) => s.contexts[activeTripId]);
  const hydrateLod3Offer = useLayer4Store((s) => s.hydrateLod3Offer);
  const cancelLod3Hydration = useLayer4Store((s) => s.cancelLod3Hydration);
  const runScoutAudit = useLayer4Store((s) => s.runScoutAudit);
  const openTier3Modal = useLayer4Store((s) => s.openTier3Modal);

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
  const ttlLabel = `${Math.floor(ttlSeconds / 60)}m ${String(ttlSeconds % 60).padStart(2, '0')}s TTL`;

  return (
    <div data-testid="lod3-checkout-panel" className="rounded-2xl bg-[#12141C]/85 backdrop-blur-2xl border border-white/12 p-3.5 space-y-3 text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
            offer?.source === 'duffel_live' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40' : 'bg-sky-500/15 text-sky-200 border-sky-400/35'
          }`}>
            <Clock className="h-3 w-3" />
            {offer?.source === 'duffel_live' ? 'Duffel Live' : 'Sandbox Live Offer'} · {ttlLabel}
          </span>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10.5px] font-mono-tabular text-zinc-200">
            {offer?.seatsOrRoomsLeft ?? 4} left · {(offer?.refundable ?? item.specs.refundable) ? 'Refundable' : 'Non-Ref'}
          </span>
        </div>

        {scoutFinding ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-200">
            <CheckCircle2 className="h-3 w-3" />
            {scoutFinding.badgeText} ({scoutFinding.tokensUsed} tok)
          </span>
        ) : (
          <button
            type="button" disabled={auditing}
            onClick={async () => { setAuditing(true); await runScoutAudit(item); setAuditing(false); }}
            className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] hover:bg-white/15 border border-white/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-200 cursor-pointer"
          >
            <Bot className="h-3 w-3 text-amber-400" />
            {auditing ? 'Auditing...' : 'Run Scout Audit'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-xl bg-black/45 border border-white/12 p-2.5 font-mono-tabular text-[11px]">
        <div>
          <div className="font-sans text-[10px] text-zinc-400">Upfront Fare (Pts OK)</div>
          <div className="font-semibold text-white">{feeTaxonomy.displayCurrency} {feeTaxonomy.upfrontFare.displayAmount.toLocaleString()}</div>
        </div>
        <div>
          <div className="font-sans text-[10px] text-amber-300/90">Pay-at-Property Tax (Cash)</div>
          <div className="font-semibold text-amber-200">{feeTaxonomy.displayCurrency} {feeTaxonomy.mandatoryPayAtPropertyTax.displayAmount.toLocaleString()}</div>
        </div>
        <div>
          <div className="font-sans text-[10px] text-zinc-400">All-In Verified</div>
          <div className="font-bold text-emerald-300">{feeTaxonomy.displayCurrency} {feeTaxonomy.totalAllInDisplay.toLocaleString()}</div>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <button type="button" onClick={() => setShowMvcArbitrage((v) => !v)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-amber-200 cursor-pointer">
          <Sparkles className="h-3.5 w-3.5" />
          {showMvcArbitrage ? 'MVC Abound Sun–Thu Split-Stay Arbitrage (A/B/C)' : 'Show MVC Split-Stay Arbitrage'}
        </button>
        {showMvcArbitrage && (
          <div className="flex items-center gap-1">
            {VILLA_LAYOUTS.map((lay) => (
              <button key={lay} type="button" onClick={() => handleLayout(lay)}
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                  activeLayout === lay ? 'bg-amber-400 text-[#090A0F]' : 'bg-white/[0.07] text-zinc-300 hover:text-white'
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
            <button key={opt.optionId} type="button" onClick={() => setSelectedOptionId(opt.optionId)}
              className={`w-full rounded-xl p-2.5 text-left border transition cursor-pointer ${
                selectedOptionId === opt.optionId ? 'bg-amber-400/12 border-amber-400/55' : 'bg-black/40 border-white/12 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold text-white truncate">{opt.label}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {opt.recommended && (
                    <span className="rounded-full bg-emerald-400/20 border border-emerald-400/45 px-2 py-0.5 text-[9.5px] font-bold text-emerald-200">Recommended</span>
                  )}
                  <span className="font-mono-tabular text-[12px] font-bold text-amber-300">${opt.totalEffectiveUsd.toLocaleString()} eff.</span>
                </div>
              </div>
              <div className="mt-1 flex flex-wrap gap-2 font-mono-tabular text-[10.5px] text-zinc-300">
                <span>{opt.clubPointsUsed.toLocaleString()} Club Pts</span>
                {opt.bonvoyPointsUsed > 0 && <span>· {opt.bonvoyPointsUsed.toLocaleString()} Bonvoy Pts</span>}
                <span>· ${opt.cashOutOfPocketUsd.toLocaleString()} cash</span>
                <span>· ${opt.duesEquivalentUsd.toLocaleString()} dues</span>
                <span className="ml-auto text-zinc-400">{opt.roomMoves} move{opt.roomMoves === 1 ? '' : 's'}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      <button type="button" onClick={() => openTier3Modal(item.id)} className="oasis-amber-btn w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[12.5px] cursor-pointer">
        <ShieldCheck className="h-4 w-4" />
        <span>Split-Pay / Escrow Checkout (Tier 3)</span>
        <Lock className="h-3.5 w-3.5 opacity-80" />
      </button>
    </div>
  );
});
