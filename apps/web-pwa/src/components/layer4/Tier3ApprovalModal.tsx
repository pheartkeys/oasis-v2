import React, { useMemo, useState } from 'react';
import { AlertOctagon, CalendarClock, CheckCircle2, CreditCard, Lock, ShieldCheck, X } from 'lucide-react';
import { computeSplitPayShares, type SplitPayMode, type SplitPayParticipant, type TripSegment } from '@oasis/shared';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const SPLIT_MODES: ReadonlyArray<{ id: SplitPayMode; label: string }> = [
  { id: 'equal', label: 'Equal Split' },
  { id: 'bedroom_equity', label: 'Bedroom Equity' },
  { id: 'custom_percentage', label: 'Custom %' },
  { id: 'asymmetric_item_sponsor', label: 'Asymmetric Sponsor' },
];

function addDaysIso(dateStr: string, days: number): string {
  const ms = Date.parse(`${dateStr.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(ms) ? new Date(ms + days * 86_400_000).toISOString().slice(0, 10) : dateStr;
}

export const Tier3ApprovalModal = React.memo(function Tier3ApprovalModal() {
  const open = useLayer4Store((s) => s.tier3ModalOpen);
  const tier3ModalItemId = useLayer4Store((s) => s.tier3ModalItemId);
  const closeTier3Modal = useLayer4Store((s) => s.closeTier3Modal);
  const stageEscrowCheckout = useLayer4Store((s) => s.stageEscrowCheckout);
  const issueEscrowOrder = useLayer4Store((s) => s.issueEscrowOrder);
  const cancelBookedSegment = useLayer4Store((s) => s.cancelBookedSegment);
  const shiftBookedSegmentDates = useLayer4Store((s) => s.shiftBookedSegmentDates);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const tripSegments = useSpatialStore((s) => s.tripSegments);
  const items = useSpatialStore((s) => s.items);
  const focusedItemId = useSpatialStore((s) => s.focusedItemId);
  const ctx = useLayer4Store((s) => s.contexts[activeTripId]);

  const [splitMode, setSplitMode] = useState<SplitPayMode>('bedroom_equity');
  const [humanVerified, setHumanVerified] = useState(false);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [lastMessage, setLastMessage] = useState<string | null>(null);

  const stagedSegments = useMemo<TripSegment[]>(() => {
    if (tripSegments.length > 0) return tripSegments;
    const fallback = items.find((i) => i.id === (tier3ModalItemId ?? focusedItemId)) ?? items[0];
    if (!fallback) return [];
    return [{
      id: `seg-preview-${fallback.id}`, tripId: activeTripId, itemId: fallback.id, title: fallback.title,
      vertical: fallback.vertical, ring: fallback.ring, location: fallback.location,
      checkIn: '2026-07-12', checkOut: '2026-07-17', guests: Math.min(4, fallback.specs.maxGuests),
      price: fallback.effectiveCost, effectiveCost: fallback.effectiveCost,
      selectedTierName: fallback.specs.tiers[0]?.name ?? 'Member Villa Rate',
      refundable: fallback.specs.refundable, pinnedAt: Date.now(),
    }];
  }, [activeTripId, focusedItemId, items, tier3ModalItemId, tripSegments]);

  const participants = useMemo<SplitPayParticipant[]>(() => [
    { userId: 'maya', name: 'Maya (Lead)', roomTier: 'master_king', customPct: 45, sponsoredItemIds: stagedSegments[0] ? [stagedSegments[0].itemId] : [] },
    { userId: 'liam', name: 'Liam', roomTier: 'guest_queen', customPct: 30 },
    { userId: 'noah', name: 'Noah', roomTier: 'studio_lockoff', customPct: 25 },
  ], [stagedSegments]);

  const shares = useMemo(() => computeSplitPayShares(stagedSegments, participants, splitMode), [participants, splitMode, stagedSegments]);

  if (!open) return null;

  const orders = ctx?.escrowOrders ?? [];
  const eCredits = ctx?.eCredits ?? [];
  const isAirSeg = (s: TripSegment) => s.vertical === 'private_jet' || /\b(flight|air|airlines|jet|charter)\b/i.test(s.title);

  const handleConfirmTier3Checkout = () => {
    if (!humanVerified || stagedSegments.length === 0) return;
    const humanToken = `tier3_approved_${Date.now()}`;
    const staged = stageEscrowCheckout(stagedSegments, participants, splitMode);
    const issued = issueEscrowOrder(staged.orderId, humanToken, simulateFailure);
    setHumanVerified(false);
    setLastMessage(
      issued.status === 'rolled_back'
        ? `Atomic Rollback Executed: ${issued.failureReason}. Released ${issued.releasedEscrowTokens.length} tok_oasis_share_* tokens.`
        : `Order ${issued.orderId} Issued (${issued.issuedSegmentIds.length} segments confirmed under ${humanToken}).`,
    );
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Tier 3 Human Approval and Escrow Split-Pay Checkout" data-testid="tier3-approval-modal"
      onClick={closeTier3Modal} className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/82 backdrop-blur-xl p-4"
    >
      <div data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[820px] max-h-[86vh] flex flex-col overflow-hidden rounded-[22px] bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-[12px]"
      >
        <div className="flex items-center justify-between border-b border-white/12 px-5 py-3.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-400/45 px-3 py-1 text-[11px] font-bold text-amber-200">
            <Lock className="h-3.5 w-3.5 text-amber-400" /> TIER 3 HUMAN APPROVAL GATE · ESCROW SPLIT-PAY
          </span>
          <button type="button" aria-label="Close Tier 3 checkout modal" onClick={closeTier3Modal} className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
          <div className="space-y-2">
            <div className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">Staged Itinerary Segments ({stagedSegments.length})</div>
            {stagedSegments.map((seg, idx) => {
              const gds = isAirSeg(seg);
              return (
                <div key={seg.id} className="rounded-xl bg-black/45 border border-white/12 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{seg.title}</div>
                    <div className="text-[11px] text-zinc-400 font-mono-tabular">
                      {seg.checkIn} → {seg.checkOut} · {seg.guests} guests · {seg.refundable ? 'Refundable' : 'Non-Ref'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-mono-tabular font-semibold border ${
                      gds ? 'bg-sky-500/15 text-sky-200 border-sky-400/40' : 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40'
                    }`}>
                      {gds ? 'GDS Supplier Hold' : `Instant Pre-Auth Escrow (tok_oasis_share_${idx + 1})`}
                    </span>
                    <span className="font-mono-tabular font-bold text-white">${seg.price.toLocaleString()}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <CreditCard className="h-4 w-4 text-amber-400" /> Group Split-Pay Allocation
              </span>
              <div className="flex flex-wrap gap-1">
                {SPLIT_MODES.map((m) => (
                  <button key={m.id} type="button" onClick={() => setSplitMode(m.id)}
                    className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${splitMode === m.id ? 'bg-amber-400 text-[#090A0F]' : 'bg-white/[0.06] text-zinc-300 hover:text-white'}`}
                  >{m.label}</button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono-tabular">
              {shares.map((sh) => (
                <div key={sh.userId} className="rounded-xl bg-[#090A0F]/80 border border-white/10 p-2.5">
                  <div className="font-sans font-semibold text-white">{sh.name}</div>
                  <div className="text-[14px] font-bold text-amber-300">${sh.amountUsd.toLocaleString()}</div>
                  <div className="text-[10px] text-zinc-400">{sh.sharePct}% share {sh.sponsoredAmountUsd > 0 ? `(+$${sh.sponsoredAmountUsd} sponsor)` : ''}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2 rounded-2xl bg-amber-500/10 border border-amber-400/35 p-3.5">
            <label className="flex items-center gap-2.5 text-white font-medium cursor-pointer">
              <input type="checkbox" data-testid="tier3-verify-checkbox" checked={humanVerified} onChange={(e) => setHumanVerified(e.target.checked)} className="accent-amber-400 h-4 w-4" />
              <span>I verify all fares, local fees, and split-pay escrow terms</span>
            </label>
            <label className="flex items-center gap-2.5 text-[11px] text-rose-200 cursor-pointer">
              <input type="checkbox" checked={simulateFailure} onChange={(e) => setSimulateFailure(e.target.checked)} className="accent-rose-400 h-3.5 w-3.5" />
              <AlertOctagon className="h-3.5 w-3.5 text-rose-400" />
              <span>Dev Mode: Simulate Partial Segment Failure (Atomic Rollback &amp; Escrow Release)</span>
            </label>
            <button type="button" disabled={!humanVerified || stagedSegments.length === 0} onClick={handleConfirmTier3Checkout}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[12.5px] font-semibold ${humanVerified ? 'oasis-amber-btn cursor-pointer' : 'bg-white/10 text-zinc-500 cursor-not-allowed'}`}
            >
              <ShieldCheck className="h-4 w-4" /> Mint Tier 3 Human Token &amp; Execute Atomic Escrow Checkout
            </button>
            {lastMessage && (
              <div className="rounded-xl bg-black/60 border border-white/15 px-3 py-2 text-[11px] font-mono-tabular text-amber-200">{lastMessage}</div>
            )}
          </div>

          {(orders.length > 0 || eCredits.length > 0) && (
            <div className="space-y-2.5 border-t border-white/12 pt-3">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">Post-Booking Servicing &amp; Residual E-Credit Vault</div>
              {orders.map((ord) => (
                <div key={ord.orderId} className="rounded-xl bg-black/45 border border-white/12 p-3 space-y-2">
                  <div className="flex items-center justify-between font-mono-tabular">
                    <span className="font-bold text-white">{ord.orderId} · ${ord.totalAmountUsd.toLocaleString()}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      ord.status === 'issued' ? 'bg-emerald-400/20 text-emerald-200' : ord.status === 'rolled_back' ? 'bg-rose-500/20 text-rose-200' : 'bg-amber-400/20 text-amber-200'
                    }`}>{ord.status}</span>
                  </div>
                  {ord.segmentPlans.map((plan) => (
                    <div key={plan.segmentId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-[11px]">
                      <span className="text-zinc-200 truncate">
                        {plan.title} ({plan.checkIn} → {plan.checkOut}) · <strong className="text-amber-200">{plan.status}</strong>
                        {plan.pnrOrConfirmation ? ` · PNR ${plan.pnrOrConfirmation}` : ''}
                      </span>
                      {plan.status === 'issued' && (
                        <div className="flex items-center gap-1.5">
                          <button type="button" onClick={() => shiftBookedSegmentDates(ord.orderId, plan.segmentId, addDaysIso(plan.checkIn, 2), addDaysIso(plan.checkOut, 2))}
                            className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10px] text-sky-200 cursor-pointer"
                          ><CalendarClock className="h-3 w-3" /> Shift Dates (+2d)</button>
                          <button type="button" onClick={() => cancelBookedSegment(ord.orderId, plan.segmentId)}
                            className="rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 px-2 py-0.5 text-[10px] text-rose-200 cursor-pointer"
                          >Cancel Segment -&gt; E-Credit</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
              {eCredits.map((cr) => (
                <div key={cr.id} className="flex items-center justify-between rounded-xl bg-emerald-500/10 border border-emerald-400/35 px-3 py-2 font-mono-tabular text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-emerald-200"><CheckCircle2 className="h-3.5 w-3.5" /> {cr.title} ({cr.id})</span>
                  <span className="font-bold text-emerald-300">${cr.amountUsd.toLocaleString()} {cr.currency} available</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
