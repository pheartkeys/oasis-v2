import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Plane, ShieldCheck, Users } from 'lucide-react';
import { buildCoordinatorLogisticsMatrix, exportCoordinatorSplitFolioCsv } from '@oasis/shared';
import { useTripRegistryStore } from '../../../runtime/tripRegistry';
import { useLayer6Store } from '../../../state/useLayer6Store';
import { useSpatialStore } from '../../../state/useSpatialStore';

export const TravelCoordinatorConsole = React.memo(function TravelCoordinatorConsole() {
  const attendeeCount = useLayer6Store((s) => s.coordinatorAttendeeCount);
  const perDiemUsd = useLayer6Store((s) => s.coordinatorPerDiemUsd);
  const setCoordinatorConfig = useLayer6Store((s) => s.setCoordinatorConfig);

  const registryRevision = useTripRegistryStore((s) => s.registryRevision);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);
  const setToast = useSpatialStore((s) => s.setToast);

  const [onlyExceptions, setOnlyExceptions] = useState(false);
  const [lastExportRows, setLastExportRows] = useState<number | null>(null);

  const destination = useMemo(() => {
    void registryRevision;
    return getActiveRuntime().destination || 'Maui, Hawaii';
  }, [getActiveRuntime, registryRevision]);

  const matrix = useMemo(
    () =>
      buildCoordinatorLogisticsMatrix({
        destination,
        attendeeCount,
        perDiemCapUsd: perDiemUsd,
      }),
    [attendeeCount, destination, perDiemUsd],
  );

  const visibleRows = useMemo(
    () =>
      onlyExceptions
        ? matrix.attendees.filter((a) => !a.perDiemCompliant || !a.refundableCorporateFare)
        : matrix.attendees,
    [matrix.attendees, onlyExceptions],
  );

  const handleExportCsv = () => {
    const csv = exportCoordinatorSplitFolioCsv(matrix);
    if (typeof document !== 'undefined' && typeof Blob !== 'undefined' && typeof URL?.createObjectURL === 'function') {
      try {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `oasis-split-folio-${matrix.destination.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
        link.click();
        URL.revokeObjectURL(url);
      } catch {
        // Headless fallback
      }
    }
    setLastExportRows(matrix.attendeeCount);
    setToast(`Exported commission-free Split-Folio CSV (${matrix.attendeeCount} attendees · $${matrix.totalCorporateCostUsd.toLocaleString()})`);
  };

  return (
    <div data-testid="travel-coordinator-console" className="space-y-3.5 text-[13px]">
      {/* Attendee Slider (10-40) & Per-Diem Policy Controls */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-ink text-[14px] flex items-center gap-1.5">
            <Users className="h-4 w-4 text-ink-soft" /> Group Headcount &amp; Per-Diem Policy
          </span>
          <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[11px] font-mono-tabular font-semibold text-emerald-800">
            0% Agency Markup · Net Corporate
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="rounded-xl bg-surface border border-line p-2.5 space-y-1">
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-muted">Attendees (10–40)</span>
              <span className="font-mono-tabular font-bold text-ink">{matrix.attendeeCount} pax</span>
            </div>
            <input
              type="range"
              min={10}
              max={40}
              step={1}
              value={attendeeCount}
              aria-label="Coordinator attendee count"
              onChange={(e) => setCoordinatorConfig(Number(e.target.value), perDiemUsd)}
              className="w-full accent-coral cursor-pointer"
            />
          </label>

          <label className="rounded-xl bg-surface border border-line p-2.5 space-y-1">
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-muted">Daily Per-Diem Cap</span>
              <span className="font-mono-tabular text-ink-soft">USD / day</span>
            </div>
            <input
              type="number"
              min={150}
              max={1200}
              step={5}
              value={perDiemUsd}
              aria-label="Daily per-diem cap USD"
              onChange={(e) => setCoordinatorConfig(attendeeCount, Number(e.target.value) || 150)}
              className="w-full rounded-lg bg-surface border border-line px-2 py-1 font-mono-tabular text-[13px] text-ink outline-none"
            />
          </label>
        </div>

        {/* Arrival Wave & Compliance Summary Badges */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 font-mono-tabular text-[11px]">
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 border border-sky-300 px-2.5 py-0.5 text-sky-800">
            <Plane className="h-3 w-3" /> Wave A 11:00: {matrix.waveCounts['Wave A: 11:00–12:15']}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 border border-sky-300 px-2.5 py-0.5 text-sky-800">
            <Plane className="h-3 w-3" /> Wave B 12:30: {matrix.waveCounts['Wave B: 12:30–13:45']}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-emerald-800">
            <CheckCircle2 className="h-3 w-3" /> {matrix.compliantCount} Compliant
          </span>
          {matrix.exceptionCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-300 px-2.5 py-0.5 text-rose-800">
              <AlertTriangle className="h-3 w-3" /> {matrix.exceptionCount} Over Cap
            </span>
          )}
        </div>
      </section>

      {/* Rooming-List & Policy Compliance Matrix Table */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-ink text-[13px]">
            Rooming &amp; Policy Compliance ({visibleRows.length}/{matrix.attendeeCount})
          </span>
          <button
            type="button"
            onClick={() => setOnlyExceptions((v) => !v)}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border cursor-pointer ${
              onlyExceptions
                ? 'bg-rose-100 border-rose-300 text-rose-800'
                : 'bg-sunk border-line text-ink-soft hover:text-ink'
            }`}
          >
            {onlyExceptions ? 'Showing Exceptions' : 'Filter Exceptions'}
          </button>
        </div>

        <div className="max-h-56 overflow-y-auto oasis-scroll rounded-xl border border-line bg-surface">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead className="sticky top-0 bg-surface text-muted border-b border-line font-mono-tabular text-[11px]">
              <tr>
                <th className="px-2.5 py-1.5">Attendee · CC</th>
                <th className="px-2 py-1.5">Orig · Room</th>
                <th className="px-2 py-1.5 text-right">Per-Diem</th>
                <th className="px-2.5 py-1.5 text-right">Policy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleRows.map((row) => (
                <tr key={row.attendeeId} className="hover:bg-sunk">
                  <td className="px-2.5 py-1.5">
                    <div className="font-semibold text-ink truncate max-w-[130px]">{row.attendeeName}</div>
                    <div className="text-[11px] text-muted font-mono-tabular">{row.costCenter} · {row.department}</div>
                  </td>
                  <td className="px-2 py-1.5 font-mono-tabular text-ink-soft">
                    <div>{row.originIata} · {row.roomAssignment}</div>
                    <div className="text-[11px] text-muted">{row.arrivalWave.slice(0, 6)}</div>
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono-tabular">
                    <div className={row.perDiemCompliant ? 'text-emerald-800 font-semibold' : 'text-rose-800 font-bold'}>
                      ${row.dailyPerDiemUsd}/d
                    </div>
                    <div className="text-[11px] text-muted">${row.totalCorporateCostUsd} tot</div>
                  </td>
                  <td className="px-2.5 py-1.5 text-right">
                    <div className="inline-flex flex-col items-end gap-0.5 font-mono-tabular text-[11px]">
                      <span className={`rounded px-1.5 py-0.5 font-semibold ${row.perDiemCompliant ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                        {row.perDiemCompliant ? 'CAP OK' : 'OVER CAP'}
                      </span>
                      {!row.refundableCorporateFare && (
                        <span className="rounded bg-ink/[0.07] px-1.5 py-0.5 text-ink font-semibold">
                          NON-REF
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Commission-Free Split-Folio CSV Export */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="font-semibold text-ink text-[13px] flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>Total Corporate Spend: ${matrix.totalCorporateCostUsd.toLocaleString()}</span>
          </div>
          <div className="text-[11px] text-muted">
            {lastExportRows ? `Exported ${lastExportRows} cost-center rows (zero commission columns)` : `Origins: ${matrix.origins.join(', ')}`}
          </div>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          data-testid="coordinator-export-csv-btn"
          className="btn-primary inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] cursor-pointer shrink-0"
        >
          <Download className="h-3.5 w-3.5" /> Split-Folio CSV
        </button>
      </section>
    </div>
  );
});
