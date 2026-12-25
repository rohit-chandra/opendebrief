// A made-up Atlassian for tests and pictures: its sign-in that hands people to their company's single sign-on, and its MCP server with a
// small Jira behind it. Its addresses and answers for the sign-in were compared with the real
// one on December 25, 2026. It is as strict as that: an app must register, come back to the exact address it
// registered, prove itself with PKCE, and use each refresh key once. Unknown or missing arguments are errors.
//   node test/jira/atlassian.mjs [port]     to try the app by hand: OPENDEBRIEF_JIRA='http://127.0.0.1:PORT/v2/mcp?tools=all' npm start
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const TENANT = '/tenant-1';
const str = { type: 'string' };
const num = { type: 'number' };
const tool = (name, properties, required = Object.keys(properties)) => ({ name, inputSchema: { type: 'object', properties, required } });
export const TOOLS = [
  tool('getAccessibleAtlassianResources', {}),
  tool('atlassianUserInfo', {}),
  tool('listJiraProjects', { cloudId: str, searchString: str, action: { type: 'string', enum: ['view', 'browse', 'edit', 'create'] }, maxResults: num, startAt: num }, ['cloudId']),
  tool('listJiraProjectIssueTypesMetadata', { cloudId: str, projectIdOrKey: str, maxResults: num }, ['cloudId', 'projectIdOrKey']),
  tool('listJiraIssueAssignableUsers', { cloudId: str, projectKey: str, query: str, maxResults: num }, ['cloudId', 'projectKey']),
  tool('createJiraIssue', { cloudId: str, projectKey: str, issueType: str, summary: str, description: str, contentFormat: { type: 'string', enum: ['markdown', 'html'] }, assignee: str, additional_fields: { type: 'object' } }, ['cloudId', 'projectKey', 'issueType', 'summary']),
  tool('listJiraBoards', { cloudId: str, projectKeyOrId: str, name: str, maxResults: num }, ['cloudId']),
  tool('listJiraBoardSprints', { cloudId: str, boardId: num, state: { type: 'string', enum: ['active', 'future', 'closed'] }, maxResults: num }, ['cloudId', 'boardId']),
  tool('transitionJiraIssue', { cloudId: str, issueIdOrKey: str, transitionId: str, sprintId: num }, ['cloudId', 'issueIdOrKey']),
  tool('manageJiraSprint', { cloudId: str, action: { type: 'string', enum: ['create', 'addIssues', 'start', 'update', 'close'] }, sprintId: num, issueKeys: { type: 'object' } }, ['cloudId', 'action']),
];

/** the server names only these, unless its address has ?tools=all */
const PRIMARY = ['getAccessibleAtlassianResources', 'atlassianUserInfo', 'createJiraIssue', 'transitionJiraIssue'];

export async function atlassian(port = 0) {
  const jira = {
    /** every ticket made */
    tickets: [],
    /** requests by what they were: 'authorize', 'token', 'tools/call createJiraIssue' */
    asked: [],
    tools: TOOLS,
    sites: [{ cloudId: 'site-1', name: 'northwind', url: '', products: ['jira', 'confluence'] }],
    projects: [{ key: 'WEB', name: 'Website' }, { key: 'APP', name: 'Mobile app' }, { key: 'OPS', name: 'Operations' }],
    /** sprints null: a board without them */
    boards: [
      { id: 11, name: 'Website team', project: 'WEB', sprints: [{ id: 41, name: 'Sprint 7', state: 'closed' }, { id: 42, name: 'Sprint 8', state: 'active' }, { id: 43, name: 'Sprint 9', state: 'future' }] },
      { id: 12, name: 'Website support', project: 'WEB', sprints: null },
      { id: 21, name: 'App team', project: 'APP', sprints: [] },
    ],
    /** called before a ticket goes into a sprint, like onCreate */
    onPlan: () => {},
    types: [{ name: 'Epic', subtask: false }, { name: 'Task', subtask: false }, { name: 'Bug', subtask: false }, { name: 'Sub-task', subtask: true }],
    users: [
      { accountId: 'u-sam', displayName: 'Sam Lee', active: true },
      { accountId: 'u-priya', displayName: 'Shah, Priya', active: true },
      { accountId: 'u-tom', displayName: 'Tom Berg', active: true },
      { accountId: 'u-maria', displayName: 'Maria López', active: true },
    ],
    /** seconds that a key works */
    life: 3600,
    /** called before a ticket is made; it can throw to refuse, or return 'break' (the connection ends first) or 'break after' */
    onCreate: () => {},
    /** the company's switch for apps */
    blocked: false,
    /** ends every session, as a restart of the server does */
    forget: () => sessions.clear(),
    /** the company takes back what it allowed */
    revoke: () => (access.clear(), refresh.clear()),
    expire: () => access.clear(),
  };
  const clients = new Map();
  const codes = new Map();
  const access = new Map();
  const refresh = new Set();
  const sessions = new Set();
  let origin = '';
  let made = 230;

  const server = createServer(async (q, a) => {
    const chunks = [];
    for await (const c of q) chunks.push(c);
    const raw = Buffer.concat(chunks).toString();
    const url = new URL(q.url, origin);
    const send = (status, body, headers = {}) => a.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body));
    const html = (title, body) => a.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><meta charset="utf-8"><title>${title}</title><style>body{font:18px system-ui;display:grid;place-content:center;min-height:90vh;gap:12px}button,input{font:inherit;padding:8px 16px}</style><h1>${title}</h1>${body}`);
    const p = url.pathname;

    if (p === '/.well-known/oauth-protected-resource/v2/mcp') return send(200, { resource: `${origin}/v2/mcp`, authorization_servers: [`${origin}${TENANT}`], scopes_supported: ['read:jira:agent-interface'] });
    // like Atlassian's: the page for the whole host doesn't say where to register, and "issuer" is without the tenant
    if (p === '/.well-known/oauth-authorization-server') return send(200, { issuer: origin, authorization_endpoint: `${origin}/v1/authorize`, token_endpoint: `${origin}/v1/token` });
    if (p === `/.well-known/oauth-authorization-server${TENANT}`) return send(200, { issuer: origin, authorization_endpoint: `${origin}/authorize`, token_endpoint: `${origin}/oauth/token`, registration_endpoint: `${origin}${TENANT}/dcr/register`, revocation_endpoint: `${origin}/oauth/revoke`, code_challenge_methods_supported: ['S256'] });

    if (p === `${TENANT}/dcr/register`) {
      const c = JSON.parse(raw);
      if (!c.redirect_uris?.every((u) => /^http:\/\/127\.0\.0\.1:\d+\//.test(u)) || c.application_type !== 'native') return send(400, { error: 'invalid_redirect_uri', error_description: 'redirect_uri is not allowed' });
      const id = randomUUID();
      clients.set(id, c);
      return send(201, { client_id: id, client_secret: 'not needed', ...c });
    }

    // the browser: Atlassian asks for an address and sends the person to their company, which sends them back to allow the app
    if (p === '/authorize') {
      jira.asked.push('authorize');
      const o = Object.fromEntries(url.searchParams);
      const c = clients.get(o.client_id);
      if (!c?.redirect_uris.includes(o.redirect_uri)) return send(400, { error: 'redirect_uri is not registered for client' });
      if (o.code_challenge_method !== 'S256' || !o.code_challenge || !o.state || o.resource !== `${origin}/v2/mcp`) return send(400, { error: 'invalid_request' });
      if (!o.scope.includes('read:me') || !o.scope.includes('offline_access')) return send(400, { error: 'invalid_scope' });
      return html('Log in to Atlassian', `<form action="/company"><input type="hidden" name="q" value="${encodeURIComponent(url.search)}"><input name="email" type="email" placeholder="Work email" required> <button>Continue</button></form>`);
    }
    if (p === '/company') return html('Northwind single sign-on', `<p>Stands in for the company's own page, such as Microsoft Entra ID.</p><form action="/allow"><input type="hidden" name="q" value="${url.searchParams.get('q')}"><button>Sign in as sam@northwind.example</button></form>`);
    if (p === '/allow') return html('Allow OpenDebrief?', `<p>It can read projects and make tickets on northwind.</p><form action="/done"><input type="hidden" name="q" value="${url.searchParams.get('q')}"><button name="yes" value="1">Accept</button> <button name="yes" value="">Cancel</button></form>`);
    if (p === '/done') {
      const o = Object.fromEntries(new URLSearchParams(decodeURIComponent(url.searchParams.get('q'))));
      const back = new URL(o.redirect_uri);
      back.searchParams.set('state', o.state);
      if (!url.searchParams.get('yes')) back.searchParams.set('error', 'access_denied');
      else {
        const code = randomUUID();
        codes.set(code, o);
        back.searchParams.set('code', code);
      }
      return a.writeHead(302, { location: back.href }).end();
    }

    if (p === '/oauth/token') {
      const f = Object.fromEntries(new URLSearchParams(raw));
      jira.asked.push(`token ${f.grant_type}`);
      if (!clients.has(f.client_id) || f.client_secret || f.resource !== `${origin}/v2/mcp`) return send(401, { error: 'invalid_client' });
      if (f.grant_type === 'authorization_code') {
        const o = codes.get(f.code);
        codes.delete(f.code);
        if (!o || o.client_id !== f.client_id || o.redirect_uri !== f.redirect_uri || createHash('sha256').update(f.code_verifier ?? '').digest('base64url') !== o.code_challenge) return send(400, { error: 'invalid_grant' });
      } else if (!refresh.delete(f.refresh_token)) return send(403, { error: 'unauthorized_client', error_description: 'refresh_token is invalid' });
      const [t, r] = [randomUUID(), randomUUID()];
      access.set(t, Date.now() + jira.life * 1000);
      refresh.add(r);
      return send(200, { access_token: t, refresh_token: r, expires_in: jira.life, token_type: 'Bearer' });
    }

    if (p === '/oauth/revoke') {
      refresh.delete(new URLSearchParams(raw).get('token'));
      jira.asked.push(`revoke, ${refresh.size} left`);
      return send(200, {});
    }

    if (p !== '/v2/mcp') return send(404, {});
    const key = q.headers.authorization?.replace('Bearer ', '');
    if (!(access.get(key) > Date.now())) return send(401, { error: 'invalid_token' }, { 'www-authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/v2/mcp"` });
    if (jira.blocked) return send(403, { message: 'Forbidden' });
    const m = JSON.parse(raw);
    jira.asked.push(m.method + (m.params?.name ? ` ${m.params.name}` : ''));
    // the answers come as events, with another message before them
    const answer = (result, headers = {}) =>
      a.writeHead(200, { 'content-type': 'text/event-stream', ...headers }).end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/message', params: {} })}\n\nevent: message\r\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result })}\r\n\r\n`);
    if (m.method === 'initialize') {
      const s = randomUUID();
      sessions.add(s);
      return answer({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'made-up' } }, { 'mcp-session-id': s });
    }
    if (!sessions.has(q.headers['mcp-session-id'])) return send(404, { error: 'no such session' });
    if (m.id === undefined) return a.writeHead(202).end();
    if (m.method === 'tools/list') {
      const from = Number(m.params?.cursor ?? 0);
      const all = url.searchParams.get('tools') === 'all' ? jira.tools : jira.tools.filter((t) => PRIMARY.includes(t.name));
      return answer({ tools: all.slice(from, from + 4), ...(from + 4 < all.length ? { nextCursor: String(from + 4) } : {}) });
    }
    const said = (data) => answer({ content: [{ type: 'text', text: JSON.stringify({ data }) }] });
    const refuse = (error) => answer({ isError: true, content: [{ type: 'text', text: typeof error === 'string' ? error : JSON.stringify(error) }] });
    const { name, arguments: x } = m.params;
    const t = jira.tools.find((i) => i.name === name);
    if (!t) return refuse(`Unknown tool ${name}`);
    const { properties, required } = t.inputSchema;
    const bad = [...required.filter((k) => !(k in x)).map((k) => `${k} is required`), ...Object.keys(x).filter((k) => !(k in properties)).map((k) => `${k} is unknown`), ...Object.entries(x).filter(([k, v]) => k in properties && typeof v !== properties[k].type).map(([k]) => `${k} has the wrong type`)];
    if (bad.length) return refuse(`Invalid arguments: ${bad.join(', ')}`);
    const has = (s, w) => !w || s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().includes(w.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
    if (name === 'getAccessibleAtlassianResources') return said({ resources: jira.sites.map((s) => ({ ...s, url: s.url || origin })) });
    if (name === 'atlassianUserInfo') return said({ account_id: 'u-sam', name: 'Sam Lee', email: 'sam@northwind.example' });
    if (/Projects$/.test(name)) return said({ values: jira.projects.filter((i) => has(`${i.name} ${i.key}`, x.searchString)).slice(0, x.maxResults) });
    if (/IssueTypesMetadata$/.test(name)) return said({ issueTypes: jira.types });
    // Jira looks for names that begin with each of the words
    if (name === 'listJiraIssueAssignableUsers') return said({ users: jira.users.filter((u) => (x.query ?? '').split(/\s+/).every((w) => has(u.displayName, w))) });
    if (name === 'listJiraBoards') return said({ values: jira.boards.filter((b) => (!x.projectKeyOrId || b.project === x.projectKeyOrId) && has(b.name, x.name)).slice(0, x.maxResults).map((b) => ({ id: b.id, name: b.name, type: b.sprints ? 'scrum' : 'kanban', location: { projectKey: b.project } })) });
    if (name === 'listJiraBoardSprints') {
      const b = jira.boards.find((i) => i.id === x.boardId);
      if (!b) return refuse({ errorMessages: ['Board does not exist or you do not have permission to see it.'] });
      if (!b.sprints) return refuse({ errorMessages: ['The board does not support sprints'], errors: {} });
      return said({ values: b.sprints.filter((s) => !x.state || s.state === x.state) });
    }
    if (name === 'transitionJiraIssue' || name === 'manageJiraSprint') {
      try {
        if (jira.onPlan(x) === 'break') return q.socket.destroy();
      } catch (e) {
        return refuse(e.answer ?? e.message);
      }
      for (const k of x.issueKeys ?? [x.issueIdOrKey]) {
        const ticket = jira.tickets.find((i) => i.key === k);
        if (!ticket || !x.sprintId) return refuse('Nothing to do');
        ticket.sprint = x.sprintId;
      }
      return said({ ok: true });
    }
    if (name === 'createJiraIssue') {
      let then;
      try {
        then = jira.onCreate(x);
      } catch (e) {
        return refuse(e.answer ?? e.message);
      }
      if (then === 'break') return q.socket.destroy();
      const ticket = { key: `${x.projectKey}-${++made}`, ...x };
      jira.tickets.push(ticket);
      if (then === 'break after') return q.socket.destroy();
      return said({ id: String(10000 + made), key: ticket.key, self: `${origin}/rest/api/3/issue/${made}` });
    }
    refuse('Not made up yet');
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  origin = `http://127.0.0.1:${server.address().port}`;
  jira.url = `${origin}/v2/mcp?tools=all`;
  jira.origin = origin;
  jira.close = () => (server.closeAllConnections(), server.close());
  return jira;
}

/** What the person does in the browser: their work address, their company's page, and Accept */
export async function throughBrowser(url, allow = true) {
  let r = await fetch(url);
  const form = async (press) => {
    const body = await r.text();
    const action = /action="([^"]+)"/.exec(body)?.[1];
    if (!action) throw new Error(body);
    const q = /name="q" value="([^"]*)"/.exec(body)[1];
    return fetch(`${new URL(action, r.url)}?${new URLSearchParams({ q, ...press })}`);
  };
  r = await form({ email: 'sam@northwind.example' });
  r = await form({});
  r = await form({ yes: allow ? '1' : '' });
  return r.text();
}

if (process.argv[1] === import.meta.filename) {
  const { url } = await atlassian(Number(process.argv[2] ?? 0));
  console.log(`OPENDEBRIEF_JIRA='${url}'`);
}
