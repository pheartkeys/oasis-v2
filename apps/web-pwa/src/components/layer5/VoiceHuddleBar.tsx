import React, { useEffect, useState } from 'react';
import { ArrowUp, Mic, X } from 'lucide-react';
import { commandBus, matchReflexVoiceCommand, resolveNumberedVoiceCommand, type AgentExecutionMode } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { submitOmniComposerInput } from '../composer/composerIntentRouter';
import { useListening } from './useListening';

/** What people see, and the command it runs. */
const COMMANDS = [
  ['Show the map', 'switch to map'],
  ['On-trip view', 'on-trip mode'],
  ['Lock what I need now', 'now locked'],
  ['Message Oasis privately', 'dm oasis'],
  ['Use backup plan A', 'apply audible a'],
] as const;

const TRACKED_PEERS = [
  { id: 'peer-sarah', label: 'Sarah' },
  { id: 'peer-marcus', label: 'Marcus' },
  { id: '@oasis', label: 'Oasis' },
] as const;

export const VoiceHuddleBar = React.memo(function VoiceHuddleBar() {
  const open = useLayer5Store((s) => s.voiceBarOpen);
  const setVoiceBarOpen = useLayer5Store((s) => s.setVoiceBarOpen);
  const getContext = useLayer5Store((s) => s.getContext);
  const setHuddleState = useLayer5Store((s) => s.setHuddleState);
  const recomputeVoiceDucking = useLayer5Store((s) => s.recomputeVoiceDucking);
  const executeReflexUtterance = useLayer5Store((s) => s.executeReflexUtterance);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const lodStage = useSpatialStore((s) => s.lodStage);
  const focusedItemId = useSpatialStore((s) => s.focusedItemId);
  const setToast = useSpatialStore((s) => s.setToast);
  const ctx = useLayer5Store((s) => s.contexts[activeTripId]) ?? getContext(activeTripId);

  const [utterance, setUtterance] = useState('');
  const [reply, setReply] = useState<string | null>(null);
  const voice = useListening((phrase) => runReflex(phrase));

  useEffect(() => {
    if (open) recomputeVoiceDucking();
  }, [open, ctx.huddleJoined, ctx.aiCopilotInvited, lodStage, focusedItemId, recomputeVoiceDucking]);

  // The button that opens this says "talk", so start listening straight away.
  useEffect(() => {
    if (!open) return;
    setReply(null);
    voice.start();
    return voice.stop;
  }, [open]);

  const handleToggleJoin = () => {
    setHuddleState({ huddleJoined: !ctx.huddleJoined });
    recomputeVoiceDucking();
  };

  const handleToggleCopilot = () => {
    setHuddleState({ aiCopilotInvited: !ctx.aiCopilotInvited });
    recomputeVoiceDucking();
  };

  const handleVadBargeIn = () => {
    commandBus.haltAutomatedMotion('voice_barge_in');
    setHuddleState({ vadBargeInCount: ctx.vadBargeInCount + 1 });
    setToast('Go ahead, Oasis is listening');
  };

  const runReflex = (phrase: string) => {
    const trimmed = phrase.trim();
    if (!trimmed) return;
    const match = matchReflexVoiceCommand(trimmed);
    if (match) {
      const l9 = useLayer9Store.getState();
      const handledLayer9 =
        match.action === 'show_numbers'
          ? (l9.openNumberedOverlay(), true)
          : match.action === 'hide_numbers'
            ? (l9.closeNumberedOverlay(), true)
            : match.action === 'numbered_control'
              ? (() => {
                  const idx = Number(match.params.index);
                  const verb = match.params.verb as 'click' | 'focus' | 'open' | 'shortlist' | 'compare' | 'pin' | 'throw_away';
                  if (l9.numberedOverlayOpen && l9.numberedTargets.length > 0) l9.activateNumberedIndex(idx, verb);
                  else {
                    l9.openNumberedOverlay();
                    window.setTimeout(() => useLayer9Store.getState().activateNumberedIndex(idx, verb), 40);
                  }
                  return true;
                })()
              : match.action === 'gaze_action'
                ? (l9.executeLookAndSpeak(match.matchedPhrase), true)
                : match.action === 'set_execution_mode'
                  ? (useGovernanceUiStore.getState().setAgentExecutionMode(match.params.mode as AgentExecutionMode), true)
                  : match.action === 'set_view_mode' && match.params.mode === 'memories'
                    ? (useTripRegistryStore.getState().setViewMode('memories'), l9.refreshMemoriesJournal(), true)
                    : false;
      if (handledLayer9) {
        setHuddleState({ lastReflexCommand: match });
        setToast(`Heard: ${match.matchedPhrase}`);
        setReply(null);
        setUtterance('');
        return;
      }
    }
    const numbered = resolveNumberedVoiceCommand(trimmed);
    if (numbered && useLayer9Store.getState().runNumberedVoiceUtterance(trimmed)) {
      setReply(null);
      setUtterance('');
      return;
    }
    setUtterance('');
    if (executeReflexUtterance(trimmed)) {
      setReply(null);
      return;
    }
    // Not a command, so it's a question for Oasis.
    void submitOmniComposerInput({ text: trimmed, target: 'grid:@oasis' }).then((res) => setReply(res.replyText));
  };

  if (!open) return null;

  const inCall = ctx.huddleJoined;
  const status = voice.problem ?? (voice.heard ? `“${voice.heard}”` : voice.listening ? 'Listening. Ask a question or say a command.' : 'Press the microphone and speak.');

  return (
    <section
      aria-label="Talk to Oasis"
      data-testid="voice-huddle-bar"
      className="smoke dock-center fixed bottom-[calc(var(--hud-bottom)+3rem)] z-[45] w-[min(calc(100vw-1rem),400px)] space-y-3 rounded-3xl p-3 text-[13px]"
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          aria-pressed={voice.listening}
          aria-label={voice.listening ? 'Stop listening' : 'Start listening'}
          onClick={voice.listening ? voice.stop : voice.start}
          className={`flex h-9 w-9 shrink-0 items-center justify-center cursor-pointer ${voice.listening ? 'btn-primary animate-pulse' : 'btn-glass'}`}
        >
          <Mic className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 className="text-[14px] font-semibold">Talk to Oasis</h2>
          <p role="status" className="text-ink-soft">{status}</p>
        </div>
        <button
          type="button"
          aria-label="Close voice"
          onClick={() => setVoiceBarOpen(false)}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-white/15 hover:text-ink cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {reply && <p className="rounded-xl border border-line bg-surface p-2.5">{reply}</p>}

      <form
        onSubmit={(e) => { e.preventDefault(); runReflex(utterance); }}
        className="flex items-center rounded-full border border-line-strong bg-surface p-0.5 pl-3 focus-within:border-ink"
      >
        <input
          type="text"
          value={utterance}
          onChange={(e) => setUtterance(e.target.value)}
          placeholder="Or type it"
          aria-label="Type a command or question"
          className="h-7 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted pointer-coarse:-my-1.5 pointer-coarse:h-10 pointer-coarse:text-[16px]"
        />
        <button type="submit" aria-label="Run" className="btn-glass flex h-7 w-7 pointer-coarse:ml-1.5 items-center justify-center cursor-pointer">
          <ArrowUp className="h-4 w-4" />
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5 pointer-coarse:gap-y-4">
        {COMMANDS.map(([label, phrase]) => (
          <button key={phrase} type="button" onClick={() => runReflex(phrase)} className="btn-glass min-h-6 px-2.5 text-[12px] font-medium cursor-pointer">
            {label}
          </button>
        ))}
      </div>

      <p className="text-[12px] text-ink-soft">Your browser turns speech into text. Chrome sends the audio to Google to do it.</p>

      <details className="border-t border-line pt-2.5">
        <summary className="cursor-pointer font-medium">
          Group call{inCall ? ' (you’re in)' : ''}
        </summary>
        <div className="mt-2.5 space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={handleToggleJoin} className="btn-glass min-h-6 px-2.5 text-[12px] cursor-pointer">
              {inCall ? 'Leave call' : 'Join call'}
            </button>
            <button type="button" aria-pressed={ctx.aiCopilotInvited} onClick={handleToggleCopilot} className="btn-glass min-h-6 px-2.5 text-[12px] cursor-pointer">
              {ctx.aiCopilotInvited ? 'Remove Oasis' : 'Add Oasis'}
            </button>
            <button type="button" onClick={handleVadBargeIn} className="btn-glass min-h-6 px-2.5 text-[12px] cursor-pointer">
              Interrupt{ctx.vadBargeInCount > 0 ? ` (${ctx.vadBargeInCount})` : ''}
            </button>
          </div>
          <ul aria-label="Volumes" className="space-y-1.5">
            {TRACKED_PEERS.map((peer) => {
              const away = peer.id === '@oasis' && !ctx.aiCopilotInvited;
              const gain = away ? 0 : (ctx.peerGains[peer.id]?.gain ?? 1);
              return (
                <li key={peer.id} className="flex items-center gap-2 text-[12px]">
                  <span className="w-14 truncate">{peer.label}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20">
                    <span className="block h-full rounded-full bg-white/80" style={{ width: `${Math.round(gain * 100)}%` }} />
                  </span>
                  <span className="w-16 text-right text-ink-soft">{away ? 'Not in' : gain < 1 ? 'Quieter' : 'Full'}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </details>
    </section>
  );
});
