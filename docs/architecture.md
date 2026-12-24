# Architecture

**Last updated December 24, 2026**

How OpenDebrief is built, for people who want to change it. For what it does, see [features.md](features.md).

## The idea

- **On the computer, no bot.** The app records what you hear and say. It never joins the call, and there is no server.
- **Two tracks from start to finish.** `me` is the microphone and `them` is everything the computer plays. That already answers half of
  "who said this" with certainty.
- **Names are read, not guessed.** The call app already shows who is talking, so the app reads its window.
- **Risky work runs in its own process.** Recording, reading windows and speech recognition are native code. If one of them crashes,
  the meeting goes on.

## Processes

```mermaid
flowchart TB
  subgraph electron [Electron app]
    main["Main process<br/>src/main"]
    window["Main window<br/>ui/index.html, src/ui/window.ts"]
    bar["Floating recorder<br/>ui/bar.html, src/ui/bar.ts"]
  end
  audio["opendebrief-audio<br/>native/audio-win, Rust"]
  reader["opendebrief-callwindow<br/>native/call-window, Rust"]
  engine["Speech engine<br/>src/engine, Node.js"]
  files[("Meeting folder")]

  audio -- "sound at 16 kHz, levels, warnings (stdout)" --> main
  reader -- "window contents as JSON lines (stdout)" --> main
  main -- "sound without echo" --> engine
  engine -- "words with times" --> main
  main -- "state, at most 10 times a second" --> window
  main -- state --> bar
  main -- "transcript, log" --> files
  audio -- "me.ogg, them.ogg" --> files
```

| Process | Lives | Why it is separate |
| --- | --- | --- |
| Main process | As long as the app | Owns the state, the files and the other processes |
| Main window, floating recorder | As long as the app; the recorder's window is made at the first recording | Sandboxed. They only draw the state they are sent |
| `opendebrief-audio` | One recording | Native Windows sound (WASAPI). Started again after a crash, up to 3 times |
| `opendebrief-callwindow` | One recording, plus a short check every 3 seconds for the app on the microphone | Windows UI Automation can be slow when the call app is busy |
| Speech engine | From the first recording until the app closes | Decoding blocks its thread. The model takes a few seconds to load, so it stays loaded |

## From sound to a line with a name

```mermaid
sequenceDiagram
  participant A as opendebrief-audio
  participant C as opendebrief-callwindow
  participant M as Main process
  participant E as Speech engine
  participant U as On screen

  M->>A: record
  M->>C: call-watch, every 400 ms
  loop while the meeting lasts
    A->>M: sound of me and them
    M->>M: take the call's sound out of the microphone
    M->>E: audio
    C->>M: what the call window shows
    M->>M: who is in the call, who is marked as talking
    E->>M: partial text
    M->>U: grey line
    E->>M: final words, each with its time
    M->>M: match words with the marks, cut where the speaker changes
    M->>U: finished line
    M->>M: write transcript.md and transcript.json
  end
  M->>A: stop
  M->>E: end, then wait for the last words
```

**Meeting time.** Every sample, word and window reading is put on one clock, in milliseconds since the recording began. Gaps in the sound
are written as silence, so file time is meeting time as well. Call apps mark a speaker late, so 750 ms are taken off each reading.

**Echo.** `src/audio/aec.ts` lines up both tracks and runs WebRTC's echo canceller (AEC3, as WebAssembly) on the microphone. The saved
sound files are not changed. `isEcho` in `src/transcript.ts` drops lines that got through anyway.

**Speech.** `src/engine/trackText.ts` handles one track. A pause detector (Silero VAD) decides when the model runs, because silence costs
the model as much as speech. One loaded model serves both tracks, each with its own stream. It uses a quarter of the processor's threads,
4 at most, so that the call stays smooth.

**Title.** `src/names/title.ts` takes the meeting's title from the same readings: the window's or the page's title, or Zoom's information
button. The one seen longest is saved as `callTitle` in `transcript.json`. Titles never go into `log.txt`.

**Names.** `src/names/parse.ts` knows how each call app builds its window. `src/names/attribute.ts` decides whose line it is, and
`src/transcript.ts` cuts and sorts the lines. Every rule fails towards "Other side".

## Where things are

| Path | What it does |
| --- | --- |
| `src/main/main.ts` | Starts the app, holds its state, and answers the buttons |
| `src/main/session.ts` | One recording: connects all the parts and writes the files |
| `src/main/helpers.ts` | Starts the two native helpers and reads their output |
| `src/main/engineProcess.ts` | Starts the speech engine |
| `src/main/history.ts` | Lists past meetings from their folders, and reads one again |
| `src/main/folder.ts` | Finds a folder that can be written to |
| `src/main/bar.ts`, `barPlace.ts` | The floating recorder: where it sits, and when it takes clicks |
| `src/engine` | Speech to text, with [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) |
| `src/audio` | Echo removal |
| `src/names` | Reads names and speaking marks from the call window's contents |
| `src/transcript.ts` | From words and marks to lines, and to Markdown |
| `src/model` | Downloads, checks and unpacks the speech model |
| `src/ui`, `ui` | What the two windows show. All the colours of the voices are in `ui/colors.css` |
| `native/audio-win` | The Windows recorder |
| `native/call-window` | The Windows call window reader |
| `test/fake`, `test/call` | Stand-ins for the two helpers, and the made-up call that they play |
| `scripts` | Build, package, whole-app test, and the pictures in these docs |

## Contracts between the parts

Change one of these and both sides have to change.

| Between | Defined in |
| --- | --- |
| Main process and speech engine | `ToEngine` and `FromEngine` in `src/types.ts` |
| Main process and windows | `AppState`, `BarState` and `Bridge` in `src/ui/state.ts` |
| Recorder's output | The comment at the top of `native/audio-win/src/main.rs`; read by `FrameParser` in `src/main/helpers.ts` |
| Call window reader's output | `WatchLine` in `src/names/tracker.ts` and `AxNode` in `src/names/parse.ts` |
| The size of the floating recorder | `src/main/barPlace.ts` and `ui/bar.css` |

`test/fake` speaks the same two helper protocols, which is how the whole app runs on systems other than Windows for tests.

## What is stored, and where

| What | Where |
| --- | --- |
| Meetings | `Documents\OpenDebrief`, else `OpenDebrief` in the user folder, else `%APPDATA%\OpenDebrief\meetings` |
| Settings (your name, the floating recorder's place) | `%APPDATA%\OpenDebrief\settings.json` |
| Speech model | `%APPDATA%\OpenDebrief\models` |

There is no index of meetings. `src/main/history.ts` looks through all three meeting places each time the list is opened, and reads again
only the transcripts that changed. A folder counts as a meeting if it has a `transcript.json` or a date and time as its name. So
`transcript.json` is read by later versions too: keep `startedAt`, `callTitle` and `lines` readable when you change it.

The transcript is written to a second file that then replaces the first, so a crash never leaves half a transcript.

## Privacy and security

- The only network request that the app makes itself is the model download from GitHub, checked against a fixed SHA-256.
- Both windows are sandboxed, have a strict content security policy, and can't open other pages.
- The window can only open meetings that the main process has just listed, not any folder.
- The call window reader never reads what someone types in a field, and reads only the call app that is using the microphone.
- In `log.txt`, names and titles from the call window are replaced by their length, so it can be shared to report a problem.
- Transcripts and sound files are not encrypted. They are as safe as the folder they are in.

## Tests and builds

```mermaid
flowchart LR
  push[Push] --> build["Linux: types, unit tests,<br/>build the Windows app"] --> win["Windows: the packaged app hears a<br/>played call on a virtual sound card"]
  pr[Pull request] --> docs["Docs check"]
```

- `npm test` covers the pure parts: names, lines, pauses, unpacking, and where the floating recorder sits.
- `npm run e2e` runs the whole app with the real speech model and the stand-in helpers.
- `.github/workflows/windows.yml` runs the packaged app on Windows, with real mouse clicks on the floating recorder.
- `.github/workflows/docs.yml` fails a pull request that changes the app but not the docs. See
  [CONTRIBUTING.md](../CONTRIBUTING.md#keep-the-docs-current).
