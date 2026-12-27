// Finds words in past meetings, and the passages that may answer a question. No model and no files in here.

import type { Minutes } from '../minutes/minutes';
import { lineAt, type Note } from '../notes';
import { speakerLabel } from '../transcript';
import type { Line } from '../types';
import { fold, forms, marks, telling, termsOf, UNSPACED, type Term } from './words';

export interface Meeting {
  dir: string;
  startedAt: number;
  title: string | null;
  people: string[];
  lines: Line[];
  minutes: Minutes | null;
  notes?: Note[];
}
/** line: something somebody said. note: what the user jotted down. The others come from the meeting's summary. */
export type Kind = 'line' | 'note' | 'task' | 'decision' | 'summary';
interface Entry {
  kind: Kind;
  text: string;
  /** who said it, or who has the task */
  who: string | null;
  /** the line of the transcript that it is, or comes from */
  line: number | null;
  folded: string;
}
/** a meeting made ready for searching */
export interface Doc {
  dir: string;
  startedAt: number;
  title: string | null;
  people: string[];
  lines: Line[];
  /** title and people */
  head: string;
  /** one for each line, in order, and then what the summary says */
  entries: Entry[];
}

export function prepare(m: Meeting): Doc {
  const { dir, startedAt, title, people, lines, minutes, notes = [] } = m;
  const entry = (kind: Kind, text: string, who: string | null, line: number | null): Entry => ({ kind, text, who, line: line !== null && lines[line] ? line : null, folded: fold(`${who ?? ''} ${text}`) });
  return {
    dir,
    startedAt,
    title,
    people,
    lines,
    head: fold(`${title ?? ''} ${people.join(' ')}`),
    entries: [
      ...lines.map((l, i) => entry('line', l.text, speakerLabel(l), i)),
      // with what was said about it, once the summary has that
      ...notes.map((n) => {
        const p = minutes?.points?.find((x) => x.ms === n.ms && x.note === n.text);
        return entry('note', p?.text ? `${n.text}: ${p.text}` : n.text, null, p?.line ?? lineAt(lines, n.ms));
      }),
      ...(minutes ? [...minutes.decisions.map((d) => entry('decision', d.text, null, d.line)), ...minutes.tasks.map((t) => entry('task', t.due ? `${t.text} (${t.due})` : t.text, t.owner, t.line)), ...(minutes.summary ? [entry('summary', minutes.summary, null, null)] : [])] : []),
    ],
  };
}

export interface Hit {
  kind: Kind;
  text: string;
  who: string | null;
  line: number | null;
  /** when it was said, in ms from the start of the meeting */
  ms: number | null;
  /** what to highlight in the text, as [from, to) */
  marks: [number, number][];
}
export interface Found {
  dir: string;
  title: string | null;
  startedAt: number;
  people: string[];
  hits: Hit[];
  /** how many more there are in this meeting */
  more: number;
}
export interface Results {
  meetings: Found[];
  /** meetings that are not in the list any more, because it got long */
  more: number;
  /** no meeting has all the words: these have some of them */
  partly: boolean;
}

const MOST_MEETINGS = 30;
const MOST_HITS = 3;
/** a long summary is cut to this, around the first word that was found */
const MOST_TEXT = 220;

const count = (mask: number) => {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
};
/** which of the terms are in the text, as bits */
const has = (folded: string, terms: readonly Term[]): number => terms.reduce((mask, t, i) => (folded.includes(t) ? mask | (1 << i) : mask), 0);
/** the same, when each word has several forms */
const hasForm = (folded: string, words: readonly Term[][]): number => words.reduce((mask, w, i) => (w.some((t) => folded.includes(t)) ? mask | (1 << i) : mask), 0);

/** The meetings that have all these words, wherever in the meeting they are. Newest first, but a line with all of them comes before. */
export function search(docs: readonly Doc[], query: string): Results {
  const all = termsOf(query).slice(0, 30);
  if (!all.length) return { meetings: [], more: 0, partly: false };
  const some = telling(all);
  const terms = some.length ? some : all;
  const rows = docs.flatMap((doc) => {
    const head = has(doc.head, terms);
    let mask = head;
    let best = count(head);
    const hits: { e: Entry; n: number }[] = [];
    for (const e of doc.entries) {
      const m = has(e.folded, terms);
      if (!m) continue;
      mask |= m;
      hits.push({ e, n: count(m) });
      best = Math.max(best, count(m));
    }
    return mask ? [{ doc, hits, best, n: count(mask) }] : [];
  });
  const most = rows.reduce((n, r) => Math.max(n, r.n), 0);
  // a name in the title or among the people alone would list every line that this person said
  const kept = rows.filter((r) => r.n === most).sort((a, b) => Number(b.best === most) - Number(a.best === most) || b.doc.startedAt - a.doc.startedAt);
  return {
    meetings: kept.slice(0, MOST_MEETINGS).map(({ doc, hits, best }) => {
      const good = hits.filter((h) => h.n === Math.max(...hits.map((x) => x.n)));
      // what the words are in, rather than who said it
      const said = good.filter(({ e }) => has(fold(e.text), terms));
      const list = said.length ? said : best > count(has(doc.head, terms)) ? good : [];
      return { dir: doc.dir, title: doc.title, startedAt: doc.startedAt, people: doc.people, hits: list.slice(0, MOST_HITS).map(({ e }) => hit(doc, e, terms)), more: Math.max(0, list.length - MOST_HITS) };
    }),
    more: Math.max(0, kept.length - MOST_MEETINGS),
    partly: most < terms.length,
  };
}

function hit(doc: Doc, e: Entry, terms: readonly Term[]): Hit {
  const text = excerpt(e.text, marks(e.text, terms)[0]?.[0] ?? 0, MOST_TEXT);
  return { kind: e.kind, text, who: e.who, line: e.line, ms: e.line === null ? null : doc.lines[e.line].startMs, marks: marks(text, terms) };
}

/** at most this much of a text, with the place in it that matters */
function excerpt(text: string, at: number, most: number): string {
  if (text.length <= most) return text;
  const from = at < most / 2 ? 0 : text.lastIndexOf(' ', at - most / 3) + 1 || at;
  const to = text.length - from <= most ? text.length : Math.max(text.lastIndexOf(' ', from + most), from + Math.floor(most / 2));
  return `${from ? '…' : ''}${text.slice(from, to)}${to < text.length ? '…' : ''}`;
}

/** What a question is about, beyond its own words */
export interface Aim {
  /** other words that may have been used for it */
  words: string[];
  about: 'tasks' | 'decisions' | 'meeting' | 'other';
  /** only meetings that began in here, [from, to); latest: only the newest meeting */
  time: { from: number; to: number } | null;
  latest: boolean;
  /** the question is about the person asking */
  mine: boolean;
}
/** Lines of one meeting that follow each other, or an item from its summary */
export interface Passage {
  doc: Doc;
  /** shown: the text, or the part of a long speech that matters here */
  entries: (Entry & { shown: string })[];
}

/** a word that the question didn't have, but that may mean the same */
const GUESS = 0.45;
/** all guessed words together count less than the best real one: a small model also guesses wrong */
const REACH = 0.7;
/** the words of a question can be spread over what several people say */
const FALLOFF = [1, 0.75, 0.55, 0.4];
/** the title says what all of a meeting is about, also where nobody says the word */
const TITLED = 0.6;
/** a long speech has many words in it by chance */
const LONG = 1500;
/** what the summary says was already found to matter */
const NOTED = 1.25;
/** somebody takes something on. English: in other languages the summary's tasks still count */
const TAKES = /\b(I('ll| will| can|'m going to| have to| need to)|let me)\b/i;
const PIECE = 6;
const BEFORE = 2;
const AFTER = 4;
/** somebody can speak for minutes: more than this of one line isn't read */
const MOST_LINE = 500;
/** and less of a line that is there only because it is beside another one */
const MOST_BESIDE = 200;

/** what a line takes of the model's room, in letters. Languages without spaces need more of it for each letter. */
const cost = (e: Entry, room: number) => Math.min(e.text.length, room) * (UNSPACED.test(e.text) ? 2 : 1) + 20;

/** The passages most likely to answer the question, best first, up to this many characters. */
export function passages(docs: readonly Doc[], question: string, aim: Aim, most: number): Passage[] {
  let pool = aim.time ? docs.filter((d) => d.startedAt >= aim.time!.from && d.startedAt < aim.time!.to) : [...docs];
  if (aim.latest && pool.length) pool = [pool.reduce((a, b) => (b.startedAt > a.startedAt ? b : a))];
  const own = telling(termsOf(question)).slice(0, 14).map(forms);
  const guessed = telling(termsOf(aim.words.join(' '))).map(forms).filter((g) => !own.flat().some((o) => g.some((t) => t.startsWith(o) || o.startsWith(t)))).slice(0, 14);
  const terms = [...own, ...guessed];
  const total = pool.reduce((n, d) => n + d.entries.length, 0);
  const masks = pool.map((d) => d.entries.map((e) => hasForm(e.folded, terms)));
  const titles = pool.map((d) => hasForm(d.head, terms));
  const weights = terms.map((_, i) => {
    let n = 0;
    for (const list of masks) for (const m of list) if (m & (1 << i)) n++;
    for (const m of titles) if (m & (1 << i)) n++;
    return n ? Math.log(1 + total / n) * (i < own.length ? 1 : GUESS) : 0;
  });
  const cap = weights.slice(0, own.length).reduce((a, b) => Math.max(a, b), 0) * REACH || Infinity;

  type Scored = { d: number; i: number; score: number };
  const scored: Scored[] = [];
  pool.forEach((doc, d) => {
    const titled = titles[d];
    const said = doc.lines.length;
    doc.entries.forEach((e, i) => {
      let real = 0;
      let guess = 0;
      weights.forEach((w, t) => {
        if (!w) return;
        const bit = 1 << t;
        let near = masks[d][i] & bit ? 1 : 0;
        if (e.kind === 'line') for (let k = 1; k < FALLOFF.length && FALLOFF[k] > near; k++) if ((i - k >= 0 && masks[d][i - k] & bit) || (i + k < said && masks[d][i + k] & bit)) near = FALLOFF[k];
        near = Math.max(near, titled & bit ? TITLED : 0);
        if (t < own.length) real += w * near;
        else guess += w * near;
      });
      let score = real + Math.min(guess, cap);
      if (e.kind === 'line' && aim.about === 'tasks' && TAKES.test(e.text) && (!aim.mine || e.who === 'You')) score = score * 1.4 + 1;
      if (e.kind === 'line') score /= 1 + e.text.length / LONG;
      else score *= NOTED;
      if ((aim.about === 'tasks' && e.kind === 'task') || (aim.about === 'decisions' && e.kind === 'decision') || (aim.about === 'meeting' && e.kind === 'summary')) score = score * 1.4 + 1;
      if (aim.mine && e.who === 'You') score *= 1.3;
      if (score > 0) scored.push({ d, i, score });
    });
  });
  scored.sort((a, b) => b.score - a.score || pool[b.d].startedAt - pool[a.d].startedAt || a.i - b.i);

  // each hit brings the lines around it, because the answer often comes after the words of the question
  const parts = terms.filter((_, i) => weights[i]).flat();
  const room = (d: number, i: number) => (pool[d].entries[i].kind !== 'line' || masks[d][i] ? MOST_LINE : MOST_BESIDE);
  const shown = (d: number, i: number) => {
    const e = pool[d].entries[i];
    return { ...e, shown: excerpt(e.text, marks(e.text, parts)[0]?.[0] ?? 0, room(d, i)) };
  };
  const taken = pool.map(() => new Map<number, number>());
  let size = 0;
  const floor = (scored[0]?.score ?? 0) * 0.3;
  for (const s of scored) {
    if (s.score < floor || size >= most) break;
    const doc = pool[s.d];
    const line = doc.entries[s.i].kind === 'line';
    const from = line ? Math.max(0, s.i - BEFORE) : s.i;
    const to = line ? Math.min(doc.lines.length - 1, s.i + AFTER) : s.i;
    for (let i = from; i <= to; i++) {
      if (taken[s.d].has(i)) continue;
      size += cost(doc.entries[i], room(s.d, i));
      taken[s.d].set(i, s.score);
    }
  }
  // "what was the last meeting about?" has no words to look for: then what the meetings say of themselves, newest first
  if (!own.length || aim.about === 'meeting') {
    const newest = pool.map((_, d) => d).sort((a, b) => pool[b].startedAt - pool[a].startedAt);
    const add = (d: number, i: number) => {
      if (size >= most || taken[d].has(i)) return;
      size += cost(pool[d].entries[i], room(d, i));
      taken[d].set(i, 0);
    };
    const wanted: Record<Aim['about'], Kind[]> = { tasks: ['task'], decisions: ['decision'], meeting: ['summary', 'decision'], other: ['summary', 'decision', 'task'] };
    for (const kind of wanted[aim.about]) for (const d of newest) pool[d].entries.forEach((e, i) => e.kind === kind && !(aim.mine && kind === 'task' && e.who !== 'You') && add(d, i));
    if (aim.about !== 'tasks')
      for (const d of newest) {
        // a few pieces from all of the meeting, so that its end is in it too
        const { length } = pool[d].lines;
        const pieces = Math.max(1, Math.ceil(length / PIECE));
        const some = Math.min(pieces, 8);
        for (let k = 0; k < some; k++) for (let i = Math.floor((k * pieces) / some) * PIECE, end = Math.min(length, i + PIECE); i < end; i++) add(d, i);
      }
  }
  const out: (Passage & { score: number })[] = [];
  taken.forEach((some, d) => {
    let last = -2;
    for (const i of [...some.keys()].sort((a, b) => a - b)) {
      const e = pool[d].entries[i];
      const p = out.at(-1);
      if (p && p.doc === pool[d] && i === last + 1 && e.kind === 'line') {
        p.entries.push(shown(d, i));
        p.score = Math.max(p.score, some.get(i)!);
      } else out.push({ doc: pool[d], entries: [shown(d, i)], score: some.get(i)! });
      last = i;
    }
  });
  return out.sort((a, b) => b.score - a.score).map(({ doc, entries }) => ({ doc, entries }));
}
