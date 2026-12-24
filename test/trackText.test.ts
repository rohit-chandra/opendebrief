import { expect, it } from 'vitest';
import { TrackText, join } from '../src/engine/trackText';
import type { Heard } from '../src/types';

/** Loud samples are speech; the "model" writes one word per 400 ms of speech, at the time it was given it. */
function setup() {
  let loud = false;
  let given = 0;
  let words: number[] = [];
  const finals: Heard[] = [];
  const t = new TrackText(
    'them',
    { acceptWaveform: (s) => void (loud = s[0] > 0.1), isDetected: () => loud, isEmpty: () => true, pop() {}, reset() {} },
    {
      accept(s) {
        for (let i = 0; i < s.length; i += 160) {
          if (s[i] > 0.1 && (!words.length || given - words.at(-1)! >= 6400 - 80)) words.push(given);
          given += Math.min(160, s.length - i);
        }
      },
      result: () => ({ tokens: words.map((_, i) => ` w${i}`), timestamps: words.map((w) => w / 16000) }),
      reset() { given = 0; words = []; },
    },
    { partial() {}, final: (h) => finals.push(h) },
  );
  /** audio from..to in ms, in 100 ms pieces */
  const play = (from: number, to: number, level: number) => { for (let ms = from; ms < to; ms += 100) t.push(ms, new Float32Array(1600).fill(level)); };
  return { t, finals, play };
}

it('a pause ends a line, and words keep the time they were said', () => {
  const { finals, play } = setup();
  play(0, 5000, 0);
  play(5000, 7000, 0.5);
  play(7000, 12000, 0);
  play(12000, 13000, 0.5);
  play(13000, 16000, 0);
  expect(finals).toHaveLength(2);
  expect(Math.abs(finals[0].startMs - 5000)).toBeLessThan(60);
  expect(Math.abs(finals[1].startMs - 12000)).toBeLessThan(60);
});

it('a track that sends nothing while the computer is silent still ends its line, and later words keep their time', () => {
  const { t, finals, play } = setup();
  play(1000, 3000, 0.5);
  t.idle(6500);
  expect(finals).toHaveLength(1);
  play(60_000, 61_000, 0.5);
  t.finish();
  expect(finals).toHaveLength(2);
  expect(Math.abs(finals[1].startMs - 60_000)).toBeLessThan(60);
});

it('someone who never pauses still gets lines, with no word lost or doubled', () => {
  const { t, finals, play } = setup();
  play(0, 60_000, 0.5);
  t.finish();
  expect(finals.length).toBeGreaterThan(1);
  const words = finals.map((f) => join(f.words)).join(' ').split(' ');
  expect(words).toEqual(words.map((_, i) => `w${i}`));
  expect(Math.max(...finals.map((f) => f.endMs - f.startMs))).toBeLessThan(27_000);
});

it('a short break in the sound does not end the line', () => {
  const { t, finals, play } = setup();
  play(0, 3000, 0.5);
  play(3300, 5000, 0.5);
  t.finish();
  expect(finals).toHaveLength(1);
});

it('a line cut while someone talks ends with a whole word', () => {
  // each word comes in two pieces; the second one comes with the next word's sound
  let given = 0;
  let tokens: string[] = [];
  const finals: Heard[] = [];
  const t = new TrackText(
    'them',
    { acceptWaveform() {}, isDetected: () => true, isEmpty: () => true, pop() {}, reset() {} },
    {
      accept(s) {
        given += s.length;
        while (tokens.length < given / 4800) tokens.push(tokens.length % 2 ? 'end' : ` word${tokens.length / 2}`);
      },
      result: () => ({ tokens, timestamps: tokens.map((_, i) => (i * 4800) / 16000) }),
      reset() { given = 0; tokens = []; },
    },
    { partial() {}, final: (h) => finals.push(h) },
  );
  for (let ms = 0; ms < 90_000; ms += 100) t.push(ms, new Float32Array(1600).fill(0.5));
  t.finish();
  expect(finals.length).toBeGreaterThan(2);
  const words = finals.map((f) => join(f.words)).join(' ').split(' ');
  expect(words.slice(0, -1)).toEqual(words.slice(0, -1).map((_, i) => `word${i}end`));
});
