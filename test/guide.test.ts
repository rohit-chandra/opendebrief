import { describe, expect, it } from 'vitest';
import { settled, stepsOf } from '../src/ui/guide';

describe('the guided setup', () => {
  it('asks one thing at a time, and waits only for what is missing', () => {
    expect(stepsOf({ phase: 'setup', language: 'en' })).toEqual(['language', 'speech', 'name', 'assistants', 'summaries', 'calendar', 'itself', 'wait']);
    expect(stepsOf({ phase: 'idle', language: 'en' })).toEqual(['language', 'speech', 'name', 'assistants', 'summaries', 'calendar', 'itself']);
  });
  it('has no choice of speech model for the languages that have one model', () => {
    expect(stepsOf({ phase: 'setup', language: 'auto' })).toEqual(['language', 'name', 'assistants', 'summaries', 'calendar', 'itself', 'wait']);
  });
  it('starts the download as soon as it is clear which model it is', () => {
    const at = (language: 'en' | 'auto') => stepsOf({ phase: 'setup', language }).filter((s) => settled(s, { phase: 'setup', language }));
    expect(at('en')).toEqual(['speech']);
    expect(at('auto')).toEqual(['language']);
  });
});
