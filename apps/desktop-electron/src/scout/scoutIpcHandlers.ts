import type Electron from 'electron';
import { ScoutBotService, type ScoutDutyTask, type SubTriggerId } from '@oasis/shared';
import { isSafeScoutUrl, type ScoutBotComputer } from './scoutBotComputer';

export interface ScoutInspectIpcInput {
  itemId?: string;
  url: string;
  subTriggers?: SubTriggerId[];
  rawHtmlOverride?: string;
}

export type ScoutEnqueueIpcInput =
  | (ScoutDutyTask & { executeNow?: boolean })
  | { task: ScoutDutyTask; executeNow?: boolean };

export type ScoutHumanAssistIpcInput =
  | boolean
  | { visible: boolean; resume?: boolean; cleanHtmlAfterSolve?: string };

export type ScoutTokenBudgetIpcInput =
  | number
  | { tokensPerMinute?: number; tokenBudgetPerMin?: number };

const MAX_TRACKED_TASKS = 100;

function extractTaskInput(input: ScoutEnqueueIpcInput | undefined): {
  task: ScoutDutyTask | null;
  executeNow: boolean;
} {
  if (!input || typeof input !== 'object') return { task: null, executeNow: false };
  if ('task' in input && input.task && typeof input.task === 'object') {
    return { task: input.task, executeNow: Boolean(input.executeNow) };
  }
  const candidate = input as ScoutDutyTask & { executeNow?: boolean };
  return { task: candidate, executeNow: Boolean(candidate.executeNow) };
}

/**
 * Registers Electron IPC handlers for the Sandboxed Scout Workbot:
 *  - `oasis:scout:status`, `oasis:scout:inspectUrl`, `oasis:scout:enqueueTask`,
 *    `oasis:scout:setHumanAssist`, `oasis:scout:setTokenBudget`
 */
export function registerScoutIpcHandlers(
  ipcMain: Electron.IpcMain,
  scout: ScoutBotComputer,
  service?: ScoutBotService,
): void {
  const scoutService = service ?? new ScoutBotService();
  const trackedTasks: ScoutDutyTask[] = [];

  ipcMain.handle('oasis:scout:status', () => ({
    computer: scout.getStatus(),
    metrics: scoutService.getStatus(),
    tasks: [...trackedTasks],
    findings: scoutService.listFindings(),
  }));

  ipcMain.handle('oasis:scout:inspectUrl', async (_event, req?: ScoutInspectIpcInput) => {
    if (!req || typeof req.url !== 'string' || !req.url.trim()) {
      return { ok: false, error: 'url is required' };
    }
    const itemId = typeof req.itemId === 'string' && req.itemId.trim() ? req.itemId.trim() : 'scout-adhoc';
    return scout.inspectUrl({
      itemId,
      url: req.url.trim(),
      subTriggers: Array.isArray(req.subTriggers) ? req.subTriggers : undefined,
      rawHtmlOverride: typeof req.rawHtmlOverride === 'string' ? req.rawHtmlOverride : undefined,
    });
  });

  ipcMain.handle('oasis:scout:enqueueTask', async (_event, input?: ScoutEnqueueIpcInput) => {
    const { task, executeNow } = extractTaskInput(input);
    if (!task || !task.id || !task.itemId || !task.title || !task.url || !task.kind) {
      return { ok: false, error: 'Invalid ScoutDutyTask payload' };
    }
    const urlCheck = isSafeScoutUrl(task.url);
    if (!urlCheck.safe) {
      return { ok: false, error: urlCheck.reason ?? 'Blocked unsafe Scout task URL' };
    }

    scoutService.enqueueDuties([task]);
    trackedTasks.unshift(task);
    if (trackedTasks.length > MAX_TRACKED_TASKS) trackedTasks.length = MAX_TRACKED_TASKS;

    if (executeNow) {
      const execution = await scoutService.runNextDuty();
      return { ok: true, enqueued: true, executed: execution.ran, execution, metrics: scoutService.getStatus() };
    }
    return { ok: true, enqueued: true, executed: false, metrics: scoutService.getStatus() };
  });

  ipcMain.handle('oasis:scout:setHumanAssist', (_event, input?: ScoutHumanAssistIpcInput) => {
    const visible = typeof input === 'boolean' ? input : Boolean(input?.visible);
    const windowState = scout.setHumanAssistVisible(visible);
    if (typeof input === 'object' && input !== null && input.resume) {
      scoutService.resumeAfterHumanAssist(input.cleanHtmlAfterSolve);
    }
    return { ok: true, ...windowState, metrics: scoutService.getStatus() };
  });

  ipcMain.handle('oasis:scout:setTokenBudget', (_event, input?: ScoutTokenBudgetIpcInput) => {
    const raw =
      typeof input === 'number'
        ? input
        : typeof input === 'object' && input !== null
          ? (input.tokensPerMinute ?? input.tokenBudgetPerMin)
          : NaN;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      return { ok: false, error: 'tokensPerMinute must be a finite number' };
    }
    const applied = scoutService.setTokenBudgetPerMin(raw);
    return { ok: true, tokensPerMinute: applied, tokenBudgetPerMin: applied };
  });
}
