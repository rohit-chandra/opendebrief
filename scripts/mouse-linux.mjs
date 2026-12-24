// The same as mouse.ps1, on an X11 screen: real mouse clicks over a window of another app (xev), and how many of them it
// got from each step, as JSON. Needs xdotool, xev and ImageMagick's import.
//   node mouse-linux.mjs -Steps 'tap:10,20 rest:10,20 drag:10,20,30,40' [-Shot picture.png]
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as pause } from 'node:timers/promises';

const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const shot = process.argv.includes('-Shot') && arg('-Shot');
const x = (...args) => execFileSync('xdotool', args.map(String), { encoding: 'utf8' }).trim();
const [width, height] = x('getdisplaygeometry').split(' ');
const other = spawn('xev', ['-name', 'Another app', '-geometry', `${width}x${height}+0+0`, '-event', 'button'], { stdio: ['ignore', 'pipe', 'ignore'] });
let clicks = 0;
other.stdout.on('data', (d) => (clicks += (String(d).match(/^ButtonPress/gm) ?? []).length));
await pause(700);
x('mousemove', 200, 200);
x('windowactivate', '--sync', x('search', '--name', '^Another app$').split('\n')[0]);
await pause(700);
const got = [];
for (const step of arg('-Steps').split(' ')) {
  clicks = 0;
  const [kind, at] = step.split(':');
  const n = at.split(',').map(Number);
  x('mousemove', n[0], n[1]);
  if (kind === 'tap') {
    x('click', 1);
    // away at once: on a slow machine the pointer would stay on the dots long enough to open them
    x('mousemove', 200, 200);
    await pause(150);
  } else if (kind === 'rest') await pause(900);
  else if (kind === 'drag') {
    await pause(900);
    x('mousedown', 1);
    await pause(150);
    for (let i = 1; i <= 10; i++) {
      x('mousemove', Math.round(n[0] + ((n[2] - n[0]) * i) / 10), Math.round(n[1] + ((n[3] - n[1]) * i) / 10));
      await pause(30);
    }
    await pause(100);
    x('mouseup', 1);
    await pause(300);
  }
  await pause(50);
  got.push(clicks);
  if (shot && kind === 'rest') execFileSync('import', ['-window', 'root', shot]);
}
await pause(300);
other.kill();
console.log(JSON.stringify(got));
