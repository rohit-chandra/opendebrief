import { expect, it } from 'vitest';
import { languageOf } from '../src/languages';

it('a saved language is kept; otherwise English on an English computer, and detected on any other', () => {
  expect(languageOf('de', 'en-US')).toBe('de');
  expect(languageOf('auto', 'en-US')).toBe('auto');
  expect(languageOf(undefined, 'en-IN')).toBe('en');
  expect(languageOf('klingon', 'en')).toBe('en');
  expect(languageOf(undefined, 'de-DE')).toBe('auto');
});
