// Lets AI assistants on this computer read the past meetings, while the user wants that: see src/assistants/lookup.ts for what they can
// ask. Off until it is turned on.

import { app, clipboard, ipcMain, shell } from 'electron';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { addCommand, isTerminal, claudeBundle, codeLink, cursorLink, settingsText, type Launch, type Terminal } from '../assistants/connect';
import type { Agent } from '../agents/agents';
import { seen, type Seen, type Sharing } from '../assistants/sharing';
import { replaceFile } from './folder';
import type { Os } from './system';

export type Assistant = Terminal | 'claude' | 'cursor' | 'vscode' | 'other';
/** in the order they are offered */
const NAMES: Record<Assistant, string> = { opencode: 'OpenCode', 'claude-code': 'Claude Code', codex: 'Codex', gemini: 'Gemini', devin: 'Devin', hermes: 'Hermes', claude: 'The Claude app', cursor: 'Cursor', vscode: 'VS Code', other: 'The assistant' };
const paste = (name: string) => `Copied. Paste it in a terminal and press Enter. If ${name} is open, start it again.`;
const NEXT: Record<Assistant, string> = {
  opencode: paste('OpenCode'),
  'claude-code': paste('Claude Code'),
  codex: paste('Codex'),
  gemini: paste('Gemini'),
  devin: paste('Devin'),
  hermes: paste('Hermes'),
  claude: 'Claude opens and asks if you want to install it. Press Install there.',
  cursor: 'Cursor opens and asks if you want to install it. Press Install there.',
  vscode: 'VS Code opens its page for OpenDebrief. Press Install there.',
  other: 'Copied. Paste it in the MCP settings of your assistant.',
};
export interface AssistantsState {
  on: boolean;
  offers: Assistant[];
  seen: Seen;
  /** what to do next, or what went wrong, after one was pressed */
  said: { to: Assistant; text: string; bad: boolean; at: number } | null;
}

export class Assistants {
  readonly state: AssistantsState;
  private readonly file: string;

  constructor(private readonly o: { data: string; root: string; os: Os; node?: string; sharing(): Sharing; changed(): void }) {
    this.file = path.join(o.data, 'assistants.json');
    this.state = { on: existsSync(this.file), offers: this.offers([]), seen: seen(this.file), said: null };
    this.refresh();
    ipcMain.handle('assistants', (_e, what: unknown) => {
      if (what === 'look') return this.look();
      if (what === 'open') return this.open();
      if (what === 'on' || what === 'off') return this.turn(what === 'on');
      if (this.state.offers.includes(what as Assistant)) return this.connect(what as Assistant);
    });
  }

  /** the less common ones are only offered to those who have them. here: the coding agents on this computer */
  offer(here: readonly Agent[]): void {
    this.state.offers = this.offers(here);
  }
  private offers(here: readonly Agent[]): Assistant[] {
    // the Claude app is made for Windows and macOS
    return (Object.keys(NAMES) as Assistant[]).filter((a) => (a !== 'claude' || this.o.os !== 'linux') && (!['gemini', 'devin', 'hermes'].includes(a) || here.includes(a as Agent)));
  }

  /** the user's name or the folders may have changed */
  refresh(): void {
    if (!this.state.on) return;
    mkdirSync(this.o.data, { recursive: true });
    replaceFile(this.file, JSON.stringify(this.o.sharing()));
  }

  private turn(on: boolean): void {
    // the file is what assistants go by: without it they are told nothing
    if (!on) rmSync(this.file, { force: true });
    this.state.on = on;
    this.state.said = null;
    this.refresh();
    this.o.changed();
  }

  /** its page was opened: what was said the last time is over */
  private open(): void {
    this.state.said = null;
    this.look();
    this.o.changed();
  }

  private look(): void {
    const now = seen(this.file);
    if (JSON.stringify(now) === JSON.stringify(this.state.seen)) return;
    this.state.seen = now;
    this.o.changed();
  }

  private async connect(to: Assistant): Promise<void> {
    if (!this.state.on) return;
    const why = await this.start(to).catch((e: Error) => e.message);
    this.state.said = { to, text: why ?? NEXT[to], bad: !!why, at: Date.now() };
    this.o.changed();
  }

  /** what went wrong, if something did */
  private async start(to: Assistant): Promise<string | undefined> {
    const program = path.join(__dirname, 'assistants.js');
    // a Mac runs an app that was only downloaded from a place that is gone the next day
    if (this.o.os === 'mac' && /\/AppTranslocation\/|^\/Volumes\//.test(process.execPath)) return 'First move OpenDebrief to your Applications folder, and open it from there.';
    // the app itself runs as a plain Node.js, which it brings along on Linux
    const launch: Launch = this.o.node ? { command: this.o.node, args: [program, this.file] } : { command: process.execPath, args: [program, this.file], env: { ELECTRON_RUN_AS_NODE: '1' } };
    if (isTerminal(to)) return void clipboard.writeText(addCommand(to, launch, this.o.os === 'windows'));
    if (to === 'other') return void clipboard.writeText(settingsText(launch));
    const missing = `${NAMES[to]} was not found on this computer. Install it, then try again.`;
    if (to === 'claude') {
      const bundle = path.join(this.o.data, 'OpenDebrief.mcpb');
      writeFileSync(bundle, claudeBundle({ program, copy: readFileSync(program), sharing: this.file, icon: readFileSync(path.join(this.o.root, 'ui', 'icon.png')), version: app.getVersion() }));
      return (await shell.openPath(bundle)) ? missing : undefined;
    }
    const link = to === 'cursor' ? cursorLink(launch) : codeLink(launch);
    if (!app.getApplicationNameForProtocol(link)) return missing;
    await shell.openExternal(link);
  }
}
