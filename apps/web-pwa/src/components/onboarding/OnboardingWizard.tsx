import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, Eye, KeyRound, Sparkles, UserCheck, X } from 'lucide-react';
import {
  ARCHETYPE_REGISTRY, BUILTIN_PARTNER_CARTRIDGES,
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
  1: 'Archetype', 2: 'BYOS & Cartridges', 3: 'Opt-In Consent', 4: 'First Trip',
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
    setToast(`Enabled ${label} CLI in BYOS pool`);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/82 backdrop-blur-xl p-4"
    >
      <div
        data-scroll-isolated="true"
        className="oasis-glass w-full max-w-[780px] max-h-[88vh] flex flex-col rounded-[26px] border border-white/15 overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-[10.5px] font-mono-tabular text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Setup Wizard · Step {step} of 4 · {STEP_LABELS[step]}</span>
            </div>
            <h2 className="text-[17px] font-bold text-white">Configure Your 4D Travel OS</h2>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" data-testid="wizard-skip-btn" onClick={skipWizard}
              className="rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/12 px-3 py-1.5 text-[11.5px] text-zinc-300 cursor-pointer">
              Skip Setup
            </button>
            <button type="button" onClick={skipWizard} aria-label="Close onboarding wizard"
              className="rounded-full bg-white/10 hover:bg-white/20 p-1.5 text-zinc-200 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="px-6 pt-3 flex items-center gap-2">
          {([1, 2, 3, 4] as OnboardingWizardStepId[]).map((s) => (
            <button key={s} type="button" onClick={() => setWizardStep(s)}
              className={`flex-1 rounded-full py-1 text-[10.5px] font-semibold border cursor-pointer transition ${
                step === s ? 'bg-amber-400/20 border-amber-400/50 text-amber-200'
                  : s < step ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                    : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:bg-white/[0.07]'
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
                        selected ? 'border-amber-400 bg-amber-400/12' : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                      }`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-semibold text-white">{profile.label}</span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-mono-tabular text-amber-200 shrink-0">
                          {profile.shortBadge}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug">{profile.description}</p>
                    </button>
                  );
                })}
              </div>
              <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3 text-[11.5px]">
                <div className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-sky-300 shrink-0" />
                  <div>
                    <div className="font-semibold text-white">Live HUD &amp; Knapsack Preview</div>
                    <div className="font-mono-tabular text-zinc-300">
                      X: {activeProfile.defaultXAxis} · Y: {activeProfile.defaultYAxis} · {activeProfile.defaultVelocityMode} · EffCost: {activeProfile.defaultEffectiveCostMode ? 'ON' : 'OFF'}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {topBoosts.map(([widget, weight]) => (
                    <span key={widget} className="rounded-full bg-black/40 border border-white/12 px-2 py-0.5 font-mono-tabular text-[10px] text-sky-200">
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
                <h3 className="text-[13px] font-semibold text-white flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-amber-300" />
                  BYOS CLI Sessions &amp; Loyalty Sync
                </h3>
                <div className="grid sm:grid-cols-2 gap-2">
                  {BYOS_PROVIDERS.map(({ id, label, cli }) => {
                    const active = poolAccounts.some((a) => a.provider === id);
                    return (
                      <button key={id} type="button" onClick={() => toggleProvider(id, label)}
                        className={`rounded-2xl border p-3 flex items-center justify-between text-left cursor-pointer transition ${
                          active ? 'border-emerald-400/45 bg-emerald-500/12' : 'border-white/10 bg-white/[0.03] hover:border-white/20'
                        }`}>
                        <div>
                          <div className="text-[12.5px] font-semibold text-white">{label}</div>
                          <div className="text-[10.5px] font-mono-tabular text-zinc-400">CLI: {cli}</div>
                        </div>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-mono-tabular border ${
                          active ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' : 'bg-white/5 text-zinc-400 border-white/10'
                        }`}>
                          {active ? 'Enabled' : 'Add'}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <label className="flex items-center justify-between gap-3 rounded-2xl border border-white/12 bg-white/[0.03] p-3 cursor-pointer">
                  <div>
                    <div className="text-[12.5px] font-semibold text-white">AwardWallet Sync</div>
                    <div className="text-[11px] text-zinc-400">Stage points balances and expiration cliffs into your unlocked Vault</div>
                  </div>
                  <input type="checkbox" checked={awardWalletEnabled} onChange={handleToggleAwardWallet} className="h-4 w-4 accent-amber-400 cursor-pointer" />
                </label>
              </div>
              <div className="space-y-2">
                <h3 className="text-[13px] font-semibold text-white flex items-center gap-2">
                  <Compass className="h-4 w-4 text-sky-300" />
                  Partner Cartridges (4 Built-In)
                </h3>
                <div className="grid sm:grid-cols-2 gap-2">
                  {BUILTIN_PARTNER_CARTRIDGES.map((cart) => {
                    const checked = activeCartridges.some((c) => c.overlayId === cart.overlayId && c.enabled !== false);
                    return (
                      <label key={cart.overlayId}
                        className={`flex items-start gap-2.5 rounded-2xl border p-3 cursor-pointer transition ${
                          checked ? 'border-amber-400/45 bg-amber-400/10' : 'border-white/10 bg-white/[0.03] hover:border-white/20'
                        }`}>
                        <input type="checkbox" data-testid={`wizard-cartridge-${cart.overlayId}`} checked={checked}
                          onChange={() => toggleCartridge(cart.overlayId)} className="mt-0.5 h-4 w-4 accent-amber-400 cursor-pointer shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-semibold text-white truncate">{cart.brandName}</div>
                          <div className="text-[10.5px] font-mono-tabular text-zinc-400 truncate">{cart.overlayId} · {cart.tiers.length} tier(s)</div>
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
                <p className="text-[12px] text-zinc-300">Review revocable permissions. Changes apply live to telemetry, commercial cards, and gaze.</p>
                <button type="button" onClick={() => setCalibrationOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.07] hover:bg-white/15 border border-white/15 px-3 py-1.5 text-[11px] font-semibold text-amber-200 cursor-pointer">
                  <Eye className="h-3.5 w-3.5" />
                  Open 9-Dot Gaze Calibration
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
                        ? 'border-amber-400 bg-amber-400/12' : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                    }`}>
                    <div className="text-[13px] font-semibold text-white">{ws.title}</div>
                    <div className="text-[11px] text-zinc-400">{ws.destination}</div>
                  </button>
                ))}
              </div>
              <div className="grid sm:grid-cols-2 gap-3 text-[12px]">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-zinc-300">First Trip Name</span>
                  <input type="text" data-testid="wizard-trip-title-input" value={tripTitle}
                    onChange={(e) => setTripTitle(e.target.value)} placeholder="e.g. Amalfi Coast Escape"
                    className="w-full rounded-xl bg-black/45 border border-white/15 px-3 py-2 text-zinc-100 focus:outline-none focus:border-amber-400/60" />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-zinc-300">Destination</span>
                  <input type="text" data-testid="wizard-trip-dest-input" value={tripDestination}
                    onChange={(e) => setTripDestination(e.target.value)} placeholder="e.g. Positano & Ravello, Italy"
                    className="w-full rounded-xl bg-black/45 border border-white/15 px-3 py-2 text-zinc-100 focus:outline-none focus:border-amber-400/60" />
                </label>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
          <button type="button" disabled={step === 1} onClick={() => setWizardStep((step - 1) as OnboardingWizardStepId)}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed border border-white/12 px-3.5 py-1.5 text-[12px] text-zinc-200 cursor-pointer">
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
          {step < 4 ? (
            <button type="button" onClick={() => setWizardStep((step + 1) as OnboardingWizardStepId)}
              className="inline-flex items-center gap-1.5 rounded-full oasis-amber-btn px-4 py-1.5 text-[12px] cursor-pointer">
              Continue <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" data-testid="wizard-launch-btn" onClick={() => handleLaunch(false)}
                className="rounded-full bg-white/10 hover:bg-white/20 border border-white/15 px-4 py-1.5 text-[12px] font-semibold text-white cursor-pointer">
                Launch Canvas
              </button>
              <button type="button" data-testid="wizard-launch-tour-btn" onClick={() => handleLaunch(true)}
                className="inline-flex items-center gap-1.5 rounded-full oasis-amber-btn px-4 py-1.5 text-[12px] cursor-pointer">
                <Sparkles className="h-3.5 w-3.5" /> Launch Canvas &amp; Start Gesture Tour
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
