// One person, one name. A call app can write the same person in more than one way during a call: a tile that gives only the
// family name of "Rao, Meera (Contractor)", a list without what the company adds in brackets, "Meera Rao" in a
// small window. All of them become the fullest form that the app showed. Two people who are in the call at the same time are
// never joined, and a short form that fits two people stays as it is.

import { norm, type CallSample } from './attribute';

const flat = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase();
const BRACKETS = /(?:\s*\([^()]*\))+$/;
const bare = (s: string) => s.replace(BRACKETS, '');
const brackets = (s: string) => flat(BRACKETS.exec(s.trim())?.[0] ?? '');

/** the same name, in either order, and with or without what stands in brackets; two different brackets are two people */
export function sameName(a: string, b: string): boolean {
  const [x, y] = [brackets(a), brackets(b)];
  return norm(bare(a)) === norm(bare(b)) && (!x || !y || x === y);
}
/** "Rao" is what is left of "Rao, Meera" when it is cut at the comma */
const cutFrom = (short: string, long: string) => !short.includes(',') && long.includes(',') && flat(long.split(',')[0]) === flat(short);

export class OneName {
  /** every form seen, as it was first written, with those that were in the call at the same moment */
  private readonly forms = new Map<string, { name: string; beside: Set<string> }>();
  private readonly groups = new Set<string>();
  private full = new Map<string, string>();

  /** myNames: the user's own. They stay as they are, because they are how the user is told from the others */
  constructor(private readonly myNames: readonly string[] = []) {}

  learn(s: Pick<CallSample, 'participants' | 'speaking' | 'me'>): void {
    const group = [...s.participants, '', ...s.speaking, '', s.me ?? ''].join('\n');
    if (this.groups.has(group)) return;
    this.groups.add(group);
    const before = this.forms.size;
    const together = new Set(s.participants.map(flat));
    let news = false;
    for (const name of [...s.participants, ...s.speaking, ...(s.me ? [s.me] : [])]) {
      const form = this.forms.get(flat(name)) ?? { name, beside: new Set<string>() };
      this.forms.set(flat(name), form);
      if (together.has(flat(name))) for (const other of together) if (!form.beside.has(other)) news = !!form.beside.add(other);
    }
    if (news || this.forms.size > before) this.settle();
  }

  private settle(): void {
    const mine = new Set(this.myNames.filter(Boolean).map(norm));
    this.full = new Map();
    for (const [key, { name, beside }] of this.forms) {
      if (mine.has(norm(name))) continue;
      const longer = [...this.forms.values()].filter((f) => f.name.length > name.length && !mine.has(norm(f.name)) && !beside.has(flat(f.name)) && (sameName(name, f.name) || cutFrom(name, f.name))).map((f) => f.name);
      if (longer.length && longer.every((a) => longer.every((b) => sameName(a, b)))) this.full.set(key, longer.reduce((a, b) => (b.length > a.length ? b : a)));
    }
  }

  of(name: string): string {
    return this.full.size ? (this.full.get(flat(name)) ?? name) : name;
  }

  in<T extends Pick<CallSample, 'participants' | 'speaking' | 'me'>>(s: T): T {
    if (!this.full.size) return s;
    const each = (names: string[]) => [...new Set(names.map((n) => this.of(n)))];
    return { ...s, participants: each(s.participants), speaking: each(s.speaking), me: s.me && this.of(s.me) };
  }
}

/** The readings of a whole call, with one name for each person */
export function oneNameEach(samples: CallSample[], myNames: readonly string[] = []): CallSample[] {
  const names = new OneName(myNames);
  for (const s of samples) names.learn(s);
  return samples.map((s) => names.in(s));
}
