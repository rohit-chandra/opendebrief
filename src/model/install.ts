// The speech and voice models: downloaded once from sherpa-onnx's releases, checked against a fixed SHA-256, unpacked.

import { fork, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, promises as fs } from 'node:fs';
import * as path from 'node:path';

const RELEASES = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/';
const VAD = { url: `${RELEASES}asr-models/silero_vad.onnx`, bytes: 643_854, sha256: '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6' };
/** what is downloaded as an archive: its folder, and the files that must be in it */
export interface Archive {
  /** what it is called when something goes wrong */
  what: string;
  folder: string;
  url: string;
  bytes: number;
  sha256: string;
  files: string[];
}
const VOICES: Archive = {
  what: 'voice',
  folder: 'nemotron-3-diarization',
  url: `${RELEASES}speaker-segmentation-models/sherpa-onnx-nemotron-3-diarization-int8-2026-12-21.tar.bz2`,
  bytes: 67_813_246,
  sha256: 'cbc655c4bead88b20d4b229b84db6084631a1699170d3c8c5ea38bfa3e5ccf53',
  files: ['nemotron-3-diarization.int8.onnx'],
};

export const vadFile = (root: string) => path.join(root, 'silero_vad.onnx');
export const voicesFile = (root: string) => path.join(root, VOICES.folder, VOICES.files[0]);
/** the marker is written last, so a folder without it is an unfinished install */
const marker = (root: string, a: Archive) => path.join(root, a.folder, '.installed');
export const installed = (root: string, a: Archive) => existsSync(marker(root, a));
/** enough to write down what is said */
export const hasSpeech = (root: string, speech: Archive): boolean => installed(root, speech) && existsSync(vadFile(root));
/** and to tell voices apart */
export const hasVoices = (root: string): boolean => installed(root, VOICES);
/** what is still to be downloaded for this speech model; someone who has it from before only needs the voices */
export const missingBytes = (root: string, speech: Archive): number => [speech, VOICES].filter((a) => !installed(root, a)).reduce((n, a) => n + a.bytes, existsSync(vadFile(root)) ? 0 : VAD.bytes);

/** bytes: downloaded so far, of what was missing at the start */
export type Progress = { step: 'download'; bytes: number } | { step: 'unpack' };
export type Fetch = (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => Promise<Response>;

/** the download under way: another one waits for it, because both can need the same files */
let last: Promise<unknown> = Promise.resolve();
export function install(...args: Parameters<typeof fetchAll>): Promise<void> {
  const mine = last.then(() => fetchAll(...args));
  last = mine.catch(() => {});
  return mine;
}
async function fetchAll(root: string, speech: Archive, o: { fetch: Fetch; extractScript: string; onProgress(p: Progress): void; signal?: AbortSignal }): Promise<void> {
  await fs.mkdir(root, { recursive: true });
  const vad = vadFile(root);
  let before = 0;
  if (!existsSync(vad)) {
    await download(VAD.url, vad, VAD, o.fetch, () => {}, o.signal);
    before += VAD.bytes;
  }
  for (const a of [speech, VOICES]) {
    if (installed(root, a)) continue;
    const dir = path.join(root, a.folder);
    const archive = path.join(root, path.basename(a.url));
    if (!existsSync(archive)) await download(a.url, archive, a, o.fetch, (bytes) => o.onProgress({ step: 'download', bytes: before + bytes }), o.signal);
    before += a.bytes;
    o.onProgress({ step: 'unpack' });
    await fs.rm(dir, { recursive: true, force: true });
    await fs.mkdir(dir, { recursive: true });
    if (!(await unpackWithTar(archive, dir))) {
      await fs.rm(dir, { recursive: true, force: true });
      await unpackWithScript(o.extractScript, archive, dir);
    }
    for (const f of a.files) if (!existsSync(path.join(dir, f))) throw new Error(`The ${a.what} model is missing ${f} after unpacking. Try again.`);
    await fs.writeFile(marker(root, a), a.sha256);
    await fs.rm(archive, { force: true });
  }
}

/** Resumes a download that broke off, and accepts the file only when its size and checksum are right. */
export async function download(url: string, dest: string, want: { bytes: number; sha256: string }, get: Fetch, onProgress: (bytes: number) => void, signal?: AbortSignal): Promise<void> {
  const part = `${dest}.part`;
  const hash = createHash('sha256');
  let size = 0;
  if (existsSync(part)) {
    if ((await fs.stat(part)).size > want.bytes) await fs.rm(part);
    else
      for await (const c of createReadStream(part)) {
        hash.update(c as Buffer);
        size += (c as Buffer).length;
      }
  }
  let h = hash;
  if (size < want.bytes) {
    const res = await get(url, { headers: size ? { Range: `bytes=${size}-` } : {}, signal });
    if (res.status === 200 && size) {
      size = 0;
      h = createHash('sha256');
    } else if (res.status !== 200 && res.status !== 206) throw new Error(`The download server answered HTTP ${res.status}. Try again.`);
    const out = createWriteStream(part, { flags: size ? 'a' : 'w' });
    try {
      for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) {
        size += c.length;
        if (size > want.bytes) break;
        h.update(c);
        if (!out.write(c)) await new Promise<void>((r, no) => { out.once('drain', r); out.once('error', no); });
        onProgress(size);
      }
    } finally {
      await new Promise<void>((r) => out.end(r));
    }
  }
  if (size < want.bytes) throw new Error('The download broke off. Try again to carry on from there.');
  if (size > want.bytes || h.digest('hex') !== want.sha256) {
    await fs.rm(part, { force: true });
    throw new Error('The downloaded file is not the expected one, so it was deleted. Try again.');
  }
  await fs.rename(part, dest);
}

/** Windows' own tar, by its full path: another one on the PATH (Git's) reads "C:" as a computer's name. */
function unpackWithTar(archive: string, dest: string): Promise<boolean> {
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  return new Promise((resolve) => {
    const p = spawn(tar, ['-xjf', archive, '-C', dest, '--strip-components=1'], { stdio: 'ignore', windowsHide: true });
    p.on('error', () => resolve(false));
    p.on('close', (code) => resolve(code === 0));
  });
}

function unpackWithScript(script: string, archive: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let err = '';
    const p = fork(script, [archive, dest], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
    p.stderr!.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`The model could not be unpacked: ${err.trim() || `code ${code}`}`))));
  });
}
