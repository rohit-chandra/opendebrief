// The voice model, in its own process: it must never hold up the live text, and its onnxruntime is another version than
// the speech engine's, which can't share a process with it on Windows.

import { constants, setPriority } from 'node:os';
import type { FromVoices, ToVoices } from '../types';
import { Diarizer, type ModelRun } from './diarizer';
import { VoiceTrack } from './voiceTrack';

// the sound comes first, see engine.ts
setPriority(constants.priority.PRIORITY_BELOW_NORMAL);

const send = (m: FromVoices) => process.send?.(m);
let run: ModelRun | undefined;
let track: VoiceTrack | undefined;
/** messages are handled one after the other; sound that arrives meanwhile waits in the model's own buffer */
let queue = Promise.resolve();

async function load(model: string, threads: number): Promise<ModelRun> {
  const { InferenceSession, Tensor } = await import('onnxruntime-node');
  const session = await InferenceSession.create(model, { intraOpNumThreads: threads, interOpNumThreads: 1, executionProviders: ['cpu'], enableCpuMemArena: false, enableMemPattern: false });
  const count = (n: number) => new Tensor('int64', BigInt64Array.of(BigInt(n)), []);
  return async (audio, frames, context, contextLength) => {
    const out = await session.run({
      'frontend/preemphasized': new Tensor('float32', audio, [1, audio.length]),
      chunk_mel_length: count(frames),
      context_embeds: new Tensor('float32', context, [1, contextLength, 512]),
      context_length: count(contextLength),
    });
    return { logits: out.logits.data as Float32Array, embeds: out.embeds.data as Float32Array, silence: out.silence.data as Float32Array };
  };
}

async function handle(m: ToVoices): Promise<void> {
  if (m.t === 'load') {
    run = await load(m.model, m.threads);
    send({ t: 'loaded' });
  } else if (m.t === 'begin') {
    if (!run) throw new Error('The voice model is not loaded.');
    track = new VoiceTrack(new Diarizer(run), (block) => send({ t: 'voices', block }));
  } else if (m.t === 'audio') {
    track?.push(m.ms, m.samples);
    await track?.drain();
    if (m.tell) send({ t: 'heard', ms: m.ms + m.samples.length / 16 });
  } else if (m.t === 'idle') {
    track?.idle(m.ms);
    await track?.drain();
  } else {
    track?.finish();
    await track?.drain();
    send({ t: 'ended', breaks: track?.breaks });
    track = undefined;
  }
}

process.on('message', (m: ToVoices) => {
  queue = queue.then(() =>
    handle(m).catch((e: unknown) => {
      // its memory of the voices can't be trusted after a failure
      track = undefined;
      send({ t: 'error', message: e instanceof Error ? e.message : String(e) });
      if (m.t === 'end') send({ t: 'ended' });
    }),
  );
});
process.on('disconnect', () => process.exit(0));
