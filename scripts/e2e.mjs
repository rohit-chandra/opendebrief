// Runs the real app on a made-up call (test/call) and checks the transcript.
//   node scripts/e2e.mjs            fake recorder and call window, any system. Set OPENDEBRIEF_MODELS to skip the model download
//   node scripts/e2e.mjs APP        the packaged app with its own recorder: the call is played on the sound card, and the
//                                   models are downloaded with the app's own buttons
// On a Mac and Linux, with E2E_CHROME set to a Chrome, the packaged app also reads the names from a made-up Teams call in it
// (scripts/call.html). Linux needs PulseAudio with the outputs "speakers" and "micfeed", the second one heard by the microphone.
// The app has to notice that call by itself. With E2E_CHROME, on Windows too, a made-up Meet call comes last: it has to be recorded
// from joining to leaving without a click.
// E2E_SUMMARY=1 also writes the summary and answers a question in the first way (3.3 GB, unless the model is in OPENDEBRIEF_MODELS)
// E2E_SPEECH=light uses the light speech model instead of the most accurate one, chosen in the window
// E2E_SLOW=200 plays a computer that can't keep up (that many ms more for each tenth of a second): the text must still be complete
// With E2E_TAKEOVER=1 as well, only the most accurate speech model is too slow: the light one must take over during the call. Both must be in OPENDEBRIEF_MODELS
// Set E2E_CALL=test/words for a call full of names and jargon: they are put into the user's own list first, and must be spelled right.
// Set E2E_CALL=test/voices for two real people reading, with no call window: they must be told apart by voice alone.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { _electron, chromium } from 'playwright-core';
import { goThrough, guided } from './guide.mjs';

const root = path.resolve(import.meta.dirname, '..');
const packaged = process.argv[2] && path.resolve(process.argv[2]);
const os = process.platform;
/** a Wayland desktop, where the dots keep the clicks on them */
const wayland = os === 'linux' && process.env.XDG_SESSION_TYPE === 'wayland';
const work = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : mkdtempSync(path.join(tmpdir(), 'od-e2e-'));
mkdirSync(work, { recursive: true });
// the packaged run gets a place it can't write to (inside a file), so it must save in the next one and say so
const blocked = path.join(work, 'not-a-folder');
const meetings = path.join(work, packaged ? 'data/meetings' : 'meetings');
const call = path.resolve(root, process.env.E2E_CALL ?? 'test/call');
const byVoice = path.basename(call) !== 'call';
const jargon = path.basename(call) === 'words' ? ['Kubernetes', 'Siobhan', 'Grafana', 'Raffi', 'OpenDebrief', 'PagerDuty', 'Joaquin'] : [];
const named = !byVoice && (!packaged || (os !== 'win32' && !!process.env.E2E_CHROME));
const truth = JSON.parse(readFileSync(path.join(call, 'truth.json'), 'utf8'));
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};

const env = { ...process.env, OPENDEBRIEF_DATA: path.join(work, 'data'), OPENDEBRIEF_MEETINGS: packaged ? path.join(blocked, 'meetings') : meetings };
if (packaged) writeFileSync(blocked, '');
if (!packaged) Object.assign(env, { OPENDEBRIEF_BIN: path.join(root, 'test/fake'), FAKE_CALL: call, OPENDEBRIEF_NODE: process.execPath }, byVoice ? { FAKE_NO_CALL: '1' } : {});
const slow = !packaged && process.env.E2E_SLOW;
if (slow) {
  Object.assign(env, { OPENDEBRIEF_ENGINE: path.join(root, 'test/fake/slow-engine.js'), FAKE_SLOW: path.join(work, 'slow') });
  writeFileSync(env.FAKE_SLOW, process.env.E2E_TAKEOVER ? `${slow} until light` : slow);
}
const app = await _electron.launch({ executablePath: packaged ?? (await import('electron')).default, args: packaged ? (process.env.E2E_ARGS?.split(' ') ?? []) : ['--no-sandbox', root], env });
const page = await app.firstWindow();
page.on('console', (m) => console.log('window:', m.text()));
const main = page.locator('#main');
const phase = () => page.evaluate(() => document.body.dataset.phase);
const reaches = (what, timeout) => page.locator(`body[data-phase="${what}"]`).waitFor({ timeout });
await page.waitForFunction(() => document.getElementById('main').textContent);
if (await guided(page)) {
  // the models are downloaded while the questions of the setup are answered, and then the home page opens by itself
  const t0 = Date.now();
  await goThrough(page, { speech: process.env.E2E_SPEECH });
  await page.locator('body[data-view="home"][data-phase="idle"]').waitFor({ timeout: 540_000 }).catch(async (e) => {
    console.log('window says:', await page.locator('body').innerText());
    throw e;
  });
  check(true, `set up, models included, in ${Math.round((Date.now() - t0) / 1000)} s`);
}
if (process.env.E2E_SPEECH) {
  await page.locator('#prefs').click();
  await page.locator('#pick').click();
  const card = page.locator(`#speech button[data-tier="${process.env.E2E_SPEECH}"]`);
  if (await card.isEnabled()) await card.click();
  const used = page.locator(`#speech .using button[data-tier="${process.env.E2E_SPEECH}"]`);
  await used.waitFor({ timeout: 540_000 });
  await page.screenshot({ path: path.join(work, 'speech.png') });
  await page.keyboard.press('Escape');
  await page.locator('#go-home').click();
}
/** types these into the list of the user's own words */
const addWords = async (list) => {
  await page.locator('#prefs').click();
  await page.locator('#spell').click();
  const box = page.locator('#words-box');
  await box.locator('input').fill(list.join(', '));
  await box.locator('input').press('Enter');
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(work, 'words.png') });
  await box.getByRole('button', { name: `Remove ${list[0]}` }).click();
  await box.getByRole('button', { name: 'Undo' }).click();
  const shown = (await box.locator('.cloud li').allInnerTexts()).join();
  await box.locator('.close').click();
  await page.locator('#spell', { hasText: `${list.length} words` }).waitFor({ timeout: 5000 });
  const kept = JSON.parse(readFileSync(path.join(work, 'data/settings.json'), 'utf8')).words.join();
  await page.locator('#go-home').click();
  check(shown === list.join() && kept === shown, `the user's own words are listed and saved: ${kept}`);
};
if (jargon.length) await addWords(jargon);
const mouseTool = { win32: ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'scripts/mouse.ps1')], linux: [process.execPath, path.join(root, 'scripts/mouse-linux.mjs')], darwin: [path.join(work, 'mouse')] }[os];
// built before the recording, because it takes all of a small Mac
if (packaged && os === 'darwin') execFileSync('xcrun', ['swiftc', path.join(root, 'scripts/mouse.swift'), '-o', mouseTool[0]], { stdio: 'inherit' });
const chrome = async () => {
  const browser = await chromium.launch({ executablePath: process.env.E2E_CHROME, headless: false, args: ['--use-fake-ui-for-media-stream', ...(process.env.E2E_ARGS?.split(' ') ?? [])] });
  const opened = await browser.newPage();
  await opened.goto(pathToFileURL(path.join(root, 'scripts/call.html')).href);
  return opened;
};
let callPage;
if (packaged && named) {
  callPage = await chrome();
  await callPage.evaluate((people) => join(people), [...new Set(truth.map((l) => l.name))]);
}
const t1 = Date.now();
const started = new Date().toDateString();
if (!callPage) await main.click();
await reaches('recording', 90_000).catch(async (e) => {
  console.log('window says:', await page.locator('body').innerText());
  // what the app's own reader sees, to tell a call that was not noticed from a browser that did not take the microphone
  if (callPage && os === 'darwin') {
    const reader = execFileSync('find', [path.resolve(path.dirname(packaged), '..'), '-name', 'opendebrief-callwindow'], { encoding: 'utf8' }).split('\n')[0];
    const ask = (what) => execFileSync('sh', ['-c', `sleep 3 | "$0" ${what} 2>&1 || true`, reader], { encoding: 'utf8' }).slice(0, 3000);
    console.log('on the microphone:', ask('mic-apps'));
    console.log('call window:', ask('call-watch 1000 com.google.Chrome'));
    console.log('the page has the microphone:', await callPage.evaluate(() => window.mic?.getAudioTracks().map((t) => t.readyState)));
  }
  throw e;
});
console.log(`recording ${Date.now() - t1} ms after the click`);
if (callPage) check(true, 'it started by itself when the call began');
// On a Mac the browser makes its page readable only once the app asks, which takes some seconds. People in a real call are
// there before they are recorded; here nobody talks until the app sees the call.
if (callPage) {
  const logs = () => readdirSync(meetings).map((d) => path.join(meetings, d, 'log.txt')).filter((f) => existsSync(f));
  const seen = () => logs().some((f) => /call window: teams, \d/.test(readFileSync(f, 'utf8')));
  const t = Date.now();
  while (!seen()) {
    if (Date.now() - t > 30_000) throw new Error('the app never saw the call window');
    await page.waitForTimeout(200);
  }
  // Chrome is still building what it lets apps read, and on a slow Mac the next look can find no call again
  await page.waitForTimeout(3000);
  console.log(`call window seen after ${Date.now() - t} ms`);
}
const sound = (cmd, ...args) => spawn(cmd, args, { stdio: 'ignore' });
if (packaged && os === 'linux') for (const [track, device] of [['them', 'speakers'], ['me', 'micfeed']]) sound('paplay', '--latency-msec=50', `--device=${device}`, path.join(call, `${track}.wav`));
if (packaged && os === 'darwin' && !callPage) sound('afplay', path.join(call, 'them.wav'));
if (packaged && os === 'win32') spawn('powershell', ['-NoProfile', '-Command', `(New-Object Media.SoundPlayer '${path.join(call, 'them.wav')}').PlaySync()`], { stdio: 'ignore' });
let heardFrom = Date.now();
// on a Mac the call's page plays the sound: a player started here begins at a moment nobody knows. It starts after the
// clicks below: they cover the page with a window and take all of a small Mac, and then the page marks speakers late
const talk = async () => {
  heardFrom = Date.now();
  await callPage.evaluate((a) => play(...a), [truth, heardFrom, os === 'darwin' ? `file://${path.join(call, 'them.wav')}` : null]);
};
if (callPage && os !== 'darwin') await talk();
const until = (ms) => page.waitForTimeout(Math.max(0, heardFrom + ms - Date.now()));

// the floating recorder
const float = page.locator('#float');
await float.filter({ hasText: 'Hide' }).waitFor({ timeout: 10_000 });
const isBar = (w) => w.url().endsWith('bar.html');
let bar;
for (let i = 0; i < 50 && !(bar = app.windows().find(isBar)); i++) await page.waitForTimeout(200);
if (!bar) throw new Error(`no floating recorder among ${app.windows().map((w) => w.url())}`);
const where = () =>
  app.evaluate(({ BrowserWindow, screen }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'OpenDebrief recorder');
    return { ...w.getBounds(), shown: w.isVisible(), focused: w.isFocused(), onTop: w.isAlwaysOnTop(), area: screen.getPrimaryDisplay().workArea };
  });
const home = await where();
const middle = home.x + home.width / 2;
const floor = home.y + home.height;
check(home.shown && home.onTop && !home.focused, 'the floating recorder is on top of other windows and leaves the keyboard alone');
check(Math.abs(middle - (home.area.x + home.area.width / 2)) <= 1 && floor === home.area.y + home.area.height, 'it is at the bottom middle, above the taskbar');
const mouse = async (steps, shot) => {
  const { stdout } = await promisify(execFile)(mouseTool[0], [...mouseTool.slice(1), '-Steps', steps, ...(shot ? ['-Shot', path.join(work, shot)] : [])]);
  return JSON.stringify([JSON.parse(stdout)].flat());
};
if (packaged) {
  // started by itself, it shows its buttons for a moment
  await bar.locator('#bar:not(.open)').waitFor({ timeout: 15_000 });
  await bar.screenshot({ path: path.join(work, 'floating.png') });
  // on the dots, then on the empty parts of its window
  const past = await mouse(`tap:${middle},${floor - 12} tap:${home.x + 8},${floor - 12} tap:${middle},${home.y + 8} rest:200,200`, 'desktop.png');
  check(past === (wayland ? '[0,1,1,0]' : '[1,1,1,0]'), `quick clicks ${wayland ? 'around' : 'on and around'} the dots reach the app below: ${past}`);
  const drag = await mouse(`drag:${middle},${floor - 12},${middle - 250},${floor - 212}`);
  const moved = await where();
  check(drag === '[0]' && Math.abs(moved.x - (home.x - 250)) < 12 && Math.abs(moved.y - (home.y - 200)) < 12, `it can be dragged: ${drag} ${moved.x - home.x},${moved.y - home.y}`);
  await mouse(`drag:${moved.x + home.width / 2},${moved.y + home.height - 12},${middle + 6},${floor - 20}`);
  const back = await where();
  // the work area can change meanwhile: a Mac's Dock gets smaller when it shows one more app
  check(back.x === home.x && back.y + back.height === back.area.y + back.area.height, `dropped near the bottom middle, it goes back there: ${back.x - home.x},${back.y + back.height - back.area.y - back.area.height}`);
  const close = await mouse(`rest:${middle},${floor - 12} tap:${middle + 124},${floor - 34}`, 'desktop-open.png');
  check(close === '[0,0]' && !(await where()).shown, `its close button hides it: ${close}`);
  // the test's window covered this one
  check((await phase()) === 'recording', 'and the recording goes on');
  await float.click();
} else {
  await float.click();
  await float.filter({ hasText: 'Show' }).waitFor({ timeout: 5000 });
  check(!(await where()).shown && (await phase()) === 'recording', 'it can be hidden while the recording goes on');
  await float.click();
}
await float.filter({ hasText: 'Hide' }).waitFor({ timeout: 5000 });
check((await where()).shown, 'and shown again');
if (callPage && os === 'darwin') await talk();
await until(14_000);
// a person holds the mouse button down for a moment, and the window is drawn again up to ten times a second meanwhile
for (const [id, inside] of [['show-note', '#jot'], ['show-lines', '#lines']]) {
  const opener = page.locator(`#${id}`);
  await opener.click({ delay: 350 });
  const opens = await page.locator(inside).isVisible();
  await page.waitForTimeout(350);
  const steady = await opener.evaluate((b) => b === document.activeElement || document.activeElement?.id === 'note');
  await opener.click({ delay: 350 });
  check(opens && steady && (await page.locator('#drawer').isHidden()), `a slow press on ${await opener.innerText()} opens it during the call, and another closes it`);
}
// your own notes: one is changed, one deleted, and one is still being typed when the recording ends
const field = page.locator('#note');
const chips = page.locator('#jot .chips .chip');
const jot = async (text) => {
  await field.fill(text);
  await field.press('Enter');
};
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press('p');
check((await field.inputValue()) === 'p', 'typing anywhere in the window begins a note');
await jot('paymnt form');
await jot('lunch?');
await chips.nth(1).waitFor({ timeout: 5000 });
await chips.first().locator('.edit').click();
await jot('payment form');
await chips.filter({ hasText: 'lunch' }).locator('.drop').click();
await chips.filter({ hasText: 'lunch' }).waitFor({ state: 'detached', timeout: 5000 });
check((await chips.count()) === 1 && (await chips.innerText()).endsWith('payment form'), `a note can be changed, and another deleted: ${(await chips.allInnerTexts()).join(' | ').replaceAll('\n', ' ')}`);
await page.screenshot({ path: path.join(work, 'recording.png') });
// what the moving pictures cost: speech recognition needs the processor too
const windows = () => app.evaluate(({ app: a }) => a.getAppMetrics().filter((m) => m.type === 'Tab' || m.type === 'GPU').map((m) => [m.pid, m.type, m.cpu.cumulativeCPUUsage ?? 0]));
const [before, from] = [new Map((await windows()).map(([pid, , sec]) => [pid, sec])), Date.now()];
await until(truth.at(-1).end + (packaged ? 6000 : 2500));
const share = (await windows()).map(([pid, type, sec]) => `${type} ${Math.round(((sec - (before.get(pid) ?? 0)) / (Date.now() - from)) * 100_000)}%`);
console.log(`the windows while recording, as part of one core: ${share.join(', ')}`);
const warnings = await page.locator('#warnings').innerText();
if (process.env.E2E_SUMMARY && !packaged) {
  // the call can be asked about while it goes on
  await page.locator('#question').fill('Who writes the release notes?');
  await page.locator('#question').press('Enter');
  const t = Date.now();
  await page.locator('.answer .fine, .answer:has-text("right after the call"), .answer:has-text("seem to say")').first().waitFor({ timeout: 180_000 });
  console.log(`during the call, after ${Math.round((Date.now() - t) / 1000)} s: ${(await page.locator('.answer').innerText()).replaceAll('\n', ' | ')}`);
  await page.screenshot({ path: path.join(work, 'asked-live.png') });
  await page.locator('.answer .icon').click();
}
await field.pressSequentially('meet again on Thurs');
const t2 = Date.now();
if (packaged) {
  // an overloaded test machine can open the recorder later than the click comes: a person presses again
  for (let i = 0; i < 3 && (await phase()) === 'recording'; i++) {
    if (i) console.log('Stop had to be pressed again');
    await mouse(`rest:${middle},${floor - 12} tap:${middle - 104},${floor - 34}`);
    await page.locator('body:not([data-phase="recording"])').waitFor({ timeout: 5000 }).catch(() => {});
  }
} else await main.click();
await reaches('idle', 150_000);
await page.locator('body[data-view="done"]').waitFor({ timeout: 10_000 });
if (packaged) check(true, 'its Stop button ends the recording');
console.log(`finished ${Date.now() - t2} ms after Stop`);
await page.screenshot({ path: path.join(work, 'done.png') });
if (slow && process.env.E2E_TAKEOVER) {
  check((await page.locator('#warnings').innerText()).includes('OpenDebrief now uses the light one'), 'the light model took over, and the window says so');
  await page.locator('#result').waitFor({ timeout: 60_000 });
  console.log(`the text was complete ${Math.round((Date.now() - t2) / 1000)} s after Stop`);
  check(JSON.parse(readFileSync(path.join(work, 'data/settings.json'), 'utf8')).speech === 'light', 'and it writes the next call too');
} else if (slow) {
  check((await page.locator('#warnings').innerText()).includes('Still writing down'), 'behind after Stop, the window says so and is free for the next call');
  await page.locator('#result').waitFor({ timeout: 600_000 });
  console.log(`the text was complete ${Math.round((Date.now() - t2) / 1000)} s after Stop`);
}
const summed = packaged || process.env.E2E_SUMMARY;
let emailed = false;
if (summed) {
  // on a slow computer the last words are still being written 10 seconds after Stop, and the summary is offered after them
  await page.locator('#result').waitFor({ timeout: 600_000 });
  const panel = page.locator('#summary');
  const start = panel.getByRole('button', { name: 'Choose a summary model' });
  if (await start.isVisible()) {
    await start.click();
    await page.screenshot({ path: path.join(work, 'models.png') });
    await page.locator('button[data-tier="medium"]').click();
    emailed = true;
    await page.keyboard.press('Escape');
  }
  const t3 = Date.now();
  // a download that broke off says so in the window, and then there is nothing to wait for
  const ready = panel.getByRole('heading', { name: /^Tasks$/ });
  await ready.or(panel.getByText('could not be written')).or(panel.getByText('Too little was said')).or(panel.locator('.wrong')).first().waitFor({ timeout: 900_000 }).catch(() => {});
  if (!(await ready.isVisible())) {
    console.log(`no summary ${Math.round((Date.now() - t3) / 1000)} s after the model was chosen. The window says:`, await panel.innerText());
    const models = process.env.OPENDEBRIEF_MODELS ?? path.join(work, 'data/models');
    for (const f of readdirSync(models)) console.log(f, statSync(path.join(models, f)).size);
    for (const f of readdirSync(meetings, { recursive: true })) if (path.basename(f) === 'log.txt') console.log(readFileSync(path.join(meetings, f), 'utf8'));
    throw new Error('there is no summary');
  }
  console.log(`summary ready ${Math.round((Date.now() - t3) / 1000)} s after the model was chosen`);
  await page.screenshot({ path: path.join(work, 'summary.png') });
  if (emailed) {
    // it is off until somebody wants it, and then follows each summary
    check((await page.locator('.letter').count()) === 0, 'no email is drafted until somebody wants it');
    await page.locator('#sharing').click();
    await page.locator('#share-email').click();
    await page.locator('#email[open]').waitFor({ timeout: 10_000 });
    const email = await page.locator('#email .text').inputValue();
    check(/^Hi \w+,\n/.test(email) && email.includes('Who does what'), `the follow-up email is drafted: ${email.replace(/\s+/g, ' ').slice(0, 600)}`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(work, 'email.png') });
    await page.keyboard.press('Escape');
  }
}

// the meeting is in the list of past ones, and opens again
const transcript = async () => {
  if (await page.locator('#lines').isHidden()) await page.locator('#show-lines').click();
  await page.locator('#lines li').first().waitFor({ timeout: 10_000 });
};
await transcript();
const written = await page.locator('#lines li').allInnerTexts();
// without the names: Speaker 1 is not a word that was said
const spoken = (await page.locator('#lines li p').allTextContents()).join(' ');
await page.locator('#history').click();
// midnight can pass while the test runs
const day = () => (new Date().toDateString() === started ? 'Today' : 'Yesterday');
const row = page.locator('#past .meeting');
await row.first().waitFor({ timeout: 10_000 });
const listed = await row.allInnerTexts();
if (named) check((await page.locator('#past .title').innerText()) === 'Release', "it goes by the title in the call window");
check(listed.length === 1 && /\d:\d\d/.test(listed[0]) && (await page.locator('#past h2').innerText()) === 'This week' && listed[0].startsWith(day()), `it is in the list of meetings: ${listed.join(' | ').replaceAll('\n', ', ')}`);
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(work, 'past.png') });

// search: a word that was said leads to its line
const query = page.locator('#look');
const [word] = /[a-z]{7,}/i.exec(spoken) ?? /[a-z]{4,}/i.exec(spoken);
const start = word.toLowerCase().slice(0, -1);
await query.fill(start.toUpperCase());
await page.locator('.hit').first().waitFor({ timeout: 10_000 });
check((await page.locator('.hit mark').first().innerText()).toLowerCase().startsWith(start), `search finds "${word}"`);
await page.screenshot({ path: path.join(work, 'search.png') });
await page.locator('.hit').first().click();
const foundLine = page.locator('#lines li.found');
await foundLine.waitFor({ timeout: 10_000 });
check((await foundLine.innerText()).toLowerCase().includes(start), 'and opens the transcript at its line');
await page.locator('#back').filter({ hasText: 'All meetings' }).click();
await page.locator('.hit').first().waitFor({ timeout: 10_000 });
if (summed && !byVoice) {
  const t4 = Date.now();
  await page.locator('#question').fill('Who will write the release notes?');
  await page.locator('#question').press('Enter');
  await page.locator('.answer .fine, .answer button.do, .answer:has-text("seem to say")').first().waitFor({ timeout: 400_000 });
  console.log(`answered in ${Math.round((Date.now() - t4) / 1000)} s: ${(await page.locator('.answer').innerText()).replaceAll('\n', ' | ')}`);
  await page.screenshot({ path: path.join(work, 'answer.png') });
  check(/notes/i.test(await page.locator('.answer .source').first().innerText({ timeout: 5000 }).catch(() => '')), 'a question gets an answer with the right quote');
  await page.locator('.answer .source').first().click();
  await page.locator('body[data-view="done"]').waitFor({ timeout: 10_000 });
  await page.locator('#back').click();
}
await query.fill('');
await row.first().waitFor({ timeout: 10_000 });
await row.click();
if (summed) {
  await page.locator('#summary .gist').waitFor({ timeout: 10_000 });
  check(true, 'opened again, it has its summary');
}
await transcript();
check((await page.locator(named || summed ? '#empty' : '#title').innerText()).startsWith(`${day()}, `) && JSON.stringify(await page.locator('#lines li').allInnerTexts()) === JSON.stringify(written), 'opened again, it has the same lines with the same times');
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(work, 'old.png') });

// a line is heard again, on its own
const files = path.join(meetings, readdirSync(meetings)[0]);
const jotted = JSON.parse(readFileSync(path.join(files, 'notes.json'), 'utf8')).map((n) => n.text);
check(JSON.stringify(jotted) === JSON.stringify(['payment form', 'meet again on Thurs']), `your notes are saved, also the one that was not finished: ${jotted.join(' | ')}`);
if (summed && !byVoice) {
  const { points } = JSON.parse(readFileSync(path.join(files, 'minutes.json'), 'utf8'));
  check(points.length === 2 && points.some((p) => p.text), `and the summary follows them up: ${points.map((p) => `${p.note} -> ${p.text}`).join(' | ')}`);
}
const saved = () => JSON.parse(readFileSync(path.join(files, 'transcript.json'), 'utf8')).lines;
const first = page.locator('#lines li').first();
await first.locator('.play').click();
const pressed = Date.now();
let audible = false;
await page.waitForTimeout(100);
while (Date.now() - pressed < 40_000 && (await first.evaluate((e) => e.classList.contains('playing')))) {
  audible ||= await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.webContents.isCurrentlyAudible()));
  await page.waitForTimeout(100);
}
const [took, long] = [Date.now() - pressed, saved()[0].endMs - saved()[0].startMs];
const silent = (await page.locator('#changed').isVisible()) ? await page.locator('#change').innerText() : '';
check(audible && !silent && took >= long && took < long + 6000, `a line of ${long} ms can be heard again, and stops by itself: ${took} ms ${silent}`);

// its speaker gets another name, everywhere, and back
const who = await first.locator('.who').innerText();
const names = () => page.locator('#lines .who').allTextContents();
const namesBefore = await names();
const [jsonBefore, mdBefore] = [JSON.stringify(saved()), readFileSync(path.join(files, 'transcript.md'), 'utf8')];
await first.locator('.who').click();
await page.locator('#correct input').fill('Ana Ruiz');
await page.screenshot({ path: path.join(work, 'correct.png') });
const every = page.locator('#correct .ways button', { hasText: `of ${who}` });
await ((await every.count()) ? every : page.locator('#correct .ways button').first()).click();
await page.locator('#undo').waitFor({ timeout: 10_000 });
check(JSON.stringify(await names()) === JSON.stringify(namesBefore.map((n) => (n === who ? 'Ana Ruiz' : n))), `a name can be corrected: ${await page.locator('#change').innerText()}`);
check(saved()[0].speaker === 'Ana Ruiz' && readFileSync(path.join(files, 'transcript.md'), 'utf8') === mdBefore.replaceAll(`**${who}** (`, '**Ana Ruiz** ('), 'the files have it too');
// who spoke how much, with the corrected name, and from there back into the transcript
const talkers = (await page.locator('.talker').allInnerTexts()).map((t) => t.replaceAll('\n', ' '));
const shares = talkers.map((t) => Number(/(\d+)%$/.exec(t)?.[1]));
const heardOf = new Set((await names()).map((n) => n.trim()));
check(talkers.length === heardOf.size && talkers.some((t) => t.includes('Ana Ruiz')) && Math.abs(shares.reduce((a, b) => a + b, 0) - 100) <= talkers.length, `talk time: ${talkers.join(', ')}`);
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(work, 'talk.png') });
await page.locator('.talker', { hasText: 'Ana Ruiz' }).locator('.lane').click({ position: { x: 2, y: 5 } });
await page.locator('#lines li.found').waitFor({ timeout: 10_000 });
check((await page.locator('#lines li.found').innerText()) === (await page.locator('#lines li', { has: page.locator('.who', { hasText: 'Ana Ruiz' }) }).first().innerText()), 'a press on a lane opens the transcript there');
await page.locator('#undo').click();
await page.locator('#undo').waitFor({ state: 'hidden', timeout: 10_000 });
check(JSON.stringify(await names()) === JSON.stringify(namesBefore) && JSON.stringify(saved()) === jsonBefore && readFileSync(path.join(files, 'transcript.md'), 'utf8') === mdBefore, 'and it can be taken back');

// the same recording is written down once more, from its sound files, and the text before comes back
const strip = page.locator('#strip');
const wordsOf = (all) => all.map((l) => l.text).join(' ').toLowerCase().replace(/[^a-z' ]/g, '').split(/\s+/).filter(Boolean);
const shared = (want, got) => want.filter((w) => got.includes(w)).length / want.length;
const agree = async () => {
  await page.locator('#bring button.do:enabled').waitFor({ timeout: 30_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(work, 'bring.png') });
  await page.locator('#bring button.do').click();
  const t = Date.now();
  await page.locator('#strip:is([data-step="ready"], [data-step="error"])').waitFor({ timeout: 300_000 });
  return `${(await strip.locator('.text').innerText()).replace(/\n+/g, ' ')} After ${Math.round((Date.now() - t) / 1000)} s`;
};
await page.locator('#menu').click();
await page.locator('#redo').click();
const redone = await agree();
await page.screenshot({ path: path.join(work, 'again.png') });
const asBefore = shared(wordsOf(JSON.parse(jsonBefore)), wordsOf(saved()));
check(asBefore > 0.85 && existsSync(path.join(files, 'earlier/1/transcript.json')), `the transcript can be written again, with ${Math.round(asBefore * 100)}% of the same words: ${redone}`);
if (named) check(JSON.stringify([...new Set(saved().map((l) => l.speaker))].sort()) === JSON.stringify([...new Set(JSON.parse(jsonBefore).map((l) => l.speaker))].sort()), 'with the same names');
check(JSON.stringify(JSON.parse(readFileSync(path.join(files, 'notes.json'), 'utf8')).map((n) => n.text)) === JSON.stringify(jotted), 'and your notes stay');
await strip.getByRole('button', { name: 'Undo' }).click();
await strip.waitFor({ state: 'hidden', timeout: 10_000 });
check(JSON.stringify(saved()) === jsonBefore && JSON.stringify(await names()) === JSON.stringify(namesBefore) && (!summed || existsSync(path.join(files, 'minutes.json'))), 'and the text before comes back');

// a file from elsewhere becomes a meeting of its own
const others = new Set(readdirSync(meetings));
await page.locator('#history').click();
await page.locator('#file').setInputFiles(path.join(call, 'them.wav'));
const brought = await agree();
const added = readdirSync(meetings).filter((d) => !others.has(d));
const fromFile = added.length === 1 ? JSON.parse(readFileSync(path.join(meetings, added[0], 'transcript.json'), 'utf8')) : { lines: [] };
const wanted = wordsOf(truth.filter((l) => l.track === 'them'));
check(shared(wanted, wordsOf(fromFile.lines)) > 0.85 && existsSync(path.join(meetings, added[0] ?? '', 'them.ogg')), `a recording from elsewhere becomes a meeting: ${brought}`);
if (jargon.length) {
  const missed = jargon.filter((w) => !fromFile.lines.some((l) => l.text.includes(w)));
  check(missed.length <= (process.env.E2E_SPEECH === 'light' ? 3 : 0), `with the user's own words spelled right${missed.length ? `, but not ${missed.join(', ')}` : ''}`);
}
await strip.getByRole('button', { name: 'Open' }).click();
await page.locator('body[data-view="done"]').waitFor({ timeout: 10_000 });
await transcript();
await page.locator('#lines li .play').first().click();
await page.waitForTimeout(1500);
check((await page.locator('#lines li.playing').count()) === 1, 'and its lines can be heard');
await page.screenshot({ path: path.join(work, 'brought.png') });
await page.locator('#history').click();
await row.first().waitFor({ timeout: 10_000 });
// the checks below are about the recording alone
for (const d of added) rmSync(path.join(meetings, d), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
await page.locator('#go-home').click();
await page.locator('body[data-view="home"]').waitFor({ timeout: 10_000 });
const recorded = () => readdirSync(meetings).length;
if (callPage) {
  check(recorded() === 1 && (await phase()) === 'idle', 'stopped by hand, it leaves that call alone though it goes on');
  await callPage.context().browser().close();
}
if (packaged && process.env.E2E_CHROME) {
  if (callPage) await page.waitForTimeout(8000);
  // the next recording loads the speech model with the user's own words
  await addWords(['OpenDebrief', 'Siobhán', 'Zimmer Biomet']);
  const meet = await chrome();
  await meet.evaluate(() => meet('before'));
  await page.waitForTimeout(8000);
  check(recorded() === 1, 'the page before joining is not recorded');
  await meet.evaluate(() => meet('call'));
  const joined = Date.now();
  await reaches('recording', 40_000).catch(() => {});
  check((await phase()) === 'recording', `a Meet call starts it by itself, ${Date.now() - joined} ms after joining`);
  await page.screenshot({ path: path.join(work, 'by-itself.png') });
  await page.waitForTimeout(8000);
  await meet.evaluate(() => meet('after'));
  const gone = Date.now();
  await reaches('idle', 60_000).catch(() => {});
  check(recorded() === 2 && (await phase()) === 'idle', `and leaving ends it, after ${Date.now() - gone} ms`);
  const log = () => readFileSync(path.join(meetings, readdirSync(meetings).sort()[1] ?? '', 'log.txt'), 'utf8');
  // a slow computer can still be loading the speech model when so short a call is over, and writes the text afterwards
  const until = Date.now() + 90_000;
  while (!/speech model ready|speech engine:/.test(log()) && Date.now() < until) await page.waitForTimeout(500);
  const second = log();
  console.log(second);
  check(/own words: 3\b/.test(second) && second.includes('speech model ready') && !second.includes('speech engine:'), "it listened for the user's own words");
  await meet.context().browser().close();
}
await app.close();

const dir = path.join(meetings, readdirSync(meetings).sort()[0]);
const { lines } = JSON.parse(readFileSync(path.join(dir, 'transcript.json'), 'utf8'));
console.log(readFileSync(path.join(dir, 'transcript.md'), 'utf8'));
console.log(readFileSync(path.join(dir, 'log.txt'), 'utf8'));
console.log(work, readdirSync(dir).join(' '));

const words = (s) => s.toLowerCase().replace(/[^a-z' ]/g, '').split(/\s+/).filter(Boolean);
const part = (want, got) => want.filter((w) => got.includes(w)).length / want.length;
const them = words(lines.filter((l) => l.track === 'them').map((l) => l.text).join(' '));
check(part(truth.filter((l) => l.track === 'them').flatMap((l) => words(l.text)), them) > 0.85, 'the other side was written down');
if (slow) check(part(words(truth.at(-1).text).slice(-4), words(lines.at(-1).text)) >= 0.75, `to the last words of the call: ${lines.at(-1).text}`);
if (jargon.length) {
  const text = lines.map((l) => l.text).join(' ');
  const missed = jargon.filter((w) => !text.includes(w));
  // the light model still misses some of them
  check(missed.length <= (process.env.E2E_SPEECH === 'light' ? 3 : 0), `the user's own words are spelled right${missed.length ? `, but not ${missed.join(', ')}` : ''}`);
}
if (byVoice) {
  const people = [...new Set(truth.map((l) => l.name))];
  const said = lines.map((l) => l.voice).filter((v, i, all) => v !== all[i - 1]);
  check(JSON.stringify(said) === JSON.stringify(truth.map((l) => people.indexOf(l.name) + 1).filter((v, i, all) => v !== all[i - 1])), `each voice has a number of its own: ${said.join(', ')}`);
}
if (named) {
  // a Mac records every app's sound, so the test can't play anything into its microphone alone
  const heard = truth.filter((l) => os === 'linux' || l.track === 'them' || !packaged);
  const read = JSON.parse(readFileSync(path.join(dir, 'call-window.json'), 'utf8')).filter((s) => s.ok !== false);
  console.log(`call window read ${read.length} times, at most ${Math.max(0, ...read.slice(1).map((s, i) => Math.round(s.ms - read[i].ms)))} ms apart`);
  const said = lines.map((l) => (l.track === 'me' ? 'Sam Lee' : l.speaker));
  check(JSON.stringify(said) === JSON.stringify(heard.map((l) => l.name)), `every line has the right speaker: ${said.join(', ')}`);
}
if (packaged) {
  const files = readdirSync(dir).join(' ');
  check(/\bthem\.(ogg|m4a)/.test(files) && /\bme\.(ogg|m4a)/.test(files), 'both sound tracks were saved');
  check(warnings.includes('is saved in'), `the window says where the meeting went: ${warnings.trim()}`);
}
// the two readers in test/voices give nobody a task
if (summed && !byVoice) {
  console.log(readFileSync(path.join(dir, 'minutes.md'), 'utf8'));
  const { summary, tasks } = JSON.parse(readFileSync(path.join(dir, 'minutes.json'), 'utf8'));
  const has = (owner, word) => tasks.some((t) => (!owner || t.owner === owner) && t.text.toLowerCase().includes(word));
  // on Windows and a Mac the packaged app hears only the call's side, so nothing in it is yours
  // found by the sentence it came from: the speech model doesn't always hear "backup" in played sound
  const backup = (t) => /failed twice|let me check/i.test(lines[t.line].text) && !/notes/i.test(t.text);
  // a Mac with an Intel processor writes this call down with the light speech model. From that text the summary model gives the same
  // answer on any computer: it tells about the backup, but doesn't always list it as a task. Either will do
  const light = readFileSync(path.join(dir, 'log.txt'), 'utf8').includes('speech model: X-ASR');
  if (packaged && light) check(/backup|database/i.test(summary) || tasks.some(backup), 'the summary has the backup, in the text or as a task');
  else if (packaged) check(tasks.some(backup), 'the summary has the task about the backup');
  else check(has('You', 'payment') && has('You', 'log'), 'the summary gives you your two tasks');
  check(has(packaged ? null : 'Priya Shah', 'notes'), 'and the release notes to the person who took them');
}
process.exit(failed ? 1 : 0);
