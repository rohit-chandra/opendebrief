# OpenDebrief

An open source meeting assistant for Microsoft Teams, Zoom and Google Meet that keeps everything on your computer. No bot
joins the call.

This is the **phase 0 test app** for Windows. It checks two things on real calls: is the live transcript readable, and
are the speaker names right? Minutes, tasks and Jira tickets come later.

## Try it

1. Unzip `OpenDebrief-win-x64` and run `OpenDebrief.exe`. It isn't signed yet, so Windows may warn you.
2. Press **Download speech model** (475 MB, once).
3. Join your call, then press **Start listening**. Headphones give the best result.
4. Keep the call window open, not minimised: that is where the names are read. For Google Meet, keep its tab in front.
5. Press **Stop**, then **Open folder**.

While it records, a few dots at the bottom middle of the screen show who is being heard: one pair of colours for you, another for the call. Rest the pointer on them for
**Stop** and a close button (closing only hides them; the recording goes on). Quick clicks go through to the app below.
Drag them anywhere; dropped near the bottom middle, they go back there. If you share your whole screen, others see them.

Each call gets a folder in `Documents\OpenDebrief` (or in `OpenDebrief` in your user folder, if Windows blocks the app from
Documents): the transcript, both sound tracks, who was talking when, and `log.txt`,
which describes the shape of the call window with names blanked out. If names are missing, `log.txt` shows why.

Other people on the call are not told that you are recording. Check your company's rules and the law where you are.

## How it works

| Part | What it does |
| --- | --- |
| `native/audio-win` | Records the microphone (you) and the computer's sound (everyone else) as two tracks |
| `native/call-window` | Finds the call app on the microphone and reads its window through Windows UI Automation |
| `src/engine` | Turns both tracks into text with Nemotron 3.5 Streaming, in a separate process |
| `src/audio` | Takes the other side's voice out of the microphone when you use speakers |
| `src/main/bar.ts` | The floating recorder: where it sits, and when it takes clicks |
| `src/names`, `src/transcript.ts` | Puts names on lines. A line nobody was marked for says "Other side"; names are never guessed |

The only network request is the model download, from GitHub.

## Develop

`npm ci`, then `npm test`, `npm run check` and `npm run e2e` (a made-up call, on any system). `npm run package:win` makes
the Windows app; on Linux it needs `mingw-w64`, CMake, `unzip` and Rust.

Parts come from [Yogurt](https://github.com/frigadehq/yogurt) and OpenHub Voice, both MIT. See `THIRD_PARTY_NOTICES.md`.
