import { detectWafCaptchaChallenge } from '../intelligence/domDistiller';
import type {
  ComputerNodeState,
  ComputerNodeTarget,
  ComputerTaskKind,
  ComputerTaskRequest,
  ComputerTaskResult,
  ComputerTaskRunner,
  FleetRoutingConfig,
  RemotePipFrame,
} from './computerFleetTypes';

const SENSITIVE_KEYS = new Set(['password', 'totpseed', 'rawcardnumber', 'rawcvv', 'cvv', 'pan', 'passphrase']);
const isAvailable = (node: ComputerNodeState): boolean => node.status === 'online' || node.status === 'degraded';
const cloneNode = (n: ComputerNodeState): ComputerNodeState => ({
  ...n,
  activeDuties: [...n.activeDuties],
  activeSessionIds: [...n.activeSessionIds],
});

function hasSensitivePayload(payload?: Record<string, unknown>): boolean {
  return Boolean(payload && Object.keys(payload).some((k) => SENSITIVE_KEYS.has(k.toLowerCase())));
}

export interface TargetResolution {
  target: ComputerNodeTarget | null;
  preferred: ComputerNodeTarget;
  usedFailover: boolean;
  reason?: string;
}

export class ComputerExecutionRouter {
  private nodes: Record<ComputerNodeTarget, ComputerNodeState>;
  private config: FleetRoutingConfig;
  private pipFramesBySession = new Map<string, RemotePipFrame>();
  private terminatedSessions = new Set<string>();

  constructor(options?: {
    globalTarget?: ComputerNodeTarget;
    failoverEnabled?: boolean;
    localEndpointUrl?: string;
    cloudEndpointUrl?: string;
    nowMs?: number;
  }) {
    const now = options?.nowMs ?? Date.now();
    this.config = {
      globalTarget: options?.globalTarget ?? 'local_machine',
      taskOverrides: {},
      failoverEnabled: options?.failoverEnabled ?? true,
    };
    this.nodes = {
      local_machine: {
        target: 'local_machine', label: 'Local Machine', status: 'online', cpuPct: 18, tokensPerMin: 2400,
        activeDuties: [], endpointUrl: options?.localEndpointUrl ?? 'http://127.0.0.1:4319', lastHeartbeatAt: now, activeSessionIds: [],
      },
      cloud_computer: {
        target: 'cloud_computer', label: 'Cloud Computer', status: 'online', cpuPct: 12, tokensPerMin: 4800,
        activeDuties: [], endpointUrl: options?.cloudEndpointUrl ?? 'https://compute.oasis.internal/v1', lastHeartbeatAt: now, activeSessionIds: [],
      },
    };
  }

  public setGlobalTarget(target: ComputerNodeTarget): FleetRoutingConfig {
    this.config.globalTarget = target;
    return this.getRoutingConfig();
  }

  public setTaskTarget(kind: ComputerTaskKind, target: ComputerNodeTarget | null): FleetRoutingConfig {
    if (target === null) delete this.config.taskOverrides[kind];
    else this.config.taskOverrides[kind] = target;
    return this.getRoutingConfig();
  }

  public setFailoverEnabled(enabled: boolean): FleetRoutingConfig {
    this.config.failoverEnabled = enabled;
    return this.getRoutingConfig();
  }

  public getRoutingConfig(): FleetRoutingConfig {
    return { globalTarget: this.config.globalTarget, taskOverrides: { ...this.config.taskOverrides }, failoverEnabled: this.config.failoverEnabled };
  }

  public getNodeState(target: ComputerNodeTarget): ComputerNodeState {
    return cloneNode(this.nodes[target]);
  }

  public listNodes(): ComputerNodeState[] {
    return [cloneNode(this.nodes.local_machine), cloneNode(this.nodes.cloud_computer)];
  }

  public updateNodeTelemetry(
    target: ComputerNodeTarget,
    patch: Partial<Pick<ComputerNodeState, 'status' | 'cpuPct' | 'tokensPerMin' | 'endpointUrl' | 'lastHeartbeatAt'>>,
  ): ComputerNodeState {
    Object.assign(this.nodes[target], patch);
    return cloneNode(this.nodes[target]);
  }

  public pauseNode(target: ComputerNodeTarget): ComputerNodeState {
    this.nodes[target].status = 'paused';
    return cloneNode(this.nodes[target]);
  }

  public resumeNode(target: ComputerNodeTarget): ComputerNodeState {
    this.nodes[target].status = 'online';
    this.nodes[target].lastHeartbeatAt = Date.now();
    return cloneNode(this.nodes[target]);
  }

  public terminateActiveSession(sessionId: string): boolean {
    let found = false;
    this.terminatedSessions.add(sessionId);
    for (const node of [this.nodes.local_machine, this.nodes.cloud_computer]) {
      const idx = node.activeSessionIds.indexOf(sessionId);
      if (idx !== -1) { node.activeSessionIds.splice(idx, 1); found = true; }
      const before = node.activeDuties.length;
      node.activeDuties = node.activeDuties.filter((d) => !d.startsWith(`${sessionId}:`));
      if (node.activeDuties.length !== before) found = true;
    }
    if (this.pipFramesBySession.delete(sessionId)) found = true;
    return found;
  }

  public getLatestPipFrame(sessionId?: string): RemotePipFrame | null {
    if (sessionId) return this.pipFramesBySession.get(sessionId) ?? null;
    const frames = this.listPipFrames();
    return frames[0] ?? null;
  }

  public listPipFrames(): RemotePipFrame[] {
    return Array.from(this.pipFramesBySession.values()).sort((a, b) => b.capturedAt - a.capturedAt);
  }

  public resolveTargetForTask(kind: ComputerTaskKind, preferredOverride?: ComputerNodeTarget): TargetResolution {
    const preferred = preferredOverride ?? this.config.taskOverrides[kind] ?? this.config.globalTarget;
    const prefNode = this.nodes[preferred];
    if (isAvailable(prefNode)) return { target: preferred, preferred, usedFailover: false };
    if (this.config.failoverEnabled) {
      const alt: ComputerNodeTarget = preferred === 'local_machine' ? 'cloud_computer' : 'local_machine';
      if (isAvailable(this.nodes[alt])) {
        return { target: alt, preferred, usedFailover: true, reason: `Preferred node "${preferred}" is ${prefNode.status}; failed over to "${alt}"` };
      }
    }
    return { target: null, preferred, usedFailover: false, reason: `No computer node available (preferred "${preferred}" is ${prefNode.status}, failover=${this.config.failoverEnabled})` };
  }

  public async dispatchTask(
    req: ComputerTaskRequest,
    runners?: Partial<Record<ComputerNodeTarget, ComputerTaskRunner>>,
  ): Promise<ComputerTaskResult> {
    const carriesSecrets = Boolean(req.containsCredentials) || hasSensitivePayload(req.payload);
    if (
      req.credentialContext === 'llm_prompt' ||
      req.credentialContext === 'telemetry' ||
      (carriesSecrets && req.credentialContext !== 'isolated_browser_autofill')
    ) {
      throw new Error(
        `ZERO_KNOWLEDGE_BOUNDARY: Computer task "${req.taskId}" attempted to pass credentials into forbidden context "${req.credentialContext ?? 'unspecified'}"`,
      );
    }

    const started = Date.now();
    const sessionId = req.sessionId ?? `sess-${req.taskId}`;
    this.terminatedSessions.delete(sessionId);

    const resolution = this.resolveTargetForTask(req.kind, req.preferredTarget);
    if (!resolution.target) {
      return { ok: false, taskId: req.taskId, sessionId, executedOn: resolution.preferred, usedFailover: false, durationMs: Date.now() - started, tokensUsed: 0, error: resolution.reason };
    }

    const node = this.nodes[resolution.target];
    const dutyLabel = `${sessionId}:${req.title}`;
    if (!node.activeSessionIds.includes(sessionId)) node.activeSessionIds.push(sessionId);
    node.activeDuties.push(dutyLabel);
    node.lastHeartbeatAt = Date.now();

    let keepAlive = false;
    try {
      const runner = runners?.[resolution.target];
      const runOut = runner
        ? await runner(req, cloneNode(node))
        : { output: { simulated: true, kind: req.kind, target: resolution.target }, tokensUsed: 220, rawHtml: req.rawHtmlHint };

      const html = runOut.rawHtml ?? req.rawHtmlHint ?? '';
      const waf = html ? detectWafCaptchaChallenge(html) : { requiresHumanAssist: false, wafSignature: null };
      const requiresHumanAssist = Boolean(runOut.pipFrame?.requiresHumanAssist || waf.requiresHumanAssist);
      const wafSignature = runOut.pipFrame?.wafSignature ?? waf.wafSignature ?? null;
      keepAlive = requiresHumanAssist && !this.terminatedSessions.has(sessionId);

      const pipFrame: RemotePipFrame = {
        sessionId,
        nodeTarget: resolution.target,
        url: runOut.pipFrame?.url ?? req.url ?? node.endpointUrl,
        title: runOut.pipFrame?.title ?? req.title,
        viewportWidth: runOut.pipFrame?.viewportWidth ?? 1280,
        viewportHeight: runOut.pipFrame?.viewportHeight ?? 720,
        capturedAt: Date.now(),
        requiresHumanAssist,
        wafSignature,
        statusMessage:
          runOut.pipFrame?.statusMessage ??
          (requiresHumanAssist
            ? `Paused for interactive human assist (${wafSignature ?? 'CAPTCHA'})`
            : `Completed ${req.kind} on ${node.label}`),
        frameDataUrl: runOut.pipFrame?.frameDataUrl,
      };
      if (!this.terminatedSessions.has(sessionId)) this.pipFramesBySession.set(sessionId, pipFrame);

      return {
        ok: true, taskId: req.taskId, sessionId, executedOn: resolution.target,
        usedFailover: resolution.usedFailover, failoverReason: resolution.reason,
        durationMs: Date.now() - started, tokensUsed: runOut.tokensUsed ?? 0,
        pipFrame, output: runOut.output,
      };
    } catch (err) {
      return {
        ok: false, taskId: req.taskId, sessionId, executedOn: resolution.target,
        usedFailover: resolution.usedFailover, failoverReason: resolution.reason,
        durationMs: Date.now() - started, tokensUsed: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      if (!keepAlive) {
        node.activeSessionIds = node.activeSessionIds.filter((s) => s !== sessionId);
        node.activeDuties = node.activeDuties.filter((d) => d !== dutyLabel);
      }
    }
  }
}
