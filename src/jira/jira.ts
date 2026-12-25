// What OpenDebrief asks of Jira. The names of the server's tools and of what they take have changed before, so each question is fitted
// to the list of tools that the server sends.

import { Refused, Unsure, type Mcp, type Tool } from './mcp';

export interface Site {
  id: string;
  name: string;
  url: string;
}
export interface Project {
  key: string;
  name: string;
}
export interface Board {
  id: number;
  name: string;
}
export interface Sprint {
  id: number;
  name: string;
  active: boolean;
}
export interface Person {
  id: string;
  name: string;
}
export interface NewTicket {
  site: string;
  project: string;
  type: string;
  title: string;
  text: string;
  assignee: string | null;
  /** YYYY-MM-DD */
  due: string | null;
}

/** what to send: each value with the names it goes by, the newest first */
type Values = [names: string[], value: unknown][];

export function fitted(tool: Tool, values: Values): Record<string, unknown> {
  const props = tool.inputSchema?.properties;
  const out: Record<string, unknown> = {};
  for (const [names, value] of values) {
    const name = props ? names.find((n) => n in props) : names[0];
    const allowed = name && props?.[name].enum;
    const type = name && props?.[name].type;
    if (name && value !== null && value !== undefined && (!allowed || allowed.includes(value)) && (value !== '' || tool.inputSchema?.required?.includes(name))) out[name] = type === 'string' && typeof value === 'number' ? String(value) : type === 'array' && !Array.isArray(value) ? [value] : value;
  }
  return out;
}

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Obj) : {});
const str = (...all: unknown[]): string => all.find((x): x is string => typeof x === 'string' && x !== '') ?? (all.find((x) => typeof x === 'number') as number | undefined)?.toString() ?? '';

/** The list in an answer, wherever it is: v2 of the server wraps its answers in "data" */
export function listIn(x: unknown, depth = 0): Obj[] {
  if (Array.isArray(x)) return x.map(obj);
  const o = obj(x);
  for (const k of ['values', 'resources', 'projects', 'spaces', 'boards', 'sprints', 'issueTypes', 'workItemTypes', 'users', 'results', 'items', 'nodes', 'data', 'result']) if (o[k] && depth < 4) {
    const inner = listIn(o[k], depth + 1);
    if (inner.length) return inner;
  }
  return [];
}

export class Jira {
  constructor(private readonly mcp: Mcp) {}

  private async use(names: string[], values: Values): Promise<unknown> {
    const tools = await this.mcp.list();
    const tool = names.map((n) => tools.find((t) => t.name === n)).find((t) => !!t);
    if (!tool) throw new Refused(names[0] === 'createJiraIssue' ? CLOSED : `Atlassian no longer offers "${names[0]}" to OpenDebrief.`);
    return this.mcp.call(tool.name, fitted(tool, values));
  }

  /** throws if the company doesn't let apps make tickets, before anyone fills in anything */
  async allowed(): Promise<void> {
    if (!(await this.mcp.list()).some((t) => t.name === 'createJiraIssue')) throw new Refused(CLOSED);
  }

  async sites(): Promise<Site[]> {
    const seen = new Map<string, Site>();
    for (const r of listIn(await this.use(['getAccessibleAtlassianResources'], []))) {
      const id = str(r.cloudId, r.id);
      const url = str(r.url).replace(/\/+$/, '');
      const products = Array.isArray(r.products) ? JSON.stringify(r.products).toLowerCase() : 'jira';
      if (id && /^https?:\/\//.test(url) && products.includes('jira')) seen.set(id, { id, url, name: str(r.name) || new URL(url).host.replace('.atlassian.net', '') });
    }
    return [...seen.values()];
  }

  async me(): Promise<Person | null> {
    const answer = obj(await this.use(['atlassianUserInfo'], []));
    return person(answer.data ?? answer);
  }

  async projects(site: string, search: string): Promise<Project[]> {
    const answer = await this.use(['listJiraProjects', 'getVisibleJiraProjects'], [[['cloudId'], site], [['searchString', 'query', 'search'], search], [['action'], 'create'], [['maxResults', 'limit'], 50]]);
    return listIn(answer).flatMap((p) => (str(p.key, p.projectKey) ? [{ key: str(p.key, p.projectKey), name: str(p.name, p.projectName, p.key) }] : []));
  }

  /** kinds of ticket that can stand on their own */
  async types(site: string, project: string): Promise<string[]> {
    const answer = await this.use(['listJiraProjectIssueTypesMetadata', 'getJiraProjectIssueTypesMetadata'], [[['cloudId'], site], [['projectIdOrKey', 'projectKey', 'project'], project], [['maxResults', 'limit'], 50]]);
    return [...new Set(listIn(answer).flatMap((t) => (t.subtask === true || Number(t.hierarchyLevel) < 0 || !str(t.name) ? [] : [str(t.name)])))];
  }

  /** people who can be given a ticket in this project */
  async people(site: string, project: string, search: string): Promise<Person[]> {
    const answer = await this.use(['listJiraIssueAssignableUsers', 'findAssignableUsers', 'lookupJiraAccountId'], [[['cloudId'], site], [['projectKey', 'projectIdOrKey', 'projectKeys', 'project'], project], [['query', 'searchString', 'search'], search], [['maxResults', 'limit'], 20]]);
    const all = listIn(answer).flatMap((u) => (u.active === false || (u.accountType && u.accountType !== 'atlassian') ? [] : [person(u)])).filter((p) => p !== null);
    return all.filter((p, i) => all.findIndex((x) => x.id === p.id) === i);
  }

  /** the boards that show this project. Of a company with many, those whose name has the words */
  async boards(site: string, project: string, search: string): Promise<Board[]> {
    const names = ['projectKeyOrId', 'projectIdOrKey', 'projectKey', 'project'];
    const answer = await this.use(['listJiraBoards'], [[['cloudId'], site], [names, project], [['name', 'boardName', 'query', 'searchString', 'search'], search], [['maxResults', 'limit'], BOARDS]]);
    const tool = (await this.mcp.list()).find((t) => t.name === 'listJiraBoards');
    const asked = names.some((n) => n in (tool?.inputSchema?.properties ?? {}));
    return listIn(answer).flatMap((b) => {
      const id = Number(str(b.id, b.boardId));
      const at = str(obj(b.location).projectKey, b.projectKey);
      // a server that can't be asked for one project's boards sends those of all of them
      return id && str(b.name) && (asked || !at || at === project) ? [{ id, name: str(b.name) }] : [];
    });
  }

  /** The running sprints of a board and then the next ones. null: this board has no sprints. */
  async sprints(site: string, board: number): Promise<Sprint[] | null> {
    const of = async (state: 'active' | 'future') =>
      listIn(await this.use(['listJiraBoardSprints'], [[['cloudId'], site], [['boardId', 'board'], board], [['state', 'states'], state], [['maxResults', 'limit'], 50]])).flatMap((s) => {
        const id = Number(str(s.id, s.sprintId));
        return id && str(s.name) && (!s.state || str(s.state).toLowerCase() === state) ? [{ id, name: str(s.name), active: state === 'active' }] : [];
      });
    try {
      return [...(await of('active')), ...(await of('future'))];
    } catch (e) {
      if (e instanceof Refused && /not support sprints/i.test(e.message)) return null;
      throw e;
    }
  }

  /** Puts a ticket into a sprint. Doing it twice does no harm. */
  async plan(site: string, key: string, sprint: number): Promise<void> {
    const tools = await this.mcp.list();
    const names = ['sprintId', 'sprint', 'targetSprintId'];
    // the same tool changes a ticket's status, so it is only used if it surely knows sprints
    const move = tools.find((t) => t.name === 'transitionJiraIssue' && names.some((n) => n in (t.inputSchema?.properties ?? {})));
    if (move) await this.mcp.call(move.name, fitted(move, [[['cloudId'], site], [['issueIdOrKey', 'issueKey'], key], [names, sprint]]));
    else await this.use(['manageJiraSprint'], [[['cloudId'], site], [['action'], 'addIssues'], [names, sprint], [['issueKeys', 'issueIdsOrKeys', 'issues', 'issueIds'], [key]]]);
  }

  /** The new ticket's key. Refused: there is none, and why. Unsure: look in Jira. */
  async create(t: NewTicket): Promise<string> {
    const answer = await this.use(
      ['createJiraIssue'],
      [
        [['cloudId'], t.site],
        [['projectKey', 'projectIdOrKey'], t.project],
        [['issueType', 'issueTypeName'], t.type],
        [['summary'], t.title],
        [['description'], t.text],
        [['contentFormat'], 'markdown'],
        [['assignee', 'assignee_account_id'], t.assignee],
        [['additional_fields', 'additionalFields'], t.due ? { duedate: t.due } : null],
      ],
    );
    const key = keyIn(answer);
    if (key) return key;
    // some errors come as an ordinary answer
    const o = obj(answer);
    if (o.error || o.errors || o.errorMessages || obj(o.data).errors || obj(o.data).errorMessages) throw new Refused(JSON.stringify(o.errors ?? o.errorMessages ?? o.error ?? o.data).slice(0, 300));
    throw new Unsure('Jira did not say which ticket it made.');
  }
}

/** the most boards asked for at once */
export const BOARDS = 50;

const CLOSED = 'Your company\'s Atlassian settings don\'t let apps create Jira tickets. Ask your Atlassian admin to allow "write_jira" under "Atlassian MCP server".';

function person(x: unknown): Person | null {
  const u = obj(x);
  const id = str(u.accountId, u.account_id, u.id);
  return id ? { id, name: str(u.displayName, u.name, u.nickname, u.email) || 'You' } : null;
}

const KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
function keyIn(x: unknown, depth = 0): string | null {
  if (typeof x === 'string') return /(?:"key"\s*:\s*"|\/browse\/|\b)([A-Z][A-Z0-9_]+-\d+)\b/.exec(x)?.[1] ?? null;
  const o = obj(x);
  for (const k of ['key', 'issueKey']) if (typeof o[k] === 'string' && KEY.test(o[k])) return o[k];
  if (depth < 4) for (const k of ['data', 'issue', 'workItem', 'result', 'values', 'issues']) {
    const inner = Array.isArray(o[k]) ? o[k][0] : o[k];
    const key = inner && typeof inner === 'object' ? keyIn(inner, depth + 1) : null;
    if (key) return key;
  }
  return null;
}
