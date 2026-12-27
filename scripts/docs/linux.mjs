// Films the packaged Linux app on a whole desktop for docs/media/linux.gif: its own recorder hears the made-up call from
// virtual speakers and a virtual microphone. Needs ffmpeg, the packages of scripts/linux-desktop.sh, and a speech model.
//   OPENDEBRIEF_MODELS=FOLDER scripts/linux-desktop.sh node scripts/docs/linux.mjs release/OpenDebrief-linux-x64/opendebrief
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '../..');
const work = mkdtempSync(path.join(tmpdir(), 'opendebrief-'));
writeFileSync(path.join(work, 'settings.json'), JSON.stringify({ name: 'Sam Lee', bar: null }));

const env = { ...process.env, OPENDEBRIEF_DATA: work, OPENDEBRIEF_MEETINGS: path.join(work, 'meetings') };
const app = await _electron.launch({ executablePath: path.resolve(process.argv[2]), args: ['--no-sandbox'], env });
const page = await app.firstWindow();
const main = page.locator('#main');
const reaches = (phase) => page.locator(`body[data-phase="${phase}"]`).waitFor({ timeout: 90_000 });
await reaches('idle');
// the test desktop has no wallpaper
await app.evaluate(async ({ BrowserWindow }) => {
  const [win] = BrowserWindow.getAllWindows();
  const wallpaper = new BrowserWindow({ x: 0, y: 0, width: 1440, height: 900, frame: false, type: 'desktop', title: 'docs' });
  await wallpaper.loadURL(`data:text/html,${encodeURIComponent('<body style="margin:0;height:100vh;background:linear-gradient(160deg,#5b6fb0,#2a3563)">')}`);
  win.setBounds({ x: 180, y: 50, width: 1080, height: 740 });
  win.moveTop();
  win.focus();
});
await main.click();
await reaches('recording');
for (const [track, sink] of [['them', 'speakers'], ['me', 'micfeed']]) spawn('paplay', ['--latency-msec=50', `--device=${sink}`, path.join(root, 'test/call', `${track}.wav`)], { stdio: 'ignore' });
await page.waitForTimeout(3000);
const film = path.join(work, 'film.mkv');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', '12', '-video_size', '1440x900', '-i', process.env.DISPLAY, '-t', '11', '-c:v', 'ffv1', film]);
await main.click();
await reaches('idle');
await app.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', film, '-filter_complex', 'fps=10,scale=760:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', path.join(root, 'docs/media/linux.gif')]);
rmSync(work, { recursive: true, force: true });
