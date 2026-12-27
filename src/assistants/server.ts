// The program that an assistant starts, to look things up in the past meetings:
//   assistants.js SHARING.json
// It speaks on its input and output, opens no port, needs no other part of the app, and ends when the assistant does.

import { createInterface } from 'node:readline';
import { version } from '../../package.json';
import { lookup } from './lookup';
import { speaker } from './protocol';

const answer = speaker(lookup(process.argv[2] ?? '', version));
let waiting = 0;
let over = false;
const leave = () => over && !waiting && process.exit(0);
process.stdout.on('error', () => process.exit(0));
createInterface({ input: process.stdin })
  .on('line', async (line) => {
    if (!line.trim()) return;
    waiting++;
    const reply = await answer(line);
    if (!reply) return void (waiting--, leave());
    process.stdout.write(`${JSON.stringify(reply)}\n`, () => {
      waiting--;
      leave();
    });
  })
  .on('close', () => {
    over = true;
    leave();
  });
