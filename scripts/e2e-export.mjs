// Exports made-up meetings from the real app to Word and PDF, and looks into the files. No models needed, about 20 seconds.
//   npm run e2e:export                  on a server: xvfb-run -a npm run e2e:export
//   node scripts/e2e-export.mjs APP     the packaged app
// E2E_OUT: where the pictures and the files go.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
const packaged = process.argv[2] && path.resolve(process.argv[2]);
const work = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : mkdtempSync(path.join(tmpdir(), 'od-export-'));
const files = path.join(work, 'files');
mkdirSync(files, { recursive: true });
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};

function meeting(day, callTitle, said, minutes) {
  const dir = path.join(work, 'meetings', `2026-12-${day} 09.30.00`);
  mkdirSync(dir, { recursive: true });
  const lines = said.map(([speaker, text], i) => ({ track: speaker ? 'them' : 'me', startMs: i * 9000 + 2000, endMs: i * 9000 + 8000, speaker, text }));
  writeFileSync(path.join(dir, 'transcript.json'), JSON.stringify({ callTitle, startedAt: new Date(2026, 11, day, 9, 30).toISOString(), lines }));
  if (minutes) writeFileSync(path.join(dir, 'minutes.json'), JSON.stringify(minutes));
  return dir;
}
const task = (text, owner, due, line) => ({ text, owner, due, line });
const planning = meeting(22, 'Release: planning / Q1', [['Priya Shah', 'I will write the release notes by Friday.'], [null, 'Okay, I will fix the payment form tomorrow.'], ['Tom Berg', 'Somebody should call the bank about the new account.'], ['Tom Berg', 'And we agreed: the release is on Monday <if> the tests pass & nobody objects.'], [null, 'Good.']], {
  title: 'Release', summary: 'You and Priya Shah went through what is left before the release. The notes and the payment form have an owner, and the bank still needs a call.',
  decisions: [{ text: 'The release is on Monday if the tests pass.', line: 3 }], tasks: [task('Write the release notes', 'Priya Shah', 'by Friday', 0), task('Fix the payment form', 'You', 'tomorrow', 1), task('Call the bank about the new account', null, null, 2)],
});
const world = [['Yuki Tanaka', '来週の月曜日にリリースします。'], ['ليلى حداد', 'سأرسل التقرير غدا.'], ['נועה לוי', 'אני אבדוק את זה מחר.'], ['Анна', 'Я проверю журналы.'], ['अनिल', 'मैं कल रिपोर्ट भेजूँगा।'], ['Łukasz', 'Zażółć gęślą jaźń. 🎉']];
meeting(21, 'Languages', world, null);
// three hours, with a line every 9 seconds
const people = ['Priya Shah', null, 'Tom Berg', 'Maria Lopez', 'Ken Ito', 'Ana Ruiz'];
meeting(20, 'A long one', Array.from({ length: 1200 }, (_, i) => [people[(i * 7) % 6], `Line ${i + 1}. This is what somebody says in a call that goes on for three hours, and it is long enough for two lines on the page, as most are.`]), null);
// summary styles: a heading for each kind of thing, and a standup person by person
const said = (text, line) => ({ text, line });
const styled = (day, title, style, notes, tasks) => meeting(day, title, [['Priya Shah', 'We finished the import, and the price still worries us.'], [null, 'I will send the offer today.'], ['Tom Berg', 'I still wait for the test server.']], { title, summary: 'A short call about where everybody is.', style, notes: { [style]: notes }, decisions: [], tasks });
styled(19, 'Client call', 'client', [[said('Priya wants the import to run every night.', 0)], [said('The price still worries them.', 0)], []], [task('Send the offer', 'You', 'today', 1)]);
styled(18, 'Standup', 'standup', [[said('Priya finished the import.', 0)], [said('Tom waits for the test server.', 2)]], [task('Send the offer', 'You', 'today', 1), task('Set up the test server', 'Tom Berg', null, 2)]);

mkdirSync(path.join(work, 'data'), { recursive: true });
writeFileSync(path.join(work, 'data/settings.json'), JSON.stringify({ setUp: true }));
const env = { ...process.env, OPENDEBRIEF_DATA: path.join(work, 'data'), OPENDEBRIEF_MEETINGS: path.join(work, 'meetings') };
if (!packaged) env.OPENDEBRIEF_BIN = path.join(root, 'test/fake');
const app = await _electron.launch({ executablePath: packaged ?? (await import('electron')).default, args: packaged ? (process.env.E2E_ARGS?.split(' ') ?? []) : ['--no-sandbox', root], env });
const page = await app.firstWindow();
page.setDefaultTimeout(30_000);
page.on('console', (m) => console.log('window:', m.text()));
page.on('pageerror', (e) => check(false, `the window has an error: ${e.message}`));
// the system's own window can't be pressed from here, so its answer is given
await app.evaluate(({ dialog, shell }) => {
  dialog.showSaveDialog = async (_win, o) => {
    globalThis.asked = o;
    return globalThis.answer ? { canceled: false, filePath: globalThis.answer } : { canceled: true, filePath: '' };
  };
  shell.openPath = async (p) => ((globalThis.opened = p), '');
  shell.showItemInFolder = (p) => void (globalThis.shown = p);
});
const answer = (file) => app.evaluate((_e, f) => void (globalThis.answer = f), file);
const box = page.locator('#export');
const shot = (name) => page.waitForTimeout(700).then(() => page.screenshot({ path: path.join(work, `${name}.png`) }));
const open = async (n) => {
  await page.locator('#past .meeting').nth(n).click();
  await page.locator('#sharing').click();
  await page.locator('#share-file').click();
  await box.waitFor();
};
const back = async () => {
  await page.keyboard.press('Escape');
  await box.waitFor({ state: 'hidden' });
  await page.locator('#history').click();
};
async function save(format, name) {
  const file = path.join(files, name);
  await answer(file);
  const from = Date.now();
  await box.locator(`[data-format="${format}"]`).click();
  await box.locator('.saved p, .problem:visible').first().waitFor({ timeout: 90_000 });
  const bytes = existsSync(file) ? readFileSync(file) : Buffer.alloc(0);
  const good = format === 'pdf' ? bytes.subarray(0, 5).toString() === '%PDF-' && bytes.subarray(-8).toString().includes('%%EOF') : bytes.subarray(0, 4).toString('latin1') === 'PK\x03\x04';
  check(good, `${name}: ${Math.round(bytes.length / 1000)} kB in ${Date.now() - from} ms`);
  return bytes;
}
const pages = (pdf) => (pdf.toString('latin1').match(/\/Type \/Page\b(?!s)/g) ?? []).length;

await page.locator('#history').click();
await open(0);
const on = (value) => box.locator(`[name="parts"][value="${value}"]`);
check(await on('summary').isChecked(), 'a meeting with a summary starts with the summary only');
check((await box.locator('.paper').innerText()).includes('Fix the payment form'), 'the page shows the tasks');
await shot('window');
await box.locator('[name="me"]').fill('Sam Lee');
check((await box.locator('.paper .person h3 bdi').first().innerText()) === 'Sam Lee', 'the name typed takes the place of "You"');
await answer(null);
await box.locator('[data-format="pdf"]').click();
await page.waitForFunction(() => !document.querySelector('#export .busy'));
const asked = await app.evaluate(() => globalThis.asked.defaultPath);
check(asked === path.join(planning, 'Release planning Q1 2026-12-22.pdf'), `the file gets a name that every system takes: ${path.basename(asked)}`);
check((await box.locator('.saved').innerText()) === '' && !(await box.locator('.problem').isVisible()), 'changing your mind says nothing');
const short = pages(await save('pdf', 'summary.pdf'));
await shot('saved');
await box.getByRole('button', { name: 'Open', exact: true }).click();
await box.getByRole('button', { name: 'Show in folder' }).click();
const went = await app.evaluate(() => [globalThis.opened, globalThis.shown]);
check(went.every((p) => p === path.join(files, 'summary.pdf')), 'the saved file and its folder can be opened');
await save('docx', 'summary.docx');
await on('both').check();
await shot('transcript');
await save('pdf', 'everything.pdf');
await save('docx', 'everything.docx');
await on('transcript').check();
check(!(await box.locator('.paper').innerText()).includes('Decisions') && (await box.locator('.paper .turn').count()) === 4, 'the transcript alone has no summary');
await on('summary').check();
await answer(path.join(files, 'not-there', 'x.pdf'));
await box.locator('[data-format="pdf"]').click();
await box.locator('.problem').waitFor();
check(/could not be saved/.test(await box.locator('.problem').innerText()), 'a file that can’t be written says so');
await back();
await open(1);
check((await on('summary').isDisabled()) && (await on('both').isDisabled()) && (await on('transcript').isChecked()), 'without a summary, the transcript is chosen');
await shot('languages');
await save('pdf', 'languages.pdf');
await save('docx', 'languages.docx');
await back();
await open(2);
check((await box.locator('.paper .turn').count()) < 100 && (await box.locator('.beyond').isVisible()), 'a long transcript is shown in part, and it says so');
const long = pages(await save('pdf', 'long.pdf'));
check(short === 1 && long > 30, `one page for a short summary, ${long} for three hours of talk`);
await save('docx', 'long.docx');
await back();
await open(3);
let shown = await box.locator('.paper').innerText();
check(shown.includes('What they want') && shown.includes('Concerns') && !shown.includes('Open questions'), 'a client call has its headings, without the empty ones');
await shot('client');
await save('pdf', 'client.pdf');
await save('docx', 'client.docx');
await back();
await open(4);
shown = await box.locator('.paper').innerText();
check(shown.includes('Person by person') && /Done\s+Priya finished/.test(shown) && /Stuck\s+Tom waits/.test(shown), 'a standup goes person by person');
await shot('standup');
await save('pdf', 'standup.pdf');
await save('docx', 'standup.docx');
check(app.windows().length === 1, 'the page out of sight is gone');
await app.close();
console.log(work);
process.exit(failed ? 1 : 0);
