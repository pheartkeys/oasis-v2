import fs from 'node:fs';
import path from 'node:path';
import {
  SUBSCRIPTION_IDS,
  SUBSCRIPTION_META,
  type CommandModelChoice,
  type SubscriptionEffort,
  type SubscriptionId,
  type SubscriptionInfo,
  type SubscriptionPromptRequest,
  type SubscriptionPromptResult,
} from '@oasis/shared';
import type { CliCommandRunner } from '../ai/providerDrivers';
import { AcpError, isJson, shorten, STOPPED, TOO_SLOW, type Json } from './acpClient';
import { AgentPool, isSignedOut, messageOf, type Limit, type Session } from './agentPool';
import { downloadConnector } from './connectorDownload';
import { stopAllGroups } from './processGroups';
import { findProgram, programEnv, PROGRAMS } from './programs';
import { isNotice, readModels, readOption } from './sessionReply';

const DEFAULT_TURN_MS = 20_000;
const MAX_TURN_MS = 180_000;
const MAX_ANSWER_CHARS = 200_000;
const HARMLESS_TOOLS: readonly unknown[] = ['think', 'search', 'fetch'];

/** The person's own signed-in AI programs, reached over the Agent Client Protocol. */
export class SubscriptionService {
  readonly pool: AgentPool;
  private readonly connectorDir: string;
  private readonly savedFile: string;
  private readonly connected: Set<SubscriptionId>;
  /** What the last look at each connected program found. */
  private readonly known = new Map<SubscriptionId, SubscriptionInfo>();
  private readonly knownEfforts = new Map<string, SubscriptionEffort[]>();
  private readonly turns = new Map<string, (reason: AcpError) => void>();
  /** The connect or refresh that is running for a subscription. */
  private readonly running = new Map<SubscriptionId, { connecting: boolean; result: Promise<SubscriptionInfo> }>();
  /** Goes up when the person connects or disconnects. What started before that may not stop or save anything any more. */
  private readonly generations = new Map<SubscriptionId, number>();
  /** Where to look for programs. Empty until the login shell has told, which can take a few seconds. */
  private dirs: string[] | null = null;
  private readonly found: Promise<void>;
  private installs: Promise<unknown> = Promise.resolve();
  private disposed = false;

  constructor(
    private readonly opts: { userDataDir: string; searchDirs: () => Promise<string[]>; runner: CliCommandRunner },
  ) {
    this.connectorDir = path.join(opts.userDataDir, 'acp-connectors');
    this.savedFile = path.join(opts.userDataDir, 'subscriptions.json');
    this.connected = new Set(this.readSaved());
    this.pool = new AgentPool(
      opts.userDataDir,
      this.connectorDir,
      opts.searchDirs,
      (id) => this.connected.has(id),
      (id) => this.running.has(id),
    );
    this.found = opts.searchDirs().then((dirs) => {
      this.dirs = dirs;
    });
  }

  /** What is known now. Waits for nothing and starts nothing. */
  list(): SubscriptionInfo[] {
    return SUBSCRIPTION_IDS.map((id) => this.now(id));
  }

  /** While the person is connecting, that is the answer. */
  refresh(id: SubscriptionId): Promise<SubscriptionInfo> {
    return this.running.get(id)?.result ?? this.run(id, false);
  }

  connect(id: SubscriptionId): Promise<SubscriptionInfo> {
    const running = this.running.get(id);
    if (running?.connecting) return running.result;
    this.renew(id);
    return this.run(id, true);
  }

  async disconnect(id: SubscriptionId): Promise<SubscriptionInfo> {
    this.renew(id);
    this.running.delete(id);
    this.connected.delete(id);
    this.known.delete(id);
    this.save();
    this.pool.stopSubscription(id);
    await this.found;
    return this.now(id);
  }

  installConnector(id: SubscriptionId): Promise<SubscriptionInfo> {
    // One at a time: a second click finds the first one's result.
    const install = this.installs.then(async (): Promise<SubscriptionInfo> => {
      const dirs = await this.opts.searchDirs();
      await this.found;
      const before = this.look(id);
      const { connector } = PROGRAMS[id];
      if (before.status !== 'needs_connector' || !connector) return before;
      const npm = findProgram('npm', dirs);
      if (!npm) return { ...before, detail: 'This needs Node.js. Install it from nodejs.org, then try again.' };
      if (this.disposed) throw new AcpError(STOPPED);
      const done = await downloadConnector(connector, {
        root: this.connectorDir,
        target: path.join(this.connectorDir, id),
        npm,
        env: programEnv(dirs),
        runner: this.opts.runner,
      });
      return done ? this.look(id) : { ...before, detail: "The download didn't finish. Check your connection and try again." };
    });
    this.installs = install.catch(() => undefined);
    return install;
  }

  /** Empty when the model has no such setting, or when the program can't say. */
  async efforts(id: SubscriptionId, modelId: string): Promise<SubscriptionEffort[]> {
    if (!this.usable(id)) return [];
    const key = `${id} ${modelId}`;
    const known = this.knownEfforts.get(key);
    if (known) return known;
    try {
      const session = await this.pool.open({ subscription: id, modelId });
      this.pool.end(session);
      const values = readOption(session.reply.configOptions, 'thought_level')?.values ?? [];
      const efforts = values.map((v) => ({ id: v.id, name: v.name }));
      this.knownEfforts.set(key, efforts);
      return efforts;
    } catch {
      return [];
    }
  }

  async prewarm(choice: CommandModelChoice): Promise<void> {
    if (this.usable(choice.subscription)) await this.pool.keep(choice);
  }

  async prompt(req: SubscriptionPromptRequest, onChunk: (text: string) => void): Promise<SubscriptionPromptResult> {
    const { choice, requestId } = req;
    const id = choice.subscription;
    const { name } = SUBSCRIPTION_META[id];
    const generation = this.generations.get(id);
    const startedAt = Date.now();
    let text = '';
    let notice = '';
    let firstTokenMs: number | null = null;
    let failed: SubscriptionPromptResult['failed'];
    const result = (stopReason: string | null, error?: string): SubscriptionPromptResult => ({
      ok: !error,
      text,
      modelId: choice.modelId,
      stopReason,
      firstTokenMs,
      totalMs: Date.now() - startedAt,
      ...(error ? { error } : {}),
      ...(failed ? { failed } : {}),
    });
    if (this.running.get(id)?.connecting) return result(null, `Still connecting to ${name}. Try again in a moment.`);
    if (!this.connected.has(id)) return result(null, `Connect ${name} first.`);
    if (this.turns.has(requestId)) return result(null, 'That request is already running.');

    let halted = false;
    let stop!: (reason: AcpError) => void;
    const stopped = new Promise<never>((_resolve, reject) => {
      stop = (reason) => {
        halted = true;
        reject(reason);
      };
    });
    stopped.catch(() => undefined);
    this.turns.set(requestId, stop);
    const limit = Math.min(req.timeoutMs ?? DEFAULT_TURN_MS, MAX_TURN_MS);
    const timer = setTimeout(() => {
      failed = 'slow';
      stop(new AcpError(`${name} took too long to answer.`));
    }, limit);

    const onUpdate = (update: Json): void => {
      if (halted) return;
      const { sessionUpdate, content } = update;
      if (sessionUpdate === 'tool_call' || (sessionUpdate === 'tool_call_update' && update.kind)) {
        if (HARMLESS_TOOLS.includes(update.kind)) return;
        failed = 'tool';
        stop(new AcpError(`${name} tried to use a tool on this computer, so Oasis stopped it.`));
      }
      if (sessionUpdate !== 'agent_message_chunk' || !isJson(content) || typeof content.text !== 'string') return;
      if (!content.text) return;
      if (isNotice(id, update, content.text)) {
        notice = shorten(content.text);
        return;
      }
      if (text.length + content.text.length > MAX_ANSWER_CHARS) {
        stop(new AcpError(`${name} sent too long an answer.`));
        return;
      }
      firstTokenMs ??= Date.now() - startedAt;
      text += content.text;
      onChunk(content.text);
    };

    const { session: opening, leave } = this.pool.take(choice, () => halted);
    let session: Session | null = null;
    let turn: Promise<Json> | null = null;
    try {
      session = await Promise.race([opening, stopped]);
      const { agent, client, id: sessionId } = session;
      agent.listeners.set(sessionId, onUpdate);
      const words = req.system ? `${req.system}\n\n${req.text}` : req.text;
      // A leading slash is a command to these programs, and "/logout" would sign the person out.
      const prompt = [{ type: 'text', text: words.trimStart().startsWith('/') ? `Message: ${words}` : words }];
      turn = client.request('session/prompt', { sessionId, prompt }, MAX_TURN_MS * 2);
      const reply = await Promise.race([turn, stopped]);
      const stopReason = typeof reply.stopReason === 'string' ? reply.stopReason : null;
      if (stopReason !== 'end_turn' && stopReason !== 'max_tokens') return result(stopReason, `${name} stopped before finishing.`);
      if (text) return result(stopReason);
      return result(stopReason, notice ? `${name} says: ${notice}` : `${name} sent an empty answer.`);
    } catch (err) {
      if (session && turn) this.pool.cancelTurn(session, turn);
      else if (halted) void this.pool.keep(choice, opening); // It may still open, for the next prompt.
      if (messageOf(err) === TOO_SLOW) failed = 'slow';
      if (!isSignedOut(err)) return result(null, messageOf(err));
      if (this.generations.get(id) === generation) {
        this.pool.stopSubscription(id);
        this.known.set(id, { ...this.look(id), status: 'signed_out', detail: `Sign in to ${name} to use it here.` });
      }
      return result(null, `Sign in to ${name} again.`);
    } finally {
      clearTimeout(timer);
      this.turns.delete(requestId);
      const used = session;
      used?.agent.listeners.delete(used.id);
      void Promise.allSettled([opening, turn]).then(() => {
        if (used) this.pool.end(used);
        leave();
      });
      if (used && !used.agent.stopped) {
        this.pool.touch(used.agent);
        void this.prewarm(choice);
      }
    }
  }

  cancel(requestId?: string): void {
    const turns = requestId === undefined ? [...this.turns.values()] : [this.turns.get(requestId)];
    for (const stop of turns) stop?.(new AcpError(STOPPED));
  }

  dispose(): void {
    this.disposed = true;
    this.cancel();
    this.pool.dispose();
    stopAllGroups(); // A download or the login shell may still be running.
  }

  private now(id: SubscriptionId): SubscriptionInfo {
    const here = this.look(id);
    return here.status === 'available' && here.connected ? (this.known.get(id) ?? here) : here;
  }

  /** What is on this computer. Starts nothing. */
  private look(id: SubscriptionId): SubscriptionInfo {
    const { name, app: appName } = SUBSCRIPTION_META[id];
    const { connector } = PROGRAMS[id];
    const base = { id, connected: this.connected.has(id), models: [], defaultModelId: null, checkedAt: Date.now() };
    // Not looked yet, and `checkedAt: 0` says so. Connecting works already: it waits for the answer.
    if (!this.dirs) return { ...base, status: 'available', detail: `Looking for ${appName} on this computer.`, checkedAt: 0 };
    const { app, command } = this.pool.locate(id, this.dirs);
    if (!app) return { ...base, status: 'not_installed', detail: `Install ${appName} and sign in to use ${name} here.` };
    if (command || !connector) return { ...base, status: 'available', detail: null };
    return {
      ...base,
      status: 'needs_connector',
      detail: `${name} needs a small connector to work with Oasis.`,
      connector: { name: connector.name, version: connector.version },
    };
  }

  /** Not while the person is connecting: a request that fails could stop the program they are signing in with. */
  private usable(id: SubscriptionId): boolean {
    return this.connected.has(id) && !this.running.get(id)?.connecting;
  }

  private renew(id: SubscriptionId): void {
    this.generations.set(id, (this.generations.get(id) ?? 0) + 1);
  }

  private run(id: SubscriptionId, connecting: boolean): Promise<SubscriptionInfo> {
    const result = this.load(id, connecting).finally(() => {
      if (this.running.get(id)?.result === result) this.running.delete(id);
    });
    this.running.set(id, { connecting, result });
    return result;
  }

  /** Opens a session to read the models. With `connecting`, signs in when needed and remembers the subscription. */
  private async load(id: SubscriptionId, connecting: boolean): Promise<SubscriptionInfo> {
    const { name } = SUBSCRIPTION_META[id];
    const generation = this.generations.get(id);
    const outdated = (): boolean => this.generations.get(id) !== generation;
    const began = Date.now();
    const limit: Limit = { until: connecting ? Date.now() + this.pool.signInMs : Infinity, skip: outdated };
    await this.found;
    const before = this.look(id);
    if (before.status !== 'available' || !(connecting || before.connected)) return before;
    for (const key of this.knownEfforts.keys()) if (key.startsWith(`${id} `)) this.knownEfforts.delete(key);
    try {
      if (outdated()) throw new AcpError(STOPPED);
      let session: Session;
      try {
        session = await this.pool.newSession(this.pool.get(id, limit.until), limit);
      } catch (err) {
        if (!connecting || !isSignedOut(err) || outdated()) throw err;
        session = await this.pool.signIn(id, limit);
      }
      this.pool.end(session);
      const { values: models, current } = readModels(session.reply);
      if (models.length === 0) throw new AcpError(`${name} didn't offer any models.`);
      if (outdated() || session.agent.stopped) throw new AcpError(STOPPED);
      if (connecting) {
        this.connected.add(id);
        this.save();
      }
      const info: SubscriptionInfo = { id, status: 'ready', connected: true, models, defaultModelId: current, detail: null, checkedAt: Date.now() };
      this.known.set(id, info);
      return info;
    } catch (err) {
      // The person has connected or disconnected since, so that decides.
      if (outdated()) return this.running.get(id)?.result ?? this.now(id);
      const signedOut = isSignedOut(err);
      // It may only read the sign-in when it starts, and one that isn't connected has nothing more to do.
      if (signedOut || !this.connected.has(id)) this.pool.stopSubscription(id);
      const here = this.look(id);
      if (here.status !== 'available') return here;
      const stopped = messageOf(err) === STOPPED;
      // Something else stopped the program. What that saved since is newer, and anything older is no longer true.
      if (stopped && (this.known.get(id)?.checkedAt ?? 0) > began) return this.now(id);
      const detail = signedOut && !connecting ? `Sign in to ${name} to use it here.` : stopped ? `${name} stopped. Try again.` : messageOf(err);
      const info: SubscriptionInfo = { ...here, status: signedOut ? 'signed_out' : 'error', detail };
      if (here.connected) this.known.set(id, info);
      return info;
    }
  }

  private readSaved(): SubscriptionId[] {
    try {
      const saved: unknown = JSON.parse(fs.readFileSync(this.savedFile, 'utf8'));
      const ids: unknown[] = isJson(saved) && Array.isArray(saved.connected) ? saved.connected : [];
      return SUBSCRIPTION_IDS.filter((id) => ids.includes(id));
    } catch {
      return []; // Nothing saved yet.
    }
  }

  private save(): void {
    fs.mkdirSync(path.dirname(this.savedFile), { recursive: true });
    fs.writeFileSync(this.savedFile, JSON.stringify({ connected: [...this.connected] }), { mode: 0o600 });
  }
}
