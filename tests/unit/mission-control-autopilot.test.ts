import { describe, expect, it } from 'vitest';
import {
  CATALOG_ITEMS,
  computeMissionControlMosaicLayout,
  createSeededAdvisorPortfolio,
  portfolioRecoveryToVirtualItems,
  simulatePortfolioIrregularOpsWave,
  SupervisedAutopilotQueue,
} from '@oasis/shared';

describe('Layer 6 — Duty of Care Mission Control (14 Clients) & Rule-4 Supervised Autopilot', () => {
  it('seeds 14 realistic active client trips, computes non-overlapping 4D Mission Control rects, and simulates Irregular Ops Wave', () => {
    const clients = createSeededAdvisorPortfolio();
    expect(clients).toHaveLength(14);
    expect(clients.some((c) => /Chen/i.test(c.clientName))).toBe(true);
    expect(clients.some((c) => /Vance/i.test(c.clientName))).toBe(true);
    expect(clients.some((c) => /Okafor/i.test(c.clientName))).toBe(true);

    const layout = computeMissionControlMosaicLayout(clients, 1400, 840);
    expect(layout).toHaveLength(14);
    // Verify zero pairwise overlap across Mission Control rects
    for (let i = 0; i < layout.length; i++) {
      for (let j = i + 1; j < layout.length; j++) {
        const a = layout[i];
        const b = layout[j];
        const overlaps =
          a.x < b.x + b.width - 1 &&
          a.x + a.width - 1 > b.x &&
          a.y < b.y + b.height - 1 &&
          a.y + a.height - 1 > b.y;
        expect(overlaps).toBe(false);
      }
    }

    const disrupted = simulatePortfolioIrregularOpsWave(clients);
    const staged = disrupted.filter((c) => c.status === 'disrupted_staged');
    expect(staged.length).toBeGreaterThanOrEqual(4);

    // Virtual MosaicItems for CompareWorkbenchOverlay recovery comparison
    const [optA, optB] = portfolioRecoveryToVirtualItems(staged[0], CATALOG_ITEMS[0]);
    expect(optA.id).not.toBe(optB.id);
    expect(optA.title.length).toBeGreaterThan(3);
  });

  it('strictly enforces Rule 4: blocks mcp_drive and watcher_daemon autonomous dispatch until explicit advisor_human sign-off and Tier 3 gate on paid deltas', () => {
    const clients = simulatePortfolioIrregularOpsWave(createSeededAdvisorPortfolio());
    const queue = new SupervisedAutopilotQueue();
    queue.seedFromPortfolio(clients);

    const actions = queue.listActions();
    expect(actions.length).toBeGreaterThanOrEqual(4);
    expect(actions.every((a) => a.status === 'staged_advisor_approval')).toBe(true);

    const paidAction = queue.stageAction({
      clientTripId: clients[0].clientTripId,
      clientName: clients[0].clientName,
      kind: 'audible_cascade',
      title: 'Rebook LHR Keynote Backup Flight (+$380 delta)',
      clientNotificationDraft: 'Hi Mr. Vance, we have secured BA 115 backup — approve to issue.',
      fareDeltaUsd: 380,
      irreversiblePoints: false,
      cancelsPnr: true,
      sourceTrigger: 'watcher_daemon',
    });

    // Rule 4 blocks autonomous watcher_daemon and mcp_drive even if advisorSignOff flag is spoofed
    const daemonTry = queue.attemptDispatch({
      actionId: paidAction.id,
      actorSource: 'watcher_daemon',
      advisorSignOff: true,
    });
    expect(daemonTry.allowed).toBe(false);
    expect(daemonTry.status).toBe('blocked_rule4_advisor_approval_required');

    const mcpDriveTry = queue.attemptDispatch({
      actionId: paidAction.id,
      actorSource: 'mcp_drive',
      advisorSignOff: true,
    });
    expect(mcpDriveTry.allowed).toBe(false);
    expect(mcpDriveTry.status).toBe('blocked_rule4_advisor_approval_required');

    // Advisor human sign-off WITHOUT Tier 3 token is still blocked on paid delta
    const noTier3Try = queue.attemptDispatch({
      actionId: paidAction.id,
      actorSource: 'advisor_human',
      advisorSignOff: true,
      advisorId: 'adv-elena',
    });
    expect(noTier3Try.allowed).toBe(false);
    expect(noTier3Try.status).toBe('blocked_tier3_human_gate');

    // Advisor human sign-off WITH valid tier3_approved_* token dispatches cleanly
    const approved = queue.attemptDispatch({
      actionId: paidAction.id,
      actorSource: 'advisor_human',
      advisorSignOff: true,
      advisorId: 'adv-elena',
      tier3ApprovalToken: 'tier3_approved_advisor_mc_1',
    });
    expect(approved.allowed).toBe(true);
    expect(approved.status).toBe('dispatched_with_advisor_signoff');
  });
});
