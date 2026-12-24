import {
  createDefaultSaliencePolicy,
  EphemeralPresenceHub,
  getArchetypeProfile,
  MultiDocTripRoom,
  type AxisKey,
  type CameraState,
  type CrdtActor,
  type EnclaveSanitizedPolicy,
  type LodStage,
  type MosaicItem,
  type ScenarioBranchRecord,
  type SearchFilters,
  type SearchMode,
  type TripDnaV2,
  type TripSegment,
  type ViewMode,
} from '@oasis/shared';
import { CrdtClientTransport } from '../pwa/mobilePairing';
import { defaultOfflineVault } from '../pwa/offlineVault';
import type { StarterTripSeed } from './tripSeeds';

export interface TripWatcherAlert {
  id: string;
  tripId: string;
  kind: 'price_drop' | 'banking_cliff' | 'churn_match';
  message: string;
  createdAt: number;
}

export interface ScenarioBranchComparison {
  branchA: ScenarioBranchRecord;
  branchB: ScenarioBranchRecord;
  sharedItemIds: string[];
  onlyInA: TripSegment[];
  onlyInB: TripSegment[];
  netCostA: number;
  netCostB: number;
  costDelta: number;
}

export const DEFAULT_TRIP_FILTERS: SearchFilters = {
  query: '',
  verticals: [],
  rings: [],
  maxPrice: null,
  onlyStepFree: false,
  onlyCabinPetOk: false,
  onlyFastWifi: false,
  onlyRefundable: false,
};

/**
 * Isolated per-trip concurrent runtime stored inside `Map<TripId, TripRuntime>`.
 * Background watchers, CRDT sync, and scenario branches run independently of active view.
 */
export class TripRuntime {
  public readonly tripId: string;
  public readonly ownerUserId: string;
  public title: string;
  public destination: string;
  public dates: string;
  public tripDna: TripDnaV2;
  public saliencePolicy: EnclaveSanitizedPolicy;
  public xAxis: AxisKey;
  public yAxis: AxisKey;
  public effectiveCostMode: boolean;
  public searchMode: SearchMode;
  public filters: SearchFilters;
  public eliminatedIds: string[];
  public shortlistIds: string[];
  /** Cards loaded past the edge of this trip's mosaic. */
  public horizonItems: MosaicItem[] = [];
  public camera: CameraState;
  public committedScale: number;
  public lodStage: LodStage;
  public viewMode: ViewMode;
  public routeMapMode: boolean;
  public partnerScope: 'open_market_plus_member' | 'member_portfolio_only';
  public activeBranchId: string;
  public readonly multiDoc: MultiDocTripRoom;
  public readonly presence: EphemeralPresenceHub;
  public readonly transport: CrdtClientTransport;
  public watcherAlerts: TripWatcherAlert[] = [];

  constructor(seed: StarterTripSeed, actor: CrdtActor) {
    this.tripId = seed.tripId;
    this.ownerUserId = actor.peerId;
    this.title = seed.title;
    this.destination = seed.destination;
    this.dates = seed.dates;
    this.tripDna = seed.tripDna;
    const arch = getArchetypeProfile(seed.tripDna.userArchetype);
    this.saliencePolicy = createDefaultSaliencePolicy();
    this.xAxis = arch.defaultXAxis;
    this.yAxis = arch.defaultYAxis;
    this.effectiveCostMode = arch.defaultEffectiveCostMode;
    this.searchMode = 'reflow';
    this.filters = { ...DEFAULT_TRIP_FILTERS, query: seed.queryFilter };
    this.eliminatedIds = [];
    this.shortlistIds = [];
    this.camera = { x: -1200, y: -900, scale: 0.92 };
    this.committedScale = 0.92;
    this.lodStage = 'LOD 1';
    this.viewMode = seed.tripDna.userArchetype === 'travel_agent' ? 'advisor_pro' : 'planning';
    this.routeMapMode = false;
    this.partnerScope = 'open_market_plus_member';
    this.activeBranchId = 'main';

    this.multiDoc = new MultiDocTripRoom({
      tripId: seed.tripId,
      title: seed.title,
      destination: seed.destination,
      dates: seed.dates,
      constitution: seed.tripDna.tripConstitution,
      initialSegments: seed.initialSegments,
    });
    this.presence = new EphemeralPresenceHub(25);
    this.transport = new CrdtClientTransport({
      room: this.multiDoc,
      actor,
      vault: defaultOfflineVault,
      onWatcherAlert: (alert) => {
        this.watcherAlerts.unshift({
          id: alert.id,
          tripId: this.tripId,
          kind: (alert.kind as TripWatcherAlert['kind']) ?? 'price_drop',
          message: alert.message,
          createdAt: Date.now(),
        });
      },
      onPresence: (peer) => this.presence.upsertRemotePeer(peer),
    });
  }

  public getBranches(): ScenarioBranchRecord[] {
    return Object.values(this.multiDoc.getPublicSnapshot().branches).sort(
      (a, b) => a.createdAt - b.createdAt,
    );
  }

  public getActiveBranch(): ScenarioBranchRecord {
    const snap = this.multiDoc.getPublicSnapshot();
    return snap.branches[this.activeBranchId] ?? snap.branches.main;
  }

  public dispose(): void {
    this.transport.dispose();
    this.presence.dispose();
    this.multiDoc.destroy();
  }
}
