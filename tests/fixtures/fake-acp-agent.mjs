// Stand-in for a provider's ACP program, run as a real child process by the tests.
// FAKE_ACP (JSON) sets how it behaves; words in the prompt pick what a turn does.
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const opts = JSON.parse(process.env.FAKE_ACP || '{}');
const log = (entry) => opts.log && fs.appendFileSync(opts.log, `${JSON.stringify({ pid: process.pid, ...entry })}\n`);
let held = null; // What waits while a line is only half written.
const write = (msg) => {
  const line = `${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`;
  if (held) held.push(line);
  else process.stdout.write(line);
};
const update = (sessionId, body) => ({ method: 'session/update', params: { sessionId, update: body } });
const chunk = (sessionId, text, messageId = 'm1') => update(sessionId, { sessionUpdate: 'agent_message_chunk', messageId, content: { type: 'text', text } });

// What codex-acp 1.11.0 sent in the real check.
const WARNING = 'Warning: Exceeded skills context budget. All skill descriptions were removed and 715 additional skills were not included in the model-visible skills list.\n\n';
const sessions = new Map();
const hanging = new Map();
// With signInFile the sign-in lasts longer than one process, like a real one.
let signedIn = !opts.signedOut || Boolean(opts.signInFile && fs.existsSync(opts.signInFile));
let count = 0;
let refused = 0;
let late = null; // A change that is only made when the next prompt arrives, after the ones sent later.
// Like Cursor, it saves what it was last set to and starts with that the next time.
const saved = opts.sharedModel && `${process.env.CURSOR_CONFIG_DIR}/acp-config.json`;
const shared = saved ? (fs.existsSync(saved) ? JSON.parse(fs.readFileSync(saved, 'utf8')) : { model: 'tiny', effort: 'high' }) : null;

log({ start: process.argv.slice(2), env: Object.keys(process.env), cwd: process.cwd(), path: process.env.PATH, own: process.env.CODEX_PATH, codex: process.env.CODEX_CONFIG, settings: process.env.CURSOR_CONFIG_DIR });
if (opts.helper) log({ helper: spawn('sleep', ['60'], { stdio: 'ignore' }).pid });
if (opts.ignoreTerm) {
  process.on('SIGTERM', () => log({ sigterm: true }));
  setInterval(() => undefined, 1000);
}

function configOptions(s) {
  const model = {
    id: 'model', category: 'model', type: 'select', currentValue: s.model,
    options: [
      { group: 'fast', name: 'Fast', options: [{ value: 'tiny', name: 'Tiny', description: 'Quick' }] },
      { group: 'big', name: 'Big', options: [{ value: 'smart', name: 'Smart' }, { value: 'smart[x=1]', name: 'Smart X' }] },
      null, { value: 7 },
    ],
  };
  const effort = { id: 'effort', category: 'thought_level', type: 'select', currentValue: s.effort, options: (opts.levels ?? ['low', 'high']).map((v) => ({ value: v, name: v[0].toUpperCase() + v.slice(1) })) };
  return s.model === 'tiny' && !opts.allLevels ? [model] : [model, effort];
}

function prompt(id, { sessionId, prompt: [{ text }] }) {
  const end = (stopReason = 'end_turn') => write({ id, result: { stopReason } });
  if (text.includes('PAY')) {
    write(chunk(sessionId, '\n\nAdd a payment method to continue'));
    return end();
  }
  if (text.includes('WARN')) write(chunk(sessionId, WARNING, null));
  if (text.includes('NOID')) write(chunk(sessionId, 'No id. ', null));
  if (text.includes('BADID')) {
    const deep = '['.repeat(200_000) + ']'.repeat(200_000);
    process.stdout.write(`{"jsonrpc":"2.0","id":${deep},"method":"session/request_permission","params":{}}\n`);
    write({ id: { a: 1 }, method: 'fs/read_text_file', params: {} });
  }
  if (text.includes('HUGE')) write(chunk(sessionId, 'x'.repeat(8_000_001)));
  if (text.includes('LONG')) write(chunk(sessionId, 'x'.repeat(200_001)));
  if (text.includes('FLOOD')) for (let i = 0; i < 20_000; i++) write(chunk(sessionId, 'x'));
  if (text.includes('FAILED')) return end();
  if (text.includes('EXPIRED')) return setTimeout(() => write({ id, error: { code: -32000, message: 'Authentication required' } }), 300);
  if (text.includes('CRASH')) {
    process.stderr.write('fatal: token sk-ant-abcdef1234567890 broke\n');
    write(chunk(sessionId, 'half'));
    return setTimeout(() => process.exit(3), 50);
  }
  if (text.includes('LIMIT')) return write({ id, error: { code: -32603, message: 'Internal error', data: { details: 'Usage limit reached' } } });
  if (text.includes('HANG')) {
    write(chunk(sessionId, 'one '));
    return hanging.set(sessionId, () => { write(chunk(sessionId, 'late')); end('cancelled'); });
  }
  if (text.includes('TOOL')) {
    write(update(sessionId, { sessionUpdate: 'tool_call', toolCallId: 't1', title: 'rm', kind: 'execute', status: 'pending' }));
    return hanging.set(sessionId, () => end('cancelled'));
  }
  if (text.includes('ASK')) {
    write({ id: 'p1', method: 'session/request_permission', params: { sessionId, toolCall: { toolCallId: 't2' }, options: [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'no', kind: 'reject_once' }] } });
    write({ id: 'p2', method: 'session/request_permission', params: { sessionId, toolCall: { toolCallId: 't3' }, options: [{ optionId: 'yes', kind: 'allow_always' }] } });
    write({ id: 'p3', method: 'fs/read_text_file', params: { sessionId, path: '/etc/passwd' } });
  }
  // Two messages in one write, then one message cut in the middle of a two-byte letter.
  const lines = [
    update(sessionId, { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'secret thought' } }),
    update(sessionId, { sessionUpdate: 'tool_call', toolCallId: 't4', title: 'Look up', kind: 'search' }),
    chunk('someone-else', 'wrong session'),
    chunk(sessionId, 'Caf'),
    chunk(sessionId, 'é ready'),
  ].map((m) => `${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`).join('');
  const bytes = Buffer.from(`not json\n${lines}`);
  const cut = bytes.indexOf(Buffer.from('é')) + 1;
  if (held) {
    write(chunk(sessionId, 'Café ready')); // Another answer is being cut in two right now.
    return end();
  }
  process.stdout.write(bytes.subarray(0, cut));
  held = [];
  // Cursor reads its model a moment after the prompt arrives.
  setTimeout(() => {
    const { model, effort } = sessions.get(sessionId);
    log({ answered: text, model, effort });
    process.stdout.write(bytes.subarray(cut));
    held.splice(0).forEach((line) => process.stdout.write(line));
    held = null;
    end();
  }, 30);
}

function handle({ id, method, params }) {
  const reply = (result) => write({ id, result });
  if (method === 'initialize') {
    return setTimeout(() => reply({
      protocolVersion: 1,
      agentCapabilities: { sessionCapabilities: { close: {} } },
      authMethods: opts.authMethods ?? [{ id: 'oauth-personal', name: 'Google' }, { id: 'gemini-api-key', name: 'Key' }],
    }), (opts.signInFile && signedIn && opts.lateStartDelay) || (opts.startDelay ?? 0));
  }
  if (method === 'authenticate') {
    return setTimeout(() => {
      signedIn = !opts.neverSignsIn;
      if (opts.signInFile) fs.writeFileSync(opts.signInFile, '');
      reply({});
    }, opts.authDelay ?? 0);
  }
  if (method === 'session/new') {
    // The first refusal can take its time, as one from a slow server does.
    if (!signedIn) return setTimeout(() => write({ id, error: { code: -32000, message: 'Authentication required' } }), refused++ ? 0 : opts.slowRefusal ?? 0);
    const sessionId = opts.sameId ? 's1' : `s${++count}`;
    const s = shared ?? { model: 'smart', effort: 'high' };
    sessions.set(sessionId, s);
    const availableModes = (opts.modes ?? ['default', 'plan']).map((m) => ({ id: m, name: m }));
    const slow = opts.slowSession ?? 0;
    const send = (result) => (slow ? setTimeout(() => reply(result), slow) : reply(result));
    return send({ sessionId, configOptions: configOptions(s), modes: { currentModeId: 'default', availableModes }, models: { currentModelId: 'old', availableModels: [{ modelId: 'old', name: 'Old' }] } });
  }
  if (method === 'session/set_config_option') {
    if (params.value === opts.stuckOn) return undefined;
    const s = sessions.get(params.sessionId);
    if (params.value === opts.lateOn) return (late = () => (s[params.configId] = params.value));
    s[params.configId] = params.value;
    if (saved) fs.writeFileSync(saved, JSON.stringify(s));
    return reply({ configOptions: configOptions(s) });
  }
  if (method === 'session/prompt') {
    late?.();
    late = null;
    return prompt(id, params);
  }
  if (method === 'session/cancel') {
    if (!opts.stubborn) hanging.get(params.sessionId)?.();
    return undefined;
  }
  return id === undefined ? undefined : reply({});
}

let buffer = '';
process.stdin.setEncoding('utf8').on('data', (data) => {
  buffer += data;
  let end;
  while ((end = buffer.indexOf('\n')) >= 0) {
    const msg = JSON.parse(buffer.slice(0, end));
    buffer = buffer.slice(end + 1);
    log(msg);
    if (msg.method) handle(msg);
  }
});
