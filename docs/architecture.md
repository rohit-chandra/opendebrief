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
  writer["Minutes writer<br/>src/minutes, Node.js, after the meeting"]
  voices["Voice model<br/>src/voices, Node.js"]
  files[("Meeting folder")]

  audio -- "sound at 16 kHz, levels, warnings (stdout)" --> main
  reader -- "window contents as JSON lines (stdout)" --> main
  main -- "sound without echo" --> engine
  engine -- "words with times" --> main
  main -- "the call's sound" --> voices
  voices -- "who speaks, every 10 ms" --> main
  main -- "state, at most 10 times a second" --> window
  main -- state --> bar
  main -- "lines and people" --> writer
  writer -- "summary, decisions, tasks" --> main
  main -- "transcript, minutes, log" --> files
  audio -- "me.ogg, them.ogg" --> files
```

| Process | Lives | Why it is separate |
| --- | --- | --- |
| Main process | As long as the app | Owns the state, the files and the other processes |
| Main window, floating recorder | As long as the app; the recorder's window is made at the first recording | Sandboxed. They only draw the state they are sent |
| `opendebrief-audio` | One recording | Native Windows sound (WASAPI). Started again after a crash, up to 3 times |
| `opendebrief-callwindow` | One recording, plus a short check every 3 seconds for the app on the microphone | Windows UI Automation can be slow when the call app is busy |
| Speech engine | From the first recording until the app closes | Decoding blocks its thread. The model takes a few seconds to load, so it stays loaded |
| Minutes writer | One summary, after a recording | A language model needs gigabytes of memory. Ending the process gives them back, and a graphics driver that crashes takes only this process with it |
| Voice model | From the first recording until the app closes | It must never hold up the text. Its ONNX Runtime is another version than the speech engine's, and Windows can't load both into one process |

## From sound to a line with a name

```mermaid
sequenceDiagram
  participant A as opendebrief-audio
  participant C as opendebrief-callwindow
  participant M as Main process
  participant E as Speech engine
  participant V as Voice model
  participant U as On screen

  M->>A: record
  M->>C: call-watch, every 400 ms
  loop while the meeting lasts
    A->>M: sound of me and them
    M->>M: take the call's sound out of the microphone
    M->>E: audio
    M->>V: audio of them
    C->>M: what the call window shows
    M->>M: who is in the call, who is marked as talking
    E->>M: partial text
    M->>U: grey line
    E->>M: final words, each with its time
    M->>M: match words with marks and voices, cut where the speaker changes
    M->>U: finished line
    V->>M: voices of the last 1.4 seconds
    M->>U: the same lines, with speakers
    M->>M: write transcript.md and transcript.json
  end
  M->>A: stop
  M->>E: end, then wait for the last words
  M->>V: end, then wait for the last voices
```

**Meeting time.** Every sample, word and window reading is put on one clock, in milliseconds since the recording began. Gaps in the sound
are written as silence, so file time is meeting time as well. Call apps mark a speaker late, so 750 ms are taken off each reading.

**Echo.** `src/audio/aec.ts` lines up both tracks and runs WebRTC's echo canceller (AEC3, as WebAssembly) on the microphone. The saved
sound files are not changed. `isEcho` in `src/transcript.ts` drops lines that got through anyway.

**Speech.** `src/engine/trackText.ts` handles one track. A pause detector (Silero VAD) decides when the model runs, because silence costs
the model as much as speech. One loaded model serves both tracks, each with its own stream. It uses a quarter of the processor's threads,
4 at most, so that the call stays smooth. The pause detector is set to let quiet speech through (0.2), since a wrong guess
only costs the model some time. A break in the sound of up to two seconds is filled with silence and the same run goes on, because the
model gives its last words about a second late. The spoken language (`src/languages.ts`) is sent at the start of each recording.

**Title.** `src/names/title.ts` takes the meeting's title from the same readings: the window's or the page's title, or Zoom's information
button. The one seen longest is saved as `callTitle` in `transcript.json`. Titles never go into `log.txt`.

**Names.** `src/names/parse.ts` knows how each call app builds its window. `src/names/attribute.ts` decides whose line it is, and
`src/transcript.ts` cuts and sorts the lines. Every rule fails towards "no name".

**Voices.** `src/voices/diarizer.ts` runs Nemotron 3 Diarization on ONNX Runtime and keeps its memory of up to eight voices, which has a
fixed size. It is a TypeScript version of sherpa-onnx's code, because the npm release of sherpa-onnx can't run this model yet. It takes
1.4 seconds at a time and remembers less recent sound than the publisher suggests, which costs about 40% as much.
`src/voices/voiceTrack.ts` leaves out long silence and puts the answers on meeting time. `src/transcript.ts` gives each word a voice,
allowing for the 240 ms by which the speech model reports words late. A name wins over a voice, and a voice that was named for four
seconds passes the name on to its other lines.

## From lines to tasks

When a recording ends, `src/main/minutes.ts` puts its folder in a queue. The queue is kept in the settings, so it survives closing the
app. It never runs during a recording: starting one ends the writer, and that meeting starts over afterwards.

```mermaid
flowchart LR
  t[transcript.json] --> cut["Cut into parts of about<br/>10 minutes that overlap"]
  cut --> q1["Which tasks?"] --> q2["Any missed?"] --> q3["What was decided?"] --> q4["Sum up this part"]
  q4 -. next part .-> cut
  q4 --> judge["Judge each task and decision,<br/>keep the 8 decisions that count"] --> whole["Sum up the whole"] --> f[(minutes.md, minutes.json)]
```

- **One question at a time.** Small models answer several questions at once badly. The questions share one chat, so the transcript is
  read only once.
- **Held to a form.** A grammar allows only lines such as `[12] Priya Shah | Write the notes | by friday`, and only people who were in the
  call as owners. `src/minutes/minutes.ts` has the prompts, the grammars and the checks, without any model code.
- **Traced back.** A task without a real line number is dropped. A date counts only if somebody said it near that line.
- **Length.** Each part is read in a fixed 10,000-token window, so a long call takes more time, not more memory.
- **Graphics card.** [node-llama-cpp](https://github.com/withcatai/node-llama-cpp) uses one through Vulkan when it can. If that fails, the
  writer runs once more on the processor alone.
- **On Linux** the writer needs a plain Node.js (`OPENDEBRIEF_NODE`, or `node` beside the helpers). Electron's memory allocator there
  ends a process that asks for about 2 GB at once, which the model does.

## Where things are

| Path | What it does |
| --- | --- |
| `src/main/main.ts` | Starts the app, holds its state, and answers the buttons |
| `src/main/session.ts` | One recording: connects all the parts and writes the files |
| `src/main/helpers.ts` | Starts the two native helpers and reads their output |
| `src/main/engineProcess.ts` | Starts the speech engine and the voice model |
| `src/main/minutes.ts` | The queue of meetings to sum up, and the choice of model |
| `src/minutes` | The summary: models, prompts, checks, and the process that writes it |
| `src/main/history.ts` | Lists past meetings from their folders, and reads one again |
| `src/main/folder.ts` | Finds a folder that can be written to |
| `src/main/bar.ts`, `barPlace.ts` | The floating recorder: where it sits, and when it takes clicks |
| `src/engine` | Speech to text, with [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) |
| `src/voices` | Tells voices apart |
| `src/audio` | Echo removal |
| `src/names` | Reads names and speaking marks from the call window's contents |
| `src/transcript.ts` | From words, marks and voices to lines, and to Markdown |
| `src/model` | Downloads, checks and unpacks the speech and voice models |
| `src/ui`, `ui` | What the two windows show. All the colours of the voices are in `ui/colors.css` |
| `native/audio-win` | The Windows recorder |
| `native/call-window` | The Windows call window reader |
| `test/fake` | Stand-ins for the two helpers |
| `test/call`, `test/voices` | The calls that they play: a made-up one with names, and two real people without names |
| `scripts` | Build, package, whole-app test, and the pictures in these docs |

## Contracts between the parts

Change one of these and both sides have to change.

| Between | Defined in |
| --- | --- |
| Main process and speech engine | `ToEngine` and `FromEngine` in `src/types.ts` |
| Main process and minutes writer | `ToWriter` and `FromWriter` in `src/minutes/writer.ts` |
| `minutes.json` | `Minutes` in `src/minutes/minutes.ts` |
| Main process and voice model | `ToVoices` and `FromVoices` in `src/types.ts` |
| Main process and windows | `AppState`, `BarState` and `Bridge` in `src/ui/state.ts` |
| Recorder's output | The comment at the top of `native/audio-win/src/main.rs`; read by `FrameParser` in `src/main/helpers.ts` |
| Call window reader's output | `WatchLine` in `src/names/tracker.ts` and `AxNode` in `src/names/parse.ts` |
| The size of the floating recorder | `src/main/barPlace.ts` and `ui/bar.css` |

`test/fake` speaks the same two helper protocols, which is how the whole app runs on systems other than Windows for tests.

## What is stored, and where

| What | Where |
| --- | --- |
| Meetings | `Documents\OpenDebrief`, else `OpenDebrief` in the user folder, else `%APPDATA%\OpenDebrief\meetings` |
| Settings (your name, the spoken language, the floating recorder's place, the summary model, meetings waiting for a summary) | `%APPDATA%\OpenDebrief\settings.json` |
| Speech, voice and summary models | `%APPDATA%\OpenDebrief\models` |

There is no index of meetings. `src/main/history.ts` looks through all three meeting places each time the list is opened, and reads again
only the transcripts that changed. A folder counts as a meeting if it has a `transcript.json` or a date and time as its name. So
`transcript.json` is read by later versions too: keep `startedAt`, `callTitle` and `lines` readable when you change it.

The transcript is written to a second file that then replaces the first, so a crash never leaves half a transcript.

## Privacy and security

- The only network requests that the app makes itself are the model downloads, from GitHub and Hugging Face, checked against a fixed
  SHA-256. The summary is written on the computer.
- The transcript goes to the summary model as material to sum up. If somebody in a meeting says something that sounds like an instruction
  to it, the worst result is a wrong summary: the model can't do anything but answer.
- Both windows are sandboxed, have a strict content security policy, and can't open other pages.
- The window can only open meetings that the main process has just listed, not any folder.
- The call window reader never reads what someone types in a field, and reads only the call app that is using the microphone.
- In `log.txt`, names and titles from the call window are replaced by their length, so it can be shared to report a problem.
- Voices are kept only in memory, and forgotten when a recording ends.
- Transcripts and sound files are not encrypted. They are as safe as the folder they are in.

## Tests and builds

```mermaid
flowchart LR
  push[Push] --> build["Linux: types, unit tests,<br/>build the Windows app"] --> win["Windows: the packaged app hears a<br/>played call on a virtual sound card"]
  pr[Pull request] --> docs["Docs check"]
```

- `npm test` covers the pure parts: names, lines, pauses, unpacking, where the floating recorder sits, and what is kept of the summary
  model's answers.
- `npm run e2e` runs the whole app with the real models and the stand-in helpers. With `E2E_CALL=test/voices` it checks voices instead of names.
  `E2E_SUMMARY=1` also writes the summary.
- `.github/workflows/windows.yml` runs the packaged app on Windows, with real mouse clicks on the floating recorder.
- `.github/workflows/docs.yml` fails a pull request that changes the app but not the docs. See
  [CONTRIBUTING.md](../CONTRIBUTING.md#keep-the-docs-current).
