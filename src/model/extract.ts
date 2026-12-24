// Child process: unpacks a .tar.bz2 where the system's tar can't. extract.js ARCHIVE FOLDER
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { TarExtractor } from './tar';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const unbzip2 = require('unbzip2-stream') as () => NodeJS.ReadWriteStream;

const [archive, dest] = process.argv.slice(2);
pipeline(createReadStream(archive, { highWaterMark: 1 << 20 }), unbzip2(), new TarExtractor(dest, 1)).then(
  () => process.exit(0),
  (e: Error) => {
    process.stderr.write(e.message);
    process.exit(1);
  },
);
