import { chmodSync, mkdtempSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Calls, type CallsHost } from '../src/main/calls';
import { Follow } from '../src/main/follow';
import { viewOf, type View } from '../src/names/inCall';
import type { AxNode } from '../src/names/parse';

const TEAMS = 'ms-teams.exe';
const CHROME = 'chrome.exe';
const ZOOM = 'zoom.exe';

describe('whether a window shows a call', () => {
  const button = (t: string, i?: string): AxNode => ({ r: 'button', t, ...(i ? { i } : {}) });
  const view = (app: string, title: string, ...k: AxNode[]) => viewOf({ t: 1, app, windows: [{ title, tree: { r: 'frame', k } }] });

  it('Teams is in a call once it can be left, in any language', () => {
    expect(view(TEAMS, 'Weekly sync | Microsoft Teams', button('Leave (Ctrl+Shift+H)'))).toBe('call');
    expect(view(TEAMS, 'Weekly sync | Microsoft Teams', button('Sair', 'hangup-button'))).toBe('call');
    expect(view('com.microsoft.teams2', 'Weekly sync | Microsoft Teams', { r: 'AXButton', d: 'Leave (⌘⇧H)' })).toBe('call');
  });
  it('the screen before joining is not a call yet', () => {
    expect(view(TEAMS, 'Weekly sync | Microsoft Teams', button('Mute mic'), button('Join now'))).toBe('maybe');
    expect(view(CHROME, 'Meet - abc-defg-hij - Google Chrome', button('Turn off microphone'), button('Join now'))).toBe('left');
    expect(view(CHROME, 'Meet - abc-defg-hij - Google Chrome', button('Turn off microphone'), button('Ask to join'))).toBe('left');
  });
  it('Meet is in a call with its Leave button, in its own language', () => {
    for (const leave of ['Leave call', 'Anruf verlassen', "Quitter l'appel", 'Quitter l’appel', 'Salir de la llamada', '通話から退出']) expect(view(CHROME, 'Meet - abc-defg-hij - Google Chrome', button(leave)), leave).toBe('call');
  });
  it('the page after a call is not a call', () => {
    expect(view(CHROME, 'Meet - abc-defg-hij - Google Chrome', { r: 'heading', t: 'You left the meeting' }, button('Rejoin'), button('Return to home screen'))).toBe('left');
  });
  it('company accounts with single sign-on look the same', () => {
    // several accounts in Teams, Edge with a work profile, Teams in a browser tab, Chrome with a managed profile
    expect(view(TEAMS, 'Weekly sync | Contoso | sam@contoso.com | Microsoft Teams', button('Leave', 'hangup-button'))).toBe('call');
    expect(view('msedge.exe', 'Weekly sync | Microsoft Teams and 3 more pages - Work - Microsoft\u200b Edge', button('Leave', 'hangup-button'))).toBe('call');
    expect(view('msedge.exe', 'Meet - Weekly sync - Contoso - Microsoft Edge', button('Leave call'))).toBe('call');
    expect(view(CHROME, 'Meet - Weekly sync - Google Chrome – Sam (contoso.com)', button('Leave call'))).toBe('call');
    expect(view(ZOOM, 'Contoso - Zoom Meeting', button('Audio'))).toBe('call');
  });
  it('what the reader says when it finds no call', () => {
    expect(viewOf({ t: 1, error: 'no-call-window' })).toBe('none');
    expect(viewOf({ t: 1, error: 'no-call-window (search saw buttons)' })).toBe('none');
    expect(viewOf({ t: 1, error: 'no-call-window', hidden: true })).toBe('hidden');
    expect(viewOf({ t: 1, error: 'not-running' })).toBe('closed');
    for (const error of ['slow-call-window', 'not-trusted', 'no-accessibility', 'the call app is too busy to answer']) expect(viewOf({ t: 1, error })).toBe('unknown');
  });
});

/** One thing after the other, second by second, with a reading each second, as the helpers give them. */
class Story {
  now = 1_000_000;
  readonly f = new Follow();
  private mic: string[] = [];
  private view: [View, string | null] = ['none', null];
  private sound: { me: number; them: number } | null = null;
  private reads = true;
  mics(...ids: string[]): this {
    this.mic = ids;
    return this;
  }
  /** null: the reader has gone quiet */
  sees(view: View | null, app: string | null = null): this {
    this.reads = !!view;
    if (view) this.view = [view, app];
    return this;
  }
  hears(me: number, them: number): this {
    this.sound = { me, them };
    return this;
  }
  for(seconds: number): boolean {
    for (let i = 0; i < seconds; i++) {
      this.now += 1000;
      this.f.microphone(this.mic, this.now);
      const watched = [...this.f.onMic, ...(this.f.call ? [this.f.call.app] : [])];
      if (this.reads && watched.length) this.f.reading(...this.view, watched, this.now);
      if (this.sound) this.f.level(this.sound.me, this.sound.them, this.now);
      this.f.tick(this.now);
    }
    return !!this.f.call;
  }
}
const talk = [0.3, 0.3] as const;
const inTeams = () => {
  const s = new Story().mics(TEAMS).sees('call', TEAMS).hears(...talk);
  s.for(30);
  return s;
};
const inMeet = () => {
  const s = new Story().mics(CHROME).sees('call', CHROME).hears(...talk);
  s.for(30);
  return s;
};

describe('when a call begins', () => {
  it('at once when the call window and the microphone agree', () => {
    expect(new Story().mics(TEAMS).sees('call', TEAMS).for(1)).toBe(true);
  });
  it('not on the screen before joining, however long', () => {
    expect(new Story().mics(TEAMS).sees('maybe', TEAMS).for(600)).toBe(false);
    expect(new Story().mics(CHROME).sees('left', CHROME).for(600)).toBe(false);
  });
  it('not when a browser has the microphone for something else', () => {
    expect(new Story().mics(CHROME).sees('none').for(600)).toBe(false);
    expect(new Story().mics(CHROME).sees('unknown').for(600)).toBe(false);
  });
  it('not when some other app has the microphone', () => {
    expect(new Story().mics('dictation.exe').sees('unknown').for(600)).toBe(false);
  });
  it('not when Teams has the microphone with no call, as in its settings', () => {
    expect(new Story().mics(TEAMS).sees('none').for(600)).toBe(false);
  });
  it('by the microphone alone when the window of Teams or Zoom can not be read', () => {
    const s = new Story().mics(TEAMS).sees('unknown');
    expect(s.for(4)).toBe(false);
    expect(s.for(4)).toBe(true);
    expect(s.f.call?.seen).toBe(false);
  });
  it('later, for a Zoom meeting whose window goes by its topic', () => {
    const s = new Story().mics('zoom').sees('none');
    expect(s.for(15)).toBe(false);
    expect(s.for(10)).toBe(true);
  });
});

describe('when a call is over', () => {
  it('a few seconds after its window and its microphone are gone', () => {
    const s = inTeams().mics().sees('none').hears(0, 0);
    expect(s.for(4)).toBe(true);
    expect(s.for(3)).toBe(false);
  });
  it('the same after leaving a Meet call, with its page still open', () => {
    expect(inMeet().mics().sees('left', CHROME).hears(0, 0).for(7)).toBe(false);
  });
  it('and after the app was closed', () => {
    expect(inMeet().mics().sees('closed').hears(0, 0).for(7)).toBe(false);
  });
  it('not on mute, though the app lets go of the microphone', () => {
    expect(inTeams().mics().hears(0, 0).for(3600)).toBe(true);
  });
  it('not when the window is minimised or another tab is in front', () => {
    expect(inTeams().sees('hidden').hears(0, 0).for(3600)).toBe(true);
    expect(inMeet().sees('none').hears(0, 0).for(3600)).toBe(true);
  });
  it('not when muted in another tab while the others talk', () => {
    expect(inMeet().mics().sees('none').hears(0, 0.2).for(3600)).toBe(true);
  });
  it('but when that tab is closed and it is quiet', () => {
    const s = inMeet().mics().sees('none').hears(0.2, 0);
    expect(s.for(15)).toBe(true);
    expect(s.for(10)).toBe(false);
  });
  it('not on a short drop of the connection or a reload', () => {
    const s = inMeet().mics().sees('left', CHROME).hears(0, 0);
    expect(s.for(4)).toBe(true);
    const { id } = s.f.call!;
    s.mics(CHROME).sees('call', CHROME).for(60);
    expect(s.f.call?.id).toBe(id);
  });
  it('not when the window reader hangs or is slow', () => {
    expect(inTeams().sees('unknown').for(3600)).toBe(true);
    expect(inTeams().sees(null).for(3600)).toBe(true);
  });
  it('when Teams keeps the microphone after the call, once nobody is heard for a minute', () => {
    const s = inTeams().sees('none').hears(0, 0);
    expect(s.for(50)).toBe(true);
    expect(s.for(15)).toBe(false);
    // and the microphone it kept is no new call
    expect(s.sees('unknown').for(600)).toBe(false);
    expect(s.sees('call', TEAMS).for(1)).toBe(true);
  });
  it('not while somebody talks in a Teams call whose controls are covered', () => {
    expect(inTeams().sees('none').hears(0.3, 0).for(3600)).toBe(true);
  });
  it('a call known only by its microphone ends with it', () => {
    const s = new Story().mics(ZOOM).sees('unknown').hears(...talk);
    expect(s.for(60)).toBe(true);
    expect(s.mics().hears(0, 0).for(30)).toBe(false);
  });
  it('the next call is another one', () => {
    const s = inTeams();
    const { id } = s.f.call!;
    s.mics().sees('none').hears(0, 0).for(10);
    s.mics(TEAMS).sees('call', TEAMS).for(1);
    expect(s.f.call?.id).toBe(id + 1);
  });
  it('a call that is not recorded is not forgotten while it is minimised', () => {
    const s = new Story().mics(TEAMS).sees('call', TEAMS);
    s.for(5);
    expect(s.mics().sees('hidden').for(3600)).toBe(true);
    expect(s.sees('none').for(10)).toBe(false);
  });
});

/** The real processes, with a stand-in helper that says what the test wrote down. */
describe.skipIf(process.platform === 'win32').concurrent('starting and stopping', () => {
  const call = { app: TEAMS, windows: [{ title: 'Release | Microsoft Teams', tree: { r: 'frame', k: [{ r: 'button', t: 'Leave' }] } }] };
  const none = { error: 'no-call-window' };
  type Host = { phase: ReturnType<CallsHost['phase']>; did: string[]; say(mic: string[], window: object): void; calls: Calls };
  const running: Calls[] = [];
  afterAll(() => running.forEach((c) => c.turn(false)));
  /** each test has a helper and an app of its own, so that they can run side by side */
  const setup = (fails = false) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'od-calls-'));
    const exe = path.join(dir, 'reader');
    const says = path.join(dir, 'says.json');
    writeFileSync(exe, `#!/usr/bin/env node
const fs = require('node:fs');
const what = process.argv[2];
let last;
setInterval(() => {
  const s = JSON.parse(fs.readFileSync(${JSON.stringify(says)}, 'utf8'));
  const line = JSON.stringify(what === 'mic-watch' ? s.mic.map((bundleId) => ({ bundleId })) : { t: Date.now(), ...s.window });
  if (what !== 'mic-watch' || line !== last) console.log((last = line));
}, 50);
process.stdin.on('end', () => process.exit(0)).resume();
`);
    chmodSync(exe, 0o755);
    const did: string[] = [];
    const host: Host = {
      phase: 'idle',
      did,
      say(mic: string[], window: object) {
        writeFileSync(`${says}.new`, JSON.stringify({ mic, window }));
        renameSync(`${says}.new`, says);
      },
      calls: new Calls(exe, {
        phase: () => host.phase,
        start: (id) => {
          did.push(`start ${id}`);
          host.phase = fails ? 'idle' : 'recording';
        },
        stop: () => {
          did.push('stop');
          host.phase = 'idle';
        },
      }),
    };
    running.push(host.calls);
    return host;
  };
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const until = async (is: () => boolean, ms = 12_000) => {
    for (let t = 0; t < ms && !is(); t += 50) await wait(50);
    expect(is()).toBe(true);
  };

  it('records each call once, from its beginning to its end', async () => {
    const host = setup();
    host.say([], none);
    host.calls.turn(true);
    await wait(1200);
    expect(host.did).toEqual([]);
    host.say([TEAMS], call);
    await until(() => host.did.length === 1);
    host.say([], none);
    await until(() => host.did.length === 2);
    host.say([TEAMS], call);
    await until(() => host.did.length === 3);
    expect(host.did).toEqual([`start ${TEAMS}`, 'stop', `start ${TEAMS}`]);
  }, 30_000);

  it('leaves a call alone after the user pressed Stop, until the next one', async () => {
    const host = setup();
    host.say([TEAMS], call);
    host.calls.turn(true);
    await until(() => host.did.length === 1);
    await wait(1500);
    host.phase = 'idle';
    await wait(4000);
    expect(host.did).toEqual([`start ${TEAMS}`]);
    host.say([], none);
    await wait(7500);
    host.say([TEAMS], call);
    await until(() => host.did.length === 2);
  }, 30_000);

  it('starts with the next call while the last one is still being written down', async () => {
    const host = setup();
    host.say([TEAMS], call);
    host.calls.turn(true);
    await until(() => host.did.length === 1);
    host.say([], none);
    await until(() => host.did.length === 2);
    host.phase = 'stopping';
    host.say([TEAMS], call);
    await until(() => host.did.length === 3);
    expect(host.did).toEqual([`start ${TEAMS}`, 'stop', `start ${TEAMS}`]);
  }, 30_000);

  it('does not try again and again when recording fails', async () => {
    const host = setup(true);
    host.say([TEAMS], call);
    host.calls.turn(true);
    await wait(4000);
    expect(host.did).toEqual([`start ${TEAMS}`]);
  }, 30_000);

  it('ends a recording that the user started, with the call in it', async () => {
    const host = setup();
    host.say([], none);
    host.calls.turn(true);
    host.phase = 'recording';
    await wait(2500);
    expect(host.did).toEqual([]);
    host.say([TEAMS], call);
    await wait(3000);
    host.say([], none);
    await until(() => host.did.length === 1);
    expect(host.did).toEqual(['stop']);
  }, 30_000);

  it('does nothing before the models are there, or when it is turned off', async () => {
    const host = setup();
    host.say([TEAMS], call);
    host.calls.turn(true);
    host.phase = 'setup';
    await wait(2500);
    expect(host.did).toEqual([]);
    host.calls.turn(false);
    host.phase = 'idle';
    await wait(2500);
    expect(host.did).toEqual([]);
    host.calls.turn(true);
    await until(() => host.did.length === 1);
  }, 30_000);

  it('ends a recording whose call was over before it had begun', async () => {
    const host = setup();
    host.say([TEAMS], call);
    host.calls.turn(true);
    await until(() => host.did.length === 1);
    host.phase = 'starting';
    host.say([], none);
    await wait(7500);
    host.phase = 'recording';
    await until(() => host.did.length === 2);
    expect(host.did).toEqual([`start ${TEAMS}`, 'stop']);
  }, 30_000);
});
