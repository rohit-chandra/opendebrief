// The calendar of a Microsoft account. The sign-in happens in the user's own browser on Microsoft's page, which sends people on to
// their company's single sign-on by itself. The app never sees a password, and may only read titles, times and guests.
//
// Microsoft has no way for an app to register itself, so OpenDebrief is registered there once. Its ID is not a secret: a desktop
// app proves itself with PKCE.

import { SignedOut, type Fetch } from '../jira/oauth';
import { challenge, listen, random } from '../signin/listen';
import { guest, others, type Event, type Me, type Reply } from './event';

/** OpenDebrief's "Application (client) ID" in Microsoft Entra. Empty: not registered yet, so the app offers only a calendar link. */
export const MICROSOFT_CLIENT = '';

/** where Microsoft's sign-in and calendar are; a test has its own */
export interface Places {
  login: string;
  graph: string;
}
export const MICROSOFT: Places = { login: 'https://login.microsoftonline.com/common/oauth2/v2.0', graph: 'https://graph.microsoft.com/v1.0' };

export interface Keys {
  access: string;
  refresh: string;
  /** in ms since 1970 */
  expiresAt: number;
  /** whose calendar it is */
  name: string | null;
  email: string | null;
}

// ReadBasic leaves out the text of an invitation and its files
const SCOPES = 'openid profile offline_access https://graph.microsoft.com/Calendars.ReadBasic';
const ANSWER_MS = 30_000;
const ENDED = 'The sign-in to Microsoft has ended. Sign in again.';
const APPROVE = 'Access was not allowed on the Microsoft page. Many companies let their IT approve an app first: ask them to allow OpenDebrief, which only reads titles, times and guests.';

const text = (x: unknown): string | null => (typeof x === 'string' && x ? x : null);
type Json = Record<string, unknown>;
const object = (x: unknown): Json => (x && typeof x === 'object' ? (x as Json) : {});

export async function signIn(fetch: Fetch, at: Places, client: string, open: (url: string) => void, stop: AbortSignal, now = Date.now): Promise<Keys> {
  const [state, verifier] = [random(), random()];
  const quit = new AbortController();
  // Microsoft lets the port differ each time only for the name "localhost"
  const { address, code } = await listen(state, AbortSignal.any([stop, quit.signal]), {
    host: 'localhost',
    path: '',
    failed: 'Your calendar was not connected',
    why: (error, more) => (error === 'access_denied' || error === 'consent_required' || /AADSTS(65001|65004|90094|900941)/.test(more) ? APPROVE : `Microsoft refused the sign-in: ${more}`),
  });
  try {
    const url = new URL(`${at.login}/authorize`);
    for (const [k, v] of Object.entries({ client_id: client, response_type: 'code', redirect_uri: address, response_mode: 'query', scope: SCOPES, state, code_challenge: challenge(verifier), code_challenge_method: 'S256', prompt: 'select_account' })) url.searchParams.set(k, v);
    open(url.href);
    return await ask(fetch, at, { client_id: client, grant_type: 'authorization_code', code: await code, redirect_uri: address, code_verifier: verifier, scope: SCOPES }, null, now);
  } finally {
    quit.abort();
  }
}

export const renew = (fetch: Fetch, at: Places, client: string, keys: Keys, now = Date.now): Promise<Keys> => ask(fetch, at, { client_id: client, grant_type: 'refresh_token', refresh_token: keys.refresh, scope: SCOPES }, keys, now);

async function ask(fetch: Fetch, at: Places, form: Record<string, string>, before: Keys | null, now: () => number): Promise<Keys> {
  const r = await fetch(`${at.login}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString(), credentials: 'omit', signal: AbortSignal.timeout(ANSWER_MS) });
  const body = object(await r.json().catch(() => null));
  const access = text(body.access_token);
  const refresh = text(body.refresh_token) ?? before?.refresh;
  if (access && refresh) {
    const who = claims(text(body.id_token));
    return { access, refresh, expiresAt: now() + (Number(body.expires_in) || 3600) * 1000, name: text(who.name) ?? before?.name ?? null, email: text(who.preferred_username)?.toLowerCase() ?? before?.email ?? null };
  }
  const why = text(body.error);
  // the company took access back, the password changed, or it was not used for long
  if (before && (why === 'invalid_grant' || why === 'interaction_required' || why === 'consent_required')) throw new SignedOut(ENDED);
  throw new Error(`Microsoft did not finish the sign-in (${r.status}${text(body.error_description) ? `: ${text(body.error_description)!.split(/\r?\n/)[0].slice(0, 200)}` : ''}).`);
}

/** Who signed in. It came straight from Microsoft over an encrypted line, and only decides which guest is the user, so its signature isn't checked. */
function claims(token: string | null): Json {
  try {
    return object(JSON.parse(Buffer.from(token!.split('.')[1], 'base64url').toString('utf8')));
  } catch {
    return {};
  }
}

const REPLY: Record<string, Reply> = { accepted: 'yes', organizer: 'yes', tentativelyAccepted: 'maybe', declined: 'no' };
const PAGES = 5;

/** The user's meetings that touch [from, to), in order of time. Repeated ones come one by one. */
export async function events(fetch: Fetch, at: Places, keys: Keys, me: Me, from: number, to: number): Promise<Event[]> {
  const url = new URL(`${at.graph}/me/calendarView`);
  for (const [k, v] of Object.entries({ startDateTime: new Date(from).toISOString(), endDateTime: new Date(to).toISOString(), $select: 'id,subject,start,end,isAllDay,isCancelled,isOrganizer,responseStatus,organizer,attendees', $orderby: 'start/dateTime', $top: '50' })) url.searchParams.set(k, v);
  const out: Event[] = [];
  let next: string | null = url.href;
  for (let i = 0; next && i < PAGES; i++) {
    // the key goes to Microsoft only, whatever a page says comes next
    if (new URL(next).origin !== url.origin) throw new Error('Microsoft named an address that is not its own.');
    const r: Response = await fetch(next, { headers: { authorization: `Bearer ${keys.access}`, prefer: 'outlook.timezone="UTC"' }, credentials: 'omit', signal: AbortSignal.timeout(ANSWER_MS) });
    const body = object(await r.json().catch(() => null));
    if (r.status === 401) throw new SignedOut(ENDED);
    if (!Array.isArray(body.value)) throw new Error(r.status === 403 ? 'Your company does not let OpenDebrief read your calendar. Ask your IT to allow it.' : r.status === 404 ? 'This Microsoft account has no calendar.' : `Microsoft did not show the calendar (${r.status}).`);
    for (const e of body.value) {
      const event = read(object(e), me);
      if (event) out.push(event);
    }
    next = text(body['@odata.nextLink']);
  }
  return out;
}

const time = (x: unknown): number => Date.parse(`${text(object(x).dateTime) ?? ''}Z`);
function read(e: Json, me: Me): Event | null {
  const [start, end] = [time(e.start), time(e.end)];
  const reply = REPLY[text(object(e.responseStatus).response) ?? ''] ?? null;
  if (e.isAllDay || e.isCancelled || reply === 'no' || !text(e.id) || Number.isNaN(start) || Number.isNaN(end)) return null;
  const person = (x: unknown, r: Reply) => {
    const a = object(object(x).emailAddress);
    return guest(text(a.name), text(a.address), r);
  };
  const invited = Array.isArray(e.attendees) ? e.attendees.map(object).filter((a) => a.type !== 'resource') : [];
  const host = person(e.organizer, 'yes');
  // the address a company signs in with is not always the one it writes to
  const mine = e.isOrganizer && host ? { names: me.names, emails: [...me.emails, ...(host.email ? [host.email] : [])] } : me;
  return { id: text(e.id)!, title: text(e.subject)?.trim() || 'Meeting without a title', start, end, guests: others([...(e.isOrganizer ? [] : [host]), ...invited.map((a) => person(a, REPLY[text(object(a.status).response) ?? ''] ?? null))], mine) };
}
