import { expect, test } from 'vitest';
import { RATE, Resampler } from '../src/reader/resample';
import { Timeline } from '../src/reader/timeline';

const tone = (hz: number, rate: number, seconds: number) => Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
function all(rate: number, samples: Float32Array, piece: number): Float32Array {
  const r = new Resampler(rate);
  const out: number[] = [];
  for (let i = 0; i < samples.length; i += piece) out.push(...r.push(samples.subarray(i, i + piece)));
  return Float32Array.from([...out, ...r.end()]);
}

test.each([8000, 11_025, 16_000, 22_050, 24_000, 32_000, 44_100, 48_000, 96_000])('%i samples a second become 16,000, in time and in tune', (rate) => {
  const out = all(rate, tone(440, rate, 1), 1013);
  expect(out).toHaveLength(RATE);
  const want = tone(440, RATE, 1);
  const off = out.map((x, i) => x - want[i]).subarray(200, RATE - 200);
  expect(rms(off)).toBeLessThan(0.005);
});

test('what is too high for it is gone, not somewhere else', () => {
  expect(rms(all(48_000, tone(11_000, 48_000, 1), 960).subarray(200, RATE - 200))).toBeLessThan(0.003);
});

async function played(pieces: [at: number, seconds: number][], late: boolean): Promise<number[]> {
  const out: number[] = [];
  const t = new Timeline(async (ms, samples) => {
    expect(ms).toBe((out.length / RATE) * 1000);
    out.push(...samples);
  }, late);
  for (const [at, seconds] of pieces) await t.push(at, RATE, new Float32Array(Math.round(seconds * RATE)).fill(1));
  await t.end();
  return out;
}
const sum = (x: number[]) => x.reduce((a, b) => a + b, 0) / RATE;

test('a hole in the file is silence, and what comes twice is taken once', async () => {
  const hole = await played([[0, 1.5], [4, 1]], true);
  expect(hole.length / RATE).toBeCloseTo(5, 3);
  expect(sum(hole)).toBeCloseTo(2.5, 3);
  expect((await played([[0, 1], [0.5, 1]], true)).length / RATE).toBeCloseTo(1.5, 3);
  expect((await played([[-0.5, 1]], true)).length / RATE).toBeCloseTo(0.5, 3);
});

test('a clock that does not begin at 0 or jumps by hours makes no hours of silence', async () => {
  expect((await played([[1_798_000_000, 1], [1_798_000_001, 1]], false)).length / RATE).toBeCloseTo(2, 3);
  expect((await played([[0, 1], [90_000, 1]], true)).length / RATE).toBeCloseTo(2, 3);
  // but our own recordings can begin with silence
  expect((await played([[30, 1]], true)).length / RATE).toBeCloseTo(31, 3);
});
