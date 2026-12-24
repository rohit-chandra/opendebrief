import { fork, type ChildProcess } from 'node:child_process';
import { cpus } from 'node:os';
import type { FromEngine, ToEngine } from '../types';

/** The speech engine's process. The model takes a few seconds to load, so it stays loaded between recordings. */
export class Engine {
  private child?: ChildProcess;
  private ready?: Promise<void>;
  onMessage: (m: FromEngine) => void = () => {};
  onExit: () => void = () => {};

  constructor(
    private readonly script: string,
    private readonly model: { modelDir: string; vad: string },
  ) {}

  load(): Promise<void> {
    this.ready ??= new Promise<void>((resolve, reject) => {
      const child = fork(this.script, [], { serialization: 'advanced', stdio: 'ignore' });
      this.child = child;
      child.on('message', (m: FromEngine) => {
        if (m.t === 'loaded') resolve();
        else if (m.t === 'error') reject(new Error(m.message));
        this.onMessage(m);
      });
      child.on('error', reject);
      child.on('exit', (code) => {
        reject(new Error(`The speech engine stopped (code ${code}).`));
        this.child = undefined;
        this.ready = undefined;
        this.onExit();
      });
      // half the cores at most, so the call itself stays smooth
      this.send({ t: 'load', ...this.model, threads: Math.min(4, Math.max(1, Math.floor(cpus().length / 4))) });
    });
    return this.ready;
  }

  get running(): boolean {
    return !!this.child?.connected;
  }

  send(m: ToEngine): void {
    if (this.child?.connected) this.child.send(m, () => {});
  }

  close(): void {
    this.child?.disconnect();
  }
}
