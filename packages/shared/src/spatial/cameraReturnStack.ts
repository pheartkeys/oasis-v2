import type { LodStage } from './lod';

/**
 * Exact pre-entry camera snapshot captured immediately before opening
 * LOD 3-Focus, LOD 4, or CompareWorkbenchOverlay from the spatial grid.
 */
export interface CameraReturnSnapshot {
  x: number;
  y: number;
  scale: number;
  committedScale: number;
  lodStage: LodStage;
  sourceItemId: string | null;
  capturedAt: number;
}

const MAX_RETURN_STACK_DEPTH = 16;

/**
 * Pure per-trip camera return stack.
 * Preserves the original pre-click grid camera when drilling deeper inside the
 * same focused card (LOD 3 -> LOD 4) or shifting lateral neighbors, so Esc / X
 * returns cleanly to the exact pre-click `{ x, y, scale, committedScale }`.
 */
export class CameraReturnStack {
  private readonly stacksByTrip = new Map<string, CameraReturnSnapshot[]>();

  public pushOnEntry(
    tripId: string,
    snapshot: CameraReturnSnapshot,
    isAlreadyInOverlay: boolean,
  ): boolean {
    const stack = this.stacksByTrip.get(tripId) ?? [];
    if (isAlreadyInOverlay && stack.length > 0) {
      return false;
    }
    const entry: CameraReturnSnapshot = {
      x: snapshot.x,
      y: snapshot.y,
      scale: snapshot.scale,
      committedScale: snapshot.committedScale,
      lodStage: snapshot.lodStage,
      sourceItemId: snapshot.sourceItemId,
      capturedAt: snapshot.capturedAt,
    };
    const next = [...stack, entry];
    if (next.length > MAX_RETURN_STACK_DEPTH) {
      next.splice(0, next.length - MAX_RETURN_STACK_DEPTH);
    }
    this.stacksByTrip.set(tripId, next);
    return true;
  }

  public popOnExit(tripId: string): CameraReturnSnapshot | null {
    const stack = this.stacksByTrip.get(tripId);
    if (!stack || stack.length === 0) return null;
    const popped = stack.pop() ?? null;
    if (stack.length === 0) {
      this.stacksByTrip.delete(tripId);
    }
    return popped ? { ...popped } : null;
  }

  public peek(tripId: string): CameraReturnSnapshot | null {
    const stack = this.stacksByTrip.get(tripId);
    if (!stack || stack.length === 0) return null;
    return { ...stack[stack.length - 1] };
  }

  public depth(tripId: string): number {
    return this.stacksByTrip.get(tripId)?.length ?? 0;
  }

  public clearTrip(tripId: string): void {
    this.stacksByTrip.delete(tripId);
  }

  public clearAll(): void {
    this.stacksByTrip.clear();
  }
}

export const cameraReturnStack = new CameraReturnStack();
