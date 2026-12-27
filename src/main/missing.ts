import { existsSync } from 'node:fs';
import * as path from 'node:path';

/**
 * What to say when one of the app's own programs isn't there, or null when all are. Windows' download is a zip, and a zip
 * that was opened or unpacked only in part starts the app without them, so it says where they should be.
 */
export function missing(files: readonly string[], zipped: boolean): string | null {
  const gone = files.filter((f) => !existsSync(f));
  if (!gone.length) return null;
  const names = gone.map((f) => path.basename(f)).join(' and ');
  return `OpenDebrief can't record: ${names} should be in ${path.dirname(gone[0])}. ${zipped ? 'Extract the whole zip into a new folder and open the app from there.' : 'Install the app again.'}`;
}
