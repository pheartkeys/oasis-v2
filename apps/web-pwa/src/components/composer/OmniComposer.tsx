import React, { useState } from 'react';
import {
  Cpu,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  FREEFALL_MODE_META,
  FREEFALL_MODES,
  PUBLIC_CHANNELS,
  type AgentExecutionMode,
  type ComposerTargetId,
  type CrdtActor,
  type PublicChannelId,
} from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { ChatCardToken } from './ChatCardToken';
import {
  OASIS_CARD_MIME,
  ROOM_PARTICIPANTS,
  toCardTokenPayload,
} from './cardChatBridge';
import { submitOmniComposerInput } from './composerIntentRouter';
import { ingestOmnichannelPayload, OMNICHANNEL_PRESETS } from './omnichannelIntake';

export const OmniComposer = React.memo(function OmniComposer() {
  const activeTarget = useGovernanceUiStore((s) => s.activeComposerTarget);
  const setActiveTarget = useGovernanceUiStore((s) => s.setActiveComposerTarget);
  const agentExecutionMode = useGovernanceUiStore((s) => s.agentExecutionMode);
  const setAgentExecutionMode = useGovernanceUiStore((s) => s.setAgentExecutionMode);
  const threadSheetOpen = useGovernanceUiStore((s) => s.threadSheetOpen);
  const setThreadSheetOpen = useGovernanceUiStore((s) => s.setThreadSheetOpen);
  const setProviderHubOpen = useGovernanceUiStore((s) => s.setProviderHubOpen);
  const stagedCardTokens = useGovernanceUiStore((s) => s.stagedCardTokens);
  const stageCardToken = useGovernanceUiStore((s) => s.stageCardToken);
  const unstageCardToken = useGovernanceUiStore((s) => s.unstageCardToken);
  const guideHighlightedIds = useGovernanceUiStore((s) => s.guideHighlightedIds);
  const guideRationale = useGovernanceUiStore((s) => s.guideRationale);
  const clearGuideHighlights = useGovernanceUiStore((s) => s.clearGuideHighlights);
  const threadRevision = useGovernanceUiStore((s) => s.threadRevision);

  const activeTripId = useTripRegistryStore((s) => s.activeTripId);
  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);
  const rt = useTripRegistryStore((s) => s.getActiveRuntime)();
  const user = useTripRegistryStore((s) => s.getActiveUser)();
  const dryRunGhostDiffs = useLayer9Store((s) => s.dryRunGhostDiffs);
  const clearDryRunDiffs = useLayer9Store((s) => s.clearDryRunDiffs);

  const [input, setInput] = useState('');
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);

  void activeTripId;
  void threadRevision;

  const actor: CrdtActor = {
    peerId: user.id,
    displayName: user.name,
    role: user.role,
    archetype: activeArchetype,
  };

  const messageCount = activeTarget.startsWith('dm:')
    ? rt.multiDoc.readDirectMessages(actor, user.id, activeTarget.slice(3)).length
    : rt.multiDoc.listChannelMessages(
        (PUBLIC_CHANNELS as readonly string[]).includes(activeTarget)
          ? (activeTarget as PublicChannelId)
          : '#trip-general',
      ).length;

  const placeholder =
    activeTarget === 'grid:@oasis'
      ? 'Steer grid ("x axis duration", "step-free"), ask @oasis, or paste shortlist...'
      : activeTarget === 'dm:@oasis'
        ? 'Private 1:1 DM @oasis (e.g. "My comfort cap is $420/nt" — zero public name leak)...'
        : `Message ${activeTarget.startsWith('dm:') ? activeTarget.slice(3) : activeTarget} or tag @oasis / @scout...`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() && stagedCardTokens.length === 0) return;
    const text = input;
    setInput('');
    await submitOmniComposerInput({
      text,
      target: activeTarget,
      stagedTokens: stagedCardTokens,
    });
  };

  const handleDropCard = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(OASIS_CARD_MIME)) return;
    e.preventDefault();
    e.stopPropagation();
    setDropActive(false);
    const raw = e.dataTransfer.getData(OASIS_CARD_MIME);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { itemId?: string; id?: string };
      const id = parsed.itemId ?? parsed.id;
      const item = useSpatialStore.getState().items.find((i) => i.id === id);
      if (item) stageCardToken(toCardTokenPayload(item));
    } catch {
      const item = useSpatialStore.getState().items.find((i) => i.id === raw.trim());
      if (item) stageCardToken(toCardTokenPayload(item));
    }
  };

  const stageFocusedOrTopCard = () => {
    const sp = useSpatialStore.getState();
    const id = sp.focusedItemId ?? sp.compareTrayIds[0];
    const item = (id ? sp.items.find((i) => i.id === id) : undefined) ?? sp.items[0];
    if (item) stageCardToken(toCardTokenPayload(item));
    setPresetsOpen(false);
  };

  return (
    <div
      data-scroll-isolated="true"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(OASIS_CARD_MIME)) {
          e.preventDefault();
          setDropActive(true);
        }
      }}
      onDragLeave={() => setDropActive(false)}
      onDrop={handleDropCard}
      className="fixed bottom-[60px] left-1/2 -translate-x-1/2 z-30 w-[min(95vw,840px)] flex flex-col gap-1.5"
    >
      {/* Active Guide Spotlight Rationale Pill */}
      {guideHighlightedIds.length > 0 && (
        <div className="oasis-glass-subtle self-center rounded-full px-3.5 py-1 flex items-center gap-2 text-[11px] text-amber-200 border border-amber-400/35 max-w-full">
          <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span className="truncate">
            <strong>{guideHighlightedIds.length} spotlighted:</strong> {guideRationale ?? 'Pareto Guide Highlight'}
          </span>
          <button
            type="button"
            onClick={clearGuideHighlights}
            className="rounded-full bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10px] text-zinc-200 cursor-pointer shrink-0"
          >
            Clear
          </button>
        </div>
      )}

      {/* FreeFall Dry-Run Ghost Diff Preview Pill */}
      {agentExecutionMode === 'dry_run' && dryRunGhostDiffs.length > 0 && (
        <div
          data-testid="dryrun-ghost-diff-pill"
          className="oasis-glass-subtle self-center rounded-full px-3.5 py-1 flex items-center gap-2 text-[11px] text-sky-200 border border-sky-400/40 max-w-full"
        >
          <span className="rounded-full bg-sky-400/20 px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-bold text-sky-300 shrink-0">
            DRY RUN ({dryRunGhostDiffs.length})
          </span>
          <span className="truncate">{dryRunGhostDiffs[0].summary}</span>
          <button
            type="button"
            onClick={clearDryRunDiffs}
            className="rounded-full bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10px] text-zinc-200 cursor-pointer shrink-0"
          >
            Clear
          </button>
        </div>
      )}

      {/* Share / Presets Popover */}
      {presetsOpen && (
        <div className="oasis-glass rounded-2xl p-3 space-y-2 text-[11.5px] self-start w-[min(90vw,420px)]">
          <div className="flex items-center justify-between text-zinc-300 font-semibold">
            <span>Omnichannel Tier X Intake &amp; Card Actions</span>
            <button
              type="button"
              onClick={() => setPresetsOpen(false)}
              className="rounded-full bg-white/10 p-1 text-zinc-300 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="space-y-1.5">
            {OMNICHANNEL_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  ingestOmnichannelPayload({
                    sourceKind: preset.sourceKind,
                    rawText: preset.rawText,
                    sourceUrl: preset.sourceUrl,
                    keyframeCaptions: preset.keyframeCaptions,
                    sourceLabel: preset.label,
                  });
                  setPresetsOpen(false);
                  setThreadSheetOpen(true);
                }}
                className="w-full rounded-xl bg-black/50 hover:bg-white/10 border border-white/12 px-3 py-2 flex items-center justify-between text-left cursor-pointer"
              >
                <span className="font-semibold text-white">{preset.label}</span>
                <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2 py-0.5 text-[10px] text-amber-300">
                  {preset.badge}
                </span>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
            <button
              type="button"
              onClick={stageFocusedOrTopCard}
              className="rounded-xl bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-100 cursor-pointer"
            >
              + Stage Focused Card
            </button>
            <button
              type="button"
              onClick={() => {
                setPresetsOpen(false);
                setProviderHubOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-400/15 border border-amber-400/35 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 cursor-pointer"
            >
              <Cpu className="h-3.5 w-3.5" /> BYOS Pool &amp; 6D Hub
            </button>
          </div>
        </div>
      )}

      {/* Main Unified Liquid-Glass Bar */}
      <div
        className={`oasis-glass rounded-2xl px-3 py-2 space-y-2 transition ${
          dropActive ? 'ring-2 ring-amber-400' : ''
        }`}
      >
        {stagedCardTokens.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pb-1 border-b border-white/10">
            {stagedCardTokens.map((tok) => (
              <ChatCardToken key={tok.itemId} token={tok} onUnstage={unstageCardToken} compact />
            ))}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          {/* + Share / Presets */}
          <button
            type="button"
            aria-label="Open Omnichannel Intake Presets"
            onClick={() => setPresetsOpen((v) => !v)}
            className="rounded-xl bg-white/10 hover:bg-white/15 border border-white/12 p-2 text-amber-300 cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" />
          </button>

          {/* Target Chip Selector */}
          <select
            aria-label="Composer Target"
            value={activeTarget}
            onChange={(e) => setActiveTarget(e.target.value as ComposerTargetId)}
            className="rounded-xl bg-[#12141C] border border-white/15 px-2.5 py-1.5 text-[11.5px] font-semibold text-amber-200 outline-none max-w-[175px] shrink-0 cursor-pointer"
          >
            <option value="grid:@oasis">Grid + @oasis</option>
            <optgroup label="Public & Cohort Channels">
              {PUBLIC_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </optgroup>
            <optgroup label="Isolated 1:1 DMs (Pairwise Y.Doc)">
              {ROOM_PARTICIPANTS.filter((p) => p.id !== user.id).map((p) => (
                <option key={p.id} value={`dm:${p.id}`}>
                  1:1 {p.name}
                </option>
              ))}
            </optgroup>
          </select>

          {/* Text Command / Message Input */}
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={placeholder}
            aria-label="OmniComposer command and messaging input"
            className="min-w-[180px] flex-1 bg-transparent px-2 py-1.5 text-[12.5px] text-white placeholder:text-zinc-400 outline-none"
          />

          {/* FreeFall 4-Mode Execution Selector */}
          <select
            data-testid="composer-freefall-mode-select"
            aria-label="FreeFall execution mode"
            value={agentExecutionMode}
            onChange={(e) => setAgentExecutionMode(e.target.value as AgentExecutionMode)}
            title={FREEFALL_MODE_META[agentExecutionMode].description}
            className={`rounded-xl px-2 py-1.5 text-[11px] font-semibold border outline-none cursor-pointer shrink-0 ${
              agentExecutionMode === 'drive'
                ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                : agentExecutionMode === 'guide'
                  ? 'bg-amber-400/20 border-amber-400/50 text-amber-200'
                  : agentExecutionMode === 'background'
                    ? 'bg-sky-500/20 border-sky-400/45 text-sky-200'
                    : 'bg-[#12141C] border-white/15 text-zinc-200'
            }`}
          >
            {FREEFALL_MODES.map((m) => (
              <option key={m} value={m} className="bg-[#12141C] text-white">
                {FREEFALL_MODE_META[m].shortLabel}
              </option>
            ))}
          </select>

          {/* Thread Drawer Toggle */}
          <button
            type="button"
            onClick={() => setThreadSheetOpen(!threadSheetOpen)}
            aria-label="Toggle Thread Drawer"
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold border cursor-pointer shrink-0 ${
              threadSheetOpen
                ? 'bg-amber-400 text-[#090A0F] border-amber-300'
                : 'bg-white/[0.07] border-white/12 text-zinc-200 hover:text-white'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span className="font-mono-tabular">{messageCount}</span>
          </button>

          {/* AI Hub Trigger */}
          <button
            type="button"
            onClick={() => setProviderHubOpen(true)}
            aria-label="Open AI Governance Hub"
            title="Multi-Model Governance & BYOS Pool"
            className="rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/12 p-1.5 text-zinc-200 cursor-pointer shrink-0"
          >
            <Cpu className="h-3.5 w-3.5 text-amber-400" />
          </button>

          {/* Primary Submit */}
          <button
            type="submit"
            aria-label="Send command or message"
            className="oasis-amber-btn inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11.5px] cursor-pointer shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
});
