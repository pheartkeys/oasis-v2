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
    <section className="photo-glass space-y-2.5 rounded-[18px] p-4 text-[13px]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="cap inline-flex items-center gap-1.5">
          <MessageSquareShare className="h-3.5 w-3.5" />
          Notes ({comments.length})
        </h3>
        <span className="text-[12px] text-muted">Your group sees these</span>
      </div>

      {comments.length > 0 && (
        <div className="max-h-28 overflow-y-auto oasis-scroll space-y-1.5 pr-1">
          {comments.map((cmt) => (
            <div key={cmt.id} className="rounded-lg bg-sunk border border-line px-2.5 py-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold text-ink">{cmt.authorName}</span>
                <span className="font-mono-tabular text-muted">
                  {new Date(cmt.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="text-ink leading-snug mt-0.5">{cmt.body}</p>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="What do you think of this one?"
          aria-label={`Comment on ${item.title}`}
          className="photo-field min-w-0 flex-1 rounded-full! px-3.5! placeholder:text-muted"
        />
        <button
          type="submit"
          className="btn-glass inline-flex h-9 shrink-0 items-center gap-1.5 px-3.5 text-[13px] cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" />
          Post
        </button>
      </form>
    </section>
  );
});
