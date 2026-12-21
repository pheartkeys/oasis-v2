import React, { useEffect, useState } from 'react';
import { Bot, Headphones, Mic, MicOff, Radio, Volume2, X, Zap } from 'lucide-react';
import { commandBus, matchReflexVoiceCommand, resolveNumberedVoiceCommand, type AgentExecutionMode } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const REFLEX_CHIPS = [
  'on-trip mode',
  'switch to map',
  'now locked',
  'dm oasis',
  'apply audible a',
] as const;

const TRACKED_PEERS = [
  { id: 'peer-sarah', label: 'Sarah' },
  { id: 'peer-marcus', label: 'Marcus' },
  { id: '@oasis', label: '@oasis' },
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
  const [unmatchedNote, setUnmatchedNote] = useState<string | null>(null);

  useEffect(() => {
    if (open) recomputeVoiceDucking();
  }, [open, ctx.huddleJoined, ctx.aiCopilotInvited, lodStage, focusedItemId, recomputeVoiceDucking]);

  if (!open) return null;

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
    setToast('VAD Barge-In: halted automated motion (<10ms arbitration)');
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
        setToast(`Reflex Voice (${match.latencyMs.toFixed(1)}ms): ${match.matchedPhrase}`);
        setUnmatchedNote(null);
        setUtterance('');
        return;
      }
    }
    const numbered = resolveNumberedVoiceCommand(trimmed);
    if (numbered && useLayer9Store.getState().runNumberedVoiceUtterance(trimmed)) {
      setUnmatchedNote(null);
      setUtterance('');
      return;
    }
    const legacyMatch = executeReflexUtterance(trimmed);
    setUnmatchedNote(legacyMatch ? null : `No <50ms reflex match for "${trimmed}" — routed to Tier Y/Z.`);
    setUtterance('');
  };

  return (
    <section
      role="region"
      aria-label="Spatial Voice Huddle and Reflex Voice Controls"
      data-testid="voice-huddle-bar"
      className="fixed bottom-24 right-4 z-40 w-[348px] max-w-[calc(100vw-2rem)] rounded-[20px] bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_18px_48px_rgba(0,0,0,0.72)] p-3.5 text-[11.5px] text-white space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Headphones className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span className="font-semibold truncate">Spatial Voice Huddle</span>
          <span className="rounded-full bg-white/[0.08] border border-white/12 px-2 py-0.5 text-[9.5px] text-zinc-300 truncate">
            WebRTC / BroadcastChannel · TURN Ready
          </span>
        </div>
        <button type="button" aria-label="Close voice huddle bar" onClick={() => setVoiceBarOpen(false)}
          className="rounded-full bg-white/10 p-1 text-zinc-300 hover:text-white cursor-pointer shrink-0"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={handleToggleJoin}
          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${ctx.huddleJoined ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200' : 'bg-[#F59E0B] text-[#090A0F]'}`}
        >
          {ctx.huddleJoined ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
          {ctx.huddleJoined ? 'Leave Huddle' : 'Join Huddle'}
        </button>
        <button type="button" onClick={handleToggleCopilot}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold border cursor-pointer ${ctx.aiCopilotInvited ? 'bg-amber-400/20 border-amber-400/45 text-amber-200' : 'bg-white/[0.07] border-white/12 text-zinc-300'}`}
        >
          <Bot className="h-3.5 w-3.5" /> {ctx.aiCopilotInvited ? '@oasis Live' : 'Invite AI Copilot'}
        </button>
        <button type="button" onClick={handleVadBargeIn}
          className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 px-2.5 py-1 text-[10.5px] font-semibold text-rose-200 cursor-pointer"
        >
          <Radio className="h-3 w-3" /> VAD Barge-In{ctx.vadBargeInCount > 0 ? ` (${ctx.vadBargeInCount})` : ''}
        </button>
      </div>

      <div className="rounded-xl bg-black/45 border border-white/10 p-2.5 space-y-1.5">
        <div className="flex items-center justify-between text-[10.5px]">
          <span className="text-zinc-300 flex items-center gap-1"><Volume2 className="h-3.5 w-3.5 text-amber-400" /> Spatial Focus-Ducking</span>
          <span className={`rounded-full px-2 py-0.5 font-mono-tabular font-semibold ${ctx.subHuddleActive ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/35' : 'bg-white/[0.07] text-zinc-300'}`}>
            {ctx.subHuddleActive ? 'Sub-Huddle Active' : 'Room Mix 1.0x'}
          </span>
        </div>
        <div className="space-y-1">
          {TRACKED_PEERS.map((peer) => {
            const state = ctx.peerGains[peer.id];
            const isCopilotOff = peer.id === '@oasis' && !ctx.aiCopilotInvited;
            const gain = isCopilotOff ? 0 : (state?.gain ?? 1.0);
            const ducked = !isCopilotOff && Boolean(state?.ducked);
            const widthPct = Math.round(gain * 100);
            return (
              <div key={peer.id} className="flex items-center gap-2 text-[10.5px] font-mono-tabular">
                <span className="w-14 font-sans text-zinc-200 truncate">{peer.label}</span>
                <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div className={`h-full rounded-full transition-all ${ducked ? 'bg-amber-400' : isCopilotOff ? 'bg-zinc-600' : 'bg-emerald-400'}`} style={{ width: `${widthPct}%` }} />
                </div>
                <span className={`w-20 text-right ${ducked ? 'text-amber-300' : isCopilotOff ? 'text-zinc-500' : 'text-emerald-300'}`}>
                  {isCopilotOff ? 'Standby' : ducked ? '0.28x Ducked' : '1.00x'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); runReflex(utterance); }} className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={utterance}
            onChange={(e) => setUtterance(e.target.value)}
            placeholder="<50ms Reflex Voice command..."
            aria-label="Reflex voice command"
            className="flex-1 bg-[#090A0F] border border-white/12 rounded-xl px-2.5 py-1.5 text-[11px] text-white placeholder:text-zinc-500"
          />
          <button type="submit" className="inline-flex items-center gap-1 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-[#090A0F] font-semibold px-2.5 py-1.5 text-[11px] cursor-pointer">
            <Zap className="h-3 w-3" /> Run
          </button>
        </div>
        <div className="flex flex-wrap gap-1">
          {REFLEX_CHIPS.map((chip) => (
            <button key={chip} type="button" onClick={() => runReflex(chip)}
              className="rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 px-2 py-0.5 text-[10px] text-zinc-300 hover:text-white cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>
        {ctx.lastReflexCommand && !unmatchedNote && (
          <div className="text-[10px] font-mono-tabular text-emerald-300 truncate">
            Last reflex: &ldquo;{ctx.lastReflexCommand.matchedPhrase}&rdquo; → {ctx.lastReflexCommand.action} ({ctx.lastReflexCommand.latencyMs.toFixed(2)}ms)
          </div>
        )}
        {unmatchedNote && <div className="text-[10px] text-amber-300 truncate">{unmatchedNote}</div>}
      </form>
    </section>
  );
});
