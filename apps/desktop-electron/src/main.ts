import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, Menu } from 'electron';
import { CompanionRelayServer } from '@oasis/companion-relay';
import { listFilesRecursive, registerDesktopIpcHandlers } from './ipcHandlers';
import { OasisSqliteStore } from './sqliteStore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;
let sqliteStore: OasisSqliteStore | null = null;
let embeddedRelay: CompanionRelayServer | null = null;
let relayInfo: { wsUrl: string; httpUrl: string } | null = null;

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

function buildNativeMenu(): void {
  if (process.platform !== 'darwin') return;
  const menu = Menu.buildFromTemplate([
    {
      label: 'Oasis',
      submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'quit' }],
    },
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
    backgroundColor: '#090A0F',
    vibrancy: process.platform === 'darwin' ? 'under-window' : undefined,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 14 } : undefined,
    webPreferences: {
      preload: path.resolve(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  });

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
        app.exit(0);
      }, 300);
    }
  });

  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.resolve(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.setAsDefaultProtocolClient('oasis');

app.on('open-url', (event, url) => {
  event.preventDefault();
  mainWindow?.webContents.send('oasis:deeplink', url);
});

app.whenReady().then(async () => {
  const isSmoke = process.env.OASIS_SMOKE_TEST === '1';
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
    const started = await embeddedRelay.start(isSmoke ? 0 : 3848, '127.0.0.1');
    relayInfo = { wsUrl: started.wsUrl, httpUrl: started.httpUrl };
  } catch {
    relayInfo = null;
  }

  registerDesktopIpcHandlers({
    db: sqliteStore,
    skillsRoot,
    getRelayInfo: () => relayInfo,
  });

  buildNativeMenu();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', async () => {
  if (embeddedRelay) await embeddedRelay.stop();
  if (sqliteStore) sqliteStore.close();
});
