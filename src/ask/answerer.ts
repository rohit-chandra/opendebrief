// Child process: loads the summary model and answers questions about past meetings, one after the other. It stays loaded
// for the next question until the app ends it. It never sees the meetings, only the passages the app found.

import { open, type Model } from '../minutes/llama';
import { AIM_GRAMMAR, aimPrompt, answerGrammar, SYSTEM } from './ask';

export type ToAnswerer = { t: 'load'; model: string; gpu: boolean; threads: number } | { t: 'aim'; id: number; question: string } | { t: 'answer'; id: number; prompt: string; sources: number } | { t: 'stop' };
export type FromAnswerer = { t: 'loaded'; gpu: string; layers: number; ms: number } | { t: 'alive' } | { t: 'aim'; id: number; text: string } | { t: 'text'; id: number; text: string } | { t: 'done'; id: number; text: string } | { t: 'error'; message: string };

const CONTEXT = 6144;
const tell = (m: FromAnswerer) => new Promise<void>((r) => process.send!(m, () => r()));

let model: Promise<Model>;
/** ends the answer that nobody waits for any more */
let stopped = new AbortController();
async function handle(m: Exclude<ToAnswerer, { t: 'stop' }>, signal: AbortSignal): Promise<void> {
  if (m.t === 'load') {
    const t0 = Date.now();
    model = open({ ...m, context: CONTEXT, system: SYSTEM, alive: () => void tell({ t: 'alive' }) });
    return tell({ t: 'loaded', ...(await model).loaded, ms: Date.now() - t0 });
  }
  const { chat, grammar } = await model;
  if (signal.aborted) return;
  const ask = await chat();
  if (m.t === 'aim') return tell({ t: 'aim', id: m.id, text: await ask(aimPrompt(m.question), await grammar(AIM_GRAMMAR), 120, { signal }) });
  let text = '';
  const all = await ask(m.prompt, await grammar(answerGrammar(m.sources)), 220, { signal, onText: (more) => void tell({ t: 'text', id: m.id, text: (text += more) }) });
  return tell({ t: 'done', id: m.id, text: all });
}

let last = Promise.resolve();
process.on('message', (m: ToAnswerer) => {
  if (m.t === 'stop') {
    stopped.abort();
    stopped = new AbortController();
    return;
  }
  const { signal } = stopped;
  last = last.then(() => handle(m, signal)).catch(async (e: Error) => {
    if (signal.aborted && m.t !== 'load') return;
    await tell({ t: 'error', message: e.message });
    process.exit(1);
  });
});
// the app is gone, or doesn't need this any more
process.on('disconnect', () => process.exit(0));
