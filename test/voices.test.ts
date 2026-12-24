import { expect, it } from 'vitest';
import { Diarizer, HOP, selectFrames, VOICES, type ModelRun } from '../src/voices/diarizer';
import { VoiceTimeline } from '../src/voices/timeline';
import { VoiceTrack, type DiarizerLike } from '../src/voices/voiceTrack';
import type { VoiceBlock } from '../src/types';

/** Says voice 0 wherever the sound is loud, a second and a half at a time, and like the model needs sound after it. */
class Fake implements DiarizerLike {
  audio: number[] = [];
  at = 0;
  accept(s: Float32Array) { for (let i = 0; i < s.length; i++) this.audio.push(s[i]); }
  get ready() { return this.audio.length - this.at >= (144 + 32) * HOP; }
  async step() {
    const out = Uint8Array.from({ length: 144 }, (_, i) => (this.audio[this.at + i * HOP] > 0.1 ? 1 : 0));
    this.at += 144 * HOP;
    return out;
  }
}
const setup = () => {
  const model = new Fake();
  const time = new VoiceTimeline();
  const blocks: VoiceBlock[] = [];
  const track = new VoiceTrack(model, (b) => { blocks.push(b); time.add(b); });
  const play = (from: number, to: number, level: number) => { for (let ms = from; ms < to; ms += 100) track.push(ms, new Float32Array(1600).fill(level)); };
  return { model, time, blocks, track, play };
};

it('voices keep the time they were heard, with long silence left out', async () => {
  const { model, time, track, play } = setup();
  play(0, 60_000, 0);
  play(60_000, 62_000, 0.5);
  play(62_000, 600_000, 0);
  play(600_000, 601_000, 0.5);
  track.finish();
  await track.drain();
  expect(model.audio.length / 16000).toBeLessThan(10);
  expect(time.at(60_050, 61_950)).toBe(0);
  expect(time.at(600_050, 600_950)).toBe(0);
  expect(time.at(59_000, 59_900)).toBeNull();
  expect(time.at(62_050, 62_500)).toBeNull();
  expect(time.at(300_000, 301_000)).toBeNull();
});

it('a track that stops sending still gets its last answer, once', async () => {
  const { model, time, track, play } = setup();
  play(1000, 3000, 0.5);
  for (let ms = 3000; ms < 60_000; ms += 1000) track.idle(ms);
  await track.drain();
  expect(time.at(2500, 3000)).toBe(0);
  expect(model.audio.length / 16000).toBeLessThan(4);
  play(60_000, 61_000, 0.5);
  track.finish();
  await track.drain();
  expect(time.at(60_050, 60_950)).toBe(0);
});

it('two voices at once: the one who was speaking keeps the word', () => {
  const t = new VoiceTimeline();
  t.add({ ms: 0, voices: new Uint8Array(100).fill(0b110) });
  expect(t.at(0, 1000, 2)).toBe(2);
  expect(t.at(0, 1000)).toBe(1);
});

it('the memory stays the same size however long the call is, and gives the model whole windows', async () => {
  const seen: number[] = [];
  const run: ModelRun = async (audio, frames, context, n) => {
    expect(audio).toHaveLength((frames - 1) * HOP + 512);
    expect(context).toHaveLength(n * 512);
    seen.push(n);
    const rows = n + frames / 8;
    return { logits: new Float32Array(rows * 8 * VOICES).map((_, i) => (i % VOICES === 1 ? 3 : -3)), embeds: new Float32Array(rows * 512), silence: new Float32Array(512) };
  };
  const d = new Diarizer(run);
  for (let i = 0; i < 1500; i++) {
    d.accept(new Float32Array(1600));
    while (d.ready) expect([...new Set(await d.step())]).toEqual([2]);
  }
  expect(seen[0]).toBe(0);
  expect(Math.max(...seen)).toBeLessThanOrEqual(264 + 40);
});

it('keeps places for every voice, not only the loudest', () => {
  const probs = Array.from({ length: 400 }, (_, i) => Float32Array.from({ length: VOICES }, (_, v) => (v === (i < 360 ? 0 : 1) ? 0.95 : 0.01)));
  const kept = selectFrames(probs);
  expect(kept).toHaveLength(264);
  expect(kept.filter((i) => i >= 360 && i < 400).length).toBeGreaterThan(20);
});
