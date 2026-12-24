// Which of up to eight voices is heard at each moment, live. The model (NVIDIA Nemotron 3 Diarization) sees
// 1.4 seconds of new sound at a time, together with a memory of what each voice sounded like so far; keeping that memory is
// what this file does. Ported from sherpa-onnx (nemotron-diarization.cc, Apache-2.0, Copyright (c) 2026 Xiaomi
// Corporation, Copyright (c) 2026 Pingfeng Luo), changed to TypeScript and to its live use only.

export const VOICES = 8;
/** one answer per this many samples: 10 ms */
export const HOP = 160;
const HIDDEN = 512;
/** answers per embedding */
const FACTOR = 8;
const FFT = 512;
const WIN = 400;
const PRE = Math.fround(0.97);
/** embeddings kept of the voices heard so far, and of the latest sound. The publisher's live settings (step 9, latest 264)
 * cost 2.5 times as much and were no better on the recordings tried; these keep a modest computer free for the text. */
const CACHE = 264;
const FIFO = 40;
const UPDATE = 100;
/** embeddings per step, and the ones after them that are only looked at */
const CHUNK = 18;
const AHEAD = 4;
const HISTORY = (Math.floor(FFT / 2 / HOP) + 1) * HOP;
const WINDOW_FRAMES = (CHUNK + AHEAD) * FACTOR;

export interface ModelRun {
  (audio: Float32Array, frames: number, context: Float32Array, contextLength: number): Promise<{ logits: Float32Array; embeds: Float32Array; silence: Float32Array }>;
}

/** silence that must follow the last sound before its answer comes out */
export const TAIL_SAMPLES = WINDOW_FRAMES * HOP + WIN;

export class Diarizer {
  private audio: Float32Array = new Float32Array(0);
  private offset = 0;
  private started = false;
  private readonly memory = new VoiceMemory();

  constructor(private readonly run: ModelRun) {}

  accept(samples: Float32Array): void {
    this.audio = concat(this.audio, samples);
  }

  private get windowSamples(): number {
    return this.started ? WINDOW_FRAMES * HOP + WIN - FFT / 2 : (WINDOW_FRAMES - 1) * HOP + WIN / 2;
  }
  get ready(): boolean {
    return this.audio.length - this.offset >= this.windowSamples;
  }

  /** The next 1440 ms: for each 10 ms, bit i is set while voice i is heard. */
  async step(): Promise<Uint8Array> {
    const available = this.windowSamples;
    const frames = Math.floor(available / HOP);
    const history = Math.min(this.offset, HISTORY);
    const window = prepare(this.audio.subarray(this.offset - history, this.offset + available), history / HOP, frames);
    const context = this.memory.size;
    const { logits, embeds, silence } = await this.run(window, frames, this.memory.context, context);
    const out = new Uint8Array(CHUNK * FACTOR);
    for (let f = 0; f < out.length; f++) for (let v = 0; v < VOICES; v++) if (logits[(context * FACTOR + f) * VOICES + v] > 0) out[f] |= 1 << v;
    this.memory.update(embeds, logits, silence);
    this.offset += CHUNK * FACTOR * HOP;
    this.started = true;
    if (this.offset > HISTORY) {
      this.audio = this.audio.slice(this.offset - HISTORY);
      this.offset = HISTORY;
    }
    return out;
  }
}

/** Pre-emphasis, over a window that starts half an FFT before its first frame. */
function prepare(samples: Float32Array, firstFrame: number, frames: number): Float32Array {
  const start = firstFrame * HOP - FFT / 2;
  const window = new Float32Array((frames - 1) * HOP + FFT);
  const end = Math.min(samples.length, start + window.length);
  for (let i = Math.max(0, start); i < end; i++) window[i - start] = samples[i] - Math.fround(PRE * (i ? samples[i - 1] : 0));
  return window;
}

class VoiceMemory {
  context: Float32Array = new Float32Array(0);
  private cached = 0;
  /** how likely each voice was in each cached embedding */
  private saved: Float32Array[] = [];

  get size(): number {
    return this.context.length / HIDDEN;
  }

  update(embeds: Float32Array, logits: Float32Array, silence: Float32Array): void {
    const end = this.size + CHUNK;
    const fifo = end - this.cached;
    if (fifo <= FIFO) {
      this.context = concat(this.context, embeds.subarray(this.size * HIDDEN, end * HIDDEN));
      return;
    }
    const candidates = this.cached + Math.min(fifo, Math.max(UPDATE, fifo - FIFO));
    if (candidates <= CACHE) {
      this.context = embeds.slice(0, end * HIDDEN);
      this.cached = candidates;
      return;
    }
    const probs = this.saved.slice();
    for (let frame = probs.length; frame < candidates; frame++) {
      const p = new Float32Array(VOICES);
      for (let sub = 0; sub < FACTOR; sub++) for (let v = 0; v < VOICES; v++) p[v] += 1 / (1 + Math.exp(-logits[(frame * FACTOR + sub) * VOICES + v])) / FACTOR;
      probs.push(p);
    }
    const kept = selectFrames(probs);
    const next = new Float32Array((CACHE + end - candidates) * HIDDEN);
    this.saved = kept.map((frame, slot) => {
      const pad = frame === candidates;
      next.set(pad ? silence : embeds.subarray(frame * HIDDEN, (frame + 1) * HIDDEN), slot * HIDDEN);
      return pad ? new Float32Array(VOICES) : probs[frame];
    });
    next.set(embeds.subarray(candidates * HIDDEN, end * HIDDEN), CACHE * HIDDEN);
    this.context = next;
    this.cached = CACHE;
  }
}

/** The embeddings worth remembering: for each voice those where it is clearest and alone. An index equal to probs.length is silence. */
export function selectFrames(probs: readonly Float32Array[]): number[] {
  const count = probs.length;
  const stride = count + 1;
  const scores = new Float32Array(VOICES * stride).fill(-Infinity);
  const boost = Math.log(2);
  const budget = CACHE / VOICES - 1;
  probs.forEach((p, frame) => {
    const others = Array.from(p, (x) => Math.log(Math.max(0.25, 1 - x)));
    const sum = others.reduce((a, b) => a + b, 0);
    for (let v = 0; v < VOICES; v++) if (p[v] > 0.5) scores[v * stride + frame] = Math.log(p[v]) - others[v] + sum + boost;
  });
  const higher = (a: number, b: number) => (scores[a] === scores[b] ? a - b : scores[a] > scores[b] ? -1 : 1);
  for (let v = 0; v < VOICES; v++) {
    const base = v * stride;
    const positive = scores.subarray(base, base + count).filter((s) => s > 0).length;
    for (let frame = 0; frame < count; frame++) {
      if (positive >= Math.floor(budget / 2) && scores[base + frame] <= 0) scores[base + frame] = -Infinity;
      else if (frame >= CACHE) scores[base + frame] += 0.05;
    }
    const order = Array.from({ length: count }, (_, i) => base + i).sort(higher);
    order.slice(0, Math.floor((budget * 3) / 2)).forEach((i, rank) => {
      scores[i] += rank < Math.floor((budget * 3) / 4) ? 3 * boost : boost;
    });
    // each voice also keeps one place for silence
    scores[base + count] = Infinity;
  }
  const last = scores.length;
  const order = Array.from({ length: last }, (_, i) => i).sort(higher).slice(0, CACHE);
  while (order.length < CACHE) order.push(last);
  return order
    .map((i) => (i === last || scores[i] === -Infinity ? last : i))
    .sort((a, b) => a - b)
    .map((i) => (i === last ? count : i % stride));
}

export function concat(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}
