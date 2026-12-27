import { expect, test } from 'vitest';
import { dateIn, isSound, titleOf } from '../src/main/fileName';

test('a date in the name of a recording', () => {
  expect(dateIn('GMT20261224-150312_Recording_640x360.mp4')).toBe(Date.UTC(2026, 11, 24, 15, 3, 12));
  expect(dateIn('2026-12-24 15-03-12.mp3')).toBe(new Date(2026, 11, 24, 15, 3, 12).getTime());
  expect(dateIn('Weekly sync-20261224_150312-Meeting Recording.mp4')).toBe(new Date(2026, 11, 24, 15, 3, 12).getTime());
  expect(dateIn('Interview 2026-12-24.m4a')).toBe(new Date(2026, 11, 24, 12).getTime());
  expect(dateIn('Recording 2026-12-24 at 15.03.m4a')).toBe(new Date(2026, 11, 24, 15, 3).getTime());
});

test('numbers that are no date', () => {
  for (const name of ['call.mp3', '20261399.mp3', '2026-02-30.mp3', 'order 120261224991.wav', 'Budget 2026.mp3']) expect(dateIn(name)).toBeNull();
});

test('a title from the name', () => {
  expect(titleOf('client_call-final.mp3')).toBe('client call final');
  expect(titleOf('GMT20261224-150312_Recording.mp4')).toBe('Recording');
  expect(titleOf('Weekly sync-20261224_150312-Meeting Recording.mp4')).toBe('Weekly sync Meeting Recording');
  expect(titleOf('Talk (part 2).mp3')).toBe('Talk (part 2)');
  expect(titleOf('2026-12-24 15-03-12.mp3')).toBe('2026-12-24 15-03-12');
  expect(titleOf('.mp3')).not.toBe('');
});

test('which files it takes', () => {
  expect(['a.MP3', 'b.webm', 'c.d.m4a'].every(isSound)).toBe(true);
  expect(['a.txt', 'mp3', 'x.mp3.exe'].some(isSound)).toBe(false);
});
