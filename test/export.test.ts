import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { page } from '../src/export/page';
import { fileName, initials, paper, type Source } from '../src/export/paper';
import { rightToLeft, word } from '../src/export/word';
import type { Style } from '../src/minutes/styles';
import type { Line } from '../src/types';

const line = (speaker: string | null, text: string, i: number, more: Partial<Line> = {}): Line => ({ track: speaker === 'You' ? 'me' : 'them', speaker: speaker === 'You' ? null : speaker, startMs: i * 5000, endMs: i * 5000 + 5000, text, ...more });
const lines = [line('Priya Shah', 'I will write <b>it</b> & more', 0), line('You', 'Fine', 1), line('You', 'I take the "form"', 2), line(null, 'hello', 3), line(null, 'hi', 4, { voice: 2 })];
const task = (text: string, owner: string | null, due: string | null = null) => ({ text, owner, due, line: 0 });
const meeting: Source = {
  title: null, startedAt: new Date(2026, 11, 22, 9, 30).getTime(), lines, me: 'Sam Lee',
  minutes: { title: 'Release', summary: 'You and Priya Shah talked.', decisions: [{ text: 'Monday', line: 0 }], tasks: [task('Write notes', 'Priya Shah', 'by Friday'), task('Fix the form', 'You'), task('Call the bank', null)] },
};
const all = { summary: true, transcript: true };

describe('what an exported meeting says', () => {
  it('gives you your name, and the unknown none', () => {
    const p = paper(meeting, all);
    expect(p.title).toBe('Release');
    expect(p.facts).toMatch(/^Tuesday, December 22, 2026 · 9:30.* · under 1 min$/);
    expect(p.people.map((x) => [x.name, x.hue])).toEqual([['Priya Shah', 1], ['Sam Lee', 0], ['Speaker 2', 2]]);
    expect(p.turns!.map((t) => [t.who, t.said.map((s) => s.at)])).toEqual([['Priya Shah', ['00:00']], ['Sam Lee', ['00:05', '00:10']], ['Other side', ['00:15']], ['Speaker 2', ['00:20']]]);
    expect(p.summary!.people.map((x) => x.name)).toEqual(['Sam Lee', 'Priya Shah', 'No owner yet']);
    expect(p.summary!.points).toEqual(['You and Priya Shah talked.']);
    expect(p.summary!.you).toBe('Sam Lee');
  });

  it('says how much each person spoke', () => {
    expect(paper(meeting, all).people.map((x) => x.share)).toEqual([0.2, 0.4, 0.2]);
  });

  it('keeps "You" while the name is not known', () => {
    const p = paper({ ...meeting, me: ' ' }, all);
    expect(p.people[1].name).toBe('You');
    expect(p.summary!.you).toBeNull();
  });

  it('has only the parts that were asked for, and are there', () => {
    expect(paper(meeting, { summary: false, transcript: true }).summary).toBeNull();
    expect(paper(meeting, { summary: true, transcript: false }).turns).toBeNull();
    expect(paper({ ...meeting, minutes: null }, all)).toMatchObject({ title: 'Meeting', summary: null });
    expect(paper({ ...meeting, lines: [], minutes: null }, all)).toMatchObject({ ribbon: [], people: [], turns: [] });
  });

  it('shows who spoke when, from start to end', () => {
    const { ribbon } = paper(meeting, all);
    expect(ribbon[0].from).toBe(0);
    expect(ribbon.at(-1)!.to).toBe(1);
  });
});

describe('the styles of a summary', () => {
  const said = (text: string, line: number) => ({ text, line });
  const styled = (style: Style, notes: { text: string; line: number }[][] | null): Source => ({ ...meeting, minutes: { ...meeting.minutes!, style, notes: notes ? { [style]: notes } : {} } });

  it('puts what the style found before the tasks, without empty headings', async () => {
    const p = paper(styled('client', [[said('Priya wants a date', 0)], [], [said('Who pays?', 3)]]), all);
    expect(p.summary!.notes).toEqual([{ title: 'What they want', items: ['Priya wants a date'] }, { title: 'Open questions', items: ['Who pays?'] }]);
    const html = page(p);
    expect(html.indexOf('Who pays?')).toBeLessThan(html.indexOf('<h2>Tasks'));
    expect(html).not.toContain('Concerns');
    const doc = unzip(await word(p, { size: 'A4', ribbon: null })).get('word/document.xml')!;
    expect(doc).toContain('What they want');
    expect(doc).toContain('Who pays?');
  });

  it('goes through a standup person by person: done, next, stuck', async () => {
    const p = paper(styled('standup', [[said('Finished the login', 1)], [said('Waits for the key', 1)]]), all);
    expect(p.summary!.byPerson).toBe(true);
    expect(p.summary!.people.find((x) => x.name === 'Sam Lee')!.steps.map((s) => [s.title, s.items[0].text])).toEqual([['Done', 'Finished the login'], ['Next', 'Fix the form'], ['Stuck', 'Waits for the key']]);
    expect(page(p)).toContain('Person by person');
    expect(unzip(await word(p, { size: 'A4', ribbon: null })).get('word/document.xml')).toContain('Waits for the key');
  });

  it('has the tasks like any meeting while the notes are not written', () => {
    expect(paper(styled('standup', null), all).summary).toMatchObject({ byPerson: false, notes: [] });
  });
});

it('writes a page in which nothing that was said is markup', () => {
  const html = page(paper({ ...meeting, title: '<img src=x>' }, all));
  expect(html).not.toMatch(/<b>it|<img/);
  expect(html).toContain('I will write &#60;b&#62;it&#60;/b&#62; &#38; more');
  expect(page(paper(meeting, all), 1)).not.toContain('hello');
});

it('shortens a name for its circle', () => {
  expect(['Priya Shah', 'Anna', 'Speaker 12', 'Ana (Acme) de Ruiz', '田中 雪', '—', ''].map(initials)).toEqual(['PS', 'A', '12', 'AR', '田雪', '', '']);
});

it('names the file so that every system takes it', () => {
  const at = meeting.startedAt;
  expect(fileName('Q1: plan / "next"?', at, 'pdf')).toBe('Q1 plan next 2026-12-22.pdf');
  expect(fileName('..\\..\\x', at, 'docx')).toBe('x 2026-12-22.docx');
  expect(fileName('???', at, 'docx')).toBe('Meeting 2026-12-22.docx');
  expect(Buffer.byteLength(fileName('会議🎉'.repeat(80), at, 'docx'))).toBeLessThan(180);
  expect(fileName('会議🎉'.repeat(80), at, 'docx')).not.toContain('\uFFFD');
});

/** the files in a zip */
function unzip(zip: Buffer): Map<string, string> {
  const out = new Map<string, string>();
  const end = zip.lastIndexOf('PK\x05\x06', undefined, 'latin1');
  let at = zip.readUInt32LE(end + 16);
  for (let n = zip.readUInt16LE(end + 10); n > 0; n--) {
    const [how, size, name, extra, note, local] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
    const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(from, from + size);
    out.set(zip.toString('utf8', at + 46, at + 46 + name), (how ? inflateRawSync(data) : data).toString('utf8'));
    at += 46 + name + extra + note;
  }
  return out;
}

it('makes a Word file with headings, tick boxes and all the text', async () => {
  const odd = { ...meeting, lines: [...lines, line('נועה', 'אני אבדוק', 5), line('Tom', 'bad\u0000 \u000b\ud800 end 🎉', 6)] };
  const files = unzip(await word(paper(odd, all), { size: 'Letter', ribbon: null }));
  const doc = files.get('word/document.xml')!;
  const text = doc.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
  expect(text).toContain('I will write &lt;b&gt;it&lt;/b&gt; &amp; more');
  expect(text).toMatch(/bad\s+end 🎉/);
  expect(doc).not.toMatch(/[\u0000\u000b]/);
  expect(doc.match(/<w14:checkbox>/g)).toHaveLength(3);
  expect(doc.match(/w:val="Heading1"/g)).toHaveLength(4);
  expect(doc).toContain('w:w="12240"');
  expect(doc).toContain('<w:bidi/>');
  expect(files.get('docProps/core.xml')).toContain('Release');
});

it('knows the direction of a text by its first letter', () => {
  expect([rightToLeft('12. שלום'), rightToLeft('سلام'), rightToLeft('Hi שלום'), rightToLeft('…')]).toEqual([true, true, false, false]);
});
