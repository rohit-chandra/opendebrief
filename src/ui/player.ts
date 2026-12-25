// Plays one line of a finished meeting: that piece of its track, and then it stops.

import type { Line } from '../types';

/** words are reported a little after they were said, and a line should not start in the middle of one */
const BEFORE_MS = 450;
const AFTER_MS = 250;

export class Player {
  private readonly audio = new Audio();
  private timer = 0;
  private until = 0;
  private from = 0;
  /** the place of the line that is playing, or null */
  line: number | null = null;

  constructor(private readonly o: { changed(): void; failed(why: string): void }) {
    this.audio.addEventListener('error', () => this.line !== null && this.fail());
    this.audio.addEventListener('ended', () => this.stop());
  }

  /** meeting: which one, so that another meeting's sound is never taken for this one's */
  play(meeting: string, line: Line, at: number): void {
    this.stop();
    const src = `sound://${line.track}/?${new URLSearchParams({ meeting })}`;
    // set again after an error too, because a player that failed once stays broken
    if (this.audio.src !== src || this.audio.error) this.audio.src = src;
    this.from = Math.max(0, line.startMs - BEFORE_MS) / 1000;
    this.until = (line.endMs + AFTER_MS) / 1000;
    this.line = at;
    this.audio.currentTime = this.from;
    this.o.changed();
    this.audio.play().then(
      () => this.line === at && this.watch(),
      // stopped before it began is no failure
      (e: Error) => this.line === at && e.name !== 'AbortError' && this.fail(),
    );
  }

  stop(): void {
    if (this.line === null) return;
    clearTimeout(this.timer);
    this.line = null;
    this.audio.pause();
    this.o.changed();
  }

  /** a timer and not the audio's own time event, which comes four times a second and would let the next words in */
  private watch(): void {
    clearTimeout(this.timer);
    if (this.audio.duration <= this.from) return this.fail();
    const left = (this.until - this.audio.currentTime) * 1000;
    if (left <= 0) return this.stop();
    this.timer = window.setTimeout(() => this.watch(), Math.min(left, 200));
  }

  private fail(): void {
    this.stop();
    this.o.failed("The sound of this line can't be played. The recording may have broken off, or its file was moved.");
  }
}
