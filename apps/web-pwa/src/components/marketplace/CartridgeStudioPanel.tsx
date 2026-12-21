import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Code2, Copy, Save, Sliders } from 'lucide-react';
import {
  BUILTIN_PARTNER_CARTRIDGES, cloneCartridgeDraft, simulateCartridgeCohortImpact,
  validatePartnerCartridge, type PartnerCartridgeV2,
} from '@oasis/shared';
import { useLayer10Store } from '../../state/useLayer10Store';

const cloneObj = <T,>(val: T): T => JSON.parse(JSON.stringify(val)) as T;

/** Self-service Enterprise Cartridge Studio with live JSON-Schema validation & cohort impact simulation. */
export const CartridgeStudioPanel = React.memo(function CartridgeStudioPanel() {
  const customCartridges = useLayer10Store((s) => s.customCartridges);
  const saveCustomCartridge = useLayer10Store((s) => s.saveCustomCartridge);
  const allCartridges = useMemo(() => [...BUILTIN_PARTNER_CARTRIDGES, ...customCartridges], [customCartridges]);

  const [selectedId, setSelectedId] = useState<string>(BUILTIN_PARTNER_CARTRIDGES[0].overlayId);
  const [draft, setDraft] = useState<PartnerCartridgeV2>(() => cloneObj(BUILTIN_PARTNER_CARTRIDGES[0]));
  const [tierTarget, setTierTarget] = useState<'first' | 'top'>('first');
  const [showJson, setShowJson] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [cloneSeq, setCloneSeq] = useState(1);

  const validation = useMemo(() => validatePartnerCartridge(draft), [draft]);
  const impact = useMemo(() => simulateCartridgeCohortImpact(draft), [draft]);
  const tierIdx = tierTarget === 'top' ? Math.max(0, draft.tiers.length - 1) : 0;
  const activeTier = draft.tiers[tierIdx] ?? draft.tiers[0];

  const handleSelectCartridge = (overlayId: string) => {
    const found = allCartridges.find((c) => c.overlayId === overlayId);
    if (!found) return;
    setSelectedId(overlayId);
    setDraft(cloneObj(found));
    setFeedback(null);
    if (showJson) setJsonText(JSON.stringify(found, null, 2));
  };

  const handleClone = () => {
    const slug = draft.overlayId.replace(/^partner:/, '').replace(/[^a-z0-9_]/g, '_') || 'custom';
    const nextOverlayId = `partner:${slug}_draft_${cloneSeq}`;
    setCloneSeq((n) => n + 1);
    const cloned = BUILTIN_PARTNER_CARTRIDGES.some((c) => c.overlayId === selectedId)
      ? cloneCartridgeDraft(selectedId, nextOverlayId, `${draft.brandName} Draft`)
      : { ...cloneObj(draft), overlayId: nextOverlayId, brandName: `${draft.brandName} Draft` };
    setDraft(cloned);
    setFeedback({ ok: true, msg: `Cloned isolated draft ${nextOverlayId}` });
    if (showJson) setJsonText(JSON.stringify(cloned, null, 2));
  };

  const patchTier = (patch: Partial<typeof activeTier>) => {
    setDraft((prev) => {
      const next = cloneObj(prev);
      const idx = tierTarget === 'top' ? Math.max(0, next.tiers.length - 1) : 0;
      next.tiers[idx] = { ...next.tiers[idx], ...patch };
      return next;
    });
    setFeedback(null);
  };

  const handleSave = () => {
    const res = saveCustomCartridge(draft);
    if (!res.ok) { setFeedback({ ok: false, msg: res.errors[0] ?? 'Schema validation failed' }); return; }
    setSelectedId(draft.overlayId);
    setFeedback({ ok: true, msg: `Saved ${draft.overlayId} to Cartridge Registry` });
  };

  const handleImportJson = () => {
    try {
      const parsed = JSON.parse(jsonText) as PartnerCartridgeV2;
      setDraft(parsed);
      const res = validatePartnerCartridge(parsed);
      setFeedback(res.valid ? { ok: true, msg: `Imported valid JSON for ${parsed.overlayId}` } : { ok: false, msg: `Imported JSON has ${res.errors.length} schema error(s)` });
    } catch (err) {
      setFeedback({ ok: false, msg: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}` });
    }
  };

  return (
    <section data-testid="cartridge-studio-panel" className="rounded-2xl bg-black/50 border border-amber-400/25 p-3.5 space-y-2.5 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-white text-[12px] flex items-center gap-1.5">
          <Sliders className="h-3.5 w-3.5 text-amber-400" /> Self-Service Cartridge Studio
        </span>
        <span data-testid="studio-schema-status"
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono-tabular text-[9.5px] font-bold ${validation.valid ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200' : 'bg-rose-500/20 border-rose-400/45 text-rose-200'}`}
        >
          {validation.valid ? <><CheckCircle2 className="h-3 w-3" /> VALID · Draft 2020-12</> : <><AlertTriangle className="h-3 w-3" /> INVALID · {validation.errors.length} err</>}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <select data-testid="studio-cartridge-select" value={selectedId} onChange={(e) => handleSelectCartridge(e.target.value)}
          className="flex-1 min-w-[160px] rounded-lg bg-[#090A0F] border border-white/15 px-2 py-1 text-white outline-none"
        >
          {allCartridges.map((c) => <option key={c.overlayId} value={c.overlayId}>{c.brandName} ({c.overlayId})</option>)}
        </select>
        <button type="button" data-testid="studio-clone-btn" onClick={handleClone}
          className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 px-2.5 py-1 text-[10.5px] font-semibold text-white cursor-pointer"
        ><Copy className="h-3 w-3 text-amber-300" /> Clone Draft</button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="flex flex-col gap-0.5">
          <span className="text-[10px] text-zinc-400">overlayId (^partner:[a-z0-9_]+$)</span>
          <input data-testid="studio-overlay-id-input" type="text" value={draft.overlayId ?? ''}
            onChange={(e) => setDraft((prev) => ({ ...cloneObj(prev), overlayId: e.target.value }))}
            className="rounded-lg bg-[#090A0F] border border-white/15 px-2 py-1 font-mono-tabular text-white outline-none" />
        </label>
        <label className="flex flex-col gap-0.5">
          <span className="text-[10px] text-zinc-400">Brand Name</span>
          <input type="text" value={draft.brandName ?? ''}
            onChange={(e) => setDraft((prev) => ({ ...cloneObj(prev), brandName: e.target.value }))}
            className="rounded-lg bg-[#090A0F] border border-white/15 px-2 py-1 text-white outline-none" />
        </label>
      </div>

      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span className="text-zinc-400">Tuning Tier: <span className="text-amber-200 font-semibold">{activeTier?.tierId}</span></span>
        <div className="flex gap-1">
          {([['first', 'Tier 0'], ['top', 'Top Tier']] as const).map(([key, label]) => (
            <button key={key} type="button" onClick={() => setTierTarget(key)}
              className={`rounded-full px-2 py-0.5 border cursor-pointer ${tierTarget === key ? 'bg-amber-400 text-[#090A0F] border-amber-300 font-semibold' : 'bg-white/[0.05] text-zinc-300 border-white/12'}`}
            >{label}</button>
          ))}
        </div>
      </div>

      {activeTier && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono-tabular text-[10px]">
          <label className="rounded-lg bg-[#090A0F]/85 border border-white/10 p-2 space-y-1">
            <div className="flex justify-between text-zinc-300"><span>minAnnualPoints</span><span className="text-amber-200">{activeTier.minAnnualPoints.toLocaleString()}</span></div>
            <input type="range" min={0} max={40000} step={500} value={activeTier.minAnnualPoints}
              onChange={(e) => patchTier({ minAnnualPoints: Number(e.target.value) })} className="w-full accent-amber-400" />
          </label>
          <label className="rounded-lg bg-[#090A0F]/85 border border-white/10 p-2 space-y-1">
            <div className="flex justify-between text-zinc-300"><span>lastMinuteDiscount %</span><span className="text-emerald-200">{activeTier.lastMinuteDiscountPercent}%</span></div>
            <input type="range" min={0} max={60} step={1} value={activeTier.lastMinuteDiscountPercent}
              onChange={(e) => patchTier({ lastMinuteDiscountPercent: Number(e.target.value) })} className="w-full accent-emerald-400" />
          </label>
          <label className="rounded-lg bg-[#090A0F]/85 border border-white/10 p-2 space-y-1">
            <div className="flex justify-between text-zinc-300"><span>bankingDeadlineDays</span><span className="text-sky-200">{activeTier.bankingDeadlineDaysBeforeUseYearEnd}d</span></div>
            <input type="range" min={0} max={180} step={5} value={activeTier.bankingDeadlineDaysBeforeUseYearEnd}
              onChange={(e) => patchTier({ bankingDeadlineDaysBeforeUseYearEnd: Number(e.target.value) })} className="w-full accent-sky-400" />
          </label>
          <label className="rounded-lg bg-[#090A0F]/85 border border-white/10 p-2 space-y-1">
            <div className="flex justify-between text-zinc-300"><span>churnWindowDays</span><span className="text-purple-200">{draft.watcherTriggers.cancellationChurnWindowDays}d</span></div>
            <input type="range" min={1} max={120} step={1} value={draft.watcherTriggers.cancellationChurnWindowDays}
              onChange={(e) => setDraft((prev) => { const n = cloneObj(prev); n.watcherTriggers.cancellationChurnWindowDays = Number(e.target.value); return n; })}
              className="w-full accent-purple-400" />
          </label>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 font-mono-tabular text-[10px]">
        <div className="rounded-lg bg-white/[0.04] border border-white/10 p-1.5"><div className="text-zinc-400">Retention Lift</div><div className="font-bold text-emerald-300">+{impact.projectedRetentionLiftPct}%</div></div>
        <div className="rounded-lg bg-white/[0.04] border border-white/10 p-1.5"><div className="text-zinc-400">Utilization</div><div className="font-bold text-amber-200">{impact.pointUtilizationPct}%</div></div>
        <div className="rounded-lg bg-white/[0.04] border border-white/10 p-1.5"><div className="text-zinc-400">Churn Fill</div><div className="font-bold text-sky-200">{impact.churnFillCaptureRatePct}%</div></div>
        <div className="rounded-lg bg-white/[0.04] border border-white/10 p-1.5"><div className="text-zinc-400">Saved Breakage</div><div className="font-bold text-white">${Math.round(impact.savedBreakageUsd).toLocaleString()}</div></div>
      </div>

      {!validation.valid && (
        <div className="rounded-lg bg-rose-500/15 border border-rose-400/40 p-2 text-[10px] text-rose-200 space-y-0.5">
          {validation.errors.slice(0, 4).map((err) => <div key={err}>• {err}</div>)}
        </div>
      )}
      {feedback && <div className={`text-[10.5px] font-medium ${feedback.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{feedback.msg}</div>}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" data-testid="studio-save-btn" disabled={!validation.valid} onClick={handleSave}
          className="oasis-amber-btn flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-[11px] font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        ><Save className="h-3.5 w-3.5" /> Save Custom Cartridge</button>
        <button type="button" onClick={() => { if (!showJson) setJsonText(JSON.stringify(draft, null, 2)); setShowJson((v) => !v); setFeedback(null); }}
          className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-3 py-1.5 text-[10.5px] font-semibold text-zinc-200 cursor-pointer"
        ><Code2 className="h-3.5 w-3.5 text-sky-300" /> {showJson ? 'Hide JSON' : 'Export / Import JSON'}</button>
      </div>

      {showJson && (
        <div className="space-y-1.5">
          <textarea data-testid="studio-export-json" rows={7} value={jsonText} onChange={(e) => setJsonText(e.target.value)}
            className="w-full rounded-lg bg-[#090A0F] border border-white/15 p-2 font-mono-tabular text-[9.5px] text-zinc-200 outline-none" />
          <button type="button" onClick={handleImportJson}
            className="rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 px-2.5 py-1 text-[10px] font-semibold text-sky-200 cursor-pointer"
          >Apply Imported JSON</button>
        </div>
      )}
    </section>
  );
});
