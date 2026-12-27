// Waits on this computer for the user's browser to come back from a sign-in page. Used for Atlassian and for Microsoft.

import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const WAIT_MS = 10 * 60_000;

export const random = () => randomBytes(32).toString('base64url');
/** what goes with a sign-in, so that only the app that began it can end it (PKCE) */
export const challenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

export interface Back {
  /** the name the browser is sent to; it is always this computer */
  host: string;
  /** '' for no path */
  path: string;
  /** what the browser says when it didn't work */
  failed: string;
  /** what the app says then */
  why(error: string, more: string): string;
}

/** what the browser shows after the sign-in */
const page = (title: string, more: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>OpenDebrief</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;background:#0d1020;color:#eef0fa;font:17px/1.5 system-ui,sans-serif}h1{margin:0;font-size:30px}p{margin:8px 24px;color:#aab1cf}</style>
<h1>${title}</h1><p>${more}</p></html>`;

export async function listen(state: string, stop: AbortSignal, back: Back): Promise<{ address: string; code: Promise<string> }> {
  let done!: (code: string) => void;
  let fail!: (e: Error) => void;
  const code = new Promise<string>((ok, no) => ([done, fail] = [ok, no]));
  code.catch(() => {});
  const server: Server = createServer((q, a) => {
    const url = new URL(q.url ?? '/', 'http://127.0.0.1');
    const say = (status: number, title: string, more: string) => a.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', connection: 'close' }).end(page(title, more));
    // anything else on this computer can call this address, so only the answer to this sign-in counts
    if (url.pathname !== (back.path || '/') || url.searchParams.get('state') !== state) return void say(404, 'Nothing here', 'Start the sign-in from OpenDebrief.');
    const got = url.searchParams.get('code');
    if (got) {
      say(200, 'Almost done', 'You can close this page and go back to OpenDebrief.');
      return done(got);
    }
    say(200, back.failed, 'You can close this page and go back to OpenDebrief.');
    const error = url.searchParams.get('error') ?? '';
    fail(new Error(back.why(error, (url.searchParams.get('error_description') ?? (error || 'no reason given')).slice(0, 200))));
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
  return { address: `http://${back.host}:${(server.address() as AddressInfo).port}${back.path}`, code };
}
