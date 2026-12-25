// Talks to Atlassian's MCP server: the one way to use Jira that needs neither a secret inside this app nor a key made by hand.
// Only what this app needs of the protocol (Streamable HTTP, https://modelcontextprotocol.io).

import type { Fetch } from './oauth';

export interface Tool {
  name: string;
  inputSchema?: { properties?: Record<string, { enum?: unknown[]; type?: unknown }>; required?: string[] };
}

/** Jira said no, so nothing was made */
export class Refused extends Error {}
/** the question got through or not, nobody knows: the connection broke, or the server did */
export class Unsure extends Error {}

const VERSION = '2025-06-18';
const ANSWER_MS = 60_000;

type Reply = { result?: unknown; error?: { message?: string } };

export class Mcp {
  private session: string | null = null;
  private started?: Promise<void>;
  private tools?: Promise<Tool[]>;
  private id = 0;

  /** key: gets the key to send. old is one that the server just refused */
  constructor(
    private readonly fetch: Fetch,
    private readonly url: string,
    private readonly key: (old?: string) => Promise<string>,
  ) {}

  list(): Promise<Tool[]> {
    this.tools ??= (async () => {
      const all: Tool[] = [];
      let cursor: string | undefined;
      do {
        const page = (await this.ask('tools/list', cursor ? { cursor } : {})) as { tools?: Tool[]; nextCursor?: string };
        all.push(...(page.tools ?? []));
        cursor = page.nextCursor !== cursor ? page.nextCursor : undefined;
      } while (cursor);
      return all;
    })();
    this.tools.catch(() => (this.tools = undefined));
    return this.tools;
  }

  /** what the tool answered: its JSON, or its text when that is no JSON */
  async call(name: string, args: Record<string, unknown>): Promise<unknown> {
    const r = (await this.ask('tools/call', { name, arguments: args })) as { content?: { type: string; text?: string }[]; structuredContent?: unknown; isError?: boolean };
    const said = (r.content ?? []).flatMap((c) => (c.type === 'text' && c.text ? [c.text] : []));
    const read = said.map(parsed);
    const answer = r.structuredContent ?? read.find((x) => typeof x === 'object') ?? said.join('\n');
    if (r.isError) throw new Refused(reason(answer) ?? 'Jira refused, without a reason.');
    return answer;
  }

  private async ask(method: string, params: object): Promise<unknown> {
    this.started ??= this.start();
    this.started.catch(() => (this.started = undefined));
    await this.started;
    return this.send(method, params);
  }

  private async start(): Promise<void> {
    this.session = null;
    await this.send('initialize', { protocolVersion: VERSION, capabilities: {}, clientInfo: { name: 'OpenDebrief', version: '0.0.1' } });
    await this.send('notifications/initialized');
  }

  /** Asked again only after an answer that proves nothing was done: the key had ended, or the session. */
  private async send(method: string, params?: object, fresh = { key: false, session: false }): Promise<unknown> {
    const key = await this.key();
    const id = method.startsWith('notifications/') ? undefined : ++this.id;
    let r: Response;
    let body: string;
    try {
      r = await this.fetch(this.url, {
        method: 'POST',
        credentials: 'omit',
        signal: AbortSignal.timeout(ANSWER_MS),
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': VERSION, ...(this.session ? { 'mcp-session-id': this.session } : {}) },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      });
      body = r.ok && id === undefined ? '' : await answerTo(r, id);
    } catch (e) {
      // it never left this computer
      if (/ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|CONNECTION_REFUSED|ADDRESS_UNREACHABLE|PROXY_CONNECTION_FAILED|CERT_)|ENOTFOUND|ECONNREFUSED/.test(String(e) + String((e as Error).cause))) throw new Refused('Atlassian could not be reached. Check your connection, or ask IT to allow mcp.atlassian.com and auth.atlassian.com.');
      throw new Unsure((e as Error).name === 'TimeoutError' ? 'Jira did not answer in a minute.' : (e as Error).message);
    }
    if (r.status === 401 && !fresh.key) {
      await this.key(key);
      return this.send(method, params, { ...fresh, key: true });
    }
    if (r.status === 404 && this.session && !fresh.session && method !== 'initialize') {
      this.started = undefined;
      this.session = null;
      await (this.started = this.start());
      return this.send(method, params, { ...fresh, session: true });
    }
    if (r.status === 429) throw new Refused('Jira is getting too many requests. Wait a minute and try again.');
    if (r.status >= 500) throw new Unsure(`Atlassian has a problem right now (${r.status}).`);
    if (!r.ok) throw new Refused(r.status === 401 || r.status === 403 ? `Your company's Atlassian settings don't let OpenDebrief in (${r.status}). Ask your Atlassian admin to allow it under "Atlassian MCP server".` : (reason(parsed(body)) ?? `Atlassian refused (${r.status}).`));
    this.session = r.headers.get('mcp-session-id') ?? this.session;
    if (id === undefined) return null;
    const reply = parsed(body) as Reply | string;
    if (typeof reply !== 'object' || !reply) throw new Unsure('Atlassian answered with something unreadable.');
    if (reply.error) throw new Refused(reply.error.message ?? 'Atlassian refused.');
    return reply.result ?? {};
  }
}

/** The answer comes as plain JSON or as a stream of events, which can hold other messages before it. */
async function answerTo(r: Response, id: number | undefined): Promise<string> {
  if (!r.ok || !r.body || !r.headers.get('content-type')?.includes('text/event-stream')) return r.text();
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    rest += done ? '\n\n' : value.replaceAll('\r', '');
    const events = rest.split('\n\n');
    rest = events.pop()!;
    for (const e of events) {
      const data = e.split('\n').flatMap((l) => (l.startsWith('data:') ? [l.slice(5).trimStart()] : [])).join('\n');
      const m = parsed(data) as { id?: unknown } | string;
      if (typeof m === 'object' && m && m.id === id) {
        void reader.cancel().catch(() => {});
        return data;
      }
    }
    if (done) throw new Error('The connection ended before the answer.');
  }
}

function parsed(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

/** Jira's own words for what is wrong, from the several forms its errors have */
export function reason(x: unknown): string | null {
  if (typeof x === 'string') {
    // a sentence with Jira's JSON in it
    const at = x.indexOf('{');
    const inside = at >= 0 ? parsed(x.slice(at, x.lastIndexOf('}') + 1)) : null;
    return (inside && typeof inside === 'object' ? reason(inside) : null) ?? (x.trim().slice(0, 300) || null);
  }
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const fields = o.errors && typeof o.errors === 'object' ? Object.entries(o.errors).map(([k, v]) => (Array.isArray(o.errors) ? (reason(v) ?? '') : `${k}: ${typeof v === 'string' ? v : (reason(v) ?? '')}`)) : [];
  const all = [...(Array.isArray(o.errorMessages) ? o.errorMessages.filter((m) => typeof m === 'string') : []), ...fields].filter(Boolean);
  if (all.length) return all.join(' ').slice(0, 300);
  for (const k of ['message', 'error', 'detail', 'data']) {
    const r = reason(o[k]);
    if (r) return r;
  }
  return null;
}
