import { describe, expect, it } from 'vitest';
import { percent, spoken, talkTime } from '../src/talk';
import type { Line } from '../src/types';

const line = (startMs: number, endMs: number, more: Partial<Line> = {}): Line => ({ track: 'them', startMs, endMs, speaker: null, text: 'x', ...more });
const short = (lines: Line[]) => talkTime(lines).map((t) => [t.who, t.ms, t.share]);

describe('talk time', () => {
  it('adds up the lines of each person, the longest first', () => {
    const lines = [line(0, 1000, { track: 'me' }), line(1000, 4000, { speaker: 'Priya Shah' }), line(4000, 5000, { voice: 2 }), line(5000, 8000, { speaker: 'Priya Shah' }), line(9000, 11_000)];
    expect(short(lines)).toEqual([['Priya Shah', 6000, 0.6], ['Other side', 2000, 0.2], ['You', 1000, 0.1], ['Speaker 2', 1000, 0.1]]);
    expect(talkTime(lines)[0].spans).toEqual([{ from: 1000, to: 4000, line: 1 }, { from: 5000, to: 8000, line: 3 }]);
  });

  it('counts two people at once for both, but one person never twice', () => {
    // the user was heard on both tracks, and their name was corrected
    expect(short([line(0, 4000, { track: 'me' }), line(2000, 3000, { speaker: 'You' }), line(3000, 7000, { speaker: 'You' }), line(6000, 13_000, { speaker: 'Tom Berg' })])).toEqual([['You', 7000, 0.5], ['Tom Berg', 7000, 0.5]]);
  });

  it('follows a corrected name', () => {
    const lines = [line(0, 1000, { voice: 1 }), line(1000, 2000, { voice: 2 })];
    lines[1].speaker = 'Speaker 1';
    expect(short(lines)).toEqual([['Speaker 1', 2000, 1]]);
  });

  it('has nobody without lines, and no share without time', () => {
    expect(talkTime([])).toEqual([]);
    expect(short([line(5, 5)])).toEqual([['Other side', 0, 0]]);
    expect(short([line(9, 5)])).toEqual([['Other side', 0, 0]]);
  });

  it('is said in few words', () => {
    expect([0, 200, 45_000, 59_700, 192_000, 599_700, 24 * 60_000, 3_840_000].map(spoken)).toEqual(['0 s', '1 s', '45 s', '1 min', '3 min 12 s', '10 min', '24 min', '1 h 4 min']);
    expect([0, 0.004, 0.01, 0.336, 1].map(percent)).toEqual(['0%', 'under 1%', '1%', '34%', '100%']);
  });
});
