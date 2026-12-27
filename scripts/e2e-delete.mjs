// Runs the real app on saved meetings and deletes one, into this computer's real trash. No models needed, about 15 seconds.
//   npm run e2e:delete                 on a server: xvfb-run -a npm run e2e:delete
//   node scripts/e2e-delete.mjs APP    the packaged app
// E2E_OUT: where the pictures go.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
const packaged = process.argv[2] && path.resolve(process.argv[2]);
const work = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : mkdtempSync(path.join(tmpdir(), 'od-delete-'));
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};

// a minute of a quiet tone, so that a line can be playing while its meeting is deleted
const RATE = 16000;
const wav = Buffer.alloc(44 + 60 * RATE * 2);
wav.write('RIFF', 0);
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(RATE, 24);
wav.writeUInt32LE(RATE * 2, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(wav.length - 44, 40);
for (let i = 0; i < 60 * RATE; i++) wav.writeInt16LE(Math.round(600 * Math.sin(i / 8)), 44 + i * 2);

const meetings = path.join(work, 'meetings');
function save(day, callTitle, said, summary) {
  const dir = path.join(meetings, `2026-12-${day} 09.30.00`);
  mkdirSync(dir, { recursive: true });
  const lines = said.map(([speaker, text], i) => ({ track: speaker ? 'them' : 'me', startMs: i * 20_000 + 500, endMs: i * 20_000 + 19_000, speaker, text }));
  writeFileSync(path.join(dir, 'transcript.json'), JSON.stringify({ callTitle, startedAt: new Date(2026, 11, day, 9, 30).toISOString(), lines }));
  if (summary) writeFileSync(path.join(dir, 'minutes.json'), JSON.stringify({ title: callTitle, summary, decisions: [], tasks: [] }));
  for (const track of ['me', 'them']) writeFileSync(path.join(dir, `${track}.wav`), wav);
  return dir;
}
const talk = [['Priya Shah', 'The budget for the zeppelin is agreed.'], [null, 'Then I will order it.']];
const gone = save(22, 'Release', talk, 'The team agreed on the budget.');
const kept = save(21, 'Hiring', [['Ana Ruiz', 'Two people are left for the role.'], [null, 'Let us meet both.']], 'Two people are left.');
const untitled = save(20, null, talk);
mkdirSync(path.join(work, 'data'), { recursive: true });
const settings = path.join(work, 'data/settings.json');
// one of them still waits for its summary
writeFileSync(settings, JSON.stringify({ name: 'Sam Lee', auto: false, setUp: true, waiting: [untitled] }));
const env = { ...process.env, OPENDEBRIEF_DATA: path.join(work, 'data'), OPENDEBRIEF_MEETINGS: meetings };
if (!packaged) env.OPENDEBRIEF_BIN = path.join(root, 'test/fake');
const linux = process.platform === 'linux';
// Linux keeps the trash here
if (linux) env.XDG_DATA_HOME = path.join(work, 'share');

const app = await _electron.launch({ executablePath: packaged ?? (await import('electron')).default, args: packaged ? (process.env.E2E_ARGS?.split(' ') ?? []) : ['--no-sandbox', root], env });
const page = await app.firstWindow();
page.setDefaultTimeout(15_000);
page.on('pageerror', (e) => check(false, `the window has an error: ${e.message}`));
const shot = (name) => page.waitForTimeout(500).then(() => page.screenshot({ path: path.join(work, `${name}.png`) }));
const box = page.locator('#remove');
const rows = page.locator('#past .meeting');
const view = (name) => page.locator(`body[data-view="${name}"]`).waitFor();
async function open(row) {
  await page.locator('#history').click();
  await view('past');
  await row.click();
  await view('done');
}
async function ask() {
  await page.locator('#menu').click();
  await page.locator('#delete').click();
  await box.waitFor();
}
const press = () => box.getByRole('button', { name: 'Delete', exact: true }).click();

await open(rows.filter({ hasText: 'Release' }));
await page.locator('#menu').click();
await page.locator('#delete').waitFor();
await shot('menu');
await page.keyboard.press('Escape');
await ask();
check(/^“Release” goes to the (Recycle Bin|Trash|trash) with its sound/.test(await box.locator('#remove-what').innerText()), 'it says which meeting, and where it goes');
await shot('ask');
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
check((await box.isVisible()) && existsSync(gone), 'Enter alone deletes nothing');
await page.keyboard.press('Escape');
await box.waitFor({ state: 'hidden' });
await ask();
await box.locator('.close').click();
await box.waitFor({ state: 'hidden' });
check(existsSync(path.join(gone, 'transcript.json')) && (await page.locator('#title').innerText()) === 'Release', 'closing the question deletes nothing');

// a disk without a trash, or a file that another app holds
await app.evaluate(({ shell }) => {
  globalThis.trash = shell.trashItem;
  shell.trashItem = async () => {
    throw new Error('no trash here');
  };
});
await ask();
await press();
await box.getByText('nothing was deleted').waitFor();
await shot('failed');
check(existsSync(path.join(gone, 'transcript.json')) && existsSync(path.join(gone, 'me.wav')), 'without a trash, nothing is deleted, and it says so');
await page.keyboard.press('Escape');
await app.evaluate(({ shell }) => void (shell.trashItem = globalThis.trash));

// the window can't have a meeting deleted that it doesn't show
const other = await page.evaluate((dir) => window.opendebrief.removeMeeting(dir), kept);
check(!!other && existsSync(kept), 'only the open meeting can be deleted');

// while one of its lines plays
await page.locator('#show-lines').click();
await page.locator('#lines li').first().locator('.play').click();
await page.locator('#lines .playing').waitFor();
await page.waitForTimeout(700);
await ask();
await press();
await view('past');
await page.locator('#changed', { hasText: '“Release” is in the' }).waitFor();
await shot('gone');
check(!existsSync(gone), 'the folder is gone, also while a line was playing');
check((await rows.count()) === 2 && !(await page.locator('#near').innerText()).includes('Release'), 'it has left the list and the sidebar');
await page.locator('#look').fill('zeppelin');
await page.locator('#found .which').first().waitFor();
check((await page.locator('#found .which').count()) === 1, 'the search no longer finds it');
await page.locator('#look').fill('');
await page.locator('#changed').waitFor({ state: 'hidden' });

if (linux) {
  const files = path.join(work, 'share/Trash/files');
  const there = existsSync(files) ? readdirSync(files) : [];
  check(there.length === 1 && readdirSync(path.join(files, there[0])).length === 4, 'all of its files are in the trash');
  if (there.length) {
    renameSync(path.join(files, there[0]), gone);
    await page.locator('#go-home').click();
    await view('home');
    await page.locator('#history').click();
    await rows.filter({ hasText: 'Release' }).waitFor();
    check(true, 'put back from the trash, it is in the list again');
  }
}

// one without a title, which waits for its summary
await open(rows.last());
await ask();
check(/^“.*9:30/.test(await box.locator('#remove-what').innerText()), 'a meeting without a title goes by its time');
await page.setViewportSize({ width: 480, height: 420 }).catch(() => {});
await shot('small');
await press();
await view('past');
await page.waitForTimeout(300);
check(!existsSync(untitled) && existsSync(kept), 'it is deleted, and the others are still there');
check(!JSON.parse(readFileSync(settings, 'utf8')).waiting.length, 'no summary is waited for any more');
await app.close();
console.log(work);
process.exit(failed ? 1 : 0);
