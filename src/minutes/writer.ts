// Child process: loads the summary model, writes the minutes of one meeting, and ends, which gives its memory back.

import { setPriority } from 'node:os';
import type { Line } from '../types';
import { open, type Ask } from './llama';
import { besideNote, DECISION_LABELS, DECISIONS_GRAMMAR, DECISIONS_PROMPT, highlightsGrammar, highlightsPrompt, isTask, kept, keptNotes, labelled, MISSED_PROMPT, MOST_DECISIONS, notesOf, once, parts, PICK_GRAMMAR, picked, pickPrompt, POINT_GRAMMAR, pointOf, pointPrompt, readDecisions, readNotes, readPoint, readSummary, readTasks, REVIEWED_AT_ONCE, reviewGrammar, SAID_LABELS, saidPrompt, settled, stretches, SUMMARY_GRAMMAR, SUMMARY_PROMPT, summaryPrompt, SYSTEM, tasksGrammar, tasksPrompt, transcriptPrompt, weighPrompt, wholePrompt, type Decision, type Found, type Meeting, type Minutes, type PartAnswer, type Point, type StyleNote, type Task } from './minutes';
import { headingPrompt, LAYOUTS, type Style } from './styles';

export type ToWriter = { model: string; gpu: boolean; threads: number; meeting: Meeting; style: Style; /** the rest is written: only the notes for this style */ only: boolean };
export type FromWriter = { t: 'loaded'; gpu: string; layers: number; ms: number } | { t: 'part'; part: number; of: number } | { t: 'alive' } | { t: 'done'; minutes: Minutes; ms: number } | { t: 'notes'; notes: StyleNote[][]; ms: number } | { t: 'error'; message: string };

/** characters of transcript the model reads at once: about 4,000 tokens, which a small model still reads closely */
const PART = 14_000;
const CONTEXT = 10_240;
const MOST_NOTES = 3;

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
  const forPoint = await grammar(POINT_GRAMMAR);

  const cut = parts(meeting.lines, PART);
  const { headings } = LAYOUTS[style];
  const forStyle: StyleNote[][] = headings.map(() => []);
  /** the notes from one part, in the chat that has read it, or in a new one */
  const note = async (span: [number, number], ask?: Ask) => {
    const found: PartAnswer['decisions'][] = [];
    for (const h of headings) {
      const read = !!ask;
      ask ??= await chat();
      found.push(readNotes(await ask(read ? headingPrompt(h) : `${transcriptPrompt(meeting, span)}\n\n${headingPrompt(h)}`, forDecisions, 350)));
    }
    keptNotes(found, meeting, span).forEach((list, i) => forStyle[i].push(...list));
  };
  const most = async <T extends Decision>(items: T[], what?: string, always: (item: T) => boolean = () => false): Promise<T[]> => {
    if (items.length <= MOST_DECISIONS) return items;
    const ask = await chat();
    const yes = picked(await ask(pickPrompt(items, what), await grammar(PICK_GRAMMAR), 60));
    return items.filter((_, i) => yes.has(i) || always(items[i]));
  };
  /** a long meeting has many. In a standup each person's count, but one that needs more than one part is none. */
  const chosen = async (): Promise<StyleNote[][]> => {
    const out: StyleNote[][] = [];
    for (const [i, list] of forStyle.entries()) out.push(LAYOUTS[style].byPerson && cut.length === 1 ? once(list) : await most(once(list), `notes on ${headings[i].ask}`));
    return out;
  };
  if (only) {
    for (const [i, span] of cut.entries()) {
      await tell({ t: 'part', part: i + 1, of: cut.length });
      await note(span);
    }
    return tell({ t: 'notes', notes: await chosen(), ms: Date.now() - t0 });
  }

  const notes = notesOf(meeting, cut);
  const points: Point[] = [];
  const of = cut.length + (cut.length > 1 ? 1 : 0);
  const answers: PartAnswer[] = [];
  const highlights: Decision[] = [];
  const found: { tasks: Found[]; decisions: Decision[] } = { tasks: [], decisions: [] };
  for (const [i, span] of cut.entries()) {
    await tell({ t: 'part', part: i + 1, of });
    const ask = await chat();
    const tasks = readTasks(await ask(tasksPrompt(meeting, span), forTasks, 1200));
    tasks.push(...readTasks(await ask(MISSED_PROMPT, forTasks, 600)));
    const decisions = readDecisions(await ask(DECISIONS_PROMPT, forDecisions, 500));
    // your own notes, one by one: each gets an answer, whatever else the model finds important
    for (const n of notes[i]) points.push(pointOf(n, readPoint(await ask(pointPrompt(meeting, n), forPoint, 160)), meeting, span));
    const a = { tasks, decisions, ...readSummary(await ask(summaryPrompt(notes[i]), forSummary, 400)) };
    const { spans, points: room } = stretches(meeting.lines, span, cut.length);
    for (const stretch of spans) highlights.push(...keptNotes([readNotes(await ask(highlightsPrompt(stretch, room, notes[i]), await grammar(highlightsGrammar(room)), 60 * room))], meeting, stretch)[0]);
    answers.push(a);
    // the answers about many notes of your own leave too little room in this chat
    await note(span, notes[i].length > MOST_NOTES ? undefined : ask);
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
  for (const t of once(settled(found.tasks))) if (await isTask(t.line, meeting.lines, judge)) tasks.push(t);
  const decisions = await most(await judged(once(found.decisions), (some) => weighPrompt(some, meeting.lines), ['decided'], DECISION_LABELS), undefined, (d) => besideNote(d, points));
  let { title, summary } = answers[0];
  if (cut.length > 1) {
    await tell({ t: 'part', part: of, of });
    const ask = await chat();
    ({ title, summary } = readSummary(await ask(wholePrompt(meeting, answers, points), forSummary, 500)));
  }
  await tell({ t: 'done', minutes: { title, summary, ...(highlights.length ? { highlights: once(highlights) } : {}), tasks, decisions, style, ...(points.length ? { points } : {}), ...(headings.length ? { notes: { [style]: await chosen() } } : {}) }, ms: Date.now() - t0 });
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
