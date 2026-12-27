// The user's own words: names, products and jargon that must be spelled right. The speech model is told to expect them, and
// what it still writes in another way ("Open Debrief") is put right in the text.

import type { Word } from './types';

export const MOST_WORDS = 500;
const LONGEST = 60;

/** a pasted list: one on each line, or with commas, semicolons or tabs between them */
export const splitWords = (text: string): string[] => text.split(/[\n\r\t,;，、；]+/);

/** The list as it is kept: tidied, and each word once however it is capitalised. The newest spelling counts. */
export function cleanWords(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const kept = new Map<string, string>();
  for (const x of list) {
    if (typeof x !== 'string') continue;
    const word = x.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim();
    if (word.length <= LONGEST && /[\p{L}\p{N}]/u.test(word)) kept.set(word.toLowerCase(), word);
  }
  return [...kept.values()].slice(0, MOST_WORDS);
}

/** the speech model's own pieces of text and their numbers, from its tokens.txt */
export function readPieces(file: string): Map<string, number> {
  return new Map(
    file.split('\n').flatMap((l) => {
      const cut = l.trimEnd().lastIndexOf(' ');
      return cut > 0 ? [[l.slice(0, cut), Number(l.slice(cut + 1))] as [string, number]] : [];
    }),
  );
}

/** marks the start of a word in the model's pieces */
const START = '▁';
/** Cuts a word into the pieces the model writes it with: the pair with the lowest number is joined first. Null when the model can't write it. */
function cut(word: string, pieces: ReadonlyMap<string, number>): string[] | null {
  const [first, ...rest] = word;
  const out = pieces.has(START + first) ? [START + first, ...rest] : [START, first, ...rest];
  for (;;) {
    let at = -1;
    let lowest = Infinity;
    for (let i = 0; i + 1 < out.length; i++) {
      const n = pieces.get(out[i] + out[i + 1]) ?? Infinity;
      if (n < lowest) [at, lowest] = [i, n];
    }
    if (at < 0) break;
    out.splice(at, 2, out[at] + out[at + 1]);
  }
  // to sherpa-onnx, a piece that begins with a colon is a number
  return out.every((p) => pieces.has(p) && !p.startsWith(':')) ? out : null;
}

/** What sherpa-onnx is given: a word on each line, in the model's pieces. Words it can't write are left to `speller`. */
export function expected(words: readonly string[], pieces: ReadonlyMap<string, number>): string {
  return words
    .map((w) => w.split(' ').map((part) => cut(part, pieces)))
    .filter((parts) => parts.every((p) => p !== null))
    .map((parts) => parts.flat().join(' '))
    .join('\n');
}

const letters = (s: string) => s.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** a capital after a small letter, as in OpenDebrief: no ordinary word is written like that */
const INNER = /\p{Ll}\p{Lu}/u;
const CAPITAL = /\p{Lu}/u;
/** a single word this long is hardly ever an ordinary one that only looks like a name: Will and Mark are shorter, Kubernetes is not */
const LONG = 7;
/** how many heard words one of the list can be: "Open De Brief" */
const MOST_PARTS = 5;
const PARTS = /^(\s*[^\p{L}\p{N}]*)(.*?)(['’]s)?([^\p{L}\p{N}]*)$/su;

/**
 * Puts the spelling of the list where the same letters stand. Ordinary words are left alone: with Will and IT in the list, "it will"
 * stays, because a short word is changed only if the model took it for a name or an abbreviation, with a capital inside a sentence.
 */
export function speller(list: readonly string[]): (words: Word[]) => Word[] {
  const known = new Map(list.map((w) => [letters(w), w]));
  known.delete('');
  if (!known.size) return (words) => words;
  return (words) => {
    const out: Word[] = [];
    for (let i = 0; i < words.length; ) {
      const [n, text] = match(words, i, !out.length || /[.?!]$/.test(out.at(-1)!.text)) ?? [1, words[i].text];
      out.push({ text, ms: words[i].ms });
      i += n;
    }
    return out;
  };

  function match(words: Word[], i: number, begins: boolean): [number, string] | null {
    for (let n = Math.min(MOST_PARTS, words.length - i); n > 0; n--) {
      const parts = words.slice(i, i + n).map((w) => PARTS.exec(w.text)!);
      const said = parts.map((p) => p[2]);
      const word = known.get(letters(said.join('')));
      // inside it there can be a hyphen or the points of an abbreviation, but no comma and no end of a sentence
      const whole = said.every(Boolean) && parts.every((p, k) => (k === 0 || /^\s*$/.test(p[1])) && (k === n - 1 || (!p[3] && (p[4] === '' || p[4] === '-' || (p[4] === '.' && p[2].length === 1)))));
      if (!word || !whole) continue;
      const sure = INNER.test(word) || (n === 1 && letters(word).length >= LONG) || (said.every((s) => CAPITAL.test(s)) && (n > 1 || !begins || CAPITAL.test(said[0].slice(1))));
      // the last point of K. C. C. goes too, unless the sentence may end there
      const inside = n > 1 && said[n - 1].length === 1 && /^\s*\p{Ll}/u.test(words[i + n]?.text ?? '');
      if (sure) return [n, `${parts[0][1]}${word}${parts[n - 1][3] ?? ''}${inside ? parts[n - 1][4].replace(/^\./, '') : parts[n - 1][4]}`];
    }
    return null;
  }
}
