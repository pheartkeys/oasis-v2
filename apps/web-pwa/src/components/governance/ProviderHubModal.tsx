import React, { useState } from 'react';
import { Activity, Cpu, ShieldAlert, Sliders, Users, X } from 'lucide-react';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { AccountsPoolTab } from './AccountsPoolTab';
import { GovernanceDagTab } from './GovernanceDagTab';
import { LiveDiagnosticsTab } from './LiveDiagnosticsTab';
import { ObjectiveMatrixTab } from './ObjectiveMatrixTab';

export type ProviderHubTabId = 'accounts' | 'matrix' | 'dag' | 'diagnostics';

export interface ProviderHubModalProps {
  open?: boolean;
  initialTab?: ProviderHubTabId;
  onClose?: () => void;
}

export const ProviderHubModal = React.memo(function ProviderHubModal({
  open,
  initialTab = 'accounts',
  onClose,
}: ProviderHubModalProps) {
  const [tab, setTab] = useState<ProviderHubTabId>(initialTab);
  const storeOpen = useGovernanceUiStore((s) => s.providerHubOpen);
  const setProviderHubOpen = useGovernanceUiStore((s) => s.setProviderHubOpen);
  const agentExecutionMode = useGovernanceUiStore((s) => s.agentExecutionMode);
  const pendingTier3Approvals = useGovernanceUiStore((s) => s.pendingTier3Approvals);
  const dismissTier3Gate = useGovernanceUiStore((s) => s.dismissTier3Gate);

  const isOpen = open ?? storeOpen;
  if (!isOpen) return null;

  const handleClose = () => {
    setProviderHubOpen(false);
    onClose?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Multi-Model Governance & BYOS Provider Hub"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4"
      onClick={handleClose}
    >
      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass w-full max-w-[920px] max-h-[86vh] flex flex-col overflow-hidden rounded-[22px]"
      >
        {/* Header & 4-Tab Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['accounts', 'Accounts & 0700 Pool', Users],
                ['matrix', '6D Objective Matrix', Sliders],
                ['dag', '4-Stage DAG & Skill Slicer', Cpu],
                ['diagnostics', 'Live CLI & API Diagnostics', Activity],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  tab === id
                    ? 'bg-amber-400 text-[#090A0F]'
                    : 'bg-white/[0.06] text-zinc-300 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full bg-white/10 border border-white/12 px-2.5 py-0.5 text-[10.5px] font-mono-tabular text-amber-200 uppercase">
              {agentExecutionMode} Mode
            </span>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close Provider Hub"
              className="rounded-full bg-white/10 p-1.5 text-zinc-200 hover:bg-white/20 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Pending Un-bypassable Tier 3 Human Gate Alerts */}
        {pendingTier3Approvals.length > 0 && (
          <div className="border-b border-amber-400/30 bg-amber-500/10 px-5 py-2.5 space-y-1.5">
            {pendingTier3Approvals.slice(0, 2).map((gate) => (
              <div key={gate.id} className="flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-amber-200">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  <strong>Tier 3 Gate ({gate.toolName}):</strong> {gate.reason}
                </span>
                <button
                  type="button"
                  onClick={() => dismissTier3Gate(gate.id)}
                  className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-white/20 cursor-pointer shrink-0"
                >
                  Acknowledge
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto oasis-scroll p-5">
          {tab === 'accounts' && <AccountsPoolTab />}
          {tab === 'matrix' && <ObjectiveMatrixTab />}
          {tab === 'dag' && <GovernanceDagTab />}
          {tab === 'diagnostics' && <LiveDiagnosticsTab />}
        </div>
      </div>
    </div>
  );
});
