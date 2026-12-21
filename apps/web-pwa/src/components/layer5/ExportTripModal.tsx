import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Copy, Download, ExternalLink, FileText, Lock, Share2, ShieldCheck, X } from 'lucide-react';
import {
  exportEncryptedOasisArchive, exportPrintableTripBriefHtml, exportReadOnlyWebShareSnapshot,
  exportTripToIcs, parseExportedIcsEvents, restoreEncryptedOasisArchive, type OasisWorkspaceArchivePayload,
} from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useSpatialStore } from '../../state/useSpatialStore';

interface DesktopCommsBridge {
  saveExportArtifact?: (req: { fileName: string; content: string }) => Promise<{ ok?: boolean; filePath?: string }>;
}

async function persistOrDownload(fileName: string, content: string, mimeType: string): Promise<string> {
  const bridge = typeof window !== 'undefined'
    ? (window as unknown as { oasisDesktop?: { comms?: DesktopCommsBridge } }).oasisDesktop?.comms
    : undefined;
  if (bridge?.saveExportArtifact) {
    const res = await bridge.saveExportArtifact({ fileName, content });
    if (res?.ok && res.filePath) return `Saved via Desktop IPC: ${res.filePath}`;
  }
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return `Downloaded ${fileName}`;
}

export const ExportTripModal = React.memo(function ExportTripModal() {
  const open = useLayer5Store((s) => s.exportModalOpen);
  const setExportModalOpen = useLayer5Store((s) => s.setExportModalOpen);
  const getContext = useLayer5Store((s) => s.getContext);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const tripSegments = useSpatialStore((s) => s.tripSegments);
  const items = useSpatialStore((s) => s.items);
  const setToast = useSpatialStore((s) => s.setToast);
  const ctx = useLayer5Store((s) => s.contexts[activeTripId]) ?? getContext(activeTripId);

  const [passphrase, setPassphrase] = useState('oasis-2027-vault');
  const [lastArchive, setLastArchive] = useState<string | null>(null);
  const [restoreStatus, setRestoreStatus] = useState<{ ok: boolean; detail: string } | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);

  const rt = useTripRegistryStore.getState().getActiveRuntime();
  const viewerUserId = useTripRegistryStore.getState().activeUserId;
  const slug = rt.tripId.replace(/[^a-zA-Z0-9_-]/g, '_');

  const allergyCardText = useMemo(() => {
    const found = ctx.commsLogs.find((e) => e.multilingualCard)?.multilingualCard;
    return found ? Object.entries(found.languages).map(([k, v]) => `[${k}] ${v}`).join('\n') : undefined;
  }, [ctx.commsLogs]);

  const icsContent = useMemo(
    () => exportTripToIcs({ tripId: rt.tripId, title: rt.title, timezone: 'Pacific/Honolulu', segments: tripSegments, surprises: ctx.surprises, viewerUserId }),
    [ctx.surprises, rt.title, rt.tripId, tripSegments, viewerUserId],
  );
  const icsEvents = useMemo(() => parseExportedIcsEvents(icsContent), [icsContent]);

  const printableHtml = useMemo(
    () => exportPrintableTripBriefHtml({
      tripId: rt.tripId, title: rt.title, destination: rt.destination, dates: rt.dates,
      segments: tripSegments, items, allergyCardText, surprises: ctx.surprises, viewerUserId,
    }),
    [allergyCardText, ctx.surprises, items, rt.dates, rt.destination, rt.title, rt.tripId, tripSegments, viewerUserId],
  );

  const webSnapshot = useMemo(
    () => exportReadOnlyWebShareSnapshot({
      tripId: rt.tripId, title: rt.title, destination: rt.destination, dates: rt.dates,
      segments: tripSegments, items, activeBranchId: rt.activeBranchId, surprises: ctx.surprises, viewerUserId,
    }),
    [ctx.surprises, items, rt.activeBranchId, rt.dates, rt.destination, rt.title, rt.tripId, tripSegments, viewerUserId],
  );

  if (!open) return null;

  const buildPayload = (): OasisWorkspaceArchivePayload => ({
    schemaVersion: '2.0.0', tripId: rt.tripId, title: rt.title, destination: rt.destination,
    dates: rt.dates, exportedAt: new Date().toISOString(), segments: tripSegments, items: webSnapshot.snapshot.items,
  });

  const handleSave = async (fileName: string, content: string, mime: string) => setToast(await persistOrDownload(fileName, content, mime));

  const handleOpenPreview = () => {
    const url = URL.createObjectURL(new Blob([printableHtml], { type: 'text/html;charset=utf-8' }));
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const handleCopyUri = async () => {
    try {
      await navigator.clipboard?.writeText(webSnapshot.shareUri);
      setCopiedUri(true);
      setToast('Copied oasis://snapshot URI to clipboard');
      setTimeout(() => setCopiedUri(false), 2000);
    } catch { setToast('Clipboard unavailable — use Download .json'); }
  };

  const handleExportEncrypted = async () => {
    try {
      const encrypted = await exportEncryptedOasisArchive(buildPayload(), passphrase);
      setLastArchive(encrypted);
      setRestoreStatus(null);
      await handleSave(`${slug}.oasis`, encrypted, 'application/octet-stream');
    } catch (err) { setRestoreStatus({ ok: false, detail: err instanceof Error ? err.message : 'Encryption failed' }); }
  };

  const handleVerifyRoundTrip = async () => {
    try {
      const archive = lastArchive ?? (await exportEncryptedOasisArchive(buildPayload(), passphrase));
      if (!lastArchive) setLastArchive(archive);
      const restored = await restoreEncryptedOasisArchive(archive, passphrase);
      setRestoreStatus({ ok: true, detail: `Verified lossless decrypt (0 errors): ${restored.tripId} · ${restored.segments.length} segments · v${restored.schemaVersion}` });
    } catch (err) { setRestoreStatus({ ok: false, detail: err instanceof Error ? err.message : 'Round-trip verification failed' }); }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Outbound Trip Artifact Exporter" data-testid="export-trip-modal"
      onClick={() => setExportModalOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4"
    >
      <div data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[880px] max-h-[86vh] flex flex-col overflow-hidden rounded-[22px] bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-[12px] text-white"
      >
        <div className="flex items-center justify-between border-b border-white/12 px-5 py-3.5">
          <span className="font-semibold text-[13.5px] flex items-center gap-2"><Share2 className="h-4 w-4 text-amber-400" /> Outbound Artifact Publishers · {rt.title}</span>
          <button type="button" aria-label="Close export modal" onClick={() => setExportModalOpen(false)} className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"><X className="h-4 w-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="rounded-2xl bg-black/45 border border-white/12 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5"><Calendar className="h-4 w-4 text-amber-400" /> 1. RFC-5545 .ics Calendar Feed</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono-tabular text-[10.5px] text-amber-200">{icsEvents.length} VEVENTs</span>
              </div>
              <pre className="rounded-xl bg-[#090A0F] border border-white/10 p-2.5 text-[10px] font-mono-tabular text-zinc-300 max-h-28 overflow-auto whitespace-pre-wrap">{icsContent.slice(0, 420)}</pre>
            </div>
            <button type="button" onClick={() => void handleSave(`${slug}.ics`, icsContent, 'text/calendar;charset=utf-8')}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F59E0B] hover:bg-amber-400 text-[#090A0F] font-semibold px-3.5 py-1.5 text-[11.5px] cursor-pointer"
            ><Download className="h-3.5 w-3.5" /> Download .ics</button>
          </section>

          <section className="rounded-2xl bg-black/45 border border-white/12 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5"><FileText className="h-4 w-4 text-amber-400" /> 2. Printable Offline HTML/PDF Brief</span>
                <span className="rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">FrontstageSafe</span>
              </div>
              <p className="text-[11px] text-zinc-300">Inline deterministic QR passes, PNRs, local taxi cards, emergency contacts{allergyCardText ? ', and 5-lang allergy card' : ''}. Advisor backstage stripped.</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={handleOpenPreview} className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 px-3 py-1.5 text-[11px] font-semibold cursor-pointer"><ExternalLink className="h-3.5 w-3.5" /> Open Brief</button>
              <button type="button" onClick={() => void handleSave(`${slug}-brief.html`, printableHtml, 'text/html;charset=utf-8')} className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F59E0B] hover:bg-amber-400 text-[#090A0F] font-semibold px-3 py-1.5 text-[11px] cursor-pointer"><Download className="h-3.5 w-3.5" /> Download .html</button>
            </div>
          </section>

          <section className="rounded-2xl bg-black/45 border border-white/12 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5"><Share2 className="h-4 w-4 text-amber-400" /> 3. Zero-Install Web Share Snapshot</span>
                <span className="rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">FrontstageSafe</span>
              </div>
              <div className="rounded-xl bg-[#090A0F] border border-white/10 p-2.5 text-[10px] font-mono-tabular text-sky-200 break-all max-h-24 overflow-auto">{webSnapshot.shareUri.slice(0, 220)}…</div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => void handleCopyUri()} className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 px-3 py-1.5 text-[11px] font-semibold cursor-pointer"><Copy className="h-3.5 w-3.5" /> {copiedUri ? 'Copied URI!' : 'Copy URI'}</button>
              <button type="button" onClick={() => void handleSave(`${slug}-snapshot.json`, JSON.stringify(webSnapshot.snapshot, null, 2), 'application/json')} className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F59E0B] hover:bg-amber-400 text-[#090A0F] font-semibold px-3 py-1.5 text-[11px] cursor-pointer"><Download className="h-3.5 w-3.5" /> Download .json</button>
            </div>
          </section>

          <section className="rounded-2xl bg-black/45 border border-white/12 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5"><Lock className="h-4 w-4 text-amber-400" /> 4. Encrypted .oasis Archive</span>
                <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2 py-0.5 text-[9.5px] font-mono-tabular text-amber-200">PBKDF2-AES-256-GCM</span>
              </div>
              <label className="flex flex-col gap-1"><span className="text-[10.5px] text-zinc-400">Archive Passphrase</span>
                <input type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} className="bg-[#090A0F] rounded-xl px-2.5 py-1.5 border border-white/12 font-mono-tabular text-white" />
              </label>
              {restoreStatus && (
                <div className={`rounded-xl px-2.5 py-1.5 text-[10.5px] flex items-center gap-1.5 border ${restoreStatus.ok ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200' : 'bg-rose-500/15 border-rose-400/40 text-rose-200'}`}>
                  {restoreStatus.ok ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <ShieldCheck className="h-3.5 w-3.5 shrink-0" />}<span>{restoreStatus.detail}</span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => void handleExportEncrypted()} className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F59E0B] hover:bg-amber-400 text-[#090A0F] font-semibold px-3 py-1.5 text-[11px] cursor-pointer"><Download className="h-3.5 w-3.5" /> Export Encrypted .oasis</button>
              <button type="button" onClick={() => void handleVerifyRoundTrip()} className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-semibold px-3 py-1.5 text-[11px] cursor-pointer"><ShieldCheck className="h-3.5 w-3.5" /> Verify Round-Trip Restore</button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
});
