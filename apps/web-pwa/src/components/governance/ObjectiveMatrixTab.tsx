import React, { useState } from 'react';
import { Compass, Sparkles, Zap } from 'lucide-react';
import {
  ALL_USER_ARCHETYPES,
  type AgentExecutionMode,
  type GovernanceObjective,
  type GovernanceTargetSurface,
  type GovernanceTaskKind,
  type UserArchetypeId,
} from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';

const TASKS: readonly GovernanceTaskKind[] = [
  'reflex_command',
  'untrusted_extract',
  'spatial_steer',
  'card_explain',
  'arbitrage_synthesis',
  'group_mediation',
  'scenario_compare',
  'disruption_audible',
  'compound_intake_dag',
];

const SURFACES: readonly GovernanceTargetSurface[] = [
  'spatial_hud',
  'public_thread',
  'pairwise_dm',
  'card_workbench',
  'advisor_backstage',
  'mission_control',
];

const OBJECTIVES: readonly GovernanceObjective[] = [
  'min_latency',
  'balanced',
  'max_reasoning',
  'quota_conservation',
];

const TIER_NAMES: Record<string, string> = { 'Tier 0': 'Instant', 'Tier X': 'Reader', 'Tier Y': 'Fast', 'Tier Z': 'Strongest' };

/** The routing engine speaks in its own shorthand. People read these words instead. */
export const plainWords = (text: string): string =>
  text
    .replace(/Tier [0XYZ]\b/g, (tier) => `${TIER_NAMES[tier]} model`)
    .replace(/\bTier 3\b/g, 'your OK')
    .replace(/\bLOD ?(\d[AB]?\+?)/g, 'zoom $1')
    .replace(/\bDAG\b/g, 'plan')
    .replace(/\s—\s/g, ', ');

/** "compound_intake_dag" reads as "compound intake". */
export const plainId = (id: string): string => id.replace(/_dag$/, '').replace(/_/g, ' ');

export const ObjectiveMatrixTab = React.memo(function ObjectiveMatrixTab() {
  const engine = useGovernanceUiStore((s) => s.engine);
  const agentExecutionMode = useGovernanceUiStore((s) => s.agentExecutionMode);
  const setAgentExecutionMode = useGovernanceUiStore((s) => s.setAgentExecutionMode);

  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);
  const rt = useTripRegistryStore((s) => s.getActiveRuntime)();

  const [task, setTask] = useState<GovernanceTaskKind>('spatial_steer');
  const [targetSurface, setTargetSurface] = useState<GovernanceTargetSurface>('spatial_hud');
  const [objective, setObjective] = useState<GovernanceObjective>('balanced');
  const [userArchetype, setUserArchetype] = useState<UserArchetypeId>(activeArchetype);
  const [coupledConstraints, setCoupledConstraints] = useState<number>(2);
  const [savingsUsd, setSavingsUsd] = useState<number>(480);
  const [rawPii, setRawPii] = useState<boolean>(false);

  const selection = engine.select({
    tripId: rt.tripId,
    task,
    targetSurface,
    objective,
    userArchetype,
    tripContext: {
      velocityMode: rt.tripDna.velocityMode,
      coupledConstraintCount: coupledConstraints,
      activeTraitCount: rt.tripDna.activeTraits.length,
      containsRawEnclavePii: rawPii,
    },
    opportunityValue: { estimatedSavingsUsd: savingsUsd },
    tripDna: { ...rt.tripDna, userArchetype },
    userInput: 'Trying out the priorities',
  });

  return (
    <div className="space-y-4 text-[13px]">
      {/* Guide Mode vs Drive Mode Switcher */}
      <div className="rounded-xl bg-surface border border-line p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[13px] font-bold text-ink flex items-center gap-1.5">
            <Compass className="h-4 w-4 text-ink-soft" />
            Should Oasis point, or act?
          </div>
          <div className="text-[12px] text-muted mt-0.5">
            In Guide mode Oasis only highlights what it would change. In Drive mode it makes the change. Paying, booking and cancelling always need your OK in both.
          </div>
        </div>
        <div className="inline-flex rounded-full bg-sunk p-0.5 border border-line">
          {(['guide', 'drive'] as readonly AgentExecutionMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setAgentExecutionMode(m)}
              className={`rounded-full px-3 py-1 text-[12px] font-semibold capitalize cursor-pointer ${
                agentExecutionMode === m ? 'bg-on text-on-ink' : 'text-ink-soft hover:text-ink'
              }`}
            >
              {m} Mode
            </button>
          ))}
        </div>
      </div>

      {/* The six things routing looks at */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <label className="rounded-xl bg-surface border border-line p-2.5 flex flex-col gap-1">
          <span className="text-[11px] text-muted">1. Kind of request</span>
          <select
            value={task}
            onChange={(e) => setTask(e.target.value as GovernanceTaskKind)}
            className="bg-surface rounded-lg border border-line px-2 py-1 text-[13px] text-ink outline-none"
          >
            {TASKS.map((t) => (
              <option key={t} value={t}>
                {plainId(t)}
              </option>
            ))}
          </select>
        </label>

        <label className="rounded-xl bg-surface border border-line p-2.5 flex flex-col gap-1">
          <span className="text-[11px] text-muted">2. Where the answer shows</span>
          <select
            value={targetSurface}
            onChange={(e) => setTargetSurface(e.target.value as GovernanceTargetSurface)}
            className="bg-surface rounded-lg border border-line px-2 py-1 text-[13px] text-ink outline-none"
          >
            {SURFACES.map((s) => (
              <option key={s} value={s}>
                {plainId(s)}
              </option>
            ))}
          </select>
        </label>

        <label className="rounded-xl bg-surface border border-line p-2.5 flex flex-col gap-1">
          <span className="text-[11px] text-muted">3. What to favour</span>
          <select
            value={objective}
            onChange={(e) => setObjective(e.target.value as GovernanceObjective)}
            className="bg-surface rounded-lg border border-line px-2 py-1 text-[13px] text-ink outline-none"
          >
            {OBJECTIVES.map((o) => (
              <option key={o} value={o}>
                {plainId(o)}
              </option>
            ))}
          </select>
        </label>

        <label className="rounded-xl bg-surface border border-line p-2.5 flex flex-col gap-1">
          <span className="text-[11px] text-muted">4. Kind of traveller</span>
          <select
            value={userArchetype}
            onChange={(e) => setUserArchetype(e.target.value as UserArchetypeId)}
            className="bg-surface rounded-lg border border-line px-2 py-1 text-[13px] text-ink outline-none"
          >
            {ALL_USER_ARCHETYPES.map((a) => (
              <option key={a} value={a}>
                {plainId(a)}
              </option>
            ))}
          </select>
        </label>

        <label className="rounded-xl bg-surface border border-line p-2.5 flex flex-col gap-1">
          <div className="flex justify-between text-[11px] text-muted">
            <span>5. Things that depend on each other</span>
            <span className="font-mono-tabular text-ink">{coupledConstraints}</span>
          </div>
          <input
            type="range"
            min={0}
            max={6}
            step={1}
            value={coupledConstraints}
            onChange={(e) => setCoupledConstraints(Number(e.target.value))}
            className="accent-coral"
          />
          <span className="text-[11px] text-muted">From a score of 4.5, the strongest model takes over</span>
        </label>

        <label className="rounded-xl bg-surface border border-line p-2.5 flex flex-col gap-1">
          <div className="flex justify-between text-[11px] text-muted">
            <span>6. Money at stake</span>
            <span className="font-mono-tabular text-emerald-800">${savingsUsd}</span>
          </div>
          <input
            type="range"
            min={0}
            max={1200}
            step={50}
            value={savingsUsd}
            onChange={(e) => setSavingsUsd(Number(e.target.value))}
            className="accent-coral"
          />
          <label className="inline-flex items-center gap-1.5 text-[12px] text-ink-soft cursor-pointer">
            <input
              type="checkbox"
              checked={rawPii}
              onChange={(e) => setRawPii(e.target.checked)}
              className="accent-coral"
            />
            Has private details (keep it on this Mac)
          </label>
        </label>
      </div>

      {/* What routing picked */}
      <div className="rounded-xl bg-ink/[0.05] border border-line-strong p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-on px-2.5 py-0.5 text-[12px] font-bold text-on-ink">
              {TIER_NAMES[selection.tierLabel] ?? selection.tierLabel}
            </span>
            <span className="font-mono-tabular text-[14px] font-bold text-ink">
              {selection.selectedModelId}
            </span>
            <span className="rounded-md bg-ink/[0.06] px-2 py-0.5 text-[12px] font-mono-tabular text-ink">
              {selection.provider}
            </span>
            {selection.promotedToFrontier && (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 border border-violet-300 px-2 py-0.5 text-[12px] font-semibold text-violet-800">
                <Sparkles className="h-3 w-3" /> Moved up to the strongest model
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 font-mono-tabular text-[12px]">
            <span className="text-ink">Score: {selection.combinatorialCoupling}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-emerald-800">
              <Zap className="h-3 w-3" /> {selection.routingDurationMs} ms
            </span>
          </div>
        </div>
        <p className="text-[13px] text-ink">{plainWords(selection.reason)}</p>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 pt-1 font-mono-tabular text-[11px]">
          {Object.entries(selection.dimensionScores).map(([dim, score]) => (
            <div key={dim} className="rounded-lg bg-surface border border-line px-2 py-1">
              <div className="text-muted truncate">{dim}</div>
              <div className="text-ink font-semibold">{score.toFixed(2)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});
