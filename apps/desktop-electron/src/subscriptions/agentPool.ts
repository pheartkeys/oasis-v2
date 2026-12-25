import fs from 'node:fs';
import path from 'node:path';
import { SUBSCRIPTION_META, suggestedEffort, type CommandModelChoice, type SubscriptionId } from '@oasis/shared';
import { AcpClient, AcpError, asList, isJson, STOPPED, TOO_SLOW, type Json } from './acpClient';
import { codexConfig, findProgram, programEnv, PROGRAMS, removeDir } from './programs';
import { readModels, readOption, strictestMode } from './sessionReply';

const SETUP_MS = 30_000;
const MAX_SPARES = 3;
const SIGNED_OUT = -32000;

export const isSignedOut = (err: unknown): boolean => err instanceof AcpError && err.code === SIGNED_OUT;
export const messageOf = (err: unknown): string => (err instanceof AcpError ? err.message : 'Something went wrong.');
/** Voice and everyday think equally hard, so they can use each other's session. */
const keyOf = (c: CommandModelChoice): string => JSON.stringify([c.subscription, c.modelId, c.effort, c.kind && c.kind === 'reasoning']);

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
  /** For a program that shares its model: the choice it was last told to use. */
  chosen: string | null;
  /** For such a program too: its own thinking level, from before Oasis changed it, and the one Oasis set last. */
  usual?: string | null;
  given?: string;
  /** A change of model got no answer in time and may still happen. No prompt uses the program after that. */
  unsure?: boolean;
  idle?: NodeJS.Timeout;
}

export interface Session {
  agent: Agent;
  client: AcpClient;
  id: string;
  reply: Json;
}

/** Ends work early: `until` is a time that no request waits past, `skip` tells when nobody wants the result any more. */
export interface Limit {
  until: number;
  skip: () => boolean;
}
const NO_LIMIT: Limit = { until: Infinity, skip: () => false };

/** How long a request that is sent now may take. */
const timeLeft = (until: number, most = SETUP_MS): number => Math.max(1, Math.min(most, until - Date.now()));

/** The same promise, given up on at `until`. */
const inTime = <T>(work: Promise<T>, until: number): Promise<T> => {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new AcpError(TOO_SLOW)), timeLeft(until));
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

/** Keeps at most one program running per subscription, and a few sessions open ahead of time. */
export class AgentPool {
  idleMs = 10 * 60_000;
  cancelGraceMs = 5_000;
  /** All of connecting, with the sign-in in the browser. */
  signInMs = 5 * 60_000;
  /**
   * Starting a program that does one thing at a time and opening a session in it, because the next in line waits for
   * that. Cursor took 3 seconds for both, and a prompt that waited this long still has half its usual time.
   */
  setupMs = 10_000;

  private readonly workDir: string;
  private readonly agents = new Set<Agent>();
  /** `agent` is there once the session is open. */
  private readonly spares = new Map<string, { session: Promise<Session>; agent?: Agent }>();
  /** For each program that shares one model between its sessions: when the last one in line is done. */
  private readonly lines = new Map<SubscriptionId, Promise<void>>();
  private disposed = false;

  constructor(
    userDataDir: string,
    private readonly connectorDir: string,
    private readonly searchDirs: () => Promise<string[]>,
    private readonly isConnected: (id: SubscriptionId) => boolean,
    /** A connect or refresh is waiting for the program, with a time limit of its own. */
    private readonly isLoading: (id: SubscriptionId) => boolean,
  ) {
    this.workDir = path.join(userDataDir, 'acp-workspace');
    removeDir(this.workDir);
  }

  /** Where the provider's app and the program that speaks ACP for it are. Starts nothing. */
  locate(id: SubscriptionId, dirs: string[]): { app: string | null; command: string | null } {
    const { app: appName, connector } = PROGRAMS[id];
    const app = findProgram(appName, dirs);
    if (!connector) return { app, command: app };
    return { app, command: findProgram(connector.bin, [path.join(this.connectorDir, id, 'node_modules/.bin'), ...dirs]) };
  }

  /** The running program, or a new one that has to be ready by `until`. */
  get(id: SubscriptionId, until = Infinity): Agent {
    const agent = [...this.agents].find((a) => a.id === id && !a.signingIn) ?? this.launch(id, until);
    this.touch(agent);
    return agent;
  }

  private launch(id: SubscriptionId, until: number, signingIn = false): Agent {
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
      chosen: null,
    };
    this.agents.add(agent);
    agent.ready = this.start(agent, until);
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
  async newSession(agent: Agent, limit = NO_LIMIT): Promise<Session> {
    const client = await agent.ready;
    if (agent.stopped || limit.skip()) throw new AcpError(STOPPED);
    const dir = fs.mkdtempSync(path.join(agent.dir, 'session-'));
    try {
      const reply = await client.request('session/new', { cwd: dir, mcpServers: [] }, timeLeft(limit.until));
      const { sessionId: id } = reply;
      if (typeof id !== 'string') throw new AcpError("The program didn't open a session.");
      if (agent.sessions.has(id)) {
        this.stop(agent); // Its answers could end up with the wrong question.
        throw new AcpError('The program mixed up two conversations.');
      }
      agent.sessions.set(id, dir);
      return { agent, client, id, reply };
    } catch (err) {
      removeDir(dir);
      throw err;
    }
  }

  /** Lets go of a session and removes its folder. */
  end({ agent, client, id }: Session): void {
    const dir = agent.sessions.get(id);
    if (dir === undefined) return;
    agent.sessions.delete(id);
    if (agent.canClose) void client.request('session/close', { sessionId: id }, SETUP_MS).catch(() => undefined);
    removeDir(dir);
  }

  /** Puts a session in the strictest mode on offer, then on the model, then on the effort. Ends it when that fails. */
  private async choose(session: Session, choice: CommandModelChoice, limit: Limit, again: boolean): Promise<void> {
    const { agent, client, id: sessionId, reply } = session;
    const { modelId } = choice;
    const set = async (method: string, params: Json): Promise<void> => {
      if (limit.skip()) throw new AcpError(STOPPED);
      const { configOptions } = await client.request(method, { sessionId, ...params }, timeLeft(limit.until));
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
      const effort = readOption(reply.configOptions, 'thought_level');
      if (effort) {
        const { configId, current, values } = effort;
        if (PROGRAMS[agent.id].settingsEnv) agent.usual ??= current;
        const wanted = values.find((e) => e.id === choice.effort) ?? (choice.kind && suggestedEffort(choice.kind, values));
        const level = wanted || (current === agent.given && values.find((e) => e.id === agent.usual));
        if (level && level.id !== current) {
          await set('session/set_config_option', { configId, value: level.id });
          agent.given = level.id;
        }
      }
      agent.chosen = keyOf(choice);
    } catch (err) {
      this.end(session);
      throw err;
    }
  }

  /**
   * Readies `spare`, or a new session, for this choice. A program that shares one model between its sessions does one
   * thing at a time: the next in line waits for `leave`, and one that was cancelled gives up its turn.
   */
  private enter(
    choice: CommandModelChoice,
    cancelled: () => boolean,
    spare?: Promise<Session>,
  ): { session: Promise<Session>; leave: () => void } {
    const { subscription: id } = choice;
    const shared = Boolean(PROGRAMS[id].settingsEnv);
    const before = this.lines.get(id);
    let leave = (): void => undefined;
    if (shared) this.lines.set(id, new Promise((resolve) => (leave = resolve)));
    // Elsewhere a cancelled session still opens, because the next prompt can use it.
    const skip = (): boolean => !this.isConnected(id) || (shared && cancelled());
    const setUp = async (): Promise<Session> => {
      await before;
      for (const a of [...this.agents]) if (a.id === id && a.unsure) this.stop(a);
      const limit = { until: shared ? Date.now() + this.setupMs : Infinity, skip };
      const kept = await spare?.catch(() => null);
      const own = kept && !kept.agent.stopped ? kept : null;
      if (skip()) {
        if (own) return own;
        throw new AcpError(STOPPED);
      }
      const agent = this.get(id);
      let choosing = false;
      try {
        await inTime(agent.ready, limit.until);
        const session = own ?? (await this.newSession(agent, limit));
        choosing = !own || (shared && agent.chosen !== keyOf(choice));
        if (choosing) await this.choose(session, choice, limit, own !== null);
        return session;
      } catch (err) {
        // A late answer could still change the model, so the next in line gets a fresh program. A connect or refresh
        // that waits for this one has more time, so it keeps the program until the next prompt's turn.
        if (shared && messageOf(err) === TOO_SLOW) {
          if (this.isLoading(id)) agent.unsure = choosing;
          else this.stop(agent);
        }
        throw err;
      }
    };
    return { session: setUp(), leave };
  }

  /** A new session with this choice. */
  open(choice: CommandModelChoice): Promise<Session> {
    const { session, leave } = this.enter(choice, () => false);
    session.then(leave, leave);
    return session;
  }

  /** The spare session for this choice, or a new one, ready for a prompt. Call `leave` when that is over. */
  take(choice: CommandModelChoice, cancelled: () => boolean): { session: Promise<Session>; leave: () => void } {
    const key = keyOf(choice);
    const spare = this.spares.get(key);
    this.spares.delete(key);
    return this.enter(choice, cancelled, spare?.session);
  }

  /**
   * Makes sure a session is waiting for the next prompt with this choice: `opened` when one is left over, or a new
   * one. Lets go of the oldest beyond three.
   */
  keep(choice: CommandModelChoice, opened?: Promise<Session>): Promise<void> {
    const key = keyOf(choice);
    const drop = (session: Promise<Session>): unknown => session.then((s) => this.end(s), () => undefined);
    const known = this.spares.get(key);
    if (known && opened) drop(opened);
    const spare: { session: Promise<Session>; agent?: Agent } = known ?? { session: opened ?? this.open(choice) };
    this.spares.delete(key);
    this.spares.set(key, spare);
    if (this.spares.size > MAX_SPARES) {
      const [oldKey, old] = [...this.spares][0];
      this.spares.delete(oldKey);
      drop(old.session);
    }
    const forget = (): void => {
      if (this.spares.get(key) === spare) this.spares.delete(key);
    };
    return spare.session.then(({ agent }) => {
      spare.agent = agent;
      if (agent.stopped) forget();
    }, forget);
  }

  /** Asks the program to end a turn, and stops the program if it doesn't. */
  cancelTurn({ agent, client, id }: Session, turn: Promise<unknown>): void {
    client.notify('session/cancel', { sessionId: id });
    const timer = setTimeout(() => this.stop(agent), this.cancelGraceMs);
    turn.then(() => clearTimeout(timer), () => clearTimeout(timer));
  }

  /** Runs the provider's own browser sign-in, until a session opens. */
  async signIn(id: SubscriptionId, limit: Limit): Promise<Session> {
    const { signIn, terminalSignIn, settingsEnv } = PROGRAMS[id];
    const asked = this.get(id, limit.until);
    // With Oasis's settings folder, what the program saves while signing in could end up there.
    const door = settingsEnv ? this.launch(id, limit.until, true) : asked;
    try {
      const client = await door.ready;
      const offered = door.authMethods
        .filter((m) => (m.type ?? (isJson(m._meta) ? m._meta.type : undefined) ?? 'agent') === 'agent')
        .map((m) => m.id);
      let problem = `Open Terminal, run "${terminalSignIn}", then try again.`;
      for (const methodId of signIn?.filter((m) => offered.includes(m)) ?? offered) {
        if (Date.now() >= limit.until || limit.skip()) break;
        try {
          await client.request('authenticate', { methodId }, timeLeft(limit.until, Infinity));
          if (door !== asked) this.stop(asked); // It read the old sign-in when it started.
          return await this.newSession(this.get(id, limit.until), limit);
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

  private async start(agent: Agent, until: number): Promise<AcpClient> {
    const { args, connector, settingsEnv } = PROGRAMS[agent.id];
    const appName = SUBSCRIPTION_META[agent.id].app;
    const dirs = await this.searchDirs();
    const { app, command } = this.locate(agent.id, dirs);
    if (!app || !command) throw new AcpError(`${appName} isn't on this computer.`);
    const env = programEnv(dirs);
    if (connector) env[connector.appEnv] = app;
    if (agent.id === 'chatgpt') env.CODEX_CONFIG = codexConfig(env);
    if (agent.stopped || this.disposed) throw new AcpError(STOPPED);

    fs.mkdirSync(this.workDir, { recursive: true, mode: 0o700 });
    agent.dir = fs.mkdtempSync(path.join(this.workDir, `${agent.id}-`));
    const cwd = path.join(agent.dir, 'program');
    fs.mkdirSync(cwd);
    if (settingsEnv && !agent.signingIn) {
      // New at each start: the program saves the model and level Oasis picks in it, and they would pass for its own.
      env[settingsEnv] = path.join(agent.dir, 'settings');
      fs.mkdirSync(env[settingsEnv], { mode: 0o700 });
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
      timeLeft(until),
    );
    if (hello.protocolVersion !== 1) throw new AcpError(`Oasis can't talk to this version of ${appName}.`);
    const { sessionCapabilities } = isJson(hello.agentCapabilities) ? hello.agentCapabilities : {};
    agent.canClose = isJson(sessionCapabilities) && Boolean(sessionCapabilities.close);
    agent.authMethods = asList(hello.authMethods);
    return client;
  }
}
