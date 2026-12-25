// Signing in to Atlassian in the user's own browser. Atlassian sends people on to their company's single sign-on
// (Microsoft, Okta, Google) by itself, and their browser is where the company's checks of the computer work. This app never
// sees a password: it gets a key that works only for what the person allowed on Atlassian's page.
//
// The app registers itself at each sign-in, so there is no secret in this open source code (OAuth 2.1 with PKCE, RFC 7591).

import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** What is kept to act for the user. */
export interface Keys {
  client: string;
  /** only if the server gave the app one when it registered */
  secret?: string;
  tokenUrl: string;
  /** where to say that the keys are no longer needed */
  revokeUrl: string | null;
  resource: string;
  access: string;
  refresh: string | null;
  /** in ms since 1970 */
  expiresAt: number;
}

/** the user has to sign in again: the key ended, or their company took it back */
export class SignedOut extends Error {}

const SCOPES = ['read:me', 'read:account', 'offline_access', 'read:jira:agent-interface', 'write:jira:agent-interface'];
const WAIT_MS = 10 * 60_000;
const ANSWER_MS = 30_000;

const text = (x: unknown): string | null => (typeof x === 'string' && x ? x : null);

/** Keys are only ever sent to Atlassian, whatever the answers along the way say. A test's own server is on this computer. */
export function trusted(url: string, start: string): string {
  const u = new URL(url);
  const own = new URL(start);
  const atlassian = u.protocol === 'https:' && (u.hostname === 'atlassian.com' || u.hostname.endsWith('.atlassian.com'));
  const test = own.hostname === '127.0.0.1' && u.hostname === '127.0.0.1';
  if (!atlassian && !test) throw new Error(`Atlassian's server named an address that is not Atlassian's: ${u.host}`);
  return url;
}

async function json(fetch: Fetch, url: string, init?: RequestInit): Promise<{ status: number; body: Record<string, unknown> }> {
  const r = await fetch(url, { ...init, credentials: 'omit', signal: AbortSignal.timeout(ANSWER_MS) });
  const body: unknown = await r.json().catch(() => null);
  return { status: r.status, body: body && typeof body === 'object' ? (body as Record<string, unknown>) : {} };
}

interface Places {
  resource: string;
  authorize: string;
  token: string;
  register: string;
  revoke: string | null;
}

/** Where to sign in, asked from the server itself (RFC 9728, then RFC 8414) */
export async function discover(fetch: Fetch, server: string): Promise<Places> {
  const at = new URL(server);
  const first = await json(fetch, `${at.origin}/.well-known/oauth-protected-resource${at.pathname}`);
  const issuer = text((first.body.authorization_servers as unknown[] | undefined)?.[0]);
  if (!issuer) throw new Error(`Atlassian did not say where to sign in (${first.status}).`);
  const i = new URL(trusted(issuer, server));
  const path = i.pathname.replace(/\/$/, '');
  for (const url of [`${i.origin}/.well-known/oauth-authorization-server${path}`, `${i.origin}${path}/.well-known/oauth-authorization-server`, `${i.origin}${path}/.well-known/openid-configuration`]) {
    const { body } = await json(fetch, url);
    const [authorize, token, register] = [body.authorization_endpoint, body.token_endpoint, body.registration_endpoint].map(text);
    // Atlassian's page for the whole host has no place to register, and the one for this server does
    if (authorize && token && register) return { resource: text(first.body.resource) ?? server, authorize: trusted(authorize, server), token: trusted(token, server), register: trusted(register, server), revoke: text(body.revocation_endpoint) && trusted(text(body.revocation_endpoint)!, server) };
  }
  throw new Error('Atlassian did not say how to sign in.');
}

/** what the browser shows after the sign-in */
const page = (title: string, more: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>OpenDebrief</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;background:#0d1020;color:#eef0fa;font:17px/1.5 system-ui,sans-serif}h1{margin:0;font-size:30px}p{margin:8px 24px;color:#aab1cf}</style>
<h1>${title}</h1><p>${more}</p></html>`;

/** Waits on this computer for the browser to come back with a code. */
async function listen(state: string, stop: AbortSignal): Promise<{ address: string; code: Promise<string> }> {
  let done!: (code: string) => void;
  let fail!: (e: Error) => void;
  const code = new Promise<string>((ok, no) => ([done, fail] = [ok, no]));
  code.catch(() => {});
  const server: Server = createServer((q, a) => {
    const url = new URL(q.url ?? '/', 'http://127.0.0.1');
    const say = (status: number, title: string, more: string) => a.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', connection: 'close' }).end(page(title, more));
    // anything else on this computer can call this address, so only the answer to this sign-in counts
    if (url.pathname !== '/callback' || url.searchParams.get('state') !== state) return void say(404, 'Nothing here', 'Start the sign-in from OpenDebrief.');
    const got = url.searchParams.get('code');
    if (got) {
      say(200, 'Almost done', 'You can close this page and go back to OpenDebrief.');
      return done(got);
    }
    say(200, 'Jira was not connected', 'You can close this page and go back to OpenDebrief.');
    const why = url.searchParams.get('error_description') ?? url.searchParams.get('error') ?? 'no reason given';
    fail(new Error(url.searchParams.get('error') === 'access_denied' ? 'Access was not allowed on the Atlassian page. If your company has to approve OpenDebrief first, ask your Atlassian admin.' : `Atlassian refused the sign-in: ${why.slice(0, 200)}`));
  });
  await new Promise<void>((ok, no) => server.once('error', no).listen(0, '127.0.0.1', ok));
  const timer = setTimeout(() => fail(new Error('Nobody signed in for 10 minutes. Try again.')), WAIT_MS);
  const aborted = () => fail(new Error('cancelled'));
  if (stop.aborted) aborted();
  stop.addEventListener('abort', aborted);
  const end = () => {
    clearTimeout(timer);
    stop.removeEventListener('abort', aborted);
    server.close();
  };
  void code.then(end, end);
  return { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`, code };
}

const random = () => randomBytes(32).toString('base64url');

export async function signIn(fetch: Fetch, server: string, open: (url: string) => void, stop: AbortSignal, now = Date.now): Promise<Keys> {
  const places = await discover(fetch, server);
  const [state, verifier] = [random(), random()];
  const quit = new AbortController();
  const { address, code } = await listen(state, AbortSignal.any([stop, quit.signal]));
  try {
    // the port is another one each time, and Atlassian accepts only the exact address the app registered
    const client = await json(fetch, places.register, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client_name: 'OpenDebrief', application_type: 'native', redirect_uris: [address], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: SCOPES.join(' ') }),
    });
    const id = text(client.body.client_id);
    if (!id) throw new Error(`Atlassian did not accept OpenDebrief (${client.status}${text(client.body.error_description) ? `: ${client.body.error_description}` : ''}).`);
    if (stop.aborted) throw new Error('cancelled');
    const url = new URL(places.authorize);
    for (const [k, v] of Object.entries({ response_type: 'code', client_id: id, redirect_uri: address, scope: SCOPES.join(' '), state, resource: places.resource, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' })) url.searchParams.set(k, v);
    open(url.href);
    const keys = { client: id, secret: client.body.token_endpoint_auth_method === 'none' ? undefined : (text(client.body.client_secret) ?? undefined), tokenUrl: places.token, revokeUrl: places.revoke, resource: places.resource };
    return await ask(fetch, keys, { grant_type: 'authorization_code', code: await code, redirect_uri: address, code_verifier: verifier }, now);
  } finally {
    quit.abort();
  }
}

/** A new key for the old one. Atlassian's refresh keys work once, so the answer must be kept. */
export const renew = (fetch: Fetch, keys: Keys, now = Date.now): Promise<Keys> => {
  if (!keys.refresh) throw new SignedOut('The sign-in to Jira has ended. Sign in again.');
  return ask(fetch, keys, { grant_type: 'refresh_token', refresh_token: keys.refresh }, now);
};

/** After signing out the keys are worth nothing, wherever a copy of them is. */
export async function giveBack(fetch: Fetch, keys: Keys): Promise<void> {
  if (!keys.revokeUrl) return;
  const form = new URLSearchParams({ token: keys.refresh ?? keys.access, client_id: keys.client, ...(keys.secret ? { client_secret: keys.secret } : {}) });
  await json(fetch, keys.revokeUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form.toString() });
}

async function ask(fetch: Fetch, keys: Pick<Keys, 'client' | 'secret' | 'tokenUrl' | 'revokeUrl' | 'resource'> & { refresh?: string | null }, what: Record<string, string>, now: () => number): Promise<Keys> {
  const form = new URLSearchParams({ ...what, client_id: keys.client, resource: keys.resource, ...(keys.secret ? { client_secret: keys.secret } : {}) });
  const { status, body } = await json(fetch, keys.tokenUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: form.toString() });
  const access = text(body.access_token);
  if (access) return { client: keys.client, secret: keys.secret, tokenUrl: keys.tokenUrl, revokeUrl: keys.revokeUrl, resource: keys.resource, access, refresh: text(body.refresh_token) ?? keys.refresh ?? null, expiresAt: now() + (Number(body.expires_in) || 3600) * 1000 };
  // Atlassian says 403 "unauthorized_client" for a refresh key that ended. A company's proxy can say 403 too, but not in these words
  if (what.grant_type === 'refresh_token' && status >= 400 && status < 500 && status !== 408 && status !== 429 && text(body.error)) throw new SignedOut('The sign-in to Jira has ended. Sign in again.');
  throw new Error(`Atlassian did not finish the sign-in (${status}${text(body.error_description) ? `: ${body.error_description}` : ''}).`);
}
