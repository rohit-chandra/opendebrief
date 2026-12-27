// Runs in a window that nobody sees, because only Chromium can decode all these files. It gets at the files only by asking the
// main process for pieces of them, and a broken or hostile file can harm nothing but this sandbox.

import { ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, CustomSource, Input, OggOutputFormat, Output, StreamTarget, type InputAudioTrack } from 'mediabunny';
import type { ReaderBridge, ReaderJob } from './job';
import { RATE } from './resample';
import { Timeline } from './timeline';

const main = (window as unknown as { reader: ReaderBridge }).reader;

const open = async (file: number, size: number): Promise<InputAudioTrack | null> => {
  const source = new CustomSource({ getSize: () => size, read: (start, end) => main.read(file, start, end), prefetchProfile: 'fileSystem', handleUnhandledError: (e) => main.failed(String(e)) });
  const track = await new Input({ formats: ALL_FORMATS, source }).getPrimaryAudioTrack();
  return track && (await track.canDecode()) ? track : null;
};

function mono(s: AudioSample): Float32Array<ArrayBuffer> {
  const out = new Float32Array(s.numberOfFrames);
  const one = new Float32Array(s.numberOfFrames);
  for (let c = 0; c < s.numberOfChannels; c++) {
    s.copyTo(one, { planeIndex: c, format: 'f32-planar' });
    for (let i = 0; i < out.length; i++) out[i] += one[i] / s.numberOfChannels;
  }
  return out;
}

/** How loud the file is at evenly spread moments, for its picture. */
async function picture(tracks: InputAudioTrack[], seconds: number, bars: number): Promise<void> {
  const at = Array.from({ length: bars }, (_, i) => ((i + 0.5) / bars) * seconds);
  const loud = new Array<number>(bars).fill(0);
  for (const t of tracks) {
    let i = 0;
    for await (const s of new AudioSampleSink(t).samplesAtTimestamps(at)) {
      if (s) {
        const x = mono(s);
        loud[i] = Math.max(loud[i], Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / Math.max(1, x.length)));
        s.close();
      }
      if (++i % 12 === 0) await main.picture(loud);
    }
  }
  await main.picture(loud);
}

async function run(job: ReaderJob): Promise<void> {
  const tracks: { track: InputAudioTrack; file: number }[] = [];
  for (const [file, f] of job.files.entries()) {
    const track = await open(file, f.size).catch(() => null);
    if (track) tracks.push({ track, file });
  }
  const lengths = await Promise.all(tracks.map((t) => t.track.computeDuration()));
  await main.opened(tracks.map((t) => t.file), Math.max(0, ...lengths));
  if (!tracks.length) return;
  if (job.bars) return picture(tracks.map((t) => t.track), Math.max(...lengths), job.bars);

  let keep: { source: AudioSampleSource; output: Output } | undefined;
  if (job.keep) {
    const source = new AudioSampleSource({ codec: 'opus', bitrate: 32_000 });
    const output = new Output({ format: new OggOutputFormat(), target: new StreamTarget(new WritableStream({ write: (c) => main.write(c.position, c.data) }), { chunked: true }) });
    output.addAudioTrack(source);
    await output.start();
    keep = { source, output };
  }
  // both tracks go on side by side, the call's a second before the microphone's
  const runs = tracks.map(({ track, file }) => {
    const ready: { ms: number; samples: Float32Array }[] = [];
    const line = new Timeline(async (ms, samples) => void ready.push({ ms, samples }), !job.keep);
    return { file, ready, line, samples: new AudioSampleSink(track).samples(), over: false };
  });
  while (runs.some((r) => !r.over || r.ready.length)) {
    for (const r of runs) {
      while (!r.ready.length && !r.over) {
        const { value: s, done } = await r.samples.next();
        if (done) {
          r.over = true;
          await r.line.end();
        } else {
          await r.line.push(s.timestamp, s.sampleRate, mono(s));
          s.close();
        }
      }
      const piece = r.ready.shift();
      if (!piece) continue;
      if (keep) {
        const s = new AudioSample({ data: piece.samples as Float32Array<ArrayBuffer>, format: 'f32', numberOfChannels: 1, sampleRate: RATE, timestamp: piece.ms / 1000 });
        await keep.source.add(s);
        s.close();
      }
      // answers only when the models want more
      await main.sound(r.file, piece.ms, piece.samples);
    }
  }
  await keep?.output.finalize();
}

main.onJob((job) => void run(job).then(() => main.done(), (e: unknown) => main.failed(e instanceof Error ? e.message : String(e))));
