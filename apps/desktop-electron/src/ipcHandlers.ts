import fs from 'node:fs';
import path from 'node:path';
import { ipcMain } from 'electron';
import type {
  OasisSqliteStore,
  PersistedTelemetryRecord,
  PersistedTripWorkspaceRecord,
  PersistedUserRecord,
} from './sqliteStore';

export function listFilesRecursive(root: string, prefix = ''): string[] {
  if (!fs.existsSync(root)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) results.push(...listFilesRecursive(full, rel));
    else if (entry.isFile()) results.push(rel);
  }
  return results.sort();
}

export function registerDesktopIpcHandlers(params: {
  db: OasisSqliteStore;
  skillsRoot: string;
  getRelayInfo: () => { wsUrl: string; httpUrl: string } | null;
}): void {
  const { db, skillsRoot, getRelayInfo } = params;

  ipcMain.handle('oasis:db:listUsers', () => db.listUsers());
  ipcMain.handle('oasis:db:upsertUser', (_e, user: PersistedUserRecord) => {
    db.upsertUser(user);
    return { ok: true };
  });

  ipcMain.handle('oasis:db:listWorkspaces', (_e, userId?: string) => db.listTripWorkspaces(userId));
  ipcMain.handle('oasis:db:upsertWorkspace', (_e, ws: PersistedTripWorkspaceRecord) => {
    db.upsertTripWorkspace(ws);
    return { ok: true };
  });
  ipcMain.handle('oasis:db:deleteWorkspace', (_e, tripId: string) => {
    db.deleteTripWorkspace(tripId);
    return { ok: true };
  });
  ipcMain.handle('oasis:db:saveShortlist', (_e, req: { tripId: string; shortlistIds: string[] }) => {
    db.saveTripShortlist(req.tripId, req.shortlistIds);
    return { ok: true };
  });
  ipcMain.handle('oasis:db:loadShortlist', (_e, tripId: string) => db.loadTripShortlist(tripId));

  ipcMain.handle(
    'oasis:db:saveCrdtSnapshot',
    (
      _e,
      req: {
        tripId: string;
        docScope: 'public_room' | 'advisor_backstage' | 'pairwise_dm';
        docId: string;
        base64: string;
      },
    ) => {
      db.saveCrdtSnapshot(req.tripId, req.docScope, req.docId, new Uint8Array(Buffer.from(req.base64, 'base64')));
      return { ok: true };
    },
  );
  ipcMain.handle(
    'oasis:db:loadCrdtSnapshot',
    (
      _e,
      req: {
        tripId: string;
        docScope: 'public_room' | 'advisor_backstage' | 'pairwise_dm';
        docId: string;
      },
    ) => {
      const bytes = db.loadCrdtSnapshot(req.tripId, req.docScope, req.docId);
      return bytes ? Buffer.from(bytes).toString('base64') : null;
    },
  );

  ipcMain.handle('oasis:db:appendTelemetry', (_e, ev: PersistedTelemetryRecord) => {
    db.appendTelemetryEvent(ev);
    return { ok: true };
  });
  ipcMain.handle('oasis:db:listTelemetry', (_e, limit?: number) => db.listTelemetryEvents(limit ?? 100));
  ipcMain.handle('oasis:db:getMeta', () => ({
    dbPath: db.dbPath,
    userVersion: db.getUserVersion(),
    journalMode: db.getJournalMode(),
  }));

  ipcMain.handle('oasis:skills:getInfo', () => {
    const files = listFilesRecursive(skillsRoot);
    return {
      skillsRoot,
      exists: fs.existsSync(path.join(skillsRoot, 'SKILL.md')),
      fileCount: files.length,
      files,
    };
  });
  ipcMain.handle('oasis:skills:readFile', (_e, relPath: string) => {
    const target = path.resolve(skillsRoot, relPath);
    if (!target.startsWith(skillsRoot) || !fs.existsSync(target)) return null;
    return fs.readFileSync(target, 'utf8');
  });

  ipcMain.handle('oasis:relay:getLocalInfo', () => getRelayInfo());
}
