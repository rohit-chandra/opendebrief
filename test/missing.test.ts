import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { missing } from '../src/main/missing';

it('says which of its programs are missing, where they should be, and what to do', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bin-'));
  const [audio, reader] = [path.join(dir, 'audio.exe'), path.join(dir, 'reader.exe')];
  expect(missing([audio, reader], true)).toBe(`OpenDebrief can't record: audio.exe and reader.exe should be in ${dir}. Extract the whole zip into a new folder and open the app from there.`);
  writeFileSync(audio, '');
  expect(missing([audio, reader], false)).toBe(`OpenDebrief can't record: reader.exe should be in ${dir}. Install the app again.`);
  writeFileSync(reader, '');
  expect(missing([audio, reader], true)).toBeNull();
});
