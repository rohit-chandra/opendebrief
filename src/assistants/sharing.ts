// The two small files between the app and the program that assistants start. sharing: what may be read; it is there only while the user
// wants it. seen: which assistants have read something, and when.

import { readFileSync } from 'node:fs';
import { replaceFile } from '../main/folder';

export interface Sharing {
  /** the folders with the meetings */
  places: string[];
  /** the user's own name, which transcripts call "You" */
  name: string;
}
/** what an assistant calls itself, and when it last read something, in ms since 1970 */
export type Seen = Record<string, number>;

const MOST_SEEN = 12;
export const seenFile = (sharing: string) => sharing.replace(/\.json$/, '-seen.json');

export function seen(sharing: string): Seen {
  try {
    const all = Object.entries(JSON.parse(readFileSync(seenFile(sharing), 'utf8')) as Seen);
    return Object.fromEntries(all.filter(([, at]) => Number.isFinite(at)).sort((a, b) => b[1] - a[1]).slice(0, MOST_SEEN));
  } catch {
    return {};
  }
}
export function note(sharing: string, client: string): void {
  try {
    replaceFile(seenFile(sharing), JSON.stringify({ ...seen(sharing), [client.replace(/\s+/g, ' ').trim().slice(0, 60) || 'An assistant']: Date.now() }));
  } catch {
    /* an answer is worth more than this */
  }
}
