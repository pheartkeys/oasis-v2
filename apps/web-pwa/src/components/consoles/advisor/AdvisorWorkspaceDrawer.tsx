import React, { useState } from 'react';
import {
  AlertTriangle, Bookmark, Briefcase, Eye, EyeOff, FileCode2, Play, Radar, Receipt, Sliders, X,
} from 'lucide-react';
import { useLayer6Store } from '../../../state/useLayer6Store';

const SAMPLE_GDS_PNR = [
  'RLOC/OAS88K',
  '1.1SMITH/JOHN',
  'AA 104 J 14MAY JFKFCO HK2 1730 0815+1',
  'HHL MC HK1 HNL 15MAY-20MAY 5NT MARRIOTT KO OLINA /RATE-685USD',
].join('\n');

const INPUT_CLS =
  'rounded-lg bg-white/[0.05] border border-white/12 px-2.5 py-1 text-[11px] text-white outline-none focus:border-amber-400/60';

export const AdvisorWorkspaceDrawer = React.memo(function AdvisorWorkspaceDrawer() {
  const open = useLayer6Store((s) => s.advisorDrawerOpen);
  const setAdvisorDrawerOpen = useLayer6Store((s) => s.setAdvisorDrawerOpen);
  const setAdvisorLedgerOpen = useLayer6Store((s) => s.setAdvisorLedgerOpen);
  const advisorSubMode = useLayer6Store((s) => s.advisorSubMode);
  const setAdvisorSubMode = useLayer6Store((s) => s.setAdvisorSubMode);
  const clientFrontstagePreview = useLayer6Store((s) => s.clientFrontstagePreview);
  const setClientFrontstagePreview = useLayer6Store((s) => s.setClientFrontstagePreview);
  const branding = useLayer6Store((s) => s.branding);
  const updateBranding = useLayer6Store((s) => s.updateBranding);
  const agencyCuratedBoost = useLayer6Store((s) => s.agencyCuratedBoost);
  const setAgencyCuratedBoost = useLayer6Store((s) => s.setAgencyCuratedBoost);
  const bookmarks = useLayer6Store((s) => s.bookmarks);
  const saveClosingRoomBookmark = useLayer6Store((s) => s.saveClosingRoomBookmark);
  const presentClosingRoomBookmark = useLayer6Store((s) => s.presentClosingRoomBookmark);
  const lastDecodedPnr = useLayer6Store((s) => s.lastDecodedPnr);
  const decodeAndImportPnr = useLayer6Store((s) => s.decodeAndImportPnr);
  const portfolioCount = useLayer6Store((s) => s.portfolioClients.length);

  const [bookmarkName, setBookmarkName] = useState('');
  const [bookmarkNote, setBookmarkNote] = useState('');
  const [pnrText, setPnrText] = useState(SAMPLE_GDS_PNR);
  const [pnrError, setPnrError] = useState<string | null>(null);

  if (!open) return null;

  const handleSaveBookmark = () => {
    saveClosingRoomBookmark(bookmarkName, bookmarkNote);
    setBookmarkName('');
    setBookmarkNote('');
  };

  const handleDecodePnr = () => {
    setPnrError(null);
    try {
      decodeAndImportPnr(pnrText, true);
    } catch (err) {
      setPnrError(err instanceof Error ? err.message : 'Unable to decode PNR text');
    }
  };

  return (
    <aside
      role="dialog"
      aria-label="Travel Advisor Pro Workspace"
      data-testid="advisor-workspace-drawer"
      data-scroll-isolated="true"
      className="fixed top-14 right-3 bottom-4 z-40 w-full max-w-[475px] flex flex-col overflow-hidden rounded-[22px] bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-[11.5px] text-white"
    >
      <div className="border-b border-white/12 px-4 py-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Briefcase className="h-4 w-4 text-amber-400 shrink-0" />
            <span className="font-semibold text-[13px] truncate">Travel Advisor Pro · Workspace</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" data-testid="open-advisor-ledger-btn" onClick={() => setAdvisorLedgerOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/45 px-2.5 py-1 text-[11px] font-semibold text-amber-200 cursor-pointer"
            >
              <Receipt className="h-3.5 w-3.5" /> Ledger
            </button>
            <button type="button" aria-label="Close advisor workspace drawer" onClick={() => setAdvisorDrawerOpen(false)}
              className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <div className="flex rounded-xl bg-[#090A0F]/85 border border-white/12 p-0.5">
            <button type="button" data-testid="surface-backstage-btn" onClick={() => setClientFrontstagePreview(false)}
              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
                !clientFrontstagePreview ? 'bg-amber-400 text-[#090A0F]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Eye className="h-3 w-3" /> Backstage
            </button>
            <button type="button" data-testid="surface-frontstage-btn" onClick={() => setClientFrontstagePreview(true)}
              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
                clientFrontstagePreview ? 'bg-emerald-400 text-[#090A0F]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <EyeOff className="h-3 w-3" /> Client View
            </button>
          </div>

          <div className="flex rounded-xl bg-[#090A0F]/85 border border-white/12 p-0.5">
            <button type="button" data-testid="submode-closing-room-btn" onClick={() => setAdvisorSubMode('closing_room')}
              className={`flex-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
                advisorSubMode === 'closing_room' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Closing Room
            </button>
            <button type="button" data-testid="submode-mission-control-btn" onClick={() => setAdvisorSubMode('mission_control')}
              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
                advisorSubMode === 'mission_control' ? 'bg-rose-500/80 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Radar className="h-3 w-3" /> MC ({portfolioCount})
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto oasis-scroll p-4 space-y-3.5">
        <section className="rounded-2xl bg-[#090A0F]/75 border border-white/12 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">White-Label Agency Branding</span>
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-[10px] font-bold text-[#090A0F]"
              style={{ backgroundColor: branding.accentHex || '#F59E0B' }}
            >
              {branding.logoInitials.slice(0, 3) || 'OA'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <input aria-label="Agency Name" value={branding.agencyName} onChange={(e) => updateBranding({ agencyName: e.target.value })}
              placeholder="Agency Name" className={`col-span-2 ${INPUT_CLS}`} />
            <input aria-label="Logo Initials" maxLength={3} value={branding.logoInitials}
              onChange={(e) => updateBranding({ logoInitials: e.target.value.toUpperCase() })}
              placeholder="MP" className={`${INPUT_CLS} font-mono-tabular uppercase text-center`} />
            <input aria-label="Advisor Name" value={branding.advisorName} onChange={(e) => updateBranding({ advisorName: e.target.value })}
              placeholder="Advisor Name" className={`col-span-3 ${INPUT_CLS}`} />
            <input aria-label="Agency Tagline" value={branding.tagline} onChange={(e) => updateBranding({ tagline: e.target.value })}
              placeholder="White-label tagline" className={`col-span-3 ${INPUT_CLS} text-zinc-200`} />
          </div>
        </section>

        <section className="rounded-2xl bg-[#090A0F]/75 border border-white/12 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white inline-flex items-center gap-1.5">
              <Sliders className="h-3.5 w-3.5 text-amber-400" /> Curated Library Salience Boost
            </span>
            <span className="font-mono-tabular text-[11.5px] font-bold text-amber-300">{agencyCuratedBoost.toFixed(2)}×</span>
          </div>
          <input type="range" min={1.15} max={1.6} step={0.05} data-testid="agency-boost-slider"
            aria-label="Agency Curated Salience Boost" value={agencyCuratedBoost}
            onChange={(e) => setAgencyCuratedBoost(Number(e.target.value))}
            className="w-full accent-amber-400 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono-tabular text-zinc-400">
            <span>1.15× Subtle</span><span>Preferred Consortium Weight</span><span>1.60× Showcase</span>
          </div>
        </section>

        <section className="rounded-2xl bg-[#090A0F]/75 border border-white/12 p-3 space-y-2">
          <span className="font-semibold text-white inline-flex items-center gap-1.5">
            <Bookmark className="h-3.5 w-3.5 text-amber-400" /> Closing Room Bookmarks ({bookmarks.length})
          </span>
          <div className="flex gap-1.5">
            <input data-testid="bookmark-name-input" value={bookmarkName} onChange={(e) => setBookmarkName(e.target.value)}
              placeholder="Bookmark title (e.g. Ring 1 Villa Pitch)" className={`flex-1 ${INPUT_CLS}`} />
            <button type="button" data-testid="save-bookmark-btn" onClick={handleSaveBookmark}
              className="oasis-amber-btn rounded-lg px-2.5 py-1 text-[11px] cursor-pointer shrink-0"
            >
              Save Bookmark
            </button>
          </div>
          <input value={bookmarkNote} onChange={(e) => setBookmarkNote(e.target.value)}
            placeholder="Optional client spotlight note..." className={`w-full ${INPUT_CLS} text-[10.5px] text-zinc-300`} />
          <div className="space-y-1.5 max-h-36 overflow-y-auto oasis-scroll">
            {bookmarks.map((bm) => (
              <div key={bm.id} className="rounded-xl bg-white/[0.04] border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{bm.name}</div>
                  <div className="text-[10px] text-zinc-400 truncate">
                    {bm.lodStage} · {bm.camera.scale.toFixed(2)}×{bm.clientNote ? ` · ${bm.clientNote}` : ''}
                  </div>
                </div>
                <button type="button" data-testid={`present-bookmark-${bm.id}`} onClick={() => presentClosingRoomBookmark(bm.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 px-2 py-1 text-[10.5px] font-semibold text-amber-200 cursor-pointer shrink-0"
                >
                  <Play className="h-3 w-3" /> Present Bookmark
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl bg-[#090A0F]/75 border border-white/12 p-3 space-y-2">
          <span className="font-semibold text-white inline-flex items-center gap-1.5">
            <FileCode2 className="h-3.5 w-3.5 text-amber-400" /> GDS PNR Decoder (Sabre / Amadeus / Travelport)
          </span>
          <textarea rows={4} data-testid="gds-pnr-textarea" value={pnrText} onChange={(e) => setPnrText(e.target.value)}
            className="w-full rounded-xl bg-black/60 border border-white/12 p-2.5 font-mono-tabular text-[10.5px] leading-relaxed text-zinc-100 outline-none focus:border-amber-400/60"
          />
          <button type="button" data-testid="decode-pnr-btn" onClick={handleDecodePnr}
            className="oasis-amber-btn w-full rounded-xl py-1.5 text-[11.5px] cursor-pointer"
          >
            Decode &amp; Import to TripDock
          </button>
          {pnrError && <div className="text-[10.5px] text-rose-300">{pnrError}</div>}
          {lastDecodedPnr && (
            <div data-testid="decoded-pnr-summary" className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 space-y-1.5 text-[10.5px]">
              <div className="flex items-center justify-between font-mono-tabular">
                <span className="font-semibold text-amber-200">
                  RLOC {lastDecodedPnr.recordLocator ?? 'N/A'} · {lastDecodedPnr.gdsSystem.toUpperCase()}
                </span>
                <span className="text-emerald-300">{lastDecodedPnr.segments.length} segs</span>
              </div>
              {lastDecodedPnr.injectionDetected && (
                <div className="flex items-center gap-1.5 rounded-lg bg-rose-500/15 border border-rose-400/35 px-2 py-1 text-rose-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{lastDecodedPnr.sandboxConflictSummary ?? 'Untrusted GDS remark stripped'}</span>
                </div>
              )}
              {lastDecodedPnr.passengers.length > 0 && (
                <div className="text-zinc-300"><span className="text-zinc-400">PAX: </span>{lastDecodedPnr.passengers.join(', ')}</div>
              )}
              {lastDecodedPnr.airLegs.map((leg, i) => (
                <div key={`air-${i}`} className="font-mono-tabular text-sky-200">
                  AIR · {leg.carrier} {leg.flightNumber} ({leg.bookingClass}) {leg.originIata}→{leg.destIata} {leg.date} {leg.departTime}–{leg.arriveTime}{leg.arrivalDayOffset ? `+${leg.arrivalDayOffset}` : ''} [{leg.status}]
                </div>
              ))}
              {lastDecodedPnr.hotelLegs.map((leg, i) => (
                <div key={`htl-${i}`} className="font-mono-tabular text-emerald-200">
                  HTL · {leg.propertyName} ({leg.cityIata}) {leg.checkIn}→{leg.checkOut} · {leg.nights}NT · ${leg.nightlyRateUsd}/nt [{leg.status}]
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
});
