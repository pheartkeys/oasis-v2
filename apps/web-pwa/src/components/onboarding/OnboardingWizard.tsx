import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, Eye, KeyRound, Sparkles, UserCheck, X } from 'lucide-react';
import {
  ARCHETYPE_REGISTRY, AXIS_META, BUILTIN_PARTNER_CARTRIDGES,
  type ByosProviderId, type OnboardingWizardStepId, type UserArchetypeId,
} from '@oasis/shared';
import { OptInConsentToggles } from '../../pages/public/OptInConsentCenter';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer10Store } from '../../state/useLayer10Store';
import { useLayer11Store } from '../../state/useLayer11Store';
import { useLayer8Store } from '../../state/useLayer8Store';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const ARCHETYPE_IDS = Object.keys(ARCHETYPE_REGISTRY) as UserArchetypeId[];
const BYOS_PROVIDERS: readonly { id: ByosProviderId; label: string; cli: string }[] = [
  { id: 'claude', label: 'Claude Code', cli: 'claude' },
  { id: 'codex', label: 'OpenAI Codex', cli: 'codex' },
  { id: 'grok', label: 'xAI Grok', cli: 'grok' },
  { id: 'antigravity', label: 'Antigravity', cli: 'antigravity' },
];
const SEEDED_WORKSPACES = [
  { title: 'Maui Villa & Island Hop', destination: 'Wailea & Lahaina, Maui' },
  { title: 'Tokyo Bleisure Sprint', destination: 'Shibuya & Ginza, Tokyo' },
] as const;
const STEP_LABELS: Record<OnboardingWizardStepId, string> = {
  1: 'You', 2: 'Accounts', 3: 'Privacy', 4: 'First trip',
};

export const OnboardingWizard = React.memo(function OnboardingWizard() {
  const onboarding = useLayer11Store((s) => s.onboarding);
  const setWizardStep = useLayer11Store((s) => s.setWizardStep);
  const completeWizard = useLayer11Store((s) => s.completeWizard);
  const skipWizard = useLayer11Store((s) => s.skipWizard);
  const startTour = useLayer11Store((s) => s.startTour);
  const navigateRoute = useLayer11Store((s) => s.navigateRoute);

  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);
  const setActiveArchetype = useTripRegistryStore((s) => s.setActiveArchetype);
  const createTrip = useTripRegistryStore((s) => s.createTrip);
  const activeCartridges = useLayer10Store((s) => s.activeCartridges);
  const toggleCartridge = useLayer10Store((s) => s.toggleCartridge);
  const addSimulatedAccount = useGovernanceUiStore((s) => s.addSimulatedAccount);
  const removePoolAccount = useGovernanceUiStore((s) => s.removePoolAccount);
  const engine = useGovernanceUiStore((s) => s.engine);
  const poolRevision = useGovernanceUiStore((s) => s.poolRevision);
  const lastAwardWalletSync = useLayer8Store((s) => s.lastAwardWalletSync);
  const syncAwardWallet = useLayer8Store((s) => s.syncAwardWallet);
  const setCalibrationOpen = useLayer9Store((s) => s.setCalibrationOpen);
  const setToast = useSpatialStore((s) => s.setToast);

  const [tripTitle, setTripTitle] = useState('Maui Villa & Island Hop');
  const [tripDestination, setTripDestination] = useState('Wailea & Lahaina, Maui');
  const [awardWalletEnabled, setAwardWalletEnabled] = useState(Boolean(lastAwardWalletSync));

  useEffect(() => {
    if (!onboarding.wizardOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); skipWizard(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onboarding.wizardOpen, skipWizard]);

  if (!onboarding.wizardOpen) return null;

  const step = onboarding.wizardStep;
  const activeProfile = ARCHETYPE_REGISTRY[activeArchetype];
  const topBoosts = Object.entries(activeProfile.knapsackBoosts)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).slice(0, 3);
  void poolRevision;
  const poolAccounts = engine.pool.listAccounts();

  const toggleProvider = (provider: ByosProviderId, label: string) => {
    const existing = poolAccounts.find((a) => a.provider === provider);
    if (existing) {
      removePoolAccount(existing.accountId);
      setToast(`Disconnected ${label} from quick setup`);
      return;
    }
    addSimulatedAccount({ provider, label: `${label} CLI`, authMode: 'oauth' });
    setToast(`Using ${label} as your assistant`);
  };

  const handleToggleAwardWallet = () => {
    const next = !awardWalletEnabled;
    setAwardWalletEnabled(next);
    if (next) void syncAwardWallet().catch(() => {});
  };

  const handleLaunch = (withTour: boolean) => {
    const title = tripTitle.trim() || 'Maui Villa & Island Hop';
    const destination = tripDestination.trim() || 'Wailea & Lahaina, Maui';
    const reg = useTripRegistryStore.getState();
    const existing = reg.getTripsForActiveUser().find((rt) => rt.title.toLowerCase() === title.toLowerCase());
    if (existing) reg.switchTrip(existing.tripId);
    else createTrip({ title, destination });
    navigateRoute('app');
    completeWizard();
    if (withTour) startTour();
  };

  return (
    <div
      role="dialog" aria-modal="true" aria-label="Oasis Onboarding Wizard" data-testid="onboarding-wizard"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-4"
    >
      <div
        data-scroll-isolated="true"
        className="oasis-glass w-full max-w-[780px] max-h-[88vh] flex flex-col rounded-[26px] border border-line-strong overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-[12px] font-mono-tabular text-ink">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Step {step} of 4: {STEP_LABELS[step]}</span>
            </div>
            <h2 className="text-[17px] font-bold text-ink">Set up Oasis</h2>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" data-testid="wizard-skip-btn" onClick={skipWizard}
              className="rounded-full bg-sunk hover:bg-ink/10 border border-line px-3 py-1.5 text-[13px] text-ink-soft cursor-pointer">
              Skip
            </button>
            <button type="button" onClick={skipWizard} aria-label="Close onboarding wizard"
              className="rounded-full bg-ink/[0.06] hover:bg-ink/10 p-1.5 text-ink cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="px-6 pt-3 flex items-center gap-2">
          {([1, 2, 3, 4] as OnboardingWizardStepId[]).map((s) => (
            <button key={s} type="button" onClick={() => setWizardStep(s)}
              className={`flex-1 rounded-full py-1 text-[12px] font-semibold border cursor-pointer transition ${
                step === s ? 'bg-ink/[0.07] border-ink/50 text-ink'
                  : s < step ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                    : 'bg-sunk border-line text-muted hover:bg-ink/[0.06]'
              }`}>
              {s}. {STEP_LABELS[s]}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll px-6 py-4 space-y-4">
          {step === 1 && (
            <>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {ARCHETYPE_IDS.map((id) => {
                  const profile = ARCHETYPE_REGISTRY[id];
                  const selected = activeArchetype === id;
                  return (
                    <button key={id} type="button" data-testid={`wizard-archetype-${id}`} onClick={() => setActiveArchetype(id)}
                      className={`rounded-2xl border p-3 text-left space-y-1.5 cursor-pointer transition ${
                        selected ? 'border-ink/50 bg-ink/[0.05]' : 'border-line bg-sunk hover:border-line-strong'
                      }`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[14px] font-semibold text-ink">{profile.label}</span>
                        <span className="rounded-full bg-ink/[0.06] px-2 py-0.5 text-[11px] font-mono-tabular text-ink shrink-0">
                          {profile.shortBadge}
                        </span>
                      </div>
                      <p className="text-[12px] text-muted leading-snug">{profile.description}</p>
                    </button>
                  );
                })}
              </div>
              <div className="rounded-2xl border border-sky-300 bg-sky-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-[13px]">
                <div className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-sky-800 shrink-0" />
                  <div>
                    <div className="font-semibold text-ink">How your cards will be sorted</div>
                    <div className="font-mono-tabular text-ink-soft">
                      Left to right: {AXIS_META[activeProfile.defaultXAxis].label}. Bottom to top: {AXIS_META[activeProfile.defaultYAxis].label}. Prices {activeProfile.defaultEffectiveCostMode ? 'after your perks' : 'as listed'}.
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {topBoosts.map(([widget, weight]) => (
                    <span key={widget} className="rounded-full bg-surface border border-line px-2 py-0.5 font-mono-tabular text-[11px] text-sky-800">
                      {widget} +{Math.round((weight ?? 0) * 100)}%
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <h3 className="text-[14px] font-semibold text-ink flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-ink" />
                  BYOS CLI Sessions &amp; Loyalty Sync
                </h3>
                <div className="grid sm:grid-cols-2 gap-2">
                  {BYOS_PROVIDERS.map(({ id, label, cli }) => {
                    const active = poolAccounts.some((a) => a.provider === id);
                    return (
                      <button key={id} type="button" onClick={() => toggleProvider(id, label)}
                        className={`rounded-2xl border p-3 flex items-center justify-between text-left cursor-pointer transition ${
                          active ? 'border-emerald-300 bg-emerald-50' : 'border-line bg-sunk hover:border-line-strong'
                        }`}>
                        <div>
                          <div className="text-[14px] font-semibold text-ink">{label}</div>
                          <div className="text-[12px] font-mono-tabular text-muted">CLI: {cli}</div>
                        </div>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-mono-tabular border ${
                          active ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-sunk text-muted border-line'
                        }`}>
                          {active ? 'Enabled' : 'Add'}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <label className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-sunk p-3 cursor-pointer">
                  <div>
                    <div className="text-[14px] font-semibold text-ink">AwardWallet Sync</div>
                    <div className="text-[12px] text-muted">Bring in your points and when they expire</div>
                  </div>
                  <input type="checkbox" checked={awardWalletEnabled} onChange={handleToggleAwardWallet} className="h-4 w-4 accent-coral cursor-pointer" />
                </label>
              </div>
              <div className="space-y-2">
                <h3 className="text-[14px] font-semibold text-ink flex items-center gap-2">
                  <Compass className="h-4 w-4 text-sky-800" />
                  Partner Cartridges (4 Built-In)
                </h3>
                <div className="grid sm:grid-cols-2 gap-2">
                  {BUILTIN_PARTNER_CARTRIDGES.map((cart) => {
                    const checked = activeCartridges.some((c) => c.overlayId === cart.overlayId && c.enabled !== false);
                    return (
                      <label key={cart.overlayId}
                        className={`flex items-start gap-2.5 rounded-2xl border p-3 cursor-pointer transition ${
                          checked ? 'border-line-strong bg-ink/[0.05]' : 'border-line bg-sunk hover:border-line-strong'
                        }`}>
                        <input type="checkbox" data-testid={`wizard-cartridge-${cart.overlayId}`} checked={checked}
                          onChange={() => toggleCartridge(cart.overlayId)} className="mt-0.5 h-4 w-4 accent-coral cursor-pointer shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-ink truncate">{cart.brandName}</div>
                          <div className="text-[12px] font-mono-tabular text-muted truncate">{cart.overlayId} · {cart.tiers.length} tier(s)</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] text-ink-soft">Everything here is your choice, and you can change it anytime.</p>
                <button type="button" onClick={() => setCalibrationOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.06] hover:bg-ink/10 border border-line-strong px-3 py-1.5 text-[12px] font-semibold text-ink cursor-pointer">
                  <Eye className="h-3.5 w-3.5" />
                  Set up eye control
                </button>
              </div>
              <OptInConsentToggles compact source="onboarding_wizard" />
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-2.5">
                {SEEDED_WORKSPACES.map((ws) => (
                  <button key={ws.title} type="button" onClick={() => { setTripTitle(ws.title); setTripDestination(ws.destination); }}
                    className={`rounded-2xl border p-3.5 text-left cursor-pointer transition ${
                      tripTitle === ws.title && tripDestination === ws.destination
                        ? 'border-ink/50 bg-ink/[0.05]' : 'border-line bg-sunk hover:border-line-strong'
                    }`}>
                    <div className="text-[14px] font-semibold text-ink">{ws.title}</div>
                    <div className="text-[12px] text-muted">{ws.destination}</div>
                  </button>
                ))}
              </div>
              <div className="grid sm:grid-cols-2 gap-3 text-[13px]">
                <label className="block space-y-1">
                  <span className="text-[12px] font-medium text-ink-soft">Trip name</span>
                  <input type="text" data-testid="wizard-trip-title-input" value={tripTitle}
                    onChange={(e) => setTripTitle(e.target.value)} placeholder="e.g. Amalfi Coast Escape"
                    className="w-full rounded-xl bg-surface border border-line-strong px-3 py-2 text-ink focus:outline-none focus:border-ink" />
                </label>
                <label className="block space-y-1">
                  <span className="text-[12px] font-medium text-ink-soft">Destination</span>
                  <input type="text" data-testid="wizard-trip-dest-input" value={tripDestination}
                    onChange={(e) => setTripDestination(e.target.value)} placeholder="e.g. Positano & Ravello, Italy"
                    className="w-full rounded-xl bg-surface border border-line-strong px-3 py-2 text-ink focus:outline-none focus:border-ink" />
                </label>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-line flex flex-wrap items-center justify-between gap-2">
          <button type="button" disabled={step === 1} onClick={() => setWizardStep((step - 1) as OnboardingWizardStepId)}
            className="inline-flex items-center gap-1.5 rounded-full bg-sunk hover:bg-ink/10 disabled:opacity-40 disabled:cursor-not-allowed border border-line px-3.5 py-1.5 text-[13px] text-ink cursor-pointer">
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
          {step < 4 ? (
            <button type="button" onClick={() => setWizardStep((step + 1) as OnboardingWizardStepId)}
              className="inline-flex items-center gap-1.5 rounded-full btn-primary px-4 py-1.5 text-[13px] cursor-pointer">
              Continue <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" data-testid="wizard-launch-btn" onClick={() => handleLaunch(false)}
                className="rounded-full bg-ink/[0.06] hover:bg-ink/10 border border-line-strong px-4 py-1.5 text-[13px] font-semibold text-ink cursor-pointer">
                Start planning
              </button>
              <button type="button" data-testid="wizard-launch-tour-btn" onClick={() => handleLaunch(true)}
                className="inline-flex items-center gap-1.5 rounded-full btn-primary px-4 py-1.5 text-[13px] cursor-pointer">
                <Sparkles className="h-3.5 w-3.5" /> Start planning &amp; Start Gesture Tour
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
