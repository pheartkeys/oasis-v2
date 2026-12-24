import React, { useMemo, useState } from 'react';
import { CheckCircle2, CreditCard, Download, Lock, Receipt, ShieldCheck, X } from 'lucide-react';
import {
  computeAgencyCommissionLedger, deriveAdvisorFinancialsForItem,
  exportLedgerQuickBooksCsv, exportLedgerXeroJson, unwrapBackstageOnly,
  type AdvisorFinancials, type TripSegment,
} from '@oasis/shared';
import { useLayer6Store } from '../../../state/useLayer6Store';
import { useSpatialStore } from '../../../state/useSpatialStore';

interface DesktopCommsBridge {
  saveExportArtifact?: (req: { fileName: string; content: string }) => Promise<{ ok?: boolean; filePath?: string }>;
}

const CELL_INPUT = 'rounded-lg bg-sunk border border-line px-2 py-1 text-[12px] outline-none';

async function saveOrDownloadExport(fileName: string, content: string, mimeType: string): Promise<string> {
  const bridge = typeof window !== 'undefined'
    ? (window as unknown as { oasisDesktop?: { comms?: DesktopCommsBridge } }).oasisDesktop?.comms
    : undefined;
  if (bridge?.saveExportArtifact) {
    const res = await bridge.saveExportArtifact({ fileName, content });
    if (res?.ok && res.filePath) return `Saved via Desktop IPC: ${res.filePath}`;
  }
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const a = Object.assign(document.createElement('a'), { href: url, download: fileName });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return `Downloaded ${fileName}`;
}

export const AdvisorLedgerModal = React.memo(function AdvisorLedgerModal() {
  const open = useLayer6Store((s) => s.advisorLedgerOpen);
  const setAdvisorLedgerOpen = useLayer6Store((s) => s.setAdvisorLedgerOpen);
  const hostSplitPercent = useLayer6Store((s) => s.hostSplitPercent);
  const setHostSplitPercent = useLayer6Store((s) => s.setHostSplitPercent);
  const planningFeeUsd = useLayer6Store((s) => s.planningFeeUsd);
  const setPlanningFeeUsd = useLayer6Store((s) => s.setPlanningFeeUsd);
  const receivedIds = useLayer6Store((s) => s.receivedCommissionSegmentIds);
  const toggleCommissionReceived = useLayer6Store((s) => s.toggleCommissionReceived);
  const cardAuthRequests = useLayer6Store((s) => s.cardAuthRequests);
  const issueCardAuthRequest = useLayer6Store((s) => s.issueCardAuthRequest);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const tripSegments = useSpatialStore((s) => s.tripSegments);
  const items = useSpatialStore((s) => s.items);
  const setToast = useSpatialStore((s) => s.setToast);

  const [clientName, setClientName] = useState('Chen Multi-Gen Family');
  const [supplierName, setSupplierName] = useState('Marriott STARS Desk · Maui');
  const [amountInput, setAmountInput] = useState('2450');
  const [last4Hint, setLast4Hint] = useState('4242');
  const [tier3Confirmed, setTier3Confirmed] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const effectiveSegments = useMemo<TripSegment[]>(() => {
    if (tripSegments.length > 0) return tripSegments;
    return items.slice(0, 3).map((item, idx) => ({
      id: `sample-seg-${item.id}`, tripId: activeTripId, itemId: item.id, title: item.title,
      vertical: item.vertical, ring: item.ring, location: item.location,
      checkIn: `2027-07-1${idx + 2}`, checkOut: `2027-07-1${idx + 5}`, guests: 2,
      price: item.price, effectiveCost: item.effectiveCost,
      selectedTierName: item.specs.tiers[0]?.name ?? 'Preferred Rate',
      refundable: item.specs.refundable, pinnedAt: 1700000000000 + idx,
    }));
  }, [activeTripId, items, tripSegments]);

  const ledger = useMemo(() => {
    const byId = new Map(items.map((it) => [it.id, it]));
    const fallback = items[0];
    const financialsByItemId: Record<string, AdvisorFinancials> = {};
    for (const seg of effectiveSegments) {
      const matched = byId.get(seg.itemId) ?? (fallback
        ? { ...fallback, id: seg.itemId, title: seg.title, price: seg.price, ring: seg.ring, vertical: seg.vertical }
        : undefined);
      if (matched) {
        financialsByItemId[seg.itemId] = unwrapBackstageOnly(deriveAdvisorFinancialsForItem(matched, hostSplitPercent), 'advisor_backstage');
      }
    }
    return computeAgencyCommissionLedger({
      tripId: activeTripId, segments: effectiveSegments, financialsByItemId,
      hostSplitPercent, planningFeeUsd, receivedSegmentIds: receivedIds,
    });
  }, [activeTripId, effectiveSegments, hostSplitPercent, items, planningFeeUsd, receivedIds]);

  if (!open) return null;

  const slug = activeTripId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const handleMintCardAuth = () => {
    setAuthError(null);
    if (!tier3Confirmed) return setAuthError('Explicit Tier 3 human verification checkbox is required.');
    try {
      issueCardAuthRequest({
        clientName: clientName.trim() || 'Client', supplierName: supplierName.trim() || 'Preferred Supplier',
        amountUsd: Number(amountInput), last4Hint: last4Hint.trim(), tier3ApprovalToken: `tier3_approved_${Date.now()}`,
      });
      setTier3Confirmed(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Card authorization rejected');
    }
  };
  const handleExportCsv = async () =>
    setToast(await saveOrDownloadExport(`${slug}-quickbooks-ledger.csv`, exportLedgerQuickBooksCsv(ledger), 'text/csv;charset=utf-8'));
  const handleExportXero = async () =>
    setToast(await saveOrDownloadExport(`${slug}-xero-invoice.json`, exportLedgerXeroJson(ledger), 'application/json;charset=utf-8'));

  return (
    <div role="dialog" aria-modal="true" aria-label="Agency Accounting & Commission Ledger" data-testid="advisor-ledger-modal"
      onClick={() => setAdvisorLedgerOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-4"
    >
      <div data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[940px] max-h-[88vh] flex flex-col overflow-hidden rounded-[22px] bg-surface backdrop-blur-2xl border border-line shadow-panel text-[13px] text-ink"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-ink-soft" />
            <span className="font-semibold text-[15px]">Agency Accounting &amp; Commission Ledger</span>
            <span className="rounded-full bg-ink/[0.07] border border-line-strong px-2 py-0.5 text-[11px] font-semibold text-ink">
              Backstage Only · {tripSegments.length > 0 ? `${tripSegments.length} Live Segments` : 'Sample Portfolio'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-xl bg-surface border border-line p-0.5 text-[12px]">
              {([80, 90] as const).map((pct) => (
                <button key={pct} type="button" data-testid={`split-${pct}-btn`} onClick={() => setHostSplitPercent(pct)}
                  className={`rounded-lg px-2.5 py-1 font-mono-tabular font-semibold cursor-pointer ${hostSplitPercent === pct ? 'bg-on text-on-ink' : 'text-ink-soft hover:text-ink'}`}>
                  {pct}/{100 - pct} Split
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 rounded-xl bg-surface border border-line px-2.5 py-1 text-[12px]">
              <span className="text-muted">Planning Fee $</span>
              <input type="number" min={0} step={50} data-testid="planning-fee-input" value={planningFeeUsd}
                onChange={(e) => setPlanningFeeUsd(Number(e.target.value) || 0)}
                className="w-16 bg-transparent font-mono-tabular font-semibold text-ink outline-none text-right" />
            </label>
            <button type="button" aria-label="Close agency ledger modal" onClick={() => setAdvisorLedgerOpen(false)}
              className="rounded-full bg-ink/[0.06] p-1.5 text-ink-soft hover:text-ink cursor-pointer"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[
              { label: 'Gross Expected Comm', value: `$${ledger.totalExpectedCommissionUsd.toLocaleString()}`, sub: `Rcvd $${ledger.totalReceivedCommissionUsd.toLocaleString()} · Pend $${ledger.pendingCommissionUsd.toLocaleString()}`, cls: 'bg-surface border-line', valCls: 'text-ink', subCls: 'text-emerald-800' },
              { label: 'Advisor Net Take-Home', value: `$${ledger.advisorNetTakeHomeUsd.toLocaleString()}`, sub: `Total Rev + Fee: $${ledger.totalAdvisorRevenueUsd.toLocaleString()}`, cls: 'bg-ink/[0.05] border-line-strong', valCls: 'text-ink', subCls: 'text-ink' },
              { label: `Host Agency Fee (${100 - hostSplitPercent}%)`, value: `$${ledger.hostAgencyFeeUsd.toLocaleString()}`, sub: `Gross Trip: $${ledger.grossTripValueUsd.toLocaleString()}`, cls: 'bg-surface border-line', valCls: 'text-ink', subCls: 'text-muted' },
              { label: 'Deposit 25% / Final 75%', value: `$${ledger.depositDueUsd.toLocaleString()} / $${ledger.finalPaymentDueUsd.toLocaleString()}`, sub: '60d prior final balance', cls: 'bg-surface border-line', valCls: 'text-ink text-[15px]', subCls: 'text-muted' },
            ].map((kpi) => (
              <div key={kpi.label} className={`rounded-2xl border p-3 ${kpi.cls}`}>
                <div className="text-[11px] text-muted">{kpi.label}</div>
                <div className={`text-[18px] font-bold font-mono-tabular ${kpi.valCls}`}>{kpi.value}</div>
                <div className={`text-[11px] font-mono-tabular truncate ${kpi.subCls}`}>{kpi.sub}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-surface border border-line overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead className="bg-sunk text-[11px] text-muted border-b border-line">
                <tr>
                  <th className="px-3 py-2">Segment</th><th className="px-3 py-2">Consortium</th><th className="px-3 py-2 text-right">Gross</th>
                  <th className="px-3 py-2 text-right">Comm</th><th className="px-3 py-2 text-right">Advisor Net</th><th className="px-3 py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {ledger.lineItems.map((li) => (
                  <tr key={li.segmentId} className="hover:bg-sunk">
                    <td className="px-3 py-2 font-medium text-ink">{li.segmentTitle}</td>
                    <td className="px-3 py-2 text-ink-soft">{li.consortiumProgram}</td>
                    <td className="px-3 py-2 text-right font-mono-tabular">${li.grossRateUsd.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right font-mono-tabular text-ink">{li.commissionPercent}% (${li.expectedCommissionUsd.toLocaleString()})</td>
                    <td className="px-3 py-2 text-right font-mono-tabular text-ink">${li.advisorNetUsd.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right">
                      <button type="button" onClick={() => toggleCommissionReceived(li.segmentId)}
                        className={`rounded-lg px-2 py-0.5 text-[12px] font-semibold cursor-pointer ${li.status === 'received' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-ink/[0.06] hover:bg-ink/10 text-ink border border-line'}`}>
                        {li.status === 'received' ? 'Received' : 'Mark Received'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
            <section className="lg:col-span-3 rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ink inline-flex items-center gap-1.5"><CreditCard className="h-3.5 w-3.5 text-ink-soft" /> Tier-3 PCI Card Authorization (tok_oasis_auth_*)</span>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-800"><ShieldCheck className="h-3 w-3" /> Zero Raw PAN</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Client" className={CELL_INPUT} />
                <input value={supplierName} onChange={(e) => setSupplierName(e.target.value)} placeholder="Supplier" className={CELL_INPUT} />
                <input type="number" min={1} value={amountInput} onChange={(e) => setAmountInput(e.target.value)} placeholder="Amount $" className={`${CELL_INPUT} font-mono-tabular`} />
                <input maxLength={4} value={last4Hint} onChange={(e) => setLast4Hint(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="Last 4" className={`${CELL_INPUT} font-mono-tabular`} />
              </div>
              <label className="flex items-center gap-2 text-[12px] text-ink cursor-pointer">
                <input type="checkbox" data-testid="pci-tier3-checkbox" checked={tier3Confirmed} onChange={(e) => setTier3Confirmed(e.target.checked)} className="accent-coral" />
                <Lock className="h-3 w-3 text-ink shrink-0" /><span>I confirm client authorization &amp; PCI scope</span>
              </label>
              {authError && <div className="text-[12px] text-rose-800">{authError}</div>}
              <button type="button" data-testid="mint-card-auth-btn" disabled={!tier3Confirmed} onClick={handleMintCardAuth}
                className="btn-primary w-full rounded-xl py-1.5 text-[13px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                Mint tok_oasis_auth_* Request
              </button>
              {cardAuthRequests.length > 0 && (
                <div className="space-y-1 max-h-24 overflow-y-auto oasis-scroll">
                  {cardAuthRequests.map((req) => (
                    <div key={req.authId} className="flex items-center justify-between rounded-lg bg-emerald-50 border border-emerald-300 px-2.5 py-1 text-[12px] font-mono-tabular">
                      <span className="truncate text-emerald-800"><CheckCircle2 className="inline h-3 w-3 mr-1" />{String(req.opaquePaymentToken)}</span>
                      <span className="text-ink-soft shrink-0 ml-2">${req.amountUsd.toLocaleString()} · ••••{req.last4Hint}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-2 rounded-2xl bg-surface border border-line p-3.5 flex flex-col justify-between gap-2.5">
              <div className="space-y-1">
                <div className="font-semibold text-ink">Accounting Exports</div>
                <p className="text-[12px] text-muted leading-relaxed">Export agency commission splits, consortium codes, and retainer fees directly to QuickBooks or Xero.</p>
              </div>
              <div className="space-y-2">
                <button type="button" data-testid="export-qb-csv-btn" onClick={handleExportCsv} className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-ink/[0.06] hover:bg-ink/10 border border-line py-2 text-[13px] font-semibold cursor-pointer"><Download className="h-3.5 w-3.5 text-ink" /> Download QuickBooks CSV</button>
                <button type="button" data-testid="export-xero-json-btn" onClick={handleExportXero} className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-ink/[0.06] hover:bg-ink/10 border border-line py-2 text-[13px] font-semibold cursor-pointer"><Download className="h-3.5 w-3.5 text-sky-800" /> Download Xero JSON</button>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
});
