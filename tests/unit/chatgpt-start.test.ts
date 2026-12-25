import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { codexConfig } from '../../apps/desktop-electron/src/subscriptions/programs';
import { connect, install, prompt, registration, root, starts, useSubscriptions } from '../fixtures/subscriptionsHarness';

useSubscriptions();

const FEATURES = { plugins: false, apps: false, hooks: false };
const home = () => path.join(root, 'home');
/** A made-up settings file in a made-up home. The real one is never opened. */
function settings(text: string, dir = path.join(home(), '.codex')): string {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'config.toml');
  fs.writeFileSync(file, text);
  return file;
}
const read = (env: Record<string, string> = {}) => JSON.parse(codexConfig({ HOME: home(), ...env }));
const off = (...names: string[]) => ({ features: FEATURES, mcp_servers: Object.fromEntries(names.map((n) => [n, { enabled: false }])) });

const SETTINGS = `
model = "gpt-6.2-sol"   # [mcp_servers.in_a_comment]
api_key = "sk-made-up-1"
notice = "[mcp_servers.in_a_string]"
note = """
[mcp_servers.in_a_long_string]
"""
other = '''
[mcp_servers.in_another]
'''

[mcp_servers.plain-one_2]
command = "npx"
args = [
  "--token", "sk-made-up-2",
]

[mcp_servers.plain-one_2.env]
SECRET = "sk-made-up-3"
# [mcp_servers.switched_off]

  [ mcp_servers . "with space.and dot" ]   # mine
url = "https://user:made-up-4@example.test"
[mcp_servers."with \\"quotes\\"".http_headers]
Authorization = "Bearer made-up-5"
[mcp_servers.'single "quoted"']
[mcp_servers.__proto__]
[mcp_serversx.other]
[profiles.work.mcp_servers.not_this]
[features]
plugins = true
`;

describe('how ChatGPT starts', () => {
  it('turns off every server the settings name, and takes nothing else from them', () => {
    settings(SETTINGS);
    const text = codexConfig({ HOME: home() });
    expect(Object.keys(JSON.parse(text).mcp_servers)).toEqual(['plain-one_2', 'with space.and dot', 'with "quotes"', 'single "quoted"', '__proto__']);
    expect(new Set(Object.values(JSON.parse(text).mcp_servers).map((v) => JSON.stringify(v)))).toEqual(new Set(['{"enabled":false}']));
    expect(JSON.parse(text).features).toEqual(FEATURES);
    expect(text).not.toMatch(/made-up|SECRET|example|gpt|npx|token|in_a|switched_off|not_this|other/);
  });

  it('reads Windows line ends, and the folder in CODEX_HOME when the program gets that', () => {
    settings('[mcp_servers.one]\r\ncommand = "x"\r\n[mcp_servers.two.env]\r\n');
    expect(read()).toEqual(off('one', 'two'));
    settings('[mcp_servers.three]', path.join(root, 'elsewhere'));
    expect(read({ CODEX_HOME: path.join(root, 'elsewhere') })).toEqual(off('three'));
  });

  it('only turns the add-ons off when the settings are missing, empty, odd or unreadable', () => {
    const plain = { features: FEATURES };
    expect(read()).toEqual(plain);
    const file = settings('');
    for (const odd of ['', '\0\0[[[', 'mcp_servers = 5', '[mcp_servers]', '[mcp_servers.]', '[mcp_servers."broken \\q name"]', '"""\n[mcp_servers.x']) {
      settings(odd);
      expect(read(), odd).toEqual(plain);
    }
    fs.chmodSync(file, 0);
    expect(read()).toEqual(plain);
    fs.rmSync(file);
    fs.mkdirSync(file);
    expect(read()).toEqual(plain);
  });

  it('gives this to the ChatGPT connector only, reads it again at each start, and never changes the file', async () => {
    const file = settings(SETTINGS);
    install('codex');
    install('codex-acp', { signedOut: true, authMethods: [{ id: 'chat-gpt', name: 'ChatGPT' }] });
    install('agy');
    expect((await connect('chatgpt')).status).toBe('ready'); // Signing in goes on as before.
    await connect('gemini');
    expect(starts().map((s) => s.codex)).toEqual([codexConfig({ HOME: home() }), undefined]);
    expect(JSON.stringify(starts())).not.toMatch(/made-up|SECRET/);
    expect(fs.readFileSync(file, 'utf8')).toBe(SETTINGS);
    expect(fs.readdirSync(path.dirname(file))).toEqual(['config.toml']);

    settings('[mcp_servers.new_one]');
    registration.service.pool.stopSubscription('chatgpt');
    await prompt('hello', { choice: { subscription: 'chatgpt', modelId: 'smart' } });
    expect(JSON.parse(starts().at(-1)!.codex)).toEqual(off('new_one'));
  });
});
