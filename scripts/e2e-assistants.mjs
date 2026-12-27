// Runs the real app and lets a made-up AI assistant look things up in a saved meeting: turned on in the window, started from the settings
// that the window copies, and refused once it is turned off again. No models needed, a few seconds.
//   npm run e2e:assistants                  on a server: xvfb-run -a npm run e2e:assistants
//   node scripts/e2e-assistants.mjs APP     the packaged app
// E2E_OUT: where the pictures go.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { _electron } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
const packaged = process.argv[2] && path.resolve(process.argv[2]);
const work = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : mkdtempSync(path.join(tmpdir(), 'od-assistants-'));
const data = path.join(work, 'data of Zoë');
const dir = path.join(work, 'meetings', '2026-12-22 09.30.00');
mkdirSync(dir, { recursive: true });
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const lines = [['Priya Shah', 'I will write the release notes by Wednesday.'], [null, 'Okay, I will fix the payment form tomorrow.']].map(([speaker, text], i) => ({ track: speaker ? 'them' : 'me', startMs: i * 9000 + 2000, endMs: i * 9000 + 8000, speaker, text }));
mkdirSync(data, { recursive: true });
writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ setUp: true }));
writeFileSync(path.join(dir, 'transcript.json'), JSON.stringify({ callTitle: 'Release', startedAt: new Date(2026, 11, 22, 9, 30).toISOString(), lines }));

const env = { ...process.env, OPENDEBRIEF_DATA: data, OPENDEBRIEF_MEETINGS: path.join(work, 'meetings'), OPENDEBRIEF_MODELS: process.env.OPENDEBRIEF_MODELS ?? path.join(work, 'models') };
if (!packaged) Object.assign(env, { OPENDEBRIEF_BIN: path.join(root, 'test/fake'), OPENDEBRIEF_NODE: process.execPath });
const app = await _electron.launch({ executablePath: packaged ?? (await import('electron')).default, args: packaged ? (process.env.E2E_ARGS?.split(' ') ?? []) : ['--no-sandbox', root], env });
const page = await app.firstWindow();
page.setDefaultTimeout(15_000);
page.on('pageerror', (e) => check(false, `the window has an error: ${e.message}`));
await app.evaluate(({ shell }) => {
  globalThis.opened = [];
  shell.openPath = async (file) => void globalThis.opened.push(file);
});
const box = page.locator('#assistants');
const shot = (name) => page.waitForTimeout(1900).then(() => page.screenshot({ path: path.join(work, `${name}.png`) }));

await page.locator('#prefs').click();
await page.waitForTimeout(700);
await page.screenshot({ path: path.join(work, 'settings.png') });
await page.locator('#assist').click();
const on = box.getByRole('switch');
check(!(await on.isChecked()), 'it is off until somebody turns it on');
check(!existsSync(path.join(data, 'assistants.json')), 'and then nothing is shared');
await shot('off');
await on.click();
await box.locator('.assistants:not(.off)').waitFor();
const first = await box.locator('.assistant button').first().getAttribute('data-assistant');
check(first === 'opencode', 'OpenCode is at the top');
for (const [name, cli] of [['OpenCode', 'opencode'], ['Claude Code', 'claude'], ['Codex', 'codex']]) {
  await box.getByRole('button', { name: `${name}: Copy command` }).click();
  await box.getByText(`If ${name} is open, start it again.`).waitFor();
  const copied = await app.evaluate(({ clipboard }) => clipboard.readText());
  check(copied.startsWith(`${cli} mcp add `) && copied.includes('assistants.json'), `${name} gets its command`);
}
await box.getByRole('button', { name: 'Another assistant: Copy settings' }).click();
await box.getByText('Copied. Paste it in the MCP settings').waitFor();
const { command, args, env: extra } = JSON.parse(await app.evaluate(({ clipboard }) => clipboard.readText())).mcpServers.opendebrief;
check(existsSync(command) && args.every((a) => existsSync(a)), `the copied settings name files that are there: ${[command, ...args].join(' ')}`);

/** what an assistant does: it starts the program from its settings, and asks */
const child = spawn(command, args, { env: { ...process.env, ...extra }, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
const waiting = new Map();
createInterface({ input: child.stdout }).on('line', (l) => {
  const m = JSON.parse(l);
  waiting.get(m.id)?.(m.result ?? m.error);
});
let n = 0;
const ask = (method, params = {}) =>
  new Promise((ok, no) => {
    const id = ++n;
    waiting.set(id, ok);
    setTimeout(no, 15_000, new Error(`no answer to ${method}`)).unref();
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
const use = async (name, given) => {
  const r = await ask('tools/call', { name, arguments: given });
  return { bad: r.isError, text: r.content[0].text };
};
const hello = await ask('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'claude-code', version: '1' } });
check(hello.serverInfo?.name === 'opendebrief', 'an assistant starts it from the copied settings');
const found = await use('search_meetings', { query: 'payment form' });
check(!found.bad && found.text.includes('You: Okay, I will fix the payment form tomorrow.'), 'it finds what was said');
await box.getByText('Read your meetings just now').waitFor();
check(true, 'the window says that the assistant has read it');

if (process.platform !== 'linux') {
  await box.getByRole('button', { name: 'Claude: Add' }).click();
  await box.getByText('Press Install there').waitFor();
  const [bundle] = await app.evaluate(() => globalThis.opened);
  check(bundle?.endsWith('.mcpb') && readFileSync(bundle).subarray(0, 2).toString() === 'PK', 'the Claude app gets a bundle to install');
}
await shot('on');
await page.keyboard.press('Escape');
await page.locator('#assist').filter({ hasText: /^On$/ }).click();
await on.click();
await box.locator('.assistants.off').waitFor();
const refused = await use('search_meetings', { query: 'payment form' });
check(refused.bad && refused.text.includes('has not turned on'), 'turned off, the same assistant is refused at once');
const left = new Promise((r) => child.on('exit', r));
child.stdin.end();
check((await left) === 0, 'the program ends with the assistant');
await box.locator('.close').click();
await app.close();
console.log(failed ? `${failed} failed` : `all good, pictures in ${work}`);
process.exit(failed ? 1 : 0);
