import fs from 'node:fs';
import path from 'node:path';
import type Electron from 'electron';
import type { OasisSqliteStore } from '../sqliteStore';

export interface SaveExportArtifactInput {
  fileName: string;
  content: string;
}

/**
 * Registers Layer 5 Desktop IPC handlers for per-trip Outbound Concierge Comms logs
 * (`comms_log_json` in SQLite) and local outbound export artifacts (`.ics`, `.html`, `.oasis`).
 */
export function registerCommsIpcHandlers(
  ipcMain: Electron.IpcMain,
  db: OasisSqliteStore,
  userDataDir: string,
): void {
  const exportsDir = path.join(userDataDir, 'exports');

  ipcMain.handle('oasis:comms:listLogs', (_ev, tripId?: string) => {
    if (!tripId || typeof tripId !== 'string') return [];
    return db.loadTripCommsLog(tripId);
  });

  ipcMain.handle('oasis:comms:saveLogs', (_ev, req?: { tripId?: string; entries?: unknown[] }) => {
    if (!req?.tripId || !Array.isArray(req.entries)) {
      return { ok: false, error: 'tripId and entries[] are required' };
    }
    db.saveTripCommsLog(req.tripId, req.entries);
    return { ok: true, count: req.entries.length };
  });

  ipcMain.handle('oasis:comms:saveExportArtifact', (_ev, req?: SaveExportArtifactInput) => {
    if (!req?.fileName || typeof req.content !== 'string') {
      return { ok: false, error: 'fileName and content are required' };
    }
    const safeName = path.basename(req.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!safeName) return { ok: false, error: 'Invalid export file name' };
    fs.mkdirSync(exportsDir, { recursive: true, mode: 0o700 });
    const fullPath = path.join(exportsDir, safeName);
    fs.writeFileSync(fullPath, req.content, { encoding: 'utf8', mode: 0o600 });
    return { ok: true, filePath: fullPath, bytes: Buffer.byteLength(req.content, 'utf8') };
  });
}
