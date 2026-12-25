import { contextBridge, ipcRenderer } from 'electron';
import type { SubscriptionsBridge } from '@oasis/shared';
import type {
  CustomPartnerCartridgeRow,
  SponsoredListingRow,
  SweepstakesEntryRow,
} from './marketplaceStore';
import type {
  SaveCustomCartridgeRequest,
  SaveSponsoredListingRequest,
} from './marketplace/marketplaceIpcHandlers';
import type { ConsentAuditRow, OnboardingStateRow } from './consentOnboardingStore';
import type { SaveOnboardingStateRequest } from './consent/consentIpcHandlers';
import type { SpeechEvent } from './speech/speechIpcHandlers';

export interface OasisDesktopBridge {
  readonly isDesktop: true;
  readonly platform: NodeJS.Platform;
  db: {
    getMeta: () => Promise<{ dbPath: string; userVersion: number; journalMode: string }>;
    listUsers: () => Promise<unknown[]>;
    upsertUser: (user: unknown) => Promise<{ ok: boolean }>;
    listWorkspaces: (userId?: string) => Promise<unknown[]>;
    upsertWorkspace: (ws: unknown) => Promise<{ ok: boolean }>;
    deleteWorkspace: (tripId: string) => Promise<{ ok: boolean }>;
    saveShortlist: (req: { tripId: string; shortlistIds: string[] }) => Promise<{ ok: boolean }>;
    loadShortlist: (tripId: string) => Promise<string[]>;
    saveCrdtSnapshot: (req: {
      tripId: string;
      docScope: 'public_room' | 'advisor_backstage' | 'pairwise_dm';
      docId: string;
      base64: string;
    }) => Promise<{ ok: boolean }>;
    loadCrdtSnapshot: (req: {
      tripId: string;
      docScope: 'public_room' | 'advisor_backstage' | 'pairwise_dm';
      docId: string;
    }) => Promise<string | null>;
    appendTelemetry: (ev: unknown) => Promise<{ ok: boolean }>;
    listTelemetry: (limit?: number) => Promise<unknown[]>;
  };
  skills: {
    getInfo: () => Promise<{ skillsRoot: string; exists: boolean; fileCount: number; files: string[] }>;
    readFile: (relPath: string) => Promise<string | null>;
  };
  relay: {
    getLocalInfo: () => Promise<{ wsUrl: string; httpUrl: string } | null>;
  };
  ai: {
    listAccounts: () => Promise<unknown>;
    createAccount: (input: unknown) => Promise<unknown>;
    removeAccount: (accountId: string) => Promise<unknown>;
    setSecret: (secretId: string, value: string) => Promise<unknown>;
    runHealthCheck: () => Promise<unknown>;
    invokeGovernance: (req: unknown) => Promise<unknown>;
    startSignInRelay: () => Promise<unknown>;
  };
  subscriptions: SubscriptionsBridge;
  mcp: {
    listTools: () => Promise<unknown[]>;
    callTool: (req: { toolName: string; args?: Record<string, unknown>; context?: unknown }) => Promise<unknown>;
    getServerInfo: () => Promise<unknown>;
  };
  share: {
    parseLink: (input: string | { url: string; forward?: boolean }) => Promise<unknown>;
    submitClipboard: (req?: { text?: string; title?: string; kind?: string }) => Promise<unknown>;
    onIncomingShare: (handler: (payload: unknown) => void) => () => void;
  };
  scout: {
    status: () => Promise<unknown>;
    inspectUrl: (req: { itemId?: string; url: string; subTriggers?: string[]; rawHtmlOverride?: string }) => Promise<unknown>;
    enqueueTask: (req: unknown) => Promise<unknown>;
    setHumanAssist: (req: boolean | { visible: boolean; resume?: boolean; cleanHtmlAfterSolve?: string }) => Promise<unknown>;
    setTokenBudget: (req: number | { tokensPerMinute: number }) => Promise<unknown>;
  };
  travel: {
    hydrateLod3Offer: (req: unknown) => Promise<unknown>;
    cancelHydration: (req?: string | { itemId?: string }) => Promise<unknown>;
    probeDuffelHealth: () => Promise<unknown>;
    searchPlaces: (req: { query: string; lat?: number; lng?: number; radiusKm?: number }) => Promise<unknown>;
  };
  comms: {
    listLogs: (tripId: string) => Promise<unknown[]>;
    saveLogs: (req: { tripId: string; entries: unknown[] }) => Promise<unknown>;
    saveExportArtifact: (req: { fileName: string; content: string }) => Promise<unknown>;
  };
  vault: {
    wrapMasterKey: (
      req: string | { userId?: string; keyId?: string; masterKeyBase64?: string; masterKey?: string },
    ) => Promise<unknown>;
    unwrapMasterKey: (req?: string | { userId?: string; secretId?: string }) => Promise<unknown>;
    saveItem: (item: unknown) => Promise<unknown>;
    listItems: (
      req: string | { userId: string; category?: 'login' | 'card' | 'gift_card' | 'loyalty' },
    ) => Promise<unknown[]>;
    deleteItem: (req: string | { itemId: string }) => Promise<unknown>;
  };
  auth: {
    saveSession: (session: unknown) => Promise<unknown>;
    listSessions: (req?: string | { userId?: string }) => Promise<unknown[]>;
    revokeAllSessions: (req: string | { userId: string }) => Promise<unknown>;
  };
  invites: {
    save: (invite: unknown) => Promise<unknown>;
    list: (req?: string | { tripId?: string }) => Promise<unknown[]>;
    accept: (req: { inviteId: string; userId: string }) => Promise<unknown>;
  };
  push: {
    notify: (req: {
      id?: string;
      title: string;
      body: string;
      category?: string;
      tripId?: string;
      urgent?: boolean;
      silent?: boolean;
    }) => Promise<unknown>;
    listHistory: () => Promise<unknown[]>;
  };
  connectors: {
    list: (req?: string | { kind?: string }) => Promise<unknown[]>;
    save: (connector: unknown) => Promise<unknown>;
    delete: (req: string | { connectorId: string }) => Promise<unknown>;
    syncAwardWallet: () => Promise<unknown>;
  };
  fleet: {
    listNodes: () => Promise<unknown[]>;
    saveNode: (node: unknown) => Promise<unknown>;
  };
  stripe: {
    saveIntent: (intent: unknown) => Promise<unknown>;
    listIntents: (req?: string | { orderId?: string }) => Promise<unknown[]>;
    updateIntentStatus: (req: { intentId: string; status: string }) => Promise<unknown>;
    hasLiveKey: () => Promise<boolean>;
  };
  gaze: {
    saveCalibration: (record: unknown) => Promise<unknown>;
    loadCalibration: (req?: string | { displayKey?: string }) => Promise<unknown>;
  };
  digitalLife: {
    listConnections: (req?: 'inbox' | 'calendar' | { kind?: 'inbox' | 'calendar' }) => Promise<unknown[]>;
    saveConnection: (record: unknown) => Promise<unknown>;
    deleteConnection: (req: string | { connectionId: string }) => Promise<unknown>;
  };
  telecom: {
    hasLiveCredentials: () => Promise<{
      twilio: boolean;
      livekitSip: boolean;
      resend: boolean;
      postmark: boolean;
    }>;
    dispatchVoice: (req: unknown) => Promise<unknown>;
    dispatchEmail: (req: unknown) => Promise<unknown>;
  };
  memories: {
    saveJournal: (record: unknown) => Promise<unknown>;
    loadJournal: (req: string | { tripId: string }) => Promise<unknown>;
  };
  marketplace: {
    listListings: (req?: string | { tripId?: string }) => Promise<SponsoredListingRow[]>;
    saveListing: (
      record: SaveSponsoredListingRequest,
    ) => Promise<{ ok: boolean; listingId?: string; listing?: SponsoredListingRow; error?: string }>;
    deleteListing: (
      req: string | { listingId: string },
    ) => Promise<{ ok: boolean; listingId?: string; deleted: boolean; error?: string }>;
    saveSweepstakesEntry: (
      record: Partial<SweepstakesEntryRow>,
    ) => Promise<{ ok: boolean; entryId?: string; entry?: SweepstakesEntryRow; error?: string }>;
    listSweepstakesEntries: (req?: string | { tripId?: string }) => Promise<SweepstakesEntryRow[]>;
  };
  cartridges: {
    listCustom: () => Promise<CustomPartnerCartridgeRow[]>;
    saveCustom: (
      record: SaveCustomCartridgeRequest,
    ) => Promise<{ ok: boolean; overlayId?: string; cartridge?: CustomPartnerCartridgeRow; error?: string }>;
    deleteCustom: (
      req: string | { overlayId: string },
    ) => Promise<{ ok: boolean; overlayId?: string; deleted: boolean; error?: string }>;
  };
  consent: {
    appendAudit: (
      record: Partial<ConsentAuditRow>,
    ) => Promise<{ ok: boolean; auditId?: string; audit?: ConsentAuditRow; error?: string }>;
    listAudit: (req?: string | { userId?: string; limit?: number }) => Promise<ConsentAuditRow[]>;
    getLatest: (req: string | { userId: string }) => Promise<Record<string, boolean>>;
  };
  onboarding: {
    saveState: (
      record: SaveOnboardingStateRequest,
    ) => Promise<{ ok: boolean; userId?: string; state?: OnboardingStateRow; error?: string }>;
    loadState: (req: string | { userId: string }) => Promise<OnboardingStateRow | null>;
  };
  speech: {
    available: () => Promise<boolean>;
    start: (locale: string) => Promise<{ ok: boolean; code?: string }>;
    stop: () => Promise<void>;
    hear: (on: boolean) => Promise<void>;
    onEvent: (handler: (event: SpeechEvent) => void) => () => void;
  };
  onDeepLink: (handler: (url: string) => void) => () => void;
}

/** For what only the person may start. The page has no other way to reach `ipcRenderer`. */
const fromClick = <T>(run: () => Promise<T>): Promise<T> =>
  navigator.userActivation.isActive ? run() : Promise.reject(new Error('This needs a click.'));

const bridge: OasisDesktopBridge = {
  isDesktop: true,
  platform: process.platform,
  db: {
    getMeta: () => ipcRenderer.invoke('oasis:db:getMeta'),
    listUsers: () => ipcRenderer.invoke('oasis:db:listUsers'),
    upsertUser: (user) => ipcRenderer.invoke('oasis:db:upsertUser', user),
    listWorkspaces: (userId) => ipcRenderer.invoke('oasis:db:listWorkspaces', userId),
    upsertWorkspace: (ws) => ipcRenderer.invoke('oasis:db:upsertWorkspace', ws),
    deleteWorkspace: (tripId) => ipcRenderer.invoke('oasis:db:deleteWorkspace', tripId),
    saveShortlist: (req) => ipcRenderer.invoke('oasis:db:saveShortlist', req),
    loadShortlist: (tripId) => ipcRenderer.invoke('oasis:db:loadShortlist', tripId),
    saveCrdtSnapshot: (req) => ipcRenderer.invoke('oasis:db:saveCrdtSnapshot', req),
    loadCrdtSnapshot: (req) => ipcRenderer.invoke('oasis:db:loadCrdtSnapshot', req),
    appendTelemetry: (ev) => ipcRenderer.invoke('oasis:db:appendTelemetry', ev),
    listTelemetry: (limit) => ipcRenderer.invoke('oasis:db:listTelemetry', limit),
  },
  skills: {
    getInfo: () => ipcRenderer.invoke('oasis:skills:getInfo'),
    readFile: (relPath) => ipcRenderer.invoke('oasis:skills:readFile', relPath),
  },
  relay: {
    getLocalInfo: () => ipcRenderer.invoke('oasis:relay:getLocalInfo'),
  },
  ai: {
    listAccounts: () => ipcRenderer.invoke('oasis:ai:listAccounts'),
    createAccount: (input) => ipcRenderer.invoke('oasis:ai:createAccount', input),
    removeAccount: (accountId) => ipcRenderer.invoke('oasis:ai:removeAccount', accountId),
    setSecret: (secretId, value) => ipcRenderer.invoke('oasis:ai:setSecret', { id: secretId, value }),
    runHealthCheck: () => ipcRenderer.invoke('oasis:ai:runHealthCheck'),
    invokeGovernance: (req) => ipcRenderer.invoke('oasis:ai:invokeGovernance', req),
    startSignInRelay: () => ipcRenderer.invoke('oasis:ai:startSignInRelay'),
  },
  subscriptions: {
    list: () => ipcRenderer.invoke('oasis:subscriptions:list'),
    refresh: (id) => ipcRenderer.invoke('oasis:subscriptions:refresh', id),
    connect: (id) => fromClick(() => ipcRenderer.invoke('oasis:subscriptions:connect', id)),
    disconnect: (id) => ipcRenderer.invoke('oasis:subscriptions:disconnect', id),
    installConnector: (id) => fromClick(() => ipcRenderer.invoke('oasis:subscriptions:installConnector', id)),
    efforts: (id, modelId) => ipcRenderer.invoke('oasis:subscriptions:efforts', id, modelId),
    prewarm: (choice) => ipcRenderer.invoke('oasis:subscriptions:prewarm', choice),
    prompt: (req) => ipcRenderer.invoke('oasis:subscriptions:prompt', req),
    cancel: (requestId) => ipcRenderer.invoke('oasis:subscriptions:cancel', requestId),
    onChunk: (handler) => {
      const listener = (_ev: Electron.IpcRendererEvent, chunk: { requestId: string; text: string }) => handler(chunk);
      ipcRenderer.on('oasis:subscriptions:chunk', listener);
      return () => {
        ipcRenderer.removeListener('oasis:subscriptions:chunk', listener);
      };
    },
  },
  mcp: {
    listTools: () => ipcRenderer.invoke('oasis:mcp:listTools'),
    callTool: (req) => ipcRenderer.invoke('oasis:mcp:callTool', req),
    getServerInfo: () => ipcRenderer.invoke('oasis:mcp:getServerInfo'),
  },
  share: {
    parseLink: (input) => ipcRenderer.invoke('oasis:share:parseLink', input),
    submitClipboard: (req) => ipcRenderer.invoke('oasis:share:submitClipboard', req),
    onIncomingShare: (handler) => {
      const listener = (_ev: Electron.IpcRendererEvent, payload: unknown) => handler(payload);
      ipcRenderer.on('oasis:share:incoming', listener);
      return () => ipcRenderer.removeListener('oasis:share:incoming', listener);
    },
  },
  scout: {
    status: () => ipcRenderer.invoke('oasis:scout:status'),
    inspectUrl: (req) => ipcRenderer.invoke('oasis:scout:inspectUrl', req),
    enqueueTask: (req) => ipcRenderer.invoke('oasis:scout:enqueueTask', req),
    setHumanAssist: (req) => ipcRenderer.invoke('oasis:scout:setHumanAssist', req),
    setTokenBudget: (req) => ipcRenderer.invoke('oasis:scout:setTokenBudget', req),
  },
  travel: {
    hydrateLod3Offer: (req) => ipcRenderer.invoke('oasis:travel:hydrateLod3Offer', req),
    cancelHydration: (req) => ipcRenderer.invoke('oasis:travel:cancelHydration', req),
    probeDuffelHealth: () => ipcRenderer.invoke('oasis:travel:probeDuffelHealth'),
    searchPlaces: (req) => ipcRenderer.invoke('oasis:travel:searchPlaces', req),
  },
  comms: {
    listLogs: (tripId) => ipcRenderer.invoke('oasis:comms:listLogs', tripId),
    saveLogs: (req) => ipcRenderer.invoke('oasis:comms:saveLogs', req),
    saveExportArtifact: (req) => ipcRenderer.invoke('oasis:comms:saveExportArtifact', req),
  },
  vault: {
    wrapMasterKey: (req) => ipcRenderer.invoke('oasis:vault:wrapMasterKey', req),
    unwrapMasterKey: (req) => ipcRenderer.invoke('oasis:vault:unwrapMasterKey', req),
    saveItem: (item) => ipcRenderer.invoke('oasis:vault:saveItem', item),
    listItems: (req) => ipcRenderer.invoke('oasis:vault:listItems', req),
    deleteItem: (req) => ipcRenderer.invoke('oasis:vault:deleteItem', req),
  },
  auth: {
    saveSession: (session) => ipcRenderer.invoke('oasis:auth:saveSession', session),
    listSessions: (req) => ipcRenderer.invoke('oasis:auth:listSessions', req),
    revokeAllSessions: (req) => ipcRenderer.invoke('oasis:auth:revokeAllSessions', req),
  },
  invites: {
    save: (invite) => ipcRenderer.invoke('oasis:invites:save', invite),
    list: (req) => ipcRenderer.invoke('oasis:invites:list', req),
    accept: (req) => ipcRenderer.invoke('oasis:invites:accept', req),
  },
  push: {
    notify: (req) => ipcRenderer.invoke('oasis:push:notify', req),
    listHistory: () => ipcRenderer.invoke('oasis:push:listHistory'),
  },
  connectors: {
    list: (req) => ipcRenderer.invoke('oasis:connectors:list', req),
    save: (connector) => ipcRenderer.invoke('oasis:connectors:save', connector),
    delete: (req) => ipcRenderer.invoke('oasis:connectors:delete', req),
    syncAwardWallet: () => ipcRenderer.invoke('oasis:connectors:syncAwardWallet'),
  },
  fleet: {
    listNodes: () => ipcRenderer.invoke('oasis:fleet:listNodes'),
    saveNode: (node) => ipcRenderer.invoke('oasis:fleet:saveNode', node),
  },
  stripe: {
    saveIntent: (intent) => ipcRenderer.invoke('oasis:stripe:saveIntent', intent),
    listIntents: (req) => ipcRenderer.invoke('oasis:stripe:listIntents', req),
    updateIntentStatus: (req) => ipcRenderer.invoke('oasis:stripe:updateIntentStatus', req),
    hasLiveKey: () => ipcRenderer.invoke('oasis:stripe:hasLiveKey'),
  },
  gaze: {
    saveCalibration: (record) => ipcRenderer.invoke('oasis:gaze:saveCalibration', record),
    loadCalibration: (req) => ipcRenderer.invoke('oasis:gaze:loadCalibration', req),
  },
  digitalLife: {
    listConnections: (req) => ipcRenderer.invoke('oasis:digitalLife:listConnections', req),
    saveConnection: (record) => ipcRenderer.invoke('oasis:digitalLife:saveConnection', record),
    deleteConnection: (req) => ipcRenderer.invoke('oasis:digitalLife:deleteConnection', req),
  },
  telecom: {
    hasLiveCredentials: () => ipcRenderer.invoke('oasis:telecom:hasLiveCredentials'),
    dispatchVoice: (req) => ipcRenderer.invoke('oasis:telecom:dispatchVoice', req),
    dispatchEmail: (req) => ipcRenderer.invoke('oasis:telecom:dispatchEmail', req),
  },
  memories: {
    saveJournal: (record) => ipcRenderer.invoke('oasis:memories:saveJournal', record),
    loadJournal: (req) => ipcRenderer.invoke('oasis:memories:loadJournal', req),
  },
  marketplace: {
    listListings: (req) => ipcRenderer.invoke('oasis:marketplace:listListings', req),
    saveListing: (record) => ipcRenderer.invoke('oasis:marketplace:saveListing', record),
    deleteListing: (req) => ipcRenderer.invoke('oasis:marketplace:deleteListing', req),
    saveSweepstakesEntry: (record) => ipcRenderer.invoke('oasis:marketplace:saveSweepstakesEntry', record),
    listSweepstakesEntries: (req) => ipcRenderer.invoke('oasis:marketplace:listSweepstakesEntries', req),
  },
  cartridges: {
    listCustom: () => ipcRenderer.invoke('oasis:cartridges:listCustom'),
    saveCustom: (record) => ipcRenderer.invoke('oasis:cartridges:saveCustom', record),
    deleteCustom: (req) => ipcRenderer.invoke('oasis:cartridges:deleteCustom', req),
  },
  consent: {
    appendAudit: (record) => ipcRenderer.invoke('oasis:consent:appendAudit', record),
    listAudit: (req) => ipcRenderer.invoke('oasis:consent:listAudit', req),
    getLatest: (req) => ipcRenderer.invoke('oasis:consent:getLatest', req),
  },
  onboarding: {
    saveState: (record) => ipcRenderer.invoke('oasis:onboarding:saveState', record),
    loadState: (req) => ipcRenderer.invoke('oasis:onboarding:loadState', req),
  },
  speech: {
    available: () => ipcRenderer.invoke('oasis:speech:available'),
    start: (locale) => ipcRenderer.invoke('oasis:speech:start', locale),
    stop: () => ipcRenderer.invoke('oasis:speech:stop'),
    hear: (on) => ipcRenderer.invoke('oasis:speech:hear', on),
    onEvent: (handler) => {
      const listener = (_ev: Electron.IpcRendererEvent, event: SpeechEvent) => handler(event);
      ipcRenderer.on('oasis:speech:event', listener);
      return () => ipcRenderer.removeListener('oasis:speech:event', listener);
    },
  },
  onDeepLink: (handler) => {
    const listener = (_ev: Electron.IpcRendererEvent, url: string) => handler(url);
    ipcRenderer.on('oasis:deeplink', listener);
    return () => ipcRenderer.removeListener('oasis:deeplink', listener);
  },
};

contextBridge.exposeInMainWorld('oasisDesktop', bridge);
