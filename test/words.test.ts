import { expect, it } from 'vitest';
import { cleanWords, expected, MOST_WORDS, readPieces, speller, splitWords } from '../src/words';

const fix = (list: string[], text: string) =>
  speller(list)(text.split(/(?= )/).map((t, i) => ({ text: t, ms: i * 100 })))
    .map((w) => w.text)
    .join('');

it('a pasted list is taken apart, tidied, and has each word once, in its newest spelling', () => {
  expect(cleanWords(splitWords('Acelrx, Zimmer   Biomet\r\nSiobhán;OKR\t\n , -\nAcelRx'))).toEqual(['AcelRx', 'Zimmer Biomet', 'Siobhán', 'OKR']);
  expect(cleanWords('no list')).toEqual([]);
  expect(cleanWords([1, null, 'x'.repeat(61), 'Kafka'])).toEqual(['Kafka']);
  expect(cleanWords(Array.from({ length: 900 }, (_, i) => `w${i}`))).toHaveLength(MOST_WORDS);
});

it('the model is told the words in its own pieces, and never one that it can’t write', () => {
  const pieces = readPieces('<unk> 0\n▁K 1\nub 2\nern 3\net 4\nes 5\n▁ 6\nK 7\nu 8\nb 9\ne 10\nr 11\nn 12\nt 13\ns 14\nrn 15\nern 16\n▁Kub 17\n▁a 18\n: 19\n');
  expect(expected(['Kubernetes'], pieces)).toBe('▁Kub ern et es');
  // two words, one the model has no letters for, and one that sherpa-onnx would read as a number and stop at
  expect(expected(['Kub Kub', 'Жук', 'a:b'], pieces)).toBe('▁Kub ▁Kub');
  expect(expected(['Жук'], pieces)).toBe('');
});

it('puts the spelling of the list where the same letters stand', () => {
  const list = ['OpenDebrief', 'AcelRx', 'KCC', 'ZAGG', 'Lopez-Balboa', 'Siobhán', "Lands' End", 'iPhone 17'];
  expect(fix(list, 'We use Open Debrief, and open debrief works.')).toBe('We use OpenDebrief, and OpenDebrief works.');
  expect(fix(list, 'So Acelrx’s plan and "Acelrx" are fine.')).toBe('So AcelRx’s plan and "AcelRx" are fine.');
  expect(fix(list, 'The K. C. C. and Zagg agreed.')).toBe('The KCC and ZAGG agreed.');
  expect(fix(list, 'Ask Frank Lopez Balboa or Siobhan.')).toBe('Ask Frank Lopez-Balboa or Siobhán.');
  expect(fix(['Kubernetes'], 'Now kubernetes runs.')).toBe('Now Kubernetes runs.');
  expect(fix(list, 'My Iphone 17 broke.')).toBe('My iPhone 17 broke.');
});

it('leaves ordinary words alone', () => {
  const list = ['Will', 'IT', 'US', 'Slack', 'Justin', 'Andover', 'WHO', 'Debrief'];
  for (const said of ['It will tell us who has some slack.', 'He came just in time and over there.', 'Who will? It will.', 'Yes. Us too.']) expect(fix(list, said)).toBe(said);
  // the end of a sentence is between them
  expect(fix(['OpenDebrief'], 'It is Open. Debrief them, please.')).toBe('It is Open. Debrief them, please.');
  expect(fix([], 'Open Debrief')).toBe('Open Debrief');
});

it('a joined word keeps the time its first part was said', () => {
  expect(speller(['OpenDebrief'])([{ text: ' Open', ms: 500 }, { text: ' Debrief', ms: 900 }, { text: ' is', ms: 1300 }])).toEqual([{ text: ' OpenDebrief', ms: 500 }, { text: ' is', ms: 1300 }]);
});
