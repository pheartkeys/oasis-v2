import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, Menu, safeStorage, shell } from 'electron';
import { CompanionRelayServer } from '@oasis/companion-relay';
import { AccountHomeManager } from './ai/accountHomeManager';
import { registerAiIpcHandlers } from './ai/aiIpcHandlers';
import { SecretStorageVault } from './ai/secretStorage';
import { listFilesRecursive, registerDesktopIpcHandlers } from './ipcHandlers';
import { registerMcpIpcHandlers } from './mcp/mcpIpcHandlers';
import { OasisMcpServer } from './mcp/oasisMcpServer';
import {
  initMacosQuickShareTray,
  parseOasisShareDeepLink,
  type OasisSharePayload,
  type QuickShareTrayHandle,
} from './share/macosShareBridge';
import { registerCommsIpcHandlers } from './comms/commsIpcHandlers';
import { registerScoutIpcHandlers } from './scout/scoutIpcHandlers';
import { ScoutBotComputer } from './scout/scoutBotComputer';
import { registerShareIpcHandlers } from './share/shareIpcHandlers';
import { registerSpeechIpcHandlers } from './speech/speechIpcHandlers';
import { OasisSqliteStore } from './sqliteStore';
import { AuthVaultSqliteStore } from './authVaultStore';
import { ConnectorsFleetSqliteStore } from './connectorsFleetStore';
import { registerConnectorsIpcHandlers } from './connectors/connectorsIpcHandlers';
import { DigitalLifeSqliteStore } from './digitalLifeStore';
import { MarketplaceSqliteStore } from './marketplaceStore';
import { registerMarketplaceIpcHandlers } from './marketplace/marketplaceIpcHandlers';
import { ConsentOnboardingSqliteStore } from './consentOnboardingStore';
import { registerConsentAndOnboardingIpcHandlers } from './consent/consentIpcHandlers';
import { registerSubscriptionsIpcHandlers } from './subscriptions/subscriptionsIpcHandlers';
import { registerTelecomAndDigitalLifeIpcHandlers } from './telecom/telecomIpcHandlers';
import { registerTravelIpcHandlers } from './travel/travelIpcHandlers';
import { registerVaultIpcHandlers } from './vault/vaultIpcHandlers';
import { guardIpc, guardWindow } from './windowGuard';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
/** The web address or file the main window shows. */
const page = process.env.ELECTRON_START_URL || path.resolve(__dirname, '../dist/index.html');

let mainWindow: BrowserWindow | null = null;
let sqliteStore: OasisSqliteStore | null = null;
let embeddedRelay: CompanionRelayServer | null = null;
let relayInfo: { wsUrl: string; httpUrl: string } | null = null;
let mcpServer: OasisMcpServer | null = null;
let aiDispose: (() => Promise<void>) | null = null;
let subscriptionsDispose: (() => void) | null = null;
let trayHandle: QuickShareTrayHandle | null = null;
let scoutComputer: ScoutBotComputer | null = null;

function resolvePackagedSkillsRoot(): string {
  const candidates = [
    path.join(process.resourcesPath, 'skills/oasis-trip-orchestrator'),
    path.resolve(__dirname, '../skills/oasis-trip-orchestrator'),
    path.resolve(process.cwd(), 'skills/oasis-trip-orchestrator'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'SKILL.md'))) return dir;
  }
  return candidates[0];
}

function sendShareToRenderer(payload: OasisSharePayload): void {
  mainWindow?.webContents.send('oasis:share:incoming', payload);
}

function buildNativeMenu(): void {
  if (process.platform !== 'darwin') return;
  const menu = Menu.buildFromTemplate([
    { label: 'Oasis', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'quit' }] },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    {
      label: 'Workspaces',
      submenu: [
        {
          label: 'New Trip Workspace',
          accelerator: 'CmdOrCtrl+N',
          click: () => mainWindow?.webContents.send('oasis:deeplink', 'oasis://action/new-trip'),
        },
      ],
    },
    {
      label: 'Demo',
      submenu: [
        {
          label: 'Start / Pause 120s Narrative Showcase',
          accelerator: 'CmdOrCtrl+Shift+D',
          click: () => mainWindow?.webContents.send('oasis:deeplink', 'oasis://action/toggle-director'),
        },
        {
          label: 'Toggle Clean Capture Chrome',
          accelerator: 'CmdOrCtrl+Shift+H',
          click: () => mainWindow?.webContents.send('oasis:deeplink', 'oasis://action/toggle-clean-chrome'),
        },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

function createMainWindow(): void {
  const isSmoke = process.env.OASIS_SMOKE_TEST === '1';
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 680,
    show: !isSmoke,
    backgroundColor: '#e4eaf0',
    vibrancy: process.platform === 'darwin' ? 'under-window' : undefined,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: process.platform === 'darwin' ? { x: 24, y: 18 } : undefined,
    webPreferences: {
      preload: path.resolve(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  });

  guardWindow(mainWindow.webContents, page, (url) => void shell.openExternal(url));
  mainWindow.webContents.on('console-message', (ev) => {
    if (ev.level === 'error') {
      console.error(`[OASIS_RENDERER_ERROR] ${ev.message}`);
    }
  });
  mainWindow.webContents.on('did-fail-load', (_ev, code, desc, url) => {
    console.error(`[OASIS_RENDERER_ERROR] did-fail-load (${code}): ${desc} [${url}]`);
  });
  mainWindow.webContents.on('did-finish-load', () => {
    if (isSmoke) {
      console.log('[OASIS_SMOKE] did-finish-load');
      setTimeout(() => {
        try {
          sqliteStore?.close();
        } catch {
          // ignore close errors during smoke teardown
        }
        app.exit(0);
        process.exit(0);
      }, 200);
    }
  });

  if (process.env.ELECTRON_START_URL) void mainWindow.loadURL(page);
  else void mainWindow.loadFile(page);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Headless MCP JSON-RPC 2.0 `--mcp-stdio` mode
if (process.argv.includes('--mcp-stdio')) {
  const stdioServer = new OasisMcpServer();
  stdioServer.startStdio();
} else {
  app.setAsDefaultProtocolClient('oasis');

  app.on('open-url', (event, url) => {
    event.preventDefault();
    const sharePayload = parseOasisShareDeepLink(url);
    if (sharePayload) sendShareToRenderer(sharePayload);
    mainWindow?.webContents.send('oasis:deeplink', url);
  });

  app.whenReady().then(async () => {
    const isSmoke = process.env.OASIS_SMOKE_TEST === '1';
    const useEphemeralPorts = isSmoke || process.env.OASIS_E2E_TEST === '1';
    const userDataDir = process.env.OASIS_SMOKE_USER_DATA || app.getPath('userData');
    const dbPath = path.join(userDataDir, 'oasis-v2.sqlite');

    sqliteStore = new OasisSqliteStore(dbPath);
    const skillsRoot = resolvePackagedSkillsRoot();
    const skillFiles = listFilesRecursive(skillsRoot);
    const skillExists = fs.existsSync(path.join(skillsRoot, 'SKILL.md'));

    if (isSmoke) {
      console.log(
        `[OASIS_SMOKE] sqlite_ready=${dbPath} user_version=${sqliteStore.getUserVersion()} journal_mode=${sqliteStore.getJournalMode()}`,
      );
      console.log(`[OASIS_SMOKE] skills_root=${skillsRoot} exists=${skillExists} files=${skillFiles.length}`);
    }

    try {
      embeddedRelay = new CompanionRelayServer();
      const started = await embeddedRelay.start(useEphemeralPorts ? 0 : 3848, '127.0.0.1');
      relayInfo = { wsUrl: started.wsUrl, httpUrl: started.httpUrl };
    } catch {
      relayInfo = null;
    }

    const vault = new SecretStorageVault(userDataDir, safeStorage);
    const authVaultStore = new AuthVaultSqliteStore(sqliteStore);
    const connectorsFleetStore = new ConnectorsFleetSqliteStore(sqliteStore);
    const digitalLifeStore = new DigitalLifeSqliteStore(sqliteStore);
    const marketplaceStore = new MarketplaceSqliteStore(sqliteStore);
    const consentOnboardingStore = new ConsentOnboardingSqliteStore(sqliteStore);
    const homeManager = new AccountHomeManager(userDataDir);

    guardIpc(ipcMain, page);
    registerDesktopIpcHandlers({ db: sqliteStore, skillsRoot, getRelayInfo: () => relayInfo });
    registerVaultIpcHandlers({ ipcMain, authVaultStore, vault, isSmoke });
    registerConnectorsIpcHandlers({ ipcMain, store: connectorsFleetStore, vault, isSmoke });
    registerTelecomAndDigitalLifeIpcHandlers({ ipcMain, store: digitalLifeStore, vault, isSmoke });
    registerMarketplaceIpcHandlers({ ipcMain, store: marketplaceStore });
    registerConsentAndOnboardingIpcHandlers({ ipcMain, store: consentOnboardingStore });
    const aiReg = registerAiIpcHandlers({ db: sqliteStore, vault, homeManager, skillsRoot, page });
    aiDispose = aiReg.dispose;
    subscriptionsDispose = registerSubscriptionsIpcHandlers({ ipcMain, userDataDir, page }).dispose;

    mcpServer = new OasisMcpServer();
    try {
      await mcpServer.startHttpSse(useEphemeralPorts ? 0 : 3849, '127.0.0.1');
    } catch {
      // Non-fatal if loopback port already bound by sibling desktop instance
    }
    registerMcpIpcHandlers({ mcpServer });
    registerShareIpcHandlers({ sendShareToRenderer });
    registerSpeechIpcHandlers({ ipcMain, app });

    // Lazy Sandboxed Scout Workbot (instantiates BrowserWindow strictly on first live inspectUrl)
    scoutComputer = new ScoutBotComputer({ userDataDir });
    registerScoutIpcHandlers(ipcMain, scoutComputer);
    registerTravelIpcHandlers(ipcMain, vault);
    registerCommsIpcHandlers(ipcMain, sqliteStore, userDataDir);

    if (!isSmoke) {
      trayHandle = initMacosQuickShareTray({
        onSharePayload: sendShareToRenderer,
        onNewTrip: () => mainWindow?.webContents.send('oasis:deeplink', 'oasis://action/new-trip'),
      });
    }

    buildNativeMenu();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    scoutComputer?.destroy();
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', async () => {
    subscriptionsDispose?.(); // First: quitting doesn't wait for anything after an await.
    scoutComputer?.destroy();
    trayHandle?.destroy();
    if (aiDispose) await aiDispose();
    if (mcpServer) await mcpServer.stop();
    if (embeddedRelay) await embeddedRelay.stop();
    if (sqliteStore) sqliteStore.close();
  });
}
