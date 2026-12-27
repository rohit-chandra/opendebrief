// The Model Context Protocol, as much of it as a program that only answers questions needs. Assistants speak it in two ways: since
// 2026-07-28 each request says its version, and before that a connection began with "initialize". Both are answered.

const NEW = '2026-07-28';
/** newest first */
const OLD = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const PREFIX = 'io.modelcontextprotocol/';

export interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: { type: 'object'; properties: Record<string, object>; required?: string[]; additionalProperties: false };
}
export interface Service {
  info: { name: string; title: string; version: string };
  /** what an assistant is told about all of it */
  instructions: string;
  tools: readonly Tool[];
  /** An error that it throws is for the assistant to read. client: what the assistant calls itself */
  call(tool: string, args: Record<string, unknown>, client: string): Promise<string>;
}

type Id = string | number;
export type Reply = { jsonrpc: '2.0'; id: Id | null } & ({ result: Record<string, unknown> } | { error: { code: number; message: string; data?: unknown } });
type Dict = Record<string, unknown>;
const dict = (x: unknown): Dict => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Dict) : {});

/** Answers one line at a time. null: nothing is to be said. */
export function speaker(s: Service): (line: string) => Promise<Reply | null> {
  /** the name from "initialize", which older assistants say only once */
  let client = '';
  const named = (info: unknown) => {
    const { name } = dict(info);
    return typeof name === 'string' ? name : '';
  };
  return async (line) => {
    let m: Dict;
    try {
      m = dict(JSON.parse(line));
    } catch {
      return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'This is not JSON' } };
    }
    const id = typeof m.id === 'string' || typeof m.id === 'number' ? m.id : null;
    const fail = (code: number, message: string, data?: unknown): Reply => ({ jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } });
    if (typeof m.method !== 'string') return fail(-32600, 'This is not a request');
    // "initialized" and "cancelled": there is nothing to start or stop
    if (id === null) return null;

    const params = dict(m.params);
    const meta = dict(params._meta);
    const version = meta[`${PREFIX}protocolVersion`];
    if (version !== undefined && version !== NEW) return fail(-32022, 'Unsupported protocol version', { supported: [NEW, ...OLD], requested: version });
    const now = version === NEW || m.method === 'server/discover';
    const say = (result: Dict): Reply => ({ jsonrpc: '2.0', id, result: now ? { resultType: 'complete', ...result, _meta: { [`${PREFIX}serverInfo`]: s.info } } : result });
    /** the list of tools changes only with the app */
    const lasting = now ? { ttlMs: 3_600_000, cacheScope: 'private' } : {};

    switch (m.method) {
      case 'server/discover':
        return say({ supportedVersions: [NEW], capabilities: { tools: {} }, instructions: s.instructions, ...lasting });
      case 'initialize': {
        client = named(params.clientInfo);
        const wanted = params.protocolVersion;
        return say({ protocolVersion: OLD.find((v) => v === wanted) ?? OLD[0], capabilities: { tools: {} }, serverInfo: s.info, instructions: s.instructions });
      }
      case 'ping':
        return say({});
      case 'tools/list':
        return say({ tools: s.tools.map((t) => ({ ...t, annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } })), ...lasting });
      case 'tools/call': {
        const tool = s.tools.find((t) => t.name === params.name);
        if (!tool) return fail(-32602, `There is no tool called ${String(params.name)}`);
        const text = (t: string, isError: boolean) => say({ content: [{ type: 'text', text: t }], isError });
        try {
          return text(await s.call(tool.name, dict(params.arguments), named(meta[`${PREFIX}clientInfo`]) || client), false);
        } catch (e) {
          return text((e as Error).message, true);
        }
      }
      default:
        return fail(-32601, `${m.method} is not something this server does`);
    }
  };
}
