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
    <div data-testid="travel-coordinator-console" className="space-y-3.5 text-[11.5px]">
      {/* Attendee Slider (10-40) & Per-Diem Policy Controls */}
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-white text-[12.5px] flex items-center gap-1.5">
            <Users className="h-4 w-4 text-amber-400" /> Group Headcount &amp; Per-Diem Policy
          </span>
          <span className="rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 text-[10px] font-mono-tabular font-semibold text-emerald-200">
            0% Agency Markup · Net Corporate
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="rounded-xl bg-[#090A0F]/90 border border-white/12 p-2.5 space-y-1">
            <div className="flex items-center justify-between text-[10.5px]">
              <span className="text-zinc-400">Attendees (10–40)</span>
              <span className="font-mono-tabular font-bold text-amber-300">{matrix.attendeeCount} pax</span>
            </div>
            <input
              type="range"
              min={10}
              max={40}
              step={1}
              value={attendeeCount}
              aria-label="Coordinator attendee count"
              onChange={(e) => setCoordinatorConfig(Number(e.target.value), perDiemUsd)}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </label>

          <label className="rounded-xl bg-[#090A0F]/90 border border-white/12 p-2.5 space-y-1">
            <div className="flex items-center justify-between text-[10.5px]">
              <span className="text-zinc-400">Daily Per-Diem Cap</span>
              <span className="font-mono-tabular text-zinc-300">USD / day</span>
            </div>
            <input
              type="number"
              min={150}
              max={1200}
              step={5}
              value={perDiemUsd}
              aria-label="Daily per-diem cap USD"
              onChange={(e) => setCoordinatorConfig(attendeeCount, Number(e.target.value) || 150)}
              className="w-full rounded-lg bg-black/60 border border-white/12 px-2 py-1 font-mono-tabular text-[12px] text-white outline-none"
            />
          </label>
        </div>

        {/* Arrival Wave & Compliance Summary Badges */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 font-mono-tabular text-[10px]">
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 border border-sky-400/35 px-2.5 py-0.5 text-sky-200">
            <Plane className="h-3 w-3" /> Wave A 11:00: {matrix.waveCounts['Wave A: 11:00–12:15']}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 border border-sky-400/35 px-2.5 py-0.5 text-sky-200">
            <Plane className="h-3 w-3" /> Wave B 12:30: {matrix.waveCounts['Wave B: 12:30–13:45']}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 text-emerald-200">
            <CheckCircle2 className="h-3 w-3" /> {matrix.compliantCount} Compliant
          </span>
          {matrix.exceptionCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-400/40 px-2.5 py-0.5 text-rose-200">
              <AlertTriangle className="h-3 w-3" /> {matrix.exceptionCount} Over Cap
            </span>
          )}
        </div>
      </section>

      {/* Rooming-List & Policy Compliance Matrix Table */}
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-white text-[12px]">
            Rooming &amp; Policy Compliance ({visibleRows.length}/{matrix.attendeeCount})
          </span>
          <button
            type="button"
            onClick={() => setOnlyExceptions((v) => !v)}
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold border cursor-pointer ${
              onlyExceptions
                ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                : 'bg-white/[0.06] border-white/12 text-zinc-300 hover:text-white'
            }`}
          >
            {onlyExceptions ? 'Showing Exceptions' : 'Filter Exceptions'}
          </button>
        </div>

        <div className="max-h-56 overflow-y-auto oasis-scroll rounded-xl border border-white/10 bg-[#090A0F]/85">
          <table className="w-full text-left border-collapse text-[10.5px]">
            <thead className="sticky top-0 bg-[#12141C] text-zinc-400 border-b border-white/12 font-mono-tabular text-[9.5px]">
              <tr>
                <th className="px-2.5 py-1.5">Attendee · CC</th>
                <th className="px-2 py-1.5">Orig · Room</th>
                <th className="px-2 py-1.5 text-right">Per-Diem</th>
                <th className="px-2.5 py-1.5 text-right">Policy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {visibleRows.map((row) => (
                <tr key={row.attendeeId} className="hover:bg-white/[0.03]">
                  <td className="px-2.5 py-1.5">
                    <div className="font-semibold text-white truncate max-w-[130px]">{row.attendeeName}</div>
                    <div className="text-[9.5px] text-zinc-400 font-mono-tabular">{row.costCenter} · {row.department}</div>
                  </td>
                  <td className="px-2 py-1.5 font-mono-tabular text-zinc-300">
                    <div>{row.originIata} · {row.roomAssignment}</div>
                    <div className="text-[9.5px] text-zinc-500">{row.arrivalWave.slice(0, 6)}</div>
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono-tabular">
                    <div className={row.perDiemCompliant ? 'text-emerald-300 font-semibold' : 'text-rose-300 font-bold'}>
                      ${row.dailyPerDiemUsd}/d
                    </div>
                    <div className="text-[9.5px] text-zinc-400">${row.totalCorporateCostUsd} tot</div>
                  </td>
                  <td className="px-2.5 py-1.5 text-right">
                    <div className="inline-flex flex-col items-end gap-0.5 font-mono-tabular text-[9px]">
                      <span className={`rounded px-1.5 py-0.5 font-semibold ${row.perDiemCompliant ? 'bg-emerald-500/15 text-emerald-200' : 'bg-rose-500/20 text-rose-200'}`}>
                        {row.perDiemCompliant ? 'CAP OK' : 'OVER CAP'}
                      </span>
                      {!row.refundableCorporateFare && (
                        <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-amber-200 font-semibold">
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
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="font-semibold text-white text-[12px] flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>Total Corporate Spend: ${matrix.totalCorporateCostUsd.toLocaleString()}</span>
          </div>
          <div className="text-[10px] text-zinc-400">
            {lastExportRows ? `Exported ${lastExportRows} cost-center rows (zero commission columns)` : `Origins: ${matrix.origins.join(', ')}`}
          </div>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          data-testid="coordinator-export-csv-btn"
          className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] cursor-pointer shrink-0"
        >
          <Download className="h-3.5 w-3.5" /> Split-Folio CSV
        </button>
      </section>
    </div>
  );
});
