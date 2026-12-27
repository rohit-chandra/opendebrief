// Child process: loads the summary model, writes the minutes of one meeting, and ends, which gives its memory back.

import { setPriority } from 'node:os';
import type { Line } from '../types';
import { open } from './llama';
import { DECISION_LABELS, DECISIONS_GRAMMAR, DECISIONS_PROMPT, besideNote, isTask, kept, labelled, MISSED_PROMPT, MOST_DECISIONS, notesOf, once, parts, PICK_GRAMMAR, picked, pickPrompt, POINT_GRAMMAR, pointOf, pointPrompt, readDecisions, readPoint, readSummary, readTasks, SAID_LABELS, saidPrompt, REVIEWED_AT_ONCE, reviewGrammar, SUMMARY_GRAMMAR, summaryPrompt, SYSTEM, tasksGrammar, tasksPrompt, weighPrompt, wholePrompt, type Meeting, type Minutes, type PartAnswer, type Point, type Task } from './minutes';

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
  const { chat, grammar, loaded } = await open({ model: modelPath, gpu, threads, context: CONTEXT, system: SYSTEM, alive: () => void tell({ t: 'alive' }) });
  await tell({ t: 'loaded', ...loaded, ms: Date.now() - t0 });
  const forTasks = await grammar(tasksGrammar(meeting.people));
  const forDecisions = await grammar(DECISIONS_GRAMMAR);
  const forSummary = await grammar(SUMMARY_GRAMMAR);
  const forPoint = await grammar(POINT_GRAMMAR);

  const cut = parts(meeting.lines, PART);
  const notes = notesOf(meeting, cut);
  const points: Point[] = [];
  const of = cut.length + (cut.length > 1 ? 1 : 0);
  const answers: PartAnswer[] = [];
  const found: Pick<Minutes, 'tasks' | 'decisions'> = { tasks: [], decisions: [] };
  for (const [i, span] of cut.entries()) {
    await tell({ t: 'part', part: i + 1, of });
    const ask = await chat();
    const tasks = readTasks(await ask(tasksPrompt(meeting, span), forTasks, 1200));
    tasks.push(...readTasks(await ask(MISSED_PROMPT, forTasks, 600)));
    const decisions = readDecisions(await ask(DECISIONS_PROMPT, forDecisions, 500));
    // your own notes, one by one: each gets an answer, whatever else the model finds important
    for (const n of notes[i]) points.push(pointOf(n, readPoint(await ask(pointPrompt(meeting, n), forPoint, 160)), meeting, span));
    const a = { tasks, decisions, ...readSummary(await ask(summaryPrompt(notes[i]), forSummary, 400)) };
    answers.push(a);
    const k = kept(a, meeting, span);
    found.tasks.push(...k.tasks);
    found.decisions.push(...k.decisions);
  }
  const judged = async <T>(items: T[], prompt: (some: T[]) => string, yes: readonly string[], labels: readonly string[]): Promise<T[]> => {
    const out: T[] = [];
    for (let i = 0; i < items.length; i += REVIEWED_AT_ONCE) {
      const some = items.slice(i, i + REVIEWED_AT_ONCE);
      const ask = await chat();
      const stay = labelled(await ask(prompt(some), await grammar(reviewGrammar(some.length, labels)), 100), yes);
      out.push(...some.filter((_, k) => stay.has(k)));
    }
    return out;
  };
  const forLine = await grammar(reviewGrammar(1, SAID_LABELS));
  const words = new Map<Line, string>();
  const judge = async (l: Line) => {
    if (!words.has(l)) words.set(l, (await (await chat())(saidPrompt(l), forLine, 20)).split('. ')[1]?.trim() ?? '');
    return words.get(l)!;
  };
  const tasks: Task[] = [];
  for (const t of once(found.tasks)) if (await isTask(t.line, meeting.lines, judge)) tasks.push(t);
  let decisions = await judged(once(found.decisions), (some) => weighPrompt(some, meeting.lines), ['decided'], DECISION_LABELS);
  if (decisions.length > MOST_DECISIONS) {
    const ask = await chat();
    const yes = picked(await ask(pickPrompt(decisions), await grammar(PICK_GRAMMAR), 60));
    decisions = decisions.filter((d, i) => yes.has(i) || besideNote(d, points));
  }
  let { title, summary } = answers[0];
  if (cut.length > 1) {
    await tell({ t: 'part', part: of, of });
    const ask = await chat();
    ({ title, summary } = readSummary(await ask(wholePrompt(meeting, answers, points), forSummary, 500)));
  }
  await tell({ t: 'done', minutes: { title, summary, tasks, decisions, ...(points.length ? { points } : {}) }, ms: Date.now() - t0 });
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
