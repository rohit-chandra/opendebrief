// How each assistant is told about OpenDebrief: a link that it opens, a command to paste, or for the Claude app a bundle to install.

import { crc32 } from 'node:zlib';
import { TOOLS } from './lookup';

/** the program an assistant starts */
export interface Launch {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

export const cursorLink = (l: Launch) => `cursor://anysphere.cursor-deeplink/mcp/install?name=OpenDebrief&config=${encodeURIComponent(Buffer.from(JSON.stringify(l)).toString('base64'))}`;
export const codeLink = (l: Launch) => `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: 'opendebrief', type: 'stdio', ...l }))}`;
/** what most assistants take in their settings file */
export const settingsText = (l: Launch) => JSON.stringify({ mcpServers: { opendebrief: l } }, null, 2);

const ADD = {
  opencode: ['opencode mcp add opendebrief', ''],
  'claude-code': ['claude mcp add --scope user', ' --transport stdio opendebrief'],
  codex: ['codex mcp add opendebrief', ''],
  gemini: ['gemini mcp add --scope user', ' opendebrief'],
  devin: ['devin mcp add opendebrief --scope user', ''],
  hermes: ['hermes mcp add opendebrief', ''],
};
export type Terminal = keyof typeof ADD;
export const isTerminal = (to: string): to is Terminal => Object.hasOwn(ADD, to);
/** what adds it to an assistant for the terminal: in PowerShell and the command prompt on Windows, and in the usual shells elsewhere */
export function addCommand(to: Terminal, l: Launch, windows: boolean): string {
  const quote = (s: string) => (/^[\w./:=-]+$/.test(s) ? s : windows ? `"${s}"` : `'${s.replaceAll("'", `'\\''`)}'`);
  const env = Object.entries(l.env ?? {}).map(([k, v]) => ` --env ${quote(`${k}=${v}`)}`);
  const program = quote(l.command);
  const args = l.args.map(quote).join(' ');
  if (to === 'gemini') return `${ADD.gemini[0]}${env.join('')}${ADD.gemini[1]} ${program} ${args}`;
  // everything after --args is one, so it comes last
  if (to === 'hermes') return `${ADD.hermes[0]} --command ${program}${env.join('')} --args ${args}`;
  // PowerShell keeps a bare -- for itself when npm installed the assistant, which makes it a script
  return `${ADD[to][0]}${env.join('')}${ADD[to][1]} ${windows ? '"--"' : '--'} ${program} ${args}`.trimEnd();
}

/** A bundle for the Claude app (.mcpb), which brings its own Node.js. The program in it is the one in the installed app, so that both stay the same version; its own copy is for when the app was moved. */
export function claudeBundle(o: { program: string; copy: Buffer; sharing: string; icon: Buffer; version: string }): Buffer {
  const manifest = {
    manifest_version: '0.3',
    name: 'opendebrief',
    display_name: 'OpenDebrief',
    version: o.version,
    description: 'Look things up in your past meetings',
    long_description: 'Lets Claude search the meetings that OpenDebrief recorded on this computer, and read their summaries, tasks and transcripts. It can change nothing. Turn it off at any time in OpenDebrief.',
    author: { name: 'OpenDebrief', url: 'https://github.com/rohit-chandra/opendebrief' },
    icon: 'icon.png',
    server: { type: 'node', entry_point: 'server/index.js', mcp_config: { command: 'node', args: ['${__dirname}/server/index.js'], env: {} } },
    tools: TOOLS.map(({ name, description }) => ({ name, description })),
    license: 'MIT',
    compatibility: { platforms: ['darwin', 'win32'] },
  };
  const start = `const { existsSync } = require('node:fs');
const installed = ${JSON.stringify(o.program)};
process.argv[2] = ${JSON.stringify(o.sharing)};
require(existsSync(installed) ? installed : './assistants.js');
`;
  return zip({ 'manifest.json': Buffer.from(JSON.stringify(manifest, null, 2)), 'icon.png': o.icon, 'server/index.js': Buffer.from(start), 'server/assistants.js': o.copy });
}

/** a zip file with these files in it, not compressed */
export function zip(files: Record<string, Buffer>): Buffer {
  const parts: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const [name, data] of Object.entries(files)) {
    const path = Buffer.from(name);
    // version 2.0, names in UTF-8, stored, January 1, 1980
    const about = Buffer.alloc(26);
    about.writeUInt16LE(20, 0);
    about.writeUInt16LE(0x800, 2);
    about.writeUInt16LE(0x21, 8);
    about.writeUInt32LE(crc32(data), 10);
    about.writeUInt32LE(data.length, 14);
    about.writeUInt32LE(data.length, 18);
    about.writeUInt16LE(path.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), about, path, data]);
    const rest = Buffer.alloc(14);
    rest.writeUInt32LE(at, 10);
    index.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00'), about, rest, path]));
    parts.push(local);
    at += local.length;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(index.length, 8);
  end.writeUInt16LE(index.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}
