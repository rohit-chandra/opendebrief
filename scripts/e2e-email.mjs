// Runs the real app on a saved meeting: turns the follow-up email on, changes the draft, and opens it. No models and no email app
// needed, about 15 seconds.
//   npm run e2e:email                  on a server: xvfb-run -a npm run e2e:email
//   node scripts/e2e-email.mjs APP     the packaged app
// E2E_OUT: where the pictures go.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
const packaged = process.argv[2] && path.resolve(process.argv[2]);
const work = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : mkdtempSync(path.join(tmpdir(), 'od-email-'));
const dir = path.join(work, 'meetings', '2026-12-22 09.30.00');
mkdirSync(dir, { recursive: true });
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};

const said = [['Priya Shah', 'I will write the release notes by Friday.'], [null, 'Okay, I will fix the payment form tomorrow.'], ['Tom Berg', 'Somebody should call the bank about the new account.']];
const lines = said.map(([speaker, text], i) => ({ track: speaker ? 'them' : 'me', startMs: i * 9000 + 2000, endMs: i * 9000 + 8000, speaker, text }));
const tasks = [['Write the release notes', 'Priya Shah', 'by Friday'], ['Fix the payment form', 'You', 'tomorrow'], ['Call the bank about the new account', null, null]].map(([text, owner, due], line) => ({ text, owner, due, line }));
writeFileSync(path.join(dir, 'transcript.json'), JSON.stringify({ callTitle: 'Release', startedAt: new Date(2026, 11, 22, 9, 30).toISOString(), lines }));
writeFileSync(path.join(dir, 'minutes.json'), JSON.stringify({ title: 'Release', summary: 'The team went through what is left before the release. You agreed to fix the payment form.', decisions: [], tasks }));
mkdirSync(path.join(work, 'data'), { recursive: true });
writeFileSync(path.join(work, 'data/settings.json'), JSON.stringify({ name: 'Sam Lee', auto: false, setUp: true }));
const env = { ...process.env, OPENDEBRIEF_DATA: path.join(work, 'data'), OPENDEBRIEF_MEETINGS: path.join(work, 'meetings') };
if (!packaged) env.OPENDEBRIEF_BIN = path.join(root, 'test/fake');

async function open() {
  const app = await _electron.launch({ executablePath: packaged ?? (await import('electron')).default, args: packaged ? (process.env.E2E_ARGS?.split(' ') ?? []) : ['--no-sandbox', root], env });
  const page = await app.firstWindow();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (e) => check(false, `the window has an error: ${e.message}`));
  // what would open in the person's email is kept here instead
  await app.evaluate(({ shell }) => {
    globalThis.opened = [];
    shell.openExternal = async (url) => void globalThis.opened.push(url);
  });
  await page.locator('#history').click();
  await page.locator('#past .meeting').first().click();
  await page.locator('#summary .gist').waitFor();
  return { app, page, sheet: page.locator('#email'), last: () => app.evaluate(() => globalThis.opened.at(-1)) };
}
const shot = (page, name) => page.waitForTimeout(500).then(() => page.screenshot({ path: path.join(work, `${name}.png`) }));

let { app, page, sheet, last } = await open();
check((await page.locator('.letter').count()) === 0, 'nothing is drafted until it is turned on');
await shot(page, 'off');
await page.locator('#sharing').click();
await page.locator('#share-email').click();
await sheet.getByLabel('Text of the email').waitFor();
await page.keyboard.press('Escape');
const settingsFile = () => JSON.parse(readFileSync(path.join(work, 'data/settings.json'), 'utf8'));
check(!settingsFile().email, 'the Share menu drafts one for this meeting only');
await page.locator('#prefs').click();
await page.getByRole('switch', { name: 'Draft a follow-up email after each call' }).click();
await page.locator('#history').click();
await page.locator('#past .meeting').first().click();
const card = page.locator('.letter');
await card.filter({ hasText: 'Your follow-up email is ready' }).waitFor();
await shot(page, 'ready');
await card.click();
const text = sheet.getByLabel('Text of the email');
const draft = await text.inputValue();
check(/^Hi all,/.test(draft) && draft.includes('Sam Lee agreed to fix') && draft.includes('Sam Lee\n- Fix the payment form (tomorrow, December 23)') && draft.includes('No owner yet\n- Call the bank'), 'the draft has the summary, and the tasks under each name');
await shot(page, 'sheet');

await text.click();
// the keys that go to the end of the first line are others on a Mac
await text.evaluate((e) => e.setSelectionRange(e.value.indexOf('\n'), e.value.indexOf('\n')));
await page.keyboard.type(' and thank you!');
await sheet.getByText('You changed this draft.').waitFor();
// typed without a pause before it is opened, so nothing may get lost
await page.keyboard.type(' Bye.');
await sheet.getByRole('button', { name: 'Open in my email app' }).click();
await sheet.getByText('It is open in your email.').waitFor();
const url = await last();
check(url.startsWith('mailto:?subject=Follow-up%3A%20Release') && decodeURIComponent(url).includes('Hi all, and thank you! Bye.\r\n'), 'the email app gets the changed text, and no address');
await shot(page, 'opened');

await sheet.getByText('Outlook on the web').click();
await sheet.getByRole('button', { name: 'Open in Outlook' }).click();
for (let i = 0; i < 60 && !(await last()).startsWith('https:'); i++) await page.waitForTimeout(50);
check((await last()).startsWith('https://outlook.office.com/mail/deeplink/compose?subject='), 'it can open in Outlook on the web');
await text.fill('A long line about everything that was said. '.repeat(120));
await sheet.getByRole('button', { name: 'Open in Outlook' }).click();
await sheet.getByText('its text is copied').waitFor();
check(!(await last()).includes('body=') && (await app.evaluate(({ clipboard }) => clipboard.readText())).length > 5000, 'a text that is too long is copied whole');
await sheet.getByRole('button', { name: 'Start over' }).click();
await page.waitForFunction((d) => document.querySelector('#email .text').value === d, draft);
check(true, 'Start over brings the draft back');
await sheet.getByLabel('Subject').fill('Our release');
// closed at once: what was typed is still saved
await page.keyboard.press('Escape');
await card.filter({ hasText: 'Follow-up email opened' }).waitFor();
await shot(page, 'card-opened');
await page.waitForTimeout(300);
await app.close();
check(JSON.parse(readFileSync(path.join(dir, 'email.json'), 'utf8')).subject === 'Our release', 'the changes are in the folder of the meeting');

({ app, page, sheet, last } = await open());
await page.locator('.letter').click();
check((await sheet.getByLabel('Subject').inputValue()) === 'Our release' && (await sheet.getByRole('button', { name: 'Open in Outlook' }).isVisible()), 'opened again, the changes and the choice of Outlook are still there');
await page.setViewportSize({ width: 480, height: 420 }).catch(() => {});
await shot(page, 'small');
await page.keyboard.press('Escape');
await page.locator('#history').click();
await page.locator('body[data-view="past"]').waitFor();
await page.locator('#prefs').click();
await shot(page, 'switch');
await page.getByRole('switch', { name: 'Draft a follow-up email after each call' }).click();
await page.waitForTimeout(300);
await app.close();
check(JSON.parse(readFileSync(path.join(work, 'data/settings.json'), 'utf8')).email === false && existsSync(path.join(dir, 'email.json')), 'turned off again, and nothing was deleted');
console.log(work);
process.exit(failed ? 1 : 0);
