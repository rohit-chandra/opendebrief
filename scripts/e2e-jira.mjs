// Runs the real app against a made-up Atlassian (test/jira/atlassian.mjs): signs in with a browser through a company's page, reviews the
// tasks of a saved meeting, and makes tickets of them. No models needed, about 20 seconds.
//   npm run e2e:jira                  on a server: xvfb-run -a npm run e2e:jira
//   node scripts/e2e-jira.mjs APP     the packaged app
// E2E_OUT: where the pictures go. E2E_CHROME: a Chrome for the sign-in, else the pages are asked for without one.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron, chromium } from 'playwright-core';
import { atlassian, throughBrowser } from '../test/jira/atlassian.mjs';

const root = path.resolve(import.meta.dirname, '..');
const packaged = process.argv[2] && path.resolve(process.argv[2]);
const work = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : mkdtempSync(path.join(tmpdir(), 'od-jira-'));
const dir = path.join(work, 'meetings', '2026-12-22 09.30.00');
mkdirSync(dir, { recursive: true });
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};

const said = [['Priya Shah', 'I will write the release notes by Wednesday.'], [null, 'Okay, I will fix the payment form tomorrow.'], ['Tom Berg', 'Somebody should call the bank about the new account.'], ['Maria Lopez', 'I can test the sign-in page.']];
const lines = said.map(([speaker, text], i) => ({ track: speaker ? 'them' : 'me', startMs: i * 9000 + 2000, endMs: i * 9000 + 8000, speaker, text }));
const tasks = [['Write the release notes', 'Priya Shah', 'by Wednesday'], ['Fix the payment form', 'You', 'tomorrow'], ['Call the bank about the new account', null, null], ['Test the sign-in page', 'Maria Lopez', null]].map(([text, owner, due], line) => ({ text, owner, due, line }));
writeFileSync(path.join(dir, 'transcript.json'), JSON.stringify({ callTitle: 'Release', startedAt: new Date(2026, 11, 22, 9, 30).toISOString(), lines }));
writeFileSync(path.join(dir, 'minutes.json'), JSON.stringify({ title: 'Release', summary: 'The team went through what is left before the release.', decisions: [], tasks }));

// the app has been set up before, so it opens with the home page
mkdirSync(path.join(work, 'data'), { recursive: true });
writeFileSync(path.join(work, 'data/settings.json'), JSON.stringify({ setUp: true }));
const jira = await atlassian();
// many projects, as a big company has
for (let i = 0; i < 300; i++) jira.projects.push({ key: `P${i}`, name: `Project ${i}` });
const env = { ...process.env, OPENDEBRIEF_DATA: path.join(work, 'data'), OPENDEBRIEF_MEETINGS: path.join(work, 'meetings'), OPENDEBRIEF_JIRA: jira.url };
if (!packaged) env.OPENDEBRIEF_BIN = path.join(root, 'test/fake');
const chrome = process.env.E2E_CHROME && (await chromium.launch({ executablePath: process.env.E2E_CHROME, args: ['--no-sandbox'] }));

async function open() {
  const app = await _electron.launch({ executablePath: packaged ?? (await import('electron')).default, args: packaged ? (process.env.E2E_ARGS?.split(' ') ?? []) : ['--no-sandbox', root], env });
  const page = await app.firstWindow();
  page.setDefaultTimeout(15_000);
  page.on('console', (m) => console.log('window:', m.text()));
  page.on('pageerror', (e) => check(false, `the window has an error: ${e.message}`));
  // the pages that the app opens in the person's browser are kept here instead
  await app.evaluate(({ shell, safeStorage }) => {
    globalThis.opened = [];
    // test machines with Linux have no keyring; the rest of the way is the same with this key
    if (process.platform === 'linux' && !safeStorage.isEncryptionAvailable()) safeStorage.setUsePlainTextEncryption(true);
    if (process.platform === 'linux') safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
    shell.openExternal = async (url) => void globalThis.opened.push(url);
  });
  await page.locator('#history').click();
  await page.locator('#past .meeting').first().click();
  await page.locator('#summary .gist').waitFor();
  const opened = async () => app.evaluate(() => globalThis.opened);
  const next = async (n) => {
    for (let i = 0; i < 100 && (await opened()).length < n; i++) await page.waitForTimeout(50);
    return (await opened())[n - 1];
  };
  return { app, page, next, box: page.locator('#tickets') };
}
const shot = (page, name) => page.waitForTimeout(500).then(() => page.screenshot({ path: path.join(work, `${name}.png`) }));

let { app, page, next, box } = await open();
await page.getByRole('button', { name: 'Create Jira tickets' }).click();
await box.getByRole('button', { name: 'Sign in to Jira' }).waitFor();
await shot(page, 'connect');
await box.getByRole('button', { name: 'Sign in to Jira' }).click();
const signIn = await next(1);
await shot(page, 'waiting');
if (chrome) {
  const tab = await chrome.newPage();
  await tab.goto(signIn);
  await tab.getByPlaceholder('Work email').fill('sam@northwind.example');
  await tab.getByRole('button', { name: 'Continue' }).click();
  await tab.getByRole('button', { name: /Sign in as/ }).click();
  await tab.getByRole('button', { name: 'Accept' }).click();
  await tab.getByRole('heading', { name: 'Almost done' }).waitFor();
  await tab.screenshot({ path: path.join(work, 'browser.png') });
} else await throughBrowser(signIn);
await box.getByText('Signed in as Sam Lee').waitFor();
check(true, "signed in through the company's page");

const project = box.getByRole('combobox', { name: 'Project' });
await project.click();
await project.pressSequentially('website');
await page.getByRole('option', { name: /Website/ }).waitFor();
await shot(page, 'project');
await project.press('Escape');
check(await box.isVisible(), 'Escape closes the list and not the window it is in');
await project.click();
// faster than the list
await project.pressSequentially('website');
await project.press('Enter');
const row = (n) => box.locator('.row').nth(n);
const who = (n) => row(n).getByRole('combobox');
await page.waitForFunction(() => document.querySelectorAll('#tickets .row [role=combobox]')[3].value);
const names = await Promise.all([0, 1, 2, 3].map((n) => who(n).inputValue()));
check(names.join('|') === 'Shah, Priya|Sam Lee||Maria López', `names from the call are found in Jira, and nobody is guessed: ${names.join(' | ')}`);
const days = await Promise.all([0, 1].map((n) => row(n).locator('input[type=date]').inputValue()));
check(days.join() === '2026-12-23,2026-12-23', `days are counted from the meeting: ${days}`);
await shot(page, 'review');

const board = box.getByRole('combobox', { name: 'Board' });
await board.click();
await page.getByRole('option', { name: 'Website support' }).click();
await box.getByText('This board has no sprints').waitFor();
await board.click();
await page.getByRole('option', { name: 'Website team' }).click();
const sprint = box.getByLabel('Sprint');
await sprint.waitFor();
check((await sprint.locator('option').allInnerTexts()).join() === 'Backlog, no sprint,Sprint 8 (running),Sprint 9' && (await sprint.inputValue()) === '', 'a board shows its sprints, and nothing goes into one unless it is chosen');
await sprint.selectOption('Sprint 9');
await box.getByText('The tickets wait in Sprint 9.').waitFor();
await shot(page, 'sprint');

// two changes, one left out, and one that Jira refuses the first time
await row(1).locator('textarea').click();
await page.keyboard.press('End');
await page.keyboard.type(' on the website');
await who(2).click();
await who(2).pressSequentially('tom');
await page.getByRole('option', { name: 'Tom Berg' }).click();
await row(3).locator('input[type=checkbox]').uncheck();
let refused = false;
jira.onCreate = (x) => {
  if (!/bank/.test(x.summary) || refused) return;
  refused = true;
  throw Object.assign(new Error(), { answer: { errorMessages: [], errors: { components: 'Component is required.' } } });
};
await box.getByRole('button', { name: 'Create 3 tickets in Jira' }).click();
await row(2).getByText('Component is required').waitFor();
await box.getByRole('button', { name: /^Create \d ticket/ }).waitFor();
check(jira.tickets.length === 2 && jira.tickets[1].summary === 'Fix the payment form on the website' && jira.tickets[0].assignee === 'u-priya', `only what was approved is made: ${jira.tickets.map((t) => t.summary).join(' | ')}`);
await shot(page, 'made');
await box.getByRole('button', { name: 'Create 1 ticket in Jira' }).click();
await row(2).getByRole('button', { name: 'Open WEB-233' }).waitFor();
check(jira.tickets.length === 3 && jira.tickets[2].assignee === 'u-tom', 'the refused one goes through the second time, alone');
check(jira.tickets.every((t) => t.sprint === 43), 'every ticket is in the chosen sprint');
await page.keyboard.press('Escape');
await page.locator('#summary .made').first().click();
check((await next(2)) === `${jira.origin}/browse/WEB-232`, 'the ticket next to a task opens in the browser');
await shot(page, 'summary');
await app.close();

const kept = JSON.parse(readFileSync(path.join(work, 'data/jira.json'), 'utf8'));
check(!!kept.keys && !/refresh|access/i.test(JSON.stringify(kept) + Buffer.from(kept.keys, 'base64')), 'the key is saved, but not in plain text');
({ app, page, next, box } = await open());
check((await page.locator('#summary .made').allInnerTexts()).join() === 'WEB-232,WEB-231,WEB-233', 'opened again, the tasks still have their tickets');
// tasks that aren't relevant are discarded, and put back
const inFile = () => JSON.parse(readFileSync(path.join(dir, 'minutes.json'), 'utf8'));
const listed = () => page.locator('#summary .person .what').evaluateAll((all) => all.map((p) => p.firstChild.textContent).join(' | '));
const tasksShown = (n) => page.waitForFunction((k) => document.querySelectorAll('#summary .person .toss').length === k, n);
const drop = (name) => page.getByRole('button', { name: `Discard the task: ${name}` });
await drop('Write the release notes').click();
await page.locator('#change').filter({ hasText: 'Discarded “Write the release notes”. WEB-231 stays in Jira.' }).waitFor();
check((await listed()) === 'Fix the payment form | Call the bank about the new account | Test the sign-in page' || (await listed()) === 'Fix the payment form | Test the sign-in page | Call the bank about the new account', `a discarded task leaves the list: ${await listed()}`);
check(inFile().tasks.length === 3 && inFile().discarded[0].text === 'Write the release notes', 'and the saved tasks');
check((await page.locator('#summary .made').allInnerTexts()).join() === 'WEB-232,WEB-233', 'the other tasks keep their own tickets');
await shot(page, 'discarded');
await page.locator('#undo').click();
await tasksShown(4);
check(JSON.stringify(inFile().tasks) === JSON.stringify(tasks) && (await page.locator('#changed').isHidden()), 'Undo puts it back where it was');
check((await page.locator('#summary .made').allInnerTexts()).join() === 'WEB-232,WEB-231,WEB-233', 'with its ticket');
// with the keyboard alone: the focus goes on to the next task
await drop('Fix the payment form').focus();
for (let n = 3; n >= 0; n--) {
  await page.keyboard.press('Enter');
  await tasksShown(n);
}
await page.getByRole('heading', { name: 'No tasks left' }).waitFor();
check((await page.locator('#summary .jira').count()) === 0, 'without tasks there is nothing to make tickets of');
await page.getByText('4 discarded tasks').click();
await shot(page, 'none-left');
await page.getByRole('button', { name: 'Put back the task: Test the sign-in page' }).click();
await tasksShown(1);
check((await listed()) === 'Test the sign-in page' && (await page.getByText('3 discarded tasks').count()) === 1, 'one is put back, the others stay away');
for (let n = 2; n <= 4; n++) {
  await page.locator('.back').first().click();
  await tasksShown(n);
}
check(JSON.stringify(inFile().tasks) === JSON.stringify(tasks) && (await page.locator('.gone').count()) === 0, 'all are put back in their order');
await page.getByRole('button', { name: 'Create Jira tickets' }).click();
await box.getByText('Signed in as Sam Lee').waitFor();
await page.waitForFunction(() => document.querySelector('#tickets [aria-label=Project]').value === 'Website');
// the board's sprints come a moment after the project
await box.getByText('The tickets wait in Sprint 9.').waitFor();
check((await box.getByLabel('Sprint').inputValue()) === '43', 'still signed in, with the same project, board and sprint');
await box.getByRole('button', { name: 'Sign out' }).click();
await box.getByRole('button', { name: 'Sign in to Jira' }).waitFor();
check(!('keys' in JSON.parse(readFileSync(path.join(work, 'data/jira.json'), 'utf8'))), 'signing out forgets the key');
await app.close();
await chrome?.close();
jira.close();
if (existsSync(path.join(work, 'data/jira.log'))) console.log(readFileSync(path.join(work, 'data/jira.log'), 'utf8'));
console.log(work);
process.exit(failed ? 1 : 0);
