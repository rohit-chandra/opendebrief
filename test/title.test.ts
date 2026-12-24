import { describe, expect, it } from 'vitest';
import type { AxNode, AxWindow } from '../src/names/parse';
import { meetingTitle, Titles } from '../src/names/title';

const win = (title: string, ...k: AxNode[]): AxWindow => ({ title, tree: { r: 'frame', t: title, k } });
const teams = (t: string, people: string[] = []) => meetingTitle('teams', [win(t)], people);
const meet = (t: string) => meetingTitle('meet', [win(t)], []);
const zoom = (t: string, ...k: AxNode[]) => meetingTitle('zoom', [win(t, ...k)], []);

describe('the meeting title', () => {
  it('Teams', () => {
    expect(teams('Weekly sync | Microsoft Teams')).toBe('Weekly sync');
    expect(teams('(2) Weekly sync | Microsoft Teams')).toBe('Weekly sync');
    expect(teams('Meeting compact view | Weekly sync | Microsoft Teams')).toBe('Weekly sync');
    expect(teams('Apollo | Weekly sync | Microsoft Teams')).toBe('Apollo | Weekly sync');
    expect(teams('Weekly sync | Contoso | sam@contoso.com | Microsoft Teams')).toBe('Weekly sync');
    expect(teams('Meeting with Priya Shah | Microsoft Teams', ['Priya Shah'])).toBe('Meeting with Priya Shah');
    expect(teams('Weekly sync | Microsoft Teams - Google Chrome')).toBe('Weekly sync');
    for (const none of ['Microsoft Teams', 'Chat | Priya Shah | Microsoft Teams', 'Calendar | Microsoft Teams', 'Meeting compact view | Microsoft Teams', 'Weekly sync', '']) expect(teams(none)).toBeNull();
  });
  it('a call that is titled with who is in it has none', () => {
    expect(teams('Priya Shah | Microsoft Teams', ['Sam Lee', 'Priya Shah'])).toBeNull();
    expect(teams('Priya Shah, Tom Berg | Microsoft Teams', ['Sam Lee', 'Priya Shah', 'Tom Berg'])).toBeNull();
  });
  it('Meet', () => {
    for (const end of ['', ' - Google Chrome', ' - Google Chrome - Person 1', ' — Mozilla Firefox', ' — Mozilla Firefox Private Browsing', ' and 2 more pages - Work - Microsoft\u200b Edge', ' - Brave']) expect(meet(`Meet - Q1 plan - draft${end}`)).toBe('Q1 plan - draft');
    expect(meet('Meet – Q1 plan - Google Chrome')).toBe('Q1 plan');
    for (const none of ['Meet - abc-defg-hij - Google Chrome', 'Google Meet - Google Chrome', 'How to meet people - Google Chrome']) expect(meet(none)).toBeNull();
  });
  it("the page's own title wins, because a browser can add its profile", () => {
    expect(meetingTitle('meet', [win('Meet - Q1 plan - Work - Microsoft\u200b Edge', { r: 'document web', t: 'Meet - Q1 plan' })], [])).toBe('Q1 plan');
  });
  it('Zoom', () => {
    expect(zoom('Design review')).toBe('Design review');
    expect(zoom('Zoom Meeting', { r: 'AXButton', i: 'MeetingTopBarInfoButton', d: "Sam's Zoom Meeting" })).toBe("Sam's Zoom Meeting");
    for (const none of ['Zoom Meeting', 'Zoom Meeting 40-Minutes', 'Zoom Workplace', 'Zoom Webinar', 'Meeting', 'Participants (4)']) expect(zoom(none)).toBeNull();
  });
  it('the one that was there longest counts', () => {
    const t = new Titles();
    expect(t.best).toBeNull();
    for (const x of ['Lobby', null, 'Weekly sync', 'Weekly sync', null, null]) t.add(x);
    expect(t.best).toBe('Weekly sync');
  });
});
