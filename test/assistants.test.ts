import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32 } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addCommand, claudeBundle, codeLink, cursorLink, zip } from '../src/assistants/connect';
import { lookup, OFF } from '../src/assistants/lookup';
import { speaker, type Service } from '../src/assistants/protocol';
import { note, seen } from '../src/assistants/sharing';

let work: string;
let sharing: string;
let service: Service;
type Said = [who: string | null, text: string];
function meeting(id: string, title: string | null, said: Said[], minutes?: object): void {
  const dir = path.join(work, 'meetings', id);
  mkdirSync(dir, { recursive: true });
  const [y, mo, d, h, mi] = id.match(/\d+/g)!.map(Number);
  const lines = said.map(([speaker, text], i) => ({ track: speaker ? 'them' : 'me', startMs: i * 10_000, endMs: i * 10_000 + 8000, speaker, text }));
  writeFileSync(path.join(dir, 'transcript.json'), JSON.stringify({ callTitle: title, startedAt: new Date(y, mo - 1, d, h, mi).toISOString(), lines }));
  if (minutes) writeFileSync(path.join(dir, 'minutes.json'), JSON.stringify(minutes));
}
const share = () => writeFileSync(sharing, JSON.stringify({ places: [path.join(work, 'meetings'), path.join(work, 'nowhere')], name: 'Sam Lee' }));
const call = (tool: string, args: Record<string, unknown> = {}) => service.call(tool, args, 'test');

beforeEach(() => {
  work = mkdtempSync(path.join(tmpdir(), 'od-assistants-'));
  sharing = path.join(work, 'assistants.json');
  meeting('2026-12-17 14.00.00', 'Pricing review', [['Maria Lopez', 'The survey is back.'], ['Tom Berg', 'Then we go to forty five per seat.'], [null, 'I will tell the sales team tomorrow.']], {
    title: 'New price',
    summary: 'The price goes up after a survey.',
    points: [{ ms: 0, note: 'price?', text: 'It goes to 45 dollars', line: 1 }, { ms: 0, note: 'coffee', text: null, line: 0 }],
    decisions: [{ text: 'The team plan costs 45 dollars', line: 1 }],
    tasks: [{ text: 'Tell the sales team', owner: 'You', due: 'tomorrow', line: 2 }, { text: 'Update the website', owner: 'Tom Berg', due: null, line: 1 }],
  });
  meeting('2026-12-22 09.30.00', null, [['Ken Ito', 'The certificate had expired.'], [null, 'I will renew it on Monday.']]);
  share();
  service = lookup(sharing, '1.2.3');
});
afterEach(() => rmSync(work, { recursive: true, force: true }));

describe('looking things up', () => {
  it('reads what the style of a meeting has written, under its headings', async () => {
    meeting('2026-12-23 09.00.00', 'Daily standup', [['Ken Ito', 'The login page is ready.'], ['Tom Berg', 'I wait for the keys.']], {
      title: 'Standup', summary: 'A short standup.', decisions: [], tasks: [], style: 'standup',
      notes: { standup: [[{ text: 'The login page is ready', line: 0 }], []], client: [[{ text: 'From another style', line: 1 }], [], []] },
    });
    const r = await call('get_meeting', { id: '2026-12-23 09.00.00' });
    expect(r).toContain('### Done\n- The login page is ready [line 1]');
    expect(r).not.toContain('### Stuck');
    expect(r).not.toContain('From another style');
  });
  it('finds words, with the meeting, the line and who said it', async () => {
    const r = await call('search_meetings', { query: 'forty seat' });
    expect(r).toContain('Found in 1 meeting.');
    expect(r).toContain('id: 2026-12-17 14.00.00');
    expect(r).toContain('- line 2, 00:10, Tom Berg: Then we go to forty five per seat.');
    expect(await call('search_meetings', { query: 'certificate unicorn' })).toContain('No meeting has all of');
    expect(await call('search_meetings', { query: 'unicorn' })).toContain('Nothing found');
  });
  it('keeps to the days and the person asked for', async () => {
    const ids = async (args: Record<string, unknown>) => (await call('list_meetings', args)).match(/(?<=id: ).+/g) ?? [];
    expect(await ids({})).toEqual(['2026-12-22 09.30.00', '2026-12-17 14.00.00']);
    expect(await ids({ to: '2026-12-17' })).toEqual(['2026-12-17 14.00.00']);
    expect(await ids({ from: '2026-12-18' })).toEqual(['2026-12-22 09.30.00']);
    expect(await ids({ person: 'maria' })).toEqual(['2026-12-17 14.00.00']);
    // the user is "You" in the files
    expect(await ids({ person: 'sam' })).toHaveLength(2);
  });
  it('lists the tasks of one person, also those of the user under their own name', async () => {
    for (const person of ['You', 'Sam Lee', 'me']) {
      const r = await call('list_tasks', { person });
      expect(r).toContain('- You: Tell the sales team (tomorrow) [line 3]');
      expect(r).not.toContain('website');
      expect(r).toContain('1 meeting has no summary');
    }
    expect(await call('list_tasks', { person: 'Tom' })).toContain('1 task for Tom');
  });
  it('says which tasks were ticked, also while it runs', async () => {
    const at = path.join(work, 'meetings', '2026-12-17 14.00.00');
    expect(await call('list_tasks')).not.toContain('[line 3] [done]');
    writeFileSync(path.join(at, 'done.json'), JSON.stringify([{ text: 'Tell the sales team', line: 2 }]));
    expect(await call('list_tasks')).toContain('Tell the sales team (tomorrow) [line 3] [done]');
    writeFileSync(path.join(at, 'minutes.md'), '- [x] Update the website\n');
    expect(await call('get_meeting', { id: '2026-12-17 14.00.00' })).toContain('Update the website [line 2] [done]');
  });
  it('reads a summary, or the transcript when there is none', async () => {
    const r = await call('get_meeting', { id: '2026-12-17 14.00.00' });
    expect(r).toContain('The price goes up after a survey.');
    expect(r).toContain('- The team plan costs 45 dollars [line 2]');
    expect(r).toContain('- price?: It goes to 45 dollars [line 2]\n- coffee [line 1]');
    expect(await call('get_meeting', { id: '2026-12-22 09.30.00' })).toContain('1. [00:00] Ken Ito: The certificate had expired.\n2. [00:10] You: I will renew it on Monday.');
    expect(await call('get_meeting', { id: '2026-12-22 09.30.00', part: 'summary' })).toContain('has no summary');
  });
  it('gives a long transcript in pieces, with nothing lost between them', async () => {
    meeting('2026-12-23 10.00.00', 'Long', Array.from({ length: 900 }, (_, i): Said => ['Tom Berg', `This is number ${i + 1}, ${'and so on '.repeat(8)}`]));
    const numbers: number[] = [];
    for (let from: number | undefined = 1, n = 0; from && n < 20; n++) {
      const r = await call('get_meeting', { id: '2026-12-23 10.00.00', part: 'transcript', from_line: from });
      expect(r.length).toBeLessThan(25_000);
      numbers.push(...[...r.matchAll(/This is number (\d+)/g)].map((m) => Number(m[1])));
      from = Number(/from_line (\d+)/.exec(r)?.[1]) || undefined;
    }
    expect(numbers).toEqual(Array.from({ length: 900 }, (_, i) => i + 1));
  });
  it('sees a meeting that was added or changed since the last question', async () => {
    await call('list_meetings');
    meeting('2026-12-24 08.00.00', 'Fresh', [['Ana Ruiz', 'Something about penguins.']]);
    expect(await call('search_meetings', { query: 'penguins' })).toContain('Fresh');
  });
  it('reads nothing but the listed meetings', async () => {
    writeFileSync(path.join(work, 'transcript.json'), JSON.stringify({ startedAt: '2026-12-01T10:00:00Z', lines: [] }));
    for (const id of ['..', '../meetings/2026-12-22 09.30.00', work, '', 7, undefined]) await expect(call('get_meeting', { id })).rejects.toThrow('There is no meeting');
  });
  it('says what is wrong with a question', async () => {
    await expect(call('list_meetings', { from: 'last week' })).rejects.toThrow('from must be a day such as');
    await expect(call('list_meetings', { to: '2026-02-31' })).rejects.toThrow('to must be a day');
    await expect(call('search_meetings', { query: ' ' })).rejects.toThrow('which words');
    await expect(call('get_meeting', { id: '2026-12-22 09.30.00', from_line: 3 })).rejects.toThrow('only 2 lines');
  });
  it('shares nothing before it is turned on, and stops at once when it is turned off', async () => {
    rmSync(sharing);
    for (const t of service.tools) await expect(call(t.name, { query: 'forty', id: '2026-12-17 14.00.00' })).rejects.toThrow(OFF);
    expect(seen(sharing)).toEqual({});
    share();
    expect(await call('search_meetings', { query: 'forty' })).toContain('Found');
    expect(Object.keys(seen(sharing))).toEqual(['test']);
    rmSync(sharing);
    await expect(call('search_meetings', { query: 'forty' })).rejects.toThrow(OFF);
  });
  it('remembers who read something, newest first, and not without end', () => {
    for (let i = 0; i < 30; i++) note(sharing, `a${i}`);
    note(sharing, `  a\n name ${'x'.repeat(100)}`);
    expect(Object.keys(seen(sharing)).length).toBeLessThanOrEqual(12);
    expect(Object.keys(seen(sharing)).some((n) => n.startsWith('a name x') && n.length === 60)).toBe(true);
  });
});

describe('the protocol', () => {
  const ask = async (m: object) => (await speaker(service)(JSON.stringify({ jsonrpc: '2.0', id: 1, ...m }))) as unknown as { result: any; error: any };
  const _meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientInfo': { name: 'New one' }, 'io.modelcontextprotocol/clientCapabilities': {} };

  it('greets older assistants in a version that they know', async () => {
    expect((await ask({ method: 'initialize', params: { protocolVersion: '2025-06-18' } })).result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'opendebrief', version: '1.2.3' } });
    expect((await ask({ method: 'initialize', params: { protocolVersion: '2031-01-01' } })).result.protocolVersion).toBe('2025-11-25');
    expect((await ask({ method: 'tools/list' })).result).not.toHaveProperty('resultType');
  });
  it('answers newer ones, which greet nobody', async () => {
    expect((await ask({ method: 'server/discover', params: { _meta } })).result).toMatchObject({ resultType: 'complete', supportedVersions: ['2026-07-28'], cacheScope: 'private' });
    const { result } = await ask({ method: 'tools/call', params: { _meta, name: 'list_meetings', arguments: {} } });
    expect(result).toMatchObject({ resultType: 'complete', isError: false });
    expect(Object.keys(seen(sharing))).toEqual(['New one']);
    expect((await ask({ method: 'tools/list', params: { _meta: { ..._meta, 'io.modelcontextprotocol/protocolVersion': '2030-01-01' } } })).error).toMatchObject({ code: -32022, data: { requested: '2030-01-01' } });
  });
  it('says of every tool that it only reads', async () => {
    const { tools } = (await ask({ method: 'tools/list' })).result;
    expect(tools).toHaveLength(4);
    for (const t of tools) expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });
  it('tells a failed question from a wrong request, and never stops', async () => {
    expect((await ask({ method: 'tools/call', params: { name: 'get_meeting', arguments: { id: 'x' } } })).result.isError).toBe(true);
    expect((await ask({ method: 'tools/call', params: { name: 'delete_meeting' } })).error.code).toBe(-32602);
    expect((await ask({ method: 'resources/list' })).error.code).toBe(-32601);
    const say = speaker(service);
    expect(await say('{oh no')).toMatchObject({ id: null, error: { code: -32700 } });
    expect(await say('[]')).toMatchObject({ error: { code: -32600 } });
    expect(await say('{"jsonrpc":"2.0","method":"notifications/initialized"}')).toBeNull();
  });
});

describe('telling an assistant about it', () => {
  const launch = { command: 'C:\\Apps\\Open Debrief\\OpenDebrief.exe', args: ['C:\\a.js', 'C:\\Users\\Zoë\\s.json'], env: { ELECTRON_RUN_AS_NODE: '1' } };
  it('makes links that hold all of it', () => {
    expect(JSON.parse(Buffer.from(new URL(cursorLink(launch)).searchParams.get('config')!, 'base64').toString())).toEqual(launch);
    expect(JSON.parse(decodeURIComponent(codeLink(launch).split('?')[1]))).toEqual({ name: 'opendebrief', type: 'stdio', ...launch });
  });
  it('writes a command that a terminal reads as meant', () => {
    const program = '"C:\\Apps\\Open Debrief\\OpenDebrief.exe" "C:\\a.js" "C:\\Users\\Zoë\\s.json"';
    expect(addCommand('opencode', launch, true)).toBe(`opencode mcp add opendebrief --env ELECTRON_RUN_AS_NODE=1 "--" ${program}`);
    expect(addCommand('codex', launch, true)).toBe(`codex mcp add opendebrief --env ELECTRON_RUN_AS_NODE=1 "--" ${program}`);
    expect(addCommand('claude-code', launch, true)).toBe(`claude mcp add --scope user --env ELECTRON_RUN_AS_NODE=1 --transport stdio opendebrief "--" ${program}`);
    expect(addCommand('claude-code', { command: "/home/o'neil/$x", args: [] }, false)).toBe(`claude mcp add --scope user --transport stdio opendebrief -- '/home/o'\\''neil/$x'`);
  });
  it('packs a bundle', () => {
    const b = claudeBundle({ program: '/app/assistants.js', copy: Buffer.from('copy'), sharing: '/data/assistants.json', icon: readFileSync('ui/icon.png'), version: '1.2.3' });
    expect(b.subarray(0, 4).toString()).toBe('PK\x03\x04');
    expect(b.readUInt16LE(b.length - 12)).toBe(4);
    const one = zip({ 'é.txt': Buffer.from('hello') });
    expect(one.readUInt32LE(14)).toBe(crc32('hello'));
    expect(one.readUInt32LE(one.length - 6)).toBe(30 + 6 + 5);
  });
});
