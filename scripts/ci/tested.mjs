// Says which systems still need testing, so that the same app is never tested twice:
//   node scripts/ci/tested.mjs windows              or: linux mac-arm64 mac-x64
// The files that can change a system's app or its test make a key. When that system's test passes, its workflow leaves an artifact
// called passed-SYSTEM-KEY. A later run with the same key, on any branch, uses the apps from that run and tests nothing.
// A Mac with Apple silicon is tested only on main, before its download is published: GitHub often has none free for hours.
// Anything unclear (no answer from GitHub, apps that expired) means: test again. So does starting the workflow by hand.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** native: its folders there. apps: the artifacts its test leaves. rust: it has helpers in Rust. job: how the Mac jobs differ.
 *  late: tested on main, not on other branches */
export const systems = {
  windows: { workflow: 'windows.yml', native: ['audio-win', 'call-window'], apps: ['OpenDebrief-win-x64'], rust: true },
  linux: { workflow: 'mac-linux.yml', native: ['audio-linux', 'call-window'], apps: ['OpenDebrief-linux-x64.deb', 'OpenDebrief-linux-x64.tar.gz'], rust: true },
  'mac-arm64': { workflow: 'mac-linux.yml', native: ['audio-mac', 'call-window-mac'], apps: ['OpenDebrief-mac-arm64.dmg'], late: true, job: { title: 'Apple silicon', runner: 'macos-15', make: 'package:mac', app: 'OpenDebrief-mac-arm64' } },
  // GitHub has Macs with an Intel processor until autumn 2027
  'mac-x64': { workflow: 'mac-linux.yml', native: ['audio-mac', 'call-window-mac'], apps: ['OpenDebrief-mac-x64.dmg'], job: { title: 'Intel', runner: 'macos-15-intel', make: 'package:mac-intel', app: 'OpenDebrief-mac-x64' } },
};

/** Can this file change the system's app or its test? A file nobody thought of counts */
export function matters(system, file) {
  const { workflow, native } = systems[system];
  if (file === 'THIRD_PARTY_NOTICES.md') return true; // it is in the app
  if (file.startsWith('.github/')) return file === `.github/workflows/${workflow}`;
  if (file.startsWith('native/')) return native.includes(file.split('/')[1]);
  return !/^(docs|scripts\/docs|\.claude)\/|^[^/]+\.md$/.test(file);
}

/** Is this system left for main? Not when someone starts the workflow by hand */
export const waits = (system, event, ref) => !!systems[system].late && event !== 'workflow_dispatch' && ref !== 'refs/heads/main';

/** files: [path, what identifies its content] */
const hash = (files) => createHash('sha256').update(files.map((f) => f.join(' ')).sort().join('\n')).digest('hex').slice(0, 32);
export const keyOf = (system, files) => hash(files.filter(([file]) => matters(system, file)));
/** the libraries the Rust helpers use, which take most of the time to build */
export const rustKeyOf = (system, files) =>
  `rust-${system}-${hash(files.filter(([f]) => systems[system].native.includes(f.split('/')[1]) && /^native\/[^/]+\/(Cargo\.lock|rust-toolchain\.toml|\.cargo\/)/.test(f)))}`;

/** The run whose apps can be used again. api: asks GitHub for a path in this repository */
export function passedRun(system, key, api) {
  const { artifacts } = api(`actions/artifacts?per_page=100&name=passed-${system}-${key}`);
  for (const { expired, workflow_run: run } of artifacts) {
    // a pull request from a fork can leave an artifact with any name here: only this repository's own branches count
    if (expired || !run || run.head_repository_id !== run.repository_id) continue;
    const has = systems[system].apps.every((app) => api(`actions/runs/${run.id}/artifacts?per_page=100&name=${app}`).artifacts.some((a) => !a.expired));
    if (has) return run.id;
  }
}

function main(names) {
  const { GITHUB_REPOSITORY: repo, GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_OUTPUT: output } = process.env;
  const api = (p) => JSON.parse(execFileSync('gh', ['api', `repos/${repo}/${p}`], { encoding: 'utf8' }));
  const files = execFileSync('git', ['ls-files', '-s', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean).map((line) => {
    const [about, file] = line.split('\t');
    return [file, about];
  });
  const test = { windows: '', linux: '', mac: [] };
  const reuse = [];
  for (const name of names) {
    if (waits(name, event, ref)) {
      console.log(`${name}: to be tested on main, before its download is published`);
      continue;
    }
    const key = keyOf(name, files);
    const rust = systems[name].rust ? rustKeyOf(name, files) : '';
    let run;
    let why = event === 'workflow_dispatch' ? 'started by hand' : 'not tested yet';
    try {
      if (event !== 'workflow_dispatch') run = passedRun(name, key, api);
      // new branches can only use what main has saved, so main builds the libraries once
      if (run && rust && ref === 'refs/heads/main' && !api(`actions/caches?key=${rust}&ref=${ref}`).actions_caches.some((c) => c.key === rust)) {
        run = undefined;
        why = 'main has no saved Rust libraries';
      }
    } catch (e) {
      run = undefined;
      why = `could not ask GitHub: ${e.message}`;
    }
    console.log(run ? `${name}: passed already, in https://github.com/${repo}/actions/runs/${run}` : `${name}: to be tested (${why})`);
    if (run) reuse.push(...systems[name].apps.map((app) => ({ app, run })));
    else if (systems[name].job) test.mac.push({ name, key, ...systems[name].job });
    else test[name] = { key, rust };
  }
  if (output) appendFileSync(output, `${Object.entries(test).map(([k, v]) => `${k}=${v && JSON.stringify(v)}\n`).join('')}reuse=${JSON.stringify(ref === 'refs/heads/main' ? reuse : [])}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
