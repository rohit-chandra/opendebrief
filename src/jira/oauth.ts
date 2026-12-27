// Signing in to Atlassian in the user's own browser. Atlassian sends people on to their company's single sign-on
// (Microsoft, Okta, Google) by itself, and their browser is where the company's checks of the computer work. This app never
// sees a password: it gets a key that works only for what the person allowed on Atlassian's page.
//
// The app registers itself at each sign-in, so there is no secret in this open source code (OAuth 2.1 with PKCE, RFC 7591).

import { challenge, listen, random } from '../signin/listen';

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
const ANSWER_MS = 30_000;

const BACK = {
  host: '127.0.0.1',
  path: '/callback',
  failed: 'Jira was not connected',
  why: (error: string, more: string) => (error === 'access_denied' ? 'Access was not allowed on the Atlassian page. If your company has to approve OpenDebrief first, ask your Atlassian admin.' : `Atlassian refused the sign-in: ${more}`),
};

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


export async function signIn(fetch: Fetch, server: string, open: (url: string) => void, stop: AbortSignal, now = Date.now): Promise<Keys> {
  const places = await discover(fetch, server);
  const [state, verifier] = [random(), random()];
  const quit = new AbortController();
  const { address, code } = await listen(state, AbortSignal.any([stop, quit.signal]), BACK);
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
    for (const [k, v] of Object.entries({ response_type: 'code', client_id: id, redirect_uri: address, scope: SCOPES.join(' '), state, resource: places.resource, code_challenge: challenge(verifier), code_challenge_method: 'S256' })) url.searchParams.set(k, v);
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
