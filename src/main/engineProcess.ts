import { fork, type ChildProcess } from 'node:child_process';
import type { FromEngine, FromVoices, ToEngine, ToVoices } from '../types';

/** A model's own process. It takes a few seconds to load, so it stays loaded between recordings. */
export class ModelProcess<To extends { t: string }, From extends { t: string; message?: string }> {
  private child?: ChildProcess;
  private ready?: Promise<void>;
  onMessage: (m: From) => void = () => {};
  onExit: () => void = () => {};

  constructor(
    private readonly script: string,
    private readonly first: To,
  ) {}

  load(): Promise<void> {
    this.ready ??= new Promise<void>((resolve, reject) => {
      const child = fork(this.script, [], { serialization: 'advanced', stdio: 'ignore' });
      this.child = child;
      child.on('message', (m: From) => {
        if (m.t === 'loaded') resolve();
        else if (m.t === 'error') reject(new Error(m.message));
        this.onMessage(m);
      });
      child.on('error', reject);
      child.on('exit', (code) => {
        reject(new Error(`It stopped (code ${code}).`));
        this.child = undefined;
        this.ready = undefined;
        this.onExit();
      });
      this.send(this.first);
    });
    return this.ready;
  }

  get running(): boolean {
    return !!this.child?.connected;
  }

  send(m: To): void {
    if (this.child?.connected) this.child.send(m, () => {});
  }

  close(): void {
    this.child?.disconnect();
  }
}

export type Engine = ModelProcess<ToEngine, FromEngine>;
export type VoicesProcess = ModelProcess<ToVoices, FromVoices>;
