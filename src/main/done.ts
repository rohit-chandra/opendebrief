// Which tasks of a meeting were ticked, in the app or by hand.

import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { isMark, type Mark } from '../brief/brief';

/** the tasks that were ticked in the app */
export function marks(dir: string): Mark[] {
  try {
    const x: unknown = JSON.parse(readFileSync(path.join(dir, 'done.json'), 'utf8'));
    return Array.isArray(x) ? x.filter(isMark) : [];
  } catch {
    return [];
  }
}
