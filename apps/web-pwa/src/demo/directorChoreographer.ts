import { commandBus } from '@oasis/shared';
import { runViewTransition } from '../components/canvas/viewTransitions';
import { ingestOmnichannelPayload, OMNICHANNEL_PRESETS } from '../components/composer/omnichannelIntake';
import { useTripRegistryStore } from '../runtime/tripRegistry';
import { useGovernanceUiStore } from '../state/useGovernanceUiStore';
import { useLayer4Store } from '../state/useLayer4Store';
import { useLayer5Store } from '../state/useLayer5Store';
import { useLayer6Store } from '../state/useLayer6Store';
import { useSpatialStore } from '../state/useSpatialStore';

export const DIRECTOR_DURATION_MS = 120_000;

export interface DirectorActSpec { act: 1 | 2 | 3 | 4 | 5 | 6; startMs: number; endMs: number; title: string; caption: string; }

export const DIRECTOR_ACTS: readonly DirectorActSpec[] = [
  { act: 1, startMs: 0, endMs: 18_000, title: 'Act 1 · Multi-Trip Workspace & Tier X Fan-In', caption: 'Switching Tokyo Bleisure Sprint -> Maui Villa & Island Hop + ingesting 4-spot Maui Video Reel.' },
  { act: 2, startMs: 18_000, endMs: 40_000, title: 'Act 2 · Spatial Filtering, Elimination & Reversible Undo', caption: 'Filtering "Maui oceanfront", running scoped card elimination (just_this_one), and reversible Cmd+Z undo.' },
  { act: 3, startMs: 40_000, endMs: 62_000, title: 'Act 3 · Scout Verification, MVC Reserve & LOD 2B Compare', caption: 'Auditing resort fees via @scout, activating MVC Abound Reserve, zooming LOD 2B, and opening Compare Workbench.' },
  { act: 4, startMs: 62_000, endMs: 82_000, title: 'Act 4 · Shuttle Diplomacy Whisper & Flight Convergence', caption: "Submitting Alex's private $240/nt @oasis whisper cap (zero name leak) and pinning synchronized flight wave." },
  { act: 5, startMs: 82_000, endMs: 104_000, title: 'Act 5 · On-Trip Morph, Offline Vault & Kona Storm Audibles', caption: 'Morphing into On-Trip Vector Map + Now-Locked Offline Vault and triaging Kona Storm Audibles A vs. B.' },
  { act: 6, startMs: 104_000, endMs: 120_000, title: 'Act 6 · Advisor Mission Control, 7-Role Tour & Hero Finale', caption: 'Advisor Mission Control (14 clients + IROPS + Frontstage), VO Enterprise & Fleet Ops flash -> 4-Pod Hero Mosaic.' },
];

interface DirectorCue { id: string; atMs: number; caption?: string; run: () => void; }

function findTripsByHint(): { tokyoId: string | null; mauiId: string | null } {
  const trips = useTripRegistryStore.getState().getTripsForActiveUser();
  const tokyo = trips.find((t) => /tokyo/i.test(t.title)) ?? trips[1] ?? null;
  const maui = trips.find((t) => /maui/i.test(t.title)) ?? trips[0] ?? null;
  return { tokyoId: tokyo?.tripId ?? null, mauiId: maui?.tripId ?? null };
}

function resolveActForMs(ms: number): DirectorActSpec {
  const clamped = Math.max(0, Math.min(DIRECTOR_DURATION_MS, ms));
  for (let i = DIRECTOR_ACTS.length - 1; i >= 0; i--) {
    if (clamped >= DIRECTOR_ACTS[i].startMs) return DIRECTOR_ACTS[i];
  }
  return DIRECTOR_ACTS[0];
}

export class DirectorChoreographer {
  private rafId: number | null = null;
  private lastRafTs: number | null = null;
  private executedCueIds = new Set<string>();
  private reelIngestedInCycle = false;
  private readonly cues: readonly DirectorCue[];

  constructor() {
    this.cues = this.buildCues();
    commandBus.onCancelGlide((reason) => {
      if (useLayer6Store.getState().director.playing) this.pause(true, reason);
    });
    commandBus.onCommand((cmd) => {
      if ((cmd.source === 'human' || cmd.source === 'voice') && useLayer6Store.getState().director.playing) {
        this.pause(true, cmd.type);
      }
    });
  }

  public start(): void {
    this.cancelLoop();
    this.executedCueIds.clear();
    this.reelIngestedInCycle = false;
    commandBus.setActiveGlide('ai_mcp');
    const act1 = DIRECTOR_ACTS[0];
    useLayer6Store.getState().patchDirector({
      active: true, playing: true, pausedByHuman: false, elapsedMs: 0,
      currentAct: 1, actTitle: act1.title, caption: act1.caption,
    });
    this.runPendingCuesUpTo(0);
    this.scheduleLoop();
  }

  public pause(byHuman = false, _reason?: string): void {
    this.cancelLoop();
    if (commandBus.getActiveGlideSource() === 'ai_mcp') commandBus.setActiveGlide(null);
    useLayer6Store.getState().patchDirector({ playing: false, pausedByHuman: byHuman });
  }

  public resume(): void {
    if (useLayer6Store.getState().director.elapsedMs >= DIRECTOR_DURATION_MS) { this.start(); return; }
    commandBus.setActiveGlide('ai_mcp');
    useLayer6Store.getState().patchDirector({ active: true, playing: true, pausedByHuman: false });
    this.scheduleLoop();
  }

  public stop(): void {
    this.cancelLoop();
    if (commandBus.getActiveGlideSource() === 'ai_mcp') commandBus.setActiveGlide(null);
    this.executedCueIds.clear();
    this.reelIngestedInCycle = false;
    useLayer6Store.getState().patchDirector({
      active: false, playing: false, pausedByHuman: false, cleanCaptureChrome: false, elapsedMs: 0, currentAct: 1,
      actTitle: DIRECTOR_ACTS[0].title, caption: 'Press Cmd+Shift+D to launch the 120s Oasis v2 narrative showcase.',
    });
  }

  public toggleCleanCaptureChrome(): boolean {
    const next = !useLayer6Store.getState().director.cleanCaptureChrome;
    useLayer6Store.getState().patchDirector({ cleanCaptureChrome: next });
    return next;
  }

  public notifyHumanInteraction(reason = 'human_pointer_override'): void {
    commandBus.signalHumanInterrupt();
    if (useLayer6Store.getState().director.playing) this.pause(true, reason);
  }

  public jumpToAct(act: 1 | 2 | 3 | 4 | 5 | 6): void {
    this.seekToMs((DIRECTOR_ACTS.find((a) => a.act === act) ?? DIRECTOR_ACTS[0]).startMs);
  }

  public seekToMs(ms: number): void {
    const clamped = Math.max(0, Math.min(DIRECTOR_DURATION_MS, Math.round(ms)));
    const targetAct = resolveActForMs(clamped);
    this.executedCueIds.clear();
    for (const cue of this.cues) {
      if (cue.atMs < targetAct.startMs) this.executedCueIds.add(cue.id);
    }
    let activeCaption = targetAct.caption;
    for (const cue of this.cues) {
      if (cue.atMs >= targetAct.startMs && cue.atMs <= clamped) {
        this.executedCueIds.add(cue.id);
        if (cue.caption) activeCaption = cue.caption;
        runViewTransition(() => cue.run());
      }
    }
    const done = clamped >= DIRECTOR_DURATION_MS;
    if (done) this.cancelLoop();
    useLayer6Store.getState().patchDirector({
      active: true, elapsedMs: clamped, currentAct: targetAct.act,
      actTitle: targetAct.title, caption: activeCaption, ...(done ? { playing: false } : {}),
    });
  }

  public tick(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) return;
    const dir = useLayer6Store.getState().director;
    if (!dir.active) return;
    const nextMs = Math.min(DIRECTOR_DURATION_MS, Math.round(dir.elapsedMs + deltaMs));
    const actSpec = resolveActForMs(nextMs);
    const cueCaption = this.runPendingCuesUpTo(nextMs);
    const finished = nextMs >= DIRECTOR_DURATION_MS;
    if (finished) this.cancelLoop();
    useLayer6Store.getState().patchDirector({
      elapsedMs: nextMs, currentAct: actSpec.act, actTitle: actSpec.title,
      caption: cueCaption ?? (actSpec.act !== dir.currentAct ? actSpec.caption : dir.caption),
      ...(finished ? { playing: false } : {}),
    });
  }

  private runPendingCuesUpTo(targetMs: number): string | null {
    let latestCaption: string | null = null;
    for (const cue of this.cues) {
      if (!this.executedCueIds.has(cue.id) && cue.atMs <= targetMs) {
        this.executedCueIds.add(cue.id);
        if (cue.caption) latestCaption = cue.caption;
        runViewTransition(() => cue.run());
      }
    }
    return latestCaption;
  }

  private scheduleLoop(): void {
    this.cancelLoop();
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
    this.lastRafTs = null;
    const step = (now: number) => {
      if (!useLayer6Store.getState().director.playing) { this.rafId = null; return; }
      if (this.lastRafTs !== null) {
        const dt = Math.min(250, Math.max(0, now - this.lastRafTs));
        if (dt > 0) this.tick(dt);
      }
      this.lastRafTs = now;
      if (useLayer6Store.getState().director.playing) this.rafId = window.requestAnimationFrame(step);
    };
    this.rafId = window.requestAnimationFrame(step);
  }

  private cancelLoop(): void {
    if (this.rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    this.lastRafTs = null;
  }

  private buildCues(): readonly DirectorCue[] {
    return [
      {
        id: 'act1-entry', atMs: 0, run: () => {
          const reg = useTripRegistryStore.getState(), l6 = useLayer6Store.getState();
          reg.switchUser('user-maya'); reg.setOfflineSimMode(false);
          if (reg.routeMapMode) reg.toggleRouteMapMode();
          reg.setViewMode('planning');
          l6.setRoleConsoleOpen(false); l6.setAdvisorDrawerOpen(false);
          useLayer5Store.getState().setAudibleDrawerOpen(false);
          useSpatialStore.getState().closeCompareOverlay();
          const { tokyoId, mauiId } = findTripsByHint();
          if (tokyoId) reg.switchTrip(tokyoId);
          if (mauiId) reg.switchTrip(mauiId);
          if (!this.reelIngestedInCycle) {
            const p = OMNICHANNEL_PRESETS[0];
            ingestOmnichannelPayload({ sourceKind: p.sourceKind, rawText: p.rawText, sourceUrl: p.sourceUrl, keyframeCaptions: p.keyframeCaptions, sourceLabel: p.label });
            this.reelIngestedInCycle = true;
          }
        },
      },
      {
        id: 'act2-filter-elim', atMs: 18_000, run: () => {
          const sp = useSpatialStore.getState();
          sp.setSearchMode('spotlight', 'ai_mcp');
          sp.updateFilters({ query: 'Maui oceanfront' }, 'ai_mcp');
          const outlier = sp.items[sp.items.length - 1] ?? sp.items[0];
          if (outlier) useLayer4Store.getState().eliminateItemScoped(outlier, 'just_this_one', 'ai_mcp');
        },
      },
      {
        id: 'act2-undo-beat', atMs: 30_000, caption: 'Act 2 · Reversible CommandBus Undo restored dismissed card with 0 layout drift.',
        run: () => { useLayer4Store.getState().undoLastElimination(); },
      },
      {
        id: 'act3-scout-mvc-compare', atMs: 40_000, run: () => {
          const sp = useSpatialStore.getState(), l4 = useLayer4Store.getState();
          l4.updateWallet({ mvcAboundTier: 'Reserve', mvcDeveloperQualifying: true });
          const maui = sp.items.filter((i) => /maui/i.test(`${i.title} ${i.location}`));
          const topA = maui[0] ?? sp.items[0], topB = maui[1] ?? sp.items[1];
          if (topA) void l4.runScoutAudit(topA);
          sp.setCamera({ x: -980, y: -720, scale: 1.48 });
          sp.setCommittedScale(1.48);
          sp.setLodStage('LOD 2B');
          if (topA && topB) sp.openCompareOverlay([topA.id, topB.id]);
        },
      },
      {
        id: 'act4-whisper-flight', atMs: 62_000, run: () => {
          const sp = useSpatialStore.getState();
          sp.closeCompareOverlay();
          useLayer5Store.getState().whisperToOasis({ maxNightlyUsd: 240, pacingNote: 'Alex private comfort cap $240/nt via Shuttle Diplomacy' });
          const flightItem = sp.items.find((i) => i.vertical === 'private_jet') ?? sp.items[0];
          if (flightItem) sp.pinTripSegment(flightItem, { selectedTierName: 'Synced LAX/ORD -> OGG Wave' }, 'ai_mcp');
        },
      },
      {
        id: 'act5-ontrip-audible', atMs: 82_000, run: () => {
          const reg = useTripRegistryStore.getState();
          reg.setViewMode('on_trip');
          if (!reg.routeMapMode) reg.toggleRouteMapMode();
          useLayer5Store.getState().setNowLocked(true);
          reg.setOfflineSimMode(true);
          useLayer5Store.getState().triggerDisruption('weather_washout', 120);
        },
      },
      {
        id: 'act6-advisor-mission-control', atMs: 104_000, run: () => {
          const reg = useTripRegistryStore.getState(), l6 = useLayer6Store.getState();
          useLayer5Store.getState().setAudibleDrawerOpen(false); useLayer5Store.getState().setNowLocked(false);
          reg.setOfflineSimMode(false);
          if (reg.routeMapMode) reg.toggleRouteMapMode();
          reg.setActiveArchetype('travel_agent');
          l6.setAdvisorSubMode('mission_control'); l6.setClientFrontstagePreview(false);
          l6.setAdvisorDrawerOpen(true); l6.triggerPortfolioIropsWave();
        },
      },
      {
        id: 'act6-frontstage-toggle', atMs: 109_000, caption: 'Act 6 · Client Frontstage Preview active — backstage commissions & net margins cryptographically stripped.',
        run: () => { useLayer6Store.getState().setClientFrontstagePreview(true); },
      },
      {
        id: 'act6-flash-vo-enterprise', atMs: 113_000, caption: 'Act 6 · VO Enterprise Yield Studio — Banking/Holding cliffs & 61-day churn villa backfill.',
        run: () => {
          const l6 = useLayer6Store.getState();
          l6.setAdvisorDrawerOpen(false);
          l6.setClientFrontstagePreview(false);
          useTripRegistryStore.getState().setActiveArchetype('vo_ts_vc_company_member');
          l6.setRoleConsoleOpen(true);
        },
      },
      {
        id: 'act6-flash-fleet-ops', atMs: 116_500, caption: 'Act 6 · Oasis Platform & AI Fleet Telemetry — Tier 0/X/Y/Z DAG, Scout >90% savings & 60fps budget.',
        run: () => {
          useTripRegistryStore.getState().setActiveArchetype('oasis_company_member');
          useLayer6Store.getState().setRoleConsoleOpen(true);
        },
      },
      {
        id: 'act6-hero-settle', atMs: DIRECTOR_DURATION_MS, caption: 'Showcase Complete · Settled on 4-Pod Oasis v2 Spatial Planning Hero Mosaic.',
        run: () => {
          const reg = useTripRegistryStore.getState(), sp = useSpatialStore.getState(), l6 = useLayer6Store.getState();
          l6.setRoleConsoleOpen(false); l6.setAdvisorDrawerOpen(false); l6.setAdvisorLedgerOpen(false);
          reg.setActiveArchetype('vo_ts_vc_member'); reg.setViewMode('planning');
          sp.closeCompareOverlay(); sp.updateFilters({ query: '', rings: [] }, 'ai_mcp');
          useGovernanceUiStore.getState().clearGuideHighlights();
          sp.setCamera({ x: -1200, y: -900, scale: 0.92 }); sp.setCommittedScale(0.92); sp.setLodStage('LOD 1');
        },
      },
    ];
  }
}

export const directorChoreographer = new DirectorChoreographer();
