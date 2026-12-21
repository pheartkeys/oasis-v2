import React, { useState } from 'react';
import { MessageSquareShare, Send } from 'lucide-react';
import type { CrdtActor, MosaicItem } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { postBridgedCardComment } from '../composer/cardChatBridge';

export interface CardCommentsBridgePanelProps {
  item: MosaicItem;
}

/**
 * Compact live comments strip for LOD 3 workbench displaying `comments[item.id]`
 * from active `TripRuntime.multiDoc` and mirroring new comments into `#trip-general`.
 */
export const CardCommentsBridgePanel = React.memo(function CardCommentsBridgePanel({
  item,
}: CardCommentsBridgePanelProps) {
  const activeTripId = useTripRegistryStore((s) => s.activeTripId);
  const registryRevision = useTripRegistryStore((s) => s.registryRevision);
  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);
  const rt = useTripRegistryStore((s) => s.getActiveRuntime)();
  const user = useTripRegistryStore((s) => s.getActiveUser)();
  const threadRevision = useGovernanceUiStore((s) => s.threadRevision);

  const [draft, setDraft] = useState('');

  void activeTripId;
  void registryRevision;
  void threadRevision;

  const comments = rt.multiDoc.getPublicSnapshot().comments[item.id] ?? [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const actor: CrdtActor = {
      peerId: user.id,
      displayName: user.name,
      role: user.role,
      archetype: activeArchetype,
    };
    postBridgedCardComment(rt, actor, item, draft);
    setDraft('');
  };

  return (
    <div className="rounded-xl bg-black/45 border border-white/12 p-3 space-y-2.5 text-[11.5px]">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-zinc-200 inline-flex items-center gap-1.5">
          <MessageSquareShare className="h-3.5 w-3.5 text-amber-400" />
          Card Rationale &amp; Thread Bridge ({comments.length})
        </span>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-mono-tabular text-amber-200">
          Mirrors ↔ #trip-general
        </span>
      </div>

      {comments.length > 0 && (
        <div className="max-h-28 overflow-y-auto oasis-scroll space-y-1.5 pr-1">
          {comments.map((cmt) => (
            <div key={cmt.id} className="rounded-lg bg-white/[0.04] border border-white/8 px-2.5 py-1.5">
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="font-semibold text-amber-300">{cmt.authorName}</span>
                <span className="font-mono-tabular text-zinc-500">
                  {new Date(cmt.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="text-zinc-200 leading-snug mt-0.5">{cmt.body}</p>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add card note (auto-posts token into #trip-general)..."
          aria-label={`Comment on ${item.title}`}
          className="flex-1 rounded-lg bg-[#12141C] border border-white/15 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-zinc-500 outline-none"
        />
        <button
          type="submit"
          className="oasis-amber-btn inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] cursor-pointer shrink-0"
        >
          <Send className="h-3 w-3" />
          Post
        </button>
      </form>
    </div>
  );
});
