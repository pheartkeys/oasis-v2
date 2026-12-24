export type CommandSource = 'human' | 'voice' | 'ai_mcp' | 'background';

export const SOURCE_PRIORITY: Record<CommandSource, number> = {
  human: 100,
  voice: 75,
  ai_mcp: 50,
  background: 25,
};

export type BusCommandType =
  | 'CAMERA_DIRECT'
  | 'CAMERA_GLIDE'
  | 'CANCEL_AUTOMATION'
  | 'SET_AXES'
  | 'FILTER_EDIT'
  | 'CARD_ELIMINATION'
  | 'TRIP_DOCK_MUTATION'
  | 'SALIENCE_NUDGE'
  | 'AI_DRIVE_MUTATION'
  | 'REFLOW_LAYOUT'
  | 'UNDO'
  | 'REDO';

export type ReversibleMutationKind =
  | 'axis_swap'
  | 'filter_edit'
  | 'card_elimination'
  | 'trip_dock_pin'
  | 'trip_dock_unpin'
  | 'shortlist_mutation'
  | 'salience_nudge'
  | 'ai_drive_mutation';

export interface BusCommand { id: string; tripId?: string; source: CommandSource; type: BusCommandType; payload?: unknown; timestamp: number; }

export interface ArbitrationDecision { accepted: boolean; reason?: string; cancelledActiveGlide: boolean; }

export interface ReversibleTransaction {
  id: string;
  tripId: string;
  source: CommandSource;
  kind: ReversibleMutationKind;
  label: string;
  timestamp: number;
  apply: () => void;
  revert: () => void;
}

export interface DispatchTransactionInput {
  tripId: string;
  source: CommandSource;
  kind: ReversibleMutationKind;
  label: string;
  apply: () => void;
  revert: () => void;
  now?: number;
}

export interface TripHistorySnapshot {
  tripId: string;
  undoCount: number;
  redoCount: number;
  lastUndoLabel: string | null;
  /** Tells one step from another. Two steps can have the same label. */
  lastUndoId: string | null;
  lastRedoLabel: string | null;
}

type GlideCancelListener = (reason: string) => void;
type CommandLogListener = (entry: BusCommand & { decision: ArbitrationDecision }) => void;
type HistoryListener = (snapshot: TripHistorySnapshot) => void;

const MAX_UNDO_DEPTH = 100;
const DOUBLE_ESC_WINDOW_MS = 450;

function mapKindToCommandType(kind: ReversibleMutationKind): BusCommandType {
  switch (kind) {
    case 'axis_swap':
      return 'SET_AXES';
    case 'filter_edit':
      return 'FILTER_EDIT';
    case 'card_elimination':
      return 'CARD_ELIMINATION';
    case 'trip_dock_pin':
    case 'trip_dock_unpin':
    case 'shortlist_mutation':
      return 'TRIP_DOCK_MUTATION';
    case 'salience_nudge':
      return 'SALIENCE_NUDGE';
    case 'ai_drive_mutation':
      return 'AI_DRIVE_MUTATION';
  }
}

/**
 * Oasis v2 Reversible Priority Command Bus.
 * Enforces deterministic precedence:
 *   Direct Human Touch/Drag (100) > Voice Barge-In (75) > AI/MCP Action (50) > Background Reflow (25)
 * and maintains per-trip transactional Undo/Redo stacks (`Cmd+Z` / `Cmd+Shift+Z`).
 */
export class PriorityCommandBus {
  private activeGlideSource: CommandSource | null = null;
  private humanLockUntil = 0;
  private lastEscAt = 0;
  private seq = 0;
  private cancelListeners = new Set<GlideCancelListener>();
  private logListeners = new Set<CommandLogListener>();
  private historyListeners = new Set<HistoryListener>();
  private commandLog: Array<BusCommand & { decision: ArbitrationDecision }> = [];
  private stacksByTrip = new Map<
    string,
    { past: ReversibleTransaction[]; future: ReversibleTransaction[] }
  >();

  public onCancelGlide(listener: GlideCancelListener): () => void {
    this.cancelListeners.add(listener);
    return () => this.cancelListeners.delete(listener);
  }

  public onCommand(listener: CommandLogListener): () => void {
    this.logListeners.add(listener);
    return () => this.logListeners.delete(listener);
  }

  public onHistoryChange(listener: HistoryListener): () => void {
    this.historyListeners.add(listener);
    return () => this.historyListeners.delete(listener);
  }

  public setActiveGlide(source: CommandSource | null): void {
    this.activeGlideSource = source;
  }

  public getActiveGlideSource(): CommandSource | null {
    return this.activeGlideSource;
  }

  public getCommandLog(): ReadonlyArray<BusCommand & { decision: ArbitrationDecision }> {
    return this.commandLog;
  }

  /**
   * Immediately halts any active AI/Voice/Background camera glide on pointerdown/wheel/touchstart.
   */
  public signalHumanInterrupt(now = Date.now()): boolean {
    this.humanLockUntil = Math.max(this.humanLockUntil, now + 350);
    if (this.activeGlideSource && this.activeGlideSource !== 'human') {
      const prev = this.activeGlideSource;
      this.activeGlideSource = null;
      this.emitCancel(`Human override preempted ${prev} glide`);
      return true;
    }
    return false;
  }

  /**
   * Halts active automated motion immediately (< 50ms voice barge-in) while respecting human priority.
   */
  public haltAutomatedMotion(
    reason = 'voice_barge_in',
    now = Date.now(),
    source: CommandSource = 'voice',
  ): ArbitrationDecision {
    return this.dispatch(source, 'CANCEL_AUTOMATION', () => {}, { reason }, now);
  }

  /**
   * Double-Esc within 450ms immediately halts any active automated camera glide.
   */
  public handleEscapePress(now = Date.now()): { isDoubleEsc: boolean } {
    const delta = now - this.lastEscAt;
    this.lastEscAt = now;
    if (delta > 0 && delta <= DOUBLE_ESC_WINDOW_MS) {
      this.humanLockUntil = Math.max(this.humanLockUntil, now + 600);
      this.activeGlideSource = null;
      this.emitCancel('Double-Esc emergency halt');
      return { isDoubleEsc: true };
    }
    return { isDoubleEsc: false };
  }

  public dispatch(
    source: CommandSource,
    type: BusCommandType,
    execute: () => void,
    payload?: unknown,
    now = Date.now(),
    tripId?: string,
  ): ArbitrationDecision {
    const cmd: BusCommand = {
      id: `cmd-${++this.seq}-${now}`,
      tripId,
      source,
      type,
      payload,
      timestamp: now,
    };

    const incomingPriority = SOURCE_PRIORITY[source];
    const isCameraCmd =
      type === 'CAMERA_GLIDE' || type === 'CAMERA_DIRECT' || type === 'CANCEL_AUTOMATION';

    if (source !== 'human' && isCameraCmd && now < this.humanLockUntil) {
      const decision: ArbitrationDecision = {
        accepted: false,
        reason: 'Blocked by active human pointer/gesture lock',
        cancelledActiveGlide: false,
      };
      this.recordCommand(cmd, decision);
      return decision;
    }

    let cancelledActiveGlide = false;
    if (this.activeGlideSource && isCameraCmd) {
      const activePriority = SOURCE_PRIORITY[this.activeGlideSource];
      if (incomingPriority < activePriority) {
        const decision: ArbitrationDecision = {
          accepted: false,
          reason: `Preempted by higher-priority ${this.activeGlideSource} glide`,
          cancelledActiveGlide: false,
        };
        this.recordCommand(cmd, decision);
        return decision;
      }
      this.activeGlideSource = null;
      this.emitCancel(`Preempted by ${source} ${type}`);
      cancelledActiveGlide = true;
    }

    if (source === 'human' && (type === 'CAMERA_DIRECT' || type === 'CANCEL_AUTOMATION')) {
      this.humanLockUntil = Math.max(this.humanLockUntil, now + 260);
    }
    if (type === 'CAMERA_GLIDE') {
      this.activeGlideSource = source;
    }

    execute();

    const decision: ArbitrationDecision = {
      accepted: true,
      cancelledActiveGlide,
    };
    this.recordCommand(cmd, decision);
    return decision;
  }

  /**
   * Executes a reversible state mutation under priority arbitration and records it
   * in the per-`tripId` transactional Undo/Redo stack.
   */
  public dispatchTransaction(input: DispatchTransactionInput): ArbitrationDecision {
    const now = input.now ?? Date.now();
    const cmdType = mapKindToCommandType(input.kind);
    return this.dispatch(
      input.source,
      cmdType,
      () => {
        input.apply();
        const stack = this.ensureTripStack(input.tripId);
        const tx: ReversibleTransaction = {
          id: `tx-${++this.seq}-${now}`,
          tripId: input.tripId,
          source: input.source,
          kind: input.kind,
          label: input.label,
          timestamp: now,
          apply: input.apply,
          revert: input.revert,
        };
        stack.past.push(tx);
        if (stack.past.length > MAX_UNDO_DEPTH) {
          stack.past.shift();
        }
        stack.future = [];
        this.emitHistory(input.tripId);
      },
      { kind: input.kind, label: input.label },
      now,
      input.tripId,
    );
  }

  public undo(tripId: string, source: CommandSource = 'human', now = Date.now()): ReversibleTransaction | null {
    const stack = this.stacksByTrip.get(tripId);
    if (!stack || stack.past.length === 0) return null;
    const tx = stack.past.pop()!;
    this.dispatch(
      source,
      'UNDO',
      () => {
        tx.revert();
        stack.future.push(tx);
        this.emitHistory(tripId);
      },
      { transactionId: tx.id, label: tx.label },
      now,
      tripId,
    );
    return tx;
  }

  public redo(tripId: string, source: CommandSource = 'human', now = Date.now()): ReversibleTransaction | null {
    const stack = this.stacksByTrip.get(tripId);
    if (!stack || stack.future.length === 0) return null;
    const tx = stack.future.pop()!;
    this.dispatch(
      source,
      'REDO',
      () => {
        tx.apply();
        stack.past.push(tx);
        this.emitHistory(tripId);
      },
      { transactionId: tx.id, label: tx.label },
      now,
      tripId,
    );
    return tx;
  }

  public canUndo(tripId: string): boolean {
    return (this.stacksByTrip.get(tripId)?.past.length ?? 0) > 0;
  }

  public canRedo(tripId: string): boolean {
    return (this.stacksByTrip.get(tripId)?.future.length ?? 0) > 0;
  }

  public getTripHistorySnapshot(tripId: string): TripHistorySnapshot {
    const stack = this.stacksByTrip.get(tripId);
    const past = stack?.past ?? [];
    const future = stack?.future ?? [];
    return {
      tripId,
      undoCount: past.length,
      redoCount: future.length,
      lastUndoLabel: past.length > 0 ? past[past.length - 1].label : null,
      lastUndoId: past.length > 0 ? past[past.length - 1].id : null,
      lastRedoLabel: future.length > 0 ? future[future.length - 1].label : null,
    };
  }

  public clearTripHistory(tripId: string): void {
    this.stacksByTrip.delete(tripId);
    this.emitHistory(tripId);
  }

  public reset(): void {
    this.activeGlideSource = null;
    this.humanLockUntil = 0;
    this.lastEscAt = 0;
    this.commandLog = [];
    this.stacksByTrip.clear();
  }

  private ensureTripStack(tripId: string) {
    let stack = this.stacksByTrip.get(tripId);
    if (!stack) {
      stack = { past: [], future: [] };
      this.stacksByTrip.set(tripId, stack);
    }
    return stack;
  }

  private emitCancel(reason: string): void {
    for (const listener of this.cancelListeners) {
      listener(reason);
    }
  }

  private emitHistory(tripId: string): void {
    const snapshot = this.getTripHistorySnapshot(tripId);
    for (const listener of this.historyListeners) {
      listener(snapshot);
    }
  }

  private recordCommand(cmd: BusCommand, decision: ArbitrationDecision): void {
    const entry = { ...cmd, decision };
    this.commandLog.push(entry);
    if (this.commandLog.length > 80) {
      this.commandLog.shift();
    }
    for (const listener of this.logListeners) {
      listener(entry);
    }
  }
}

export const commandBus = new PriorityCommandBus();
