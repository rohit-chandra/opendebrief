// The sound of the meeting in the window, for its audio player. The window can't read files; it asks for
// sound://me/ or sound://them/ and gets that track of the open meeting, and nothing else.

import { existsSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { Track } from '../types';

const TYPES = { ogg: 'audio/ogg', m4a: 'audio/mp4', wav: 'audio/wav' };
/** files being played, by the folder of their meeting. An open one would keep Windows from moving that folder */
const playing = new Map<fs.FileHandle, string>();
const end = async (file: fs.FileHandle) => {
  playing.delete(file);
  await file.close().catch(() => {});
};
/** Nothing in this folder is read any more, because it is about to go. */
export const letGo = (dir: string): Promise<unknown> => Promise.all([...playing].filter(([, d]) => d === dir).map(([f]) => end(f)));

/** read at once, about 25 seconds of sound */
const PIECE = 1 << 16;

export function soundFile(dir: string, track: Track): string | null {
  return Object.keys(TYPES).map((ext) => path.join(dir, `${track}.${ext}`)).find((f) => existsSync(f)) ?? null;
}
export const soundsIn = (dir: string): Record<Track, boolean> => ({ me: !!soundFile(dir, 'me'), them: !!soundFile(dir, 'them') });

export async function answer(dir: string | undefined, url: string, range: string | null): Promise<Response> {
  const track = new URL(url).hostname;
  const file = dir && (track === 'me' || track === 'them') ? soundFile(dir, track) : null;
  const open = file ? await fs.open(file).catch(() => null) : null;
  if (!file || !open) return new Response(null, { status: 404 });
  playing.set(open, dir!);
  const { size } = await open.stat();
  const [, first, last] = /^bytes=(\d+)-(\d*)$/.exec(range ?? '') ?? [null, '0', ''];
  let at = Number(first);
  const until = Math.min(size, last ? Number(last) + 1 : size);
  if (at >= until) {
    await end(open);
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  const headers = { 'Content-Type': TYPES[path.extname(file).slice(1) as keyof typeof TYPES], 'Content-Length': String(until - at), 'Content-Range': `bytes ${at}-${until - 1}/${size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  // The player asks for everything from a place on and leaves when it has enough, so the file is read only as it takes it
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(c) {
        const { buffer, bytesRead } = await open.read(Buffer.alloc(Math.min(PIECE, until - at)), 0, null, at);
        at += bytesRead;
        if (bytesRead) c.enqueue(buffer.subarray(0, bytesRead));
        if (at < until && bytesRead) return;
        await end(open);
        c.close();
      },
      cancel: () => end(open),
    },
    { highWaterMark: 0 },
  );
  return new Response(body, { status: 206, headers });
}
