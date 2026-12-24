import React, { useState } from 'react';
import { Copy, Pencil, Plus, Smartphone, Trash2, UserPlus, Users } from 'lucide-react';
import { ALL_USER_ARCHETYPES, ARCHETYPE_REGISTRY, type UserArchetypeId } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';
import { closeHudMenu, PANEL_HEADING } from './HudMenu';

const ACTION = 'btn-glass inline-flex min-h-8 pointer-coarse:min-h-10 items-center justify-center gap-1.5 px-2.5 text-[13px] cursor-pointer';
const ICON_ACTION = 'flex h-8 w-8 pointer-coarse:mx-1 items-center justify-center rounded-full text-ink-soft hover:bg-white/15 hover:text-ink cursor-pointer';

/** Your trips, who's on them, and who you're planning as. */
export const TripsPanel = React.memo(function TripsPanel({ onOpenPairing }: { onOpenPairing: () => void }) {
  const users = useTripRegistryStore((s) => s.users);
  const activeUserId = useTripRegistryStore((s) => s.activeUserId);
  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);
  const activeTripId = useTripRegistryStore((s) => s.activeTripId);
  const registryRevision = useTripRegistryStore((s) => s.registryRevision);
  const switchUser = useTripRegistryStore((s) => s.switchUser);
  const setActiveArchetype = useTripRegistryStore((s) => s.setActiveArchetype);
  const createTrip = useTripRegistryStore((s) => s.createTrip);
  const switchTrip = useTripRegistryStore((s) => s.switchTrip);
  const updateTripMeta = useTripRegistryStore((s) => s.updateTripMeta);
  const duplicateTrip = useTripRegistryStore((s) => s.duplicateTrip);
  const deleteTrip = useTripRegistryStore((s) => s.deleteTrip);
  const toggleSimulateCoPlanners = useTripRegistryStore((s) => s.toggleSimulateCoPlanners);
  const getTripsForActiveUser = useTripRegistryStore((s) => s.getTripsForActiveUser);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);
  const setInviteModalOpen = useAuthVaultStore((s) => s.setInviteModalOpen);

  void registryRevision;
  const trips = getTripsForActiveUser();
  const activeRt = getActiveRuntime();
  const simActive = activeRt.presence.isSimulatingCoPlanners();

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const commitRename = () => {
    const trimmed = draftTitle.trim();
    if (trimmed && renamingId) updateTripMeta(renamingId, { title: trimmed });
    setRenamingId(null);
  };

  return (
    <div className="oasis-scroll min-h-0 flex-1 space-y-3.5 overflow-y-auto p-3">
      <section className="space-y-1.5">
        <div className="flex items-center justify-between">
          <h2 className={PANEL_HEADING}>Your trips</h2>
          <button
            type="button"
            onClick={() => createTrip({ title: `New Escape #${trips.length + 1}`, destination: 'Amalfi Coast, Italy' })}
            className="btn-glass inline-flex h-8 items-center gap-1 px-3 text-[13px] cursor-pointer"
          >
            <Plus className="h-4 w-4" /> New trip
          </button>
        </div>
        <ul className="space-y-1">
          {trips.map((rt, idx) => {
            const isActive = rt.tripId === activeTripId;
            if (renamingId === rt.tripId) {
              return (
                <li key={rt.tripId} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    aria-label="Trip name"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); }}
                    className="h-8 min-w-0 flex-1 rounded-xl border border-ink/50 bg-surface px-3 text-[13px] outline-none pointer-coarse:h-10 pointer-coarse:text-[16px]"
                  />
                  <button type="button" onClick={commitRename} className="btn-primary h-8 rounded-full px-3 text-[13px] cursor-pointer">
                    Save
                  </button>
                </li>
              );
            }
            return (
              <li
                key={rt.tripId}
                className={`flex items-center rounded-xl border pr-1 ${isActive ? 'border-white/70 bg-white/15' : 'border-transparent hover:bg-white/10'}`}
              >
                <button
                  type="button"
                  aria-current={isActive || undefined}
                  onClick={() => switchTrip(rt.tripId)}
                  className="min-w-0 flex-1 px-3 py-1.5 text-left cursor-pointer"
                >
                  <span className="block truncate text-[13px] font-semibold">{rt.title}</span>
                  <span className="block truncate text-[12px] text-muted">
                    {rt.destination} · {rt.watcherAlerts.length > 0 ? `${rt.watcherAlerts.length} alerts` : rt.dates}
                    {idx < 5 && ` · ⌘${idx + 1}`}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Rename ${rt.title}`}
                  onClick={() => { setDraftTitle(rt.title); setRenamingId(rt.tripId); }}
                  className={ICON_ACTION}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" aria-label={`Duplicate ${rt.title}`} onClick={() => duplicateTrip(rt.tripId)} className={ICON_ACTION}>
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={trips.length <= 1}
                  aria-label={`Delete ${rt.title}`}
                  onClick={() => deleteTrip(rt.tripId)}
                  className={`${ICON_ACTION} disabled:opacity-30`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-1.5">
        <h2 className={PANEL_HEADING}>People</h2>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="open-invite-modal-btn"
            onClick={(e) => { closeHudMenu(e); setInviteModalOpen(true); }}
            className={`${ACTION}`}
          >
            <UserPlus className="h-4 w-4" /> Invite someone
          </button>
          <button
            type="button"
            onClick={(e) => { closeHudMenu(e); onOpenPairing(); }}
            className={`${ACTION}`}
          >
            <Smartphone className="h-4 w-4" /> Open on phone
          </button>
          <button
            type="button"
            data-testid="simulate-coplanners-btn"
            aria-pressed={simActive}
            onClick={toggleSimulateCoPlanners}
            className={`${ACTION} col-span-2 ${simActive ? 'border-white/80! bg-white/25!' : ''}`}
          >
            <Users className="h-4 w-4" /> {simActive ? 'Remove sample co-planners' : 'Add sample co-planners'}
          </button>
        </div>
      </section>

      <section className="space-y-1.5">
        <h2 className={PANEL_HEADING}>Viewing as</h2>
        <div className="grid grid-cols-2 gap-1.5">
          {users.map((u) => (
            <button
              key={u.id}
              type="button"
              aria-pressed={u.id === activeUserId}
              onClick={() => switchUser(u.id)}
              className={`flex min-h-8 pointer-coarse:min-h-10 items-center gap-2 rounded-xl border px-2 text-left text-[13px] font-medium cursor-pointer ${
                u.id === activeUserId ? 'border-white/70 bg-white/15' : 'border-line hover:bg-white/10'
              }`}
            >
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-[#14283a]"
                style={{ backgroundColor: u.avatarColor }}
              >
                {u.avatar}
              </span>
              <span className="truncate">{u.name}</span>
            </button>
          ))}
        </div>
        <label className="flex items-center justify-between gap-3 pt-1">
          <span className="text-[13px]">Traveler type</span>
          <select
            value={activeArchetype}
            onChange={(e) => setActiveArchetype(e.target.value as UserArchetypeId)}
            className="h-7 min-w-0 rounded-xl border border-line-strong bg-surface px-2.5 text-[13px] cursor-pointer"
          >
            {ALL_USER_ARCHETYPES.map((id) => (
              <option key={id} value={id}>{ARCHETYPE_REGISTRY[id].label}</option>
            ))}
          </select>
        </label>
      </section>
    </div>
  );
});
