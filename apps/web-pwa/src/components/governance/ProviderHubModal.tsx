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
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-4"
      onClick={handleClose}
    >
      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass w-full max-w-[920px] max-h-[86vh] flex flex-col overflow-hidden rounded-[22px]"
      >
        {/* Header & 4-Tab Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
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
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold cursor-pointer ${
                  tab === id
                    ? 'bg-on text-on-ink'
                    : 'bg-sunk text-ink-soft hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full bg-ink/[0.06] border border-line px-2.5 py-0.5 text-[12px] font-mono-tabular text-ink">
              {agentExecutionMode} Mode
            </span>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close Provider Hub"
              className="rounded-full bg-ink/[0.06] p-1.5 text-ink hover:bg-ink/10 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Pending Un-bypassable Tier 3 Human Gate Alerts */}
        {pendingTier3Approvals.length > 0 && (
          <div className="border-b border-line-strong bg-ink/[0.05] px-5 py-2.5 space-y-1.5">
            {pendingTier3Approvals.slice(0, 2).map((gate) => (
              <div key={gate.id} className="flex items-center justify-between gap-2 text-[12px]">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <ShieldAlert className="h-3.5 w-3.5 text-ink-soft shrink-0" />
                  <strong>Tier 3 Gate ({gate.toolName}):</strong> {gate.reason}
                </span>
                <button
                  type="button"
                  onClick={() => dismissTier3Gate(gate.id)}
                  className="rounded-full bg-ink/[0.06] px-2 py-0.5 text-[11px] text-ink hover:bg-ink/10 cursor-pointer shrink-0"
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
