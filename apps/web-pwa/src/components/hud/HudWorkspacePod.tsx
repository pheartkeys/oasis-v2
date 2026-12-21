import React, { useState } from 'react';
import {
  Copy, GitBranch, LogIn, Pencil, Plus, QrCode, Sparkles, Star, Trash2, UserPlus, Users,
} from 'lucide-react';
import { ALL_USER_ARCHETYPES, ARCHETYPE_REGISTRY, type UserArchetypeId } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';
import { useGestureStore } from '../../state/useGestureStore';

interface HudWorkspacePodProps {
  onOpenPairing: () => void;
}

/**
 * Top-Left HUD Pod:
 * User + 7-Archetype Switcher, Multi-Trip & Scenario-Branch Switcher,
 * Pair Mobile QR button, and Multiplayer Presence Capsule.
 */
export const HudWorkspacePod = React.memo(function HudWorkspacePod({
  onOpenPairing,
}: HudWorkspacePodProps) {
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
  const createBranch = useTripRegistryStore((s) => s.createBranch);
  const switchBranch = useTripRegistryStore((s) => s.switchBranch);
  const toggleSimulateCoPlanners = useTripRegistryStore((s) => s.toggleSimulateCoPlanners);
  const getTripsForActiveUser = useTripRegistryStore((s) => s.getTripsForActiveUser);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);
  const shortlistIds = useGestureStore((s) => s.shortlistByTrip[activeTripId]);
  const shortlistDrawerOpen = useGestureStore((s) => s.shortlistDrawerOpen);
  const setShortlistDrawerOpen = useGestureStore((s) => s.setShortlistDrawerOpen);
  const currentUser = useAuthVaultStore((s) => s.currentUser);
  const setAuthModalOpen = useAuthVaultStore((s) => s.setAuthModalOpen);
  const setInviteModalOpen = useAuthVaultStore((s) => s.setInviteModalOpen);
  const shortlistCount = shortlistIds?.length ?? 0;

  void registryRevision;
  const trips = getTripsForActiveUser();
  const activeRt = getActiveRuntime();
  const branches = activeRt.getBranches();
  const peers = activeRt.presence.listPeers();
  const simActive = activeRt.presence.isSimulatingCoPlanners();

  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(activeRt.title);

  const handleCreateTrip = () => {
    createTrip({
      title: `New Escape #${trips.length + 1}`,
      destination: 'Amalfi Coast, Italy',
    });
    setMenuOpen(false);
  };

  const handleForkBranch = () => {
    const nextLetter = String.fromCharCode(65 + branches.length);
    createBranch(activeTripId, `Branch ${nextLetter}`);
  };

  const commitRename = () => {
    const trimmed = draftTitle.trim();
    if (trimmed) updateTripMeta(activeTripId, { title: trimmed });
    setRenaming(false);
  };

  return (
    <div className="pointer-events-auto relative flex items-center gap-1.5">
      <div className="oasis-glass rounded-2xl px-2 py-1 flex items-center gap-1.5 text-[11px] shrink-0">
        {/* Brand + User/Trip Drawer Trigger */}
        <button
          type="button"
          onClick={() => {
            setDraftTitle(activeRt.title);
            setMenuOpen((o) => !o);
          }}
          data-testid="workspace-switcher-btn"
          className="flex items-center gap-1.5 pr-2 border-r border-white/12 text-left cursor-pointer group"
        >
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-400 text-[#090A0F] shrink-0">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0 max-w-[84px] 2xl:max-w-[112px]">
            <div className="truncate text-[11px] font-bold text-white group-hover:text-amber-300 transition leading-tight">
              {activeRt.title}
            </div>
            <div className="truncate text-[9px] text-zinc-400 font-mono-tabular leading-tight">
              {ARCHETYPE_REGISTRY[activeArchetype].shortBadge} · {activeRt.getActiveBranch().name}
            </div>
          </div>
        </button>

        {/* Quick 7-Archetype Selector */}
        <select
          aria-label="User Archetype"
          value={activeArchetype}
          onChange={(e) => setActiveArchetype(e.target.value as UserArchetypeId)}
          className="hidden 2xl:block rounded-lg bg-[#090A0F] border border-white/12 px-1.5 py-0.5 text-[10px] text-amber-200 outline-none cursor-pointer"
        >
          {ALL_USER_ARCHETYPES.map((archId) => (
            <option key={archId} value={archId}>
              {ARCHETYPE_REGISTRY[archId].label}
            </option>
          ))}
        </select>

        {/* Scenario Branch Fork Pill */}
        <button
          type="button"
          onClick={handleForkBranch}
          title="Fork current itinerary into a new Scenario Branch"
          className="hidden 2xl:inline-flex items-center gap-1 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/12 px-1.5 py-0.5 text-[10px] text-zinc-200 cursor-pointer whitespace-nowrap"
        >
          <GitBranch className="h-3 w-3 text-amber-400" />
          <span>Fork ({branches.length})</span>
        </button>

        {/* Pair Mobile Companion QR Button */}
        <button
          type="button"
          onClick={onOpenPairing}
          aria-label="Pair Mobile Companion"
          title="Pair Mobile PWA Companion via QR"
          className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/12 px-1.5 py-0.5 text-[10px] text-zinc-200 cursor-pointer whitespace-nowrap"
        >
          <QrCode className="h-3 w-3 text-sky-300" />
          <span className="hidden 2xl:inline">Pair</span>
        </button>

        {/* Per-Trip Shortlist Pill */}
        <button
          type="button"
          data-testid="hud-shortlist-pill"
          onClick={() => setShortlistDrawerOpen(!shortlistDrawerOpen)}
          title="Open Trip Shortlist Drawer (Hold + Swipe Right on cards)"
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border cursor-pointer whitespace-nowrap ${
            shortlistCount > 0 || shortlistDrawerOpen
              ? 'bg-amber-400/20 text-amber-200 border-amber-400/55'
              : 'bg-white/[0.06] text-zinc-300 border-white/12 hover:border-amber-400/45'
          }`}
        >
          <Star className={`h-3 w-3 ${shortlistCount > 0 ? 'fill-amber-400 text-amber-400' : 'text-amber-400'}`} />
          <span>Shortlist ({shortlistCount})</span>
        </button>

        {/* Multiplayer Presence Capsule */}
        <button
          type="button"
          onClick={toggleSimulateCoPlanners}
          data-testid="simulate-coplanners-btn"
          title="Toggle Simulated Co-Planners (Sarah & Marcus)"
          className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold border cursor-pointer whitespace-nowrap ${
            simActive
              ? 'bg-sky-400/20 text-sky-200 border-sky-400/50'
              : 'bg-white/[0.06] text-zinc-300 border-white/12 hover:border-white/25'
          }`}
        >
          <Users className="h-3 w-3" />
          <span className={simActive ? '' : 'hidden 2xl:inline'}>{simActive ? `${peers.length} Live` : 'Peers'}</span>
        </button>

        <button
          type="button" data-testid="open-auth-modal-btn" onClick={() => setAuthModalOpen(true, 'signin')}
          title={currentUser ? `Signed in as ${currentUser.email}` : 'Sign In, Passkey, or OAuth'}
          className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold border cursor-pointer whitespace-nowrap ${
            currentUser ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45' : 'bg-amber-400/15 text-amber-200 border-amber-400/40 hover:bg-amber-400/25'
          }`}
        >
          <LogIn className="h-3 w-3 shrink-0" />
          <span className="truncate max-w-[54px]">{currentUser ? currentUser.displayName.split(' ')[0] : 'Sign In'}</span>
        </button>
      </div>

      {/* EXPANDABLE WORKSPACE, USER, TRIP CRUD & SCENARIO BRANCH POPOVER */}
      {menuOpen && (
        <div
          data-scroll-isolated="true"
          className="oasis-glass absolute top-12 left-0 z-50 w-80 rounded-2xl p-3 space-y-3 text-[11.5px]"
        >
          {/* User Account Switcher */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                User Account &amp; Role
              </div>
              <button
                type="button"
                data-testid="open-invite-modal-btn"
                onClick={() => {
                  setMenuOpen(false);
                  setInviteModalOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 cursor-pointer"
              >
                <UserPlus className="h-3 w-3" /> Invite to Trip
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {users.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => switchUser(u.id)}
                  className={`flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-left border cursor-pointer ${
                    u.id === activeUserId
                      ? 'bg-amber-400/15 border-amber-400/50 text-white'
                      : 'bg-black/40 border-white/10 text-zinc-300 hover:border-white/25'
                  }`}
                >
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold text-[#090A0F] shrink-0"
                    style={{ backgroundColor: u.avatarColor }}
                  >
                    {u.avatar}
                  </span>
                  <span className="truncate text-[11px] font-medium">{u.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 7-Archetype Picker (mobile/compact view) */}
          <div className="space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
              Active User Archetype (7 Roles)
            </div>
            <select
              aria-label="Select User Archetype"
              value={activeArchetype}
              onChange={(e) => setActiveArchetype(e.target.value as UserArchetypeId)}
              className="w-full rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11px] text-amber-200 outline-none"
            >
              {ALL_USER_ARCHETYPES.map((archId) => (
                <option key={archId} value={archId}>
                  {ARCHETYPE_REGISTRY[archId].label}
                </option>
              ))}
            </select>
          </div>

          {/* Concurrent Trips List + CRUD */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                Trips (Cmd+1..5)
              </span>
              <button
                type="button"
                onClick={handleCreateTrip}
                className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-[#090A0F] cursor-pointer"
              >
                <Plus className="h-3 w-3" /> New Trip
              </button>
            </div>
            <div className="space-y-1 max-h-40 overflow-y-auto oasis-scroll">
              {trips.map((rt, idx) => {
                const isActive = rt.tripId === activeTripId;
                return (
                  <div
                    key={rt.tripId}
                    className={`flex items-center justify-between gap-1 rounded-xl px-2.5 py-1.5 border ${
                      isActive
                        ? 'bg-amber-400/12 border-amber-400/45 text-white'
                        : 'bg-black/40 border-white/10 text-zinc-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => switchTrip(rt.tripId)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="truncate font-semibold text-[11.5px]">
                        <span className="text-zinc-500 font-mono-tabular mr-1">⌘{idx + 1}</span>
                        {rt.title}
                      </div>
                      <div className="truncate text-[10px] text-zinc-400">
                        {rt.destination} · {rt.watcherAlerts.length > 0 ? `${rt.watcherAlerts.length} alerts` : rt.dates}
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Rename ${rt.title}`}
                        onClick={() => {
                          if (!isActive) switchTrip(rt.tripId);
                          setDraftTitle(rt.title);
                          setRenaming(true);
                        }}
                        className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Duplicate ${rt.title}`}
                        onClick={() => duplicateTrip(rt.tripId)}
                        className="p-1 text-zinc-400 hover:text-amber-300 cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={trips.length <= 1}
                        aria-label={`Delete ${rt.title}`}
                        onClick={() => deleteTrip(rt.tripId)}
                        className="p-1 text-zinc-400 hover:text-rose-300 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {renaming && (
              <div className="flex items-center gap-1 pt-1">
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); }}
                  className="flex-1 rounded-lg bg-[#090A0F] border border-amber-400/50 px-2 py-1 text-[11px] text-white outline-none"
                />
                <button
                  type="button"
                  onClick={commitRename}
                  className="oasis-amber-btn rounded-lg px-2.5 py-1 text-[10.5px] cursor-pointer"
                >
                  Save
                </button>
              </div>
            )}
          </div>

          {/* Scenario Branches */}
          <div className="space-y-1 border-t border-white/10 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                Scenario Branches
              </span>
              <button
                type="button"
                onClick={handleForkBranch}
                className="text-[10px] text-amber-300 hover:text-amber-200 font-semibold cursor-pointer"
              >
                + Fork Scenario
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {branches.map((br) => (
                <button
                  key={br.branchId}
                  type="button"
                  onClick={() => switchBranch(activeTripId, br.branchId)}
                  className={`rounded-full px-2.5 py-0.5 text-[10.5px] border cursor-pointer ${
                    br.branchId === activeRt.activeBranchId
                      ? 'bg-amber-400 text-[#090A0F] border-amber-300 font-semibold'
                      : 'bg-white/[0.05] text-zinc-300 border-white/12'
                  }`}
                >
                  {br.name} ({br.segments.length})
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
