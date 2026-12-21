import React, { useState } from 'react';
import { Cpu, GitFork, Layers, Play } from 'lucide-react';
import type { GovernanceRequest, GovernanceTier } from '@oasis/shared';
import { WEB_SKILL_FILE_COUNT } from '../../ai/webSkillLoader';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';

const TIERS: readonly GovernanceTier[] = [
  'reflex_zero',
  'gem2_jev_extract',
  'small_fast',
  'frontier_reasoning',
];

export const GovernanceDagTab = React.memo(function GovernanceDagTab() {
  const engine = useGovernanceUiStore((s) => s.engine);
  const recentDagTraces = useGovernanceUiStore((s) => s.recentDagTraces);
  const recordDagTrace = useGovernanceUiStore((s) => s.recordDagTrace);

  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);
  const rt = useTripRegistryStore((s) => s.getActiveRuntime)();
  const [running, setRunning] = useState(false);

  const baseReq: GovernanceRequest = {
    tripId: rt.tripId,
    task: 'compound_intake_dag',
    targetSurface: 'spatial_hud',
    objective: 'balanced',
    userArchetype: activeArchetype,
    tripContext: {
      velocityMode: rt.tripDna.velocityMode,
      coupledConstraintCount: 4,
      activeTraitCount: rt.tripDna.activeTraits.length,
    },
    opportunityValue: { estimatedSavingsUsd: 620 },
    tripDna: rt.tripDna,
    activeBot: '@oasis',
    userInput: [
      '1. Maui Ocean Club Lock-Off — Maui $640/nt, 320 Mbps, 36 inch step-free doorway',
      '2. Wailea Grand Hotel — Wailea, Maui $820/nt, resort fee $55',
      '3. Paia Reef Catamaran — Paia, Maui $165/pp',
    ].join('\n'),
  };

  const tierSlices = TIERS.map((tier) => engine.configure(baseReq, tier));

  const runDemoDag = async () => {
    setRunning(true);
    try {
      const trace = await engine.execute(baseReq);
      recordDagTrace(trace);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4 text-[12px]">
      {/* Stage 2 Tier-Sliced Skill Assembler Stats */}
      <div className="rounded-xl bg-black/50 border border-white/12 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11.5px] font-bold text-white flex items-center gap-1.5">
            <Layers className="h-4 w-4 text-amber-400" />
            Stage 2 Tier-Sliced V2 Skill Assembler ({WEB_SKILL_FILE_COUNT}/19 Raw Skill Files Bundled)
          </div>
          <button
            type="button"
            disabled={running}
            onClick={() => void runDemoDag()}
            className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11.5px] cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? 'Running DAG...' : 'Run 4-Node Demo DAG'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-tabular">
          {tierSlices.map((cfg) => (
            <div key={cfg.tier} className="rounded-xl bg-black/55 border border-white/10 p-2.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold text-amber-300">{cfg.sliceMode}</span>
                <span className="text-[10px] text-zinc-400">{cfg.loadedFiles.length} files</span>
              </div>
              <div className="text-[14px] font-bold text-white">
                {cfg.estimatedTokens.toLocaleString()} tok
              </div>
              <div className="text-[10px] text-zinc-400">
                {cfg.tier === 'small_fast'
                  ? 'Tier Y <= 1,200 tok budget'
                  : cfg.tier === 'gem2_jev_extract'
                    ? 'Tools: FORBIDDEN (0)'
                    : cfg.tier === 'reflex_zero'
                      ? '0 LLM tokens'
                      : `Effort: ${cfg.thinkingEffort}`}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Stage 1-4 Delegation Trace Viewer */}
      <div className="space-y-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
          <GitFork className="h-3.5 w-3.5 text-amber-400" />
          Live Stage 1–4 Select → Configure → Allocate → Delegate Traces ({recentDagTraces.length})
        </div>

        {recentDagTraces.length === 0 ? (
          <div className="rounded-xl bg-black/45 border border-white/10 p-4 text-zinc-400 text-center">
            Click <strong>Run 4-Node Demo DAG</strong> or submit a prompt in <code>OmniComposer</code> to inspect live Stage 1–4 traces.
          </div>
        ) : (
          recentDagTraces.map((tr) => (
            <div key={tr.traceId} className="rounded-xl bg-black/50 border border-white/12 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10.5px] font-bold text-[#090A0F]">
                    {tr.stage1.tierLabel}
                  </span>
                  <span className="font-mono-tabular font-semibold text-white">{tr.stage3.modelId}</span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-mono-tabular text-zinc-300">
                    {tr.pattern}
                  </span>
                </div>
                <span className="font-mono-tabular text-[11px] text-emerald-300">
                  {tr.stage2.estimatedTokens} tok · {tr.totalDurationMs} ms · {tr.stage3.accountLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {tr.nodes.map((node) => (
                  <div
                    key={node.nodeId}
                    className="rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-zinc-100">
                        <Cpu className="h-3 w-3 text-amber-400 shrink-0" />
                        <span className="truncate">{node.label}</span>
                      </div>
                      <div className="text-[10.5px] text-zinc-400 truncate">{node.summary}</div>
                    </div>
                    <span className="rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-mono-tabular text-amber-200 shrink-0">
                      {node.tier} · {node.modelId}
                    </span>
                  </div>
                ))}
              </div>
              <div className="text-[11px] text-zinc-300 border-t border-white/8 pt-1.5">{tr.replyText}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
});
