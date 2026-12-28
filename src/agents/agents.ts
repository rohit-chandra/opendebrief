// The coding agents that can write the summary and make the Jira tickets: how each is started without its window, what it may use, and
// how its answer is read. Nothing is started in here.
//
// A transcript is what strangers said, so an agent that reads one gets no tools at all. For tickets it gets those of its own Jira
// connection, and nothing else.

export const AGENTS = ['opencode', 'claude-code', 'codex', 'gemini', 'devin', 'hermes', 'custom'] as const;
export type Agent = (typeof AGENTS)[number];
export const isAgent = (x: unknown): x is Agent => AGENTS.includes(x as Agent);

export const AGENT: Record<Agent, string> = { opencode: 'OpenCode', 'claude-code': 'Claude Code', codex: 'Codex', gemini: 'Gemini', devin: 'Devin', hermes: 'Hermes', custom: 'Your own command' };

export interface Work {
  prompt: string;
  /** an empty folder of its own, where it runs */
  folder: string;
  /** the MCP server it may use, by the name the agent knows it by */
  jira?: string;
  /** all its MCP servers, for the agents that have to be told which to leave alone */
  servers: string[];
}
export interface Start {
  args: string[];
  stdin?: string;
  env?: Record<string, string>;
  /** written into the folder first */
  files?: Record<string, string>;
}
export interface Said {
  text: string;
  /** what its tools answered; null when the agent doesn't say */
  tools: string | null;
  error: string | null;
  /** what it calls this conversation, so that it can be deleted */
  session?: string;
}
export interface Server {
  name: string;
  /** its address or command, which says what it is when the name doesn't */
  about: string;
  /** it is there and signed in, as far as the agent knows */
  ok: boolean;
}
export interface Recipe {
  /** the program's name, the usual one first */
  programs: string[];
  /** characters of transcript in one go */
  most: number;
  start(w: Work): Start;
  read(out: string, err: string): Said;
  servers?: { args: string[]; env?: Record<string, string>; read(out: string): Server[] };
  /** it must be told which servers to leave alone */
  shuts?: boolean;
  /** deletes the conversation from the agent's own history, where the transcript would stay */
  forget?(session: string): string[];
}

/** three hours of talk or more; a model that can write code has room for it */
const LONG = 200_000;
/** Windows gives a command line 32,767 characters */
const SHORT = 20_000;

type Json = Record<string, unknown>;
const obj = (x: unknown): Json => (x && typeof x === 'object' ? (x as Json) : {});
const str = (x: unknown): string => (typeof x === 'string' ? x : '');
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const events = (out: string): Json[] =>
  out.split('\n').flatMap((l) => {
    try {
      return l.trim().startsWith('{') ? [obj(JSON.parse(l))] : [];
    } catch {
      return [];
    }
  });
/** colors and other codes for a terminal */
export const bare = (s: string) => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');

/** What it needs to make a ticket: find the project, the kinds of ticket and the person, and create. Not change or delete. */
const JIRA_TOOLS = ['*create*ssue*', '*get*', '*search*', '*lookup*', '*list*', '*nfo*'];
/** the same for agents that want full names: those of Atlassian's own server, and of the one most used beside it */
const JIRA_NAMES = ['createJiraIssue', 'getVisibleJiraProjects', 'getJiraProjectIssueTypesMetadata', 'getJiraIssueTypeMetaWithFields', 'getAccessibleAtlassianResources', 'lookupJiraAccountId', 'searchJiraIssuesUsingJql', 'getJiraIssue', 'atlassianUserInfo', 'jira_create_issue', 'jira_get_all_projects', 'jira_get_project_issue_types', 'jira_get_issue', 'jira_search', 'jira_search_fields', 'jira_get_user_profile'];

const plainAnswer = (out: string): Said => ({ text: bare(out).trim(), tools: null, error: null });

export const RECIPES: Record<Agent, Recipe> = {
  opencode: {
    // the desktop app brings the second one
    programs: ['opencode', 'opencode-cli'],
    most: LONG,
    start: (w) => ({
      // the title is given, or it would ask the model for one
      args: ['run', '--agent', 'opendebrief', '--title', 'OpenDebrief', '--format', 'json'],
      stdin: w.prompt,
      // an agent of its own, whose rules come after the user's: whatever else is allowed there isn't here
      env: { OPENCODE_CONFIG_CONTENT: JSON.stringify({ share: 'disabled', agent: { opendebrief: { mode: 'primary', prompt: 'You do the one thing you are asked, and answer in the form you are asked for.', permission: { '*': 'deny', ...(w.jira ? Object.fromEntries(JIRA_TOOLS.map((t) => [`${word(w.jira!)}_${t}`, 'allow'])) : {}) } } } }) },
    }),
    read(out) {
      const all = events(out);
      const parts = all.map((e) => obj(e.part));
      const failed = all.find((e) => e.type === 'error');
      const why = obj(failed?.error);
      return {
        text: all.flatMap((e, i) => (e.type === 'text' ? [str(parts[i].text)] : [])).join(''),
        tools: all.flatMap((e, i) => (e.type === 'tool_use' ? [str(obj(parts[i].state).output) || str(obj(parts[i].state).error)] : [])).join('\n'),
        error: failed ? str(obj(why.data).message) || str(why.message) || str(why.name) || 'It stopped.' : null,
        session: str(all.find((e) => e.sessionID)?.sessionID) || undefined,
      };
    },
    forget: (session) => ['session', 'delete', session],
    servers: {
      args: ['mcp', 'list'],
      read: (out) => {
        const lines = bare(out).split(/\r?\n/).map((l) => l.replace(/^[^\p{L}\p{N}✓✗]+/u, ''));
        return lines.flatMap((l, i) => {
          const m = /^(?:[^\p{L}\p{N}]\s*)?(\S+)\s+(connected|disabled|failed|needs .*)\s*$/u.exec(l);
          return m ? [{ name: m[1], about: lines[i + 1] ?? '', ok: m[2] === 'connected' }] : [];
        });
      },
    },
  },
  'claude-code': {
    programs: ['claude'],
    most: LONG,
    start: (w) => ({
      args: ['-p', '--verbose', '--output-format', 'stream-json', '--tools=', '--no-session-persistence', '--permission-mode', 'dontAsk', ...(w.jira ? ['--allowedTools', JIRA_TOOLS.map((t) => `mcp__${word(w.jira!)}__${t}`).join(',')] : ['--strict-mcp-config'])],
      stdin: w.prompt,
    }),
    read(out) {
      const all = events(out);
      const end = all.find((e) => e.type === 'result');
      const text = str(end?.result);
      return {
        text,
        tools: all.flatMap((e) => (e.type === 'user' ? list(obj(e.message).content).flatMap((c) => (obj(c).type === 'tool_result' ? [JSON.stringify(obj(c).content)] : [])) : [])).join('\n'),
        error: end?.is_error ? text || list(end.errors).map(str).join(' ') || 'It stopped.' : null,
      };
    },
    servers: {
      args: ['mcp', 'list'],
      read: (out) => bare(out).split(/\r?\n/).flatMap((l) => {
        const m = /^(.+?): (.+) - (.+)$/.exec(l.trim());
        return m ? [{ name: m[1], about: m[2], ok: !/fail|needs|✗|disabled|pending/i.test(m[3]) }] : [];
      }),
    },
  },
  codex: {
    programs: ['codex'],
    most: LONG,
    shuts: true,
    start: (w) => ({
      args: [
        ...['exec', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '--disable', 'shell_tool', '-c', 'web_search=disabled'],
        ...w.servers.filter((s) => s !== w.jira && /^[\w-]+$/.test(s)).flatMap((s) => ['-c', `mcp_servers.${s}.enabled=false`]),
        ...(w.jira ? ['-c', `mcp_servers.${w.jira}.default_tools_approval_mode=approve`, '-c', `mcp_servers.${w.jira}.enabled_tools=[${JIRA_NAMES.map((n) => `'${n}'`).join(',')}]`] : []),
        ...['--json', '-'],
      ],
      stdin: w.prompt,
    }),
    read(out) {
      const all = events(out);
      const items = all.filter((e) => e.type === 'item.completed').map((e) => obj(e.item));
      const failed = all.find((e) => e.type === 'turn.failed') ?? all.findLast((e) => e.type === 'error');
      return {
        text: str(items.findLast((i) => i.type === 'agent_message')?.text),
        tools: items.flatMap((i) => (i.type === 'mcp_tool_call' ? [JSON.stringify(i.result ?? i.error)] : [])).join('\n'),
        error: failed && !all.some((e) => e.type === 'turn.completed') ? str(obj(failed.error).message) || str(failed.message) || 'It stopped.' : null,
      };
    },
    servers: {
      args: ['mcp', 'list', '--json'],
      read: (out) => list(JSON.parse(out.slice(out.indexOf('[')))).map(obj).map((s) => ({ name: str(s.name), about: JSON.stringify(s.transport), ok: s.enabled !== false && s.auth_status !== 'not_logged_in' })),
    },
  },
  gemini: {
    programs: ['gemini'],
    most: LONG,
    start: (w) => {
      const rule = (what: string, decision: string, priority: number) => `[[rule]]\n${what}\ndecision = "${decision}"\npriority = ${priority}\n`;
      const files = { 'rules.toml': `${w.jira ? rule(`mcpName = ${JSON.stringify(w.jira)}\ntoolName = ${JSON.stringify(JIRA_NAMES)}`, 'allow', 999) : ''}${rule('toolName = "*"', 'deny', 998)}` };
      return { args: ['--skip-trust', '-o', 'stream-json', '--policy', 'rules.toml', '--allowed-mcp-server-names', w.jira ?? 'none'], stdin: w.prompt, files };
    },
    read(out, err) {
      const all = events(out);
      const end = all.find((e) => e.type === 'result');
      return {
        text: all.flatMap((e) => (e.type === 'message' && e.role === 'assistant' ? [str(e.content)] : [])).join(''),
        tools: all.flatMap((e) => (e.type === 'tool_result' ? [str(e.output) || JSON.stringify(e.error ?? '')] : [])).join('\n'),
        error: end?.status === 'success' ? null : str(obj(end?.error).message) || bare(err).trim().split('\n').at(-1) || 'It stopped.',
      };
    },
    servers: {
      args: ['mcp', 'list'],
      env: { GEMINI_CLI_TRUST_WORKSPACE: 'true' },
      read: (out) => bare(out).split(/\r?\n/).flatMap((l) => {
        const m = /^(\S)\s+(\S+?)(?: \(from .+\))?: (.+) - (.+)$/.exec(l.trim());
        return m ? [{ name: m[2], about: m[3], ok: /^connected/i.test(m[4]) }] : [];
      }),
    },
  },
  devin: {
    programs: ['devin'],
    most: LONG,
    start: (w) => ({
      args: ['-p', '--prompt-file', 'prompt.txt', '--respect-workspace-trust', 'false'],
      files: { 'prompt.txt': w.prompt, '.devin/config.json': JSON.stringify({ permissions: { deny: ['Read(/**)', 'Write(/**)', 'Exec', 'Fetch', ...(w.jira ? [] : ['mcp__*'])], ...(w.jira ? { allow: [`mcp__${w.jira}__*`] } : {}) } }) },
    }),
    read: plainAnswer,
    servers: {
      args: ['mcp', 'list'],
      // a name, and what it is in the lines under it
      read: (out) => bare(out).split(/^\s*[•●*-] +/m).slice(1).map((s) => ({ name: s.split('\n')[0].trim().split(/\s/)[0], about: s, ok: !/disabled|fail|needs|not (logged|signed|authenticated)/i.test(s) })),
    },
  },
  hermes: {
    programs: ['hermes'],
    most: SHORT,
    // `context_engine` is a set of tools with nothing in it
    start: (w) => ({ args: ['chat', '-Q', '--source', 'tool', '--ignore-rules', '-t', w.jira ?? 'context_engine', '-q', w.prompt] }),
    read: (out, err) => ({ ...plainAnswer(out.replace(/^session_id: .*$/m, '')), session: /session_id: (\S+)/.exec(`${out}\n${err}`)?.[1] }),
    forget: (session) => ['sessions', 'delete', '--yes', session],
    servers: {
      args: ['mcp', 'list'],
      read: (out) => bare(out).split(/\r?\n/).flatMap((l) => {
        const m = /^\s+(\S+)\s{2,}(\S.*?)\s{2,}.*\benabled\s*$/.exec(l);
        return m ? [{ name: m[1], about: m[2], ok: true }] : [];
      }),
    },
  },
  // the user's own command line takes the place of the program and its arguments
  custom: { programs: [], most: LONG, start: (w) => ({ args: [], stdin: w.prompt, files: { 'prompt.txt': w.prompt } }), read: plainAnswer },
};

/** as agents write a server's name in front of its tools */
const word = (server: string) => server.replace(/[^\w-]/g, '_');

/** The server that makes tickets. One that isn't signed in is no use. */
export const jiraServer = (all: readonly Server[]): string | null => (['name', 'about'] as const).flatMap((k) => all.filter((s) => s.ok && /atlassian|jira|rovo/i.test(s[k])))[0]?.name ?? null;

/** One argument in a line for the Windows command prompt. Nothing with a quote or a % is ever passed there: see `safeForCmd`. */
export const forCmd = (a: string) => (/^[\w./:\\=-]+$/.test(a) ? a : `"${a}"`);
export const safeForCmd = (a: string) => !/["%\r\n]/.test(a);
