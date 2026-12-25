// How words are compared: without capitals, accents and punctuation, and from their start, so that "price" is found while
// "pri" is typed. Languages that put no spaces between words are compared anywhere in the text.

export const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

const plain = (s: string) => {
  const low = s.toLowerCase();
  // the most common case by far, and much quicker
  return /^[\x00-\x7f]*$/.test(low) ? low.replace(/[^a-z0-9]+/g, ' ') : low.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ');
};
/** the text as it is searched: each word has a space before it */
export const fold = (s: string): string => ` ${plain(s).trim()}`;

/** what to look for in folded text */
export type Term = string;
/** The words of a query. A word counts from its start: the space before it says so. */
export function termsOf(query: string): Term[] {
  const out: Term[] = [];
  for (const w of query.split(/\s+/)) {
    if (!UNSPACED.test(w)) out.push(...fold(w).trim().split(' ').filter(Boolean).map((x) => ` ${x}`));
    else for (const s of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(w)) if (s.isWordLike) out.push(...fold(s.segment).trim().split(' ').filter(Boolean).map((x) => (UNSPACED.test(s.segment) ? x : ` ${x}`)));
  }
  return [...new Set(out)];
}

/** Small words say nothing about what is looked for. Other languages keep theirs: they are common, so they weigh little. */
const SMALL = new Set(
  `a about after all am an and any anybody anyone anything are as ask asked at be been before between but by can come could decide decided did discuss discussed do does doing done for from get give go going had happen happened happens has have having he her him his how i if in into is it its last let like me meet meeting meetings mention mentioned mine my next of on or our ours out over people person promise promised said say says she should so somebody someone something talk talked task tasks tell than that the their them then there these they thing things think this those to told todo us was we were what when where which who whom whose why will with would yesterday today week month you your s t re ve ll d m`.split(' '),
);
/** the terms that say what a question is about */
export const telling = (terms: readonly Term[]): Term[] => terms.filter((t) => !SMALL.has(t.trim()));

/** What also counts as this word: "pricing" finds "price" and "priced", and "hire" finds "hiring". Only for questions, and only English endings: a search finds what was typed. */
export function forms(t: Term): Term[] {
  if (!/^ [a-z]{4,}$/.test(t)) return [t];
  // "date" must not find "data"
  if (t.length === 5) return t.endsWith('e') ? [t, `${t.slice(0, -1)}ing`] : [t.replace(/s$/, '')];
  const cut = t.replace(/(ations?|itions?|isions?|ings?|ments?|ers?|ies|ied|ed|es|ly|s|e|y)$/, '');
  const root = cut.length >= 4 ? cut : t;
  // planning, shipped
  const single = root.length > 5 && /([bdgmnprt])\1$/.test(root) ? root.slice(0, -1) : root;
  return single.length > 4 ? [single] : [t, `${single}e`, `${single}ing`];
}

/** where the terms stand in the text as it was written, as [from, to) */
export function marks(text: string, terms: readonly Term[]): [number, number][] {
  const found: [number, number][] = [];
  for (const m of text.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
    const w = fold(m[0]);
    if (UNSPACED.test(m[0])) {
      // letter by letter, because folding can change how many there are
      const at: number[] = [];
      let folded = '';
      let i = m.index;
      for (const c of m[0]) {
        const f = fold(c).trim();
        for (let k = 0; k < f.length; k++) at.push(i);
        folded += f;
        i += c.length;
      }
      at.push(i);
      for (const t of terms) if (!t.startsWith(' ')) for (let k = folded.indexOf(t); k >= 0; k = folded.indexOf(t, k + t.length)) found.push([at[k], at[k + t.length]]);
    } else if (terms.some((t) => w.startsWith(t))) found.push([m.index, m.index + m[0].length]);
  }
  found.sort((a, b) => a[0] - b[0]);
  return found.reduce<[number, number][]>((all, [from, to]) => {
    const last = all.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else all.push([from, to]);
    return all;
  }, []);
}
