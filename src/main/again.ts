// Another transcript for a meeting that has one. The old one is never lost: with its summary it goes to "earlier" in the meeting's
// folder, and can be brought back.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import * as path from 'node:path';
import { sameLine, withNames } from '../again';
import { markdown } from '../transcript';
import type { Task } from '../minutes/minutes';
import type { Line } from '../types';
import { replaceFile } from './folder';
import { isLine } from './history';

/** what belongs to one transcript. The summary does, because it points to its lines */
const FILES = ['transcript.json', 'transcript.md', 'minutes.json', 'minutes.md'];

const saved = (dir: string): Record<string, unknown> => {
  try {
    const x: unknown = JSON.parse(readFileSync(path.join(dir, 'transcript.json'), 'utf8'));
    if (x && typeof x === 'object') return x as Record<string, unknown>;
  } catch {
    /* the recording broke off before there was one */
  }
  return {};
};
const linesIn = (dir: string): Line[] => {
  const { lines } = saved(dir);
  return Array.isArray(lines) ? lines.filter(isLine) : [];
};

const box = (dir: string) => path.join(dir, 'earlier');
const kept = (dir: string): number[] => {
  try {
    return readdirSync(box(dir)).filter((n) => /^\d+$/.test(n)).map(Number).sort((a, b) => a - b);
  } catch {
    return [];
  }
};
export const hasEarlier = (dir: string): boolean => kept(dir).length > 0;

function copy(from: string, to: string): void {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  for (const f of FILES) if (existsSync(path.join(from, f))) copyFileSync(path.join(from, f), path.join(to, f));
}

/** Tickets are made once and stay, whichever transcript is used. Only the line each came from has another number. */
function moveTickets(dir: string, was: readonly Line[], now: readonly Line[]): void {
  const file = path.join(dir, 'tickets.json');
  if (!existsSync(file)) return;
  const tickets = JSON.parse(readFileSync(file, 'utf8')) as unknown;
  if (!Array.isArray(tickets)) return;
  replaceFile(file, JSON.stringify(tickets.map((t: { line?: unknown }) => (Number.isInteger(t?.line) ? { ...t, line: sameLine(was, t.line as number, now) ?? t.line } : t)), null, 2));
}

/** heading: for a transcript.md that has none yet */
export function putTranscript(dir: string, lines: readonly Line[], heading: string, startedAt: number, callTitle: string | null): Line[] {
  const was = linesIn(dir);
  const now = withNames(was, lines);
  const md = path.join(dir, 'transcript.md');
  const title = (existsSync(md) && /^# (.+)$/m.exec(readFileSync(md, 'utf8'))?.[1]) || heading;
  if (FILES.some((f) => existsSync(path.join(dir, f)))) {
    // complete before it counts, so a crash never leaves half of one
    const next = path.join(box(dir), String((kept(dir).at(-1) ?? 0) + 1));
    copy(dir, `${next}.tmp`);
    renameSync(`${next}.tmp`, next);
  }
  // first the summary goes, because it would point to the wrong lines
  for (const f of ['minutes.json', 'minutes.md']) rmSync(path.join(dir, f), { force: true });
  replaceFile(path.join(dir, 'transcript.json'), JSON.stringify({ callTitle, startedAt: new Date(startedAt).toISOString(), ...saved(dir), lines: now }, null, 2));
  replaceFile(md, markdown(title, now));
  moveTickets(dir, was, now);
  return now;
}

/** The tasks that were discarded with the transcript before, at the lines of the one there is now: its summary leaves them out too */
export function discardedEarlier(dir: string): Task[] {
  const n = kept(dir).findLast((k) => existsSync(path.join(box(dir), String(k), 'minutes.json')));
  if (n === undefined) return [];
  const from = path.join(box(dir), String(n));
  try {
    const { discarded } = JSON.parse(readFileSync(path.join(from, 'minutes.json'), 'utf8')) as { discarded?: Task[] };
    const was = linesIn(from);
    const now = linesIn(dir);
    return (discarded ?? []).flatMap((t) => {
      const line = sameLine(was, t.line, now);
      return line === null ? [] : [{ ...t, line }];
    });
  } catch {
    return [];
  }
}

/** The transcript before this one and its summary come back, and this one takes their place in "earlier". */
export function bringBack(dir: string): void {
  const n = kept(dir).at(-1);
  if (n === undefined) return;
  const from = path.join(box(dir), String(n));
  const was = linesIn(dir);
  copy(dir, `${from}.tmp`);
  for (const f of [...FILES].reverse()) {
    if (existsSync(path.join(from, f))) replaceFile(path.join(dir, f), readFileSync(path.join(from, f), 'utf8'));
    else rmSync(path.join(dir, f), { force: true });
  }
  moveTickets(dir, was, linesIn(dir));
  rmSync(from, { recursive: true });
  renameSync(`${from}.tmp`, from);
}
