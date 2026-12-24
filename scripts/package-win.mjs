// Makes release/OpenDebrief-win-x64: Electron for Windows, the app, and the two helpers. Runs on any system.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const require_ = (p) => JSON.parse(readFileSync(path.join(root, p), 'utf8'));
const version = require_('node_modules/electron/package.json').version;
const sherpa = require_('node_modules/sherpa-onnx-node/package.json').version;
const cache = path.join(root, 'release', 'cache');
const out = path.join(root, 'release', 'OpenDebrief-win-x64');
mkdirSync(cache, { recursive: true });

const zip = path.join(cache, `electron-v${version}-win32-x64.zip`);
if (!existsSync(zip)) {
  const res = await fetch(`https://github.com/electron/electron/releases/download/v${version}/${path.basename(zip)}`);
  if (!res.ok) throw new Error(`Electron download: HTTP ${res.status}`);
  writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
}
const want = require_('node_modules/electron/checksums.json')[path.basename(zip)];
const got = createHash('sha256').update(readFileSync(zip)).digest('hex');
if (!want || got !== want) {
  rmSync(zip);
  throw new Error('The Electron download does not match its checksum.');
}

// the lockfile's hash is checked by npm; --force because this is another system's package
const win = path.join(cache, 'win');
mkdirSync(win, { recursive: true });
writeFileSync(path.join(win, 'package.json'), '{"private":true}');
execFileSync('npm', ['install', '--no-save', '--force', '--ignore-scripts', `sherpa-onnx-win-x64@${sherpa}`], { cwd: win, stdio: 'inherit', shell: process.platform === 'win32' });

// the summary model's runtime: its own folder, because npm would drop the package above. Vulkan is for graphics cards of any make
const llama = require_('node_modules/node-llama-cpp/package.json').version;
const winLlama = path.join(cache, 'win-llama');
mkdirSync(winLlama, { recursive: true });
writeFileSync(path.join(winLlama, 'package.json'), '{"private":true}');
execFileSync('npm', ['install', '--no-save', '--force', '--ignore-scripts', '--omit=optional', `node-llama-cpp@${llama}`, `@node-llama-cpp/win-x64@${llama}`, `@node-llama-cpp/win-x64-vulkan@${llama}`], { cwd: winLlama, stdio: 'inherit', shell: process.platform === 'win32' });

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
execFileSync('unzip', ['-q', zip, '-d', out]);
renameSync(path.join(out, 'electron.exe'), path.join(out, 'OpenDebrief.exe'));
rmSync(path.join(out, 'resources', 'default_app.asar'), { force: true });
const app = path.join(out, 'resources', 'app');
const { name, productName, version: appVersion, license, main } = require_('package.json');
mkdirSync(app, { recursive: true });
writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name, productName, version: appVersion, license, main }, null, 2));
cpSync(path.join(root, 'dist'), path.join(app, 'dist'), { recursive: true, filter: (f) => !f.endsWith('.map') });
cpSync(path.join(root, 'ui'), path.join(app, 'ui'), { recursive: true });
for (const m of ['sherpa-onnx-node', '@ennuicastr/webrtcaec3.js']) cpSync(path.join(root, 'node_modules', m), path.join(app, 'node_modules', m), { recursive: true });
cpSync(path.join(win, 'node_modules', 'sherpa-onnx-win-x64'), path.join(app, 'node_modules', 'sherpa-onnx-win-x64'), { recursive: true });
// without the parts that only building llama.cpp from source needs
const source = /node-llama-cpp[\\/]llama[\\/](gitRelease\.bundle|addon|cmake|toolchains|profiles|patches|xpack)|[\\/]\.bin([\\/]|$)|\.(d\.ts|map)$/;
cpSync(path.join(winLlama, 'node_modules'), path.join(app, 'node_modules'), { recursive: true, filter: (f) => !source.test(f) });
// of onnxruntime only what its CPU part loads
const ort = path.join('node_modules', 'onnxruntime-node');
for (const f of ['package.json', 'dist', 'bin/napi-v6/win32/x64/onnxruntime.dll', 'bin/napi-v6/win32/x64/onnxruntime_binding.node'])
  cpSync(path.join(root, ort, f), path.join(app, ort, f), { recursive: true, filter: (p) => !p.endsWith('.map') });
cpSync(path.join(root, 'node_modules/onnxruntime-common'), path.join(app, 'node_modules/onnxruntime-common'), { recursive: true, filter: (p) => !p.endsWith('.map') });
// it needs Microsoft's C++ runtime, which not every computer has: these files go beside it
const crt = path.join(cache, 'msvc_runtime-14.51.36231-cp313-cp313-win_amd64.whl');
if (!existsSync(crt)) {
  const res = await fetch(`https://files.pythonhosted.org/packages/c2/6e/7ba5696e9d8c1bcb01352f06e441497c308e84f75aba598400646ab31ca7/${path.basename(crt)}`);
  if (!res.ok) throw new Error(`C++ runtime download: HTTP ${res.status}`);
  writeFileSync(crt, Buffer.from(await res.arrayBuffer()));
}
if (createHash('sha256').update(readFileSync(crt)).digest('hex') !== 'f3c3ac4f733a774f6ae209567e533bfde6f72dc1c10977733bfe09ce01e5b624') {
  rmSync(crt);
  throw new Error('The C++ runtime download does not match its checksum.');
}
const dlls = ['msvcp140', 'msvcp140_1', 'msvcp140_atomic_wait', 'vcruntime140', 'vcruntime140_1'];
execFileSync('unzip', ['-q', '-j', '-o', crt, ...dlls.map((d) => `*/Scripts/${d}.dll`), '-d', path.join(app, ort, 'bin/napi-v6/win32/x64')]);
mkdirSync(path.join(app, 'bin'));
for (const [dir, exe] of [['audio-win', 'opendebrief-audio.exe'], ['call-window', 'opendebrief-callwindow.exe']])
  cpSync(path.join(root, 'native', dir, 'target', 'x86_64-pc-windows-gnu', 'release', exe), path.join(app, 'bin', exe));
for (const f of ['THIRD_PARTY_NOTICES.md', 'LICENSE']) cpSync(path.join(root, f), path.join(out, f === 'LICENSE' ? 'LICENSE.OpenDebrief.txt' : f));
console.log(`made ${out}`);
