// The few words you jot down yourself during a meeting, and where in it they belong.

import type { Line } from './types';

export interface Note {
  /** when you began to write it, in meeting time. No two notes have the same, so it is also the note's name */
  ms: number;
  text: string;
}

export const MOST_LETTERS = 300;
const MOST_NOTES = 300;

export const isNote = (n: unknown): n is Note => {
  const x = n as Partial<Note> | null;
  return !!x && Number.isFinite(x.ms) && typeof x.text === 'string' && x.text !== '';
};

/** The notes with this one in it, or changed, or without it when there is no text any more */
export function withNote(notes: readonly Note[], ms: number, text: string): Note[] {
  const clean = text.replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, MOST_LETTERS).trim();
  const others = notes.filter((n) => n.ms !== ms);
  if (!clean || others.length >= MOST_NOTES) return others;
  return [...others, { ms, text: clean }].sort((a, b) => a.ms - b.ms);
}

/** The line that was being said, or had just been said, when you began to write */
export function lineAt(lines: readonly Line[], ms: number): number {
  return Math.max(0, lines.findLastIndex((l) => l.startMs <= ms));
}
