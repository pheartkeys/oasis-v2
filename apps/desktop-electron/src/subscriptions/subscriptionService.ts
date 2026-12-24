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
import { findProgram, programEnv, PROGRAMS } from './programs';
import { isNotice, readModels, readOption } from './sessionReply';

const INSTALL_MS = 5 * 60_000;
const DEFAULT_TURN_MS = 20_000;
const MAX_TURN_MS = 180_000;
const MAX_ANSWER_CHARS = 400_000;
const HARMLESS_TOOLS: readonly unknown[] = ['think', 'search', 'fetch'];

/** The person's own signed-in AI programs, reached over the Agent Client Protocol. */
export class SubscriptionService {
  readonly pool: AgentPool;
  private readonly connectorDir: string;
  private readonly savedFile: string;
  private readonly connected: Set<SubscriptionId>;
  private readonly loaded = new Map<SubscriptionId, SubscriptionInfo>();
  private readonly knownEfforts = new Map<string, SubscriptionEffort[]>();
  private readonly turns = new Map<string, (reason: AcpError) => void>();
  private readonly running = new Map<string, Promise<SubscriptionInfo>>();
  private installs: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly opts: { userDataDir: string; searchDirs: () => Promise<string[]>; runner: CliCommandRunner },
  ) {
    this.connectorDir = path.join(opts.userDataDir, 'acp-connectors');
    this.savedFile = path.join(opts.userDataDir, 'subscriptions.json');
    this.connected = new Set(this.readSaved());
    this.pool = new AgentPool(opts.userDataDir, this.connectorDir, opts.searchDirs);
  }

  list(refresh = false): Promise<SubscriptionInfo[]> {
    if (refresh) this.knownEfforts.clear();
    return Promise.all(
      SUBSCRIPTION_IDS.map(async (id) => {
        const here = await this.look(id);
        if (here.status !== 'available' || !this.connected.has(id)) return here;
        const known = refresh ? undefined : this.loaded.get(id);
        return known ?? this.once(`load:${id}`, () => this.load(id, false));
      }),
    );
  }

  connect(id: SubscriptionId): Promise<SubscriptionInfo> {
    return this.once(`connect:${id}`, () => this.load(id, true));
  }

  disconnect(id: SubscriptionId): Promise<SubscriptionInfo> {
    this.connected.delete(id);
    this.loaded.delete(id);
    this.save();
    this.pool.stopSubscription(id);
    return this.look(id);
  }

  installConnector(id: SubscriptionId): Promise<SubscriptionInfo> {
    // One at a time: both connectors go into the same folder.
    const install = this.installs.then(async (): Promise<SubscriptionInfo> => {
      const before = await this.look(id);
      const { connector } = PROGRAMS[id];
      if (before.status !== 'needs_connector' || !connector) return before;
      const dirs = await this.opts.searchDirs();
      const npm = findProgram('npm', dirs);
      if (!npm) return { ...before, detail: 'This needs Node.js. Install it from nodejs.org, then try again.' };
      fs.mkdirSync(this.connectorDir, { recursive: true, mode: 0o700 });
      const target = `${connector.name}@${connector.version}`;
      const run = await this.opts.runner(
        npm,
        ['install', '--prefix', this.connectorDir, '--ignore-scripts', '--no-audit', '--no-fund', target],
        { env: programEnv(dirs), cwd: this.connectorDir, timeoutMs: INSTALL_MS },
      );
      const after = await this.look(id);
      if (run.ok && after.status === 'available') return after;
      return { ...before, detail: "The download didn't finish. Check your connection and try again." };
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
      this.pool.close(agent, session.id);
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

    let stop!: (reason: AcpError) => void;
    const stopped = new Promise<never>((_resolve, reject) => {
      stop = reject;
    });
    stopped.catch(() => undefined);
    this.turns.set(requestId, stop);
    const limit = Math.min(req.timeoutMs ?? DEFAULT_TURN_MS, MAX_TURN_MS);
    const timer = setTimeout(() => stop(new AcpError(`${name} took too long to answer.`)), limit);

    const onUpdate = (update: Json): void => {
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
    let session: Session | null = null;
    let turn: Promise<Json> | null = null;
    try {
      const client = await Promise.race([agent.ready, stopped]);
      const opening = this.pool.take(agent, choice);
      try {
        session = await Promise.race([opening, stopped]);
      } catch (err) {
        void this.pool.keep(agent, choice, opening); // It may still open, and then the next prompt can use it.
        throw err;
      }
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
      if (!isSignedOut(err)) return result(null, messageOf(err));
      this.loaded.delete(choice.subscription);
      this.pool.stop(agent);
      return result(null, `Sign in to ${name} again.`);
    } finally {
      clearTimeout(timer);
      this.turns.delete(requestId);
      if (session) {
        const { id } = session;
        agent.listeners.delete(id);
        turn?.then(() => this.pool.close(agent, id), () => undefined);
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
    this.cancel();
    this.pool.dispose();
  }

  /** What is on this computer. Starts nothing. */
  private async look(id: SubscriptionId): Promise<SubscriptionInfo> {
    const { name, app: appName } = SUBSCRIPTION_META[id];
    const { connector } = PROGRAMS[id];
    const { app, command } = await this.pool.locate(id);
    const base = { id, models: [], defaultModelId: null, checkedAt: Date.now() };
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
    const agent = this.pool.get(id);
    try {
      const session = await this.pool.newSession(agent).catch((err: unknown) => {
        if (!connecting || !isSignedOut(err)) throw err;
        return this.pool.signIn(agent);
      });
      this.pool.close(agent, session.id);
      const { values: models, current } = readModels(session.reply);
      if (models.length === 0) throw new AcpError(`${name} didn't offer any models.`);
      if (agent.stopped) throw new AcpError(STOPPED);
      const info: SubscriptionInfo = { id, status: 'ready', models, defaultModelId: current, detail: null, checkedAt: Date.now() };
      this.loaded.set(id, info);
      if (connecting) {
        this.connected.add(id);
        this.save();
      }
      return info;
    } catch (err) {
      const here = await this.look(id);
      const disconnected = !this.connected.has(id) && messageOf(err) === STOPPED;
      if (here.status !== 'available' || disconnected) return here;
      this.loaded.delete(id);
      if (!isSignedOut(err)) return { ...here, status: 'error', detail: messageOf(err) };
      // It may only read the sign-in when it starts. Not while someone is signing in through it.
      if (connecting || !this.running.has(`connect:${id}`)) this.pool.stop(agent);
      return { ...here, status: 'signed_out', detail: connecting ? messageOf(err) : `Sign in to ${name} to use it here.` };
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
