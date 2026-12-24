// Stand-in for a provider's ACP program, run as a real child process by the tests.
// FAKE_ACP (JSON) sets how it behaves; words in the prompt pick what a turn does.
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const opts = JSON.parse(process.env.FAKE_ACP || '{}');
const log = (entry) => opts.log && fs.appendFileSync(opts.log, `${JSON.stringify({ pid: process.pid, ...entry })}\n`);
const write = (msg) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`);
const update = (sessionId, body) => ({ method: 'session/update', params: { sessionId, update: body } });
const chunk = (sessionId, text, messageId = 'm1') => update(sessionId, { sessionUpdate: 'agent_message_chunk', messageId, content: { type: 'text', text } });

const sessions = new Map();
const hanging = new Map();
let signedIn = !opts.signedOut;
let count = 0;
const shared = opts.sharedModel ? { model: 'tiny', effort: 'high' } : null;

log({ start: process.argv.slice(2), env: Object.keys(process.env), cwd: process.cwd(), path: process.env.PATH, own: process.env.CODEX_PATH, settings: process.env.CURSOR_CONFIG_DIR });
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
  const effort = { id: 'effort', category: 'thought_level', type: 'select', currentValue: s.effort, options: [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }] };
  return s.model === 'tiny' ? [model] : [model, effort];
}

function prompt(id, { sessionId, prompt: [{ text }] }) {
  const end = (stopReason = 'end_turn') => write({ id, result: { stopReason } });
  log({ answeredBy: sessions.get(sessionId).model });
  if (text.includes('PAY')) {
    write(chunk(sessionId, '\n\nAdd a payment method to continue'));
    return end();
  }
  if (text.includes('WARN')) write(chunk(sessionId, 'Warning: too many skills.\n\n', null));
  if (text.includes('FAILED')) return end();
  if (text.includes('CRASH')) {
    process.stderr.write('fatal: token sk-ant-abcdef1234567890 broke\n');
    write(chunk(sessionId, 'half'));
    return setTimeout(() => process.exit(3), 50);
  }
  if (text.includes('LIMIT')) return write({ id, error: { code: -32603, message: 'Internal error', data: { details: 'Usage limit reached' } } });
  if (text.includes('HANG')) {
    write(chunk(sessionId, 'one '));
    return hanging.set(sessionId, () => end('cancelled'));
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
  process.stdout.write(bytes.subarray(0, cut));
  setTimeout(() => { process.stdout.write(bytes.subarray(cut)); end(); }, 30);
}

function handle({ id, method, params }) {
  const reply = (result) => write({ id, result });
  if (method === 'initialize') {
    return setTimeout(() => reply({
      protocolVersion: 1,
      agentCapabilities: { sessionCapabilities: { close: {} } },
      authMethods: opts.authMethods ?? [{ id: 'oauth-personal', name: 'Google' }, { id: 'gemini-api-key', name: 'Key' }],
    }), opts.startDelay ?? 0);
  }
  if (method === 'authenticate') {
    return setTimeout(() => { signedIn = true; reply({}); }, opts.authDelay ?? 0);
  }
  if (method === 'session/new') {
    if (!signedIn) return write({ id, error: { code: -32000, message: 'Authentication required' } });
    const sessionId = `s${++count}`;
    const s = shared ?? { model: 'smart', effort: 'high' };
    sessions.set(sessionId, s);
    const availableModes = (opts.modes ?? ['default', 'plan']).map((m) => ({ id: m, name: m }));
    return reply({ sessionId, configOptions: configOptions(s), modes: { currentModeId: 'default', availableModes }, models: { currentModelId: 'old', availableModels: [{ modelId: 'old', name: 'Old' }] } });
  }
  if (method === 'session/set_config_option') {
    const s = sessions.get(params.sessionId);
    s[params.configId] = params.value;
    return reply({ configOptions: configOptions(s) });
  }
  if (method === 'session/prompt') return prompt(id, params);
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
