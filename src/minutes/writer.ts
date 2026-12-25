// Child process: loads the summary model, writes the minutes of one meeting, and ends, which gives its memory back.

import { setPriority } from 'node:os';
import { getLlama, LlamaChatSession, resolveChatWrapper, type LlamaGrammar } from 'node-llama-cpp';
import { DECISION_LABELS, DECISIONS_GRAMMAR, DECISIONS_PROMPT, kept, labelled, MISSED_PROMPT, MOST_DECISIONS, once, parts, PICK_GRAMMAR, picked, pickPrompt, readDecisions, readSummary, readTasks, REVIEWED_AT_ONCE, reviewGrammar, reviewPrompt, SUMMARY_GRAMMAR, SUMMARY_PROMPT, SYSTEM, tasksGrammar, tasksPrompt, weighPrompt, wholePrompt, type Meeting, type Minutes, type PartAnswer } from './minutes';

export type ToWriter = { model: string; gpu: boolean; threads: number; meeting: Meeting };
export type FromWriter = { t: 'loaded'; gpu: string; layers: number; ms: number } | { t: 'part'; part: number; of: number } | { t: 'alive' } | { t: 'done'; minutes: Minutes; ms: number } | { t: 'error'; message: string };

/** characters of transcript the model reads at once: about 4,000 tokens, which a small model still reads closely */
const PART = 14_000;
const CONTEXT = 10_240;

const tell = (m: FromWriter) => new Promise<void>((r) => process.send!(m, () => r()));

async function write({ model: modelPath, gpu, threads, meeting }: ToWriter): Promise<void> {
  const t0 = Date.now();
  // the computer stays quick for whatever the person does next
  setPriority(10);
  const llama = await getLlama({ gpu: gpu ? 'auto' : false, build: 'never', skipDownload: true, progressLogs: false, maxThreads: threads });
  const model = await llama.loadModel({ modelPath, gpuLayers: gpu ? { fitContext: { contextSize: CONTEXT } } : 0 });
  const context = await model.createContext({ contextSize: CONTEXT, threads });
  await tell({ t: 'loaded', gpu: String(llama.gpu), layers: model.gpuLayers, ms: Date.now() - t0 });
  const sequence = context.getSequence();
  // these models can think at length before they answer, which takes minutes on a small computer
  const chatWrapper = resolveChatWrapper(model, { customWrapperSettings: { gemma4: { reasoning: false }, qwen: { thoughts: 'discourage' } } });

  const grammar = (g: string) => llama.createGrammar({ grammar: g });
  const forTasks = await grammar(tasksGrammar(meeting.people));
  const forDecisions = await grammar(DECISIONS_GRAMMAR);
  const forSummary = await grammar(SUMMARY_GRAMMAR);
  /** a new chat; each question after the first reuses what was already read */
  const chat = async () => {
    await sequence.clearHistory();
    const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: SYSTEM, chatWrapper });
    let last = 0;
    return (prompt: string, form: LlamaGrammar, maxTokens: number) =>
      session.prompt(prompt, {
        grammar: form,
        maxTokens,
        temperature: 0,
        budgets: { thoughtTokens: 0 },
        onTextChunk: () => {
          if (Date.now() - last < 5000) return;
          last = Date.now();
          void tell({ t: 'alive' });
        },
      });
  };

  const cut = parts(meeting.lines, PART);
  const of = cut.length + (cut.length > 1 ? 1 : 0);
  const answers: PartAnswer[] = [];
  const found: Pick<Minutes, 'tasks' | 'decisions'> = { tasks: [], decisions: [] };
  for (const [i, span] of cut.entries()) {
    await tell({ t: 'part', part: i + 1, of });
    const ask = await chat();
    const tasks = readTasks(await ask(tasksPrompt(meeting, span), forTasks, 1200));
    tasks.push(...readTasks(await ask(MISSED_PROMPT, forTasks, 600)));
    const decisions = readDecisions(await ask(DECISIONS_PROMPT, forDecisions, 500));
    const a = { tasks, decisions, ...readSummary(await ask(SUMMARY_PROMPT, forSummary, 400)) };
    answers.push(a);
    const k = kept(a, meeting, span);
    found.tasks.push(...k.tasks);
    found.decisions.push(...k.decisions);
  }
  const judged = async <T>(items: T[], prompt: (some: T[]) => string, label: string, labels?: readonly string[]): Promise<T[]> => {
    const out: T[] = [];
    for (let i = 0; i < items.length; i += REVIEWED_AT_ONCE) {
      const some = items.slice(i, i + REVIEWED_AT_ONCE);
      const ask = await chat();
      const yes = labelled(await ask(prompt(some), await grammar(reviewGrammar(some.length, labels)), 100), label);
      out.push(...some.filter((_, k) => yes.has(k)));
    }
    return out;
  };
  const tasks = await judged(once(found.tasks), (some) => reviewPrompt(some, meeting.lines), 'task');
  let decisions = await judged(once(found.decisions), (some) => weighPrompt(some, meeting.lines), 'decided', DECISION_LABELS);
  if (decisions.length > MOST_DECISIONS) {
    const ask = await chat();
    const yes = picked(await ask(pickPrompt(decisions), await grammar(PICK_GRAMMAR), 60));
    decisions = decisions.filter((_, i) => yes.has(i));
  }
  let { title, summary } = answers[0];
  if (cut.length > 1) {
    await tell({ t: 'part', part: of, of });
    const ask = await chat();
    ({ title, summary } = readSummary(await ask(wholePrompt(meeting, answers), forSummary, 500)));
  }
  await tell({ t: 'done', minutes: { title, summary, tasks, decisions }, ms: Date.now() - t0 });
}

process.once('message', (m: ToWriter) => {
  write(m).then(
    () => process.exit(0),
    async (e: Error) => {
      await tell({ t: 'error', message: e.message });
      process.exit(1);
    },
  );
});
// the app is gone: nobody is waiting for this any more
process.on('disconnect', () => process.exit(0));
