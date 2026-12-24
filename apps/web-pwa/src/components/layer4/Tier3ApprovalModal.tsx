import React, { useMemo, useState } from 'react';
import { AlertOctagon, CalendarClock, CheckCircle2, CreditCard, Lock, ShieldCheck, X } from 'lucide-react';
import { computeSplitPayShares, type SplitPayMode, type SplitPayParticipant, type TripSegment } from '@oasis/shared';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const SPLIT_MODES: ReadonlyArray<{ id: SplitPayMode; label: string }> = [
  { id: 'equal', label: 'Split equally' },
  { id: 'bedroom_equity', label: 'By bedroom' },
  { id: 'custom_percentage', label: 'By percent' },
  { id: 'asymmetric_item_sponsor', label: 'Someone treats' },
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
      ...useSpatialStore.getState().tripDates, guests: Math.min(4, fallback.specs.maxGuests),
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
        ? `Nothing was booked: ${issued.failureReason}. All ${issued.releasedEscrowTokens.length} payment holds were released.`
        : `Booked. Order ${issued.orderId}, ${issued.issuedSegmentIds.length} confirmed.`,
    );
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Tier 3 Human Approval and Escrow Split-Pay Checkout" data-testid="tier3-approval-modal"
      onClick={closeTier3Modal} className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-4"
    >
      <div data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[820px] max-h-[86vh] flex flex-col overflow-hidden rounded-[22px] bg-surface backdrop-blur-2xl border border-line shadow-panel text-[13px]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.07] border border-line-strong px-3 py-1 text-[12px] font-bold text-ink">
            <Lock className="h-3.5 w-3.5 text-ink-soft" /> Nothing is booked until you approve
          </span>
          <button type="button" aria-label="Close Tier 3 checkout modal" onClick={closeTier3Modal} className="rounded-full bg-ink/[0.06] p-1.5 text-ink-soft hover:text-ink cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
          <div className="space-y-2">
            <div className="text-[12px] font-semibold text-muted">Ready to book ({stagedSegments.length})</div>
            {stagedSegments.map((seg) => {
              const gds = isAirSeg(seg);
              return (
                <div key={seg.id} className="rounded-xl bg-surface border border-line p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-ink truncate">{seg.title}</div>
                    <div className="text-[12px] text-muted font-mono-tabular">
                      {seg.checkIn} → {seg.checkOut} · {seg.guests} guests · {seg.refundable ? 'Refundable' : 'Not refundable'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-mono-tabular font-semibold border ${
                      gds ? 'bg-sky-100 text-sky-800 border-sky-300' : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    }`}>
                      {gds ? 'Held by the airline' : 'Payment hold only'}
                    </span>
                    <span className="font-mono-tabular font-bold text-ink">${seg.price.toLocaleString()}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ink flex items-center gap-1.5">
                <CreditCard className="h-4 w-4 text-ink-soft" /> Who pays what
              </span>
              <div className="flex flex-wrap gap-1">
                {SPLIT_MODES.map((m) => (
                  <button key={m.id} type="button" onClick={() => setSplitMode(m.id)}
                    className={`rounded-full px-2.5 py-1 text-[12px] font-semibold cursor-pointer ${splitMode === m.id ? 'bg-on text-on-ink' : 'bg-sunk text-ink-soft hover:text-ink'}`}
                  >{m.label}</button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono-tabular">
              {shares.map((sh) => (
                <div key={sh.userId} className="rounded-xl bg-surface border border-line p-2.5">
                  <div className="font-sans font-semibold text-ink">{sh.name}</div>
                  <div className="text-[15px] font-bold text-ink">${sh.amountUsd.toLocaleString()}</div>
                  <div className="text-[11px] text-muted">{sh.sharePct}% {sh.sponsoredAmountUsd > 0 ? `(+$${sh.sponsoredAmountUsd} treat)` : ''}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2 rounded-2xl bg-ink/[0.05] border border-line-strong p-3.5">
            <label className="flex items-center gap-2.5 text-ink font-medium cursor-pointer">
              <input type="checkbox" data-testid="tier3-verify-checkbox" checked={humanVerified} onChange={(e) => setHumanVerified(e.target.checked)} className="accent-coral h-4 w-4" />
              <span>I've checked the prices, local fees and who pays what</span>
            </label>
            <label className="flex items-center gap-2.5 text-[12px] text-rose-800 cursor-pointer">
              <input type="checkbox" checked={simulateFailure} onChange={(e) => setSimulateFailure(e.target.checked)} className="accent-rose-400 h-3.5 w-3.5" />
              <AlertOctagon className="h-3.5 w-3.5 text-rose-700" />
              <span>Test only: pretend one booking fails, to see everything undone</span>
            </label>
            <button type="button" disabled={!humanVerified || stagedSegments.length === 0} onClick={handleConfirmTier3Checkout}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[14px] font-semibold ${humanVerified ? 'btn-primary cursor-pointer' : 'bg-ink/[0.06] text-muted cursor-not-allowed'}`}
            >
              <ShieldCheck className="h-4 w-4" /> Approve and book
            </button>
            {lastMessage && (
              <div className="rounded-xl bg-surface border border-line-strong px-3 py-2 text-[12px] font-mono-tabular text-ink">{lastMessage}</div>
            )}
          </div>

          {(orders.length > 0 || eCredits.length > 0) && (
            <div className="space-y-2.5 border-t border-line pt-3">
              <div className="text-[12px] font-semibold text-muted">Your orders</div>
              {orders.map((ord) => (
                <div key={ord.orderId} className="rounded-xl bg-surface border border-line p-3 space-y-2">
                  <div className="flex items-center justify-between font-mono-tabular">
                    <span className="font-bold text-ink">{ord.orderId} · ${ord.totalAmountUsd.toLocaleString()}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      ord.status === 'issued' ? 'bg-emerald-100 text-emerald-800' : ord.status === 'rolled_back' ? 'bg-rose-100 text-rose-800' : 'bg-ink/[0.07] text-ink'
                    }`}>{ord.status}</span>
                  </div>
                  {ord.segmentPlans.map((plan) => (
                    <div key={plan.segmentId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sunk px-2.5 py-1.5 text-[12px]">
                      <span className="text-ink truncate">
                        {plan.title} ({plan.checkIn} → {plan.checkOut}) · <strong className="text-ink">{plan.status}</strong>
                        {plan.pnrOrConfirmation ? ` · ref ${plan.pnrOrConfirmation}` : ''}
                      </span>
                      {plan.status === 'issued' && (
                        <div className="flex items-center gap-1.5">
                          <button type="button" onClick={() => shiftBookedSegmentDates(ord.orderId, plan.segmentId, addDaysIso(plan.checkIn, 2), addDaysIso(plan.checkOut, 2))}
                            className="inline-flex items-center gap-1 rounded-full bg-ink/[0.06] hover:bg-ink/10 px-2 py-0.5 text-[11px] text-sky-800 cursor-pointer"
                          ><CalendarClock className="h-3 w-3" /> Move 2 days later</button>
                          <button type="button" onClick={() => cancelBookedSegment(ord.orderId, plan.segmentId)}
                            className="rounded-full bg-rose-100 hover:bg-rose-200 border border-rose-300 px-2 py-0.5 text-[11px] text-rose-800 cursor-pointer"
                          >Cancel for credit</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
              {eCredits.map((cr) => (
                <div key={cr.id} className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-300 px-3 py-2 font-mono-tabular text-[12px]">
                  <span className="inline-flex items-center gap-1.5 text-emerald-800"><CheckCircle2 className="h-3.5 w-3.5" /> {cr.title} ({cr.id})</span>
                  <span className="font-bold text-emerald-800">${cr.amountUsd.toLocaleString()} {cr.currency} available</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
