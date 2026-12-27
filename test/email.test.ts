import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { compose, hints, link, named, type About } from '../src/email/email';
import { FollowUp } from '../src/main/email';
import type { Minutes, Task } from '../src/minutes/minutes';
import type { Line } from '../src/types';

const line = (speaker: string | null, text: string, i: number): Line => ({ track: speaker ? 'them' : 'me', speaker, startMs: i * 5000, endMs: i * 5000 + 4000, text });
const lines = [line('Priya Shah', 'I will write the release notes by Friday.', 0), line(null, 'I will fix the payment form tomorrow.', 1), line('Tom Berg', 'Somebody should call the bank.', 2)];
const task = (text: string, owner: string | null, due: string | null, line: number): Task => ({ text, owner, due, line });
const minutes: Minutes = {
  title: 'Release and next steps',
  summary: 'You agreed to fix the payment form, which You will do tomorrow. Priya Shah and You are ready.',
  decisions: [{ text: 'Release on Monday', line: 2 }],
  tasks: [task('Write the release notes', 'Priya Shah', 'by Friday', 0), task('Fix the payment form', 'You', 'tomorrow', 1), task('Call the bank', null, null, 2)],
};
// a Tuesday
const about: About = { title: 'Release', startedAt: new Date(2026, 11, 22, 9, 30).getTime(), lines, minutes, me: 'Sam Lee', others: ['Priya Shah', 'Tom Berg'] };

describe('the draft', () => {
  it('has the summary and the tasks under each name, with days that can be read later', () => {
    expect(compose(about)).toEqual({
      subject: 'Follow-up: Release, December 22',
      body: `Hi all,

Here is what we covered in "Release" on December 22, 2026.

Sam Lee agreed to fix the payment form, which Sam Lee will do tomorrow. Priya Shah and Sam Lee are ready.

What we decided
- Release on Monday

Who does what

Sam Lee
- Fix the payment form (tomorrow, December 23)

Priya Shah
- Write the release notes (by Friday, December 25)

No owner yet
- Call the bank

Please tell me if something is wrong or missing.

Best regards,
Sam Lee`,
    });
    expect(hints(about)).toEqual([]);
  });

  it('never calls the user "You" to somebody else', () => {
    expect(named('You are late, but You’ll come. You have a plan and You need help.', 'Sam')).toBe('Sam is late, but Sam will come. Sam has a plan and Sam needs help.');
    expect(named("Tom asked You to call. You don't know why.", 'Sam')).toBe("Tom asked Sam to call. Sam doesn't know why.");
    expect(named('Tom and You have time. Your call.', 'Sam')).toBe('Tom and Sam have time. Your call.');
    // a name can hold what "replace" reads as a command
    expect(named('You will call', '$& Co')).toBe('$& Co will call');
    expect(named('You are late', null)).toBe('You are late');
  });

  it('greets one other person by name, and nobody it does not know', () => {
    const hi = (...others: string[]) => compose({ ...about, others }).body.split('\n')[0];
    expect(hi('Priya Shah')).toBe('Hi Priya,');
    for (const other of ['Other side', 'Speaker 1', '+49 30 1234', '田中 太郎']) expect(hi(other)).toBe('Hi all,');
    expect(hi()).toBe('Hi all,');
  });

  it('leaves out what a meeting did not have', () => {
    const { body } = compose({ ...about, minutes: { ...minutes, decisions: [], tasks: [] } });
    expect(body).not.toMatch(/decided|Who does what/);
  });

  it('says what to look at first', () => {
    const odd = { ...about, me: null, minutes: { ...minutes, tasks: [task('Call Speaker 2', 'Speaker 1', null, 0)] } };
    expect(hints(odd)).toEqual([expect.stringMatching(/^Speaker 1 and Speaker 2 have no name yet/), expect.stringMatching(/Your name/), expect.stringMatching(/“you”/)]);
  });
});

describe('the link', () => {
  const email = { subject: 'A & B?\nBcc: x', body: 'Hé, 100% + 1\n#2' };
  it('carries the text as it is, and nothing in it becomes a field of its own', () => {
    const { url } = link('app', email, false);
    expect(url).toBe('mailto:?subject=A%20%26%20B%3F%20Bcc%3A%20x&body=H%C3%A9%2C%20100%25%20%2B%201%0D%0A%232');
    expect(new URL(link('gmail', email, false).url).searchParams.get('body')).toBe(email.body);
    expect(new URL(link('outlook', email, false).url).searchParams.get('subject')).toBe('A & B? Bcc: x');
  });
  it('leaves a text out that is too long, instead of cutting it', () => {
    const long = { subject: 'Hi', body: 'word '.repeat(400) };
    for (const [way, windows, whole] of [['app', true, false], ['gmail', true, false], ['outlook', false, false], ['app', false, true]] as const) {
      const l = link(way, long, windows);
      expect([way, l.whole, l.url.includes('word')]).toEqual([way, whole, whole]);
      if (windows) expect(l.url.length).toBeLessThan(2081);
    }
    expect(link('app', { subject: '€'.repeat(5000), body: '' }, true).url.length).toBeLessThan(2081);
    expect(() => link('app', { subject: '\ud83d', body: '' }, true)).not.toThrow();
  });
});

describe('the drafts of the app', () => {
  const make = (o: Partial<ConstructorParameters<typeof FollowUp>[0]> = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'od-email-'));
    const told = { open: vi.fn(async () => {}), copy: vi.fn(), keep: vi.fn(), changed: vi.fn() };
    const all = { on: true, way: 'app' as const, windows: false, people: () => ({ me: about.me, others: about.others }), ...told, ...o };
    return { ...told, dir, f: new FollowUp(all), again: () => new FollowUp(all), m: { dir, title: about.title, startedAt: about.startedAt, lines, minutes } };
  };

  it('are written only while they are turned on', () => {
    const { f, m, keep } = make({ on: false });
    expect(f.show(m, '').draft).toBeNull();
    f.turn(true);
    expect(keep).toHaveBeenCalledWith(true, 'app');
    expect(f.show(m, '').draft?.subject).toBe('Follow-up: Release, December 22');
    expect(existsSync(join(m.dir, 'email.json'))).toBe(false);
    f.turn(false);
    expect(f.show(m, '').draft).toBeNull();
  });

  it('follow a corrected name until the user changes them, and then say so', () => {
    const { f, m, dir, again } = make();
    f.show(m, '');
    const corrected = { ...m, minutes: { ...minutes, summary: 'Maria was there.' } };
    expect(f.show(corrected, '').draft?.body).toContain('Maria was there.');
    f.save(dir, { subject: 'Mine', body: 'My text' });
    expect(f.show(corrected, '').draft).toMatchObject({ subject: 'Mine', edited: true, behind: false });
    const later = again().show({ ...m, minutes: { ...minutes, summary: 'Ana was there.' } }, '');
    expect(later.draft).toMatchObject({ body: 'My text', edited: true, behind: true });
    f.save(dir, null);
    expect(f.show(corrected, '').draft).toMatchObject({ edited: false, behind: false, body: expect.stringContaining('Maria was there.') });
  });

  it('open as the user left them, and remember it', async () => {
    const { f, m, dir, open, copy, again } = make({ windows: true });
    f.show(m, '');
    f.save(dir, { subject: 'Mine', body: 'My text' });
    expect(await f.send(dir)).toBe('whole');
    expect(open).toHaveBeenCalledWith('mailto:?subject=Mine&body=My%20text');
    expect(copy).not.toHaveBeenCalled();
    expect(again().show(m, '').draft).toMatchObject({ edited: true, opened: expect.stringMatching(/^\d{4}-/) });
    f.save(dir, { subject: 'Mine', body: 'long '.repeat(600) });
    expect(await f.send(dir)).toBe('paste');
    expect(copy).toHaveBeenCalledWith('long '.repeat(600));
  });

  it('do nothing for another meeting, and say when no app opened', async () => {
    const { f, m, dir, open } = make({ open: async () => Promise.reject(new Error('none')) });
    f.show(m, '');
    f.save('/other', { subject: '', body: '' });
    expect(await f.send('/other')).toBe('failed');
    expect(open).not.toHaveBeenCalled();
    expect(await f.send(dir)).toBe('failed');
    expect(existsSync(join(dir, 'email.json'))).toBe(false);
  });

  it('are made anew when the saved one is damaged', () => {
    const { f, m, dir } = make();
    for (const bad of ['{', 'null', '[]', '{"subject":1}']) {
      writeFileSync(join(dir, 'email.json'), bad);
      expect(f.show({ ...m, title: bad }, '').draft?.edited).toBe(false);
    }
    expect(readFileSync(join(dir, 'email.json'), 'utf8')).toBe('{"subject":1}');
  });
});
