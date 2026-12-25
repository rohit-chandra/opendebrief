import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { expect, it } from 'vitest';
import { missingBytes, vadFile } from '../src/model/install';
import { ENGLISH, filesOf, MANY, speechFor, usable, type SpeechModel } from '../src/model/speech';

/** a models folder in which these are installed */
function folder(...have: SpeechModel[]): string {
  const root = mkdtempSync(path.join(tmpdir(), 'od-models-'));
  writeFileSync(vadFile(root), '');
  for (const m of have) {
    mkdirSync(path.join(root, m.folder));
    writeFileSync(path.join(root, m.folder, '.installed'), '');
  }
  return root;
}

it('the choice of model is for English; every other language has one model', () => {
  expect(speechFor('en', 'light')).toBe(ENGLISH.light);
  expect(speechFor('de', 'light')).toBe(MANY);
  expect(speechFor('auto', 'best')).toBe(MANY);
});

it('someone who updates the app can record at once with the model they have', () => {
  const root = folder(MANY);
  expect(usable(root, 'en', 'best')).toBe(MANY);
  expect(usable(root, 'fr', 'best')).toBe(MANY);
});

it('the chosen model is used as soon as it is there, and an English one never for another language', () => {
  expect(usable(folder(MANY, ENGLISH.best, ENGLISH.light), 'en', 'light')).toBe(ENGLISH.light);
  expect(usable(folder(ENGLISH.best), 'en', 'light')).toBe(ENGLISH.best);
  expect(usable(folder(ENGLISH.best, ENGLISH.light), 'fr', 'best')).toBeUndefined();
  expect(usable(folder(), 'en', 'best')).toBeUndefined();
});

it('only what is missing is downloaded, and each model is loaded by its own file names', () => {
  const root = folder(ENGLISH.light);
  expect(missingBytes(root, ENGLISH.light)).toBeLessThan(missingBytes(root, ENGLISH.best));
  for (const m of [ENGLISH.best, ENGLISH.light, MANY]) {
    const { features, lateMs: _, ...files } = filesOf(root, m);
    expect(Object.values(files).map((f) => path.basename(f)).sort()).toEqual([...m.files].sort());
    expect(features).toBeGreaterThan(0);
  }
});
