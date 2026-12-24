import React, { useState } from 'react';
import { Cpu, GitFork, Layers, Play } from 'lucide-react';
import type { GovernanceRequest, GovernanceTier } from '@oasis/shared';
import { WEB_SKILL_FILE_COUNT } from '../../ai/webSkillLoader';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { plainId, plainWords } from './ObjectiveMatrixTab';

const TIERS: readonly GovernanceTier[] = [
  'reflex_zero',
  'gem2_jev_extract',
  'small_fast',
  'frontier_reasoning',
];

const GUIDE_NAMES: Record<string, string> = {
  none: 'No guide',
  schema_only: 'Format only',
  compact_hud: 'Short guide',
  full_skill_and_traits: 'Full guide',
};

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
    <div className="space-y-4 text-[13px]">
      {/* How much guidance each kind of model reads */}
      <div className="rounded-xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[13px] font-bold text-ink flex items-center gap-1.5">
            <Layers className="h-4 w-4 text-ink-soft" />
            How much guidance each kind of model reads ({WEB_SKILL_FILE_COUNT} guide files loaded)
          </div>
          <button
            type="button"
            disabled={running}
            onClick={() => void runDemoDag()}
            className="btn-primary inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? 'Running…' : 'Run a sample request'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-tabular">
          {tierSlices.map((cfg) => (
            <div key={cfg.tier} className="rounded-xl bg-surface border border-line p-2.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-bold text-ink">{GUIDE_NAMES[cfg.sliceMode] ?? cfg.sliceMode}</span>
                <span className="text-[11px] text-muted">{cfg.loadedFiles.length} files</span>
              </div>
              <div className="text-[15px] font-bold text-ink">
                {cfg.estimatedTokens.toLocaleString()} tokens
              </div>
              <div className="text-[11px] text-ink">
                {cfg.tier === 'small_fast'
                  ? 'Fast model: up to 1,200 tokens'
                  : cfg.tier === 'gem2_jev_extract'
                    ? 'Reads only, no tools'
                    : cfg.tier === 'reflex_zero'
                      ? 'No model needed'
                      : `Effort: ${cfg.thinkingEffort}`}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent requests, step by step */}
      <div className="space-y-2.5">
        <div className="text-[12px] font-semibold text-muted flex items-center gap-1.5">
          <GitFork className="h-3.5 w-3.5 text-ink-soft" />
          Recent requests, step by step ({recentDagTraces.length})
        </div>

        {recentDagTraces.length === 0 ? (
          <div className="rounded-xl bg-surface border border-line p-4 text-muted text-center">
            Choose <strong>Run a sample request</strong>, or send Oasis a message, to see its steps here.
          </div>
        ) : (
          recentDagTraces.map((tr) => (
            <div key={tr.traceId} className="rounded-xl bg-surface border border-line p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-on px-2 py-0.5 text-[12px] font-bold text-on-ink">
                    {tr.stage1.tierLabel}
                  </span>
                  <span className="font-mono-tabular font-semibold text-ink">{tr.answeredBy?.modelId ?? 'Built-in answer'}</span>
                  <span className="rounded bg-ink/[0.06] px-1.5 py-0.5 text-[11px] font-mono-tabular text-ink-soft">
                    {plainId(tr.pattern)}
                  </span>
                </div>
                <span className="font-mono-tabular text-[12px] text-emerald-800">
                  {tr.stage2.estimatedTokens} tokens · {tr.totalDurationMs} ms · {tr.stage3.accountLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {tr.nodes.map((node) => (
                  <div
                    key={node.nodeId}
                    className="rounded-lg bg-sunk border border-line px-2.5 py-1.5 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 text-[12px] font-semibold text-ink">
                        <Cpu className="h-3 w-3 text-ink-soft shrink-0" />
                        <span className="truncate">{plainWords(node.label)}</span>
                      </div>
                      <div className="text-[12px] text-muted truncate">{plainWords(node.summary)}</div>
                    </div>
                    <span className="rounded bg-surface px-1.5 py-0.5 text-[11px] font-mono-tabular text-ink shrink-0">
                      {node.tier}
                    </span>
                  </div>
                ))}
              </div>
              <div className="text-[12px] text-ink-soft border-t border-line pt-1.5">{plainWords(tr.replyText)}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
});
