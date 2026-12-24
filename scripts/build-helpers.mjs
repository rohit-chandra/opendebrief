// Builds the two Windows helpers. On Linux this needs mingw-w64; each folder pins its own Rust version.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const target = 'x86_64-pc-windows-gnu';
for (const dir of ['audio-win', 'call-window']) {
  const cwd = path.join(import.meta.dirname, '..', 'native', dir);
  execFileSync('rustup', ['target', 'add', target], { cwd, stdio: 'inherit' });
  // libopus 1.3.1 asks for CMake 3.1; CMake 4 needs this to configure it
  execFileSync('cargo', ['build', '--release', '--locked', '--target', target], { cwd, stdio: 'inherit', env: { ...process.env, CMAKE_POLICY_VERSION_MINIMUM: '3.5' } });
}
