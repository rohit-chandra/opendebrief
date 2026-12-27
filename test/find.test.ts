import { describe, expect, it } from 'vitest';
import { answerGrammar, answerPrompt, kept, readAim, readAnswer, type Source } from '../src/ask/ask';
import { passages, prepare, search, type Aim, type Doc } from '../src/find/find';
import { fold, forms, marks, telling, termsOf } from '../src/find/words';
import type { Minutes } from '../src/minutes/minutes';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 25, 12).getTime(); // a Friday
const meeting = (title: string | null, daysAgo: number, said: [string, string][], minutes: Minutes | null = null): Doc =>
  prepare({
    dir: title ?? 'none',
    startedAt: NOW - daysAgo * DAY,
    title,
    people: [...new Set(said.map(([who]) => who))],
    minutes,
    lines: said.map(([who, text], i) => ({ track: who === 'You' ? 'me' : 'them', startMs: i * 5000, endMs: i * 5000 + 4000, speaker: who === 'You' ? null : who, text })),
  });
const pricing = meeting('Pricing review', 8, [['Maria Lopez', 'The survey is back.'], ['Tom Berg', 'Most would pay fifty dollars.'], ['Maria Lopez', 'Then we go to forty five per seat.'], ['You', 'I will tell the sales team tomorrow.']], {
  title: 'New price',
  summary: 'The price goes up after a survey.',
  decisions: [{ text: 'The team plan costs 45 dollars.', line: 2 }],
  tasks: [{ text: 'Tell the sales team', owner: 'You', due: 'tomorrow', line: 3 }],
});
const login = meeting('Sign-in problems', 3, [['Ken Ito', 'The certificate had expired.'], ['You', 'Résumé uploads broke too.'], ['Ken Ito', "I'll automate the renewals."]]);
const disk = meeting(null, 1, [['Ken Ito', 'The database disk is nearly full.'], ['You', 'I will order a new one on Monday.']]);
const docs = [pricing, login, disk];

describe('words', () => {
  it('compares without capitals, accents and punctuation, from the start of a word', () => {
    expect(fold("Résumé: don't!")).toBe(' resume don t');
    expect(fold('forty resume').includes(termsOf('for')[0])).toBe(true);
    expect(fold('before').includes(termsOf('for')[0])).toBe(false);
    expect(termsOf('  ... ')).toEqual([]);
  });
  it('finds words where no spaces are written', () => {
    const terms = termsOf('价格');
    expect(terms.length).toBeGreaterThan(0);
    expect(marks('我们讨论了价格。', terms)).toEqual([[5, 7]]);
    expect(terms.every((t) => fold('我们讨论了价格。').includes(t))).toBe(true);
    // folding splits this letter in two, and the place in the text must stay right
    expect(marks('会議でガイドを見る', termsOf('ガイド'))).toEqual([[3, 6]]);
  });
  it('marks whole words, at their place in the text as written', () => {
    const text = 'The Résumé — and resumes.';
    expect(marks(text, termsOf('resum')).map(([a, b]) => text.slice(a, b))).toEqual(['Résumé', 'resumes']);
  });
  it('knows other forms of a word, but not other words', () => {
    const finds = (word: string, text: string) => forms(termsOf(word)[0]).some((t) => fold(text).includes(t));
    for (const [a, b] of [['pricing', 'the price'], ['hire', 'hiring someone'], ['planning', 'a plan'], ['dates', 'the date'], ['customers', 'customer']]) expect(finds(a, b), `${a}: ${b}`).toBe(true);
    for (const [a, b] of [['date', 'the database'], ['team', 'a tea'], ['pay', 'papers']]) expect(finds(a, b), `${a}: ${b}`).toBe(false);
  });
});

describe('search', () => {
  it('finds the meetings that have all the words, and shows the lines', () => {
    const r = search(docs, 'Forty seat');
    expect(r).toMatchObject({ partly: false, more: 0 });
    expect(r.meetings.map((m) => m.dir)).toEqual(['Pricing review']);
    expect(r.meetings[0].hits).toEqual([{ kind: 'line', text: 'Then we go to forty five per seat.', who: 'Maria Lopez', line: 2, ms: 10_000, marks: [[14, 19], [29, 33]] }]);
  });
  it('looks in the titles, the people and the summaries too', () => {
    expect(search(docs, 'sign-in').meetings).toMatchObject([{ dir: 'Sign-in problems', hits: [] }]);
    // by their name alone, nobody's every line is listed
    expect(search(docs, 'ken').meetings.map((m) => [m.dir, m.hits.length])).toEqual([['none', 0], ['Sign-in problems', 0]]);
    expect(search(docs, '45 dollars').meetings[0].hits).toMatchObject([{ kind: 'decision', line: 2 }]);
    expect(search(docs, 'ken certificate').meetings[0].hits).toMatchObject([{ line: 0 }]);
  });
  it('says when no meeting has all of the words', () => {
    expect(search(docs, 'certificate unicorn')).toMatchObject({ partly: true, meetings: [{ dir: 'Sign-in problems' }] });
    expect(search(docs, 'unicorn')).toEqual({ meetings: [], more: 0, partly: true });
    expect(search(docs, ' ?! ')).toEqual({ meetings: [], more: 0, partly: false });
  });
  it('lists the newest first, three lines of each, and stops somewhere', () => {
    const many = Array.from({ length: 40 }, (_, i) => meeting(`M${i}`, i, Array.from({ length: 5 }, () => ['Tom Berg', 'About the budget'] as [string, string])));
    const r = search(many.reverse(), 'budget');
    expect(r.meetings[0]).toMatchObject({ dir: 'M0', more: 2 });
    expect([r.meetings.length, r.more, r.meetings[0].hits.length]).toEqual([30, 10, 3]);
  });
  it('cuts a long line around the word', () => {
    const long = meeting('Long', 1, [['Tom Berg', `${'so and so '.repeat(100)}the zebra ${'and on '.repeat(100)}`]]);
    const [h] = search([long], 'zebra').meetings[0].hits;
    expect(h.text.length).toBeLessThan(225);
    expect(h.text.slice(...h.marks[0])).toBe('zebra');
  });
});

const aim = (question: string, words = ''): Aim => readAim(words, question, NOW);
const from = (question: string, words = '') => passages(docs, question, aim(question, words), 3000).map((p) => p.doc.dir);

describe('what to look for', () => {
  it('reads the time from the question', () => {
    const days = (q: string) => {
      const t = aim(q).time!;
      return [new Date(t.from).toDateString(), new Date(t.to).toDateString()];
    };
    expect(days('What did we say yesterday?')).toEqual(['Thu Dec 24 2026', 'Fri Dec 25 2026']);
    expect(days('What happened last week?')).toEqual(['Mon Dec 14 2026', 'Mon Dec 21 2026']);
    expect(days("What came up in this month's calls?")).toEqual(['Tue Dec 01 2026', 'Fri Jan 01 2027']);
    expect(aim('What did we decide about pricing?')).toMatchObject({ time: null, latest: false, about: 'decisions', mine: false });
    expect(aim('What do I have to do?')).toMatchObject({ about: 'tasks', mine: true });
    expect(aim('What was the last meeting about?')).toMatchObject({ about: 'meeting', latest: true });
  });
  it('finds the passage by the words of the question, and by words that mean the same', () => {
    expect(from('Why did the certificate expire?')[0]).toBe('Sign-in problems');
    expect(from('How much money is it?')).toEqual([]);
    expect(from('How much money is it?', 'dollars, cost')[0]).toBe('Pricing review');
  });
  it('keeps to the time that was asked about', () => {
    expect(new Set(from('What did we decide last week?'))).toEqual(new Set(['Pricing review']));
    expect(from('What was the last meeting about?')).toEqual(['none']);
    expect(from('What did we discuss last month?')).toEqual([]);
  });
  it('has the tasks of the person who asks, with or without a summary', () => {
    const found = passages(docs, 'What do I have to do?', aim('What do I have to do?'), 3000).flatMap((p) => p.entries.map((e) => e.text));
    expect(found).toContain('Tell the sales team (tomorrow)');
    expect(found).toContain('I will order a new one on Monday.');
  });
  it('stays within what the model can read', () => {
    const long = Array.from({ length: 30 }, (_, i) => meeting(`L${i}`, i, Array.from({ length: 50 }, () => ['Tom Berg', `budget ${'and more words '.repeat(200)}`] as [string, string])));
    const p = answerPrompt('What about the budget?', passages(long, 'What about the budget?', aim('What about the budget?'), 5500), NOW);
    expect(p.text.length).toBeLessThan(12_000);
  });
});

describe('the answer', () => {
  const q = 'What did we decide about pricing?';
  const { text, sources } = answerPrompt(q, passages(docs, q, aim(q), 3000), NOW);
  const at = (t: string) => sources.findIndex((s) => s.text.includes(t));
  it('numbers every line in the prompt, under its meeting', () => {
    expect(text).toContain('Meeting "Pricing review" on Thursday, December 17, 2026, with Maria Lopez, Tom Berg, You:');
    sources.forEach((s, i) => expect(text).toContain(`[${i + 1}] `));
    expect(text).toContain(`[${at('forty five') + 1}] Maria Lopez: Then we go to forty five per seat.`);
    expect(text).toContain('Decided: The team plan costs 45 dollars.');
  });
  it('is read sentence by sentence, also while it is being written', () => {
    const src = sources;
    expect(readAnswer('It costs 45 dollars. [1, 2] Old customers', src)).toEqual([{ text: 'It costs 45 dollars.', from: [0, 1] }, { text: 'Old customers', from: [] }]);
    expect(readAnswer('It costs 45. [1, ', src)).toEqual([{ text: 'It costs 45.', from: [] }]);
    expect(readAnswer('It costs 45. [999]', src)).toEqual([{ text: 'It costs 45.', from: [] }]);
    for (const none of ['none', 'no', 'None.', '']) expect(readAnswer(none, src)).toEqual([]);
    expect(readAnswer('No, it stays.', src)).toHaveLength(1);
  });
  it('keeps only what can be traced back, and corrects a wrong number', () => {
    const wrong = at('survey is back');
    expect(kept([{ text: 'The team plan costs 45 dollars.', from: [wrong] }], sources)[0].from).toContain(at('45 dollars'));
    expect(kept([{ text: 'Penguins live in Antarctica.', from: [0] }], sources)).toEqual([]);
  });
  it('looks beside the named line first, so that a quote never says the opposite', () => {
    const src = [['a', 'And the launch date is still the twelfth of March?'], ['b', 'What about the ninth of April?'], ['b', 'That works for me.']].map(([dir, t], i): Source => ({ dir, title: null, startedAt: 0, kind: 'line', who: null, text: t, line: i, ms: i }));
    expect(kept([{ text: 'The launch date is the ninth of April.', from: [2] }], src)[0].from).toEqual([1]);
  });
  it('adds a second line when the first has only half of it', () => {
    const src = ['Shall it be Lisbon or Porto?', 'Okay Lisbon then, second week of April.'].map((t, i): Source => ({ dir: 'a', title: null, startedAt: 0, kind: 'line', who: 'Ana Ruiz', text: t, line: i, ms: i }));
    expect(kept([{ text: 'They compared Lisbon and Porto, and chose the second week of April.', from: [0] }], src)[0].from).toEqual([0, 1]);
  });
  it('allows only numbers that can exist', () => {
    expect(answerGrammar(7)).toContain('num ::= [1-7]');
  });
});

describe('your own notes in past meetings', () => {
  const lines = [{ track: 'them' as const, startMs: 0, endMs: 4000, speaker: 'Priya Shah', text: 'Ten spots for all of us.' }];
  const found = (minutes: Minutes | null, query: string) => search([prepare({ dir: 'a', startedAt: NOW, title: null, people: [], lines, minutes, notes: [{ ms: 5000, text: 'parking' }] })], query).meetings[0]?.hits[0];
  it('are found by your own words, and by what was said about them', () => {
    expect(found(null, 'parking')).toMatchObject({ kind: 'note', text: 'parking', line: 0 });
    const minutes: Minutes = { title: '', summary: '', tasks: [], decisions: [], points: [{ ms: 5000, note: 'parking', text: 'The garage next door is asked.', line: 0 }] };
    expect(found(minutes, 'garage')).toMatchObject({ kind: 'note', text: 'parking: The garage next door is asked.', line: 0 });
  });
});
