import React, { useEffect } from 'react';
import { Award, Bot, Plug, Sparkles, X } from 'lucide-react';
import { useLayer8Store, type ConnectorsHubTab } from '../../state/useLayer8Store';
import { ConnectorsAwardWalletTab } from './ConnectorsAwardWalletTab';
import { ConnectorsBotsTab } from './ConnectorsBotsTab';
import { ConnectorsPluginsMcpTab } from './ConnectorsPluginsMcpTab';
import { ConnectorsProgramsTab } from './ConnectorsProgramsTab';

const HUB_TABS: ReadonlyArray<{ id: ConnectorsHubTab; label: string }> = [
  { id: 'plugins_mcp', label: 'Plugins & MCP' },
  { id: 'bots', label: 'Bots' },
  { id: 'awardwallet', label: 'AwardWallet' },
  { id: 'programs', label: 'Programs & Perks' },
];

export const ConnectorsHubModal = React.memo(function ConnectorsHubModal() {
  const open = useLayer8Store((s) => s.connectorsHubOpen);
  const activeTab = useLayer8Store((s) => s.connectorsActiveTab);
  const setOpen = useLayer8Store((s) => s.setConnectorsHubOpen);
  const setActiveTab = useLayer8Store((s) => s.setConnectorsActiveTab);
  const mcpCount = useLayer8Store((s) => s.mcpServers.length);
  const botCount = useLayer8Store((s) => s.bots.length);
  const syncedAccountsCount = useLayer8Store((s) => s.lastAwardWalletSync?.accounts.length ?? 0);
  const activeProgramsCount = useLayer8Store((s) => s.memberships.filter((m) => m.active).length);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  const badgeCount = (id: ConnectorsHubTab): number =>
    id === 'plugins_mcp'
      ? mcpCount
      : id === 'bots'
        ? botCount
        : id === 'awardwallet'
          ? syncedAccountsCount
          : activeProgramsCount;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Connectors Hub (MCP, Bots, AwardWallet, Programs)"
      data-testid="connectors-hub-modal"
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4"
    >
      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[860px] max-h-[88vh] flex flex-col overflow-hidden rounded-[22px] bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.72)] text-[12px]"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/20 border border-amber-400/45 text-amber-300">
              <Plug className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[14px] font-bold text-white leading-tight">
                Connectors Hub · MCP, Bots &amp; Loyalty Programs
              </h2>
              <div className="text-[10.5px] text-zinc-400 font-mono-tabular">
                External MCP (&le; Tier 2) · Custom Bots · AwardWallet Sync · Membership Perks
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close Connectors Hub"
            onClick={() => setOpen(false)}
            className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 px-5 py-2.5 bg-black/25">
          {HUB_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              data-testid={`connectors-tab-${t.id}`}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold cursor-pointer transition ${
                activeTab === t.id
                  ? 'bg-amber-400 text-[#090A0F]'
                  : 'bg-white/[0.06] text-zinc-300 hover:text-white'
              }`}
            >
              {t.id === 'plugins_mcp' && <Plug className="h-3.5 w-3.5" />}
              {t.id === 'bots' && <Bot className="h-3.5 w-3.5" />}
              {t.id === 'awardwallet' && <Award className="h-3.5 w-3.5" />}
              {t.id === 'programs' && <Sparkles className="h-3.5 w-3.5" />}
              <span>{t.label}</span>
              <span className="font-mono-tabular opacity-80">({badgeCount(t.id)})</span>
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto oasis-scroll p-5">
          {activeTab === 'plugins_mcp' && <ConnectorsPluginsMcpTab />}
          {activeTab === 'bots' && <ConnectorsBotsTab />}
          {activeTab === 'awardwallet' && <ConnectorsAwardWalletTab />}
          {activeTab === 'programs' && <ConnectorsProgramsTab />}
        </div>
      </div>
    </div>
  );
});
