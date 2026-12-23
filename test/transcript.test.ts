import { describe, expect, it } from 'vitest';
import type { CallSample } from '../src/names/attribute';
import { isEcho, linesOf, markdown, transcript } from '../src/transcript';
import type { Heard, Track } from '../src/types';

const heard = (track: Track, startMs: number, text: string, every = 300): Heard => {
  const words = text.split(' ').map((w, i) => ({ text: ` ${w}`, ms: startMs + i * every }));
  return { track, startMs, endMs: startMs + words.length * every, words };
};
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
    const lines = linesOf(h, marks(8000, three, [1000, 2800, 'Priya Shah'], [2800, 8000, 'Tom Berg']), []);
    expect(lines.map((l) => l.speaker)).toEqual(['Priya Shah', 'Tom Berg']);
    expect(lines.map((l) => l.text).join(' ')).toBe('I finished the login page yesterday great work I still see a problem');
    expect(lines[0].text.startsWith('I finished the login page')).toBe(true);
  });
  it('a mark that flickers for a moment does not cut a line', () => {
    const h = heard('them', 1000, 'one two three four five six seven eight nine ten');
    const lines = linesOf(h, marks(8000, three, [1000, 2400, 'Priya Shah'], [2400, 2800, 'Tom Berg'], [2800, 8000, 'Priya Shah']), []);
    expect(lines.map((l) => l.speaker)).toEqual(['Priya Shah']);
  });
  it('names nobody when the call window showed nobody talking', () => {
    const h = heard('them', 1000, 'one two three four five');
    expect(linesOf(h, marks(8000, three), [])[0].speaker).toBeNull();
    expect(linesOf(h, [], [])[0].speaker).toBeNull();
    expect(markdown('T', linesOf(h, [], []))).toContain('**Other side** (00:01): one two');
  });
  it('a call of two needs no marks', () => {
    const h = heard('them', 1000, 'one two three four five');
    expect(linesOf(h, marks(8000, ['Sam Lee', 'Priya Shah']), [])[0].speaker).toBe('Priya Shah');
  });
});

describe('echo from the speakers', () => {
  const them = heard('them', 1000, 'the database backup failed twice this week');
  it('leaves out the other side heard by the microphone, and keeps what you said', () => {
    const echo = heard('me', 1200, 'database backup failed twice this');
    const mine = heard('me', 5000, 'let me check the logs this afternoon');
    expect(isEcho(echo, [them])).toBe(true);
    expect(isEcho(mine, [them])).toBe(false);
    expect(transcript([them, echo, mine], [], []).map((l) => l.track)).toEqual(['them', 'me']);
  });
  it('the same words much later are yours', () => expect(isEcho(heard('me', 20_000, 'the database backup failed twice'), [them])).toBe(false));
});
