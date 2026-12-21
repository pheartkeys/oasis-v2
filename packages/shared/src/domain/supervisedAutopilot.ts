import type { PortfolioClientTrip } from './advisorPortfolio';

export type AutopilotActionSource = 'watcher_daemon' | 'mcp_drive' | 'voice' | 'advisor_human';

export type AutopilotActionKind =
  | 'hold_queue_call'
  | 'vendor_rebooking'
  | 'client_notification'
  | 'audible_cascade'
  | 'statutory_claim';

export interface SupervisedAutopilotAction {
  id: string;
  clientTripId: string;
  clientName: string;
  kind: AutopilotActionKind;
  title: string;
  clientNotificationDraft: string;
  fareDeltaUsd: number;
  irreversiblePoints: boolean;
  cancelsPnr: boolean;
  sourceTrigger: Exclude<AutopilotActionSource, 'advisor_human'>;
  status: 'staged_advisor_approval' | 'dispatched_with_advisor_signoff' | 'rejected';
  approvedByAdvisorId?: string;
  tier3ApprovalToken?: string;
  createdAt: number;
  updatedAt: number;
}

export interface StageAutopilotActionInput {
  id?: string;
  clientTripId: string;
  clientName: string;
  kind: AutopilotActionKind;
  title: string;
  clientNotificationDraft: string;
  fareDeltaUsd?: number;
  irreversiblePoints?: boolean;
  cancelsPnr?: boolean;
  sourceTrigger: Exclude<AutopilotActionSource, 'advisor_human'>;
}

export interface AutopilotDispatchResult {
  allowed: boolean;
  status:
    | 'blocked_rule4_advisor_approval_required'
    | 'blocked_tier3_human_gate'
    | 'dispatched_with_advisor_signoff'
    | 'not_found';
  reason: string;
  action?: SupervisedAutopilotAction;
}

/**
 * Rule-4 Supervised Autopilot Queue for Travel Advisor Pro.
 * Stages all watcher/MCP/voice actions strictly in `staged_advisor_approval` and blocks
 * autonomous client dispatch without explicit Advisor human sign-off (plus Tier 3 gates
 * for fare deltas, irreversible points redemptions, or PNR cancellations).
 */
export class SupervisedAutopilotQueue {
  private readonly actions = new Map<string, SupervisedAutopilotAction>();
  private sequence = 0;

  public stageAction(input: StageAutopilotActionInput): SupervisedAutopilotAction {
    const now = Date.now();
    this.sequence += 1;
    const id = input.id ?? `ap-${this.sequence}-${now.toString(36)}`;
    const record: SupervisedAutopilotAction = {
      id,
      clientTripId: input.clientTripId,
      clientName: input.clientName,
      kind: input.kind,
      title: input.title,
      clientNotificationDraft: input.clientNotificationDraft,
      fareDeltaUsd: Math.max(0, input.fareDeltaUsd ?? 0),
      irreversiblePoints: Boolean(input.irreversiblePoints),
      cancelsPnr: Boolean(input.cancelsPnr),
      sourceTrigger: input.sourceTrigger,
      status: 'staged_advisor_approval',
      createdAt: now,
      updatedAt: now,
    };
    this.actions.set(id, record);
    return { ...record };
  }

  public attemptDispatch(params: {
    actionId: string;
    actorSource: AutopilotActionSource;
    advisorSignOff: boolean;
    advisorId?: string;
    tier3ApprovalToken?: string;
  }): AutopilotDispatchResult {
    const existing = this.actions.get(params.actionId);
    if (!existing) {
      return {
        allowed: false,
        status: 'not_found',
        reason: `Autopilot action "${params.actionId}" not found in queue.`,
      };
    }

    if (params.actorSource !== 'advisor_human' || !params.advisorSignOff) {
      return {
        allowed: false,
        status: 'blocked_rule4_advisor_approval_required',
        reason: `Rule 4 violation: "${params.actorSource}" cannot autonomously dispatch client actions without 1-click Advisor sign-off.`,
        action: { ...existing },
      };
    }

    const requiresTier3 =
      existing.fareDeltaUsd > 0 || existing.irreversiblePoints || existing.cancelsPnr;
    if (requiresTier3 && !params.tier3ApprovalToken?.startsWith('tier3_approved_')) {
      return {
        allowed: false,
        status: 'blocked_tier3_human_gate',
        reason: `Tier 3 Human Approval Gate required before dispatching "${existing.title}" (fareDeltaUsd=${existing.fareDeltaUsd}, irreversiblePoints=${existing.irreversiblePoints}, cancelsPnr=${existing.cancelsPnr}).`,
        action: { ...existing },
      };
    }

    const updated: SupervisedAutopilotAction = {
      ...existing,
      status: 'dispatched_with_advisor_signoff',
      approvedByAdvisorId: params.advisorId ?? 'advisor-organizer',
      tier3ApprovalToken: params.tier3ApprovalToken,
      updatedAt: Date.now(),
    };
    this.actions.set(updated.id, updated);
    return {
      allowed: true,
      status: 'dispatched_with_advisor_signoff',
      reason: `Dispatched "${updated.title}" with verified Advisor human sign-off (${updated.approvedByAdvisorId}).`,
      action: { ...updated },
    };
  }

  public rejectAction(actionId: string): SupervisedAutopilotAction | null {
    const existing = this.actions.get(actionId);
    if (!existing) return null;
    const updated: SupervisedAutopilotAction = {
      ...existing,
      status: 'rejected',
      updatedAt: Date.now(),
    };
    this.actions.set(actionId, updated);
    return { ...updated };
  }

  public listActions(clientTripId?: string): SupervisedAutopilotAction[] {
    const all = Array.from(this.actions.values());
    const filtered = clientTripId ? all.filter((a) => a.clientTripId === clientTripId) : all;
    return filtered.map((a) => ({ ...a }));
  }

  public seedFromPortfolio(clients: readonly PortfolioClientTrip[]): SupervisedAutopilotAction[] {
    const staged: SupervisedAutopilotAction[] = [];
    for (const client of clients) {
      if (client.status !== 'disrupted_staged' && client.status !== 'watch') continue;

      const primaryId = `ap-${client.clientTripId}-audible`;
      if (!this.actions.has(primaryId)) {
        const isDisrupted = client.status === 'disrupted_staged';
        staged.push(
          this.stageAction({
            id: primaryId,
            clientTripId: client.clientTripId,
            clientName: client.clientName,
            kind: isDisrupted ? 'audible_cascade' : 'hold_queue_call',
            title: isDisrupted
              ? `Stage Audible Recovery: ${client.recoveryOptionA.title}`
              : `Proactive Vendor Hold Check: ${client.nextEventTitle}`,
            clientNotificationDraft: isDisrupted
              ? `Hello ${client.clientName} — we are proactively tracking ${client.activeDisruption}. We have pre-arranged "${client.recoveryOptionA.title}" (or zero-delta "${client.recoveryOptionB.title}") awaiting your preference.`
              : `Hello ${client.clientName} — confirming all VIP amenities and transfer timing ahead of ${client.nextEventTitle} in ${client.destination}.`,
            fareDeltaUsd: isDisrupted ? client.recoveryOptionA.fareDeltaUsd : 0,
            irreversiblePoints: false,
            cancelsPnr: false,
            sourceTrigger: 'watcher_daemon',
          }),
        );
      }

      if (client.status === 'disrupted_staged' && /LHR|London/i.test(`${client.destination} ${client.activeDisruption ?? ''}`)) {
        const claimId = `ap-${client.clientTripId}-uk261`;
        if (!this.actions.has(claimId)) {
          staged.push(
            this.stageAction({
              id: claimId,
              clientTripId: client.clientTripId,
              clientName: client.clientName,
              kind: 'statutory_claim',
              title: 'Stage UK261 Statutory Delay Claim (£520/pax)',
              clientNotificationDraft: `Hello ${client.clientName} — we have pre-filled your UK261 delay compensation dossier (£520/passenger + care receipt tracking) for your LHR disruption.`,
              fareDeltaUsd: 0,
              irreversiblePoints: false,
              cancelsPnr: false,
              sourceTrigger: 'watcher_daemon',
            }),
          );
        }
      }
    }
    return staged;
  }
}
