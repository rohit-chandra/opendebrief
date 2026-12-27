// The meeting as a Word file, made of Word's own headings, lists and tick boxes, so that it can be edited like any other.

import { AlignmentType, BorderStyle, CheckBox, Document, Footer, HeadingLevel, ImageRun, LevelFormat, Packer, PageNumber, Paragraph, TabStopType, TextRun, type IParagraphOptions } from 'docx';
import { NO_TASKS } from '../minutes/minutes';
import { percent } from '../talk';
import { fine, INK, NOBODY_INK, type Hue, type Paper } from './paper';

const DXA = 1440;
export const PAGES = { A4: { width: 11906, height: 16838 }, Letter: { width: 12240, height: 15840 } };
export type PageSize = keyof typeof PAGES;

const SOFT = '5b6480';
const ink = (h: Hue) => (h === null ? NOBODY_INK : INK[h]);

/** the first letter with a direction decides, as in a browser */
export const rightToLeft = (s: string): boolean => /^[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(s.replace(/^\P{L}+/u, ''));
/** letters that a Word file can't have: control characters, and halves of a pair */
const clean = (s: string) => s.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');

type Look = { bold?: boolean; color?: string; size?: number };
const run = (text: string, look: Look = {}) => new TextRun({ text: clean(text), rightToLeft: rightToLeft(text) || undefined, ...look });
/** a paragraph in the direction of its text */
const para = (text: string, o: IParagraphOptions = {}, look: Look = {}) => new Paragraph({ bidirectional: rightToLeft(text) || undefined, children: [run(text, look)], ...o });

/** ribbon: the picture of who spoke when, as wide as the text */
export async function word(m: Paper, o: { size: PageSize; ribbon: Buffer | null }): Promise<Buffer> {
  const page = PAGES[o.size];
  const inner = page.width - 2 * DXA;
  const out: Paragraph[] = [para(m.title, { heading: HeadingLevel.TITLE }), para(m.facts, { spacing: { after: 160 } }, { color: SOFT })];
  if (o.ribbon) {
    const width = (inner / DXA) * 96;
    const about = { name: 'Who spoke when', title: 'Who spoke when', description: `Who spoke when: ${m.people.map((p) => p.name).join(', ')}` };
    out.push(new Paragraph({ spacing: { after: 100 }, children: [new ImageRun({ type: 'png', data: o.ribbon, transformation: { width, height: 11 }, altText: about })] }));
  }
  if (m.people.length) out.push(new Paragraph({ spacing: { after: 120 }, children: m.people.flatMap((p, i) => [run(`${i ? '     ' : ''}●  `, { color: ink(p.hue) }), run(p.name, { bold: true }), run(`  ${percent(p.share)}`, { color: SOFT })]) }));

  const heading = (text: string) => para(text, { heading: HeadingLevel.HEADING_1 });
  const person = (name: string, hue: Hue) => para(name, { heading: HeadingLevel.HEADING_2 }, { color: ink(hue) });
  const s = m.summary;
  if (s) {
    out.push(heading('Summary'), para(s.text, {}, { size: 26 }));
    if (s.you) out.push(para(`“You” is ${s.you}.`, {}, { color: SOFT }));
    const dot = (text: string) => para(text, { numbering: { reference: 'dots', level: 0 }, spacing: { after: 60 } });
    for (const n of s.notes) out.push(heading(n.title), ...n.items.map(dot));
    out.push(heading(s.byPerson ? 'Person by person' : 'Tasks'));
    if (!s.people.length) out.push(para(s.byPerson ? 'Nothing was reported in this meeting.' : NO_TASKS, {}, { color: SOFT }));
    for (const p of s.people) {
      out.push(person(p.name, p.hue));
      for (const step of p.steps) {
        if (step.title) out.push(para(step.title, { keepNext: true, spacing: { before: 80, after: 40 } }, { bold: true, color: SOFT }));
        for (const t of step.items) {
          if (!step.tasks) {
            out.push(dot(t.text));
            continue;
          }
          const box = new CheckBox({ checked: false, checkedState: { value: '2612', font: 'MS Gothic' }, uncheckedState: { value: '2610', font: 'MS Gothic' } });
          out.push(new Paragraph({ bidirectional: rightToLeft(t.text) || undefined, indent: { left: 400, hanging: 400 }, tabStops: [{ type: TabStopType.LEFT, position: 400 }], spacing: { after: 60 }, children: [box, new TextRun('\t'), run(t.text), ...(t.due ? [run(`  ${t.due}`, { color: SOFT })] : [])] }));
        }
      }
    }
    if (s.decisions.length) out.push(heading('Decisions'), ...s.decisions.map(dot));
  }
  if (m.turns) {
    out.push(heading('Transcript'));
    if (!m.turns.length) out.push(para('Nothing was heard in this meeting.', {}, { color: SOFT }));
    for (const t of m.turns) {
      out.push(new Paragraph({ keepNext: true, spacing: { before: 200, after: 20 }, children: [run(t.who, { bold: true, color: ink(t.hue) })] }));
      for (const l of t.said)
        out.push(new Paragraph({ bidirectional: rightToLeft(l.text) || undefined, indent: { left: 900, hanging: 900 }, tabStops: [{ type: TabStopType.LEFT, position: 900 }], spacing: { after: 60 }, children: [run(l.at, { color: SOFT, size: 18 }), new TextRun('\t'), run(l.text)] }));
    }
  }
  out.push(para(fine(m), { spacing: { before: 400 }, border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'dfe2ee', space: 8 } } }, { color: SOFT, size: 17 }));

  const font = 'Calibri';
  const file = new Document({
    title: clean(m.title),
    creator: 'OpenDebrief',
    description: m.facts,
    styles: {
      default: {
        document: { run: { font, size: 22, color: '1b2036' }, paragraph: { spacing: { after: 120, line: 276 } } },
        title: { run: { font, size: 56, bold: true, color: '1b2036' }, paragraph: { spacing: { after: 40, line: 240 } } },
        heading1: { run: { font, size: 30, bold: true, color: '1b2036' }, paragraph: { spacing: { before: 360, after: 100 }, keepNext: true } },
        heading2: { run: { font, size: 23, bold: true }, paragraph: { spacing: { before: 180, after: 60 }, keepNext: true } },
      },
    },
    numbering: { config: [{ reference: 'dots', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 260 } } } }] }] },
    sections: [
      {
        properties: { page: { size: page, margin: { top: 1200, bottom: 1200, left: DXA, right: DXA } } },
        footers: { default: new Footer({ children: [new Paragraph({ tabStops: [{ type: TabStopType.RIGHT, position: inner }], children: [run(m.title, { color: SOFT, size: 17 }), new TextRun({ color: SOFT, size: 17, children: ['\t', PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES] })] })] }) },
        children: out,
      },
    ],
  });
  return Packer.toBuffer(file);
}
