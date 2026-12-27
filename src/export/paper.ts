// What an exported meeting says, before it becomes a page or a Word file. Someone reads it who was not there and doesn't
// have the app, so "You" becomes the user's name wherever it is certain.

import { board, byPerson, highlightsOf, ownerLabel, styleNotes, styleOf, type Minutes, type Task } from '../minutes/minutes';
import { LAYOUTS } from '../minutes/styles';
import { talkTime } from '../talk';
import { clock, speakerLabel } from '../transcript';
import type { Line } from '../types';
import { length, time } from '../ui/when';

export const FORMATS = ['docx', 'pdf'] as const;
export type Format = (typeof FORMATS)[number];
/** which parts the user wants in it */
export interface Parts {
  summary: boolean;
  transcript: boolean;
}

/** 0: you. 1 to 4: the others, as in the app. null: nobody known */
export type Hue = 0 | 1 | 2 | 3 | 4 | null;
/** the hues of the app, darker, so that a name can be read on white paper */
export const INK = ['0a7f74', '6a55e0', '1a6fb0', '9440d0', '0e7a8d'] as const;
export const NOBODY_INK = '667085';

export interface Turn {
  who: string;
  hue: Hue;
  said: { at: string; text: string }[];
}
/** What one person has: only tasks, or in a standup what they have done, do next and are stuck on */
export interface Step {
  title: string | null;
  /** with something to tick */
  tasks: boolean;
  items: { text: string; due: string | null }[];
}
export interface Paper {
  title: string;
  /** when it was, and how long */
  facts: string;
  /** share: of everybody's talking, 0 to 1 */
  people: { name: string; hue: Hue; share: number }[];
  /** who spoke when: from and to are parts of the meeting, 0 to 1 */
  ribbon: { from: number; to: number; hue: Hue }[];
  summary: {
    /** the key highlights */
    points: string[];
    /** what the meeting's style has beside the tasks, such as "Concerns" in a client call */
    notes: { title: string; items: string[] }[];
    byPerson: boolean;
    people: { name: string; hue: Hue; steps: Step[] }[];
    decisions: string[];
    /** who "you" is in the texts */
    you: string | null;
  } | null;
  turns: Turn[] | null;
}

export interface Source {
  title: string | null;
  startedAt: number;
  lines: readonly Line[];
  minutes: Minutes | null;
  /** the user's name, or nothing */
  me: string;
}

const NOT_HEARD = 'Other side';

export function paper(m: Source, parts: Parts): Paper {
  const me = m.me.trim();
  const called = (who: string) => (who === 'You' && me ? me : who);
  const hues = new Map<string, Hue>([['You', 0], [NOT_HEARD, null]]);
  const hue = (who: string): Hue => {
    if (!hues.has(who)) hues.set(who, (((hues.size - 2) % 4) + 1) as Hue);
    return hues.get(who)!;
  };
  const end = m.lines.reduce((ms, l) => Math.max(ms, l.endMs), 0);
  const ribbon = m.lines.map((l) => ({ from: l.startMs / (end || 1), to: l.endMs / (end || 1), hue: hue(speakerLabel(l)) }));
  const shares = new Map(talkTime(m.lines).map((t) => [t.who, t.share]));
  const people = [...new Set(m.lines.map(speakerLabel))].filter((p) => p !== NOT_HEARD).map((p) => ({ name: called(p), hue: hue(p), share: shares.get(p) ?? 0 }));
  const at = new Date(m.startedAt);
  const date = at.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const facts = [date, time(m.startedAt), ...(end ? [length(end).replace('Under', 'under')] : [])].join(' · ');

  const min = parts.summary ? m.minutes : null;
  // null: the notes for its style aren't written yet, so it has the tasks like any meeting
  const notes = min && styleNotes(min);
  const layout = min && LAYOUTS[styleOf(min)];
  const standup = !!layout?.byPerson && !!notes;
  const points = min ? highlightsOf(min).map((h) => h.text) : [];
  const texts = min ? [...points, ...min.decisions.map((d) => d.text), ...min.tasks.map((t) => t.text), ...(notes ?? []).flat().map((n) => n.text)].join('\n') : '';
  const turns: Turn[] = [];
  if (parts.transcript)
    for (const l of m.lines) {
      const who = speakerLabel(l);
      const said = { at: clock(l.startMs), text: l.text };
      const last = turns.at(-1);
      if (last?.who === called(who)) last.said.push(said);
      else turns.push({ who: called(who), hue: hue(who), said: [said] });
    }
  const person = (who: string | null) => ({ name: called(ownerLabel(who)), hue: who === null ? null : hue(who) });
  const plain = (t: Task) => ({ text: t.text, due: t.due });
  return {
    title: m.title || m.minutes?.title || 'Meeting',
    facts,
    people,
    ribbon,
    summary: min && {
      points,
      notes: standup || !notes ? [] : layout!.headings.map((h, i) => ({ title: h.title, items: notes[i].map((n) => n.text) })).filter((n) => n.items.length),
      byPerson: standup,
      people: standup
        ? board(min, notes, m.lines).map((p) => {
            const [done, ...others] = layout.headings.map((h, i): Step => ({ title: h.title, tasks: false, items: p.notes[i].map((n) => ({ text: n.text, due: null })) }));
            return { ...person(p.who), steps: [done, { title: 'Next', tasks: true, items: p.tasks.map(plain) }, ...others].filter((s) => s.items.length) };
          })
        : byPerson(min.tasks).map((p) => ({ ...person(p.owner), steps: [{ title: null, tasks: true, items: p.tasks.map(plain) }] })),
      decisions: min.decisions.map((d) => d.text),
      // in a text, "you" is also an ordinary word, so it is explained and not replaced
      you: me && /(?<![\p{L}\p{N}])You(?![\p{L}\p{N}])/u.test(texts) ? me : null,
    },
    turns: parts.transcript ? turns : null,
  };
}

/** What stands in the circle beside a name: "PS" for Priya Shah, "2" for Speaker 2, nothing for nobody */
export function initials(name: string): string {
  const speaker = /^Speaker (\d+)$/.exec(name);
  if (speaker) return speaker[1];
  const words = name.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+/u, '')).filter(Boolean);
  const first = (w?: string) => (w ? [...w][0].toUpperCase() : '');
  return first(words[0]) + (words.length > 1 ? first(words.at(-1)) : '');
}

export const fine = (p: Paper): string => `Made with OpenDebrief. The words were written down by a speech model${p.summary ? ', and the summary by a language model' : ''}, so there can be mistakes.`;

/** A name that Windows, macOS and Linux all take for a file */
export function fileName(title: string, startedAt: number, format: Format): string {
  const d = new Date(startedAt);
  const two = (n: number) => String(n).padStart(2, '0');
  const plain = title.replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]+/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^[.\s]+/, '');
  // cut between whole characters: a file's name can have 255 bytes
  let short = plain;
  while (new TextEncoder().encode(short).length > 150) short = [...short].slice(0, -1).join('');
  short = short.trim();
  return `${short || 'Meeting'} ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.${format}`;
}
