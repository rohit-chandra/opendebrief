// The two helper programs, which each system has its own of: the recorder (both tracks) and the reader of the call window.

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { WatchLine } from '../names/tracker';
import type { Track } from '../types';

export type RecorderEvent =
  | { t: 'pcm'; track: Track; ms: number; samples: Float32Array }
  | { t: 'level'; me: number; them: number }
  | { t: 'warn'; code: string }
  | { t: 'mic'; uid: string | null; name: string | null };

/** The recorder's output: JSON lines, a pcm line followed by its samples (32-bit floats, 16 kHz). */
export class FrameParser {
  private buf: Buffer = Buffer.alloc(0);
  private pcm: { track: Track; ms: number; n: number } | null = null;

  push(chunk: Buffer): RecorderEvent[] {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    const out: RecorderEvent[] = [];
    for (;;) {
      if (this.pcm) {
        const bytes = this.pcm.n * 4;
        if (this.buf.length < bytes) return out;
        const samples = new Float32Array(this.pcm.n);
        Buffer.from(samples.buffer).set(this.buf.subarray(0, bytes));
        out.push({ t: 'pcm', track: this.pcm.track, ms: this.pcm.ms, samples });
        this.buf = this.buf.subarray(bytes);
        this.pcm = null;
        continue;
      }
      const nl = this.buf.indexOf(10);
      if (nl < 0) return out;
      const line = this.buf.subarray(0, nl).toString('utf8');
      this.buf = this.buf.subarray(nl + 1);
      let m: { t?: string; track?: Track; ms?: number; n?: number };
      try {
        m = JSON.parse(line);
      } catch {
        continue;
      }
      if (m.t === 'pcm' && (m.track === 'me' || m.track === 'them') && Number.isInteger(m.n) && m.n! >= 0) this.pcm = { track: m.track, ms: Number(m.ms), n: m.n! };
      else if (m.t === 'level' || m.t === 'warn' || m.t === 'mic') out.push(m as RecorderEvent);
    }
  }
}

export interface Recorder {
  /** ends the recording and resolves when both files are closed */
  stop(): Promise<void>;
}

export function startRecorder(exe: string, dir: string, on: { event(e: RecorderEvent): void; log(s: string): void; died(why: string): void }): Recorder {
  let part = 0;
  let endMs = 0;
  let stopping = false;
  let child: ChildProcess;
  let finished!: () => void;
  const done = new Promise<void>((r) => (finished = r));

  const start = () => {
    const args = ['record', '--dir', dir, ...(part ? ['--part', String(part), '--start-ms', String(Math.round(endMs))] : [])];
    const parser = new FrameParser();
    const startedAt = Date.now();
    child = spawn(exe, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    child.stdin!.on('error', () => {});
    child.stdout!.on('data', (b: Buffer) => {
      for (const e of parser.push(b)) {
        if (e.t === 'pcm') endMs = Math.max(endMs, e.ms + e.samples.length / 16);
        on.event(e);
      }
    });
    createInterface({ input: child.stderr! }).on('line', (l) => on.log(`recorder: ${l}`));
    let ended = false;
    const end = (why: string) => {
      if (ended) return;
      ended = true;
      if (stopping) return finished();
      on.log(`recorder ended: ${why}`);
      // it writes what it has every second, so a new part carries on from there
      if (part < 3 && Date.now() - startedAt > 1000) {
        part++;
        endMs += 500;
        start();
      } else {
        finished();
        on.died(why);
      }
    };
    child.on('error', (e) => end(e.message));
    child.on('close', (code) => end(`exit code ${code}`));
  };
  start();

  return {
    async stop() {
      stopping = true;
      child.stdin?.end('stop\n');
      const kill = setTimeout(() => child.kill(), 5000);
      await done;
      clearTimeout(kill);
      if (part) await new Promise<void>((r) => execFile(exe, ['join', '--dir', dir], { windowsHide: true }, () => r()));
    },
  };
}

/**
 * Browsers and call apps on Linux can be read only if the desktop's accessibility setting was on when they started, so it is
 * turned on as soon as this app opens, not when a recording starts.
 */
export function allowNames(exe: string): void {
  execFile(exe, ['allow-names'], { timeout: 5000 }, (e) => e && console.error(`names can't be read: ${e.message}`));
}

/** The call app on the microphone now, or null */
export function micApps(exe: string): Promise<string[]> {
  return new Promise((resolve) =>
    execFile(exe, ['mic-apps'], { windowsHide: true, timeout: 5000 }, (e, out) => {
      try {
        resolve(e ? [] : (JSON.parse(out) as { bundleId: string }[]).map((a) => a.bundleId));
      } catch {
        resolve([]);
      }
    }),
  );
}

/** Each time it changes, which apps have the microphone, until `stop`. ended: the helper stopped by itself. */
export function watchMic(exe: string, on: { apps(ids: string[]): void; ended(): void }): { stop(): void } {
  return watch(exe, ['mic-watch', '1000'], (l) => on.apps((l as { bundleId: string }[]).map((a) => a.bundleId)), () => {}, on.ended);
}

export function watchCall(exe: string, ids: string[], on: { reading(l: WatchLine): void; log(s: string): void; ended?(): void }, everyMs = 400): { stop(): void } {
  return watch(exe, ['call-watch', String(everyMs), ...ids], (l) => on.reading(l as WatchLine), on.log, on.ended);
}

/** Runs a helper that writes JSON lines until its input is closed. */
function watch(exe: string, args: string[], line: (l: unknown) => void, log: (s: string) => void, ended?: () => void): { stop(): void } {
  const child = spawn(exe, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let stopped = false;
  child.stdin.on('error', () => {});
  createInterface({ input: child.stdout }).on('line', (l) => {
    if (stopped) return;
    try {
      line(JSON.parse(l));
    } catch {
      /* a cut line: the next reading comes soon */
    }
  });
  createInterface({ input: child.stderr }).on('line', (l) => log(`call window reader: ${l}`));
  const end = () => {
    if (!stopped) ended?.();
    stopped = true;
  };
  child.on('error', (e) => {
    log(`call window reader: ${e.message}`);
    end();
  });
  child.on('close', end);
  return {
    stop() {
      stopped = true;
      child.stdin.end();
      setTimeout(() => child.kill(), 2000).unref();
    },
  };
}
