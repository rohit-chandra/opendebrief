// Films the real app for README.md and docs/: the same made-up call and stand-in helpers as `npm run e2e`, with the
// real speech model. Needs ffmpeg, and a screen (on a server: xvfb-run -a -s "-screen 0 3200x2000x24").
//   npm run docs:media                       everything
//   npm run docs:media -- live floating      only these pictures, so a pull request changes no others
// Set OPENDEBRIEF_MODELS to a folder that has the models, or they are downloaded (532 MB), which also films `setup`.
// `search`, `ask` and `talk` are about made-up earlier meetings, and need no recording. `ask`, `summary` and `notes` need the medium summary model too, and the last two download it if it isn't there (3.3 GB).
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import electron from 'electron';
import { _electron } from 'playwright-core';
import { goThrough, guided } from '../guide.mjs';
import { CLIENT, meeting as invite, microsoft, throughBrowser as throughMicrosoft } from '../../test/calendar/microsoft.mjs';
import { atlassian, throughBrowser } from '../../test/jira/atlassian.mjs';

const NAMES = ['hero', 'layout', 'setup', 'home', 'login', 'brief', 'calls', 'speech', 'live', 'names', 'floating', 'saved', 'summary', 'models', 'fallback', 'history', 'delete', 'search', 'ask', 'voices', 'correct', 'tickets', 'email', 'talk', 'catchup', 'notes'];
const only = process.argv.slice(2);
const wrong = only.filter((n) => !NAMES.includes(n));
if (wrong.length) throw new Error(`No picture called ${wrong.join(', ')}. There are: ${NAMES.join(', ')}`);
const wanted = (name) => !only.length || only.includes(name);

const root = path.resolve(import.meta.dirname, '../..');
const media = path.join(root, 'docs/media');
mkdirSync(media, { recursive: true });
const work = mkdtempSync(path.join(tmpdir(), 'opendebrief-'));
const home = path.join(work, 'sam');
const data = path.join(work, 'data');
mkdirSync(path.join(home, 'Documents'), { recursive: true });
mkdirSync(data);
mkdirSync(path.join(home, '.config'));
writeFileSync(path.join(home, '.config/user-dirs.dirs'), 'XDG_DOCUMENTS_DIR="$HOME/Documents"\n');
// certificates that this computer's owner added, such as a company proxy's
if (existsSync(path.join(homedir(), '.pki'))) symlinkSync(path.join(homedir(), '.pki'), path.join(home, '.pki'));
writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ name: 'Sam Lee', bar: null }));

// earlier meetings for the list of past ones, so that it has more than one row
const earlier = (callTitle, days, hour, minute, minutes, ...said) => {
  const at = new Date();
  at.setDate(at.getDate() - days);
  at.setHours(hour, minute, 0, 0);
  const two = (n) => String(n).padStart(2, '0');
  const dir = path.join(home, 'Documents/OpenDebrief', `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(hour)}.${two(minute)}.00`);
  const step = (minutes * 60_000) / said.length;
  const lines = said.map(([speaker, text], i) => ({ track: speaker ? 'them' : 'me', startMs: Math.round(i * step + 2000), endMs: Math.round((i + 1) * step), speaker, text }));
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'transcript.json'), JSON.stringify({ callTitle, startedAt: at.toISOString(), lines }));
};
if (wanted('history') || wanted('layout') || wanted('delete')) {
  // most of a year of them, because the list is made for that many
  const kinds = [
    ['Weekly planning', ['Priya Shah', 'Tom Berg'], 'The new icons can wait, search comes first.'],
    ['Design review', ['Maria Lopez', 'Ana Ruiz'], 'The settings are one page now, and that reads much better.'],
    ['Support review', ['Ken Ito', 'Maria Lopez'], 'Most of the tickets this week are about lost passwords.'],
    ['Hiring', ['Ana Ruiz', 'Priya Shah'], 'Two people are left for the designer role.'],
  ];
  for (let days = 5, n = 0; days < 320; days += [1, 2, 3, 2][n % 4], n++) {
    const [title, [a, b], first] = kinds[(n * 5 + (n >> 2)) % 4];
    earlier(title, days, 9 + (n % 7), 15 + 30 * (n % 2), 20 + ((n * 7) % 40), [a, first], [null, 'Sounds good to me.'], [b, 'Then we talk again next week.']);
  }
  earlier('Spring numbers', 1, 15, 30, 47, ['Maria Lopez', 'Let us go through the numbers for the spring release.'], [null, 'I have the first draft here.'], ['Tom Berg', 'Support tickets are down by a third.']);
  earlier(null, 1, 10, 0, 28, ['Priya Shah', 'The new sign-in page is ready to try out.'], [null, 'Great, I will test it today.']);
  earlier('Contract with Ana Ruiz', 3, 14, 0, 65, ['Ken Ito', 'Thanks for making time to talk about the contract.'], [null, 'Of course, where should we begin?'], ['Ana Ruiz', 'With the delivery dates, please.']);
}
// a meeting in which some talk more than others: [who, seconds, what]. A number is a voice that has no name yet
if (wanted('talk')) {
  const said = [
    ['Priya Shah', 21, 'Thanks for coming, everyone. Today is about the plan for the new onboarding, and I would like to leave with a date.'], [null, 9, 'Good, I have twenty minutes before my next call.'],
    ['Priya Shah', 38, 'Then let me start with the numbers. Four in ten people stop at the second step, where we ask them to invite their team.'], ['Tom Berg', 17, 'That is the step we added in September, isn’t it?'],
    ['Priya Shah', 26, 'Yes. Before that it was two in ten, so the step itself seems to be the problem.'], [2, 14, 'Support hears the same. People want to look around first.'],
    [null, 31, 'We could move the invitation to the end, or ask for it on the second day. Both are small changes on our side.'], ['Tom Berg', 24, 'The second day would need an email, and that one has to be written and translated.'],
    ['Priya Shah', 33, 'Let us begin with moving it to the end. If the numbers come back, we don’t need the email at all.'], [2, 8, 'I like that.'],
    [null, 27, 'I can have it ready for testing on Wednesday, and we could show it to one in ten people first.'], ['Priya Shah', 19, 'Perfect. Who tells the sales team that the screens will change?'],
    [2, 16, 'I will do that, I talk to them tomorrow anyway.'], ['Tom Berg', 22, 'And I will update the pictures in the help pages once it is live.'],
    ['Priya Shah', 29, 'Then we meet again next Thursday, look at the first numbers, and decide whether everybody gets it.'], [null, 11, 'Works for me. Talk to you then.'], ['Tom Berg', 6, 'See you Thursday.'],
  ];
  earlier('Onboarding plan', 1, 11, 0, 1);
  const dir = path.join(home, 'Documents/OpenDebrief');
  const file = path.join(dir, readdirSync(dir).find((d) => d.endsWith('11.00.00')), 'transcript.json');
  let ms = 3000;
  const lines = said.map(([who, sec, text]) => {
    const startMs = ms;
    ms += sec * 1000 + 1400;
    return { track: who === null ? 'me' : 'them', startMs, endMs: startMs + sec * 1000, speaker: typeof who === 'string' ? who : null, ...(typeof who === 'number' ? { voice: who } : {}), text };
  });
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), lines }));
}
// a meeting with tasks, for tickets in a made-up Atlassian and for the follow-up email
const jira = wanted('tickets') && (await atlassian());
if (jira || wanted('email') || wanted('layout') || wanted('delete')) {
  earlier('Release planning', 1, 9, 30, 24, ['Priya Shah', 'I will write the release notes by Friday.'], [null, 'Okay, I will fix the payment form tomorrow.'], ['Tom Berg', 'Somebody should call the bank about the new account.']);
  const dir = path.join(home, 'Documents/OpenDebrief');
  const task = (text, owner, due, line) => ({ text, owner, due, line });
  writeFileSync(path.join(dir, readdirSync(dir).find((d) => d.endsWith('09.30.00')), 'minutes.json'), JSON.stringify({ title: 'Release planning', summary: 'The team went through what is left before the release. The notes and the payment form have an owner, and the bank still needs a call.', decisions: [], tasks: [task('Write the release notes', 'Priya Shah', 'by Friday', 0), task('Fix the payment form', 'You', 'tomorrow', 1), task('Call the bank about the new account', null, null, 2)] }));
}

// a calendar with the next meetings, and what was said in the ones before
const ms = wanted('brief') && (await microsoft());
if (ms) {
  const MIN = 60_000;
  const priya = ['Shah, Priya', 'priya.shah@northwind.example', 'accepted'];
  const tom = ['Tom Berg', 'tom@northwind.example', 'accepted'];
  const morning = (days) => new Date(new Date().setHours(10, 0, 0, 0) + days * 1440 * MIN).getTime();
  ms.events.push(invite('Release planning', Date.now() + 12.6 * MIN, 30, [priya, tom, ['Ana Ruiz', 'ana@contoso.example', 'tentativelyAccepted']]), invite('Support numbers', morning(1), 30, [tom, ['Maria Lopez', 'maria@northwind.example', 'accepted']]), invite('Contract with Contoso', morning(2), 60, [['Ken Ito', 'ken@contoso.example', 'accepted'], ['Ana Ruiz', 'ana@contoso.example', 'accepted']]));
  const dir = path.join(home, 'Documents/OpenDebrief');
  const minutes = (time, title, summary, decisions, tasks) => writeFileSync(path.join(dir, readdirSync(dir).find((d) => d.endsWith(time)), 'minutes.json'), JSON.stringify({ title, summary, decisions: decisions.map((text) => ({ text, line: 0 })), tasks: tasks.map(([text, owner, due, line]) => ({ text, owner, due, line })) }));
  earlier('Release planning', 7, 9, 40, 24, ['Priya Shah', 'I will write the release notes by Friday.'], [null, 'Okay, I will fix the payment form.'], ['Tom Berg', 'Somebody should call the bank about the new account.']);
  minutes('09.40.00', 'Release planning', 'The team went through what is left before the release. The notes and the payment form have an owner, and the bank still needs a call.', ['The release goes out on January 12', 'Existing customers keep the old price for a year'], [['Write the release notes', 'Priya Shah', 'by Friday', 0], ['Fix the payment form', 'You', null, 1], ['Call the bank about the new account', null, null, 2]]);
  earlier('Support numbers', 3, 15, 20, 18, ['Tom Berg', 'Support tickets are down by a third.'], ['Maria Lopez', 'Good. Can you send me the report?']);
  minutes('15.20.00', 'Support numbers', 'Support tickets are down by a third since the new sign-in page.', [], [['Send the ticket report', 'Tom Berg', null, 0]]);
}

/** the made-up call goes on while this file exists, and the app notices it; without it, the call is started by hand */
const inCall = path.join(work, 'in-a-call');
const old = wanted('search') || wanted('ask');
if (old) {
  if (!wanted('history') && !wanted('layout') && !wanted('delete')) earlier('Spring numbers', 1, 15, 30, 47, ['Maria Lopez', 'Let us go through the numbers for the spring release.'], [null, 'I have the first draft here.'], ['Tom Berg', 'Support tickets are down by a third.']);
  earlier('Pricing review', 8, 14, 0, 38,
    ['Maria Lopez', 'The survey is back. A hundred and twenty customers answered.'], ['Tom Berg', 'Most of them would pay up to fifty dollars.'], [null, 'So thirty nine is too cheap.'],
    ['Maria Lopez', 'Agreed. We go to forty five dollars per seat, and existing customers keep the old price for a year.'], ['Tom Berg', 'I will update the website before the holidays.'], [null, 'I can tell the sales team tomorrow.']);
  earlier('Sign-in problems', 3, 9, 0, 24,
    ['Priya Shah', 'We had an outage on Tuesday night. People could not log in for about forty minutes.'], ['Ken Ito', 'The certificate had expired, and the warning went to somebody who left in October.'],
    [null, 'How do we stop that from happening again?'], ['Ken Ito', 'I will move the renewals to an automatic job.'], ['Priya Shah', 'And I will write to the customers who complained.']);
  earlier('Spring launch', 21, 10, 0, 52,
    ['Maria Lopez', 'We need to land on what we charge for the team plan.'], ['Tom Berg', 'I was thinking thirty nine dollars per seat a month.'], [null, 'Our competitors are at forty five, so that would be low.'],
    ['Maria Lopez', 'Let us go with thirty nine for now, and look at it again when we have the survey.'], ['Tom Berg', 'Fine by me. I will send the survey to our customers next week.']);
  earlier('Designer interviews', 5, 11, 0, 31, ['Ana Ruiz', 'We have two finalists for the designer role, Lena and Marcus.'], [null, 'I liked the work that Lena showed us.'], ['Ana Ruiz', 'Then it is Lena. I will call her this afternoon.']);
}

const env = { ...process.env, XDG_CONFIG_HOME: path.join(home, '.config'), ...(jira ? { OPENDEBRIEF_JIRA: jira.url } : {}), ...(ms ? { OPENDEBRIEF_MICROSOFT: ms.url, OPENDEBRIEF_MICROSOFT_CLIENT: CLIENT } : {}), HOME: home, OPENDEBRIEF_DATA: data, OPENDEBRIEF_BIN: path.join(root, 'test/fake'), OPENDEBRIEF_NODE: process.execPath, FAKE_MIC: 'Headset', FAKE_MEETING: inCall, OPENDEBRIEF_ENGINE: path.join(root, 'test/fake/slow-engine.js'), FAKE_SLOW: path.join(work, 'slow') };
delete env.OPENDEBRIEF_MEETINGS;
// the switch for opening at login writes a file here on Linux
delete env.XDG_CONFIG_HOME;
const app = await _electron.launch({ executablePath: electron, args: ['--no-sandbox', '--force-device-scale-factor=2', root], env });
const page = await app.firstWindow();
const main = page.locator('#main');
const reaches = (phase, timeout = 90_000) => page.locator(`body[data-phase="${phase}"]`).waitFor({ timeout });
const view = (name, timeout = 30_000) => page.locator(`body[data-view="${name}"]`).waitFor({ timeout });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const jobs = [];
async function goHome() {
  await page.locator('#go-home').click();
  await view('home');
  await wait(600);
}
/** by hand, from the home page */
async function listen() {
  if (!(await page.locator('body[data-view="home"]').isVisible())) await goHome();
  await main.click();
  await reaches('recording');
}
/** a meeting from the list of all of them */
async function openPast(title) {
  await page.locator('#history').click();
  await page.locator('#past .meeting', { hasText: title }).first().click();
  await view('done');
}
const press = async (it, rest = 600) => {
  await it.hover();
  await wait(rest);
  await it.click();
};

/** Takes pictures as fast as they come until `stop`, each with the moment it was taken. */
function film(target, options = {}) {
  const dir = mkdtempSync(path.join(work, 'film-'));
  const frames = [];
  const from = Date.now();
  let on = true;
  const ext = options.omitBackground ? 'png' : 'jpeg';
  const done = (async () => {
    while (on) {
      const file = path.join(dir, `${String(frames.length).padStart(5, '0')}.${ext}`);
      const at = Date.now();
      await target.screenshot({ path: file, type: ext, ...(ext === 'jpeg' ? { quality: 95 } : {}), ...options });
      frames.push({ file, at: (at - from) / 1000 });
      await wait(Math.max(0, 70 - (Date.now() - at)));
    }
  })();
  return {
    since: () => (Date.now() - from) / 1000,
    async stop() {
      on = false;
      await done;
      const end = (Date.now() - from) / 1000;
      const list = path.join(dir, 'list.txt');
      const line = (f, i) => `file '${f.file}'\nduration ${((frames[i + 1]?.at ?? end) - f.at).toFixed(3)}`;
      writeFileSync(list, `${frames.map(line).join('\n')}\nfile '${frames.at(-1).file}'\n`);
      return { list, end };
    },
  };
}

const ffmpeg = (args) => promisify(execFile)('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
const PALETTE = 'split[a][b];[a]palettegen=max_colors=200:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle';
/** a film of the main window, [from, to] in seconds. wait: a stretch in it when nothing happens, shown 4 times as fast, or as many times as `fast` says */
function gif(name, { list }, from, to, speed = 1, wait = null, { fast = 4, fps = speed > 2 ? 8 : 12, width = 760 } = {}) {
  if (!wanted(name)) return;
  const filter = `trim=${from}:${to},setpts=(PTS-STARTPTS)/${speed}${wait && wait[1] > wait[0] ? `,setpts='(T-${1 - 1 / fast}*clip(T-${wait[0] - from},0,${wait[1] - wait[0]}))/TB'` : ''},fps=${fps},scale=${width}:-1:flags=lanczos,${PALETTE}`;
  jobs.push(ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-filter_complex', filter, path.join(media, `${name}.gif`)]));
}
const still = (name, height = 740) => wanted(name) && page.screenshot({ path: path.join(media, `${name}.png`), clip: { x: 0, y: 0, width: 1080, height } });

/** one of the pages beside this script, as a picture at twice its size */
async function draw(name, width, height, file, query = {}) {
  const opened = app.waitForEvent('window');
  const url = `${pathToFileURL(path.join(import.meta.dirname, `${name}.html`))}?${new URLSearchParams(query)}`;
  await app.evaluate(({ BrowserWindow }, o) => void new BrowserWindow({ width: o.width, height: o.height, useContentSize: true, frame: false, transparent: true, title: 'docs' }).loadURL(o.url), { width, height, url });
  const p = await opened;
  await p.waitForLoadState('load');
  await p.evaluate(() => document.fonts.ready.then(() => Promise.all([...document.images].map((i) => i.decode()))));
  await p.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width, height } });
  await p.close();
  return file;
}

// the guided setup, with the download of the speech model
await page.waitForFunction(() => document.getElementById('main').textContent);
if (await guided(page)) {
  const models = process.env.OPENDEBRIEF_MODELS;
  if (models) throw new Error(`There is no speech model in ${models}`);
  await wait(500);
  const f = film(page);
  await goThrough(page, {
    on: async (step) => {
      await wait(1300);
      if (step === 'name') {
        await page.locator('#name').fill('');
        await page.locator('#name').pressSequentially('Sam Lee', { delay: 90 });
        await wait(300);
      }
      if (step === 'itself') {
        await page.locator('#login').click();
        await wait(1100);
      }
      await page.locator('#guide .next').hover();
      await wait(200);
    },
  });
  await wait(1000);
  const waited = f.since();
  await Promise.race([page.locator('body[data-view="home"]').waitFor({ timeout: 540_000 }), page.locator('#error:visible').waitFor({ timeout: 540_000 })]);
  if (await page.locator('#error').isVisible()) throw new Error(await page.locator('#error').innerText());
  const came = f.since();
  await wait(1800);
  const { list, end } = await f.stop();
  // the wait for the download is cut to a second and a half
  gif('setup', { list }, 0.4, end, 1, [waited, Math.max(waited, came - 0.8)], { fast: Math.max(1, (came - waited) / 1.5), fps: 7, width: 460 });
  await page.evaluate(() => window.opendebrief.setLogin(false));
}
await wait(600);
if (wanted('home')) {
  const f = film(page);
  await wait(6000);
  gif('home', await f.stop(), 0, 6);
}
// the switch for opening at login, in the settings
if (wanted('login')) {
  const f = film(page);
  await wait(1200);
  await page.locator('#prefs').hover();
  await wait(400);
  await page.locator('#prefs').click();
  await wait(1300);
  await page.locator('label:has(#login)').hover();
  await wait(500);
  await page.locator('#login').click();
  await wait(3000);
  gif('login', await f.stop(), 0, 6.5);
  await page.locator('#login').click();
  await goHome();
}

// the next meeting on the home page, and its brief. The sign-in in the browser is a stand-in, so it is not shown
if (ms) {
  await app.evaluate(({ BrowserWindow, shell, safeStorage }) => {
    shell.openExternal = async (url) => void (globalThis.opened = url);
    safeStorage.setUsePlainTextEncryption(true);
    safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
    BrowserWindow.getAllWindows()[0].isFocused = () => false;
  });
  await page.emulateMedia({ reducedMotion: 'reduce' }); // a still background keeps the file small
  const box = page.locator('#brief');
  await page.locator('#prefs').click();
  await page.locator('#calendar').click();
  await wait(500);
  await box.getByRole('button', { name: /Sign in with Microsoft/ }).click();
  await box.getByText('Sign in on the page').waitFor();
  await wait(500);
  await throughMicrosoft(await app.evaluate(() => globalThis.opened));
  await box.getByText('Connected as').waitFor();
  await box.locator('.close').click();
  await goHome();
  await page.locator('#next').waitFor();
  await page.mouse.move(5, 300);
  await wait(800);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const f = film(page);
  await wait(1800);
  await press(page.locator('#next'), 700);
  await wait(3200);
  await box.evaluate((e) => e.scrollTo({ top: e.scrollHeight, behavior: 'smooth' }));
  await wait(1800);
  await press(box.locator('.open li').nth(1).locator('input'));
  await wait(1500);
  await press(box.locator('.later button').nth(1));
  await wait(2800);
  await press(box.locator('.close'));
  await wait(900);
  const { list, end } = await f.stop();
  gif('brief', { list }, 0, end);
  // four minutes before the next one, the card comes up by itself
  ms.events.unshift(invite('Support numbers', Date.now() + 4.8 * 60_000, 30, [['Tom Berg', 'tom@northwind.example', 'accepted'], ['Maria Lopez', 'maria@northwind.example', 'accepted']]));
  await page.evaluate(() => window.opendebrief.calendar('off'));
  await page.evaluate(() => window.opendebrief.calendar('signIn') && null);
  await wait(800);
  await throughMicrosoft(await app.evaluate(() => globalThis.opened));
  let card;
  for (let i = 0; i < 300 && !(card = app.windows().find((w) => w.url().endsWith('nudge.html'))); i++) await wait(100);
  await card.getByText('Support numbers').waitFor();
  await wait(900);
  await card.screenshot({ path: path.join(media, 'brief-card.png'), omitBackground: true });
  await card.locator('#close').click();
  await page.evaluate(() => window.opendebrief.calendar('off'));
}
// nobody presses anything: the call begins and ends, and the app follows
if (wanted('calls')) {
  const f = film(page);
  await wait(2200);
  writeFileSync(inCall, '');
  await reaches('recording');
  await wait(9500);
  rmSync(inCall);
  const left = f.since();
  await reaches('idle', 150_000);
  await wait(2500);
  const { list, end } = await f.stop();
  console.log(`the call was over after ${left.toFixed(1)} of ${end.toFixed(1)} s`);
  gif('calls', { list }, 0, end);
  await goHome();
  await wait(600);
}
await app.evaluate(() => void delete process.env.FAKE_MEETING);
// the light speech model is chosen, and then the first one again for the films below
if (wanted('speech')) {
  const card = (tier) => page.locator(`#speech button[data-tier="${tier}"]`);
  await page.emulateMedia({ reducedMotion: 'reduce' }); // a still background keeps the file small
  const f = film(page);
  await wait(1200);
  await page.locator('#prefs').click();
  await wait(1000);
  await page.locator('#pick').hover();
  await wait(500);
  await page.locator('#pick').click();
  await wait(2600);
  await card('light').hover();
  await wait(500);
  await card('light').click();
  await page.locator('#speech .using button[data-tier="light"]').waitFor({ timeout: 540_000 });
  await wait(2200);
  await page.locator('#speech .close').click();
  await wait(1500);
  const { list, end } = await f.stop();
  gif('speech', { list }, 0, end);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.locator('#pick').click();
  await card('best').click();
  await page.keyboard.press('Escape');
  await goHome();
}
// from the tasks of a meeting to tickets. The pages in the browser are a stand-in too, so they are not shown
if (jira) {
  await app.evaluate(({ shell, safeStorage }) => {
    shell.openExternal = async (url) => void (globalThis.opened = url);
    // this computer has no keyring, so the app would say that it can't keep the sign-in
    safeStorage.setUsePlainTextEncryption(true);
    safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
  });
  await openPast('Release planning');
  await page.locator('#summary .gist').waitFor();
  const box = page.locator('#tickets');
  await wait(600);
  const f = film(page);
  await wait(1500);
  await press(page.locator('button.jira'));
  await wait(2200);
  await press(box.getByRole('button', { name: 'Sign in to Jira' }));
  await wait(1800);
  await throughBrowser(await app.evaluate(() => globalThis.opened));
  const project = box.getByRole('combobox', { name: 'Project' });
  await project.waitFor();
  await wait(700);
  await project.click();
  await wait(900);
  await project.pressSequentially('web', { delay: 130 });
  await wait(700);
  await project.press('Enter');
  await wait(1500);
  await box.getByRole('combobox', { name: 'Board' }).click();
  await wait(900);
  await page.getByRole('option', { name: 'Website team' }).click();
  await wait(1100);
  await box.getByLabel('Sprint').selectOption('Sprint 8 (running)');
  await wait(1800);
  await still('tickets');
  const last = box.locator('.row').nth(2);
  await box.evaluate((e) => e.scrollTo({ top: e.scrollHeight, behavior: 'smooth' }));
  await wait(900);
  await last.getByRole('combobox').click();
  await last.getByRole('combobox').pressSequentially('tom', { delay: 130 });
  await wait(800);
  await page.getByRole('option', { name: 'Tom Berg' }).click();
  await wait(900);
  await press(box.locator('.foot button.do'));
  await box.getByRole('heading', { name: '3 tickets in Jira' }).waitFor();
  await wait(2000);
  await press(box.locator('.close'));
  await wait(2600);
  const { list, end } = await f.stop();
  gif('tickets', { list }, 0, end);
  await Promise.all(jobs);
  await goHome();
}
// the follow-up email comes from the Share menu, is changed and opened. The email app is not shown
if (wanted('email')) {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // a still background keeps the file small
  await app.evaluate(({ shell }) => void (shell.openExternal = async () => {}));
  await openPast('Release planning');
  await page.locator('#summary .gist').waitFor();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const sheet = page.locator('#email');
  await wait(600);
  const f = film(page);
  await wait(1200);
  await press(page.locator('#sharing'));
  await wait(1000);
  await press(page.locator('#share-email'));
  await wait(2400);
  await still('email');
  const text = sheet.getByLabel('Text of the email');
  await text.click({ position: { x: 120, y: 14 } });
  await page.keyboard.press('End');
  await wait(400);
  await page.keyboard.type(' thanks for a good meeting!', { delay: 60 });
  await wait(900);
  await press(sheet.getByText('Outlook on the web'));
  await wait(700);
  await press(sheet.locator('button.do'));
  await wait(2200);
  await press(sheet.locator('.close'));
  await wait(2000);
  const { list, end } = await f.stop();
  gif('email', { list }, 0, end);
  await Promise.all(jobs);
  await goHome();
}
// who spoke how much: a voice gets its name, and a lane leads to the transcript
if (wanted('talk')) {
  await openPast('Onboarding plan');
  // without a summary it opens with its transcript
  await page.locator('#drawer .icon').click();
  const unnamed = page.locator('.talker', { hasText: 'Speaker 2' });
  await wait(800);
  const f = film(page);
  await wait(2200);
  await unnamed.locator('.who').hover();
  await wait(500);
  await unnamed.locator('.who').click();
  await wait(900);
  await page.locator('#correct input').pressSequentially('Ana Ruiz', { delay: 90 });
  await wait(500);
  await page.locator('#correct .do').click();
  await wait(2200);
  const lane = page.locator('.talker', { hasText: 'Tom Berg' }).locator('.lane');
  const { width } = await lane.boundingBox();
  for (const at of [0.3, 0.38, 0.46, 0.5, 0.52]) {
    await lane.hover({ position: { x: width * at, y: 9 } });
    await wait(at === 0.52 ? 1700 : 160);
  }
  await lane.click({ position: { x: width * 0.52, y: 9 } });
  await wait(2600);
  const { list, end } = await f.stop();
  gif('talk', { list }, 0, end);
  await Promise.all(jobs);
  await goHome();
}
// around the app: the sidebar, all meetings, one of them with what can be done with it, and the sidebar folded away
if (wanted('layout')) {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // a still background keeps the file small
  const f = film(page);
  await wait(1800);
  await press(page.locator('#history'));
  await wait(2000);
  await press(page.locator('#past .meeting', { hasText: 'Release planning' }).first());
  await wait(2400);
  await press(page.locator('#sharing'));
  await wait(1600);
  await page.keyboard.press('Escape');
  await wait(400);
  await press(page.locator('#show-lines'));
  await wait(2200);
  await press(page.locator('#fold'));
  await wait(2200);
  const { list, end } = await f.stop();
  gif('layout', { list }, 0, end);
  await page.locator('#show-lines').click();
  await page.locator('#fold').click();
  await goHome();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
}
// a long list, narrowed down to one person and then to one word
if (wanted('history')) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const f = film(page);
  await wait(900);
  await press(page.locator('#history'));
  await wait(1800);
  await page.locator('#all .scroll').hover();
  for (let i = 0; i < 24; i++) {
    await page.mouse.wheel(0, 60);
    await wait(60);
  }
  await wait(700);
  await press(page.locator('#person'));
  await wait(900);
  await press(page.getByRole('menuitemradio', { name: 'Ken Ito' }));
  await wait(1500);
  await press(page.locator('#look'), 400);
  await page.locator('#look').pressSequentially('passwords', { delay: 90 });
  await wait(1800);
  await press(page.locator('.hit').first());
  await wait(2800);
  const { list, end } = await f.stop();
  gif('history', { list }, 0, end);
  await goHome();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
}
// one of them is deleted, into the trash of the made-up user
if (wanted('delete')) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#history').click();
  await view('past');
  await wait(600);
  const f = film(page);
  await wait(900);
  await press(page.locator('#past .meeting', { hasText: 'Spring numbers' }).first());
  await wait(1500);
  await press(page.locator('#menu'));
  await wait(700);
  await press(page.locator('#delete'));
  await wait(2400);
  await press(page.locator('#remove .do'));
  await wait(3200);
  const { list, end } = await f.stop();
  gif('delete', { list }, 0, end);
  await goHome();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
}
// search and questions, in the earlier meetings
if (old) {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // a still background keeps the files small
  const type = async (field, text) => {
    await press(field, 400);
    await wait(300);
    await field.pressSequentially(text, { delay: 60 });
  };
  if (wanted('search')) {
    const query = page.locator('#query');
    const f = film(page);
    await wait(1200);
    await type(query, 'customers');
    await wait(1800);
    await query.pressSequentially(' price', { delay: 90 });
    await wait(1800);
    await press(page.locator('#near .near').first(), 700);
    await wait(3000);
    const { list, end } = await f.stop();
    gif('search', { list }, 0, end);
    await query.fill('');
    await goHome();
  }
  if (wanted('ask')) {
    const question = page.locator('#question');
    // asked once before, so that the film shows the answer and not the loading of the model
    await question.fill('Who left in October?');
    await question.press('Enter');
    await page.locator('.answer .fine').waitFor({ timeout: 400_000 });
    await page.locator('.answer .icon').click();
    await page.mouse.move(700, 300);
    await wait(500);
    const f = film(page);
    await wait(1200);
    await type(question, 'What did we decide about pricing?');
    await wait(500);
    await page.locator('#ask').click();
    const asked = f.since();
    await page.locator('.answer .said').first().waitFor({ timeout: 400_000 });
    const answered = f.since();
    await page.locator('.answer .fine').waitFor({ timeout: 400_000 });
    await wait(3200);
    await page.locator('.answer .source').first().hover();
    await wait(800);
    await page.locator('.answer .source').first().click();
    await wait(3000);
    const { list, end } = await f.stop();
    console.log(`the model took ${(answered - asked).toFixed(1)} s to begin its answer; the film shows the wait at up to 4 times the speed`);
    gif('ask', { list }, 0, end, 1, [asked + 1, answered - 0.5]);
  }
  await goHome();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
}
const finish = async () => {
  jira?.close?.();
  ms?.close?.();
  await app.close();
  await Promise.all(jobs);
  rmSync(work, { recursive: true, force: true });
  process.exit(0);
};
if (!NAMES.some((n) => wanted(n) && !['setup', 'home', 'login', 'brief', 'speech', 'layout', 'history', 'delete', 'search', 'ask', 'tickets', 'email', 'talk'].includes(n))) await finish();

// the meeting: from the button to the saved transcript
const film1 = film(page);
await wait(700);
await listen();
const began = film1.since();
await wait(300);

// the floating recorder, filmed on its own and laid over a drawn screen, because a virtual screen can't show see-through windows
let floating;
if (wanted('floating')) {
  const bar = app.windows().find((w) => w.url().endsWith('bar.html'));
  const at = await app.evaluate(({ BrowserWindow, screen }) => {
    const b = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'OpenDebrief recorder').getBounds();
    globalThis.pointer = { x: 0, y: 0 };
    screen.getCursorScreenPoint = () => globalThis.pointer;
    return b;
  });
  const point = (x, y) => app.evaluate((_e, p) => void (globalThis.pointer = p), { x, y });
  const f = film(bar, { omitBackground: true });
  await wait(2900);
  await point(at.x + at.width / 2 + 20, at.y + at.height - 12);
  const onDots = f.since();
  await wait(3600);
  await point(0, 0);
  const left = f.since();
  await wait(1300);
  const { list, end } = await f.stop();
  floating = { list, end, onDots, left };
}
const until = (sec) => wait(Math.max(0, (began + sec - film1.since()) * 1000));
if (wanted('names') || wanted('hero')) {
  await until(9.5);
  await press(page.locator('#show-lines'), 400);
}
if (wanted('hero')) {
  await until(22.5);
  await page.screenshot({ path: path.join(work, 'shot.png') });
}
await until(27.5);
await still('names');
const pressed = film1.since();
await main.click();
await reaches('idle', 150_000);
await wait(2500);
const meeting = await film1.stop();
gif('live', meeting, began - 1.2, began + 13);
gif('names', meeting, began + 9.5, began + 20.5);
gif('saved', meeting, pressed - 1.2, meeting.end);

if (wanted('models')) {
  await page.locator('#prefs').click();
  await page.locator('#get').click();
  await wait(300);
  await still('models');
  await page.keyboard.press('Escape');
  await goHome();
}

/** the summary of the meeting that just ended, once it is written; the first time, the medium model is chosen for it */
async function written() {
  const panel = page.locator('#summary');
  const choose = panel.getByRole('button', { name: 'Choose a summary model' });
  await panel.waitFor();
  if (await choose.isVisible()) {
    await choose.click();
    await page.locator('button[data-tier="medium"]').click();
    await page.keyboard.press('Escape');
  }
  await panel.getByRole('heading', { name: 'Tasks' }).waitFor({ timeout: 900_000 });
  return panel;
}
// the summary: filmed when it is nearly there, then a quote is pressed
if (wanted('summary')) {
  const panel = await written();
  const f = film(page);
  await wait(3500);
  await page.locator('#page').evaluate((e) => e.scrollTo({ top: e.scrollHeight, behavior: 'smooth' }));
  await wait(3000);
  await page.locator('#page').evaluate((e) => e.scrollTo({ top: 0, behavior: 'smooth' }));
  await wait(1200);
  await panel.locator('.source').first().hover();
  await wait(900);
  await panel.locator('.source').first().click();
  await wait(2800);
  const { list, end } = await f.stop();
  gif('summary', { list }, 0, end);
}

// drawn only now, so that the films above run smoothly
if (wanted('hero')) await draw('hero', 1200, 560, path.join(media, 'hero.png'), { shot: pathToFileURL(path.join(work, 'shot.png')).href });
if (floating) {
  const { list, end, onDots, left } = floating;
  const screenPng = await draw('screen', 760, 428, path.join(work, 'screen.png'));
  const pointerPng = await draw('pointer', 18, 26, path.join(work, 'pointer.png'));
  // the pointer glides in, rests on the dots, and leaves again
  const glide = (a, b, from, len) => `(${a}+(${b}-${a})*(1-pow(1-clip((t-${from})/${len},0,1),3)))`;
  const x = `if(lt(t,${left}),${glide(620, 400, onDots - 0.9, 0.9)},${glide(400, 640, left, 0.9)})`;
  const y = `if(lt(t,${left}),${glide(250, 412, onDots - 0.9, 0.9)},${glide(412, 230, left, 0.9)})`;
  const filter =
    `[0]scale=760:428:flags=lanczos,fps=15[s];[1]fps=15,scale=328:-1:flags=lanczos,format=rgba[b];[2]scale=18:26:flags=lanczos,format=rgba[c];` +
    `[s][b]overlay=(W-w)/2:H-h:eof_action=repeat[o];[o][c]overlay=x='${x}':y='${y}':eval=frame,trim=0:${end},${PALETTE}`;
  jobs.push(ffmpeg(['-loop', '1', '-t', String(end), '-i', screenPng, '-f', 'concat', '-safe', '0', '-i', list, '-loop', '1', '-t', String(end), '-i', pointerPng, '-filter_complex', filter, path.join(media, 'floating.gif')]));
}

// a computer that refuses the Documents folder: a file is in its place
if (wanted('fallback')) {
  const documents = path.join(home, 'Documents/OpenDebrief');
  if (existsSync(documents)) renameSync(documents, path.join(work, 'first-meeting'));
  writeFileSync(documents, '');
  await listen();
  await wait(6500);
  await still('fallback', 420);
  await main.click();
  await reaches('idle', 150_000);
}

// two real people and no call window: told apart by voice
if (wanted('voices') || wanted('correct')) {
  await app.evaluate((_e, call) => void Object.assign(process.env, { FAKE_CALL: call, FAKE_NO_CALL: '1' }), path.join(root, 'test/voices'));
  await listen();
  const f = film(page);
  await wait(17_500);
  gif('voices', await f.stop(), 5, 17.5);
  await main.click();
  await reaches('idle', 150_000);
}
// a line is played, and then the first speaker gets a name
if (wanted('correct')) {
  await page.locator('#show-lines').click();
  const li = page.locator('#lines li');
  await wait(700);
  const f = film(page);
  await wait(900);
  await li.nth(1).locator('p').hover();
  await wait(700);
  await li.nth(1).locator('p').click();
  await wait(3200);
  await li.nth(1).locator('.play').click();
  await wait(700);
  await li.first().locator('.who').hover();
  await wait(600);
  await li.first().locator('.who').click();
  await wait(1000);
  await page.locator('#correct input').pressSequentially('Priya Shah', { delay: 90 });
  await wait(800);
  await page.locator('#correct .do').hover();
  await wait(500);
  await page.locator('#correct .do').click();
  await wait(3500);
  const { list, end } = await f.stop();
  gif('correct', { list }, 0, end);
}

// a computer that can't keep up, made so on purpose: the text goes on after Stop
if (wanted('catchup')) {
  await app.evaluate((_e, call) => void Object.assign(process.env, { FAKE_CALL: call, FAKE_NO_CALL: '' }), path.join(root, 'test/call'));
  writeFileSync(path.join(work, 'slow'), '110');
  await page.emulateMedia({ reducedMotion: 'reduce' }); // a still background keeps the file small
  await listen();
  await wait(24_000);
  const f = film(page);
  await wait(3000);
  await main.click();
  await reaches('idle');
  await wait(1500);
  await page.locator('#show-lines').click();
  await page.locator('#result').waitFor({ timeout: 150_000 });
  await wait(6000);
  const { list, end } = await f.stop();
  gif('catchup', { list }, 0, end, end / 12);
}
// two notes during the call, and what the summary makes of them. The wait for the summary is left out
if (wanted('notes')) {
  await app.evaluate((_e, call) => void Object.assign(process.env, { FAKE_CALL: call, FAKE_NO_CALL: '' }), path.join(root, 'test/call'));
  if (wanted('catchup')) writeFileSync(path.join(work, 'slow'), '0');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await listen();
  const start = Date.now();
  const at = (sec) => wait(start + sec * 1000 - Date.now());
  const jot = async (text) => {
    if (!(await page.locator('#note').isVisible())) await press(page.locator('#show-note'), 300);
    await page.locator('#note').pressSequentially(text, { delay: 90 });
    await wait(500);
    await page.keyboard.press('Enter');
  };
  await at(9.5);
  const during = film(page);
  await at(11);
  await jot('payment form');
  await at(19.5);
  await jot('backup, urgent?');
  await at(27.5);
  await main.click();
  await reaches('idle', 150_000);
  await wait(700);
  const first = await during.stop();
  await written();
  const after = film(page);
  await wait(2500);
  await page.locator('#page').evaluate((e) => e.scrollTo({ top: e.scrollHeight, behavior: 'smooth' }));
  await wait(4500);
  const second = await after.stop();
  const list = path.join(work, 'notes.txt');
  writeFileSync(list, readFileSync(first.list, 'utf8') + readFileSync(second.list, 'utf8'));
  gif('notes', { list }, 0, first.end + second.end);
}
await finish();
