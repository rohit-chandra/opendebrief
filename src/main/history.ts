// The meetings recorded so far, read from the folders they left. There is no list kept anywhere else, so a folder that
// its owner renames, moves away or deletes is right the next time the list is opened.

import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { speakerLabel } from '../transcript';
import type { Note } from '../notes';
import type { Line } from '../types';
import { readNotes } from './notes';

/** one row of the list */
export interface PastMeeting {
  dir: string;
  /** when the recording began, in ms since 1970 */
  startedAt: number;
  /** until the last word */
  lengthMs: number;
  /** who was heard, first come first; an unnamed other side is left out */
  people: string[];
  /** the meeting's title in the call app, or else the one that minutes gave it */
  title: string | null;
  /** what it came to: the first sentence of its summary. Without one, how it began: the first real sentence */
  about: string;
  /** missing: the recording broke off before anything was written down */
  text: 'some' | 'none' | 'missing';
}
export type OldMeeting = PastMeeting & { lines: Line[]; notes: Note[] };

const FOLDER = /^(\d{4})-(\d\d)-(\d\d) (\d\d)\.(\d\d)\.(\d\d)$/;

/** the local time in the name that session.ts gives a folder */
export function folderTime(name: string): number | null {
  const m = FOLDER.exec(name);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  return new Date(y, mo - 1, d, h, mi, s).getTime();
}

export const isLine = (l: unknown): l is Line => {
  const x = l as Partial<Line> | null;
  return !!x && typeof x.text === 'string' && Number.isFinite(x.startMs) && Number.isFinite(x.endMs) && (x.track === 'me' || x.track === 'them') && (x.speaker === null || typeof x.speaker === 'string');
};

/** The first thing said that is more than a hello. */
function firstWords(lines: readonly Line[]): string {
  const text = (lines.find((l) => l.text.split(/\s+/).length > 4) ?? lines[0])?.text ?? '';
  return text.length > 160 ? `${text.slice(0, 160).trimEnd()}…` : text;
}

/** the first sentence of a text, which can have a "3.5" or an "e.g." in it */
const firstSentence = (text: string): string => /^.*?[.!?。！？](?=\s+[\p{Lu}\p{N}\p{Lo}]|\s*$)/su.exec(text.trim())?.[0] ?? text.trim();

const json = async (file: string): Promise<Record<string, unknown> | null> => {
  try {
    const x: unknown = JSON.parse(await fs.readFile(file, 'utf8'));
    return x && typeof x === 'object' ? (x as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/** null: this folder is not a meeting's, or is gone */
export async function readMeeting(dir: string): Promise<OldMeeting | null> {
  const [saved, minutes] = await Promise.all([json(path.join(dir, 'transcript.json')), json(path.join(dir, 'minutes.json'))]);
  if (!saved && !(await fs.stat(dir).catch(() => null))) return null;
  const ours = saved && Array.isArray(saved.lines) ? saved : null;
  const said = typeof ours?.startedAt === 'string' ? Date.parse(ours.startedAt) : NaN;
  const startedAt = Number.isNaN(said) ? folderTime(path.basename(dir)) : said;
  if (startedAt === null) return null;
  const lines = ours ? (ours.lines as unknown[]).filter(isLine) : [];
  return {
    dir,
    startedAt,
    lengthMs: lines.reduce((ms, l) => Math.max(ms, l.endMs), 0),
    people: [...new Set(lines.map(speakerLabel))].filter((p) => p !== 'Other side'),
    title: [ours?.callTitle, minutes?.title].find((t): t is string => typeof t === 'string' && t !== '') ?? null,
    about: typeof minutes?.summary === 'string' && minutes.summary.trim() ? firstSentence(minutes.summary) : firstWords(lines),
    text: !ours ? 'missing' : lines.length ? 'some' : 'none',
    lines,
    notes: readNotes(dir),
  };
}

/** a different answer means that the meeting has to be read again */
export async function changed(dir: string): Promise<string> {
  const at = (name: string) => fs.stat(path.join(dir, name)).then((s) => s.mtimeMs, () => 0);
  return (await Promise.all(['transcript.json', 'minutes.json', 'notes.json'].map(at))).join();
}

export class History {
  /** what was read before, until one of its files changes */
  private readonly known = new Map<string, { key: string; row: PastMeeting | null }>();

  /** Every meeting in these places, newest first. A place that isn't there or can't be read has none. */
  async list(places: readonly string[]): Promise<PastMeeting[]> {
    const rows: PastMeeting[] = [];
    for (const place of new Set(places)) {
      const inside = await fs.readdir(place, { withFileTypes: true }).catch(() => []);
      for (const d of inside) if (d.isDirectory()) {
        const row = await this.row(path.join(place, d.name));
        if (row) rows.push(row);
      }
    }
    return rows.sort((a, b) => b.startedAt - a.startedAt);
  }

  private async row(dir: string): Promise<PastMeeting | null> {
    const key = await changed(dir);
    const before = this.known.get(dir);
    if (before?.key === key) return before.row;
    const meeting = await readMeeting(dir);
    const row = meeting && (({ lines: _, notes: _n, ...rest }) => rest)(meeting);
    this.known.set(dir, { key, row });
    return row;
  }
}
