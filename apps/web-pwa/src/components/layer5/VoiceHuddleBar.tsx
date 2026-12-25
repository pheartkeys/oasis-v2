import React, { useEffect, useRef } from 'react';
import { ArrowUp, Mic, Volume2, VolumeX, X } from 'lucide-react';
import {
  commandBus,
  matchReflexVoiceCommand,
  resolveNumberedVoiceCommand,
  type AgentExecutionMode,
  type ReflexActionKind,
} from '@oasis/shared';
import { quietOasis } from '../../flight/askOasis';
import { readPartial, runInstant } from '../../flight/instant';
import { onStopListening, setMuted, stopSpeaking, useSpeechStore } from '../../flight/speech';
import { useReplyStore } from '../../flight/useReplyStore';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { getChoice, getSubscriptionsBridge } from '../../state/useCommandModelsStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { submitOmniComposerInput } from '../composer/composerIntentRouter';
import { ReplyArea } from '../composer/ReplyDock';
import { useMessageText } from '../composer/useMessageText';
import { useListening } from './useListening';

/** What people see, and the command it runs. */
const COMMANDS = [
  ['Show the map', 'switch to map'],
  ['On-trip view', 'on-trip mode'],
  ['Lock what I need now', 'now locked'],
  ['Message Oasis privately', 'dm oasis'],
  ['Use backup plan A', 'apply audible a'],
] as const;

/** The spoken commands `executeReflexUtterance` carries out. Anything else it matches is a question for Oasis. */
const REFLEX_ACTIONS: ReadonlySet<ReflexActionKind> = new Set<ReflexActionKind>([
  'set_view_mode', 'toggle_vector_map', 'set_now_locked', 'open_mediator', 'open_comms', 'open_export', 'open_chat',
  'dm_oasis', 'undo', 'redo', 'apply_audible', 'compare_audibles', 'trigger_scout',
]);

/** A pause this long after a whole phrase means the person is done with it. A breath is about 0.6 s. */
const PAUSE_MS = 900;

/** Sounds that ask for nothing. A live microphone hears plenty of them. */
const JUST_A_SOUND = /^(?:(?:um+|uh+|huh|hm+|mm+|er+m*|ah+|oh+)(?:[\s.,!?-]+|$))+$/i;

const wordCount = (s: string) => s.trim().split(/[\s-]+/).length;

const TRACKED_PEERS = [
  { id: 'peer-sarah', label: 'Sarah' },
  { id: 'peer-marcus', label: 'Marcus' },
  { id: '@oasis', label: 'Oasis' },
] as const;

function whereSoundGoes(onDevice: boolean): string {
  if (onDevice) return 'The sound of your voice stays on this Mac.';
  const inMacApp = Boolean((window as unknown as { oasisDesktop?: { speech?: unknown } }).oasisDesktop?.speech);
  return inMacApp
    ? 'Your Mac turns speech into text. It may send the sound to Apple to do it.'
    : 'Your browser turns speech into text. Chrome sends the sound to Google to do it.';
}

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

  const typed = useMessageText();
  const muted = useSpeechStore((s) => s.muted);
  const speaking = useSpeechStore((s) => s.speaking);
  const replyStatus = useReplyStore((s) => s.status);
  const pause = useRef<number | undefined>(undefined);
  /** The spoken question that has no answer yet. */
  const asked = useRef('');
  const voice = useListening(
    (phrase) => {
      window.clearTimeout(pause.current);
      if (JUST_A_SOUND.test(phrase)) return;
      // "Stop" ends the answer. "Stop listening" and the buttons turn the microphone off too.
      if (/^stop[.!]?$/i.test(phrase)) quietOasis();
      else runReflex(phrase, 'voice');
    },
    {
      // ponytail: it can't hear anyone while it speaks. Talking over it needs echo cancellation in the Mac helper.
      hold: speaking,
      onPartial: (words) => {
        if (JUST_A_SOUND.test(words)) return;
        stopSpeaking();
        window.clearTimeout(pause.current);
        const when = readPartial(words);
        if (when === 'stop') quietOasis();
        // While the numbers on buttons are showing, "open three" means one of those.
        if (when === 'stop' || (when && !useLayer9Store.getState().numberedOverlayOpen)) {
          pause.current = window.setTimeout(() => {
            voice.next();
            if (!/^stop[.!]?$/i.test(words)) runInstant(words);
          }, PAUSE_MS);
        }
      },
    },
  );
  const listen = () => {
    stopSpeaking();
    voice.start();
  };

  useEffect(() => {
    if (open) recomputeVoiceDucking();
  }, [open, ctx.huddleJoined, ctx.aiCopilotInvited, lodStage, focusedItemId, recomputeVoiceDucking]);

  useEffect(() => {
    if (replyStatus !== 'thinking') asked.current = '';
  }, [replyStatus]);

  // The button that opens this says "talk", so start listening straight away, and stay live until it is closed.
  useEffect(() => {
    if (!open) return;
    const choice = getChoice('voice');
    if (choice) void getSubscriptionsBridge()?.prewarm(choice).catch(() => {});
    if (useReplyStore.getState().status === 'done') useReplyStore.getState().dismiss();
    listen();
    const deaf = () => {
      window.clearTimeout(pause.current);
      voice.stop();
    };
    // Stopping Oasis stops it listening too.
    onStopListening(deaf);
    return () => {
      onStopListening(() => {});
      deaf();
      stopSpeaking();
    };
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

  const runReflex = (phrase: string, commandSource: 'voice' | 'text' = 'text', pasted?: string) => {
    // Saying what a button says is the same as pressing it.
    const said = phrase.trim().replace(/[.!]$/, '').toLowerCase();
    const trimmed = COMMANDS.find(([label]) => label.toLowerCase() === said)?.[1] ?? phrase.trim();
    if (!trimmed) return;
    if (commandSource === 'text') typed.clear();
    // Pasted text is something to read, never a command.
    if (pasted !== undefined) return void submitOmniComposerInput({ text: trimmed, pasted, target: 'grid:@oasis', commandSource });
    const numbered = resolveNumberedVoiceCommand(trimmed);
    if (numbered && useLayer9Store.getState().numberedOverlayOpen && useLayer9Store.getState().runNumberedVoiceUtterance(trimmed)) return;
    if (runInstant(trimmed)) return;
    const found = matchReflexVoiceCommand(trimmed);
    // "Switch to map please" is a command. "How do I switch to map view" is a question.
    const match = found && wordCount(trimmed) - wordCount(found.matchedPhrase) <= 2 ? found : null;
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
        return;
      }
    }
    if (numbered && useLayer9Store.getState().runNumberedVoiceUtterance(trimmed)) return;
    if (match && REFLEX_ACTIONS.has(match.action) && executeReflexUtterance(trimmed)) return;
    // Not a command, so it's a question for Oasis. When a pause cut it in two, ask it whole.
    const text = commandSource === 'voice' && asked.current ? `${asked.current} ${trimmed}` : trimmed;
    asked.current = commandSource === 'voice' ? text : '';
    void submitOmniComposerInput({ text, target: 'grid:@oasis', commandSource });
  };

  if (!open) return null;

  const inCall = ctx.huddleJoined;
  const interruptible = speaking && voice.listening;
  const status = voice.problem ?? (interruptible ? 'Press the microphone to interrupt.' : voice.heard ? `“${voice.heard}”` : voice.listening ? 'Listening. Ask a question or say a command.' : 'Press the microphone and speak.');

  return (
    <section
      aria-label="Talk to Oasis"
      data-testid="voice-huddle-bar"
      className="smoke dock-center fixed bottom-(--hud-above) z-[45] flex max-h-[calc(100dvh-var(--hud-above)-0.5rem)] w-[min(calc(100vw-1rem),400px)] flex-col gap-3 rounded-3xl p-3 text-[13px]"
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          aria-pressed={voice.listening}
          aria-label={interruptible ? 'Interrupt Oasis' : voice.listening ? 'Stop listening' : 'Start listening'}
          onClick={interruptible ? stopSpeaking : voice.listening ? voice.stop : listen}
          className={`flex h-9 w-9 shrink-0 items-center justify-center cursor-pointer ${voice.listening ? 'btn-primary' : 'btn-glass'} ${voice.listening && !speaking ? 'animate-pulse' : ''}`}
        >
          <Mic className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 className="text-[14px] font-semibold">Talk to Oasis</h2>
          <p role="status" className="text-ink-soft">{status}</p>
        </div>
        <button
          type="button"
          aria-label="Read answers aloud"
          aria-pressed={!muted}
          title={muted ? 'Answers are silent' : 'Answers are read aloud'}
          onClick={() => setMuted(!muted)}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-white/15 hover:text-ink cursor-pointer"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          aria-label="Close voice"
          onClick={() => setVoiceBarOpen(false)}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-white/15 hover:text-ink cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* On a short screen this part scrolls. The microphone and Close stay in view above it. */}
      <div className="quiet-scroll @container -m-1 min-h-0 space-y-3 overflow-y-auto p-1">
      <ReplyArea showSuggested={false} className="rounded-xl border border-line bg-surface py-1.5 pl-3 pr-1.5" />

      <form
        onSubmit={(e) => { e.preventDefault(); runReflex(typed.text, 'text', typed.pasted); }}
        className="flex items-center rounded-[17px] border border-line-strong bg-surface p-0.5 pl-3 focus-within:border-ink"
      >
        <textarea
          {...typed.field}
          id="voice-text"
          placeholder="Or type it"
          aria-label="Type a command or question"
          className="quiet-scroll max-h-24 min-w-0 flex-1 resize-none bg-transparent py-1 text-[13px] leading-5 outline-none not-placeholder-shown:field-sizing-content placeholder:text-muted pointer-coarse:-my-1.5 pointer-coarse:py-2 pointer-coarse:text-[16px] pointer-coarse:leading-6"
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

      <p className="text-[12px] text-ink-soft">{whereSoundGoes(voice.onDevice)}</p>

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
      </div>
    </section>
  );
});
