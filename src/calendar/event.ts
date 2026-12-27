// A meeting in the user's calendar, whichever calendar it comes from.

import { norm } from '../names/attribute';

export type Reply = 'yes' | 'maybe' | 'no' | null;
export interface Guest {
  name: string;
  email: string | null;
  /** what they answered to the invitation, when the calendar says so */
  reply: Reply;
}
export interface Event {
  id: string;
  title: string;
  /** in ms since 1970 */
  start: number;
  end: number;
  /** the others: without the user, and without rooms */
  guests: Guest[];
}
/** the user, as calendars may write them */
export interface Me {
  names: string[];
  emails: string[];
}

/** "priya.shah@northwind.example" is "Priya Shah"; null when the address has no such name in it */
export function nameIn(email: string): string | null {
  const parts = email.split('@')[0].replace(/\+.*/, '').split(/[._-]+/).filter((p) => /^\p{L}{2,}$/u.test(p));
  return parts.length === 2 || parts.length === 3 ? parts.map((p) => p[0].toUpperCase() + p.slice(1).toLowerCase()).join(' ') : null;
}

/** The name as it is shown: "Shah, Priya (Contoso)" is "Priya Shah" */
export function plainName(name: string): string {
  const s = name.replace(/\s*[([|].*$/, '').replace(/^["']|["']$/g, '').replace(/\s+/g, ' ').trim();
  const m = /^([^,@]+),\s*([^,@]+)$/.exec(s);
  return m && norm(s) !== s.toLocaleLowerCase() ? `${m[2].trim()} ${m[1].trim()}` : s;
}

/** null: a guest without a name or address */
export function guest(name: string | null, email: string | null, reply: Reply): Guest | null {
  const mail = email && /^\S+@\S+$/.test(email) ? email.toLowerCase() : null;
  const said = plainName(name ?? '');
  // many calendars put the address where the name should be
  const shown = said && !said.includes('@') ? said : (mail && nameIn(mail)) || mail || said;
  return shown ? { name: shown.slice(0, 100), email: mail, reply } : null;
}

export const isMe = (g: Guest, me: Me): boolean => (!!g.email && me.emails.includes(g.email)) || me.names.some((n) => n && norm(plainName(n)) === norm(g.name));

/** each once, and not the user */
export function others(all: readonly (Guest | null)[], me: Me): Guest[] {
  const out: Guest[] = [];
  for (const g of all) if (g && !isMe(g, me) && !out.some((o) => (o.email && o.email === g.email) || norm(o.name) === norm(g.name))) out.push(g);
  return out;
}
