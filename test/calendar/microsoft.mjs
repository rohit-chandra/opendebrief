// A made-up Microsoft for tests and pictures: its sign-in, which hands people to their company's page, and the calendar behind it.
// As strict as the real one is described to be: the exact address and code verifier, a refresh key that ends when a new one is
// given, and UTC times only when asked for. It also serves a calendar as a private link.
//   node test/calendar/microsoft.mjs [port]     to try the app by hand: OPENDEBRIEF_MICROSOFT=http://127.0.0.1:PORT OPENDEBRIEF_MICROSOFT_CLIENT=test npm start
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

export const CLIENT = 'test';

export async function microsoft(port = 0) {
  const ms = {
    url: '',
    /** what was asked for: 'authorize', 'token authorization_code', 'calendarView' */
    asked: [],
    /** as Microsoft Graph has them; see meeting() */
    events: [],
    /** events on one page */
    page: 50,
    /** what the private link gives, and with which status */
    ics: '',
    icsStatus: 200,
    /** seconds a key is good for */
    life: 3600,
    /** an administrator has to allow the app first */
    unapproved: false,
    /** the calendar may not be read, although the sign-in worked */
    forbidden: false,
    user: { name: 'Sam Lee', email: 'sam@northwind.example' },
    revoke: () => refresh.clear(),
    expire: () => access.clear(),
    close: () => (server.closeAllConnections(), server.close()),
  };
  const codes = new Map();
  const access = new Set();
  const refresh = new Set();
  const server = createServer(async (q, a) => {
    const url = new URL(q.url, ms.url);
    let body = '';
    for await (const x of q) body += x;
    const send = (status, value) => a.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));
    const html = (s) => a.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><title>Sign in</title><style>body{font:16px system-ui;max-width:420px;margin:15vh auto}a{display:block;margin:16px 0}</style>${s}`);
    const back = (p, more) => {
      const to = new URL(p.get('redirect_uri'));
      for (const [k, v] of Object.entries({ ...more, state: p.get('state') })) to.searchParams.set(k, v);
      return to.href;
    };
    if (url.pathname === '/common/oauth2/v2.0/authorize') {
      ms.asked.push('authorize');
      const p = url.searchParams;
      const { protocol, hostname, pathname } = new URL(p.get('redirect_uri'));
      const right = p.get('client_id') === CLIENT && p.get('response_type') === 'code' && protocol === 'http:' && hostname === 'localhost' && pathname === '/' && p.get('code_challenge_method') === 'S256' && p.get('code_challenge') && !p.has('resource');
      if (!right) return send(400, { error: 'invalid_request' });
      if (!/offline_access/.test(p.get('scope')) || !/Calendars\.ReadBasic/.test(p.get('scope'))) return send(400, { error: 'invalid_scope' });
      const code = randomUUID();
      codes.set(code, { address: p.get('redirect_uri'), challenge: p.get('code_challenge') });
      const no = back(p, { error: 'access_denied', error_description: 'AADSTS65004: User declined to consent to access the app.' });
      if (ms.unapproved) return html(`<h1>Need admin approval</h1><p>OpenDebrief needs permission that only an admin can grant.</p><a id="no" href="${back(p, { error: 'access_denied', error_description: 'AADSTS90094: The grant requires admin permission.' })}">Return to the application</a>`);
      return html(`<h1>Northwind single sign-on</h1><p>OpenDebrief wants to read basic details of your calendars.</p><a id="yes" href="${back(p, { code })}">Sign in as ${ms.user.name} and accept</a><a id="no" href="${no}">Cancel</a>`);
    }
    if (url.pathname === '/common/oauth2/v2.0/token' && q.method === 'POST') {
      const p = new URLSearchParams(body);
      ms.asked.push(`token ${p.get('grant_type')}`);
      const bad = (d) => send(400, { error: 'invalid_grant', error_description: `${d}\r\nTrace ID: 1` });
      if (p.get('client_id') !== CLIENT || p.has('client_secret') || p.has('resource')) return send(401, { error: 'invalid_client', error_description: 'AADSTS7000218' });
      if (p.get('grant_type') === 'authorization_code') {
        const c = codes.get(p.get('code'));
        codes.delete(p.get('code'));
        if (!c || c.address !== p.get('redirect_uri') || c.challenge !== createHash('sha256').update(p.get('code_verifier') ?? '').digest('base64url')) return bad('AADSTS70008');
      } else if (!refresh.delete(p.get('refresh_token'))) return bad('AADSTS70000: The refresh token has been revoked.');
      const keys = { access_token: `access-${randomUUID()}`, refresh_token: `refresh-${randomUUID()}` };
      access.add(keys.access_token);
      refresh.add(keys.refresh_token);
      const claims = Buffer.from(JSON.stringify({ name: ms.user.name, preferred_username: ms.user.email })).toString('base64url');
      return send(200, { ...keys, token_type: 'Bearer', expires_in: ms.life, id_token: `e30.${claims}.x` });
    }
    if (url.pathname === '/v1.0/me/calendarView') {
      ms.asked.push('calendarView');
      if (!access.has((q.headers.authorization ?? '').replace('Bearer ', ''))) return send(401, { error: { code: 'InvalidAuthenticationToken' } });
      if (ms.forbidden) return send(403, { error: { code: 'ErrorAccessDenied' } });
      if (!/outlook\.timezone="UTC"/.test(q.headers.prefer ?? '')) return send(400, { error: { code: 'NotUtc' } });
      const [from, to] = ['startDateTime', 'endDateTime'].map((k) => Date.parse(url.searchParams.get(k)));
      const skip = Number(url.searchParams.get('$skip') ?? 0);
      const all = ms.events.filter((e) => Date.parse(`${e.end.dateTime}Z`) > from && Date.parse(`${e.start.dateTime}Z`) < to).sort((x, y) => x.start.dateTime.localeCompare(y.start.dateTime));
      url.searchParams.set('$skip', String(skip + ms.page));
      return send(200, { value: all.slice(skip, skip + ms.page), ...(all.length > skip + ms.page ? { '@odata.nextLink': url.href } : {}) });
    }
    if (url.pathname === '/private/basic.ics') {
      ms.asked.push('ics');
      return a.writeHead(ms.icsStatus, { 'content-type': 'text/calendar; charset=utf-8' }).end(ms.ics);
    }
    send(404, { error: 'not_found' });
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  ms.url = `http://127.0.0.1:${server.address().port}`;
  ms.link = `${ms.url}/private/basic.ics`;
  return ms;
}

/** a meeting as Microsoft Graph gives it. guests: [name, address, answer] */
export function meeting(subject, start, minutes, guests, more = {}) {
  const at = (ms) => ({ dateTime: `${new Date(ms).toISOString().slice(0, -1)}0000`, timeZone: 'UTC' });
  const people = [['Sam Lee', 'sam@northwind.example', 'accepted'], ...guests];
  return {
    id: randomUUID(),
    subject,
    start: at(start),
    end: at(start + minutes * 60_000),
    isAllDay: false,
    isCancelled: false,
    isOrganizer: false,
    responseStatus: { response: 'accepted' },
    organizer: { emailAddress: { name: people[1]?.[0] ?? 'Sam Lee', address: people[1]?.[1] ?? 'sam@northwind.example' } },
    attendees: people.map(([name, address, response = 'none']) => ({ type: 'required', status: { response }, emailAddress: { name, address } })),
    ...more,
  };
}

/** What a person does in the browser. yes false: they press Cancel, or can't go on */
export async function throughBrowser(url, yes = true) {
  const html = await (await fetch(url)).text();
  const to = new RegExp(`id="${yes ? 'yes' : 'no'}" href="([^"]+)"`).exec(html)?.[1];
  if (!to) throw new Error(`no such button: ${html}`);
  // the browser finds this computer under both of its names
  return (await fetch(to.replaceAll('&amp;', '&').replace('//localhost:', '//127.0.0.1:'))).text();
}

if (process.argv[1] && import.meta.url.endsWith('/calendar/microsoft.mjs') && process.argv[1].endsWith('microsoft.mjs')) {
  const ms = await microsoft(Number(process.argv[2]) || 0);
  ms.events.push(meeting('Release planning', Date.now() + 7 * 60_000, 30, [['Shah, Priya', 'priya.shah@northwind.example', 'accepted'], ['Tom Berg', 'tom@northwind.example', 'tentativelyAccepted']]));
  console.log(`OPENDEBRIEF_MICROSOFT=${ms.url} OPENDEBRIEF_MICROSOFT_CLIENT=${CLIENT} npm start`);
}
