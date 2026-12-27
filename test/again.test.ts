import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { sameLine, withNames } from '../src/again';
import { bringBack, discardedEarlier, hasEarlier, putTranscript } from '../src/main/again';
import type { Line } from '../src/types';

const line = (startMs: number, endMs: number, speaker: string | null, voice?: number, track: Line['track'] = 'them'): Line => ({ track, startMs, endMs, speaker, ...(voice ? { voice } : {}), text: `${startMs}` });

test('a corrected name stays with what was said then, though the lines are cut differently', () => {
  const old = [line(0, 4000, 'Priya Shah', 1), line(4200, 9000, null, 2), line(9500, 12_000, null, undefined, 'me')];
  const now = withNames(old, [line(100, 2000, null, 1), line(2100, 4100, null, 1), line(4300, 9000, null, 2), line(9400, 12_000, null, undefined, 'me')]);
  expect(now.map((l) => l.speaker)).toEqual(['Priya Shah', 'Priya Shah', null, null]);
});

test('it wins over a name found now, and one found now stands where there was none', () => {
  const now = withNames([line(0, 4000, 'Ana Ruiz'), line(5000, 9000, null, 1)], [line(0, 4000, 'Tom Berg'), line(5000, 9000, 'Tom Berg')]);
  expect(now.map((l) => l.speaker)).toEqual(['Ana Ruiz', 'Tom Berg']);
});

test('a voice takes its name to words that were missing before, but not when it was two people', () => {
  const old = [line(0, 4000, 'Ana Ruiz'), line(10_000, 14_000, 'Ana Ruiz')];
  const fresh = (v: number) => [line(0, 4000, null, 1), line(5000, 9000, null, v), line(10_000, 14_000, null, 1)];
  expect(withNames(old, fresh(1))[1].speaker).toBe('Ana Ruiz');
  expect(withNames(old, fresh(2))[1].speaker).toBeNull();
  expect(withNames([old[0], line(10_000, 14_000, 'Tom Berg')], fresh(1))[1].speaker).toBeNull();
});

test('a microphone is not the call', () => {
  expect(withNames([line(0, 4000, 'Ana Ruiz')], [line(0, 4000, null, undefined, 'me')])[0].speaker).toBeNull();
  expect(sameLine([line(0, 4000, null)], 0, [line(0, 4000, null, undefined, 'me'), line(3000, 5000, null)])).toBe(1);
  expect(sameLine([line(0, 4000, null)], 0, [])).toBeNull();
});

test('the text before is kept with its summary, comes back, and can be exchanged again. Tickets follow their lines', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'od-again-'));
  const read = (f: string) => readFileSync(path.join(dir, f), 'utf8');
  const old = [line(0, 4000, 'Priya Shah', 1), line(5000, 9000, null, 2)];
  writeFileSync(path.join(dir, 'transcript.json'), JSON.stringify({ callTitle: 'Release', startedAt: '2026-12-24T15:00:00.000Z', extra: 7, lines: old }));
  writeFileSync(path.join(dir, 'transcript.md'), '# Release (24)\n\nmy own note\n');
  writeFileSync(path.join(dir, 'minutes.json'), '{"title":"T"}');
  writeFileSync(path.join(dir, 'tickets.json'), JSON.stringify([{ key: 'A-1', url: null, text: 'x', line: 1, at: '' }]));

  putTranscript(dir, [line(0, 1900, null, 1), line(2000, 4000, null, 1), line(5000, 9000, null, 2)], 'unused', 0, null);
  const now = JSON.parse(read('transcript.json'));
  expect([now.callTitle, now.startedAt, now.extra]).toEqual(['Release', '2026-12-24T15:00:00.000Z', 7]);
  expect(now.lines.map((l: Line) => l.speaker)).toEqual(['Priya Shah', 'Priya Shah', null]);
  expect(read('transcript.md')).toMatch(/^# Release \(24\)\n\n\*\*Priya Shah\*\*/);
  expect(existsSync(path.join(dir, 'minutes.json'))).toBe(false);
  expect(JSON.parse(read('tickets.json'))[0].line).toBe(2);

  expect(hasEarlier(dir)).toBe(true);
  bringBack(dir);
  expect(JSON.parse(read('transcript.json')).lines).toEqual(old);
  expect(read('transcript.md')).toContain('my own note');
  expect(read('minutes.json')).toBe('{"title":"T"}');
  expect(JSON.parse(read('tickets.json'))[0].line).toBe(1);

  bringBack(dir);
  expect(JSON.parse(read('transcript.json')).lines).toHaveLength(3);
  expect(existsSync(path.join(dir, 'minutes.json'))).toBe(false);
});

test('a recording that broke off gets its first text, and there is nothing to bring back', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'od-again-'));
  putTranscript(dir, [line(0, 1000, null, 1)], 'Meeting 1', 0, null);
  expect(readFileSync(path.join(dir, 'transcript.md'), 'utf8')).toBe('# Meeting 1\n\n**Speaker 1** (00:00): 0\n');
  expect(hasEarlier(dir)).toBe(false);
});

test('a discarded task is still known after the transcript is written again, at its new line', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'od-again-'));
  writeFileSync(path.join(dir, 'transcript.json'), JSON.stringify({ lines: [line(0, 4000, null, 1), line(5000, 9000, null, 2)] }));
  const gone = { text: 'Go to a match', owner: null, due: null, line: 1 };
  writeFileSync(path.join(dir, 'minutes.json'), JSON.stringify({ title: 'T', summary: '', decisions: [], tasks: [], discarded: [gone] }));
  expect(discardedEarlier(dir)).toEqual([]);
  const next = [line(0, 1900, null, 1), line(2000, 4000, null, 1), line(5000, 9000, null, 2)];
  putTranscript(dir, next, 'unused', 0, null);
  expect(discardedEarlier(dir)).toEqual([{ ...gone, line: 2 }]);
  // once more, before there was a summary of the second one
  putTranscript(dir, next.slice(1), 'unused', 0, null);
  expect(discardedEarlier(dir)).toEqual([{ ...gone, line: 1 }]);
});
