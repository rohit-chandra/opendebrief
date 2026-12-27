// What the name of a recording tells.

export const KINDS = 'MP3, M4A, WAV, OGG, FLAC, AAC, WebM, MP4, MOV and MKV';
export const isSound = (name: string): boolean => /\.(mp3|m4a|m4b|wav|ogg|oga|opus|flac|aac|webm|weba|mp4|m4v|mov|mkv|mka)$/i.test(name);

/** a date in a name, and its time when it has one */
const DATE = /(?<!\d)(20\d\d)[-_. ]?(\d\d)[-_. ]?(\d\d)(?:[-_. T]{0,3}(?:at )?(\d\d)[-_.: h]?(\d\d)(?:[-_.: m]?(\d\d))?)?(?!\d)/;

function found(name: string): { at: number; from: number; to: number } | null {
  const m = DATE.exec(name);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((x) => Number(x ?? NaN));
  const day = new Date(y, mo - 1, d);
  if (day.getMonth() !== mo - 1 || day.getDate() !== d) return null;
  const time = h <= 23 && mi <= 59;
  const parts = [y, mo - 1, d, time ? h : 12, time ? mi : 0, time && s <= 59 ? s : 0] as const;
  // Zoom writes GMT before its times
  const zone = /gmt$/i.exec(name.slice(0, m.index));
  return { at: zone && time ? Date.UTC(...parts) : new Date(...parts).getTime(), from: zone?.index ?? m.index, to: m.index + m[0].length };
}

/** The date and time in names such as "GMT20261224-150312_Recording.mp4" (in UTC), "2026-12-24 15-03-12.mp3" or "Interview 2026-12-24.m4a", in ms */
export const dateIn = (name: string): number | null => found(name)?.at ?? null;

/** "client_call-final 2026-12-24.mp3" is "client call final": the date has a place of its own */
export function titleOf(name: string): string {
  const base = name.replace(/\.[^.]+$/, '');
  const date = found(base);
  const clean = (s: string) => s.replace(/[_\s]+/g, ' ').replace(/(?<=\p{L}|\d)-(?=\p{L}|\d)/gu, ' ').replace(/^[\s.,()-]+|[\s.,(-]+$/g, '').trim();
  return ([base.slice(0, date?.from), date ? base.slice(date.to) : ''].map(clean).filter(Boolean).join(' ') || base || name).slice(0, 100);
}
