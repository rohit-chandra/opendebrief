// Opens two saved meetings in the real app: one that never got a summary must get one by itself, and one with a summary from before
// there were key highlights must show it as bullet points. About a minute.
//   OPENDEBRIEF_MODELS=FOLDER npm run e2e:summary      a folder that has a summary model. On a server: xvfb-run -a in front
//   node scripts/e2e-summary.mjs APP                   the packaged app
// E2E_OUT: where the pictures go.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
const packaged = process.argv[2] && path.resolve(process.argv[2]);
const work = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : mkdtempSync(path.join(tmpdir(), 'od-summary-'));
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};

const said = JSON.parse(readFileSync(path.join(root, 'test/call/truth.json'), 'utf8'));
const lines = said.map((l) => ({ track: l.track, startMs: l.start, endMs: l.end, speaker: l.track === 'me' ? null : l.name, text: l.text }));
const meeting = (day, title) => {
  const dir = path.join(work, 'meetings', `2026-12-${day} 09.30.00`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'transcript.json'), JSON.stringify({ callTitle: title, startedAt: new Date(2026, 11, day, 9, 30).toISOString(), lines }));
  return dir;
};
const never = meeting(22, 'Release');
const older = meeting(21, 'Planning');
writeFileSync(path.join(older, 'minutes.json'), JSON.stringify({ title: 'Planning', summary: 'The login page is finished. The payment form fails on older phones.', decisions: [], tasks: [] }));
mkdirSync(path.join(work, 'data'), { recursive: true });
writeFileSync(path.join(work, 'data/settings.json'), JSON.stringify({ name: 'Sam Lee', auto: false, setUp: true }));
const env = { ...process.env, OPENDEBRIEF_DATA: path.join(work, 'data'), OPENDEBRIEF_MEETINGS: path.join(work, 'meetings') };
if (!packaged) Object.assign(env, { OPENDEBRIEF_BIN: path.join(root, 'test/fake'), OPENDEBRIEF_NODE: process.execPath });

const app = await _electron.launch({ executablePath: packaged ?? (await import('electron')).default, args: packaged ? (process.env.E2E_ARGS?.split(' ') ?? []) : ['--no-sandbox', root], env });
const page = await app.firstWindow();
page.setDefaultTimeout(15_000);
page.on('pageerror', (e) => check(false, `the window has an error: ${e.message}`));
const shot = (name) => page.waitForTimeout(500).then(() => page.screenshot({ path: path.join(work, `${name}.png`) }));
const open = async (n) => {
  await page.locator('#history').click();
  await page.locator('#past .meeting').nth(n).click();
};
const points = page.locator('#summary .gist li');

await open(1);
await points.first().waitFor();
check(JSON.stringify(await points.allInnerTexts()) === JSON.stringify(['The login page is finished.', 'The payment form fails on older phones.']), 'an older summary is shown as bullet points');
await shot('older');

await open(0);
await page.locator('#summary').getByText('Writing the summary').waitFor();
check(!existsSync(path.join(never, 'minutes.json')), 'a meeting without a summary gets one by itself when it is opened');
await shot('writing');
await points.first().waitFor({ timeout: 300_000 });
await shot('written');
console.log((await page.locator('#summary').innerText()).trim());
const m = JSON.parse(readFileSync(path.join(never, 'minutes.json'), 'utf8'));
check((await points.count()) === m.highlights.length && m.highlights.length >= 3, `it has ${m.highlights.length} key highlights`);
check(m.highlights.some((h) => /payment form/i.test(h.text)) && m.highlights.some((h) => /backup|database/i.test(h.text)), 'from its beginning and its end');
check(m.tasks.length > 0 && (await page.locator('#summary .person').count()) > 0, 'and there are tasks');
const [first, second] = await Promise.all(['.highlights', '.todo'].map((c) => page.locator(`#summary ${c}`).boundingBox()));
check(second.x > first.x + first.width && second.y === first.y, 'the highlights and the tasks are side by side');
const at = points.locator('.at').last();
await at.click();
check(await page.locator('#lines li.found').waitFor().then(() => true, () => false), 'the time beside a point opens the transcript there');
// beside the open transcript there is room for one column only
const [left, right] = await Promise.all(['.highlights', '.todo'].map((c) => page.locator(`#summary ${c}`).boundingBox()));
check(left.width > 200 && Math.abs(left.width - right.width) < 2 && right.y >= left.y + left.height, 'beside the transcript, the tasks are below the highlights');
await shot('found');
await app.close();
process.exit(failed ? 1 : 0);
