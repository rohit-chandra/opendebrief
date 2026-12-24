// Keeps README.md and docs/ honest: links and pictures exist, the README shows five features, each feature has a picture and a date.
//   npm run docs:check
//   node scripts/docs/check.mjs CHANGED.txt    also: a pull request that changes the app (one path a line in the file)
//                                              changes the docs too, or PR_BODY says "Docs not needed: why"
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { drawings } from './diagrams.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const problems = [];
const pages = ['README.md', 'CONTRIBUTING.md', ...readdirSync(path.join(root, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`)];

const noCode = (text) => text.replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, (c) => c.replace(/[[\]()<>]/g, ''));
/** the name GitHub gives a heading in links */
const slug = (heading) => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
const anchors = (file) => new Set([...noCode(read(file)).matchAll(/^#+ (.+)$/gm)].map((m) => slug(m[1])));
const used = new Set();
for (const page of pages) {
  for (const [, a, b] of noCode(read(page)).matchAll(/\]\(([^)\s]+)\)|(?:src|href)="([^"]+)"/g)) {
    const link = a ?? b;
    if (/^[a-z]+:/i.test(link)) continue;
    const [file, anchor] = link.split('#');
    const target = file ? path.posix.join(path.posix.dirname(page), file) : page;
    used.add(target);
    if (!existsSync(path.join(root, target))) problems.push(`${page} links to ${link}, which does not exist`);
    else if (anchor && target.endsWith('.md') && !anchors(target).has(anchor)) problems.push(`${page} links to ${link}, but there is no such heading`);
  }
}
for (const f of readdirSync(path.join(root, 'docs/media'))) if (!used.has(`docs/media/${f}`)) problems.push(`docs/media/${f} is not shown anywhere. Use it or delete it`);

for (const [f, svg] of Object.entries(drawings)) if (!existsSync(path.join(root, 'docs/media', f)) || read(`docs/media/${f}`) !== svg) problems.push(`docs/media/${f} is not what scripts/docs/diagrams.mjs draws. Run npm run docs:diagrams`);
for (const page of pages) if (/^```mermaid/m.test(read(page))) problems.push(`${page} has a Mermaid diagram. Draw it in scripts/docs/diagrams.mjs, so that all diagrams look alike`);

/** [heading, text] for each heading of this level */
const sections = (text, level) => text.split(new RegExp(`^${'#'.repeat(level)} `, 'm')).slice(1).map((s) => [s.split('\n')[0], s]);
const picture = /<img |!\[/;
const recent = sections(read('README.md'), 2).find(([h]) => h === 'Recently shipped');
const five = recent ? sections(recent[1], 3) : [];
if (five.length !== 5) problems.push(`README.md needs 5 features under "Recently shipped", newest first. It has ${five.length}`);
for (const [h, s] of five) if (!picture.test(s)) problems.push(`README.md: "${h}" has no picture`);
const features = sections(read('docs/features.md'), 2);
for (const [h, s] of features) if (!picture.test(s)) problems.push(`docs/features.md: "${h}" has no picture`);

// dates are days in New York, written as "December 24, 2026"
const written = (d) => d.toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric' });
const today = Date.parse(`${written(new Date())} UTC`);
function date(where, text, word) {
  const day = new RegExp(`^\\*\\*(?:[^*\\n]* · )?${word} (\\w+ \\d{1,2}, \\d{4})[^*\\n]*\\*\\*$`, 'm').exec(text)?.[1];
  const at = Date.parse(`${day} 12:00 UTC`);
  if (!day || Number.isNaN(at) || written(new Date(at)) !== day) problems.push(`${where} needs a line like **${word} ${written(new Date())}**`);
  else if (at - today > 86_400_000) problems.push(`${where}: ${word} ${day} is in the future`);
  return at;
}
for (const [h, s] of features) {
  date(`docs/features.md: "${h}"`, s, 'Shipped');
  if (s.includes(' · Updated')) date(`docs/features.md: "${h}"`, s, 'Updated');
}
const days = five.map(([h, s]) => date(`README.md: "${h}"`, s, 'Shipped'));
if (days.some((d, i) => i && d > days[i - 1])) problems.push('README.md: "Recently shipped" is not in order, newest first');
date('docs/architecture.md', read('docs/architecture.md'), 'Last updated');

if (process.argv[2]) {
  const changed = readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean);
  const app = changed.filter((f) => /^(src|ui|native)\//.test(f));
  const docs = changed.some((f) => f === 'README.md' || /^docs\/.*\.md$/.test(f));
  const excused = /docs not needed:\s*\S/i.test((process.env.PR_BODY ?? '').replace(/<!--[\s\S]*?-->/g, ''));
  if (app.length && !docs && !excused) problems.push(`This changes the app (${app.slice(0, 3).join(', ')}${app.length > 3 ? ', ...' : ''}) but not the docs. Update them as CONTRIBUTING.md says, or write "Docs not needed: why" in the pull request's description`);
}

for (const p of problems) console.error(process.env.GITHUB_ACTIONS ? `::error::${p}` : `- ${p}`);
if (!problems.length) console.log('The docs are in order.');
process.exit(problems.length ? 1 : 0);
