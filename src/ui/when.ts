// Dates, times and lengths of past meetings, in words.

const DAY = 86_400_000;
const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);

/** "Today", "Yesterday", "Tomorrow", "Monday, December 21", or with the year when it was another one */
export function day(ms: number, now = Date.now()): string {
  // days with a clock change are an hour shorter or longer
  const ago = Math.round((midnight(now) - midnight(ms)) / DAY);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  if (ago === -1) return 'Tomorrow';
  const year = new Date(ms).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' as const };
  return new Date(ms).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', ...year });
}

/** "4:05 PM" or "16:05", as this computer writes it */
export const time = (ms: number): string => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function length(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'Under 1 min';
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

/** "Priya Shah, Tom Berg and you", or "Priya Shah, Tom Berg, Ana Ruiz and 2 more" */
export function names(people: readonly string[]): string {
  const all = [...people.filter((p) => p !== 'You'), ...(people.includes('You') ? ['you'] : [])];
  if (all.length < 2) return all[0] === 'you' ? 'Only you' : (all[0] ?? '');
  const shown = all.length > 4 ? [...all.slice(0, 3), `${all.length - 3} more`] : all;
  return `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}

/** days since the Monday of that week */
const weekday = (ms: number) => (new Date(ms).getDay() + 6) % 7;
/** the heading that a meeting stands under in a long list: "This week", "Last week", "Earlier in December", "November" or "November 2025" */
export function period(ms: number, now = Date.now()): string {
  const weeks = Math.round((midnight(now) - weekday(now) * DAY - (midnight(ms) - weekday(ms) * DAY)) / (7 * DAY));
  if (weeks <= 0) return 'This week';
  if (weeks === 1) return 'Last week';
  const [then, today] = [new Date(ms), new Date(now)];
  const month = then.toLocaleDateString('en-US', { month: 'long' });
  if (then.getFullYear() !== today.getFullYear()) return `${month} ${then.getFullYear()}`;
  return then.getMonth() === today.getMonth() ? `Earlier in ${month}` : month;
}
/** "Today", "Yesterday", "Tue 15" within these two weeks, or "Sep 4" */
export function date(ms: number, now = Date.now()): string {
  const d = day(ms, now);
  if (d === 'Today' || d === 'Yesterday') return d;
  const near = /week$/.test(period(ms, now));
  const at = new Date(ms);
  return near ? `${at.toLocaleDateString('en-US', { weekday: 'short' })} ${at.getDate()}` : at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
