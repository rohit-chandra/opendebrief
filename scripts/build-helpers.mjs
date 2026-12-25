// Builds the two helpers for one system: node scripts/build-helpers.mjs win-x64|mac-arm64|mac-x64|linux-x64
// Windows' are built on Linux with mingw-w64, Linux's on Linux (libpulse-dev), and a Mac's on a Mac (Xcode's tools).
// Each Rust folder pins its own Rust version. The finished programs go to release/bin/TARGET.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const target = process.argv[2];
const native = path.join(import.meta.dirname, '..', 'native');
const out = path.join(import.meta.dirname, '..', 'release', 'bin', target);
mkdirSync(out, { recursive: true });
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit', env: { ...process.env, CMAKE_POLICY_VERSION_MINIMUM: '3.5' } }); // libopus 1.3.1 asks for CMake 3.1; CMake 4 needs this to configure it

const rust = { 'win-x64': ['x86_64-pc-windows-gnu', 'audio-win', '.exe'], 'linux-x64': ['x86_64-unknown-linux-gnu', 'audio-linux', ''] }[target];
if (rust) {
  const [triple, audio, ext] = rust;
  for (const [dir, name] of [[audio, 'opendebrief-audio'], ['call-window', 'opendebrief-callwindow']]) {
    const cwd = path.join(native, dir);
    run('rustup', ['target', 'add', triple], cwd);
    run('cargo', ['build', '--release', '--locked', '--target', triple], cwd);
    cpSync(path.join(cwd, 'target', triple, 'release', name + ext), path.join(out, name + ext));
  }
} else if (target.startsWith('mac-')) {
  // 14.4: the first macOS that asks for permission to record the computer's sound
  for (const [dir, name] of [['audio-mac', 'opendebrief-audio'], ['call-window-mac', 'opendebrief-callwindow']])
    run('xcrun', ['swiftc', '-O', '-swift-version', '5', '-target', `${target === 'mac-x64' ? 'x86_64' : 'arm64'}-apple-macos14.4`, path.join(native, dir, 'main.swift'), '-o', path.join(out, name)]);
} else throw new Error('Say which system: win-x64, mac-arm64, mac-x64 or linux-x64');
