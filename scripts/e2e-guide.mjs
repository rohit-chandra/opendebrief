// The guided setup in the real app, without a download: the network and the models are stand-ins that this script holds back.
//   node scripts/e2e-guide.mjs        on a server: xvfb-run -a node scripts/e2e-guide.mjs
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import electron from 'electron';
import { _electron } from 'playwright-core';
import { goThrough } from './guide.mjs';

const root = path.resolve(import.meta.dirname, '..');
const work = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : mkdtempSync(path.join(tmpdir(), 'od-guide-'));
mkdirSync(work, { recursive: true });
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const inCall = path.join(work, 'in-a-call');
/** models: the app has them already. settings: from an earlier start */
async function open(name, { models = false, settings } = {}) {
  const dir = path.join(work, name);
  const data = path.join(dir, 'data');
  const store = path.join(dir, 'models');
  mkdirSync(data, { recursive: true });
  mkdirSync(store, { recursive: true });
  if (settings) writeFileSync(path.join(data, 'settings.json'), JSON.stringify(settings));
  // only looked at, never loaded
  if (models) {
    writeFileSync(path.join(store, 'silero_vad.onnx'), '');
    for (const m of ['nemotron-en', 'nemotron-3-diarization']) {
      mkdirSync(path.join(store, m), { recursive: true });
      writeFileSync(path.join(store, m, '.installed'), '');
    }
  }
  const env = { ...process.env, OPENDEBRIEF_DATA: data, OPENDEBRIEF_MODELS: store, OPENDEBRIEF_MEETINGS: path.join(dir, 'meetings'), OPENDEBRIEF_BIN: path.join(root, 'test/fake'), OPENDEBRIEF_NODE: process.execPath, OPENDEBRIEF_AGENTS: path.join(root, 'test/agents'), FAKE_CALL: path.join(root, 'test/call'), FAKE_MEETING: inCall, XDG_CONFIG_HOME: path.join(dir, 'config') };
  const app = await _electron.launch({ executablePath: electron, args: ['--no-sandbox', root], env });
  const page = await app.firstWindow();
  page.on('pageerror', (e) => check(false, `the window has an error: ${e.message}`));
  await page.waitForFunction(() => document.getElementById('main')?.textContent);
  return { app, page, saved: () => JSON.parse(readFileSync(path.join(data, 'settings.json'), 'utf8')) };
}
const view = (page) => page.evaluate(() => document.body.dataset.view);
const text = (page, what) => page.locator(what).innerText();

// a new installation, on a computer without a connection
{
  const { app, page, saved } = await open('new');
  await app.evaluate(({ net }) => {
    net.fetch = async () => {
      globalThis.asked = (globalThis.asked ?? 0) + 1;
      throw new Error('net::ERR_INTERNET_DISCONNECTED');
    };
  });
  check((await view(page)) === 'guide', 'a new installation opens with the guided setup');
  writeFileSync(inCall, '');
  const seen = [];
  await goThrough(page, {
    name: 'Sam Lee',
    tier: null,
    on: async (step) => {
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(work, `${step}.png`) });
      const open = await page.locator('#guide section:not([inert])').count();
      const near = await page.evaluate(() => [...document.querySelectorAll('#guide section')].filter((e) => e.getBoundingClientRect().left === 0 && e.offsetWidth).length);
      const inside = await page.evaluate(() => document.querySelector('.steer').getBoundingClientRect().bottom <= innerHeight);
      seen.push(open === 1 && near === 1 && inside);
      if (!seen.at(-1)) console.log(step, { open, near, inside });
      if (step === 'summaries') {
        check((await page.locator('#guide input[name="tier"]:checked').inputValue()) === 'opencode', 'the coding agent that was just chosen can write the summaries too, and is ticked');
      }
      if (step !== 'assistants') return;
      const next = page.locator('#guide .next');
      const shared = path.join(work, 'new', 'data', 'assistants.json');
      const order = await page.locator('#guide input[name="assistant"]').evaluateAll((all) => all.map((e) => e.value));
      check(order[0] === 'opencode' && order.includes('claude-code') && order.includes('codex'), `the assistants to choose from: ${order.join(', ')}`);
      check((await page.locator('#guide input[name="assistant"]:checked').inputValue()) === 'none' && !existsSync(shared), 'none is chosen beforehand, and nothing is shared');
      await page.locator('#guide input[name="assistant"][value="opencode"]').check();
      check((await next.innerText()) === 'Copy command' && !existsSync(shared), 'choosing one shares nothing yet');
      await next.click();
      await page.locator('#guide .said', { hasText: 'Paste it in a terminal' }).waitFor({ timeout: 5000 });
      check((await app.evaluate(({ clipboard }) => clipboard.readText())).startsWith('opencode mcp add opendebrief ') && existsSync(shared), 'the button copies the command for OpenCode and turns the reading on');
      check((await next.innerText()) === 'Continue', 'and then the setup goes on');
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(work, 'assistants-copied.png') });
    },
  });
  check(seen.length === 7 && seen.every(Boolean), 'each page shows one question, and its buttons are in the window');
  await page.locator('.how-far', { hasText: 'The download stopped' }).waitFor({ timeout: 10_000 });
  check((await text(page, '#error')).includes('Check your connection') && (await text(page, '#guide .next')) === 'Try again', 'without a connection it says so, and offers to try again');
  await page.screenshot({ path: path.join(work, 'failed.png') });
  const before = await app.evaluate(() => globalThis.asked);
  await page.locator('#guide .next').click();
  await page.waitForTimeout(500);
  check((await app.evaluate(() => globalThis.asked)) > before, 'Try again tries again');
  await page.locator('#guide .back').click();
  await page.locator('[data-step="itself"]:not([inert])').waitFor();
  check((await view(page)) === 'guide' && saved().name === 'Sam Lee' && saved().agent === 'opencode' && saved().setUp === false, 'the answers are kept, and the setup is not over');
  rmSync(inCall);
  await app.close();
}
// a small window, with the longest page
{
  const { app, page } = await open('small');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'OpenDebrief').setSize(480, 420));
  await page.locator('#guide .next').click();
  await page.locator('#guide .next').click();
  await page.locator('#guide .next').click();
  await page.locator('#guide .next').click();
  await page.waitForTimeout(800);
  const last = page.locator('#guide input[name="tier"][value="none"]');
  await last.scrollIntoViewIfNeeded();
  await last.check();
  const fits = await page.evaluate(() => {
    const steer = document.querySelector('.steer').getBoundingClientRect();
    const option = document.querySelector('#guide input[name="tier"][value="none"]').getBoundingClientRect();
    return steer.bottom <= innerHeight && option.bottom <= steer.top && document.documentElement.scrollWidth <= innerWidth;
  });
  await page.screenshot({ path: path.join(work, 'small.png') });
  check(fits, 'in the smallest window every choice can be reached');
  await app.close();
}
// somebody who has used the app before there was a guided setup
{
  const { app, page, saved } = await open('before', { models: true, settings: { name: 'Sam Lee', speech: 'best', language: 'en', auto: false } });
  check((await view(page)) === 'home' && saved().setUp === true, 'whoever has used the app before goes straight to the home page');
  check((await page.locator('#page button:visible').count()) === 1, 'the home page has one button');
  await page.screenshot({ path: path.join(work, 'home.png') });
  await page.locator('#prefs').click();
  check((await page.locator('#settings #name').inputValue()) === 'Sam Lee' && !(await page.locator('#settings #auto').isChecked()), 'the settings have the answers');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(work, 'settings.png') });
  await page.locator('#settings #name').fill('Sam B. Lee');
  await page.locator('#again').click();
  await page.locator('body[data-view="guide"]').waitFor();
  check((await text(page, '#guide .back')) === 'Close' && !(await page.locator('#settings').isVisible()), 'the setup can be opened again, and closed at once');
  await page.waitForTimeout(600);
  await goThrough(page, { tier: 'medium', on: async (step) => {
    if (step === 'summaries') await app.evaluate(({ net }) => void (net.fetch = () => new Promise(() => {})));
    if (step === 'itself') await page.locator('#auto').click();
  } });
  await page.locator('body[data-view="home"]').waitFor({ timeout: 5000 });
  check(saved().auto === true && saved().name === 'Sam B. Lee', 'with nothing to wait for, Finish leads to the home page');
  await page.waitForTimeout(600);
  check((await text(page, '#fetching')).startsWith('Downloading the medium model'), 'the summary model is fetched meanwhile, and the home page says so');
  // a call begins while the setup is open once more
  await page.locator('#prefs').click();
  await page.locator('#again').click();
  await page.locator('body[data-view="guide"]').waitFor();
  writeFileSync(inCall, '');
  await page.locator('body[data-view="live"]').waitFor({ timeout: 45_000 }).catch(() => {});
  check((await view(page)) === 'live', 'a call is still recorded while somebody looks at the setup again');
  rmSync(inCall);
  await app.evaluate(({ app: a }) => void setTimeout(() => a.exit(0), 100));
  await app.close().catch(() => {});
}
if (existsSync(inCall)) rmSync(inCall);
console.log(work);
process.exit(failed ? 1 : 0);
