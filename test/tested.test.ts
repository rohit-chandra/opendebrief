import { describe, expect, it } from 'vitest';
// @ts-expect-error a script without types
import { keyOf, matters, passedRun, rustKeyOf, waits } from '../scripts/ci/tested.mjs';

const all = ['windows', 'linux', 'mac-arm64', 'mac-x64'];
const who = (file: string) => all.filter((s) => matters(s, file));

describe('what needs a new test', () => {
  it('the app and anything unknown: every system', () => {
    for (const f of ['src/main/main.ts', 'ui/index.html', 'package-lock.json', 'scripts/e2e.mjs', 'scripts/ci/tested.mjs', 'test/call/truth.json', 'THIRD_PARTY_NOTICES.md', 'LICENSE', 'new-folder/x'])
      expect(who(f), f).toEqual(all);
  });
  it('the docs: none', () => {
    for (const f of ['README.md', 'docs/features.md', 'docs/media/live.gif', 'scripts/docs/check.mjs', '.claude/skills/pr/SKILL.md', '.github/workflows/docs.yml']) expect(who(f), f).toEqual([]);
  });
  it("one system's parts: that system", () => {
    expect(who('native/audio-win/src/main.rs')).toEqual(['windows']);
    expect(who('native/call-window/src/main.rs')).toEqual(['windows', 'linux']);
    expect(who('native/audio-mac/main.swift')).toEqual(['mac-arm64', 'mac-x64']);
    expect(who('.github/workflows/windows.yml')).toEqual(['windows']);
  });
  it('Apple silicon waits for main, unless started by hand', () => {
    const left = (event: string, ref: string) => all.filter((s) => waits(s, event, ref));
    expect(left('push', 'refs/heads/some-branch')).toEqual(['mac-arm64']);
    expect(left('push', 'refs/heads/main')).toEqual([]);
    expect(left('workflow_dispatch', 'refs/heads/some-branch')).toEqual([]);
  });
  it('the key follows the content, not the order or the docs', () => {
    const files = [['src/a.ts', '1'], ['ui/b.css', '2'], ['README.md', '3']];
    const key = keyOf('linux', files);
    expect(keyOf('linux', [['README.md', '9'], files[1], files[0]])).toBe(key);
    expect(keyOf('linux', [['src/a.ts', '9'], files[1]])).not.toBe(key);
  });
  it("the saved Rust libraries follow the lockfile, not the helper's own code", () => {
    const lock = ['native/audio-linux/Cargo.lock', '1'];
    expect(rustKeyOf('linux', [lock, ['native/audio-linux/src/main.rs', '1']])).toBe(rustKeyOf('linux', [lock, ['native/audio-linux/src/main.rs', '2']]));
    expect(rustKeyOf('linux', [lock])).not.toBe(rustKeyOf('linux', [['native/audio-linux/Cargo.lock', '2']]));
  });
});

describe('the run whose apps are used again', () => {
  const run = (id: number, from = 1) => ({ expired: false, workflow_run: { id, repository_id: 1, head_repository_id: from } });
  const github = (passed: object[], apps: Record<string, object[]>) => (p: string) => ({ artifacts: p.includes('name=passed-') ? passed : (apps[/runs\/(\d+)/.exec(p)![1]] ?? []) });
  const app = [{ expired: false }];
  it('is one that passed and still has its apps', () => {
    expect(passedRun('linux', 'k', github([run(5)], { 5: app }))).toBe(5);
    expect(passedRun('linux', 'k', github([run(5), run(4)], { 5: [{ expired: true }], 4: app }))).toBe(4);
    expect(passedRun('linux', 'k', github([], {}))).toBeUndefined();
    expect(passedRun('linux', 'k', github([{ ...run(5), expired: true }], { 5: app }))).toBeUndefined();
  });
  it("is never a fork's", () => {
    expect(passedRun('linux', 'k', github([run(6, 2)], { 6: app }))).toBeUndefined();
    expect(passedRun('linux', 'k', github([run(6, 2), run(5)], { 6: app, 5: app }))).toBe(5);
  });
});
