// What differs between Windows, a Mac and Linux, outside the helpers.

import type { Quality } from '../model/speech';
import { app, systemPreferences } from 'electron';

export type Os = 'windows' | 'mac' | 'linux';
export const os: Os = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux';
/** The English speech model to start with. On a Mac with an Intel processor the most accurate one takes almost as long as the talking
 * itself (measured on an i7-8700B: 0.6 to 0.9 of it, with nothing else running), so the text falls behind; the light one takes a tenth. */
export const usualSpeech: Quality = process.platform === 'darwin' && process.arch === 'x64' ? 'light' : 'best';

const env = process.env;
/** a Wayland desktop, where an app can't ask where the pointer is, even through XWayland */
export const wayland = os === 'linux' && (!!env.WAYLAND_DISPLAY || env.XDG_SESSION_TYPE === 'wayland');

/**
 * Wayland lets an app neither place its windows nor keep them above others, so the floating recorder can't float there.
 * XWayland does. The switch has to be there before Electron starts, so the app starts once more with it. True when it does.
 */
export function restartedForX11(): boolean {
  if (!wayland || !env.WAYLAND_DISPLAY || !env.DISPLAY || process.argv.some((a) => a.startsWith('--ozone-platform'))) return false;
  app.relaunch({ args: [...process.argv.slice(1), '--ozone-platform=x11'] });
  app.exit(0);
  return true;
}

/** A Mac asks for each of these once, with its own prompt. Accessibility is what lets the app read names from the call's window. */
export async function askPermissions(first: boolean): Promise<void> {
  if (os !== 'mac') return;
  await systemPreferences.askForMediaAccess('microphone');
  // this prompt comes back every time it is asked for, so it is only asked for once
  if (first) systemPreferences.isTrustedAccessibilityClient(true);
}

const SETTINGS = 'Open System Settings, Privacy & Security';
export const NO_SOUND = os === 'mac' ? `The call's sound can't be recorded, so only you will be in the transcript. ${SETTINGS}, Screen & System Audio Recording, and turn on OpenDebrief.` : "The computer's sound can't be recorded, so only you will be in the transcript.";
export const NO_MIC = os === 'mac' ? `The microphone can't be used, so your own words are missing. ${SETTINGS}, Microphone, and turn on OpenDebrief.` : 'No microphone was found, so your own words are missing.';
