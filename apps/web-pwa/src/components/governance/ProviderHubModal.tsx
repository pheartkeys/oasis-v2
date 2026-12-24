import React, { useEffect, useRef, useState } from 'react';
import { Activity, ChevronDown, Cpu, ShieldAlert, Sliders, Users, X } from 'lucide-react';
import { useCommandModelsStore } from '../../state/useCommandModelsStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { AccountsPoolTab } from './AccountsPoolTab';
import { CommandModelsPart } from './CommandModelsPart';
import { GovernanceDagTab } from './GovernanceDagTab';
import { LiveDiagnosticsTab } from './LiveDiagnosticsTab';
import { ObjectiveMatrixTab } from './ObjectiveMatrixTab';
import { TOUCH } from './ModelPicker';
import { SubscriptionsPart } from './SubscriptionsPart';

export type ProviderHubTabId = 'accounts' | 'matrix' | 'dag' | 'diagnostics';

export interface ProviderHubModalProps {
  open?: boolean;
  initialTab?: ProviderHubTabId;
  onClose?: () => void;
}

const ADVANCED_TABS = [
  ['accounts', 'Example accounts', Users],
  ['matrix', 'Priorities', Sliders],
  ['dag', 'Routing steps', Cpu],
  ['diagnostics', 'Diagnostics', Activity],
] as const;

/** The "AI models" screen: the person's subscriptions, which model does what, and the older tools under Advanced. */
export const ProviderHubModal = React.memo(function ProviderHubModal({
  open,
  initialTab = 'accounts',
  onClose,
}: ProviderHubModalProps) {
  const [tab, setTab] = useState<ProviderHubTabId>(initialTab);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const storeOpen = useGovernanceUiStore((s) => s.providerHubOpen);
  const setProviderHubOpen = useGovernanceUiStore((s) => s.setProviderHubOpen);
  const agentExecutionMode = useGovernanceUiStore((s) => s.agentExecutionMode);
  const pendingTier3Approvals = useGovernanceUiStore((s) => s.pendingTier3Approvals);
  const dismissTier3Gate = useGovernanceUiStore((s) => s.dismissTier3Gate);

  const isOpen = open ?? storeOpen;
  useEffect(() => {
    if (!isOpen) return;
    panelRef.current?.focus();
    void useCommandModelsStore.getState().refresh();
  }, [isOpen]);
  if (!isOpen) return null;

  const handleClose = () => {
    setProviderHubOpen(false);
    onClose?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-models-title"
      data-testid="ai-models-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-3"
      onClick={handleClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') handleClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className="smoke flex max-h-[88dvh] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl outline-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-line py-1.5 pl-3.5 pr-2">
          <h2 id="ai-models-title" className="text-[13px] font-semibold text-ink">AI models</h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close AI models"
            className="btn-glass relative flex h-7 w-7 items-center justify-center cursor-pointer pointer-coarse:after:absolute pointer-coarse:after:-inset-[7px]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Things waiting for the person's OK. Shown here too so they are never missed. */}
        {pendingTier3Approvals.length > 0 && (
          <div className="space-y-1.5 border-b border-line-strong bg-ink/[0.05] px-3.5 py-2">
            {pendingTier3Approvals.slice(0, 2).map((gate) => (
              <div key={gate.id} className="flex items-center justify-between gap-2 text-[12px]">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-ink-soft" />
                  <span><strong>Needs your OK ({gate.toolName}):</strong> {gate.reason}</span>
                </span>
                <button
                  type="button"
                  onClick={() => dismissTier3Gate(gate.id)}
                  className={`btn-glass h-7 shrink-0 px-2.5 text-[11px] cursor-pointer ${TOUCH}`}
                >
                  Acknowledge
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="oasis-scroll flex-1 space-y-3 overflow-y-auto p-3">
          <SubscriptionsPart />
          <CommandModelsPart />

          <details
            data-testid="ai-models-advanced"
            onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}
            className="group rounded-2xl border border-line"
          >
            <summary className="flex min-h-8 cursor-pointer items-center justify-between gap-2 px-3 text-[12px] font-semibold text-ink-soft hover:text-ink pointer-coarse:min-h-10">
              <span>Advanced</span>
              <span className="ml-auto hidden font-normal sm:inline">Example accounts, priorities, routing and diagnostics</span>
              <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            {advancedOpen && (
              <div className="border-t border-line p-3">
                <div className="mb-3 flex flex-wrap items-center gap-1.5 pointer-coarse:gap-y-3">
                  {ADVANCED_TABS.map(([id, label, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={tab === id}
                      onClick={() => setTab(id)}
                      className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold cursor-pointer ${TOUCH} ${
                        tab === id ? 'bg-on text-on-ink' : 'bg-sunk text-ink-soft hover:text-ink'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  ))}
                  <span className="ml-auto text-[11px] text-ink-soft">Mode: {agentExecutionMode}</span>
                </div>
                {tab === 'accounts' && <AccountsPoolTab />}
                {tab === 'matrix' && <ObjectiveMatrixTab />}
                {tab === 'dag' && <GovernanceDagTab />}
                {tab === 'diagnostics' && <LiveDiagnosticsTab />}
              </div>
            )}
          </details>
        </div>
      </div>
    </div>
  );
});
