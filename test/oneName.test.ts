import { describe, expect, it } from 'vitest';
import { onlyOther, othersIn, type CallSample } from '../src/names/attribute';
import { OneName, sameName } from '../src/names/oneName';
import { readCall, type AxNode } from '../src/names/parse';
import { NameTracker } from '../src/names/tracker';
import { Transcript } from '../src/transcript';

const FULL = 'Rao, Meera (Contractor)';
const HINT = 'Context menu is available';
const node = (r: string, o: Partial<AxNode> = {}, ...k: AxNode[]): AxNode => ({ r, ...o, ...(k.length ? { k } : {}) });
/** Teams on Windows: a tile that marks who talks with its last child, and has no label with the name inside */
const tile = (words: string, talking = false, ...inside: AxNode[]) => node('menu item', { t: `${words}, ${HINT}` }, ...inside, node('panel', { c: [talking ? 'vdi-frame-occlusion' : 'other'] }));
const call = (title: string, tiles: AxNode[], one = false) => {
  const t = `${title} | Microsoft Teams`;
  return { title: t, tree: node('frame', { t }, node('push button', { i: 'hangup-button', t: 'Leave' }), ...(one ? [node('push button', { i: 'hold-button', t: 'Hold' })] : []), ...tiles) };
};
const read = (title: string, tiles: AxNode[], one = false) => readCall('teams', [call(title, tiles, one)]);

describe('Teams tiles with the family name first', () => {
  it('a call with one person: the tile and the title give the same name', () => {
    for (const tiles of [[tile(`${FULL}, video is on`, true)], [tile(`${FULL}, video is on`)], [tile(FULL, true)], [tile(FULL, true, node('label', { t: 'Rao' }))], [tile(FULL, true, node('label', { t: 'Rao, Meera' }))], []])
      expect(read(FULL, tiles, true)).toMatchObject({ speaking: [FULL], participants: [FULL] });
  });
  it('a meeting: the given name stays with the family name, so two people of one family are two', () => {
    const r = read('Weekly sync', [tile(`${FULL}, video is on, Weekly sync`, true), tile('Rao, Anil, Weekly sync, muted'), tile('Myself video, De la Cruz, Ana María, Weekly sync, Unmuted')]);
    expect(r).toEqual({ speaking: [FULL], participants: [FULL, 'Rao, Anil', 'De la Cruz, Ana María'], me: 'De la Cruz, Ana María' });
  });
  it("Teams' words and the meeting's title are never a given name", () => {
    for (const next of ['Planning', 'Unverified', 'Guest', 'Presenter', 'Muted', 'Pinned', 'Raised hand', 'video is on', 'Has control of production tools'])
      expect(read('Planning', [tile(`Christa, ${next}, muted`)]).participants).toEqual(['Christa']);
    expect(read('Anna Becker, Jonas Weber', [tile('Jonas Weber, Anna Becker, Jonas Weber, muted'), tile('Anna Becker, Anna Becker, Jonas Weber')]).participants).toEqual(['Jonas Weber', 'Anna Becker']);
  });
  it('the People panel gives the whole name of a tile', () => {
    const people = node('tree', { t: 'Attendees' }, node('tree item', { t: 'García Márquez, Ana, Organizer, Unmuted' }));
    expect(read('Weekly sync', [tile('García Márquez, Ana, video is on', true), people])).toMatchObject({ speaking: ['García Márquez, Ana'], participants: ['García Márquez, Ana'] });
  });
});

describe('one name through the whole call', () => {
  const at = (ms: number, participants: string[], speaking: string[] = [], me: string | null = null): CallSample => ({ ms, participants, speaking, me });
  const names = (samples: CallSample[], mine: string[] = []) => {
    const n = new OneName(mine);
    samples.forEach((s) => n.learn(s));
    return (x: string) => n.of(x);
  };
  it('every form becomes the fullest one', () => {
    const of = names([at(0, ['Rao']), at(1, ['Meera Rao']), at(2, ['Rao, Meera']), at(3, [FULL])]);
    for (const x of ['Rao', 'rao', 'Meera Rao', 'Rao, Meera', FULL]) expect(of(x)).toBe(FULL);
    expect(of('Tom Berg')).toBe('Tom Berg');
  });
  it('two people are never joined', () => {
    expect(names([at(0, ['Rao']), at(1, ['Rao, Meera', 'Rao, Anil'])])('Rao')).toBe('Rao');
    expect(names([at(0, ['Rao', 'Rao, Meera'])])('Rao')).toBe('Rao');
    expect(names([at(0, ['Ann Lee']), at(1, ['Ann Lee (Contoso)', 'Ann Lee (Fabrikam)'])])('Ann Lee')).toBe('Ann Lee');
    expect(sameName('Ann Lee (Contoso)', 'Ann Lee (Fabrikam)')).toBe(false);
  });
  it("the user's own name stays, so that they are still told from the others", () => {
    const samples = [at(0, ['Meera Rao', 'Tom Berg']), at(1, [FULL, 'Tom Berg'], [], FULL)];
    expect(names(samples, ['Meera Rao'])('Meera Rao')).toBe('Meera Rao');
    expect(othersIn(samples, { myNames: ['Meera Rao'] })).toEqual(['Tom Berg']);
  });
  it('an older recording with both names has one other person', () => {
    const old = [at(0, ['Rao'], ['Rao']), at(1, [FULL], [FULL])];
    expect(othersIn(old)).toEqual([FULL]);
    expect(onlyOther(old)).toBe(FULL);
  });
  it('lines written before the full name was seen get it too, also long after', () => {
    const line = (startMs: number) => ({ track: 'them' as const, startMs, endMs: startMs + 3000, words: 'here is what we decided last week for the release'.split(' ').map((w, i) => ({ text: ` ${w}`, ms: startMs + i * 300 })) });
    const t = new Transcript();
    t.add(line(1000));
    const samples: CallSample[] = [];
    for (let ms = 0; ms < 400_000; ms += 400) samples.push(at(ms, ['Rao'], ['Rao']));
    expect(t.lines(samples).map((l) => l.speaker)).toEqual(['Rao']);
    t.add(line(402_000));
    // the form changes in the middle of the line
    for (let ms = 400_000; ms < 410_000; ms += 400) samples.push(ms < 403_600 ? at(ms, ['Rao'], ['Rao']) : at(ms, [FULL], [FULL]));
    expect(t.lines(samples).map((l) => l.speaker)).toEqual([FULL, FULL]);
  });
  it('the line above the live text says the full name', () => {
    const n = new NameTracker(() => [], () => {});
    const window = (tiles: AxNode[], one: boolean) => ({ t: 1, app: 'ms-teams.exe', windows: [call(FULL, tiles, one)] });
    n.reading(window([], true));
    n.reading(window([tile(`${FULL}, video is on`, true)], true));
    expect(n.state).toMatchObject({ people: 1, talking: [FULL] });
    // a call that has only the other person's name for a title goes by its date
    expect(n.title).toBeNull();
  });
});
