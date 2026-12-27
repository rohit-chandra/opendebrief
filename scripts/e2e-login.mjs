// Opens the real app the way a computer does after logging in, and checks that it stays out of the way, notices a call and records it.
//   OPENDEBRIEF_MODELS=FOLDER node scripts/e2e-login.mjs        a folder that has the models: without them the app asks for them first
//   OPENDEBRIEF_MODELS=FOLDER node scripts/e2e-login.mjs APP    the packaged app. On Windows E2E_CHROME makes the call
// It turns the switch on and off in the system it runs on: on Linux in a folder of its own, on Windows and a Mac for real.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron, chromium } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
const packaged = process.argv[2] && path.resolve(process.argv[2]);
const os = process.platform;
const work = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : mkdtempSync(path.join(tmpdir(), 'od-login-'));
const data = path.join(work, 'data');
mkdirSync(data, { recursive: true });
writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ speech: process.env.E2E_SPEECH, asked: true }));
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await fn()) return true;
  return false;
};

const inCall = path.join(work, 'in-a-call');
const env = { ...process.env, OPENDEBRIEF_MODELS: path.resolve(process.env.OPENDEBRIEF_MODELS), OPENDEBRIEF_DATA: data, OPENDEBRIEF_MEETINGS: path.join(work, 'meetings'), XDG_CONFIG_HOME: path.join(work, 'config') };
// the stand-ins are scripts, which Windows can't start by themselves
const faked = os !== 'win32';
if (faked) Object.assign(env, { OPENDEBRIEF_BIN: path.join(root, 'test/fake'), FAKE_CALL: path.join(root, 'test/call'), FAKE_MEETING: inCall, OPENDEBRIEF_NODE: process.execPath });
const program = packaged ?? (await import('electron')).default;
const extra = packaged ? (process.env.E2E_ARGS?.split(' ') ?? []) : ['--no-sandbox'];
const byHand = [...extra, ...(packaged ? [] : [root])];

async function open(args) {
  const app = await _electron.launch({ executablePath: program, args, env });
  const page = await app.firstWindow();
  await page.waitForFunction(() => document.getElementById('main')?.textContent);
  return { app, page, auto: page.locator('#login') };
}
/** the switch is in the settings */
const settings = () => page.locator('#prefs').click();
const windowOf = (app) =>
  app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() !== 'OpenDebrief recorder');
    return { seen: w.isVisible() && !w.isMinimized(), focused: w.isFocused(), kept: w.isMinimized() };
  });

// what the system has on its list
const file = path.join(work, 'config/autostart/opendebrief.desktop');
const RUN = ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'OpenDebrief'];
const APPROVED = ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', '/v', 'OpenDebrief'];
const reg = (...args) => execFileSync('reg', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
async function listed(app) {
  if (os === 'darwin') return app.evaluate(({ app: a }) => a.getLoginItemSettings().status === 'enabled');
  if (os === 'linux') return existsSync(file) ? /^Exec=(.*)$/m.exec(readFileSync(file, 'utf8'))[1] : null;
  try {
    return /REG_SZ\s+(.*?)\s*$/m.exec(reg('query', ...RUN))[1];
  } catch {
    return null;
  }
}
const command = (line) => [...line.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);

let { app, page, auto } = await open(byHand);
check((await windowOf(app)).seen && !(await auto.isChecked()) && !(await listed(app)), 'opened by hand, it shows its window. It does not open with the computer until the user wants that');
await page.waitForTimeout(800);
await settings();
await page.screenshot({ path: path.join(work, 'off.png') });
await auto.click();
const on = await until(async () => (await listed(app)) && (await auto.isChecked()), 10_000);
const entry = await listed(app);
check(on, `the switch puts it on the system's list: ${entry} ${await page.locator('#error').innerText()}`);
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(work, 'on.png') });
await app.close();

// now as the system does it. A Mac starts the app without a command, which no test can do
const [exe, ...args] = os === 'darwin' ? [program, '--at-login'] : command(entry);
check(path.relative(exe, program) === '' && args.includes('--at-login'), 'the list has this very app');
({ app, page, auto } = await open([...extra, ...args]));
await wait(1500);
const quiet = await windowOf(app);
check(!quiet.seen && !quiet.focused && (quiet.kept || os === 'darwin') && (await auto.isChecked()), 'opened by the system, its window is minimised, or in the Dock');

// a call comes, with nobody at the window
let browser;
if (faked) writeFileSync(inCall, '');
else {
  browser = await chromium.launch({ executablePath: process.env.E2E_CHROME, headless: false, args: ['--use-fake-ui-for-media-stream'] });
  const call = await browser.newPage();
  await call.goto(pathToFileURL(path.join(root, 'scripts/call.html')).href);
  // the page before joining opens the microphone
  await call.evaluate(() => meet('before'));
  await call.evaluate(() => meet('call'));
}
check(await until(async () => (await page.evaluate(() => document.body.dataset.phase)) === 'recording', 45_000), 'a call is recorded, though nobody opened the app');
const recorder = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.getTitle() === 'OpenDebrief recorder' && w.isVisible()));
check((await until(recorder)) && !(await windowOf(app)).seen, 'only the floating recorder shows');
await wait(3000);

// a desktop that brings back what was open can start it twice
const again = (more) => spawn(exe, [...extra, ...more], { env, stdio: 'ignore' });
if (os !== 'darwin') {
  again(args);
  await wait(3000);
  check(!(await windowOf(app)).seen, 'started twice by the system, it still stays out of the way');
  again(args.filter((a) => a !== '--at-login'));
  check(await until(async () => (await windowOf(app)).seen), 'opened by hand, it shows its window');
}
if (faked) rmSync(inCall);
await browser?.close();
check(await until(async () => (await page.evaluate(() => document.body.dataset.phase)) === 'idle', 90_000), 'and the recording ends with the call');
check(readdirSync(path.join(work, 'meetings')).length === 1, 'it is saved');

// the finished meeting is in the window now, and the switches are on the first page. On a Mac a click in the Dock brings the window
if (os === 'darwin') {
  await app.evaluate(({ app: a }) => void a.emit('activate'));
  check(await until(async () => (await windowOf(app)).seen), 'a click in the Dock shows its window');
}
await page.evaluate(() => window.opendebrief.call('home'));
await settings();
await auto.waitFor({ timeout: 10_000 });

// turned off in the system's own settings, and moved to another folder: it follows the move, and stays off
const off = () => {
  if (os === 'linux') writeFileSync(file, readFileSync(file, 'utf8').replace('enabled=true', 'enabled=false'));
  if (os === 'win32') reg('add', ...APPROVED, '/t', 'REG_BINARY', '/d', '030000000000000000000000', '/f');
};
if (os !== 'darwin') {
  await app.close();
  off();
  if (os === 'linux') writeFileSync(file, readFileSync(file, 'utf8').replace(/^Exec=.*$/m, 'Exec="/old/opendebrief"'));
  else reg('add', ...RUN, '/t', 'REG_SZ', '/d', '"C:\\old\\OpenDebrief.exe" --at-login', '/f');
  ({ app, page, auto } = await open(byHand));
  // from the source code there is no place to follow
  if (packaged) check(await until(async () => (await listed(app)) === entry), 'opened from another folder, that one is on the list');
  await settings();
  await wait(500);
  check(!(await auto.isChecked()), "turned off in the system's settings, the switch is off too");
  await auto.click();
  check(await until(async () => (await listed(app)) === entry && (await auto.isChecked())), 'and it can be turned on again');
}
await page.bringToFront();
await auto.click();
check(await until(async () => !(await listed(app)) && !(await auto.isChecked())), 'turned off, it is off the list');
await app.close();
console.log(work);
process.exit(failed ? 1 : 0);
