// Runs the real app and lets a coding agent write a saved meeting's summary, and make its Jira tickets. The agent is a stand-in that takes
// OpenCode's arguments: test/agents/opencode. No models and no network needed, a few seconds.
//   npm run e2e:agent                  on a server: xvfb-run -a npm run e2e:agent
//   node scripts/e2e-agent.mjs APP     the packaged app
// E2E_OUT: where the pictures go.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
const packaged = process.argv[2] && path.resolve(process.argv[2]);
const work = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : mkdtempSync(path.join(tmpdir(), 'od-agent-'));
// a name with a space, as many people's folders have
const data = path.join(work, 'data of Zoë');
const dir = path.join(work, 'meetings', '2026-12-22 09.30.00');
const log = path.join(work, 'agent.log');
mkdirSync(dir, { recursive: true });
mkdirSync(data, { recursive: true });
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const lines = [
  ['Priya Shah', 'The payment form still fails for cards from Canada.'],
  [null, 'Okay, I will fix the payment form tomorrow.'],
  ['Tom Berg', 'Then let us move the release to Thursday, so we can test it.'],
  ['Priya Shah', 'Agreed, Thursday. I will write the release notes by Wednesday.'],
  ['Tom Berg', 'Press allow once and you should see my screen.'],
].map(([speaker, text], i) => ({ track: speaker ? 'them' : 'me', startMs: i * 9000 + 2000, endMs: i * 9000 + 8000, speaker, text }));
writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ setUp: true, name: 'Zoë Park' }));
writeFileSync(path.join(dir, 'transcript.json'), JSON.stringify({ callTitle: 'Release', startedAt: new Date(2026, 11, 22, 9, 30).toISOString(), lines }));

const env = { ...process.env, OPENDEBRIEF_DATA: data, OPENDEBRIEF_MEETINGS: path.join(work, 'meetings'), OPENDEBRIEF_MODELS: path.join(work, 'models'), OPENDEBRIEF_AGENTS: path.join(root, 'test', 'agents'), FAKE_AGENT_LOG: log };
if (!packaged) Object.assign(env, { OPENDEBRIEF_BIN: path.join(root, 'test/fake'), OPENDEBRIEF_NODE: process.execPath });
const app = await _electron.launch({ executablePath: packaged ?? (await import('electron')).default, args: packaged ? (process.env.E2E_ARGS?.split(' ') ?? []) : ['--no-sandbox', root], env });
const page = await app.firstWindow();
page.setDefaultTimeout(30_000);
page.on('pageerror', (e) => check(false, `the window has an error: ${e.message}`));
const shot = (name) => page.waitForTimeout(700).then(() => page.screenshot({ path: path.join(work, `${name}.png`) }));
const told = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const read = (file) => JSON.parse(readFileSync(path.join(dir, file), 'utf8'));

// as a person does, so it waits until the app has read the list of meetings
await page.locator('#near button', { hasText: 'Release' }).click();
await page.getByRole('button', { name: 'Choose who writes it' }).click();
const box = page.locator('#models');
await box.locator('[data-agent="opencode"]').waitFor();
await shot('choose');
check(!told().some((t) => t.prompt), 'nothing is sent before an agent is chosen');
check((await box.locator('[data-agent]').first().getAttribute('data-agent')) === 'opencode', 'OpenCode is at the top');
await box.getByRole('button', { name: 'OpenCode: Use' }).click();
await box.getByRole('button', { name: 'OpenCode: In use' }).waitFor();
await page.keyboard.press('Escape');
await page.locator('#summary .highlights').waitFor();
await shot('summary');
const text = await page.locator('#summary').innerText();
check(text.includes('Fix the payment form for cards from Canada') && text.includes('Write the release notes'), 'the agent wrote the tasks');
check(!text.includes('Allow once'), 'a task that no line of the call shows is left out');
check(text.includes('Written by OpenCode'), 'it says who wrote it');
const minutes = read('minutes.json');
check(minutes.by === 'opencode' && minutes.tasks.map((t) => `${t.owner} ${t.line} ${t.due}`).join() === 'You 1 tomorrow,Priya Shah 3 by Wednesday', 'owners, lines and times are kept');
const [first, after] = told();
check(first.prompt.includes('[2] You: Okay, I will fix the payment form tomorrow.') && first.prompt.includes('"You" is Zoë Park'), 'it read the transcript, with names and special letters');
check(JSON.stringify(first.permission) === '{"*":"deny"}' && first.files.length === 0, 'without any tools, in an empty folder');
check(after?.args.join(' ') === 'session delete ses_1', 'and its copy of the conversation is deleted');

await page.locator('#summary .jira').click();
const review = page.locator('#tickets');
await review.getByText('OpenCode creates these with its own Jira connection').waitFor();
await review.getByRole('combobox', { name: 'Project' }).fill('PAY');
await review.getByRole('heading').first().click();
await review.getByRole('checkbox', { name: 'Create a ticket for: Write the release notes' }).uncheck();
await shot('review');
check(!told().some((t) => t.prompt?.includes('Jira tools')), 'no ticket is made before it is approved');
await review.getByRole('button', { name: 'Create 1 ticket in Jira' }).click();
await review.getByRole('button', { name: 'Open PAY-7 in the browser' }).waitFor();
await shot('created');
const asked = told().find((t) => t.prompt?.includes('Jira tools'));
check(asked.prompt.includes('Fix the payment form for cards from Canada') && !asked.prompt.includes('Write the release notes'), 'only the approved ticket is asked for');
check(asked.prompt.includes('"assignee": "me"') && asked.prompt.includes('"due": "2026-12-23"') && asked.prompt.includes('Project: "PAY"'), 'with its project, person and day');
check(asked.permission['*'] === 'deny' && Object.keys(asked.permission).slice(1).every((k) => k.startsWith('atlassian_')), 'and only the Jira tools are open to it');
check(read('tickets.json').length === 1 && read('tickets.json')[0].key === 'PAY-7', 'the ticket is remembered');
await page.keyboard.press('Escape');

// any other program that reads a question and prints an answer
await page.evaluate(() => window.opendebrief.call('settings'));
await page.locator('#get').click();
await box.getByText('Another agent').click();
await box.getByRole('textbox', { name: 'Command' }).fill(`node "${path.join(root, 'test', 'agents', 'opencode')}" print`);
await box.locator('.own button').click();
await box.locator('.own.using').waitFor();
await box.locator('.own').scrollIntoViewIfNeeded();
await shot('own');
await page.keyboard.press('Escape');
await page.evaluate((d) => window.opendebrief.openMeeting(d), dir);
await page.waitForTimeout(500);
await page.evaluate(() => window.opendebrief.call('again'));
await page.getByText('Written by Your own agent').waitFor();
check(read('minutes.json').by === 'custom', 'the user’s own command writes a summary too');
check(readdirSync(path.join(data, 'agents')).length === 0, 'nothing is left behind of what the agents were given');
await app.close();
console.log(failed ? `${failed} failed` : `all fine, pictures in ${work}`);
process.exit(failed ? 1 : 0);
