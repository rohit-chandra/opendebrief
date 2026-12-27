import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Engine, VoicesProcess } from '../src/main/engineProcess';
import { Models } from '../src/main/models';
import { ENGLISH, type SpeechModel } from '../src/model/speech';

const fake = (name: string, log: string[]) => ({ load: async () => void log.push(`load ${name}`), retire: () => log.push(`let go of ${name}`), close: () => log.push(`close ${name}`) });
function make(keepMs: number) {
  const log: string[] = [];
  const models = new Models({ engine: (m: SpeechModel) => fake(m.folder, log) as unknown as Engine, voices: () => fake('voices', log) as unknown as VoicesProcess, keepMs });
  return { log, models };
}
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('the models in memory', () => {
  it('stay for the next call, and are let go when none comes', () => {
    const { log, models } = make(300_000);
    const first = models.take(ENGLISH.best);
    models.rest();
    vi.advanceTimersByTime(299_000);
    // a call that begins just in time gets the same ones, and keeps them however long it is
    expect(models.take(ENGLISH.best).engine).toBe(first.engine);
    vi.advanceTimersByTime(3_600_000);
    expect(log.filter((l) => l.startsWith('let go'))).toEqual([]);
    models.rest();
    vi.advanceTimersByTime(300_000);
    expect(log.slice(-2)).toEqual(['let go of nemotron-en', 'let go of voices']);
    expect(models.take(ENGLISH.best).engine).not.toBe(first.engine);
  });

  it('are let go at once with little memory', () => {
    const { log, models } = make(0);
    models.take(ENGLISH.best);
    models.rest();
    expect(log.slice(-2)).toEqual(['let go of nemotron-en', 'let go of voices']);
  });

  it('change with the choice of speech model, without the voices', () => {
    const { log, models } = make(300_000);
    models.take(ENGLISH.best);
    models.take(ENGLISH.light);
    expect(log).toEqual(['load nemotron-en', 'load voices', 'let go of nemotron-en', 'load x-asr', 'load voices']);
  });

  it('load again when the list of words changes, and only then', () => {
    const { log, models } = make(300_000);
    models.take(ENGLISH.best, ['Kafka']);
    models.take(ENGLISH.best, ['Kafka']);
    expect(log.filter((l) => l.startsWith('let go'))).toEqual([]);
    models.take(ENGLISH.best, ['Kafka', 'Grafana']);
    expect(log).toContain('let go of nemotron-en');
  });
});
