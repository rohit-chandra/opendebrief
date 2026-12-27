import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fitted, listIn } from '../src/jira/jira';
import { reason } from '../src/jira/mcp';
import { trusted, type Fetch } from '../src/jira/oauth';
import { dayOf, description, samePerson, ticketsOf, type Ticket } from '../src/jira/tickets';
import { JIRA_SERVER, JiraAccount, type Meeting } from '../src/main/jira';
import type { Line } from '../src/types';
// @ts-expect-error plain JavaScript, shared with the scripts
import { atlassian, throughBrowser, TOOLS } from './jira/atlassian.mjs';

const line = (startMs: number, speaker: string | null, text: string, track: Line['track'] = 'them'): Line => ({ track, startMs, endMs: startMs + 2000, speaker, text });
const lines = [line(1000, 'Priya Shah', 'I will write the release notes by Friday.'), line(4000, null, 'I will fix the payment form.', 'me'), line(9000, 'Tom Berg', 'Somebody should call the bank.')];
const tasks = [
  { text: 'Write the release notes', owner: 'Priya Shah', due: 'by Friday', line: 0 },
  { text: 'Fix the payment form', owner: 'You', due: null, line: 1 },
  { text: 'Call the bank', owner: null, due: null, line: 2 },
];
const meeting = (): Meeting => ({ dir: mkdtempSync(join(tmpdir(), 'od-m-')), title: 'Release', startedAt: new Date(2026, 11, 22, 9, 30).getTime(), lines, minutes: { title: 'Release', summary: '', decisions: [], tasks } });
const drafts = (...n: number[]) => n.map((task) => ({ task, title: tasks[task].text, assignee: null, due: null }));
const inFile = (m: Meeting) => (existsSync(join(m.dir, 'tickets.json')) ? (JSON.parse(readFileSync(join(m.dir, 'tickets.json'), 'utf8')) as Ticket[]) : []);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let server: any;
let data: string;
let opened: string[];
let allow: boolean | null;
const lock = { lock: (t: string) => Buffer.from(t).toString('base64'), open: (t: string) => Buffer.from(t, 'base64').toString() };
const account = (o: { fetch?: Fetch; safe?: { lock(t: string): string | null; open(t: string): string | null } } = {}) =>
  new JiraAccount({
    data,
    // the app's own address, but on the stand-in
    server: server.origin + new URL(JIRA_SERVER).pathname + new URL(JIRA_SERVER).search,
    fetch: o.fetch ?? fetch,
    safe: o.safe ?? lock,
    open: (url) => {
      opened.push(url);
      if (allow !== null) void throughBrowser(url, allow);
    },
    raise: () => {},
    changed: () => {},
  });
const ready = async (a = account()) => {
  await a.signIn();
  expect(a.state).toMatchObject({ step: 'in', error: null });
  await a.project({ key: 'WEB', name: 'Website' });
  return a;
};

beforeEach(async () => {
  server = await atlassian();
  data = mkdtempSync(join(tmpdir(), 'od-j-'));
  opened = [];
  allow = true;
});
afterEach(() => server.close());

describe('signing in', () => {
  it("goes through the company's page and reads the sites, the person and the kinds of ticket", async () => {
    const a = await ready();
    expect(a.state).toMatchObject({ me: { id: 'u-sam', name: 'Sam Lee' }, site: { id: 'site-1' }, project: { key: 'WEB' }, types: ['Epic', 'Task', 'Bug'], type: 'Task', kept: true });
  });

  it('is kept, with the project and kind of ticket, and never in plain text', async () => {
    const a = await ready();
    a.type('Bug');
    const file = readFileSync(join(data, 'jira.json'), 'utf8');
    expect(file).not.toMatch(/access|refresh/);
    const b = account();
    expect(b.state.step).toBe('loading');
    await b.load();
    expect(b.state).toMatchObject({ step: 'in', project: { key: 'WEB' }, type: 'Bug' });
    expect(opened).toHaveLength(1);
  });

  it('is not kept on a computer without a safe', async () => {
    const a = await ready(account({ safe: { lock: () => null, open: () => null } }));
    expect(a.state.kept).toBe(false);
    expect(JSON.parse(readFileSync(join(data, 'jira.json'), 'utf8'))).not.toHaveProperty('keys');
    expect(account().state.step).toBe('out');
  });

  it('asks again when the safe can no longer be opened', async () => {
    await ready();
    const b = account({ safe: { lock: () => null, open: () => { throw new Error('other user'); } } });
    await b.load();
    expect(b.state).toMatchObject({ step: 'out', error: 'Sign in to Jira again.' });
  });

  it('says so when access was not allowed, and can be tried again', async () => {
    allow = false;
    const a = account();
    await a.signIn();
    expect(a.state.step).toBe('out');
    expect(a.state.error).toMatch(/not allowed/);
    allow = true;
    await ready(a);
  });

  it('can be cancelled, and the old page then does nothing', async () => {
    allow = null;
    const a = account();
    const going = a.signIn();
    while (!opened.length) await new Promise((r) => setTimeout(r, 5));
    expect(a.state.step).toBe('waiting');
    a.openAgain();
    expect(opened).toHaveLength(2);
    a.cancel();
    await going;
    expect(a.state).toMatchObject({ step: 'out', error: null });
    await expect(throughBrowser(opened[0])).rejects.toThrow();
    allow = true;
    await ready(a);
  });

  it('takes no code but the one it asked for', async () => {
    allow = null;
    const a = account();
    const going = a.signIn();
    while (!opened.length) await new Promise((r) => setTimeout(r, 5));
    const back = new URL(opened[0]).searchParams.get('redirect_uri')!;
    expect((await fetch(`${back}?code=stolen&state=guess`)).status).toBe(404);
    expect((await fetch(`${back}?error=access_denied`)).status).toBe(404);
    expect(a.state.step).toBe('waiting');
    await throughBrowser(opened[0]);
    await going;
    expect(a.state.step).toBe('in');
  });

  it('stops when Atlassian names a server that is not its own', () => {
    const real = 'https://mcp.atlassian.com/v2/mcp';
    expect(trusted('https://auth.atlassian.com/x', real)).toBeTruthy();
    for (const bad of ['https://atlassian.com.evil.example/', 'https://evilatlassian.com/', 'http://auth.atlassian.com/', 'http://127.0.0.1:5/']) expect(() => trusted(bad, real)).toThrow();
  });

  it('tells about a company that lets no app in, or none that makes tickets', async () => {
    server.blocked = true;
    const a = account();
    await a.signIn();
    expect(a.state.error).toMatch(/Atlassian settings.*admin/);
    server.blocked = false;
    server.tools = TOOLS.filter((t: { name: string }) => t.name !== 'createJiraIssue');
    await a.load();
    expect(a.state.error).toMatch(/write_jira/);
    server.tools = TOOLS;
    a.signOut();
    await ready(a);
  });

  it('renews its key once, also when several questions need it at the same time', async () => {
    server.life = 60; // less than the two minutes in which a key counts as old
    const a = await ready();
    server.asked.length = 0;
    await Promise.all([a.projects(''), a.projects('web'), a.people('Tom')]);
    const renewed = server.asked.filter((x: string) => x === 'token refresh_token').length;
    expect(renewed).toBe(1);
    expect(a.state.step).toBe('in');
  });

  it('gets over a key that ends early and a server that forgot the session', async () => {
    const a = await ready();
    server.expire();
    server.forget();
    expect(await a.projects('mobile')).toEqual([{ key: 'APP', name: 'Mobile app' }]);
  });

  it('asks to sign in again when the company took access back', async () => {
    const a = await ready();
    server.revoke();
    await a.projects('');
    expect(a.state).toMatchObject({ step: 'out', error: 'The sign-in to Jira has ended. Sign in again.' });
    expect(account().state.step).toBe('out');
  });

  it('gives its keys back when the person signs out', async () => {
    const a = await ready();
    a.signOut();
    for (let i = 0; i < 100 && !server.asked.at(-1).startsWith('revoke'); i++) await new Promise((r) => setTimeout(r, 5));
    expect(server.asked.at(-1)).toBe('revoke, 0 left');
    expect(a.state).toMatchObject({ step: 'out', me: null, sites: [], error: null });
  });

  it('stays signed in while there is no network', async () => {
    let down = false;
    const a = await ready(account({ fetch: (u, i) => (down ? Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED')) : fetch(u, i)) }));
    down = true;
    expect(await a.projects('')).toEqual([]);
    expect(a.state).toMatchObject({ step: 'in' });
    expect(a.state.error).toMatch(/could not be reached/);
    down = false;
    expect(await a.projects('')).toHaveLength(3);
    expect(a.state.error).toBeNull();
  });
});

describe('a company proxy', () => {
  it('does not sign anyone out by refusing', async () => {
    let refuse = false;
    server.life = 60;
    const a = await ready(account({ fetch: async (u, i) => (refuse ? new Response('<h1>Blocked by policy</h1>', { status: 403 }) : fetch(u, i)) }));
    refuse = true;
    await a.projects('');
    expect(a.state.step).toBe('in');
    refuse = false;
    expect(await a.projects('')).toHaveLength(3);
  });
});

describe('making tickets', () => {
  it('makes only what was approved, with the words it came from', async () => {
    const a = await ready();
    const m = meeting();
    a.show(m.dir, tasks);
    await a.create(m, { drafts: [{ task: 0, title: ' Write the\nnotes ', assignee: 'u-priya', due: '2026-12-25' }], quote: true });
    expect(server.tickets).toEqual([expect.objectContaining({ cloudId: 'site-1', projectKey: 'WEB', issueType: 'Task', summary: 'Write the notes', assignee: 'u-priya', additional_fields: { duedate: '2026-12-25' }, contentFormat: 'markdown' })]);
    expect(server.tickets[0].description).toBe('> I will write the release notes by Friday.\n\nPriya Shah, 00:01 into the meeting\n\nWhen, as it was said: by Friday\n\nFrom the meeting "Release" on December 22, 2026. Written with OpenDebrief.');
    expect(inFile(m)).toEqual([expect.objectContaining({ key: 'WEB-231', url: `${server.origin}/browse/WEB-231`, line: 0 })]);
    expect(a.show(m.dir, tasks).tickets.map((t) => t?.key)).toEqual(['WEB-231', undefined, undefined]);
  });

  it('leaves the words out when asked to', async () => {
    const a = await ready();
    await a.create(meeting(), { drafts: drafts(0), quote: false });
    expect(server.tickets[0].description).not.toMatch(/release notes|Priya/);
  });

  it('never makes a ticket twice', async () => {
    const a = await ready();
    const m = meeting();
    a.show(m.dir, tasks);
    await Promise.all([a.create(m, { drafts: drafts(0, 0, 1), quote: true }), a.create(m, { drafts: drafts(0, 1), quote: true })]);
    await a.create(m, { drafts: drafts(0, 1, 2), quote: true });
    expect(server.tickets.map((t: { summary: string }) => t.summary)).toEqual(tasks.map((t) => t.text));
    // also after the app was closed
    const b = account();
    await b.load();
    await b.create(m, { drafts: drafts(0, 1, 2), quote: true });
    expect(server.tickets).toHaveLength(3);
  });

  it("goes on after one that Jira refuses, and gives Jira's reason", async () => {
    server.onCreate = (x: { summary: string }) => {
      if (x.summary.startsWith('Fix')) throw Object.assign(new Error(), { answer: { errorMessages: [], errors: { customfield_10010: 'Team is required.' } } });
    };
    const a = await ready();
    const m = meeting();
    a.show(m.dir, tasks);
    await a.create(m, { drafts: drafts(0, 1, 2), quote: true });
    expect(server.tickets).toHaveLength(2);
    expect(a.state.problems).toEqual({ 1: 'customfield_10010: Team is required. Choose another kind of ticket, or make this one in Jira.' });
    expect(a.state.sending).toEqual([]);
    expect(inFile(m).map((t) => t.line)).toEqual([0, 2]);
    server.onCreate = () => {};
    await a.create(m, { drafts: drafts(1), quote: true });
    expect(a.state.problems).toEqual({});
    expect(server.tickets).toHaveLength(3);
  });

  it.each(['break', 'break after'])('says it does not know when the connection ends (%s), and does not send again by itself', async (how) => {
    server.onCreate = () => how;
    const a = await ready();
    const m = meeting();
    a.show(m.dir, tasks);
    await a.create(m, { drafts: drafts(0), quote: true });
    expect(server.asked.filter((x: string) => x.endsWith('createJiraIssue'))).toHaveLength(1);
    expect(a.state.problems[0]).toMatch(/look in Jira/);
    expect(inFile(m)).toEqual([expect.objectContaining({ key: null })]);
    expect(account().show(m.dir, tasks).tickets[0]).toMatchObject({ key: null });
    // the person looked and sends it again
    server.onCreate = () => {};
    await a.create(m, { drafts: drafts(0), quote: true });
    expect(inFile(m)).toEqual([expect.objectContaining({ key: expect.stringMatching(/^WEB-/) })]);
  });

  it('puts the day into the text when the project has no due date', async () => {
    server.onCreate = (x: { additional_fields?: object }) => {
      if (x.additional_fields) throw new Error('Failed to create issue: {"errorMessages":[],"errors":{"duedate":"Field \'duedate\' cannot be set. It is not on the appropriate screen, or unknown."}}');
    };
    const a = await ready();
    const m = meeting();
    await a.create(m, { drafts: [{ ...drafts(0)[0], due: '2026-12-25' }], quote: true });
    expect(server.tickets).toHaveLength(1);
    expect(server.tickets[0].description).toMatch(/^Due: 2026-12-25/);
  });

  it('stops when access is taken back in the middle, and marks nothing as sent', async () => {
    const a = await ready();
    const m = meeting();
    server.onCreate = () => void server.revoke();
    await a.create(m, { drafts: drafts(0, 1, 2), quote: true });
    expect(server.tickets).toHaveLength(1);
    expect(a.state).toMatchObject({ step: 'out', sending: [] });
    expect(inFile(m).map((t) => t.key)).toEqual(['WEB-231']);
  });

  it('sends nothing when the list of tickets is damaged or the folder is gone', async () => {
    const a = await ready();
    const m = meeting();
    writeFileSync(join(m.dir, 'tickets.json'), '[{"key"');
    await a.create(m, { drafts: drafts(0), quote: true });
    expect(a.state.error).toBeTruthy();
    await a.create({ ...m, dir: join(m.dir, 'gone') }, { drafts: drafts(0), quote: true });
    expect(a.state.error).toBeTruthy();
    expect(server.tickets).toEqual([]);
  });

  it('works with the older names of the tools', async () => {
    const s = { type: 'string' };
    const old = (name: string, properties: object, required: string[]) => ({ name, inputSchema: { properties, required } });
    server.tools = [
      ...TOOLS.slice(0, 2),
      old('getVisibleJiraProjects', { cloudId: s, searchString: s }, ['cloudId']),
      old('getJiraProjectIssueTypesMetadata', { cloudId: s, projectIdOrKey: s }, ['cloudId', 'projectIdOrKey']),
      old('createJiraIssue', { cloudId: s, projectKey: s, issueTypeName: s, summary: s, description: s, assignee_account_id: s, additional_fields: { type: 'object' } }, ['cloudId', 'projectKey', 'issueTypeName', 'summary']),
    ];
    const a = await ready();
    expect(await a.projects('web')).toHaveLength(1);
    await a.create(meeting(), { drafts: [{ ...drafts(0)[0], assignee: 'u-tom' }], quote: true });
    expect(server.tickets[0]).toMatchObject({ issueTypeName: 'Task', assignee_account_id: 'u-tom' });
  });
});

describe('boards and sprints', () => {
  const team = { id: 11, name: 'Website team' };
  const [running, next] = [{ id: 42, name: 'Sprint 8', active: true }, { id: 43, name: 'Sprint 9', active: false }];
  const made = () => server.tickets.map((t: { key: string; sprint?: number }) => [t.key, t.sprint ?? null]);

  it("offers the project's own boards, and the sprints that are not over", async () => {
    const a = await ready();
    expect(a.state).toMatchObject({ boards: [team, { id: 12, name: 'Website support' }], board: null, sprints: null, sprint: null });
    expect(await a.boards('SUPP')).toEqual([{ id: 12, name: 'Website support' }]);
    await a.board(team);
    expect(a.state).toMatchObject({ board: team, sprints: [running, next], sprint: null, reading: false });
  });

  it('puts tickets into the chosen sprint, and into the backlog without one', async () => {
    const a = await ready();
    const m = meeting();
    await a.board(team);
    await a.create(m, { drafts: drafts(0), quote: false });
    a.sprint(43);
    await a.create(m, { drafts: drafts(1), quote: false });
    expect(made()).toEqual([['WEB-231', null], ['WEB-232', 43]]);
    a.sprint(999); // not one it was shown
    expect(a.state.sprint).toBeNull();
  });

  it('chooses the only board, and says when a board has no sprints', async () => {
    const a = await ready();
    await a.project({ key: 'APP', name: 'Mobile app' });
    expect(a.state).toMatchObject({ board: { id: 21 }, sprints: [], type: 'Task' });
    await a.project({ key: 'WEB', name: 'Website' });
    await a.board({ id: 12, name: 'Website support' });
    expect(a.state).toMatchObject({ board: { id: 12 }, sprints: null, error: null, reading: false });
    await a.project({ key: 'OPS', name: 'Operations' });
    expect(a.state).toMatchObject({ boards: [], board: null, type: 'Task' });
  });

  it('remembers them, and moves on with the running sprint', async () => {
    const a = await ready();
    await a.board(team);
    a.sprint(42);
    const again = async () => {
      const b = account();
      await b.load();
      return b.state;
    };
    expect(await again()).toMatchObject({ board: team, sprint: running });
    server.boards[0].sprints = [{ id: 42, name: 'Sprint 8', state: 'closed' }, { id: 43, name: 'Sprint 9', state: 'active' }];
    expect((await again()).sprint).toEqual({ ...next, active: true });
    server.boards[0].sprints = [{ id: 44, name: 'Sprint 10', state: 'future' }];
    expect((await again()).sprint).toBeNull();
  });

  it('does not take a sprint that was planned for later as the running one', async () => {
    const a = await ready();
    await a.board(team);
    a.sprint(43);
    server.boards[0].sprints = [{ id: 50, name: 'Other', state: 'active' }];
    const b = account();
    await b.load();
    expect(b.state.sprint).toBeNull();
  });

  it('keeps the ticket when the sprint refuses it, and never makes a second one', async () => {
    const a = await ready();
    const m = meeting();
    await a.board(team);
    a.sprint(42);
    a.show(m.dir, tasks);
    server.onPlan = () => {
      throw new Error('The sprint is over.');
    };
    await a.create(m, { drafts: drafts(0), quote: false });
    expect(a.state.problems[0]).toBe('WEB-231 is made, but not in Sprint 8: The sprint is over. Move it there in Jira.');
    expect(inFile(m)[0].key).toBe('WEB-231');
    await a.create(m, { drafts: drafts(0), quote: false });
    expect(server.tickets).toHaveLength(1);
  });

  it('tries the sprint once more when the connection breaks', async () => {
    const a = await ready();
    await a.board(team);
    a.sprint(42);
    let n = 0;
    server.onPlan = () => (n++ ? undefined : 'break');
    await a.create(meeting(), { drafts: drafts(0), quote: false });
    expect(made()).toEqual([['WEB-231', 42]]);
    expect(a.state.problems).toEqual({});
  });

  it('uses the other tool when the usual one knows no sprints, and never changes a status', async () => {
    server.tools = TOOLS.map((t: { name: string }) => (t.name === 'transitionJiraIssue' ? { name: t.name, inputSchema: { properties: { issueIdOrKey: {}, transitionId: {} }, required: [] } } : t));
    const a = await ready();
    await a.board(team);
    a.sprint(42);
    await a.create(meeting(), { drafts: drafts(0), quote: false });
    expect(made()).toEqual([['WEB-231', 42]]);
    expect(server.asked.join()).not.toContain('transitionJiraIssue');
  });

  it('works without boards when the company or the server does not offer them', async () => {
    server.tools = TOOLS.filter((t: { name: string }) => !/Board|Sprint/.test(t.name));
    const a = await ready();
    expect(a.state).toMatchObject({ boards: [], error: null, type: 'Task' });
    await a.create(meeting(), { drafts: drafts(0), quote: false });
    expect(server.tickets).toHaveLength(1);
  });

  it('leaves out the boards of other projects when the server sends all', async () => {
    server.tools = TOOLS.map((t: { name: string; inputSchema: object }) => (t.name === 'listJiraBoards' ? { name: t.name, inputSchema: { type: 'object', properties: { cloudId: { type: 'string' } }, required: ['cloudId'] } } : t));
    expect((await ready()).state.boards.map((b) => b.id)).toEqual([11, 12]);
  });

  it('drops the answer for a board that was changed meanwhile', async () => {
    const a = await ready();
    const slow = a.board(team);
    const other = a.board({ id: 12, name: 'Website support' });
    await Promise.all([slow, other]);
    expect(a.state).toMatchObject({ board: { id: 12 }, sprints: null, reading: false });
    const late = a.board(team);
    await a.project({ key: 'OPS', name: 'Operations' });
    await late;
    expect(a.state).toMatchObject({ project: { key: 'OPS' }, board: null, sprints: null, reading: false });
  });
});

describe('who a name is in Jira', () => {
  it('fills in you and exact names only', async () => {
    server.users.push({ accountId: 'u-t2', displayName: 'Tom Berg', active: true });
    const a = await ready();
    expect(await a.match(['You', 'Priya Shah', 'Maria Lopez', 'Tom Berg', 'Tom', 'Speaker 1', 'Other side'])).toEqual({ You: { id: 'u-sam', name: 'Sam Lee' }, 'Priya Shah': { id: 'u-priya', name: 'Shah, Priya' }, 'Maria Lopez': { id: 'u-maria', name: 'Maria López' }, 'Tom Berg': null, Tom: null, 'Speaker 1': null, 'Other side': null });
  });
  it('is nobody when the name is only similar', () => {
    expect(samePerson('Ann Lee', [{ id: '1', name: 'Anna Lee' }])).toBeNull();
    expect(samePerson('Ann Lee (Guest)', [{ id: '1', name: 'Ann Lee' }])?.id).toBe('1');
  });
});

describe('the day a task is due', () => {
  const tuesday = new Date(2026, 11, 22, 9, 30).getTime();
  it.each([
    ['by Friday', '2026-12-25'],
    ['Friday afternoon', '2026-12-25'],
    ['by Monday', '2026-12-28'],
    ['tomorrow morning', '2026-12-23'],
    ['today', '2026-12-22'],
    ['by the end of the day', '2026-12-22'],
    ['by January 5th', '2027-01-05'],
    ['on the 30th of December', '2026-12-30'],
    // each of these can be read in more than one way
    ['by Tuesday', null],
    ['next Friday', null],
    ['before Friday', null],
    ['Monday or Tuesday', null],
    ['end of the week', null],
    ['in two weeks', null],
    ['on the 5th', null],
    ['February 30', null],
    ['by the time we ship', null],
    ['soon', null],
    ['', null],
    [null, null],
  ])('%s: %s', (due, day) => expect(dayOf(due, tuesday)).toBe(day));
});

describe('finding a task its ticket', () => {
  const t = (text: string, l: number, key: string): Ticket => ({ key, url: null, text, line: l, at: '' });
  const keys = (x: (Ticket | null)[]) => x.map((k) => k?.key ?? null);
  it('goes by the words and the line, and by the line when a name was corrected', () => {
    const two = [{ text: 'Call Ana', line: 3 }, { text: 'Write to Ana', line: 3 }, { text: 'Test it', line: 9 }];
    expect(keys(ticketsOf(two, [t('Write to Ana', 3, 'A-1')]))).toEqual([null, 'A-1', null]);
    expect(keys(ticketsOf(two, [t('Write to Anna', 3, 'A-1'), t('Test', 9, 'A-2')]))).toEqual(['A-1', null, 'A-2']);
    expect(keys(ticketsOf(two, [t('Call Ana', 4, 'A-1')]))).toEqual([null, null, null]);
    // a discarded task has its ticket still, so the other one from its line doesn't get it
    expect(keys(ticketsOf(two.slice(1), [t(two[0].text, two[0].line, 'A-1')], [two[0]]))).toEqual([null, null]);
  });
});

describe('what Jira says', () => {
  it('finds the reason in any form', () => {
    expect(reason({ errorMessages: ['No.'], errors: { summary: 'Too long.' } })).toBe('No. summary: Too long.');
    expect(reason('Failed: {"error":{"message":"No permission"}}')).toBe('No permission');
    expect(reason({ errors: [{ message: 'One' }, { message: 'Two' }] })).toBe('One Two');
    expect(reason({})).toBeNull();
    expect(reason('')).toBeNull();
  });
  it('finds the list in any wrapping, and sends only what the tool knows', () => {
    expect(listIn({ data: { values: [{ key: 'A' }] } })).toEqual([{ key: 'A' }]);
    expect(listIn({ total: 0, values: [] })).toEqual([]);
    expect(listIn('text')).toEqual([]);
    expect(fitted({ name: 'x', inputSchema: { properties: { b: { enum: ['q'] }, c: {} }, required: ['c'] } }, [[['a', 'b'], 'w'], [['c'], ''], [['d'], 1]])).toEqual({ c: '' });
  });
  it('keeps what was said as plain text', () => {
    const text = description({ line: 0, due: null }, [line(0, 'Ana_R', 'see [this](x) *now* <b>')], { title: 'A#1', startedAt: 0 }, null, true);
    expect(text).toContain('> see \\[this\\](x) \\*now\\* \\<b\\>');
    expect(text).toContain('Ana\\_R');
  });
});
