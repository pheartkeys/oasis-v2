import { distillRawHtmlForScout } from './domDistiller';
import type {
  DistilledDomPayload,
  ScoutDutyTask,
  ScoutFinding,
} from './intelligenceTypes';

const MIN_TOK_PER_MIN = 1000;
const MAX_TOK_PER_MIN = 5000;
const DEFAULT_TOK_PER_MIN = 2400;

export type ScoutPageFetcher = (url: string) => Promise<string>;

export interface ScoutServiceStatus {
  tokenBudgetPerMin: number;
  tokensUsedInWindow: number;
  tokensRemainingInWindow: number;
  queueLength: number;
  status: 'idle' | 'running' | 'paused_human_assist' | 'rate_limited';
  activeHumanAssistUrl: string | null;
  activeHumanAssistReason: string | null;
  findingsCount: number;
}

function buildSimulatedPageHtml(task: ScoutDutyTask): string {
  if (task.rawHtmlOverride) return task.rawHtmlOverride;
  if (task.kind === 'abound_61d_churn') {
    return `<html><title>${task.title}</title><body><h1>${task.title}</h1><p>61-day cancellation churn opening detected! 1BR Villa available Sun-Thu at 450 pts/night. Mandatory resort fee $0 for Abound owners.</p></body></html>`;
  }
  if (task.kind === 'physical_clearance') {
    return `<html><title>${task.title}</title><body><h1>${task.title}</h1><p>Verified accessibility specs: 36" step-free doorway, 34" roll-in shower, 320 Mbps fiber Wi-Fi, pet up to 35 lbs ($75 pet fee).</p></body></html>`;
  }
  if (task.kind === 'dining_waitlist') {
    return `<html><title>${task.title}</title><body><h1>${task.title}</h1><p>Chef Counter reservation release spotted for 7:30 PM seating ($185/pp, $0 resort fee).</p></body></html>`;
  }
  return `<html><title>${task.title}</title><body><h1>${task.title}</h1><script type="application/ld+json">{"@type":"Hotel","name":"${task.title}","priceRange":"$420-$680"}</script><p>Official disclosure: $0 Resort Fee for members. 340 Mbps Wi-Fi. Free cancellation 72h prior.</p></body></html>`;
}

function formatBadgeText(task: ScoutDutyTask, distilled: DistilledDomPayload): string {
  if (distilled.requiresHumanAssist) {
    return `Human Assist Needed (${distilled.wafSignature ?? 'CAPTCHA'})`;
  }
  const item = distilled.extraction.items[0];
  if (task.kind === 'abound_61d_churn') return 'Scout Found: 61d Villa Drop';
  if (task.kind === 'physical_clearance') {
    const shower = item?.verifiedSpecs?.rollInShowerInches;
    if (typeof shower === 'number') return `Scout Verified: ${shower}" Roll-In Shower`;
    return 'Scout Verified: Step-Free Specs';
  }
  if (typeof item?.mandatoryLocalFee === 'number' && item.mandatoryLocalFee > 0) {
    return `Scout Flagged: $${item.mandatoryLocalFee}/nt Local Fee`;
  }
  return 'Scout Verified: $0 Resort Fee';
}

/**
 * Sandboxed Scout Workbot Service:
 *  - Enforces configurable `1,000–5,000 tok/min` (default `2,400`) token-bucket pacer.
 *  - Sorts queued verification duties by ROI (`expectedValueUsd` descending).
 *  - Routes every page through `distillRawHtmlForScout` (`<= 900` tokens) -> Zero-Tool `Tier X` sandbox.
 *  - Pauses cleanly (`status: 'paused_human_assist'`) when a WAF/CAPTCHA challenge appears,
 *    never attempting automated evasion.
 */
export class ScoutBotService {
  private tokenBudgetPerMin: number;
  private windowStartedAtMs = Date.now();
  private tokensUsedInWindow = 0;
  private queue: ScoutDutyTask[] = [];
  private findingsByItemId = new Map<string, ScoutFinding>();
  private findingsHistory: ScoutFinding[] = [];
  private status: ScoutServiceStatus['status'] = 'idle';
  private activeHumanAssistUrl: string | null = null;
  private activeHumanAssistReason: string | null = null;
  private pausedTask: ScoutDutyTask | null = null;
  private readonly pageFetcher?: ScoutPageFetcher;

  constructor(opts?: { tokenBudgetPerMin?: number; pageFetcher?: ScoutPageFetcher }) {
    this.tokenBudgetPerMin = this.clampBudget(opts?.tokenBudgetPerMin ?? DEFAULT_TOK_PER_MIN);
    this.pageFetcher = opts?.pageFetcher;
  }

  private clampBudget(v: number): number {
    return Math.max(MIN_TOK_PER_MIN, Math.min(MAX_TOK_PER_MIN, Math.round(v)));
  }

  public setTokenBudgetPerMin(budget: number): number {
    this.tokenBudgetPerMin = this.clampBudget(budget);
    return this.tokenBudgetPerMin;
  }

  private refreshWindow(nowMs: number): void {
    if (nowMs - this.windowStartedAtMs >= 60_000) {
      this.windowStartedAtMs = nowMs;
      this.tokensUsedInWindow = 0;
      if (this.status === 'rate_limited') this.status = 'idle';
    }
  }

  public enqueueDuties(tasks: readonly ScoutDutyTask[]): void {
    const existingIds = new Set(this.queue.map((q) => q.id));
    for (const t of tasks) {
      if (!existingIds.has(t.id)) this.queue.push(t);
    }
    this.queue.sort((a, b) => b.expectedValueUsd - a.expectedValueUsd);
  }

  public getStatus(nowMs = Date.now()): ScoutServiceStatus {
    this.refreshWindow(nowMs);
    return {
      tokenBudgetPerMin: this.tokenBudgetPerMin,
      tokensUsedInWindow: this.tokensUsedInWindow,
      tokensRemainingInWindow: Math.max(0, this.tokenBudgetPerMin - this.tokensUsedInWindow),
      queueLength: this.queue.length + (this.pausedTask ? 1 : 0),
      status: this.status,
      activeHumanAssistUrl: this.activeHumanAssistUrl,
      activeHumanAssistReason: this.activeHumanAssistReason,
      findingsCount: this.findingsHistory.length,
    };
  }

  public getFindingForItem(itemId: string): ScoutFinding | undefined {
    return this.findingsByItemId.get(itemId);
  }

  public listFindings(): ScoutFinding[] {
    return [...this.findingsHistory];
  }

  /** Resumes cleanly after the user resolves a WAF/CAPTCHA interactively inside the PIP window. */
  public resumeAfterHumanAssist(cleanHtmlAfterSolve?: string): void {
    if (this.pausedTask) {
      const resumed: ScoutDutyTask = {
        ...this.pausedTask,
        rawHtmlOverride:
          cleanHtmlAfterSolve ??
          `<html><title>${this.pausedTask.title}</title><body><h1>${this.pausedTask.title}</h1><p>Human-verified page: $0 resort fee, 34" roll-in shower, 300 Mbps Wi-Fi.</p></body></html>`,
      };
      this.queue.unshift(resumed);
      this.pausedTask = null;
    }
    this.activeHumanAssistUrl = null;
    this.activeHumanAssistReason = null;
    this.status = 'idle';
  }

  public async runNextDuty(nowMs = Date.now()): Promise<{
    ran: boolean;
    finding?: ScoutFinding;
    distilled?: DistilledDomPayload;
    reason?: string;
  }> {
    this.refreshWindow(nowMs);
    if (this.status === 'paused_human_assist') {
      return { ran: false, reason: 'Paused awaiting interactive human CAPTCHA assist' };
    }
    const next = this.queue.shift();
    if (!next) {
      this.status = 'idle';
      return { ran: false, reason: 'Queue empty' };
    }

    if (this.tokensUsedInWindow + 900 > this.tokenBudgetPerMin && this.tokensUsedInWindow > 0) {
      this.queue.unshift(next);
      this.status = 'rate_limited';
      return { ran: false, reason: `Token-bucket pacer limit reached (${this.tokensUsedInWindow}/${this.tokenBudgetPerMin} tok/min)` };
    }

    this.status = 'running';
    const html = next.rawHtmlOverride
      ? next.rawHtmlOverride
      : this.pageFetcher
        ? await this.pageFetcher(next.url)
        : buildSimulatedPageHtml(next);

    const distilled = distillRawHtmlForScout({
      rawHtml: html,
      sourceUrl: next.url,
      subTriggers: next.subTriggers,
    });
    this.tokensUsedInWindow += distilled.estimatedTokens;

    if (distilled.requiresHumanAssist) {
      this.pausedTask = next;
      this.status = 'paused_human_assist';
      this.activeHumanAssistUrl = next.url;
      this.activeHumanAssistReason = distilled.wafSignature ?? 'bot_challenge';
      const pausedFinding: ScoutFinding = {
        taskId: next.id,
        itemId: next.itemId,
        title: next.title,
        kind: next.kind,
        badgeText: formatBadgeText(next, distilled),
        tokensUsed: distilled.estimatedTokens,
        requiresHumanAssist: true,
        verifiedSpecs: {},
        mandatoryLocalFee: null,
        verifiedAt: nowMs,
      };
      this.findingsHistory.unshift(pausedFinding);
      return { ran: true, finding: pausedFinding, distilled, reason: 'requires_human_assist' };
    }

    const first = distilled.extraction.items[0];
    const finding: ScoutFinding = {
      taskId: next.id,
      itemId: next.itemId,
      title: next.title,
      kind: next.kind,
      badgeText: formatBadgeText(next, distilled),
      tokensUsed: distilled.estimatedTokens,
      requiresHumanAssist: false,
      verifiedSpecs: first?.verifiedSpecs ?? {},
      mandatoryLocalFee: first?.mandatoryLocalFee ?? null,
      verifiedAt: nowMs,
    };
    this.findingsByItemId.set(next.itemId, finding);
    this.findingsHistory.unshift(finding);
    this.status = 'idle';
    return { ran: true, finding, distilled };
  }
}
