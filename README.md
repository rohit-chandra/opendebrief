# OpenDebrief

An open source meeting assistant for Microsoft Teams, Zoom and Google Meet that keeps everything on your computer. No bot
joins the call.

This is the **phase 0 test app** for Windows, macOS and Linux. It checks two things on real calls: is the live transcript readable, and
are the speaker names right? Minutes, tasks and Jira tickets come later.

## Try it

1. Install it on [Windows](#windows), [macOS](#macos) or [Linux](#linux).
2. Press **Download speech model** (475 MB, once).
3. Join your call, then press **Start listening**. Headphones give the best result.
4. Keep the call window open, not minimised: that is where the names are read. For Google Meet, keep its tab in front.
5. Press **Stop**, then **Open folder**.

While it records, a few dots at the bottom middle of the screen show who is being heard: one pair of colours for you, another for the call. Rest the pointer on them for
**Stop** and a close button (closing only hides them; the recording goes on). Quick clicks go through to the app below.
Drag them anywhere; dropped near the bottom middle, they go back there. If you share your whole screen, others see them.

Each call gets a folder in `Documents\OpenDebrief` (or in `OpenDebrief` in your user folder, if the system keeps the app out
of Documents): the transcript, both sound tracks, who was talking when, and `log.txt`,
which describes the shape of the call window with names blanked out. If names are missing, `log.txt` shows why.

Other people on the call are not told that you are recording. Check your company's rules and the law where you are.

### Windows

Unzip `OpenDebrief-win-x64` and run `OpenDebrief.exe`. It isn't signed yet, so Windows may warn you.

### macOS

For Macs with Apple silicon (M1 or newer) on macOS 14.4 or newer.

1. Open `OpenDebrief-mac-arm64.dmg` and drag OpenDebrief to Applications.
2. Open it. It isn't signed with an Apple developer certificate yet, so macOS stops it the first time. Go to System
   Settings, Privacy & Security, and press **Open Anyway**.
3. The first time you press **Start listening**, macOS asks for three things: the **microphone** (you), **system audio
   recording** (everyone else) and **Accessibility** (the names in the call's window).

After you replace the app with a newer build, macOS no longer trusts the old Accessibility entry. Remove OpenDebrief from
that list and add it again.

### Linux

For 64-bit Intel and AMD computers with PulseAudio or PipeWire, on Ubuntu 22.04, Debian 12 or newer.

- Ubuntu, Debian: `sudo apt install ./OpenDebrief-linux-x64.deb`, then open OpenDebrief from your apps.
- Others: unpack `OpenDebrief-linux-x64.tar.gz` and run `opendebrief`.

Call apps show their names only if the desktop's accessibility setting was on when they started. OpenDebrief turns it on;
the first time, close and reopen your browser or call app afterwards.

On Wayland desktops, a quick click right on the floating dots does not reach the app below. Clicks around them do.

## How it works

| Part | What it does |
| --- | --- |
| `native/audio-win`, `audio-mac`, `audio-linux` | Records the microphone (you) and the computer's sound (everyone else) as two tracks |
| `native/call-window` (Windows, Linux), `call-window-mac` | Finds the call app on the microphone and reads its window through the system's accessibility service |
| `src/engine` | Turns both tracks into text with Nemotron 3.5 Streaming, in a separate process |
| `src/audio` | Takes the other side's voice out of the microphone when you use speakers |
| `src/main/bar.ts` | The floating recorder: where it sits, and when it takes clicks |
| `src/names`, `src/transcript.ts` | Puts names on lines. A line nobody was marked for says "Other side"; names are never guessed |

The only network request is the model download, from GitHub.

## Develop

`npm ci`, then `npm test`, `npm run check` and `npm run e2e` (a made-up call, on any system). The apps are made in
`release/`:

| Command | Runs on | Needs |
| --- | --- | --- |
| `npm run package:win` | Linux | Rust, CMake, `unzip`, `mingw-w64` |
| `npm run package:linux` | Linux | Rust, CMake, `unzip`, `libpulse-dev`, `dpkg-deb` for the .deb |
| `npm run package:mac` | a Mac with Apple silicon | Xcode's command line tools |

Parts come from [Yogurt](https://github.com/frigadehq/yogurt) and OpenHub Voice, both MIT. See `THIRD_PARTY_NOTICES.md`.
