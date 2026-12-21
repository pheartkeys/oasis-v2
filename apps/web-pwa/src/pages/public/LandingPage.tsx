import React, { useEffect, useState } from 'react';
import {
  ArrowRight, Building2, Compass, Cpu, Download, Eye, Hand, Laptop, Layers, QrCode, ShieldCheck, Smartphone, Sparkles,
} from 'lucide-react';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';
import { useLayer11Store } from '../../state/useLayer11Store';
import { useSpatialStore } from '../../state/useSpatialStore';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface LandingPageProps { onOpenPairing: () => void; }

const FEATURES = [
  { icon: Layers, title: '4D Infinite Spatial Mosaic', body: 'Compare flights, villas, and experiences across dynamic X/Y axes with GPU-composited micro-quantile treemap zoom.', accent: 'text-amber-300 bg-amber-400/15 border-amber-400/30' },
  { icon: Hand, title: '5-Way Hold Card Gestures', body: 'Press and hold any option to summon the radial compass for Pin, Compare, Save, Swap, or Dismiss without modal clutter.', accent: 'text-sky-300 bg-sky-400/15 border-sky-400/30' },
  { icon: Cpu, title: 'BYOS Multi-Model Governance', body: 'Route Tier X extraction, Tier Y steering, and Tier Z reasoning through your own claude, codex, grok, or antigravity sessions.', accent: 'text-violet-300 bg-violet-400/15 border-violet-400/30' },
  { icon: Eye, title: 'Hands-Free Gaze & Voice', body: 'Opt-in on-device MediaPipe kkrausse/gaze-m69 tracking and numbered voice controls—zero webcam frames leave your machine.', accent: 'text-emerald-300 bg-emerald-400/15 border-emerald-400/30' },
  { icon: Compass, title: 'Three-Ring Partner Cartridges', body: 'Stack 4 built-in cartridges (MVC Abound, HGV Max, Amex FHR / Chase The Edit, Virtuoso / STARS) with FIFO burn logic.', accent: 'text-amber-200 bg-amber-400/10 border-amber-400/25' },
  { icon: Building2, title: 'Advisor Pro Mission Control', body: 'Strict Frontstage/Backstage partitioning, Closing Rooms, GDS PNR decoding, and supervised irregular-ops recovery.', accent: 'text-rose-300 bg-rose-400/15 border-rose-400/30' },
] as const;

export const LandingPage = React.memo(function LandingPage({ onOpenPairing }: LandingPageProps) {
  const navigateRoute = useLayer11Store((s) => s.navigateRoute);
  const setPartnerInquiryOpen = useLayer11Store((s) => s.setPartnerInquiryOpen);
  const openWizard = useLayer11Store((s) => s.openWizard);
  const setAuthModalOpen = useAuthVaultStore((s) => s.setAuthModalOpen);
  const setToast = useSpatialStore((s) => s.setToast);

  const [downloadOpen, setDownloadOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installHint, setInstallHint] = useState<string | null>(null);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => { e.preventDefault(); setDeferredPrompt(e as BeforeInstallPromptEvent); };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const handleSignUp = () => { navigateRoute('app'); setAuthModalOpen(true, 'signup'); openWizard(1); };
  const handleSignIn = () => { navigateRoute('app'); setAuthModalOpen(true, 'signin'); };

  const handlePwaInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      setInstallHint(choice.outcome === 'accepted' ? 'Oasis PWA installed to your home screen.' : 'Install dismissed. Use your browser menu anytime.');
      return;
    }
    setInstallHint('Use browser Share / Menu -> "Install App" or "Add to Home Screen" for offline PWA access.');
  };

  const handleDmgDownload = () => {
    setInstallHint('macOS Apple Silicon package: Oasis-v2-arm64.dmg (local build artifact via desktop release pipeline).');
    setToast('Prepared Oasis-v2-arm64.dmg download notice');
  };

  return (
    <div data-testid="landing-page" className="relative h-screen w-screen overflow-y-auto oasis-scroll bg-[#090A0F] text-zinc-100">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/4 h-[420px] w-[420px] rounded-full bg-amber-500/10 blur-[120px]" />
        <div className="absolute top-1/3 right-1/5 h-[360px] w-[360px] rounded-full bg-sky-500/10 blur-[120px]" />
      </div>

      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#090A0F]/80 backdrop-blur-xl">
        <div className="mx-auto max-w-6xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400 text-[#090A0F] font-black text-sm shadow-lg shadow-amber-500/20">O</div>
            <div>
              <span className="text-[14px] font-bold tracking-tight text-white">Oasis v2</span>
              <span className="ml-2 rounded-full border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[9.5px] font-mono-tabular text-amber-300">4D Spatial OS</span>
            </div>
          </div>
          <nav className="flex flex-wrap items-center gap-1.5 text-[12px]">
            <button type="button" onClick={() => navigateRoute('privacy')} className="rounded-full px-3 py-1.5 text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer">Privacy</button>
            <button type="button" onClick={() => navigateRoute('terms')} className="rounded-full px-3 py-1.5 text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer">Terms</button>
            <button type="button" onClick={() => navigateRoute('consent')} className="rounded-full px-3 py-1.5 text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer">Consent Center</button>
            <button type="button" data-testid="landing-enter-canvas-btn" onClick={() => navigateRoute('app')}
              className="ml-1 inline-flex items-center gap-1.5 rounded-full oasis-amber-btn px-3.5 py-1.5 text-[12px] cursor-pointer">
              Enter Live 4D Canvas <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </nav>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-5 pt-12 pb-16 space-y-14">
        <section className="text-center space-y-6 max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[11px] font-mono-tabular text-amber-200">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            Local-First · Zero-Knowledge Vault · BYOS Multi-Model
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.08]">
            Plan every trip inside one <span className="text-amber-300">4D Spatial Travel OS</span>
          </h1>
          <p className="text-[15px] sm:text-[16px] text-zinc-400 leading-relaxed max-w-2xl mx-auto">
            Replace dozens of static tabs with an infinite GPU-accelerated canvas unifying effective-cost loyalty arbitrage, 4-scope E2EE collaboration, and Tier 3 human-gated AI orchestration.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button type="button" data-testid="landing-cta-signup" onClick={handleSignUp}
              className="inline-flex items-center gap-2 rounded-full oasis-amber-btn px-5 py-2.5 text-[13px] cursor-pointer">
              Sign Up <ArrowRight className="h-4 w-4" />
            </button>
            <button type="button" data-testid="landing-cta-signin" onClick={handleSignIn}
              className="rounded-full oasis-glass px-5 py-2.5 text-[13px] font-semibold text-white hover:border-amber-400/50 cursor-pointer">
              Sign In
            </button>
            <button type="button" data-testid="landing-cta-download" onClick={() => setDownloadOpen((v) => !v)}
              className={`inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-[13px] font-semibold cursor-pointer transition ${
                downloadOpen ? 'bg-sky-400/20 border-sky-400/50 text-sky-200' : 'bg-white/[0.06] border-white/15 text-zinc-100 hover:bg-white/12'
              }`}>
              <Download className="h-4 w-4" /> Download Oasis
            </button>
            <button type="button" data-testid="landing-cta-partner" onClick={() => setPartnerInquiryOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] hover:bg-white/10 px-5 py-2.5 text-[13px] font-semibold text-zinc-200 cursor-pointer">
              <Building2 className="h-4 w-4 text-amber-300" /> Partner With Us
            </button>
          </div>

          {downloadOpen && (
            <div data-testid="landing-download-panel" className="oasis-glass mx-auto mt-4 max-w-3xl rounded-[24px] p-5 text-left space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-[12px] font-semibold text-white">Install Oasis v2 Across Devices</div>
                <span className="text-[10.5px] font-mono-tabular text-zinc-400">macOS · Offline PWA · Mobile Relay</span>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <button type="button" onClick={handleDmgDownload} className="rounded-2xl border border-white/12 bg-black/35 hover:border-amber-400/45 p-4 text-left space-y-2 cursor-pointer transition">
                  <Laptop className="h-5 w-5 text-amber-300" />
                  <div className="text-[12.5px] font-semibold text-white">macOS Apple Silicon</div>
                  <div className="text-[11px] text-zinc-400 font-mono-tabular">Oasis-v2-arm64.dmg</div>
                </button>
                <button type="button" onClick={handlePwaInstall} className="rounded-2xl border border-white/12 bg-black/35 hover:border-sky-400/45 p-4 text-left space-y-2 cursor-pointer transition">
                  <Smartphone className="h-5 w-5 text-sky-300" />
                  <div className="text-[12.5px] font-semibold text-white">Web PWA · Install App</div>
                  <div className="text-[11px] text-zinc-400">{deferredPrompt ? 'Ready for instant install' : 'Offline-first IndexedDB vault'}</div>
                </button>
                <button type="button" onClick={onOpenPairing} className="rounded-2xl border border-white/12 bg-black/35 hover:border-emerald-400/45 p-4 text-left space-y-2 cursor-pointer transition">
                  <QrCode className="h-5 w-5 text-emerald-300" />
                  <div className="text-[12.5px] font-semibold text-white">Pair Mobile QR</div>
                  <div className="text-[11px] text-zinc-400">Sync desktop &lt;-&gt; phone relay</div>
                </button>
              </div>
              {installHint && <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11.5px] text-amber-200">{installHint}</div>}
            </div>
          )}
        </section>

        <section className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map(({ icon: Icon, title, body, accent }) => (
            <article key={title} className="oasis-glass rounded-[22px] p-5 space-y-3 hover:border-white/25 transition">
              <div className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${accent}`}><Icon className="h-4 w-4" /></div>
              <h2 className="text-[14.5px] font-semibold text-white">{title}</h2>
              <p className="text-[12.5px] text-zinc-400 leading-relaxed">{body}</p>
            </article>
          ))}
        </section>

        <footer className="border-t border-white/10 pt-6 flex flex-wrap items-center justify-between gap-4 text-[12px] text-zinc-400">
          <div className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Oasis v2 · Local-first travel orchestration · No hidden ad trackers</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" data-testid="landing-link-privacy" onClick={() => navigateRoute('privacy')} className="hover:text-amber-300 cursor-pointer">Privacy</button>
            <button type="button" data-testid="landing-link-terms" onClick={() => navigateRoute('terms')} className="hover:text-amber-300 cursor-pointer">Terms</button>
            <button type="button" data-testid="landing-link-consent" onClick={() => navigateRoute('consent')} className="hover:text-amber-300 cursor-pointer">Opt-In Consent Center</button>
            <button type="button" data-testid="landing-link-partner" onClick={() => setPartnerInquiryOpen(true)} className="hover:text-amber-300 cursor-pointer">Partner Inquiry</button>
          </div>
        </footer>
      </main>
    </div>
  );
});
