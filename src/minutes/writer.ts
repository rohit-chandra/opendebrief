// Child process: loads the summary model, writes the minutes of one meeting, and ends, which gives its memory back.

import { setPriority } from 'node:os';
import { open, type Ask } from './llama';
import { headingPrompt, LAYOUTS, type Style } from './styles';
import { DECISION_LABELS, DECISIONS_GRAMMAR, DECISIONS_PROMPT, kept, keptNotes, labelled, MISSED_PROMPT, MOST_DECISIONS, once, parts, PICK_GRAMMAR, picked, pickPrompt, readDecisions, readNotes, readSummary, readTasks, REVIEWED_AT_ONCE, reviewGrammar, reviewPrompt, SUMMARY_GRAMMAR, SUMMARY_PROMPT, SYSTEM, tasksGrammar, tasksPrompt, transcriptPrompt, weighPrompt, wholePrompt, type Meeting, type Decision, type Minutes, type Note, type PartAnswer } from './minutes';

export type ToWriter = { model: string; gpu: boolean; threads: number; meeting: Meeting; style: Style; /** the rest is written: only the notes for this style */ only: boolean };
export type FromWriter = { t: 'loaded'; gpu: string; layers: number; ms: number } | { t: 'part'; part: number; of: number } | { t: 'alive' } | { t: 'done'; minutes: Minutes; ms: number } | { t: 'notes'; notes: Note[][]; ms: number } | { t: 'error'; message: string };

/** characters of transcript the model reads at once: about 4,000 tokens, which a small model still reads closely */
const PART = 14_000;
const CONTEXT = 10_240;

const tell = (m: FromWriter) => new Promise<void>((r) => process.send!(m, () => r()));

async function write({ model: modelPath, gpu, threads, meeting, style, only }: ToWriter): Promise<void> {
  const t0 = Date.now();
  // the computer stays quick for whatever the person does next
  setPriority(10);
  const { chat, grammar, loaded } = await open({ model: modelPath, gpu, threads, context: CONTEXT, system: SYSTEM, alive: () => void tell({ t: 'alive' }) });
  await tell({ t: 'loaded', ...loaded, ms: Date.now() - t0 });
  const forTasks = await grammar(tasksGrammar(meeting.people));
  const forDecisions = await grammar(DECISIONS_GRAMMAR);
  const forSummary = await grammar(SUMMARY_GRAMMAR);

  const cut = parts(meeting.lines, PART);
  const { headings } = LAYOUTS[style];
  const notes: Note[][] = headings.map(() => []);
  /** the notes from one part, in the chat that has read it, or in a new one */
  const note = async (span: [number, number], ask?: Ask) => {
    const found: PartAnswer['decisions'][] = [];
    for (const h of headings) {
      const read = !!ask;
      ask ??= await chat();
      found.push(readNotes(await ask(read ? headingPrompt(h) : `${transcriptPrompt(meeting, span)}\n\n${headingPrompt(h)}`, forDecisions, 350)));
    }
    keptNotes(found, meeting, span).forEach((list, i) => notes[i].push(...list));
  };
  const most = async <T extends Decision>(items: T[], what?: string): Promise<T[]> => {
    if (items.length <= MOST_DECISIONS) return items;
    const ask = await chat();
    const yes = picked(await ask(pickPrompt(items, what), await grammar(PICK_GRAMMAR), 60));
    return items.filter((_, i) => yes.has(i));
  };
  /** a long meeting has many. In a standup each person's count, but one that needs more than one part is none. */
  const chosen = async (): Promise<Note[][]> => {
    const out: Note[][] = [];
    for (const [i, list] of notes.entries()) out.push(LAYOUTS[style].byPerson && cut.length === 1 ? once(list) : await most(once(list), `notes on ${headings[i].ask}`));
    return out;
  };
  if (only) {
    for (const [i, span] of cut.entries()) {
      await tell({ t: 'part', part: i + 1, of: cut.length });
      await note(span);
    }
    return tell({ t: 'notes', notes: await chosen(), ms: Date.now() - t0 });
  }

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
    await note(span, ask);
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
  const decisions = await most(await judged(once(found.decisions), (some) => weighPrompt(some, meeting.lines), 'decided', DECISION_LABELS));
  let { title, summary } = answers[0];
  if (cut.length > 1) {
    await tell({ t: 'part', part: of, of });
    const ask = await chat();
    ({ title, summary } = readSummary(await ask(wholePrompt(meeting, answers), forSummary, 500)));
  }
  await tell({ t: 'done', minutes: { title, summary, tasks, decisions, style, ...(headings.length ? { notes: { [style]: await chosen() } } : {}) }, ms: Date.now() - t0 });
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
