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
import { AcpError, isJson, shorten, STOPPED, type Json } from './acpClient';
import { AgentPool, isSignedOut, messageOf, type Session } from './agentPool';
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
  private readonly running = new Map<string, Promise<SubscriptionInfo>>();
  private installs: Promise<unknown> = Promise.resolve();
  private disposed = false;

  constructor(
    private readonly opts: { userDataDir: string; searchDirs: () => Promise<string[]>; runner: CliCommandRunner },
  ) {
    this.connectorDir = path.join(opts.userDataDir, 'acp-connectors');
    this.savedFile = path.join(opts.userDataDir, 'subscriptions.json');
    this.connected = new Set(this.readSaved());
    this.pool = new AgentPool(opts.userDataDir, this.connectorDir, opts.searchDirs);
  }

  /** What is known now. Starts none of the programs. */
  list(): Promise<SubscriptionInfo[]> {
    return Promise.all(
      SUBSCRIPTION_IDS.map(async (id) => {
        const here = await this.look(id);
        return here.status === 'available' && here.connected ? (this.known.get(id) ?? here) : here;
      }),
    );
  }

  refresh(id: SubscriptionId): Promise<SubscriptionInfo> {
    return this.once(`refresh:${id}`, async () => {
      for (const key of this.knownEfforts.keys()) if (key.startsWith(`${id} `)) this.knownEfforts.delete(key);
      const here = await this.look(id);
      return here.status === 'available' && here.connected ? this.load(id, false) : here;
    });
  }

  connect(id: SubscriptionId): Promise<SubscriptionInfo> {
    return this.once(`connect:${id}`, () => this.load(id, true));
  }

  disconnect(id: SubscriptionId): Promise<SubscriptionInfo> {
    this.connected.delete(id);
    this.known.delete(id);
    this.save();
    this.pool.stopSubscription(id);
    return this.look(id);
  }

  installConnector(id: SubscriptionId): Promise<SubscriptionInfo> {
    // One at a time: a second click finds the first one's result.
    const install = this.installs.then(async (): Promise<SubscriptionInfo> => {
      const before = await this.look(id);
      const { connector } = PROGRAMS[id];
      if (before.status !== 'needs_connector' || !connector) return before;
      const dirs = await this.opts.searchDirs();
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
    if (!this.connected.has(id)) return [];
    const key = `${id} ${modelId}`;
    const known = this.knownEfforts.get(key);
    if (known) return known;
    try {
      const agent = this.pool.get(id);
      const session = await this.pool.open(agent, { subscription: id, modelId });
      this.pool.end(agent, session.id);
      const values = readOption(session.reply.configOptions, 'thought_level')?.values ?? [];
      const efforts = values.map((v) => ({ id: v.id, name: v.name }));
      this.knownEfforts.set(key, efforts);
      return efforts;
    } catch {
      return [];
    }
  }

  async prewarm(choice: CommandModelChoice): Promise<void> {
    if (this.connected.has(choice.subscription)) await this.pool.keep(this.pool.get(choice.subscription), choice);
  }

  async prompt(req: SubscriptionPromptRequest, onChunk: (text: string) => void): Promise<SubscriptionPromptResult> {
    const { choice, requestId } = req;
    const { name } = SUBSCRIPTION_META[choice.subscription];
    const startedAt = Date.now();
    let text = '';
    let notice = '';
    let firstTokenMs: number | null = null;
    const result = (stopReason: string | null, error?: string): SubscriptionPromptResult => ({
      ok: !error,
      text,
      modelId: choice.modelId,
      stopReason,
      firstTokenMs,
      totalMs: Date.now() - startedAt,
      ...(error ? { error } : {}),
    });
    if (!this.connected.has(choice.subscription)) return result(null, `Connect ${name} first.`);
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
    const timer = setTimeout(() => stop(new AcpError(`${name} took too long to answer.`)), limit);

    const onUpdate = (update: Json): void => {
      if (halted) return;
      const { sessionUpdate, content } = update;
      if (sessionUpdate === 'tool_call' || (sessionUpdate === 'tool_call_update' && update.kind)) {
        if (HARMLESS_TOOLS.includes(update.kind)) return;
        stop(new AcpError(`${name} tried to use a tool on this computer, so Oasis stopped it.`));
      }
      if (sessionUpdate !== 'agent_message_chunk' || !isJson(content) || typeof content.text !== 'string') return;
      if (!content.text) return;
      if (isNotice(choice.subscription, update, content.text)) {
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

    const agent = this.pool.get(choice.subscription);
    const { session: opening, leave } = this.pool.take(agent, choice);
    let session: Session | null = null;
    let turn: Promise<Json> | null = null;
    try {
      const client = await Promise.race([agent.ready, stopped]);
      session = await Promise.race([opening, stopped]);
      const sessionId = session.id;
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
      if (session && turn) this.pool.cancelTurn(agent, session.id, turn);
      else if (halted) void this.pool.keep(agent, choice, opening); // It may still open, for the next prompt.
      if (!isSignedOut(err)) return result(null, messageOf(err));
      this.pool.stop(agent);
      this.known.set(choice.subscription, { ...(await this.look(choice.subscription)), status: 'signed_out', detail: `Sign in to ${name} to use it here.` });
      return result(null, `Sign in to ${name} again.`);
    } finally {
      clearTimeout(timer);
      this.turns.delete(requestId);
      const used = session?.id;
      if (used !== undefined) agent.listeners.delete(used);
      void Promise.allSettled([opening, turn]).then(() => {
        if (used !== undefined) this.pool.end(agent, used);
        leave();
      });
      if (used !== undefined) {
        this.pool.touch(agent);
        void this.pool.keep(agent, choice);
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

  /** What is on this computer. Starts nothing. */
  private async look(id: SubscriptionId): Promise<SubscriptionInfo> {
    const { name, app: appName } = SUBSCRIPTION_META[id];
    const { connector } = PROGRAMS[id];
    const { app, command } = await this.pool.locate(id);
    const base = { id, connected: this.connected.has(id), models: [], defaultModelId: null, checkedAt: Date.now() };
    if (!app) return { ...base, status: 'not_installed', detail: `Install ${appName} and sign in to use ${name} here.` };
    if (command || !connector) return { ...base, status: 'available', detail: null };
    return {
      ...base,
      status: 'needs_connector',
      detail: `${name} needs a small connector to work with Oasis.`,
      connector: { name: connector.name, version: connector.version },
    };
  }

  /** Opens a session to read the models. With `connecting`, signs in when needed and remembers the subscription. */
  private async load(id: SubscriptionId, connecting: boolean): Promise<SubscriptionInfo> {
    const { name } = SUBSCRIPTION_META[id];
    let agent = this.pool.get(id);
    try {
      let session: Session;
      try {
        session = await this.pool.newSession(agent);
      } catch (err) {
        if (!connecting || !isSignedOut(err)) throw err;
        ({ agent, session } = await this.pool.signIn(agent));
      }
      this.pool.end(agent, session.id);
      const { values: models, current } = readModels(session.reply);
      if (models.length === 0) throw new AcpError(`${name} didn't offer any models.`);
      if (agent.stopped) throw new AcpError(STOPPED);
      if (connecting) {
        this.connected.add(id);
        this.save();
      }
      const info: SubscriptionInfo = { id, status: 'ready', connected: true, models, defaultModelId: current, detail: null, checkedAt: Date.now() };
      this.known.set(id, info);
      return info;
    } catch (err) {
      const signedOut = isSignedOut(err);
      // It may only read the sign-in when it starts. Not while someone is signing in through it.
      if (signedOut && (connecting || !this.running.has(`connect:${id}`))) this.pool.stop(agent);
      const here = await this.look(id);
      if (here.status !== 'available' || (!here.connected && messageOf(err) === STOPPED)) return here;
      const detail = signedOut && !connecting ? `Sign in to ${name} to use it here.` : messageOf(err);
      const info: SubscriptionInfo = { ...here, status: signedOut ? 'signed_out' : 'error', detail };
      if (here.connected) this.known.set(id, info);
      return info;
    }
  }

  /** Callers that ask for the same thing at the same time share one run. */
  private once(key: string, run: () => Promise<SubscriptionInfo>): Promise<SubscriptionInfo> {
    const running = this.running.get(key);
    if (running) return running;
    const next = run().finally(() => this.running.delete(key));
    this.running.set(key, next);
    return next;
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
