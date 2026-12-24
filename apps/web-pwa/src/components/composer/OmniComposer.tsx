import React, { useState } from 'react';
import { ArrowUp, AudioLines, Cpu, ImagePlus, Link2, MessageSquare, Plus, Sparkles, X } from 'lucide-react';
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
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { stopSpeaking } from '../../flight/speech';
import { useReplyStore } from '../../flight/useReplyStore';
import { closeHudMenu, HudMenu, PANEL_HEADING } from '../hud/HudMenu';
import { ChatCardToken } from './ChatCardToken';
import {
  OASIS_CARD_MIME,
  ROOM_PARTICIPANTS,
  toCardTokenPayload,
} from './cardChatBridge';
import { submitOmniComposerInput } from './composerIntentRouter';
import { ingestOmnichannelPayload, OMNICHANNEL_PRESETS } from './omnichannelIntake';
import { ReplyPill } from './ReplyPill';

const PICKER = 'h-7 w-full rounded-full border border-line-strong bg-surface px-3 text-[13px] text-ink cursor-pointer';
const ROW = 'flex min-h-8 pointer-coarse:min-h-10 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[13px] hover:bg-white/15 cursor-pointer';
const PILL = 'smoke flex max-w-full items-center gap-2 self-center rounded-full py-0.5 pl-3 pr-0.5 text-[12px]';

const targetName = (target: ComposerTargetId) =>
  target.startsWith('dm:') ? ROOM_PARTICIPANTS.find((p) => `dm:${p.id}` === target)?.name ?? target.slice(3) : target;

/** Ask Oasis or message the group. Everything beyond typing and talking is behind the + button. */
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

  const replying = useReplyStore((s) => s.status !== 'idle');
  const voiceOpen = useLayer5Store((s) => s.voiceBarOpen);
  const setVoiceBarOpen = useLayer5Store((s) => s.setVoiceBarOpen);
  // An open card keeps the message box in reach, and questions are about that card.
  const openCard = useSpatialStore((s) => (s.focusedLod === 3 ? s.items.find((i) => i.id === s.focusedItemId) : undefined));

  const activeTripId = useTripRegistryStore((s) => s.activeTripId);
  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);
  const rt = useTripRegistryStore((s) => s.getActiveRuntime)();
  const user = useTripRegistryStore((s) => s.getActiveUser)();
  const dryRunGhostDiffs = useLayer9Store((s) => s.dryRunGhostDiffs);
  const clearDryRunDiffs = useLayer9Store((s) => s.clearDryRunDiffs);

  const [input, setInput] = useState('');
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

  const toOasis = activeTarget === 'grid:@oasis';
  const placeholder = !toOasis
    ? activeTarget === 'dm:@oasis' ? 'Just between us: my limit is $420 a night' : 'Write a message'
    : openCard ? `Ask about ${openCard.title}` : 'Ask Oasis anything';
  const canSend = input.trim() !== '' || stagedCardTokens.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    const text = input;
    setInput('');
    await submitOmniComposerInput({ text, target: activeTarget, stagedTokens: stagedCardTokens });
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
      style={openCard && ({ '--dock': '0rem' } as React.CSSProperties)}
      className={`dock-center fixed bottom-(--hud-bottom) flex w-[min(calc(100vw-var(--dock)-1rem),560px)] flex-col gap-1.5 ${openCard ? 'z-30 lg:bottom-5 lg:z-[45]' : 'z-30'}`}
    >
      {/* The voice bar shows the answer itself while it is open. */}
      {!voiceOpen && <ReplyPill className="smoke self-center rounded-[18px] py-1 pl-3.5 pr-1.5 max-sm:w-full" />}

      {guideHighlightedIds.length > 0 && (guideRationale !== null || !replying) && (
        <div className={PILL}>
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            <strong>{guideHighlightedIds.length} suggested:</strong> {guideRationale ?? 'Good fits for this trip'}
          </span>
          <button type="button" onClick={clearGuideHighlights} className="btn-glass shrink-0 px-2.5 py-0.5 cursor-pointer">
            Clear
          </button>
        </div>
      )}

      {agentExecutionMode === 'dry_run' && dryRunGhostDiffs.length > 0 && (
        <div data-testid="dryrun-ghost-diff-pill" className={PILL}>
          <strong className="shrink-0">Preview ({dryRunGhostDiffs.length})</strong>
          <span className="truncate">{dryRunGhostDiffs[0].summary}</span>
          <button type="button" onClick={clearDryRunDiffs} className="btn-glass shrink-0 px-2.5 py-0.5 cursor-pointer">
            Clear
          </button>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className={`smoke rounded-[21px] p-1 ${dropActive ? 'ring-2 ring-coral' : ''}`}
      >
        {stagedCardTokens.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 px-1.5 pb-2 pt-1">
            {stagedCardTokens.map((tok) => (
              <ChatCardToken key={tok.itemId} token={tok} onUnstage={unstageCardToken} compact />
            ))}
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <HudMenu
            id="composer-menu"
            label="Add something, or choose who this goes to"
            testId="composer-plus-btn"
            triggerTitle="Add, message someone, options"
            className="composer-menu smoke w-[min(calc(100vw-1rem),330px)]"
            triggerClassName="btn-glass flex h-8 w-8 shrink-0 items-center justify-center cursor-pointer"
            trigger={<><Plus className="h-4 w-4" /><span className="sr-only">Add and options</span></>}
          >
            <div className="space-y-3">
              <section>
                <h2 className={PANEL_HEADING}>Add something you found</h2>
                {OMNICHANNEL_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={(e) => {
                      closeHudMenu(e);
                      ingestOmnichannelPayload({
                        sourceKind: preset.sourceKind,
                        rawText: preset.rawText,
                        sourceUrl: preset.sourceUrl,
                        keyframeCaptions: preset.keyframeCaptions,
                        sourceLabel: preset.label,
                      });
                      setThreadSheetOpen(true);
                    }}
                    className={ROW}
                  >
                    <Link2 className="h-4 w-4 shrink-0" />
                    <span className="min-w-0 leading-snug">{preset.label}</span>
                  </button>
                ))}
                <button type="button" onClick={(e) => { closeHudMenu(e); stageFocusedOrTopCard(); }} className={ROW}>
                  <ImagePlus className="h-4 w-4 shrink-0" /> Attach the open card
                </button>
              </section>

              <label className="block">
                <span className={`block ${PANEL_HEADING}`}>Send to</span>
                <select
                  data-testid="composer-target-select"
                  value={activeTarget}
                  onChange={(e) => setActiveTarget(e.target.value as ComposerTargetId)}
                  className={PICKER}
                >
                  <option value="grid:@oasis">Oasis</option>
                  <optgroup label="Everyone on the trip">
                    {PUBLIC_CHANNELS.map((ch) => (
                      <option key={ch} value={ch}>{ch}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Private messages">
                    {ROOM_PARTICIPANTS.filter((p) => p.id !== user.id).map((p) => (
                      <option key={p.id} value={`dm:${p.id}`}>{p.name}</option>
                    ))}
                  </optgroup>
                </select>
              </label>

              <label className="block">
                <span className={`block ${PANEL_HEADING}`}>What Oasis may do on its own</span>
                <select
                  data-testid="composer-freefall-mode-select"
                  value={agentExecutionMode}
                  onChange={(e) => setAgentExecutionMode(e.target.value as AgentExecutionMode)}
                  className={PICKER}
                >
                  {FREEFALL_MODES.map((m) => (
                    <option key={m} value={m}>{FREEFALL_MODE_META[m].label}</option>
                  ))}
                </select>
                <span className="mt-1.5 block text-[12px] text-ink-soft">{FREEFALL_MODE_META[agentExecutionMode].description}</span>
              </label>

              <section className="border-t border-line pt-2">
                <button type="button" onClick={(e) => { closeHudMenu(e); setThreadSheetOpen(!threadSheetOpen); }} className={ROW}>
                  <MessageSquare className="h-4 w-4 shrink-0" /> {threadSheetOpen ? 'Hide messages' : 'Messages'} ({messageCount})
                </button>
                <button type="button" onClick={(e) => { closeHudMenu(e); setProviderHubOpen(true); }} className={ROW}>
                  <Cpu className="h-4 w-4 shrink-0" /> AI models and keys
                </button>
              </section>
            </div>
          </HudMenu>

          {/* Only shown when it isn't going to Oasis, so nobody writes to the wrong people. */}
          {!toOasis && (
            <span className="flex h-6 min-w-0 max-w-[45%] shrink-0 items-center rounded-full bg-on pl-2.5 text-[12px] font-semibold text-on-ink">
              <span className="truncate">To {targetName(activeTarget)}</span>
              <button
                type="button"
                aria-label="Send to Oasis instead"
                onClick={() => setActiveTarget('grid:@oasis')}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          )}

          <input
            type="text"
            data-testid="composer-input"
            value={input}
            onChange={(e) => {
              stopSpeaking();
              setInput(e.target.value);
            }}
            placeholder={placeholder}
            aria-label="Ask Oasis or message your group"
            className="h-8 min-w-0 flex-1 bg-transparent px-1.5 text-[13px] text-ink outline-none placeholder:text-ink-soft pointer-coarse:-my-1 pointer-coarse:h-10 pointer-coarse:text-[16px]"
          />

          {canSend ? (
            <button type="submit" aria-label="Send" className="btn-primary flex h-8 w-8 shrink-0 items-center justify-center cursor-pointer">
              <ArrowUp className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="composer-voice-btn"
              aria-label="Talk to Oasis"
              aria-pressed={voiceOpen}
              title="Talk to Oasis"
              onClick={() => setVoiceBarOpen(!voiceOpen)}
              className="btn-glass flex h-8 w-8 shrink-0 items-center justify-center cursor-pointer"
            >
              <AudioLines className="h-4 w-4" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
});
