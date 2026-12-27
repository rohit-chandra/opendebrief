/** what the hidden window is asked to do */
export interface ReaderJob {
  files: { size: number }[];
  /** make a picture of the loudness with this many bars, and nothing else. 0: send all the sound */
  bars: number;
  /** also give the sound back as an Ogg Opus file */
  keep: boolean;
}

/** All it can do. Files go by their place in the job, so it can't name any other. */
export interface ReaderBridge {
  onJob(fn: (job: ReaderJob) => void): void;
  read(file: number, start: number, end: number): Promise<Uint8Array>;
  /** which of the files have sound that can be read, and how long the longest is */
  opened(files: number[], seconds: number): Promise<void>;
  picture(loud: number[]): Promise<void>;
  sound(file: number, ms: number, samples: Float32Array): Promise<void>;
  write(position: number, data: Uint8Array): Promise<void>;
  done(): Promise<void>;
  failed(why: string): Promise<void>;
}
