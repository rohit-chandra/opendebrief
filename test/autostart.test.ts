import { describe, expect, it } from 'vitest';
import { autostart, moved, opens } from '../src/main/autostart';

const exec = (file: string) => /^Exec=(.*)$/m.exec(file)![1];

describe('opening at login on Linux', () => {
  it('starts the app, wherever it is', () => {
    expect(exec(autostart(['/opt/OpenDebrief/opendebrief', '--at-login']))).toBe('"/opt/OpenDebrief/opendebrief" "--at-login"');
    expect(exec(autostart(['/home/sam/My apps/100% $new "x"/od']))).toBe(String.raw`"/home/sam/My apps/100%% \\$new \\"x\\"/od"`);
  });

  it('is on until a desktop turns it off', () => {
    const file = autostart(['/od']);
    expect(opens(null)).toBe(false);
    expect(opens(file)).toBe(true);
    expect(opens(file.replace('enabled=true', 'enabled=false'))).toBe(false);
    expect(opens(`${file}Hidden=true\n`)).toBe(false);
  });

  it('follows the app to another folder, and stays off if it was', () => {
    const off = autostart(['/old/od']).replace('enabled=true', 'enabled=false');
    const now = moved(off, ['/new $& folder/od']);
    expect(exec(now)).toBe(String.raw`"/new \\$& folder/od"`);
    expect(opens(now)).toBe(false);
  });
});
