// The summary models to choose from. Each is downloaded once from its publisher and checked like the speech model.

import { existsSync, promises as fs } from 'node:fs';
import * as path from 'node:path';
import { download, type Fetch } from '../model/install';

export type Tier = 'low' | 'medium' | 'high';
export interface SummaryModel {
  tier: Tier;
  name: string;
  /** a fixed revision, so the checksum stays right */
  url: string;
  bytes: number;
  sha256: string;
  /** the memory a computer needs to run it beside its other programs, in GB as computers are sold */
  memory: number;
  about: string;
}
const hf = (repo: string, revision: string, file: string) => `https://huggingface.co/${repo}/resolve/${revision}/${file}`;
export const MODELS: readonly SummaryModel[] = [
  {
    tier: 'low',
    name: 'Qwen3.5 2B',
    url: hf('unsloth/Qwen3.5-2B-GGUF', 'f6d5376be1edb4d416d56da11e5397a961aca8ae', 'Qwen3.5-2B-Q4_K_M.gguf'),
    bytes: 1_280_835_840,
    sha256: 'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223',
    memory: 8,
    about: 'The smallest download, for computers with little free memory. It misses about half of the tasks, and is slower than Medium.',
  },
  {
    tier: 'medium',
    name: 'Gemma 4 E2B',
    url: hf('google/gemma-4-E2B-it-qat-q4_0-gguf', '675cff42a74c774d6cb76f76d8eacb49b48c9b93', 'gemma-4-E2B_q4_0-it.gguf'),
    bytes: 3_349_516_256,
    sha256: 'fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634',
    memory: 8,
    about: 'The best balance, for most laptops. In our tests, a 42-minute call took 4 minutes.',
  },
  {
    tier: 'high',
    name: 'Gemma 4 E4B',
    url: hf('google/gemma-4-E4B-it-qat-q4_0-gguf', '4b4a2c1d584be7264f87aac328a1bc739ce81b6c', 'gemma-4-E4B_q4_0-it.gguf'),
    bytes: 5_154_941_280,
    sha256: '676c35070db6dbe52f93e9c864ee0fba4eddea94b9c875d9cb10daff453fbaee',
    memory: 16,
    about: 'Misses the fewest tasks in long calls, but takes about three times as long and lists more that aren’t tasks.',
  },
];
export const isTier = (t: unknown): t is Tier => MODELS.some((m) => m.tier === t);
export const modelOf = (t: Tier): SummaryModel => MODELS.find((m) => m.tier === t)!;

/** a computer sold with 16 GB reports a little less */
export const fits = (m: SummaryModel, memoryBytes: number): boolean => memoryBytes / 2 ** 30 >= m.memory * 0.9;
export const recommended = (memoryBytes: number): Tier => (fits(modelOf('medium'), memoryBytes) ? 'medium' : 'low');

export const modelFile = (root: string, m: SummaryModel) => path.join(root, m.url.split('/').at(-1)!);
/** the file gets its name only after its checksum was right */
export const hasModel = (root: string, m: SummaryModel) => existsSync(modelFile(root, m));

export async function getModel(root: string, m: SummaryModel, get: Fetch, onProgress: (part: number) => void): Promise<void> {
  if (hasModel(root, m)) return;
  await fs.mkdir(root, { recursive: true });
  await download(m.url, modelFile(root, m), m, get, (bytes) => onProgress(bytes / m.bytes));
}
