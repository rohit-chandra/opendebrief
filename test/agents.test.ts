import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bare, forCmd, jiraServer, RECIPES, safeForCmd, type Work } from '../src/agents/agents';
import { agentPrompt, jsonIn, minutesOf, readMade, readPart, ticketsPrompt } from '../src/agents/ask';
import { Agents, AgentWriter, findProgram } from '../src/main/agents';
import { JiraAccount, type Helper } from '../src/main/jira';
import { MinutesWriter } from '../src/main/minutes';
import { minutesMarkdown, parts, type Meeting } from '../src/minutes/minutes';
import type { FromWriter } from '../src/minutes/writer';
import type { Line } from '../src/types';

const line = (speaker: string | null, text: string, i: number): Line => ({ track: speaker ? 'them' : 'me', startMs: i * 5000, endMs: i * 5000 + 4000, speaker, text }) as Line;
const lines = [
  ['Priya Shah', 'The payment form still fails for cards from Canada, and we can not ship like that.'],
  [null, 'Okay, I will fix the payment form tomorrow.'],
  ['Tom Berg', 'Then let us move the release to Thursday, so that we have a day to test it.'],
  ['Priya Shah', 'Agreed, Thursday. I will write the release notes by Wednesday.'],
].map(([s, t], i) => line(s as string | null, t!, i));
const meeting: Meeting = { lines, people: ['You', 'Priya Shah', 'Tom Berg'], me: 'Zoë Park', notes: [] };
const whole: [number, number][] = [[0, 4]];
const work = (more: Partial<Work> = {}): Work => ({ prompt: 'the question', folder: '/tmp', servers: [], ...more });

describe('what an agent may do', () => {
  it('gets no tools for a transcript', () => {
    const open = JSON.parse(RECIPES.opencode.start(work()).env!.OPENCODE_CONFIG_CONTENT);
    expect(open.agent.opendebrief.permission).toEqual({ '*': 'deny' });
    expect(open.share).toBe('disabled');
    const claude = RECIPES['claude-code'].start(work()).args;
    expect(claude).toContain('--tools=');
    expect(claude).toContain('--strict-mcp-config');
    expect(claude).toContain('--no-session-persistence');
    expect(RECIPES.codex.start(work({ servers: ['github', 'atlassian'] })).args).toEqual(expect.arrayContaining(['shell_tool', 'read-only', '--ephemeral', 'mcp_servers.github.enabled=false', 'mcp_servers.atlassian.enabled=false']));
    expect(RECIPES.gemini.start(work()).files!['rules.toml']).not.toContain('allow');
    expect(JSON.parse(RECIPES.devin.start(work()).files!['.devin/config.json']).permissions).toEqual({ deny: ['Read(/**)', 'Write(/**)', 'Exec', 'Fetch', 'mcp__*'] });
  });
  it('gets only its Jira for tickets', () => {
    const jira = work({ jira: 'atlassian', servers: ['atlassian', 'github'] });
    const { permission } = JSON.parse(RECIPES.opencode.start(jira).env!.OPENCODE_CONFIG_CONTENT).agent.opendebrief;
    // the last rule that fits counts, so the one that forbids everything comes first
    expect(Object.keys(permission)[0]).toBe('*');
    expect(Object.keys(permission).slice(1).every((k) => k.startsWith('atlassian_'))).toBe(true);
    const codex = RECIPES.codex.start(jira).args.join(' ');
    expect(codex).toContain('mcp_servers.github.enabled=false');
    expect(codex).not.toContain('mcp_servers.atlassian.enabled=false');
    expect(RECIPES['claude-code'].start({ ...jira, jira: 'claude.ai Atlassian' }).args.join(' ')).toContain('mcp__claude_ai_Atlassian__*create*ssue*');
  });
  it('is only passed what the Windows command prompt can take', () => {
    for (const id of ['opencode', 'claude-code', 'codex', 'gemini', 'devin'] as const) for (const jira of [undefined, 'atlassian']) expect(RECIPES[id].start(work({ jira, servers: ['github'] })).args.every(safeForCmd), id).toBe(true);
    expect(forCmd('--tools=')).toBe('--tools=');
    expect(forCmd('C:\\Users\\Zoë P\\x')).toBe('"C:\\Users\\Zoë P\\x"');
    expect(safeForCmd('say "hi" & go')).toBe(false);
  });
});

describe('what an agent answers', () => {
  const l = (...e: object[]) => e.map((x) => JSON.stringify(x)).join('\n');
  it('is read from OpenCode', () => {
    expect(RECIPES.opencode.read(l({ type: 'step_start', sessionID: 'ses_1' }, { type: 'tool_use', part: { state: { output: 'PAY-7' } } }, { type: 'text', part: { text: 'one ' } }, { type: 'text', part: { text: 'two' } }), '')).toEqual({ text: 'one two', tools: 'PAY-7', error: null, session: 'ses_1' });
    expect(RECIPES.opencode.read(l({ type: 'error', sessionID: 'ses_1', error: { name: 'AuthError', data: { message: 'Sign in again' } } }), '').error).toBe('Sign in again');
  });
  it('is read from Claude Code', () => {
    expect(RECIPES['claude-code'].read(l({ type: 'system' }, { type: 'result', is_error: false, result: 'fine' }), '')).toEqual({ text: 'fine', tools: '', error: null });
    expect(RECIPES['claude-code'].read(l({ type: 'result', is_error: true, result: 'Please run /login' }), '').error).toBe('Please run /login');
  });
  it('is read from Codex, whose warnings are no failure', () => {
    const fine = [{ type: 'error', message: 'Reconnecting' }, { type: 'item.completed', item: { type: 'agent_message', text: 'fine' } }, { type: 'turn.completed' }];
    expect(RECIPES.codex.read(l(...fine), '')).toEqual({ text: 'fine', tools: '', error: null });
    expect(RECIPES.codex.read(l({ type: 'turn.failed', error: { message: 'No access' } }), '').error).toBe('No access');
  });
  it('is read from Gemini and Hermes', () => {
    expect(RECIPES.gemini.read(l({ type: 'message', role: 'user', content: 'x' }, { type: 'message', role: 'assistant', content: 'a', delta: true }, { type: 'message', role: 'assistant', content: 'b' }, { type: 'result', status: 'success' }), '').text).toBe('ab');
    expect(RECIPES.gemini.read('', 'some line\nPlease set an Auth method').error).toBe('Please set an Auth method');
    expect(RECIPES.hermes.read('{"a":1}\n', 'session_id: 2026_ab')).toEqual({ text: '{"a":1}', tools: null, error: null, session: '2026_ab' });
  });
  it('says which connection is Jira', () => {
    const open = RECIPES.opencode.servers!.read('┌  MCP Servers\n│\n●  ✓ github \x1b[90mconnected\n│      \x1b[90mhttps://api.githubcopilot.com/mcp\n│\n●  ✓ tickets connected\n│      https://mcp.atlassian.com/v2/mcp\n└  2 server(s)');
    expect(open.map((s) => s.name)).toEqual(['github', 'tickets']);
    expect(jiraServer(open)).toBe('tickets');
    expect(jiraServer(RECIPES.opencode.servers!.read('●  ⚠ atlassian needs authentication\n│      https://mcp.atlassian.com/v2/mcp'))).toBeNull();
    expect(jiraServer(RECIPES['claude-code'].servers!.read('Checking MCP server health…\n\nclaude.ai Atlassian: https://mcp.atlassian.com/v2/mcp - ✓ Connected'))).toBe('claude.ai Atlassian');
    expect(jiraServer(RECIPES['claude-code'].servers!.read('jira: https://x/mcp (HTTP) - ! Needs authentication'))).toBeNull();
    expect(jiraServer(RECIPES.codex.servers!.read('[{"name":"work","enabled":true,"transport":{"url":"https://mcp.atlassian.com/v2/mcp"},"auth_status":"o_auth"}]'))).toBe('work');
    expect(jiraServer(RECIPES.gemini.servers!.read('Configured MCP servers:\n\n✓ atlassian: node /x.mjs (stdio) - Connected'))).toBe('atlassian');
    expect(jiraServer(RECIPES.hermes.servers!.read('  MCP Servers:\n\n  Name             Transport                      Tools        Status\n  ──────────────── ──────\n  atlassian        node /x/jira.mjs       all          ✓ enabled'))).toBe('atlassian');
    expect(jiraServer(RECIPES.devin.servers!.read('Configured MCP servers:\n\n  • github\n    Command: x\n\n  • atlassian\n    Command: node /x.mjs\n'))).toBe('atlassian');
    expect(bare('\x1b[90mconnected\x1b[0m')).toBe('connected');
  });
});

describe('the summary from an agent', () => {
  const good = { title: 'Release plan', summary: 'It moves.', highlights: [{ line: 3, text: 'the release moves to Thursday.' }], decisions: [{ line: '[3]', text: 'Release on Thursday.' }], tasks: [{ line: 2, text: 'fix the payment form.', owner: 'you', due: 'tomorrow' }, { line: 4, text: 'Write the release notes', owner: 'Priya Shah', due: 'by Friday' }] };
  const read = (o: object) => readPart(JSON.stringify(o), meeting, 'general', whole, 0);
  it('keeps owners, lines and times that are in the transcript', () => {
    const p = read(good);
    expect(p.tasks).toEqual([
      { text: 'Fix the payment form', owner: 'You', due: 'tomorrow', line: 1 },
      // nobody said Friday
      { text: 'Write the release notes', owner: 'Priya Shah', due: null, line: 3 },
    ]);
    expect(p.decisions[0].line).toBe(2);
    expect(p.highlights[0].text).toBe('The release moves to Thursday.');
  });
  it('leaves out tasks without a line, and names nobody in the call has', () => {
    expect(read({ ...good, tasks: [{ line: 0, text: 'Allow once', owner: 'You' }, { line: 9, text: 'x', owner: 'You' }, { text: '-' }] }).tasks).toEqual([]);
    expect(read({ ...good, tasks: [{ line: 2, text: 'Fix it', owner: 'Somebody Else' }] }).tasks[0].owner).toBeNull();
    expect(read({ ...good, tasks: [{ line: 2, text: 'Fix it', owner: 'Zoë Park' }] }).tasks[0].owner).toBe('You');
  });
  it('is found between other words, and missed when it is not there', () => {
    expect(jsonIn('Sure {as asked}:\n```json\n{"a": {"b": "}"}}\n```')).toEqual({ a: { b: '}' } });
    expect(() => jsonIn('I can’t help with that.')).toThrow('not in the form');
  });
  it('asks for the notes of the style and for what was written during the call', () => {
    const noted = { ...meeting, notes: [{ ms: 6000, text: 'ask about "Canada"' }] };
    const prompt = agentPrompt(noted, 'client', false, whole, 0);
    expect(prompt).toContain('"What they want"');
    expect(prompt).toContain('After line 2: "ask about \\"Canada\\""');
    expect(agentPrompt(meeting, 'standup', true, whole, 0)).not.toContain('"tasks"');
    const p = readPart(JSON.stringify({ notes: { Concerns: [{ line: 1, text: 'Cards from Canada fail.' }] }, points: [{ note: 1, line: 1, text: 'They fail.' }] }), noted, 'client', whole, 0);
    expect(p.notes).toEqual([[], [{ text: 'Cards from Canada fail.', line: 0 }], []]);
    expect(p.points).toEqual([{ ms: 6000, note: 'ask about "Canada"', text: 'They fail.', line: 0 }]);
  });
  it('is put together from the parts of a very long meeting', () => {
    const cut = parts(lines, 150, 1);
    expect(cut.length).toBeGreaterThan(1);
    const all = cut.map((_, i) => readPart(JSON.stringify(good), meeting, 'general', cut, i));
    const m = minutesOf(all, 'general', 'The release\nIt moves to Thursday.');
    expect(m).toMatchObject({ title: 'The release', summary: 'It moves to Thursday.' });
    expect(m.tasks.map((t) => t.line)).toEqual([1, 3]);
    expect(minutesMarkdown({ ...m, by: 'opencode' }, lines)).toContain('Written by OpenCode.');
  });
});

describe('tickets from an agent', () => {
  const said = (...tickets: object[]) => JSON.stringify({ tickets });
  it('counts only a key that Jira gave', () => {
    const url = 'https://acme.atlassian.net/browse/PAY-7';
    expect(readMade(said({ number: 1, key: 'PAY-7', url, problem: null }), '{"key":"PAY-7"}', 1)).toEqual([{ key: 'PAY-7', url, problem: null, unsure: false }]);
    expect(readMade(said({ number: 1, key: 'PAY-7', url: 'https://evil.example/?PAY-7' }), 'PAY-7', 1)[0].url).toBeNull();
    expect(readMade(said({ number: 1, key: 'PAY-7' }), 'PAY-71', 1)[0]).toMatchObject({ key: null, unsure: true });
    // it used no tool at all
    expect(readMade(said({ number: 1, key: 'PAY-7' }), '', 1)[0]).toMatchObject({ key: null, unsure: false });
    expect(readMade('Done!', 'PAY-7', 1)[0]).toMatchObject({ key: null, unsure: true });
    expect(readMade(said({ number: 1, key: null, problem: 'no such project' }), 'x', 2)).toMatchObject([{ problem: 'No such project', unsure: false }, { unsure: true }]);
  });

  const review = async (helper: Partial<Helper>) => {
    const data = mkdtempSync(path.join(tmpdir(), 'od-via-'));
    const by: Helper = { name: 'OpenCode', jira: async () => 'atlassian', make: async () => [], ...helper };
    const jira = new JiraAccount({ data, server: 'https://x', fetch: () => Promise.reject(new Error()), safe: { lock: () => null, open: () => null }, helper: () => by, open: () => {}, raise: () => {}, changed: () => {} });
    const minutes = minutesOf([readPart(JSON.stringify({ title: 'T', summary: 'S', tasks: [{ line: 2, text: 'Fix it', owner: 'You' }, { line: 4, text: 'Write it', owner: 'Priya Shah' }] }), meeting, 'general', whole, 0)], 'general', null);
    jira.show(data, minutes.tasks);
    await jira.load();
    return { data, jira, minutes, tickets: () => JSON.parse(readFileSync(path.join(data, 'tickets.json'), 'utf8')) as { key: string | null }[], create: () => jira.create({ dir: data, title: 'T', startedAt: 0, lines, minutes }, { quote: true, drafts: [{ task: 0, title: 'Fix it', assignee: 'me', due: null }, { task: 1, title: 'Write it', assignee: 'Priya Shah', due: '2026-12-30' }] }) };
  };
  it('are written down before they are asked for, and again as they came out', async () => {
    const make = vi.fn<Helper['make']>(async () => {
      expect(r.tickets().map((t) => t.key)).toEqual([null, null]);
      return [{ key: 'PAY-7', url: null, problem: null, unsure: false }, { key: null, url: null, problem: 'No such project', unsure: false }];
    });
    const r = await review({ make });
    expect(r.jira.state).toMatchObject({ step: 'in', via: 'OpenCode' });
    await r.create();
    // no project was chosen yet
    expect(make).not.toHaveBeenCalled();
    await r.jira.project({ key: 'PAY', name: 'PAY' });
    await r.create();
    expect(make.mock.calls[0].slice(2)).toEqual(['PAY', 'Task']);
    expect(ticketsPrompt(make.mock.calls[0][1], 'PAY', 'Task')).toContain('"assignee": "Priya Shah"');
    expect(r.tickets().map((t) => t.key)).toEqual(['PAY-7']);
    expect(r.jira.state.problems).toEqual({ 1: 'No such project' });
    // what is there is not made twice
    await r.create();
    expect(make.mock.calls[1][1].map((t) => t.title)).toEqual(['Write it']);
  });
  it('stay marked when nobody knows', async () => {
    const r = await review({ make: async (_s, all) => all.map(() => ({ key: null, url: null, problem: 'It took too long.', unsure: true })) });
    await r.jira.project({ key: 'PAY', name: 'PAY' });
    await r.create();
    expect(r.tickets().map((t) => t.key)).toEqual([null, null]);
    expect(r.jira.state.problems[0]).toContain('look in Jira');
  });
  it('need a sign-in here when the agent has no Jira, or the user wants that', async () => {
    const none = await review({ jira: async () => null });
    expect(none.jira.state).toMatchObject({ step: 'out', via: null, agent: { name: 'OpenCode', jira: false } });
    const own = await review({});
    await own.jira.through(false);
    expect(own.jira.state).toMatchObject({ step: 'out', via: null });
    await own.jira.through(true);
    expect(own.jira.state).toMatchObject({ step: 'in', via: 'OpenCode' });
  });
});

const posix = process.platform !== 'win32';
describe('running an agent', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'od-agents-'));
  const log = path.join(root, 'log');
  process.env.FAKE_AGENT_LOG = log;
  process.env.OPENDEBRIEF_AGENTS = path.resolve('test/agents');
  afterEach(() => {
    delete process.env.FAKE_AGENT_MS;
  });
  const agents = (command = '') => new Agents({ data: path.join(root, 'data'), command, changed: () => {} });
  const hear = (w: AgentWriter) =>
    new Promise<FromWriter[]>((ok) => {
      const all: FromWriter[] = [];
      w.on('message', (m) => all.push(m)).on('close', () => ok(all));
    });

  it('finds the program', async () => {
    const a = agents();
    await a.look();
    expect(a.state.found![0]).toBe('opencode');
    expect(findProgram(['nothing-like-it'], [path.resolve('test/agents')], [''])).toBeNull();
  }, 20_000);
  it('gets a summary, and leaves nothing behind', async () => {
    const said = await hear(new AgentWriter(agents(), 'opencode', meeting, 'general', false));
    expect(said.find((m) => m.t === 'error')).toBeUndefined();
    const done = said.find((m) => m.t === 'done')!;
    expect(done.minutes.by).toBe('opencode');
    expect(done.minutes.tasks.map((t) => t.line)).toEqual([1, 3]);
    expect(readdirSync(path.join(root, 'data', 'agents'))).toEqual([]);
  }, 20_000);
  it('says why it could not', async () => {
    const said = await hear(new AgentWriter(agents('node -e "console.error(\'Not signed in\'); process.exit(3)"'), 'custom', meeting, 'general', false));
    expect(said.at(-1)).toMatchObject({ t: 'error', message: expect.stringContaining('Not signed in') });
  }, 20_000);
  it.runIf(posix)('is ended with everything it started', async () => {
    const sign = path.join(root, 'late');
    const w = new AgentWriter(agents(`sh -c 'sleep 1.5; touch "${sign}"'`), 'custom', meeting, 'general', false);
    setTimeout(() => w.kill(), 700);
    expect((await hear(w)).some((m) => m.t === 'done')).toBe(false);
    await new Promise((r) => setTimeout(r, 1500));
    expect(existsSync(sign)).toBe(false);
  }, 20_000);
  it('goes on while a call is recorded, and starts nothing new then', async () => {
    const dirs = ['a', 'b'].map((n) => path.join(root, n));
    for (const d of dirs) {
      mkdirSync(d, { recursive: true });
      writeFileSync(path.join(d, 'transcript.json'), JSON.stringify({ callTitle: 'Release', lines }));
    }
    const saved: unknown[] = [];
    const w = new MinutesWriter({ root: '/none', tier: null, agent: 'opencode', agents: agents(), script: '', waiting: [], myName: () => '', save: (_w, tier, _s, agent) => void saved.push([tier, agent]), fetch: () => Promise.reject(new Error()), words: String, changed: () => {} });
    expect(w.state).toMatchObject({ using: 'opencode', local: false });
    expect(w.file).toBeNull();
    w.add(dirs[0]);
    w.hold('recording');
    w.add(dirs[1]);
    await vi.waitFor(() => expect(w.show(dirs[0]).meeting?.step).toBe('done'), { timeout: 15_000 });
    expect(w.show(dirs[1]).meeting?.step).toBe('waiting');
    w.release('recording');
    await vi.waitFor(() => expect(w.show(dirs[1]).meeting?.step).toBe('done'), { timeout: 15_000 });
    expect(saved.at(-1)).toEqual([null, 'opencode']);
  }, 40_000);
});
