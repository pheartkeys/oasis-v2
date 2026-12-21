import { contextBridge, ipcRenderer } from 'electron';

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
  onDeepLink: (handler: (url: string) => void) => () => void;
}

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
  onDeepLink: (handler) => {
    const listener = (_ev: Electron.IpcRendererEvent, url: string) => handler(url);
    ipcRenderer.on('oasis:deeplink', listener);
    return () => ipcRenderer.removeListener('oasis:deeplink', listener);
  },
};

contextBridge.exposeInMainWorld('oasisDesktop', bridge);
