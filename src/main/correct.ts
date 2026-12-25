// Who said a line, put right by the user in a finished meeting: the new names go into transcript.json, and into
// transcript.md line by line, so that whatever its owner wrote in there stays.

import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { markdownLine, speakerLabel } from '../transcript';
import type { Line } from '../types';
import { replaceFile } from './folder';
import { isLine } from './history';

/** A name as it can be saved: one line, and without the sign that separates owner and task in what the summary model writes */
export function cleanName(name: unknown, myName: string): string | null {
  if (typeof name !== 'string') return null;
  const n = name.replace(/[\p{Cc}|]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 100).trim();
  if (!n) return null;
  const same = (other: string) => n.toLowerCase() === other.trim().toLowerCase();
  return same('You') || same(myName) ? 'You' : n;
}

/** what a line's `speaker` has to be for it to show this name */
export const speakerFor = (line: Line, name: string): string | null => (line.track === 'me' && name === 'You' ? null : name);

/** Gives lines, by their place in what the window shows, another speaker. Returns all lines as they are now. */
export function setSpeakers(dir: string, shown: readonly Line[], speakers: ReadonlyMap<number, string | null>): Line[] {
  const file = path.join(dir, 'transcript.json');
  const saved = JSON.parse(readFileSync(file, 'utf8')) as { lines: unknown[] };
  // the very objects of the file, so what this version doesn't know about stays in it
  const lines = saved.lines.filter(isLine);
  if (lines.length !== shown.length || lines.some((l, i) => l.startMs !== shown[i].startMs || l.text !== shown[i].text)) throw new Error('its transcript was changed by another program. Open the meeting again');
  const md = path.join(dir, 'transcript.md');
  let text = existsSync(md) ? readFileSync(md, 'utf8') : null;
  const before = text;
  for (const [i, speaker] of speakers) {
    const old = markdownLine(lines[i]);
    lines[i].speaker = speaker;
    text = text?.replace(old, () => markdownLine(lines[i])) ?? null;
  }
  replaceFile(file, JSON.stringify(saved, null, 2));
  if (text !== null && text !== before) replaceFile(md, text);
  return lines;
}

/** the names to choose from first: who was heard, then who else was in the call */
export function suggestions(lines: readonly Line[], onCall: readonly string[]): string[] {
  return [...new Set([...lines.map(speakerLabel).filter((p) => p !== 'Other side' && !/^Speaker \d+$/.test(p)), ...onCall, 'You'])];
}
