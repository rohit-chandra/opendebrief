// Runs the real app on a made-up call (test/call) and checks the transcript.
//   node scripts/e2e.mjs            fake recorder and call window, any system. Set OPENDEBRIEF_MODELS to skip the model download
//   node scripts/e2e.mjs APP.exe    the packaged Windows app with its own recorder: the call is played on the sound card,
//                                   and the model is downloaded with the app's own button
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
const packaged = process.argv[2] && path.resolve(process.argv[2]);
const work = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : mkdtempSync(path.join(tmpdir(), 'od-e2e-'));
mkdirSync(work, { recursive: true });
// the packaged run gets a place it can't write to (inside a file), so it must save in the next one and say so
const blocked = path.join(work, 'not-a-folder');
const meetings = path.join(work, packaged ? 'data/meetings' : 'meetings');
const call = path.join(root, 'test/call');
const truth = JSON.parse(readFileSync(path.join(call, 'truth.json'), 'utf8'));
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};

const env = { ...process.env, OPENDEBRIEF_DATA: path.join(work, 'data'), OPENDEBRIEF_MEETINGS: packaged ? path.join(blocked, 'meetings') : meetings };
if (packaged) writeFileSync(blocked, '');
if (!packaged) env.OPENDEBRIEF_BIN = path.join(root, 'test/fake');
const app = await _electron.launch({ executablePath: packaged ?? (await import('electron')).default, args: packaged ? [] : ['--no-sandbox', root], env });
const page = await app.firstWindow();
page.on('console', (m) => console.log('window:', m.text()));
const main = page.locator('#main');
const says = (text, timeout) => main.filter({ hasText: text }).waitFor({ timeout });
await page.waitForFunction(() => document.getElementById('main').textContent);
if ((await main.textContent()).startsWith('Download')) {
  const t0 = Date.now();
  await main.click();
  await says('Start listening', 540_000).catch(async (e) => {
    console.log('window says:', await page.locator('body').innerText());
    throw e;
  });
  console.log(`model installed in ${Math.round((Date.now() - t0) / 1000)} s`);
}
const t1 = Date.now();
await main.click();
await says('Stop', 90_000).catch(async (e) => {
  console.log('window says:', await page.locator('body').innerText());
  throw e;
});
console.log(`model loaded in ${Date.now() - t1} ms`);
if (packaged) spawn('powershell', ['-NoProfile', '-Command', `(New-Object Media.SoundPlayer '${path.join(call, 'them.wav')}').PlaySync()`], { stdio: 'ignore' });
await page.waitForTimeout(14_000);
await page.screenshot({ path: path.join(work, 'recording.png') });
await page.waitForTimeout(truth.at(-1).end - 14_000 + (packaged ? 6000 : 2500));
const warnings = await page.locator('#warnings').innerText();
const t2 = Date.now();
await main.click();
await says('Start listening', 150_000);
console.log(`finished ${Date.now() - t2} ms after Stop`);
await page.screenshot({ path: path.join(work, 'done.png') });
await app.close();

const dir = path.join(meetings, readdirSync(meetings)[0]);
const { lines } = JSON.parse(readFileSync(path.join(dir, 'transcript.json'), 'utf8'));
console.log(readFileSync(path.join(dir, 'transcript.md'), 'utf8'));
console.log(readFileSync(path.join(dir, 'log.txt'), 'utf8'));
console.log(work, readdirSync(dir).join(' '));

const words = (s) => s.toLowerCase().replace(/[^a-z' ]/g, '').split(/\s+/).filter(Boolean);
const share = (want, got) => want.filter((w) => got.includes(w)).length / want.length;
const them = words(lines.filter((l) => l.track === 'them').map((l) => l.text).join(' '));
check(share(truth.filter((l) => l.track === 'them').flatMap((l) => words(l.text)), them) > 0.85, 'the other side was written down');
if (!packaged) {
  const said = lines.map((l) => (l.track === 'me' ? 'Sam Lee' : l.speaker));
  check(JSON.stringify(said) === JSON.stringify(truth.map((l) => l.name)), `every line has the right speaker: ${said.join(', ')}`);
} else {
  const files = readdirSync(dir);
  check(files.includes('them.ogg') && files.includes('me.ogg'), 'both sound tracks were saved');
  check(warnings.includes('is saved in'), `the window says where the meeting went: ${warnings.trim()}`);
}
process.exit(failed ? 1 : 0);
