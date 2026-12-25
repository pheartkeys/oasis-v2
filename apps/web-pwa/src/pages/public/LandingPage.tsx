import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Download, Laptop, Palmtree, QrCode, Smartphone, Star } from 'lucide-react';
import { VERTICAL_LABELS, type MosaicItem } from '@oasis/shared';
import { DecodedGlassImage } from '../../components/cards/DecodedGlassImage';
import { cardTint } from '../../components/cards/cardLabels';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';
import { useLayer11Store } from '../../state/useLayer11Store';
import { useSpatialStore } from '../../state/useSpatialStore';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface LandingPageProps { onOpenPairing: () => void; }

const FEATURES = [
  { title: 'Everything on one wall', body: 'Hotels, villas, cruises, flights and things to do sit side by side. Cheaper to the left, better rated to the top. Change what each direction means whenever you like.' },
  { title: 'The price you really pay', body: 'Oasis takes off your points, credits and member perks, so a $900 villa that costs you $540 shows up as $540.' },
  { title: 'Plan it together', body: 'Everyone votes, keeps a private budget limit, and pays their own share. No spreadsheet, no group chat archaeology.' },
  { title: 'An assistant that asks first', body: 'It can compare, suggest and watch prices for you. It can’t spend money: every booking waits for your approval.' },
  { title: 'There when things go wrong', body: 'On the trip, passes, addresses and allergy cards work without a signal. If a flight slips, you get new options for the rest of the day.' },
  { title: 'For travel advisors too', body: 'Show clients a clean view, keep commissions and notes to yourself, and run every trip from one screen.' },
] as const;

/** Column and row spans that fill a 6×3 block (phones: 2 columns) with uneven tiles, like the mosaic itself. */
const TILE_SPANS = [
  'col-span-2 row-span-2', 'md:col-span-2', 'md:row-span-2', '', '', '', '',
  'md:col-span-2', 'md:col-span-2', 'max-md:hidden md:col-span-2',
];

function pickShowcase(items: readonly MosaicItem[]): MosaicItem[] {
  const photos = new Set<string>();
  const perKind = new Map<string, number>();
  return items.filter((it) => {
    const n = perKind.get(it.vertical) ?? 0;
    if (photos.size >= TILE_SPANS.length || photos.has(it.imageUrl) || n >= 2) return false;
    photos.add(it.imageUrl);
    perKind.set(it.vertical, n + 1);
    return true;
  });
}

export const LandingPage = React.memo(function LandingPage({ onOpenPairing }: LandingPageProps) {
  const navigateRoute = useLayer11Store((s) => s.navigateRoute);
  const setPartnerInquiryOpen = useLayer11Store((s) => s.setPartnerInquiryOpen);
  const openWizard = useLayer11Store((s) => s.openWizard);
  const setAuthModalOpen = useAuthVaultStore((s) => s.setAuthModalOpen);
  const setFocusedItem = useSpatialStore((s) => s.setFocusedItem);
  const items = useSpatialStore((s) => s.items);
  const showcase = useMemo(() => pickShowcase(items), [items]);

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
      setInstallHint(choice.outcome === 'accepted' ? 'Oasis is installed.' : 'No problem. You can install it later from your browser menu.');
      return;
    }
    setInstallHint('Open your browser menu and choose "Install app" or "Add to Home Screen".');
  };

  const handleMacApp = () => {
    setInstallHint('The Mac app can’t be downloaded from this page yet. The web app beside it works the same way, offline too.');
  };

  return (
    <div data-testid="landing-page" className="relative h-screen w-screen overflow-y-auto oasis-scroll bg-ground text-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-on text-on-ink"><Palmtree className="h-5 w-5" /></span>
            <span className="text-[18px] font-bold tracking-tight">Oasis</span>
          </div>
          <nav className="flex items-center gap-1.5 text-[14px]">
            <button type="button" data-testid="landing-cta-signin" onClick={handleSignIn} className="h-10 rounded-full px-3 font-semibold hover:bg-sunk cursor-pointer">Sign in</button>
            <button type="button" data-testid="landing-enter-canvas-btn" onClick={() => navigateRoute('app')}
              className="btn-primary inline-flex h-10 items-center gap-1.5 rounded-full px-4 cursor-pointer">
              Open Oasis <ArrowRight className="h-4 w-4" />
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-14 px-5 pt-12 pb-16">
        <section className="space-y-8">
          <div className="max-w-3xl space-y-4">
            <h1 className="text-4xl font-bold leading-[1.05] tracking-tight text-balance sm:text-6xl">See your whole trip at once</h1>
            <p className="max-w-2xl text-[17px] leading-relaxed text-ink-soft">
              Oasis puts every stay, flight and thing to do on one big wall of photos, sorted by what matters to you. Zoom out to browse, zoom in to book.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button type="button" data-testid="landing-cta-signup" onClick={handleSignUp}
                className="btn-primary inline-flex h-12 items-center gap-2 rounded-xl px-6 text-[16px] cursor-pointer">
                Start planning <ArrowRight className="h-4 w-4" />
              </button>
              <button type="button" data-testid="landing-cta-download" aria-expanded={downloadOpen} onClick={() => setDownloadOpen((v) => !v)}
                className="oasis-glass-subtle inline-flex h-12 items-center gap-2 rounded-xl px-5 text-[15px] font-semibold hover:bg-sunk cursor-pointer">
                <Download className="h-4 w-4" /> Get the app
              </button>
            </div>
          </div>

          {downloadOpen && (
            <div data-testid="landing-download-panel" className="oasis-glass max-w-3xl rounded-2xl p-4 text-left space-y-3">
              <div className="grid sm:grid-cols-3 gap-3">
                <button type="button" onClick={handleMacApp} className="rounded-2xl border border-line bg-surface hover:border-line-strong p-4 text-left space-y-2 cursor-pointer transition">
                  <Laptop className="h-5 w-5 text-ink" />
                  <div className="text-[14px] font-semibold text-ink">Mac app</div>
                  <div className="text-[13px] text-muted">For Apple silicon</div>
                </button>
                <button type="button" onClick={handlePwaInstall} className="rounded-2xl border border-line bg-surface hover:border-sky-300 p-4 text-left space-y-2 cursor-pointer transition">
                  <Smartphone className="h-5 w-5 text-sky-800" />
                  <div className="text-[14px] font-semibold text-ink">Web app</div>
                  <div className="text-[13px] text-muted">Installs from your browser, works offline</div>
                </button>
                <button type="button" onClick={onOpenPairing} className="rounded-2xl border border-line bg-surface hover:border-emerald-300 p-4 text-left space-y-2 cursor-pointer transition">
                  <QrCode className="h-5 w-5 text-emerald-800" />
                  <div className="text-[14px] font-semibold text-ink">Your phone</div>
                  <div className="text-[13px] text-muted">Scan a code to open your trip there</div>
                </button>
              </div>
              {installHint && <div className="rounded-xl border border-line bg-sunk px-3 py-2 text-[13px] text-ink">{installHint}</div>}
            </div>
          )}

          <div className="grid auto-rows-[150px] grid-flow-dense grid-cols-2 gap-2.5 md:auto-rows-[170px] md:grid-cols-6">
            {showcase.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => { navigateRoute('app'); setFocusedItem(item.id, 3); }}
                style={cardTint(item.vertical)}
                className={`on-photo relative flex flex-col justify-end overflow-hidden rounded-2xl border border-[color-mix(in_srgb,var(--tint-edge)_70%,transparent)] bg-night text-left shadow-lift transition-shadow hover:shadow-panel cursor-pointer ${TILE_SPANS[idx]}`}
              >
                <DecodedGlassImage src={item.imageUrl} alt="" fallbackGradient={item.fallbackGradient} widthPx={idx < 2 ? 640 : 400} />
                <span className="photo-fade block w-full px-2.5 pb-2">
                  <span className="block truncate text-[14px] font-semibold">{VERTICAL_LABELS[item.vertical]}</span>
                  <span className="flex items-center justify-between text-[14px]">
                    <strong className="font-mono-tabular">${item.effectiveCost.toLocaleString()}</strong>
                    <span className="inline-flex items-center gap-1 text-ink-soft"><Star className="h-3 w-3 fill-star text-star" />{item.rating.toFixed(1)}</span>
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="grid gap-x-10 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ title, body }) => (
            <article key={title} className="space-y-1.5 border-t-2 border-ink pt-3">
              <h2 className="text-[18px] font-bold tracking-tight">{title}</h2>
              <p className="text-[15px] leading-relaxed text-ink-soft">{body}</p>
            </article>
          ))}
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6 text-[14px] text-ink-soft">
          <span>Your trips stay on your device unless you share them. No ad trackers.</span>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" data-testid="landing-link-privacy" onClick={() => navigateRoute('privacy')} className="hover:text-ink hover:underline cursor-pointer">Privacy</button>
            <button type="button" data-testid="landing-link-terms" onClick={() => navigateRoute('terms')} className="hover:text-ink hover:underline cursor-pointer">Terms</button>
            <button type="button" data-testid="landing-link-consent" onClick={() => navigateRoute('consent')} className="hover:text-ink hover:underline cursor-pointer">Privacy choices</button>
            <button type="button" data-testid="landing-cta-partner" onClick={() => setPartnerInquiryOpen(true)} className="oasis-glass-subtle h-10 rounded-full px-4 font-semibold text-ink hover:bg-sunk cursor-pointer">Partner with us</button>
          </div>
        </footer>
      </main>
    </div>
  );
});
