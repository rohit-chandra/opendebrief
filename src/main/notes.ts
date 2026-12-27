// Your own notes, in notes.json in the meeting's folder.

import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { isNote, type Note } from '../notes';
import { replaceFile } from './folder';

const file = (dir: string) => path.join(dir, 'notes.json');

export function readNotes(dir: string): Note[] {
  try {
    const saved: unknown = JSON.parse(readFileSync(file(dir), 'utf8'));
    return Array.isArray(saved) ? saved.filter(isNote).sort((a, b) => a.ms - b.ms) : [];
  } catch {
    return [];
  }
}

export const saveNotes = (dir: string, notes: readonly Note[]): void => replaceFile(file(dir), JSON.stringify(notes, null, 2));
