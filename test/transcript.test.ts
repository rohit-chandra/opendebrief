import { describe, expect, it } from 'vitest';
import type { CallSample } from '../src/names/attribute';
import { isEcho, markdown, speakerLabel, Transcript } from '../src/transcript';
import type { Heard, Line, Track } from '../src/types';

const heard = (track: Track, startMs: number, text: string, every = 300): Heard => {
  const words = text.split(' ').map((w, i) => ({ text: ` ${w}`, ms: startMs + i * every }));
  return { track, startMs, endMs: startMs + words.length * every, words };
};
const all = (h: Heard[], samples: CallSample[]): Line[] => {
  const t = new Transcript();
  h.forEach((x) => t.add(x));
  return t.lines(samples);
};
const linesOf = (h: Heard, samples: CallSample[]) => all([h], samples);
/** who the call window marks over time: [from, to, name] */
const marks = (toMs: number, people: string[], ...turns: [number, number, string][]): CallSample[] => {
  const out: CallSample[] = [];
  for (let ms = 0; ms < toMs; ms += 400) out.push({ ms, participants: people, me: 'Sam Lee', most: people.length, speaking: turns.filter(([a, b]) => ms >= a && ms < b).map(([, , n]) => n) });
  return out;
};
const three = ['Sam Lee', 'Priya Shah', 'Tom Berg'];

describe('names on lines', () => {
  it('cuts one stretch of speech where the marked speaker changes', () => {
    const h = heard('them', 1000, 'I finished the login page yesterday great work I still see a problem');
    const lines = linesOf(h, marks(8000, three, [1000, 2800, 'Priya Shah'], [2800, 8000, 'Tom Berg']));
    expect(lines.map((l) => l.speaker)).toEqual(['Priya Shah', 'Tom Berg']);
    expect(lines.map((l) => l.text).join(' ')).toBe('I finished the login page yesterday great work I still see a problem');
    expect(lines[0].text.startsWith('I finished the login page')).toBe(true);
  });
  it('a mark that flickers for a moment does not cut a line', () => {
    const h = heard('them', 1000, 'one two three four five six seven eight nine ten');
    const lines = linesOf(h, marks(8000, three, [1000, 2400, 'Priya Shah'], [2400, 2800, 'Tom Berg'], [2800, 8000, 'Priya Shah']));
    expect(lines.map((l) => l.speaker)).toEqual(['Priya Shah']);
  });
  it('names nobody when the call window showed nobody talking', () => {
    const h = heard('them', 1000, 'one two three four five');
    expect(linesOf(h, marks(8000, three))[0].speaker).toBeNull();
    expect(linesOf(h, [])[0].speaker).toBeNull();
    expect(markdown('T', linesOf(h, []))).toContain('**Other side** (00:01): one two');
  });
  it('a call of two needs no marks', () => {
    const h = heard('them', 1000, 'one two three four five');
    expect(linesOf(h, marks(8000, ['Sam Lee', 'Priya Shah']))[0].speaker).toBe('Priya Shah');
  });
});

describe('echo from the speakers', () => {
  const them = heard('them', 1000, 'the database backup failed twice this week');
  it('leaves out the other side heard by the microphone, and keeps what you said', () => {
    const echo = heard('me', 1200, 'database backup failed twice this');
    const mine = heard('me', 5000, 'let me check the logs this afternoon');
    expect(isEcho(echo, [them])).toBe(true);
    expect(isEcho(mine, [them])).toBe(false);
    expect(all([them, echo, mine], []).map((l) => l.track)).toEqual(['them', 'me']);
  });
  it('the same words much later are yours', () => expect(isEcho(heard('me', 20_000, 'the database backup failed twice'), [them])).toBe(false));
});

describe('voices', () => {
  /** which voice is heard: [from, to, voice], to the end of the last one. Words come out 240 ms after they were said. */
  const voiced = (t: Transcript, ...turns: [number, number, number][]) => {
    const voices = new Uint8Array(Math.max(...turns.map(([, b]) => b)) / 10);
    for (const [a, b, v] of turns) for (let i = a / 10; i < b / 10; i++) voices[i] |= 1 << v;
    t.voices.add({ ms: 0, voices });
  };
  const labels = (lines: Line[]) => lines.map((l) => `${speakerLabel(l)}: ${l.text}`);

  it('cuts a line where the voice changes, and numbers voices in the order they speak', () => {
    const t = new Transcript();
    voiced(t, [0, 1900, 5], [1900, 4000, 2], [10_000, 12_000, 5]);
    t.add(heard('them', 240, 'are you sure about that date yes we ship on Friday morning'));
    t.add(heard('them', 10_240, 'good then I will tell them'));
    expect(labels(t.lines([]))).toEqual(['Speaker 1: are you sure about that date', 'Speaker 2: yes we ship on Friday morning', 'Speaker 1: good then I will tell them']);
  });
  it('a word no voice is clear in goes with the one beside it', () => {
    const t = new Transcript();
    voiced(t, [0, 1200, 0], [1800, 3300, 0]);
    t.add(heard('them', 240, 'one two three four five six seven eight nine ten'));
    expect(t.lines([])).toHaveLength(1);
  });
  it('the line being said changes from nobody to its voice once that is known', () => {
    const t = new Transcript();
    const h = heard('them', 240, 'can you hear me');
    expect(speakerLabel(t.live(h, [])[0])).toBe('Other side');
    voiced(t, [0, 2000, 3]);
    expect(speakerLabel(t.live(h, [])[0])).toBe('Speaker 1');
  });
  it('a voice keeps the name the call window gave it, before and after the window was visible', () => {
    const t = new Transcript();
    voiced(t, [0, 3000, 0], [20_000, 26_000, 0], [40_000, 43_000, 0], [50_000, 53_000, 1]);
    t.add(heard('them', 240, 'one two three four five'));
    t.add(heard('them', 20_240, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen'));
    t.add(heard('them', 40_240, 'one two three four five'));
    t.add(heard('them', 50_240, 'and I am someone else'));
    const lines = t.lines(marks(27_000, three, [20_000, 26_000, 'Priya Shah']));
    expect(lines.map(speakerLabel)).toEqual(['Priya Shah', 'Priya Shah', 'Priya Shah', 'Speaker 2']);
  });
  it('a late mark does not split a person in two', () => {
    const t = new Transcript();
    voiced(t, [0, 4000, 0]);
    t.add(heard('them', 240, 'one two three four five six seven eight nine ten'));
    expect(t.lines(marks(8000, three, [2000, 4000, 'Priya Shah'])).map(speakerLabel)).toEqual(['Priya Shah']);
  });
  it('stays quick in a call of three hours', () => {
    const t = new Transcript();
    const samples = marks(3 * 3_600_000, three, [0, 1e9, 'Priya Shah']);
    for (let ms = 0; ms < 3 * 3_600_000; ms += 6000) t.add(heard('them', ms, 'one two three four five six seven eight nine ten'));
    t.lines(samples);
    const t0 = performance.now();
    t.lines(samples);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
