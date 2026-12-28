// Runs the real app against a made-up Microsoft (test/calendar/microsoft.mjs): connects a calendar through the company's page, opens the
// brief of the next meeting, ticks a task, and gets the card shortly before a meeting. No models needed, about 20 seconds.
//   npm run e2e:brief                  on a server: xvfb-run -a npm run e2e:brief
//   node scripts/e2e-brief.mjs APP     the packaged app
// E2E_OUT: where the pictures go
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';
import { CLIENT, meeting, microsoft, throughBrowser } from '../test/calendar/microsoft.mjs';

const root = path.resolve(import.meta.dirname, '..');
const packaged = process.argv[2] && path.resolve(process.argv[2]);
const work = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : mkdtempSync(path.join(tmpdir(), 'od-brief-'));
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const now = Date.now();
const two = (n) => String(n).padStart(2, '0');
const past = (days, title, summary, said, decisions, tasks) => {
  const at = new Date(now - days * DAY);
  at.setHours(9, 30, 0, 0);
  const dir = path.join(work, 'meetings', `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} 09.30.00`);
  mkdirSync(dir, { recursive: true });
  const lines = said.map(([speaker, text], i) => ({ track: speaker ? 'them' : 'me', startMs: i * 9000 + 2000, endMs: i * 9000 + 8000, speaker, text }));
  writeFileSync(path.join(dir, 'transcript.json'), JSON.stringify({ callTitle: title, startedAt: at.toISOString(), lines }));
  writeFileSync(path.join(dir, 'minutes.json'), JSON.stringify({ title, summary, decisions: decisions.map((text) => ({ text, line: 0 })), tasks: tasks.map(([text, owner, due, line]) => ({ text, owner, due, line })) }));
  return dir;
};
const last = past(7, 'Release planning', 'The team went through what is left before the release. The notes and the payment form have an owner, and the bank still needs a call.', [['Priya Shah', 'I will write the release notes by Friday.'], [null, 'Okay, I will fix the payment form.'], ['Tom Berg', 'Somebody should call the bank.']], ['The release goes out on January 12'], [['Write the release notes', 'Priya Shah', 'by Friday', 0], ['Fix the payment form', 'You', null, 1], ['Call the bank about the new account', null, null, 2]]);
past(3, 'Support numbers', 'Tickets are down by a third.', [['Tom Berg', 'Support tickets are down by a third.'], ['Maria Lopez', 'Good.']], [], [['Send the ticket report', 'Tom Berg', null, 0]]);

mkdirSync(path.join(work, 'data'), { recursive: true });
writeFileSync(path.join(work, 'data/settings.json'), JSON.stringify({ setUp: true }));
const ms = await microsoft();
ms.events.push(
  meeting('Release planning', now + 14 * MIN, 30, [['Shah, Priya', 'priya.shah@northwind.example', 'accepted'], ['Tom Berg', 'tom@northwind.example', 'tentativelyAccepted'], ['Ana Ruiz', 'ana@contoso.example', 'accepted']]),
  meeting('One to one with Maria', now + 2.2 * 60 * MIN, 30, [['Maria Lopez', 'maria@northwind.example', 'accepted']]),
  meeting('Contract with Contoso', now + DAY, 60, [['Ken Ito', 'ken@contoso.example', 'accepted']]),
);
const env = { ...process.env, OPENDEBRIEF_DATA: path.join(work, 'data'), OPENDEBRIEF_MEETINGS: path.join(work, 'meetings'), OPENDEBRIEF_MICROSOFT: ms.url, OPENDEBRIEF_MICROSOFT_CLIENT: CLIENT };
if (!packaged) env.OPENDEBRIEF_BIN = path.join(root, 'test/fake');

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
  return { app, page, box: page.locator('#brief') };
}
async function inBrowser(app, page) {
  let url;
  for (let i = 0; i < 100 && !(url = (await app.evaluate(() => globalThis.opened))[0]); i++) await page.waitForTimeout(50);
  await throughBrowser(url);
}
const shot = (page, name) => page.waitForTimeout(600).then(() => page.screenshot({ path: path.join(work, `${name}.png`) }));

let { app, page, box } = await open();
await page.locator('#prefs').click();
await page.locator('#calendar', { hasText: 'Connect your calendar' }).click();
await shot(page, 'connect');
await box.getByRole('button', { name: /Sign in with Microsoft/ }).click();
await box.getByText('Sign in on the page').waitFor();
await inBrowser(app, page);
await box.getByText('Connected as sam@northwind.example').waitFor();
check(true, "signed in through the company's page");
await shot(page, 'connected');
await box.locator('.close').click();
await page.locator('#go-home').click();
const card = page.locator('#next');
await card.waitFor();
check(/14|13/.test(await card.locator('.ring').innerText()) && /Release planning/.test(await card.innerText()), 'the home page shows the next meeting and the time until it');
await shot(page, 'home');
await card.click();
await box.getByText('what is left before the release').waitFor();
await shot(page, 'brief-top');
const people = await box.locator('.guests li').allInnerTexts();
check(people.length === 3 && /Priya Shah/.test(people[0]) && /Maybe/.test(people[1]) && /No recorded/.test(people[2]), `it shows who comes: ${people.join(' | ').replaceAll('\n', ' ')}`);
const tasks = await box.locator('.open .what').allInnerTexts();
check(tasks.join('|') === 'Fix the payment form|Send the ticket report|Write the release notes|Call the bank about the new account', `open tasks, the user's own first: ${tasks.join(' | ')}`);
await box.getByLabel('Write the release notes').check();
await box.locator('.open .done').waitFor();
check(/release notes/.test(readFileSync(path.join(last, 'done.json'), 'utf8')), 'a tick is saved in the meeting it comes from');
await shot(page, 'brief');
await box.evaluate((e) => e.scrollTo(0, e.scrollHeight));
await shot(page, 'brief-end');
await box.locator('.later button', { hasText: 'Contract' }).click();
await box.getByText('Nothing recorded with these people yet').waitFor();
await shot(page, 'brief-new');
await box.locator('.later button', { hasText: 'Release' }).click();
check((await box.locator('.open .what').count()) === 3, 'what was ticked is gone the next time');
await box.getByRole('button', { name: 'Open that meeting' }).click();
await page.locator('#summary .gist').waitFor();
check((await page.locator('#title').innerText()).replace(/\s+/g, ' ') === 'Release planning', 'the earlier meeting opens from the brief');
await app.close();

const kept = JSON.parse(readFileSync(path.join(work, 'data/calendar.json'), 'utf8'));
check(!!kept.secret && !/refresh|northwind/.test(JSON.stringify(kept)), 'the sign-in is saved, but not in plain text');
// four minutes before a meeting, with another app in front
ms.events.unshift(meeting('Support numbers', Date.now() + 4 * MIN, 30, [['Tom Berg', 'tom@northwind.example', 'accepted'], ['Maria Lopez', 'maria@northwind.example', 'accepted']]));
({ app, page, box } = await open());
await page.waitForFunction(() => !document.getElementById('next').hidden || /Connect|problem/.test(document.getElementById('calendar').textContent));
if (process.platform === 'linux') {
  // the app has looked for its key before the stand-in for the keyring was there
  await page.locator('#prefs').click();
  await page.locator('#calendar').click();
  await box.getByText('Connect your calendar again').waitFor();
  await box.getByRole('button', { name: /Sign in with Microsoft/ }).click();
  await inBrowser(app, page);
  await box.getByText('Connected as').waitFor();
  await box.locator('.close').click();
  await page.locator('#go-home').click();
} else check(await page.locator('#next').isVisible(), 'opened again, the calendar is still connected');
await app.evaluate(({ BrowserWindow }) => void (BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'OpenDebrief').isFocused = () => false));
let nudge;
for (let i = 0; i < 200 && !(nudge = app.windows().find((w) => w.url().endsWith('nudge.html'))); i++) await page.waitForTimeout(100);
check(!!nudge, 'a card comes up five minutes before a meeting');
await nudge.getByText('Support numbers').waitFor();
await nudge.waitForTimeout(600);
await nudge.screenshot({ path: path.join(work, 'card.png'), omitBackground: true });
await nudge.locator('#see').click();
await box.getByRole('heading', { name: 'Support numbers' }).waitFor();
check(!(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'OpenDebrief next meeting').isVisible())), 'its button opens the brief, and the card goes');

// the calendar is changed for one with a private link
await box.getByRole('button', { name: 'Calendar settings' }).click();
await box.getByRole('button', { name: 'Disconnect' }).click();
const link = box.getByLabel('Private calendar link');
await link.fill('https://');
await link.press('Enter');
await box.getByText('This is not a calendar link').waitFor();
ms.ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Busy\r\nDTSTART:20260105T100000Z\r\nDTEND:20260105T110000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
await link.fill(ms.link);
await link.press('Enter');
await box.getByText('This link only says when you are busy').waitFor();
await box.getByText('Where to find it in Outlook').click();
check(await box.getByText('the only choice?').isVisible(), 'a link that only says when somebody is busy is refused, and the window says what to do');
await shot(page, 'only-busy');
const at = (t) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
ms.ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:From the link\r\nDTSTART:${at(now - 20 * DAY)}\r\nDTEND:${at(now - 20 * DAY + 30 * MIN)}\r\nRRULE:FREQ=DAILY\r\nATTENDEE;PARTSTAT=ACCEPTED;CN=Tom Berg:mailto:tom@northwind.example\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
await link.fill(ms.link);
await link.press('Enter');
await box.getByText('Connected.').waitFor();
await box.locator('.close').click();
await page.locator('#next').getByText('From the link').waitFor();
check(true, 'a private link works too, with a meeting that repeats');
await app.close();
ms.close();
if (existsSync(path.join(work, 'data/calendar.log'))) console.log(readFileSync(path.join(work, 'data/calendar.log'), 'utf8'));
console.log(work);
process.exit(failed ? 1 : 0);
