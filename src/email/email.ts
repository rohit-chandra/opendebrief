// The follow-up email of a meeting: what it says, and the links that open it in the user's own email. No language model and no network in here.

import { dayOf } from '../jira/tickets';
import { byPerson, ownerLabel, type Minutes } from '../minutes/minutes';
import type { Line } from '../types';

export interface Email {
  subject: string;
  body: string;
}
export interface About {
  title: string;
  startedAt: number;
  lines: readonly Line[];
  minutes: Minutes;
  /** the user's name, when it is known */
  me: string | null;
  /** everyone else in the call, as the transcript calls them */
  others: readonly string[];
}

/** what the transcript calls people it has no name for */
const UNNAMED = /\b(Speaker \d+|Other side)\b/g;
const isUnnamed = (who: string) => new RegExp(`^${UNNAMED.source}$`).test(who);

const THIRD: Record<string, string> = { are: 'is', were: 'was', have: 'has', do: 'does', "aren't": "isn't", "weren't": "wasn't", "haven't": "hasn't", "don't": "doesn't", need: 'needs', want: 'wants', agree: 'agrees', plan: 'plans' };
const SHORT: Record<string, string> = { re: 'is', ll: 'will', ve: 'has', d: 'would' };
/** In the app "You" is the user. To the people who get the email it is themselves, so there it becomes the user's name. */
export function named(text: string, me: string | null): string {
  if (!me) return text;
  return text
    .replace(/\bYou['’](re|ll|ve|d)\b/g, (_all, s: string) => `${me} ${SHORT[s]}`)
    .replace(/((?<!\p{L})\p{Lu}\S* and )?\bYou\b(?: ([a-z]+(?:['’]t)?)\b)?/gu, (_all, and: string | undefined, verb: string | undefined) => {
      // "Tom and You have" stays as it is: two people have
      const third = verb && !and ? THIRD[verb.replace('’', "'")] : undefined;
      return `${and ?? ''}${me}${verb ? ` ${third ?? verb}` : ''}`;
    });
}

const date = (at: number, year = true) => new Date(at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });

/** "by Friday" is read on another day than it was said, so the date goes with it when it is certain */
function when(due: string, said: number): string {
  const day = /\d/.test(due) ? null : dayOf(due, said);
  return day ? `${due}, ${date(new Date(`${day}T12:00`).getTime(), false)}` : due;
}

function greeting({ others }: About): string {
  const first = others.length === 1 && !isUnnamed(others[0]) ? /^\p{Script=Latin}+(?= |$)/u.exec(others[0])?.[0] : undefined;
  return `Hi ${first ?? 'all'},`;
}

export function compose(a: About): Email {
  const { minutes: m, me } = a;
  const out = [greeting(a), `Here is what we covered in "${a.title}" on ${date(a.startedAt)}.`, named(m.summary, me)];
  const list = (items: string[]) => items.map((i) => `- ${i}`).join('\n');
  if (m.decisions.length) out.push(`What we decided\n${list(m.decisions.map((d) => named(d.text, me)))}`);
  if (m.tasks.length) {
    out.push('Who does what');
    for (const p of byPerson(m.tasks)) {
      const who = p.owner === 'You' ? (me ?? 'Me') : ownerLabel(p.owner);
      out.push(`${who}\n${list(p.tasks.map((t) => `${named(t.text, me)}${t.due ? ` (${when(t.due, a.startedAt + (a.lines[t.line]?.startMs ?? 0))})` : ''}`))}`);
    }
  }
  out.push('Please tell me if something is wrong or missing.', me ? `Best regards,\n${me}` : 'Best regards');
  return { subject: `Follow-up: ${a.title}, ${date(a.startedAt, false)}`, body: out.join('\n\n') };
}

/** what the user should look at before others read it */
export function hints({ minutes: m, me }: About): string[] {
  const texts = [m.summary, ...m.decisions.map((d) => d.text), ...m.tasks.map((t) => t.text)].map((t) => named(t, me));
  const nameless = [...new Set([...m.tasks.flatMap((t) => (t.owner && isUnnamed(t.owner) ? [t.owner] : [])), ...texts.flatMap((t) => t.match(UNNAMED) ?? [])])];
  return [
    ...(nameless.length ? [`${nameless.join(' and ')} ${nameless.length === 1 ? 'has' : 'have'} no name yet. Put it right in the transcript, and this email follows.`] : []),
    ...(!me ? ['Your name isn’t known, so your tasks are under “Me”. You can type it on the start page.'] : []),
    ...(texts.some((t) => /\b(you|your|yours|yourself)\b/i.test(t)) ? ['The text says “you” somewhere. Check that readers know who is meant.'] : []),
  ];
}

/** where the email opens: the computer's own email app, or a page in the browser */
export const WAYS = ['app', 'outlook', 'gmail'] as const;
export type Way = (typeof WAYS)[number];
export const isWay = (x: unknown): x is Way => WAYS.includes(x as Way);

/** Windows opens no address longer than 2081 characters, and Outlook takes about 2000 on any system */
const SHORT_LINK = 2000;
const LONG_LINK = 8000;

/** The link that opens the email. whole: false when the text is too long for it and has to be pasted. */
export function link(way: Way, { subject, body }: Email, windows: boolean): { url: string; whole: boolean } {
  const [start, title] = { app: ['mailto:?', 'subject'], outlook: ['https://outlook.office.com/mail/deeplink/compose?', 'subject'], gmail: ['https://mail.google.com/mail/?view=cm&fs=1&', 'su'] }[way];
  // half of a character that takes two would make encodeURIComponent throw
  const part = (s: string) => encodeURIComponent(s.toWellFormed());
  const bare = `${start}${title}=${part(subject.replace(/\s+/g, ' ').trim().slice(0, 200))}`;
  const url = `${bare}&body=${part(body.replace(/\r?\n/g, way === 'app' ? '\r\n' : '\n'))}`;
  return url.length <= (windows || way === 'outlook' ? SHORT_LINK : LONG_LINK) ? { url, whole: true } : { url: bare, whole: false };
}
