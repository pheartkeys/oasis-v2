import React, { useState } from 'react';
import { CornerDownRight, Hash, Lock, MessageSquareShare, ShieldCheck, X } from 'lucide-react';
import {
  PUBLIC_CHANNELS,
  type CrdtActor,
  type DirectMessageRecord,
  type PublicChannelId,
  type RoomThreadMessage,
} from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useSpatialStore } from '../../state/useSpatialStore';
import { ChatCardToken } from './ChatCardToken';
import {
  OASIS_CARD_MIME,
  replyToBridgedThreadMessage,
  ROOM_PARTICIPANTS,
  shareCardToTarget,
} from './cardChatBridge';

export interface ThreadSheetProps {
  open?: boolean;
  onClose?: () => void;
}

export const ThreadSheet = React.memo(function ThreadSheet({ open, onClose }: ThreadSheetProps) {
  const storeOpen = useGovernanceUiStore((s) => s.threadSheetOpen);
  const setThreadSheetOpen = useGovernanceUiStore((s) => s.setThreadSheetOpen);
  const activeTarget = useGovernanceUiStore((s) => s.activeComposerTarget);
  const setActiveTarget = useGovernanceUiStore((s) => s.setActiveComposerTarget);
  const threadRevision = useGovernanceUiStore((s) => s.threadRevision);

  const activeTripId = useTripRegistryStore((s) => s.activeTripId);
  const registryRevision = useTripRegistryStore((s) => s.registryRevision);
  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);
  const rt = useTripRegistryStore((s) => s.getActiveRuntime)();
  const user = useTripRegistryStore((s) => s.getActiveUser)();

  const [replyingMsgId, setReplyingMsgId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [dragHover, setDragHover] = useState(false);

  void activeTripId;
  void threadRevision;
  void registryRevision;

  const isOpen = open ?? storeOpen;
  if (!isOpen) return null;

  const actor: CrdtActor = {
    peerId: user.id,
    displayName: user.name,
    role: user.role,
    archetype: activeArchetype,
  };
  const pubSnap = rt.multiDoc.getPublicSnapshot();
  const isDm = activeTarget.startsWith('dm:');
  const dmRecipientId = isDm ? activeTarget.slice(3) : null;
  const dmParticipant = dmRecipientId
    ? ROOM_PARTICIPANTS.find((p) => p.id === dmRecipientId)
    : undefined;
  const activeChannel: PublicChannelId = (PUBLIC_CHANNELS as readonly string[]).includes(activeTarget)
    ? (activeTarget as PublicChannelId)
    : '#trip-general';

  const dmMessages: DirectMessageRecord[] =
    isDm && dmRecipientId ? rt.multiDoc.readDirectMessages(actor, user.id, dmRecipientId) : [];
  const channelMessages: RoomThreadMessage[] = !isDm
    ? rt.multiDoc.listChannelMessages(activeChannel)
    : [];

  const handleCardDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragHover(false);
    const raw = e.dataTransfer.getData(OASIS_CARD_MIME) || e.dataTransfer.getData('text/plain');
    if (!raw) return;
    let itemId = raw.trim();
    try {
      const parsed = JSON.parse(raw) as { itemId?: string; id?: string };
      itemId = parsed.itemId ?? parsed.id ?? itemId;
    } catch {
      // plain itemId string
    }
    const item = useSpatialStore.getState().items.find((i) => i.id === itemId);
    if (item) {
      shareCardToTarget(rt, actor, item, isDm ? activeTarget : activeChannel);
    }
  };

  const handleReplySubmit = (parent: RoomThreadMessage) => {
    if (!replyDraft.trim()) return;
    replyToBridgedThreadMessage(rt, actor, parent, replyDraft);
    setReplyDraft('');
    setReplyingMsgId(null);
  };

  return (
    <section
      data-scroll-isolated="true"
      aria-label="Scoped Trip Collaboration & Shuttle Diplomacy Thread"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(OASIS_CARD_MIME)) {
          e.preventDefault();
          setDragHover(true);
        }
      }}
      onDragLeave={() => setDragHover(false)}
      onDrop={handleCardDrop}
      className={`oasis-glass fixed bottom-28 left-1/2 -translate-x-1/2 z-30 w-[min(94vw,820px)] max-h-[48vh] flex flex-col overflow-hidden rounded-2xl transition ${
        dragHover ? 'ring-2 ring-amber-400' : ''
      }`}
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 px-4 py-2.5 bg-black/30">
        <div className="flex flex-wrap items-center gap-1.5">
          {PUBLIC_CHANNELS.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setActiveTarget(ch)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer ${
                !isDm && activeChannel === ch
                  ? 'bg-amber-400 text-[#090A0F]'
                  : 'bg-white/[0.06] text-zinc-300 hover:text-white'
              }`}
            >
              <Hash className="h-3 w-3" />
              {ch.slice(1)}
            </button>
          ))}
          {isDm && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-400/20 border border-sky-400/40 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200">
              <Lock className="h-3 w-3" />
              1:1 E2E Pairwise Y.Doc · {dmParticipant?.name ?? dmRecipientId}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {pubSnap.anonymousComfortCap !== null && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 border border-emerald-400/35 px-2.5 py-0.5 text-[10.5px] font-mono-tabular text-emerald-300">
              <ShieldCheck className="h-3 w-3" />
              Anon Cap: ${pubSnap.anonymousComfortCap}/nt
            </span>
          )}
          <button
            type="button"
            aria-label="Close Thread Drawer"
            onClick={() => {
              setThreadSheetOpen(false);
              onClose?.();
            }}
            className="rounded-full bg-white/10 p-1 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto oasis-scroll p-3.5 space-y-2.5 text-[12px]">
        {isDm ? (
          dmMessages.length === 0 ? (
            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4 text-center text-zinc-400">
              Isolated 1:1 DM with <strong>{dmParticipant?.name ?? dmRecipientId}</strong> ({rt.title}).
              {dmRecipientId === '@oasis' && ' Whisper a dollar cap (e.g. "$420/nt max") for zero-leak Shuttle Diplomacy.'}
            </div>
          ) : (
            dmMessages.map((dm) => (
              <div key={dm.id} className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-sky-200 text-[11.5px]">{dm.authorName ?? dm.senderId}</span>
                  {dm.governanceBadge && (
                    <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2 py-0.5 text-[10px] font-mono-tabular text-amber-200">
                      {dm.governanceBadge.tier} · {dm.governanceBadge.model} · {dm.governanceBadge.mode}
                    </span>
                  )}
                </div>
                <p className="text-zinc-200 leading-relaxed">{dm.body}</p>
                {dm.cardTokens && dm.cardTokens.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {dm.cardTokens.map((tok) => (
                      <ChatCardToken key={`${dm.id}-${tok.itemId}`} token={tok} compact />
                    ))}
                  </div>
                )}
              </div>
            ))
          )
        ) : channelMessages.length === 0 ? (
          <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4 text-center text-zinc-400">
            No messages in <strong>{activeChannel}</strong> for <em>{rt.title}</em> yet. Drag any mosaic card here or message below.
          </div>
        ) : (
          channelMessages.map((msg) => (
            <div key={msg.id} className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`font-semibold text-[11.5px] ${
                      msg.authorKind === 'bot' ? 'text-amber-300' : 'text-white'
                    }`}
                  >
                    {msg.authorName}
                  </span>
                  {msg.bridgedItemId && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-400/15 border border-violet-400/35 px-2 py-0.5 text-[10px] text-violet-200">
                      <MessageSquareShare className="h-2.5 w-2.5" /> Card Comment Bridge
                    </span>
                  )}
                </div>
                {msg.governanceBadge && (
                  <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2 py-0.5 text-[10px] font-mono-tabular text-amber-200">
                    {msg.governanceBadge.tier} · {msg.governanceBadge.model} · {msg.governanceBadge.mode}
                  </span>
                )}
              </div>

              <p className="text-zinc-200 leading-relaxed">{msg.body}</p>

              {msg.cardTokens && msg.cardTokens.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {msg.cardTokens.map((tok) => (
                    <ChatCardToken key={`${msg.id}-${tok.itemId}`} token={tok} compact />
                  ))}
                </div>
              )}

              {msg.bridgedItemId && (
                <div className="pt-1">
                  {replyingMsgId === msg.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleReplySubmit(msg);
                        }}
                        placeholder="Reply syncs back onto card..."
                        className="flex-1 rounded-lg bg-[#12141C] border border-white/15 px-2.5 py-1 text-[11px] text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleReplySubmit(msg)}
                        className="oasis-amber-btn rounded-lg px-2.5 py-1 text-[11px] cursor-pointer"
                      >
                        Sync Reply
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setReplyingMsgId(msg.id)}
                      className="inline-flex items-center gap-1 text-[10.5px] text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      <CornerDownRight className="h-3 w-3" /> Reply &amp; Sync to Card
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
});
