import React, { useState } from 'react';
import { Bot, Pause, Play, Plus, Trash2 } from 'lucide-react';
import type { BotChannelScope, GovernanceTierLabel } from '@oasis/shared';
import { useLayer8Store } from '../../state/useLayer8Store';

export const ConnectorsBotsTab = React.memo(function ConnectorsBotsTab() {
  const bots = useLayer8Store((s) => s.bots);
  const registerCustomBot = useLayer8Store((s) => s.registerCustomBot);
  const toggleBotMuted = useLayer8Store((s) => s.toggleBotMuted);
  const removeCustomBot = useLayer8Store((s) => s.removeCustomBot);

  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [channelScope, setChannelScope] = useState<BotChannelScope>('public_thread');
  const [tierCap, setTierCap] = useState<GovernanceTierLabel>('Tier Y');
  const [brief, setBrief] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !handle.trim()) return;
    try {
      registerCustomBot({
        name: name.trim(),
        handle: handle.trim(),
        channelScope: [channelScope],
        governanceTierCap: tierCap,
        systemBrief: brief.trim() || `Custom specialist assistant (${name.trim()})`,
      });
      setName('');
      setHandle('');
      setBrief('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register custom bot');
    }
  };

  return (
    <div data-testid="connectors-bots-tab" className="space-y-4">
      {/* Register Custom Bot Form */}
      <form onSubmit={handleRegister} className="rounded-xl bg-black/45 border border-white/12 p-3.5 space-y-2.5">
        <div className="text-[11px] font-semibold text-white">Register Custom @Bot</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            required
            data-testid="bot-name-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Bot name (e.g. Dining Sommelier)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
          />
          <input
            type="text"
            required
            data-testid="bot-handle-input"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            placeholder="@handle (e.g. @sommelier)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11.5px] text-amber-200 placeholder:text-zinc-500 outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <select
            data-testid="bot-scope-select"
            value={channelScope}
            onChange={(e) => setChannelScope(e.target.value as BotChannelScope)}
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-zinc-200 outline-none"
          >
            <option value="public_thread">Channel: Public Thread</option>
            <option value="pairwise_dm">Channel: Pairwise DM</option>
            <option value="spatial_hud">Channel: Spatial HUD</option>
            <option value="advisor_backstage">Channel: Advisor Backstage</option>
            <option value="all">Channel: All Channels</option>
          </select>
          <select
            data-testid="bot-tier-select"
            value={tierCap}
            onChange={(e) => setTierCap(e.target.value as GovernanceTierLabel)}
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-sky-200 outline-none"
          >
            <option value="Tier X">Cap: Tier X (Untrusted Extraction)</option>
            <option value="Tier Y">Cap: Tier Y (Fast Spatial Steer)</option>
            <option value="Tier Z">Cap: Tier Z (Frontier Reasoning)</option>
          </select>
        </div>

        <input
          type="text"
          data-testid="bot-brief-input"
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          placeholder="System brief (role, constraints, escalation rules)"
          className="w-full rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-zinc-500 outline-none"
        />

        {error && (
          <div className="rounded-lg bg-rose-500/15 border border-rose-400/40 px-2.5 py-1.5 text-[11px] text-rose-200">
            {error}
          </div>
        )}

        <button
          type="submit"
          data-testid="bot-register-btn"
          className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[11.5px] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Register Custom Bot
        </button>
      </form>

      {/* Directory List */}
      <div className="space-y-2">
        {bots.map((bot) => (
          <div
            key={bot.id}
            data-testid={`bot-card-${bot.id}`}
            className="flex flex-wrap items-start justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Bot className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span className="font-mono-tabular font-bold text-amber-300">{bot.handle}</span>
                <span className="font-semibold text-white">{bot.name}</span>
                <span className="rounded-full bg-sky-500/15 border border-sky-400/35 px-2 py-0.5 text-[9.5px] font-semibold text-sky-200">
                  {bot.governanceTierCap}
                </span>
                {bot.isBuiltIn && (
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] text-zinc-300">
                    Built-In
                  </span>
                )}
                {bot.muted && (
                  <span className="rounded-full bg-rose-500/20 border border-rose-400/40 px-2 py-0.5 text-[9.5px] font-semibold text-rose-200">
                    Paused
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400 leading-snug">{bot.systemBrief}</p>
              <div className="flex flex-wrap gap-1">
                {bot.channelScope.map((sc) => (
                  <span key={sc} className="rounded-md bg-black/50 border border-white/10 px-1.5 py-0.5 font-mono-tabular text-[9.5px] text-zinc-400">
                    {sc}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid={`bot-mute-${bot.id}`}
                onClick={() => toggleBotMuted(bot.id)}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/12 px-2.5 py-1 text-[10.5px] font-semibold text-zinc-200 cursor-pointer"
              >
                {bot.muted ? <Play className="h-3 w-3 text-emerald-300" /> : <Pause className="h-3 w-3 text-amber-300" />}
                {bot.muted ? 'Resume' : 'Mute'}
              </button>
              {!bot.isBuiltIn && (
                <button
                  type="button"
                  data-testid={`bot-delete-${bot.id}`}
                  aria-label={`Delete ${bot.handle}`}
                  onClick={() => removeCustomBot(bot.id)}
                  className="rounded-lg bg-white/[0.06] hover:bg-rose-500/20 p-1.5 text-zinc-400 hover:text-rose-200 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});
