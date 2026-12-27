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
