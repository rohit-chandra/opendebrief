// Summary styles: what else is written down about a standup, a client call, an interview or a one-to-one. No model in here.

export const STYLES = ['general', 'standup', 'client', 'interview', 'one'] as const;
export type Style = (typeof STYLES)[number];
export const isStyle = (s: unknown): s is Style => STYLES.includes(s as Style);

export type Icon = 'check' | 'hand' | 'star' | 'alert' | 'ask' | 'case' | 'gear' | 'compass' | 'sun' | 'hill' | 'talk' | 'flag';
export interface Heading {
  title: string;
  icon: Icon;
  /** what the model is asked to list */
  ask: string;
}
export interface Layout {
  name: string;
  about: string;
  /** the notes go under the person who said them, not under the headings */
  byPerson?: boolean;
  headings: readonly Heading[];
}
export const LAYOUTS: Record<Style, Layout> = {
  general: { name: 'Any meeting', about: 'The summary, the tasks and what was decided', headings: [] },
  standup: {
    name: 'Standup',
    about: 'What each person finished, and what is in their way',
    byPerson: true,
    headings: [
      { title: 'Done', icon: 'check', ask: 'the work that people said they have finished since the last time. Leave out what they still have to do' },
      { title: 'Stuck', icon: 'hand', ask: "what is in somebody's way right now: something they wait for, a problem that stops their work, or help they need" },
    ],
  },
  client: {
    name: 'Client call',
    about: 'What they want, what worries them, what is still open',
    headings: [
      { title: 'What they want', icon: 'star', ask: 'what the client said they want or need. The client is the side that buys or uses the work. Leave out worries and questions' },
      { title: 'Concerns', icon: 'alert', ask: 'what the client is worried or unhappy about, such as a price, a date or something that does not work' },
      { title: 'Open questions', icon: 'ask', ask: 'the questions that were asked and got no clear answer in the call' },
    ],
  },
  interview: {
    name: 'Interview',
    about: 'Their experience, how they work, what they look for',
    headings: [
      { title: 'Experience', icon: 'case', ask: 'what the person being interviewed said about their earlier jobs, skills and results' },
      { title: 'How they work', icon: 'gear', ask: 'how the person being interviewed does things: how they solved a problem, or would handle a situation' },
      { title: 'What they look for', icon: 'compass', ask: 'why the person being interviewed wants a change, what they look for, and when they could start' },
      { title: 'What they asked', icon: 'ask', ask: 'the questions that the person being interviewed asked the others' },
    ],
  },
  one: {
    name: 'One-to-one',
    about: 'What goes well, what is hard, feedback and goals',
    headings: [
      { title: 'Going well', icon: 'sun', ask: 'what somebody said is going well in their work, or that they are happy or proud about. Leave out polite replies' },
      { title: 'Hard right now', icon: 'hill', ask: 'what somebody said is difficult, too much or frustrating for them' },
      { title: 'Feedback', icon: 'talk', ask: 'the feedback that one of them gave the other: praise, criticism or advice about how they work. Leave out the replies to it' },
      { title: 'Goals', icon: 'flag', ask: 'what somebody wants to learn, become or work on in the longer run' },
    ],
  },
};

export function headingPrompt(h: Heading): string {
  return `Now list ${h.ask}.
One on each line, in this form:
[line number] a short, full sentence with the person's name, clear without the transcript
Use the number of the line where it was said. If the transcript has nothing like this, write only: none`;
}

/** The style that a call's name asks for. People who only talk about an interview are not in one. */
const NAMED: readonly [Style, RegExp][] = [
  ['standup', /\b(stand[ -]?up|daily scrum|daily sync)\b/i],
  ['one', /\b(1 ?[:-] ?1|1 on 1|one[ -](on|to)[ -]one|1to1|o3)\b/i],
  ['interview', /\binterview\b(?!.*\b(prep|preparation|debrief|training|feedback|planning|process)\b)/i],
  ['client', /\b(client|customer) (call|meeting|sync|check[ -]?in|review|demo|kick[ -]?off)\b/i],
];
export const guess = (title: string): Style => NAMED.find(([, words]) => words.test(title))?.[0] ?? 'general';
