import { expect, it } from 'vitest';
import { ease, wordsOf } from '../src/ui/writing';

it('has enough words on every line to come round without a gap', () => {
  for (let line = 0; line < 8; line++) {
    const { words, all } = wordsOf(line);
    // two rounds are drawn, so one has to be wider than the picture
    expect(all).toBeGreaterThan(1.1);
    words.forEach(([at, length], i) => expect(words[i + 1]?.[0] ?? all).toBeCloseTo(at + length + 0.018, 9));
  }
  expect(wordsOf(1)).not.toEqual(wordsOf(2));
});

it('goes from one shape to the other without a corner', () => {
  expect([ease(0.3, 0.6, 0), ease(0.3, 0.6, 0.45), ease(0.3, 0.6, 1)].map((x) => Math.round(x * 1000) / 1000)).toEqual([0, 0.5, 1]);
  expect(ease(0.3, 0.6, 0.301)).toBeLessThan(1e-6);
});
