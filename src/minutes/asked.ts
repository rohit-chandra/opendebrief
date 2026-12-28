// Were there words in the call that make something a task? A small model asked for tasks finds some in any call: a click ("you have to
// press allow"), a remark ("my token is getting expired"), or half a sentence that was heard wrong. Its own check lets many of them
// through. So in English, somebody must have taken the work on, asked for it, or said that it still has to be done. Other languages
// have only the model's check. No files in here.

import { speakerLabel } from '../transcript';
import type { Line } from '../types';

const ORDINARY = new Set(['the', 'to', 'and', 'is', 'it', 'you', 'that', 'of', 'we', 'have', 'this', 'for', 'what', 'be', 'are', 'was', 'with', 'so', 'yeah', 'can', 'will', 'do', 'not', 'but', 'they']);
/** nearly half of what is said in English are such words, and hardly any in another language */
const ENGLISH = 0.15;
export function inEnglish(lines: readonly Line[]): boolean {
  const words = lines.flatMap((l) => l.text.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? []);
  return words.filter((w) => ORDINARY.has(w)).length > words.length * ENGLISH;
}

/** "I don't think we have to" */
const NOT_NEEDED = /\b(?:don't|do not|doesn't|didn't|won't) (?:think|have|need|want)\b[^.,;?!]*/gi;
/** speech is full of these, also in the middle of "I'll um I'll do it" */
const spoken = (s: string) => s.replace(/’/g, "'").replace(NOT_NEEDED, ' ').replace(/\b(?:u[hm]+|er+m?|hmm*|just|also|then|maybe|probably|definitely|quickly|really|actually|please)\b[,.]?\s*/gi, (w) => (/^please/i.test(w) ? w : '')).replace(/\b(\S+)(?:\s+\1\b)+/gi, '$1');

const TIME = /\b(?:today|tonight|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:this|next) (?:week|month|morning|afternoon|evening|sprint|quarter)|(?:by|before|after|until|at) (?:the|this|next|lunch|noon|end|christmas)\b|end of (?:the )?(?:day|week|month|year)|(?:in|within) (?:a|an|one|two|three|\d+) (?:hours?|days?|weeks?))\b/i;
/** "I will", "let me", "we need to" */
const TAKES = /\b(?:I|we)(?:'ll| will|'m going to| am going to|'re going to| are going to|'m gonna|'re gonna| gonna| can| could| have to| need to| must|'ve got to| have got to| got to| should| shall)\b(?! (?:see|hear|not|never|imagine|say|tell you|think|remember|believe|understand|be able|be (?:t?here|back|out|away|on|late)|have a problem|raise|mention|admit|agree)\b)|\blet me\b|\bwill do\b|\bcount on me\b|\bleave (?:it|that) (?:to|with) me\b/i;
/** "can you", "somebody should", "the form needs to be fixed" */
const ASKS = /\b(?:can|could|will|would) (?:you|he|she|they|one of|some(?:one|body)|any(?:one|body))\b(?! (?:see|hear|repeat|say|imagine|explain|tell me|believe|understand|remember)\b)|\bwould you mind\b|\bif you could\b|\bplease\b|\b(?:make sure|don't forget|remember) (?:to|that|you)\b|\bI(?: need|'d like| want|'d want| would like) (?:you|him|her|them|some(?:one|body)) to\b|\bwho (?:can (?:take|do|look|help|handle|send|write|fix|make|book|call)|could|will|would|is going to|wants to|takes|is (?:booking|doing|writing|sending|taking|calling))\b/i;
const NEEDS = /\b(?:some(?:one|body)|he|she|they|everyone|everybody|each of us) (?:has|have|needs?|should|must|ought)\b|\b(?:needs|has|have|still have|still need|ought) to be (?!honest|able|careful|sure)|\b(?:it|that|this|which|\w+s|\w+ (?:form|page|report|file|list|ticket|doc|document|plan|test|build|server)) (?:still )?(?:needs?|has|have) (?:to be |fixing|testing|updating|doing)|\b(?:still|left) to (?:do|be done)\b|\b(?:action item|to-?do|follow-?up|next steps?)\b/i;
/** "Priya will send the slides", but not "it will rain" or "they'll say no" */
const WILL = /\b(?!(?:It|That|This|There|What|Which|Who|You|Nobody|Everything|And|But|So|If|When)\b)(?:[Hh]e|[Ss]he|[Tt]hey|[Ss]ome(?:one|body)|[A-Z]\p{Ll}+)(?:'ll| will| is going to|'s going to| are going to)\b(?! (?:not|never|be|say|let|have|see|know|think|like|need|want|tell|probably|come|go|get|love|hate|understand|ask)\b)/u;
/** "You need to", "let's": work for later only with a day. Otherwise it is how something works, or what to press now */
const TOLD = /\b(?:you(?:'ll)? (?:have to|need to|should|must|can|could|will)|you'll|let's)\b/i;
const HAVE_TO = /\byou (?:have to|need to|should|must|could)\b/i;
const AGREES = /^\W*(?:(?:yes|yeah|yep|sure|okay|ok|of course|absolutely|no problem|alright|all right|fine|got it|will do|definitely|I can|I will|I'll)\b)/i;
/** done with the hands while everyone watches */
const LIVE = /\b(?:click|scroll|unmute|mute|refresh|zoom in|press|(?:stop|start) sharing|shar(?:e|ing) (?:my|the|your|a) (?:screen|window)|open (?:it|this|that) here|(?:show|tell|ask) you|(?:can|could) you (?:now )?(?:select|open (?!an? )|go (?:back )?to)|as you (?:can )?see|(?:jump|hop|drop|go) (?:to|off|on|into) (?:my|the|another) (?:next )?(?:call|meeting))\b/i;

/** the sentences of a line that are not about something people do while they talk */
const sentences = (l: Line) => spoken(l.text).split(/(?<=[.?!])\s+/).filter((s) => TIME.test(s) || !LIVE.test(s));
const takes = (l: Line) => sentences(l).some((s) => TAKES.test(s));
const asks = (l: Line) => sentences(l).some((s) => ASKS.test(s) || NEEDS.test(s) || WILL.test(s) || (TOLD.test(s) && TIME.test(s)));
const agrees = (l: Line) => AGREES.test(spoken(l.text));

/** Whether somebody takes work on in this line, asks for it, says that it still has to be done, or agrees to what they were just asked. */
export function askedFor(at: number, lines: readonly Line[]): boolean {
  const l = lines[at];
  // "Sure, by the end of the month"
  return takes(l) || asks(l) || (sentences(l).length > 0 && agrees(l) && lines.slice(Math.max(0, at - 2), at).some((x) => speakerLabel(x) !== speakerLabel(l) && (asks(x) || sentences(x).some((s) => HAVE_TO.test(s)))));
}

/** Whether this line asks for work that is not taken on yet. */
export const asksFor = (at: number, lines: readonly Line[]): boolean => asks(lines[at]);
