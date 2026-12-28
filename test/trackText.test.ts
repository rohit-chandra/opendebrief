import { expect, it } from 'vitest';
import { TrackText, join } from '../src/engine/trackText';
import type { Heard } from '../src/types';

/** Loud samples are speech; the "model" writes one word per 400 ms of speech, at the time it was given it. deaf: from this many windows on, the pause detector hears nothing. */
function setup(deaf = Infinity) {
  let loud = false;
  let windows = 0;
  let given = 0;
  let words: number[] = [];
  const finals: Heard[] = [];
  const t = new TrackText(
    'them',
    { acceptWaveform: (s) => void (loud = ++windows < deaf && s.some((x) => x > 0.1)), isDetected: () => loud, isEmpty: () => true, pop() {}, reset() {} },
    {
      accept(s) {
        for (let i = 0; i < s.length; i += 160) {
          if (s[i] > 0.4 && (!words.length || given - words.at(-1)! >= 6400 - 80)) words.push(given);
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
  /** speech rises and falls: 200 ms of each */
  const talk = (from: number, to: number) => { for (let ms = from; ms < to; ms += 100) t.push(ms, new Float32Array(1600).fill(ms % 400 < 200 ? 0.5 : 0.02)); };
  return { t, finals, play, talk };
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

it('clear speech is written down also when the pause detector stops hearing it', () => {
  const { t, finals, play, talk } = setup(300);
  talk(0, 8000);
  play(8000, 13_000, 0);
  // the detector went deaf at 9.6 s
  talk(13_000, 43_000);
  play(43_000, 46_000, 0);
  t.finish();
  const late = finals.filter((f) => f.startMs > 12_000);
  expect(late[0].startMs).toBeLessThan(13_500);
  expect(late.at(-1)!.endMs).toBeGreaterThan(42_000);
  expect(late.flatMap((f) => f.words).length).toBeGreaterThan(65);
});

it('a steady hum that the pause detector calls silence keeps the model busy for its first seconds at most', () => {
  const { t, play, talk } = setup(300);
  talk(0, 8000);
  play(8000, 13_000, 0);
  let given = 0;
  for (let ms = 13_000; ms < 60_000; ms += 100) given += t.push(ms, new Float32Array(1600).fill(0.3));
  expect(given).toBeLessThan(5);
});

it('a mark that the model writes like a word goes with the word before it', () => {
  const tokens = [' Yes', ' ,', ' of', ' course', ' .'];
  const finals: Heard[] = [];
  const t = new TrackText(
    'them',
    { acceptWaveform() {}, isDetected: () => true, isEmpty: () => true, pop() {}, reset() {} },
    { accept() {}, result: () => ({ tokens, timestamps: tokens.map((_, i) => 0.5 + i * 0.2) }), reset() {} },
    { partial() {}, final: (h) => finals.push(h) },
  );
  t.push(0, new Float32Array(16_000));
  t.finish();
  expect(join(finals[0].words)).toBe('Yes, of course.');
  expect(finals[0].words).toHaveLength(3);
});

it('when the model changes its mind about words that a line already has, none is written twice or lost', () => {
  let said: [string, number][] = [];
  let loud = false;
  const finals: Heard[] = [];
  const t = new TrackText(
    'them',
    { acceptWaveform: (s) => void (loud = s.some((x) => x > 0.1)), isDetected: () => loud, isEmpty: () => true, pop() {}, reset() {} },
    { accept() {}, result: () => ({ tokens: said.map(([w]) => w), timestamps: said.map(([, at]) => at) }), reset() { said = []; } },
    { partial() {}, final: (h) => finals.push(h) },
  );
  const play = (from: number, to: number, level: number) => { for (let ms = from; ms < to; ms += 100) t.push(ms, new Float32Array(1600).fill(level)); };
  play(0, 1000, 0.5);
  said = [[' Open', 0.6], [' De', 0.9], ['brief', 1.1]];
  play(1000, 1200, 0.5);
  play(1200, 2700, 0);
  // the run goes on, and the first words are now one piece
  said = [[' OpenDebrief', 0.6], [' is', 3.1], [' here', 3.4]];
  play(2700, 3500, 0.5);
  play(3500, 7000, 0);
  expect(finals.map((h) => join(h.words))).toEqual(['Open Debrief', 'is here']);
});

it('another model can take over in the middle of a line, or of a long talk, with no word lost or doubled', () => {
  const words = (switchAt: number[]) => {
    const { t, finals, play } = setup();
    let from = 0;
    for (const at of [...switchAt, 40_000]) {
      play(from, at, 0.5);
      if (at < 40_000) t.restart();
      from = at;
    }
    t.finish();
    return finals.flatMap((f) => f.words.map((w) => w.ms));
  };
  const usual = words([]).length;
  for (const at of [3000, 11_900, 26_000, 33_300]) {
    const got = words([at]);
    expect(Math.abs(got.length - usual)).toBeLessThanOrEqual(1);
    for (let i = 1; i < got.length; i++) expect(got[i] - got[i - 1]).toBeGreaterThan(200);
    for (let i = 1; i < got.length; i++) expect(got[i] - got[i - 1]).toBeLessThan(800);
  }
});

it('a model that takes over in a pause changes nothing', () => {
  const { t, finals, play } = setup();
  play(0, 2000, 0.5);
  play(2000, 6000, 0);
  t.restart();
  play(6000, 8000, 0.5);
  t.finish();
  expect(finals).toHaveLength(2);
  expect(Math.abs(finals[1].startMs - 6000)).toBeLessThan(60);
});
