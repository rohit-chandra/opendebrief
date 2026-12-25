// Makes the app for one system in release/: Electron, the app and its two helpers (scripts/build-helpers.mjs first).
//   node scripts/package.mjs win-x64     a folder, on any system
//   node scripts/package.mjs linux-x64   a folder, a .tar.gz of it, and a .deb where dpkg-deb is (Debian, Ubuntu)
//   node scripts/package.mjs mac-arm64   OpenDebrief.app and a .dmg, on a Mac; mac-x64 for Macs with an Intel processor
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** A download, tried again when the connection fails: it does now and then on GitHub's machines */
async function get(url) {
  for (let tries = 1; ; tries++) {
    try {
      return await fetch(url);
    } catch (e) {
      if (tries === 4) throw e;
      console.log(`could not reach ${new URL(url).host}, trying again`);
      await new Promise((r) => setTimeout(r, tries * 5000));
    }
  }
}

const target = process.argv[2];
const [electronName, sherpaName] = { 'win-x64': ['win32-x64', 'win-x64'], 'mac-arm64': ['darwin-arm64', 'darwin-arm64'], 'mac-x64': ['darwin-x64', 'darwin-x64'], 'linux-x64': ['linux-x64', 'linux-x64'] }[target] ?? [];
if (!electronName) throw new Error('Say which system: win-x64, mac-arm64, mac-x64 or linux-x64');
const mac = target.startsWith('mac-');

const root = path.resolve(import.meta.dirname, '..');
const json = (p) => JSON.parse(readFileSync(path.join(root, p), 'utf8'));
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' });
const version = json('node_modules/electron/package.json').version;
const cache = path.join(root, 'release', 'cache');
const out = path.join(root, 'release', `OpenDebrief-${target}`);
mkdirSync(cache, { recursive: true });

const zip = path.join(cache, `electron-v${version}-${electronName}.zip`);
if (!existsSync(zip)) {
  const res = await get(`https://github.com/electron/electron/releases/download/v${version}/${path.basename(zip)}`);
  if (!res.ok) throw new Error(`Electron download: HTTP ${res.status}`);
  writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
}
const want = json('node_modules/electron/checksums.json')[path.basename(zip)];
const got = createHash('sha256').update(readFileSync(zip)).digest('hex');
if (!want || got !== want) {
  rmSync(zip);
  throw new Error('The Electron download does not match its checksum.');
}

// the lockfile's hash is checked by npm; --force because this can be another system's package
const sherpa = `sherpa-onnx-${sherpaName}`;
const engine = path.join(cache, target);
mkdirSync(engine, { recursive: true });
writeFileSync(path.join(engine, 'package.json'), '{"private":true}');
execFileSync('npm', ['install', '--no-save', '--force', '--ignore-scripts', `${sherpa}@${json('node_modules/sherpa-onnx-node/package.json').version}`], { cwd: engine, stdio: 'inherit', shell: process.platform === 'win32' });

// the summary model's runtime: its own folder, because npm would drop the package above. Vulkan is for graphics cards of any make
const llama = json('node_modules/node-llama-cpp/package.json').version;
const writer = path.join(cache, `${target}-llama`);
mkdirSync(writer, { recursive: true });
writeFileSync(path.join(writer, 'package.json'), '{"private":true}');
execFileSync('npm', ['install', '--no-save', '--force', '--ignore-scripts', '--omit=optional', `node-llama-cpp@${llama}`, ...(target === 'mac-arm64' ? ['mac-arm64-metal'] : target === 'mac-x64' ? ['mac-x64'] : [target, `${target}-vulkan`]).map((p) => `@node-llama-cpp/${p}@${llama}`)], { cwd: writer, stdio: 'inherit', shell: process.platform === 'win32' });

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
run('unzip', '-q', zip, '-d', out);
const bundle = path.join(out, 'OpenDebrief.app');
if (mac) renameSync(path.join(out, 'Electron.app'), bundle);
const resources = mac ? path.join(bundle, 'Contents', 'Resources') : path.join(out, 'resources');
if (target === 'win-x64') renameSync(path.join(out, 'electron.exe'), path.join(out, 'OpenDebrief.exe'));
if (target === 'linux-x64') renameSync(path.join(out, 'electron'), path.join(out, 'opendebrief'));
rmSync(path.join(resources, 'default_app.asar'), { force: true });

const app = path.join(resources, 'app');
const { name, productName, version: appVersion, description, license, main } = json('package.json');
mkdirSync(app, { recursive: true });
writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name, productName, version: appVersion, license, main }, null, 2));
cpSync(path.join(root, 'dist'), path.join(app, 'dist'), { recursive: true, filter: (f) => !f.endsWith('.map') });
cpSync(path.join(root, 'ui'), path.join(app, 'ui'), { recursive: true });
for (const m of ['sherpa-onnx-node', '@ennuicastr/webrtcaec3.js']) cpSync(path.join(root, 'node_modules', m), path.join(app, 'node_modules', m), { recursive: true });
cpSync(path.join(engine, 'node_modules', sherpa), path.join(app, 'node_modules', sherpa), { recursive: true });
// without the parts that only building llama.cpp from source needs
const source = /node-llama-cpp[\\/]llama[\\/](gitRelease\.bundle|addon|cmake|toolchains|profiles|patches|xpack)|[\\/]\.bin([\\/]|$)|\.(d\.ts|map)$/;
cpSync(path.join(writer, 'node_modules'), path.join(app, 'node_modules'), { recursive: true, verbatimSymlinks: true, filter: (f) => !source.test(f) });
// of onnxruntime only what its CPU part loads
const ort = path.join('node_modules', 'onnxruntime-node');
const ortFrom = target === 'mac-x64' ? intelOrt() : root;
const [ortDir, ...ortFiles] = {
  'win-x64': ['win32/x64', 'onnxruntime.dll'],
  'mac-arm64': ['darwin/arm64', 'libonnxruntime.1.dylib'],
  'mac-x64': ['darwin/x64', 'libonnxruntime.1.23.2.dylib'],
  'linux-x64': ['linux/x64', 'libonnxruntime.so.1'],
}[target];
const noMaps = { recursive: true, filter: (p) => !p.endsWith('.map') };
for (const f of ['package.json', 'dist', ...['onnxruntime_binding.node', ...ortFiles].map((n) => `bin/napi-v6/${ortDir}/${n}`)]) cpSync(path.join(ortFrom, ort, f), path.join(app, ort, f), noMaps);
cpSync(path.join(ortFrom, 'node_modules/onnxruntime-common'), path.join(app, 'node_modules/onnxruntime-common'), noMaps);
if (target === 'win-x64') await cppRuntime(path.join(app, ort, 'bin/napi-v6', ortDir));
cpSync(path.join(root, 'release', 'bin', target), path.join(app, 'bin'), { recursive: true });
if (target === 'linux-x64') await plainNode();
const notices = mac ? resources : out;
for (const f of ['THIRD_PARTY_NOTICES.md', 'LICENSE']) cpSync(path.join(root, f), path.join(notices, f === 'LICENSE' ? 'LICENSE.OpenDebrief.txt' : f));

// on Windows and Linux Electron's own licenses are already beside the program
if (mac) for (const f of ['LICENSE', 'LICENSES.chromium.html']) cpSync(path.join(out, f), path.join(resources, f === 'LICENSE' ? 'LICENSE.electron.txt' : f));

if (mac) macApp();
if (target === 'linux-x64') linuxFiles();
console.log(`made ${out}`);

/** the last onnxruntime that Microsoft made for Macs with an Intel processor; it gives the same voices as the newer one */
function intelOrt() {
  const dir = path.join(cache, 'mac-x64-onnxruntime');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'package.json'), '{"private":true}');
  execFileSync('npm', ['install', '--no-save', '--ignore-scripts', 'onnxruntime-node@1.23.2'], { cwd: dir, stdio: 'inherit' });
  return dir;
}

/** the summary model needs more memory at once than Electron's allocator gives on Linux: see src/main/main.ts */
async function plainNode() {
  const name = 'node-v22.24.0-linux-x64';
  const archive = path.join(cache, `${name}.tar.xz`);
  if (!existsSync(archive)) {
    const res = await get(`https://nodejs.org/dist/v22.24.0/${path.basename(archive)}`);
    if (!res.ok) throw new Error(`Node.js download: HTTP ${res.status}`);
    writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
  }
  if (createHash('sha256').update(readFileSync(archive)).digest('hex') !== 'd97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2') {
    rmSync(archive);
    throw new Error('The Node.js download does not match its checksum.');
  }
  run('tar', '-xJf', archive, '-C', cache, `${name}/bin/node`, `${name}/LICENSE`);
  cpSync(path.join(cache, name, 'bin', 'node'), path.join(app, 'bin', 'node'));
  cpSync(path.join(cache, name, 'LICENSE'), path.join(out, 'LICENSE.node.txt'));
}

/** onnxruntime needs Microsoft's C++ runtime, which not every computer has: these files go beside it */
async function cppRuntime(dir) {
  const crt = path.join(cache, 'msvc_runtime-14.51.36231-cp313-cp313-win_amd64.whl');
  if (!existsSync(crt)) {
    const res = await get(`https://files.pythonhosted.org/packages/c2/6e/7ba5696e9d8c1bcb01352f06e441497c308e84f75aba598400646ab31ca7/${path.basename(crt)}`);
    if (!res.ok) throw new Error(`C++ runtime download: HTTP ${res.status}`);
    writeFileSync(crt, Buffer.from(await res.arrayBuffer()));
  }
  if (createHash('sha256').update(readFileSync(crt)).digest('hex') !== 'f3c3ac4f733a774f6ae209567e533bfde6f72dc1c10977733bfe09ce01e5b624') {
    rmSync(crt);
    throw new Error('The C++ runtime download does not match its checksum.');
  }
  const dlls = ['msvcp140', 'msvcp140_1', 'msvcp140_atomic_wait', 'vcruntime140', 'vcruntime140_1'];
  run('unzip', '-q', '-j', '-o', crt, ...dlls.map((d) => `*/Scripts/${d}.dll`), '-d', dir);
}

function macApp() {
  renameSync(path.join(bundle, 'Contents', 'MacOS', 'Electron'), path.join(bundle, 'Contents', 'MacOS', 'OpenDebrief'));
  const icons = path.join(cache, 'icon.iconset');
  rmSync(icons, { recursive: true, force: true });
  mkdirSync(icons);
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2]) run('sips', '-z', `${size * scale}`, `${size * scale}`, path.join(root, 'ui', 'icon.png'), '--out', path.join(icons, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`));
  run('iconutil', '-c', 'icns', icons, '-o', path.join(resources, 'icon.icns'));
  rmSync(path.join(resources, 'electron.icns'), { force: true });
  const info = {
    CFBundleName: productName,
    CFBundleDisplayName: productName,
    CFBundleExecutable: productName,
    CFBundleIdentifier: 'io.github.rohit-chandra.opendebrief',
    CFBundleIconFile: 'icon.icns',
    CFBundleShortVersionString: appVersion,
    CFBundleVersion: appVersion,
    LSMinimumSystemVersion: '14.4',
    // the words in the Mac's own prompts
    NSMicrophoneUsageDescription: 'OpenDebrief writes down what you say in meetings. Nothing leaves your Mac.',
    NSAudioCaptureUsageDescription: 'OpenDebrief writes down what the others say in your calls. Nothing leaves your Mac.',
    NSDocumentsFolderUsageDescription: 'OpenDebrief saves your transcripts in Documents.',
  };
  for (const [key, value] of Object.entries(info)) run('plutil', '-replace', key, '-string', value, path.join(bundle, 'Contents', 'Info.plist'));
  // no Apple developer certificate yet: signed for this one build only, which Apple silicon needs to run it at all
  run('codesign', '--force', '--deep', '--sign', '-', bundle);
  run('codesign', '--verify', '--deep', '--strict', bundle);
  const disk = path.join(cache, 'dmg');
  rmSync(disk, { recursive: true, force: true });
  mkdirSync(disk);
  run('ditto', bundle, path.join(disk, 'OpenDebrief.app'));
  symlinkSync('/Applications', path.join(disk, 'Applications'));
  // macOS can still be checking the files just copied, and then says "Resource busy": it works a little later
  for (let tries = 1; ; tries++) {
    try {
      run('hdiutil', 'create', '-volname', productName, '-srcfolder', disk, '-ov', '-format', 'UDZO', `${out}.dmg`);
      break;
    } catch (e) {
      if (tries === 5) throw e;
      execFileSync('sleep', [String(5 * tries)]);
    }
  }
}

function linuxFiles() {
  run('tar', '-C', path.dirname(out), '--owner=0', '--group=0', '-czf', `${out}.tar.gz`, path.basename(out));
  try {
    execFileSync('dpkg-deb', ['--version'], { stdio: 'ignore' });
  } catch {
    return console.log('no dpkg-deb here, so no .deb');
  }
  const deb = path.join(cache, 'deb');
  rmSync(deb, { recursive: true, force: true });
  const put = (file, text, mode = 0o644) => {
    const at = path.join(deb, file);
    mkdirSync(path.dirname(at), { recursive: true });
    writeFileSync(at, text);
    chmodSync(at, mode);
  };
  cpSync(out, path.join(deb, 'opt', 'OpenDebrief'), { recursive: true, verbatimSymlinks: true });
  // Ubuntu 24.04 and later let Electron's sandbox start only through this helper, owned by root
  chmodSync(path.join(deb, 'opt', 'OpenDebrief', 'chrome-sandbox'), 0o4755);
  mkdirSync(path.join(deb, 'usr', 'bin'), { recursive: true });
  symlinkSync('/opt/OpenDebrief/opendebrief', path.join(deb, 'usr', 'bin', 'opendebrief'));
  put('usr/share/pixmaps/opendebrief.png', readFileSync(path.join(root, 'ui', 'icon.png')));
  put('usr/share/applications/opendebrief.desktop', `[Desktop Entry]\nType=Application\nName=${productName}\nComment=Live meeting transcripts, kept on your computer\nExec=/opt/OpenDebrief/opendebrief\nIcon=opendebrief\nStartupWMClass=${name}\nCategories=Office;AudioVideo;\n`);
  put('DEBIAN/control', `Package: ${name}\nVersion: ${appVersion}\nArchitecture: amd64\nMaintainer: OpenDebrief <noreply@github.com>\nHomepage: https://github.com/rohit-chandra/opendebrief\nDepends: libgtk-3-0, libnss3, libasound2, libgbm1, libxss1, libxtst6, libnotify4, libatspi2.0-0, libpulse0, xdg-utils, at-spi2-core, dconf-gsettings-backend, gsettings-desktop-schemas\nSection: utils\nPriority: optional\nDescription: ${description}\n`);
  run('dpkg-deb', '--root-owner-group', '-Zxz', '-z6', '--build', deb, `${out}.deb`);
}
