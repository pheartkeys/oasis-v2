import React, { useEffect, useRef, useState } from 'react';
import { CornerDownRight, Hash, Lock, MessageSquareShare, ShieldCheck, X } from 'lucide-react';
import {
  PUBLIC_CHANNELS,
  type CrdtActor,
  type DirectMessageRecord,
  type GovernanceMessageBadge,
  type PublicChannelId,
  type RoomThreadMessage,
} from '@oasis/shared';
import { useReplyStore } from '../../flight/useReplyStore';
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
import { ANSWERED_BY } from './composerIntentRouter';
import { ReplyArea, useReplyPlace } from './ReplyDock';

export interface ThreadSheetProps {
  open?: boolean;
  onClose?: () => void;
}

/** Names the model that wrote a message. Messages Oasis wrote by itself carry no name. */
function AnsweredBy({ badge }: { badge?: GovernanceMessageBadge }) {
  if (badge?.mode !== ANSWERED_BY) return null;
  return <span className="rounded-full bg-ink/[0.07] border border-line-strong px-2 py-0.5 text-[11px] text-ink">{badge.model}</span>;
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

  const showsReply = useReplyPlace() === 'thread';
  const replying = useReplyStore((s) => s.status !== 'idle') && showsReply;
  const feed = useRef<HTMLDivElement>(null);

  const [replyingMsgId, setReplyingMsgId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [dragHover, setDragHover] = useState(false);

  void activeTripId;
  void threadRevision;
  void registryRevision;

  const isOpen = open ?? storeOpen;
  // The newest message stays in view, also when an answer below it takes some of the room.
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [isOpen, activeTarget, threadRevision, replying]);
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
      className={`smoke dock-center fixed bottom-(--hud-above) z-[36] w-[min(calc(100vw-var(--dock)-1rem),760px)] flex flex-col overflow-hidden rounded-3xl transition ${
        replying ? 'max-h-[min(70vh,calc(100dvh-var(--hud-above)-var(--hud-top)-0.25rem))]' : 'max-h-[min(48vh,calc(100dvh-var(--hud-above)-var(--hud-top)-0.25rem))]'
      } ${dragHover ? 'ring-2 ring-coral' : ''}`}
    >
      {/* Header Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5 bg-surface">
        <div className="flex flex-wrap items-center gap-1.5">
          {PUBLIC_CHANNELS.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setActiveTarget(ch)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold cursor-pointer ${
                !isDm && activeChannel === ch
                  ? 'bg-on text-on-ink'
                  : 'bg-sunk text-ink-soft hover:text-ink'
              }`}
            >
              <Hash className="h-3 w-3" />
              {ch.slice(1)}
            </button>
          ))}
          {isDm && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 border border-sky-300 px-2.5 py-0.5 text-[12px] font-semibold text-sky-800">
              <Lock className="h-3 w-3" />
              Private with {dmParticipant?.name ?? dmRecipientId}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {pubSnap.anonymousComfortCap !== null && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[12px] font-mono-tabular text-emerald-800">
              <ShieldCheck className="h-3 w-3" />
              Someone's limit: ${pubSnap.anonymousComfortCap} a night
            </span>
          )}
          <button
            type="button"
            aria-label="Close Thread Drawer"
            onClick={() => {
              setThreadSheetOpen(false);
              onClose?.();
            }}
            className="rounded-full bg-ink/[0.06] p-1 text-ink-soft hover:text-ink cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Messages Feed */}
      <div ref={feed} className="min-h-14 grow shrink-999 overflow-y-auto oasis-scroll p-3.5 space-y-2.5 text-[13px]">
        {isDm ? (
          dmMessages.length === 0 ? (
            <div className="rounded-xl bg-sunk border border-line p-4 text-center text-muted">
              Only you and <strong>{dmParticipant?.name ?? dmRecipientId}</strong> can read this.
              {dmRecipientId === '@oasis' && ' Tell Oasis your limit, like "$420 a night max". The group sees the limit but never whose it is.'}
            </div>
          ) : (
            dmMessages.map((dm) => (
              <div key={dm.id} className="rounded-xl bg-surface border border-line p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-sky-800 text-[13px]">{dm.authorName ?? dm.senderId}</span>
                  <AnsweredBy badge={dm.governanceBadge} />
                </div>
                <p className="whitespace-pre-line text-ink leading-relaxed">{dm.body}</p>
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
          <div className="rounded-xl bg-sunk border border-line p-4 text-center text-muted">
            No messages in <strong>{activeChannel}</strong> for <em>{rt.title}</em> yet. Drag a card here or write below.
          </div>
        ) : (
          channelMessages.map((msg) => (
            <div key={msg.id} className="rounded-xl bg-surface border border-line p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`font-semibold text-[13px] ${
                      msg.authorKind === 'bot' ? 'text-ink' : 'text-ink'
                    }`}
                  >
                    {msg.authorName}
                  </span>
                  {msg.bridgedItemId && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 border border-violet-300 px-2 py-0.5 text-[11px] text-violet-800">
                      <MessageSquareShare className="h-2.5 w-2.5" /> Card Comment Bridge
                    </span>
                  )}
                </div>
                <AnsweredBy badge={msg.governanceBadge} />
              </div>

              <p className="whitespace-pre-line text-ink leading-relaxed">{msg.body}</p>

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
                        placeholder="Reply about this card"
                        className="flex-1 rounded-lg bg-surface border border-line-strong px-2.5 py-1 text-[12px] text-ink outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleReplySubmit(msg)}
                        className="btn-primary rounded-full px-2.5 py-1 text-[12px] cursor-pointer"
                      >
                        Reply
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setReplyingMsgId(msg.id)}
                      className="inline-flex items-center gap-1 text-[12px] text-ink hover:text-ink cursor-pointer"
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
      {showsReply && (
        // Shares the sheet with the messages: on a short screen each part scrolls.
        <div className="oasis-scroll @container relative min-h-0 overflow-y-auto px-3">
          <ReplyArea showSuggested className="mb-2 rounded-xl border border-line bg-surface py-1.5 pl-3 pr-1.5" />
        </div>
      )}
    </section>
  );
});
