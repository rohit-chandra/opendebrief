import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

/** Written to a second file that then takes the first one's place, so a crash never leaves half of one. */
export function replaceFile(file: string, text: string): void {
  writeFileSync(`${file}.tmp`, text);
  renameSync(`${file}.tmp`, file);
}

/**
 * Makes the meeting's folder in the first place that can be written to. Windows can refuse an app Documents: Controlled
 * folder access blocks programs it doesn't know, and says "no such file" rather than "not allowed". `blocked` is the
 * first place when it could not be used.
 */
export function meetingFolder(roots: readonly string[], name: string): { dir: string; blocked: string | null } {
  let why = '';
  for (const root of roots) {
    const dir = path.join(root, name);
    try {
      mkdirSync(dir, { recursive: true });
      // a folder that can be made is not always one that can be written to
      const probe = path.join(dir, '.write-test');
      writeFileSync(probe, '');
      rmSync(probe);
      return { dir, blocked: root === roots[0] ? null : roots[0] };
    } catch (e) {
      why = (e as Error).message;
    }
  }
  throw new Error(`OpenDebrief can't save files in ${roots.join(' or ')}. Security software may be blocking it. (${why})`);
}
