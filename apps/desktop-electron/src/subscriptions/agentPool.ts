import fs from 'node:fs';
import path from 'node:path';
import { SUBSCRIPTION_META, type CommandModelChoice, type SubscriptionId } from '@oasis/shared';
import { AcpClient, AcpError, asList, isJson, STOPPED, type Json } from './acpClient';
import { findProgram, programEnv, PROGRAMS } from './programs';
import { readModels, readOption, strictestMode } from './sessionReply';

const SETUP_MS = 30_000;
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
  /** Its private folder, with one in it for each open session. Gone when it stops. */
  dir: string;
  sessions: Map<string, string>;
  /** Only there to sign in, with the person's own settings. Never opens a session. */
  signingIn: boolean;
  /** For a program that shares its model: the last one in line, and the choice it was last told to use. */
  line: Promise<void>;
  chosen: string | null;
  idle?: NodeJS.Timeout;
}

export interface Session {
  id: string;
  reply: Json;
}

const removeDir = (dir: string): void => {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Still being written to. The next start of Oasis removes it.
  }
};

/** Keeps at most one program running per subscription, and a few sessions open ahead of time. */
export class AgentPool {
  idleMs = 10 * 60_000;
  cancelGraceMs = 5_000;
  signInMs = 5 * 60_000;

  private readonly workDir: string;
  private readonly settingsDir: string;
  private readonly agents = new Set<Agent>();
  private readonly spares = new Map<string, { agent: Agent; session: Promise<Session> }>();
  private disposed = false;

  constructor(
    userDataDir: string,
    private readonly connectorDir: string,
    private readonly searchDirs: () => Promise<string[]>,
  ) {
    this.workDir = path.join(userDataDir, 'acp-workspace');
    this.settingsDir = path.join(userDataDir, 'acp-settings');
    removeDir(this.workDir);
  }

  /** Where the provider's app and the program that speaks ACP for it are. Starts nothing. */
  async locate(id: SubscriptionId): Promise<{ app: string | null; command: string | null }> {
    const { app: appName, connector } = PROGRAMS[id];
    const dirs = await this.searchDirs();
    const app = findProgram(appName, dirs);
    if (!connector) return { app, command: app };
    return { app, command: findProgram(connector.bin, [path.join(this.connectorDir, id, 'node_modules/.bin'), ...dirs]) };
  }

  get(id: SubscriptionId): Agent {
    const agent = [...this.agents].find((a) => a.id === id && !a.signingIn) ?? this.launch(id);
    this.touch(agent);
    return agent;
  }

  private launch(id: SubscriptionId, signingIn = false): Agent {
    const agent: Agent = {
      id,
      ready: null!,
      client: null,
      stopped: false,
      canClose: false,
      authMethods: [],
      listeners: new Map(),
      dir: '',
      sessions: new Map(),
      signingIn,
      line: Promise.resolve(),
      chosen: null,
    };
    this.agents.add(agent);
    agent.ready = this.start(agent);
    agent.ready.catch(() => this.stop(agent));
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
    this.agents.delete(agent);
    for (const [key, spare] of this.spares) if (spare.agent === agent) this.spares.delete(key);
    agent.client?.stop();
    if (agent.dir) removeDir(agent.dir);
  }

  stopSubscription(id: SubscriptionId): void {
    for (const agent of [...this.agents]) if (agent.id === id) this.stop(agent);
  }

  dispose(): void {
    this.disposed = true;
    for (const agent of [...this.agents]) this.stop(agent);
  }

  /** A new session in an empty folder of its own. */
  async newSession(agent: Agent, timeoutMs = SETUP_MS): Promise<Session> {
    const client = await agent.ready;
    if (agent.stopped) throw new AcpError(STOPPED);
    const dir = fs.mkdtempSync(path.join(agent.dir, 'session-'));
    try {
      const reply = await client.request('session/new', { cwd: dir, mcpServers: [] }, timeoutMs);
      const { sessionId: id } = reply;
      if (typeof id !== 'string') throw new AcpError("The program didn't open a session.");
      if (agent.sessions.has(id)) {
        this.stop(agent); // Its answers could end up with the wrong question.
        throw new AcpError('The program mixed up two conversations.');
      }
      agent.sessions.set(id, dir);
      return { id, reply };
    } catch (err) {
      removeDir(dir);
      throw err;
    }
  }

  /** Lets go of a session and removes its folder. */
  end(agent: Agent, sessionId: string): void {
    const dir = agent.sessions.get(sessionId);
    if (dir === undefined) return;
    agent.sessions.delete(sessionId);
    if (agent.canClose) void agent.client?.request('session/close', { sessionId }, SETUP_MS).catch(() => undefined);
    removeDir(dir);
  }

  /** Puts a session in the strictest mode on offer, then on the model, then on the effort. Ends it when that fails. */
  private async choose(agent: Agent, session: Session, choice: CommandModelChoice, again = false): Promise<void> {
    const { id: sessionId, reply } = session;
    const { modelId } = choice;
    const set = async (method: string, params: Json): Promise<void> => {
      const { configOptions } = await (await agent.ready).request(method, { sessionId, ...params }, SETUP_MS);
      if (configOptions) reply.configOptions = configOptions;
    };
    try {
      const modeId = strictestMode(reply);
      if (modeId && !again) await set('session/set_mode', { modeId });

      const models = readModels(reply);
      if (!models.values.some((m) => m.id === modelId)) {
        throw new AcpError(`${SUBSCRIPTION_META[agent.id].name} no longer offers this model. Pick another one.`);
      }
      agent.chosen = null;
      if (again || models.current !== modelId) {
        if (models.configId === null) await set('session/set_model', { modelId });
        else await set('session/set_config_option', { configId: models.configId, value: modelId });
      }
      // A model without the chosen effort just answers at its own pace.
      const effort = readOption(reply.configOptions, 'thought_level');
      if (choice.effort && effort?.current !== choice.effort && effort?.values.some((e) => e.id === choice.effort)) {
        await set('session/set_config_option', { configId: effort.configId, value: choice.effort });
      }
      agent.chosen = keyOf(choice);
    } catch (err) {
      this.end(agent, sessionId);
      throw err;
    }
  }

  /** A program that shares one model between its sessions does one thing at a time. Others don't wait. */
  private queue(agent: Agent): { myTurn: Promise<void>; leave: () => void } {
    const myTurn = agent.line;
    let leave = (): void => undefined;
    if (PROGRAMS[agent.id].settingsEnv) agent.line = new Promise((resolve) => (leave = resolve));
    return { myTurn, leave };
  }

  /** A new session with this choice. */
  async open(agent: Agent, choice: CommandModelChoice): Promise<Session> {
    const { myTurn, leave } = this.queue(agent);
    try {
      await myTurn;
      return await this.openNow(agent, choice);
    } finally {
      leave();
    }
  }

  private async openNow(agent: Agent, choice: CommandModelChoice): Promise<Session> {
    const session = await this.newSession(agent);
    await this.choose(agent, session, choice);
    return session;
  }

  /** The spare session for this choice, or a new one, ready for a prompt. Call `leave` when that is over. */
  take(agent: Agent, choice: CommandModelChoice): { session: Promise<Session>; leave: () => void } {
    const key = keyOf(choice);
    const spare = this.spares.get(key);
    this.spares.delete(key);
    const { myTurn, leave } = this.queue(agent);
    const ready = async (): Promise<Session> => {
      await myTurn;
      const session = await (spare?.session ?? this.openNow(agent, choice));
      if (PROGRAMS[agent.id].settingsEnv && agent.chosen !== key) await this.choose(agent, session, choice, true);
      return session;
    };
    return { session: ready(), leave };
  }

  /**
   * Makes sure a session is waiting for the next prompt with this choice: `opened` when one is left over, or a new
   * one. Lets go of the oldest beyond three.
   */
  keep(agent: Agent, choice: CommandModelChoice, opened?: Promise<Session>): Promise<unknown> {
    if (agent.stopped) return Promise.resolve();
    const key = keyOf(choice);
    const drop = (from: Agent, session: Promise<Session>): unknown => session.then(({ id }) => this.end(from, id), () => undefined);
    const known = this.spares.get(key);
    if (known && opened) drop(agent, opened);
    const spare = known ?? { agent, session: opened ?? this.open(agent, choice) };
    this.spares.delete(key);
    this.spares.set(key, spare);
    if (this.spares.size > MAX_SPARES) {
      const [oldKey, old] = [...this.spares][0];
      this.spares.delete(oldKey);
      drop(old.agent, old.session);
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

  /** Runs the provider's own browser sign-in, until a session opens. One time limit covers all of it. */
  async signIn(asked: Agent): Promise<{ agent: Agent; session: Session }> {
    const { id } = asked;
    const { signIn, terminalSignIn, settingsEnv } = PROGRAMS[id];
    const deadline = Date.now() + this.signInMs;
    // With Oasis's settings folder, what the program saves while signing in could end up there.
    const door = settingsEnv ? this.launch(id, true) : asked;
    try {
      const client = await door.ready;
      const offered = door.authMethods
        .filter((m) => (m.type ?? (isJson(m._meta) ? m._meta.type : undefined) ?? 'agent') === 'agent')
        .map((m) => m.id);
      let problem = `Open Terminal, run "${terminalSignIn}", then try again.`;
      for (const methodId of signIn?.filter((m) => offered.includes(m)) ?? offered) {
        if (Date.now() >= deadline) break;
        try {
          await client.request('authenticate', { methodId }, deadline - Date.now());
          if (door !== asked) this.stop(asked); // It read the old sign-in when it started.
          const agent = door === asked ? asked : this.get(id);
          const session = await this.newSession(agent, Math.max(1, Math.min(SETUP_MS, deadline - Date.now())));
          return { agent, session };
        } catch (err) {
          if (door.stopped) throw err;
          problem = `Signing in didn't finish. ${messageOf(err)}`;
        }
      }
      throw new AcpError(problem, SIGNED_OUT);
    } finally {
      if (door !== asked) this.stop(door);
    }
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
    agent.dir = fs.mkdtempSync(path.join(this.workDir, `${agent.id}-`));
    const cwd = path.join(agent.dir, 'program');
    fs.mkdirSync(cwd);
    if (settingsEnv && !agent.signingIn) {
      env[settingsEnv] = path.join(this.settingsDir, agent.id);
      fs.mkdirSync(env[settingsEnv], { recursive: true, mode: 0o700 });
    }
    const client = new AcpClient({
      command,
      args,
      env,
      cwd,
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
