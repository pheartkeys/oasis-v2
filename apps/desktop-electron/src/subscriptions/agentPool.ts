import fs from 'node:fs';
import path from 'node:path';
import { SUBSCRIPTION_META, type CommandModelChoice, type SubscriptionId } from '@oasis/shared';
import { AcpClient, AcpError, asList, isJson, STOPPED, type Json } from './acpClient';
import { findProgram, programEnv, PROGRAMS } from './programs';
import { readModels, readOption, strictestMode } from './sessionReply';

const SETUP_MS = 30_000;
const SIGN_IN_MS = 5 * 60_000;
const MAX_SPARES = 3;
const SIGNED_OUT = -32000;

export const isSignedOut = (err: unknown): boolean => err instanceof AcpError && err.code === SIGNED_OUT;
export const messageOf = (err: unknown): string => (err instanceof AcpError ? err.message : 'Something went wrong.');
const keyOf = (c: CommandModelChoice): string => JSON.stringify([c.subscription, c.modelId, c.effort]);

/** One running provider program. */
export interface Agent {
  id: SubscriptionId;
  ready: Promise<AcpClient>;
  client: AcpClient | null;
  stopped: boolean;
  canClose: boolean;
  authMethods: Json[];
  listeners: Map<string, (update: Json) => void>;
  /** The model it was last told to use, in any session. */
  model?: string;
  idle?: NodeJS.Timeout;
}

export interface Session {
  id: string;
  reply: Json;
}

/** Keeps at most one program running per subscription, and a few sessions open ahead of time. */
export class AgentPool {
  idleMs = 10 * 60_000;
  cancelGraceMs = 5_000;

  private readonly workDir: string;
  private readonly settingsDir: string;
  private readonly agents = new Map<SubscriptionId, Agent>();
  private readonly spares = new Map<string, { agent: Agent; session: Promise<Session> }>();
  private disposed = false;

  constructor(
    userDataDir: string,
    private readonly connectorDir: string,
    private readonly searchDirs: () => Promise<string[]>,
  ) {
    this.workDir = path.join(userDataDir, 'acp-workspace');
    this.settingsDir = path.join(userDataDir, 'acp-settings');
    fs.rmSync(this.workDir, { recursive: true, force: true });
  }

  /** Where the provider's app and the program that speaks ACP for it are. Starts nothing. */
  async locate(id: SubscriptionId): Promise<{ app: string | null; command: string | null }> {
    const { app: appName, connector } = PROGRAMS[id];
    const dirs = await this.searchDirs();
    const app = findProgram(appName, dirs);
    if (!connector) return { app, command: app };
    return { app, command: findProgram(connector.bin, [path.join(this.connectorDir, 'node_modules/.bin'), ...dirs]) };
  }

  get(id: SubscriptionId): Agent {
    let agent = this.agents.get(id);
    if (!agent) {
      const fresh: Agent = { id, ready: null!, client: null, stopped: false, canClose: false, authMethods: [], listeners: new Map() };
      this.agents.set(id, fresh);
      fresh.ready = this.start(fresh);
      fresh.ready.catch(() => this.stop(fresh));
      agent = fresh;
    }
    this.touch(agent);
    return agent;
  }

  /** Every use ends well within the idle time, so it is enough to restart the clock when one begins or ends. */
  touch(agent: Agent): void {
    clearTimeout(agent.idle);
    if (agent.stopped) return;
    agent.idle = setTimeout(() => this.stop(agent), this.idleMs);
    agent.idle.unref();
  }

  stop(agent: Agent): void {
    agent.stopped = true;
    clearTimeout(agent.idle);
    if (this.agents.get(agent.id) === agent) this.agents.delete(agent.id);
    for (const [key, spare] of this.spares) if (spare.agent === agent) this.spares.delete(key);
    agent.client?.stop();
  }

  stopSubscription(id: SubscriptionId): void {
    const agent = this.agents.get(id);
    if (agent) this.stop(agent);
  }

  dispose(): void {
    this.disposed = true;
    for (const agent of [...this.agents.values()]) this.stop(agent);
  }

  async newSession(agent: Agent): Promise<Session> {
    const client = await agent.ready;
    const reply = await client.request('session/new', { cwd: this.workDir, mcpServers: [] }, SETUP_MS);
    if (typeof reply.sessionId !== 'string') throw new AcpError("The program didn't open a session.");
    return { id: reply.sessionId, reply };
  }

  /** A new session in the strictest mode on offer, then with the model, then with the effort. */
  async open(agent: Agent, choice: CommandModelChoice): Promise<Session> {
    const client = await agent.ready;
    const session = await this.newSession(agent);
    const { id: sessionId, reply } = session;
    try {
      const modeId = strictestMode(reply);
      if (modeId) await client.request('session/set_mode', { sessionId, modeId }, SETUP_MS);

      const { modelId } = choice;
      const models = readModels(reply);
      if (!models.values.some((m) => m.id === modelId)) {
        throw new AcpError(`${SUBSCRIPTION_META[agent.id].name} no longer offers this model. Pick another one.`);
      }
      if (models.current !== modelId) await this.setModel(agent, session, modelId);

      // A model without the chosen effort just answers at its own pace.
      const effort = readOption(reply.configOptions, 'thought_level');
      if (choice.effort && effort?.current !== choice.effort && effort?.values.some((e) => e.id === choice.effort)) {
        await client.request('session/set_config_option', { sessionId, configId: effort.configId, value: choice.effort }, SETUP_MS);
      }
      return session;
    } catch (err) {
      this.close(agent, sessionId);
      throw err;
    }
  }

  private async setModel(agent: Agent, { id: sessionId, reply }: Session, modelId: string): Promise<void> {
    const client = await agent.ready;
    const { configId } = readModels(reply);
    agent.model = modelId;
    const { configOptions } = configId
      ? await client.request('session/set_config_option', { sessionId, configId, value: modelId }, SETUP_MS)
      : await client.request('session/set_model', { sessionId, modelId }, SETUP_MS);
    if (configOptions) reply.configOptions = configOptions;
  }

  close(agent: Agent, sessionId: string): void {
    if (agent.canClose) void agent.client?.request('session/close', { sessionId }, SETUP_MS).catch(() => undefined);
  }

  /** The spare session for this choice, or a new one, ready for a prompt right away. */
  async take(agent: Agent, choice: CommandModelChoice): Promise<Session> {
    const key = keyOf(choice);
    const spare = this.spares.get(key);
    this.spares.delete(key);
    const session = await (spare?.session ?? this.open(agent, choice));
    // ponytail: with a shared model, a choice made for another session in the moment the prompt starts still wins.
    if (PROGRAMS[agent.id].settingsEnv && agent.model !== choice.modelId) await this.setModel(agent, session, choice.modelId);
    return session;
  }

  /** Makes sure a session is waiting for the next prompt with this choice. Lets go of the oldest beyond three. */
  keep(agent: Agent, choice: CommandModelChoice, opening?: Promise<Session>): Promise<unknown> {
    if (agent.stopped) return Promise.resolve();
    const key = keyOf(choice);
    const spare = this.spares.get(key) ?? { agent, session: opening ?? this.open(agent, choice) };
    this.spares.delete(key);
    this.spares.set(key, spare);
    if (this.spares.size > MAX_SPARES) {
      const [oldKey, old] = [...this.spares][0];
      this.spares.delete(oldKey);
      old.session.then(({ id }) => this.close(old.agent, id), () => undefined);
    }
    return spare.session.catch(() => {
      if (this.spares.get(key) === spare) this.spares.delete(key);
    });
  }

  /** Asks the program to end a turn, and stops the program if it doesn't. */
  cancelTurn(agent: Agent, sessionId: string, turn: Promise<unknown>): void {
    agent.client?.notify('session/cancel', { sessionId });
    const timer = setTimeout(() => this.stop(agent), this.cancelGraceMs);
    turn.then(() => clearTimeout(timer), () => clearTimeout(timer));
  }

  /** Runs the provider's own browser sign-in, until a session opens. */
  async signIn(agent: Agent): Promise<Session> {
    const client = await agent.ready;
    const { signIn, terminalSignIn } = PROGRAMS[agent.id];
    const offered = agent.authMethods
      .filter((m) => (m.type ?? (isJson(m._meta) ? m._meta.type : undefined) ?? 'agent') === 'agent')
      .map((m) => m.id);
    let problem = `Open Terminal, run "${terminalSignIn}", then try again.`;
    for (const methodId of signIn?.filter((id) => offered.includes(id)) ?? offered) {
      try {
        await client.request('authenticate', { methodId }, SIGN_IN_MS);
        return await this.newSession(agent);
      } catch (err) {
        if (agent.stopped) throw err;
        problem = `Signing in didn't finish. ${messageOf(err)}`;
      }
    }
    throw new AcpError(problem, SIGNED_OUT);
  }

  private async start(agent: Agent): Promise<AcpClient> {
    const { args, connector, settingsEnv } = PROGRAMS[agent.id];
    const appName = SUBSCRIPTION_META[agent.id].app;
    const { app, command } = await this.locate(agent.id);
    if (!app || !command) throw new AcpError(`${appName} isn't on this computer.`);
    const env = programEnv(await this.searchDirs());
    if (connector) env[connector.appEnv] = app;
    if (agent.stopped || this.disposed) throw new AcpError(STOPPED);

    fs.mkdirSync(this.workDir, { recursive: true, mode: 0o700 });
    fs.chmodSync(this.workDir, 0o700);
    if (settingsEnv) {
      env[settingsEnv] = path.join(this.settingsDir, agent.id);
      fs.mkdirSync(env[settingsEnv], { recursive: true, mode: 0o700 });
    }
    const client = new AcpClient({
      command,
      args,
      env,
      cwd: this.workDir,
      onUpdate: (sessionId, update) => agent.listeners.get(sessionId)?.(update),
      onExit: () => this.stop(agent),
    });
    agent.client = client;
    const hello = await client.request(
      'initialize',
      {
        protocolVersion: 1,
        clientInfo: { name: 'oasis', version: '2.0.0' },
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      },
      SETUP_MS,
    );
    if (hello.protocolVersion !== 1) throw new AcpError(`Oasis can't talk to this version of ${appName}.`);
    const { sessionCapabilities } = isJson(hello.agentCapabilities) ? hello.agentCapabilities : {};
    agent.canClose = isJson(sessionCapabilities) && Boolean(sessionCapabilities.close);
    agent.authMethods = asList(hello.authMethods);
    return client;
  }
}
