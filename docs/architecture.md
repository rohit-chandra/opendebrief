# Architecture

**Last updated December 28, 2026**

How OpenDebrief is built, for people who want to change it. For what it does, see [features.md](features.md).

## The idea

- **On the computer, no bot.** The app records what you hear and say. It never joins the call, and there is no server. The transcript leaves only if the user has their coding agent write the summary.
- **Two tracks from start to finish.** `me` is the microphone and `them` is everything the computer plays. That already answers half of
  "who said this" with certainty.
- **Names are read, not guessed.** The call app already shows who is talking, so the app reads its window.
- **Risky work runs in its own process.** Recording, reading windows and speech recognition are native code. If one of them crashes,
  the meeting goes on.

## Services and models

<img src="media/services.svg" width="100%" alt="The microphone goes through echo removal to speech to text, which also gets the call sound. The call sound goes to voice separation, and the call window to the name reader. The transcript builder joins their words, voices and names into the live transcript and the meeting folder, which past meetings reads. After the call, the summary writer turns the saved lines into a summary and tasks, and each line can be heard again and given another name. Search and questions read every meeting. If the user connects Jira, the tasks they approve go through the Jira connection to their company's Jira. If they connect their calendar, the calendar reader and the past meetings give the brief before the next one" />

Everything in this picture runs on the user's computer, except the company's Jira, the calendar and, in most cases, the AI behind an assistant or a coding agent, at the bottom. Only the AI models are downloaded, once. Of the three summary models, you
download the one you choose, and of the speech models the one for your language.

| Service | What it does | Model or technology |
| --- | --- | --- |
| Sound capture | Records the microphone and the call as two separate tracks | WASAPI on Windows, Core Audio process taps on a Mac, PulseAudio or PipeWire on Linux |
| Call detector | Notices when you join and leave a call, and starts and stops the recording | Rules, no AI model: which app has the microphone, and what the call window shows |
| Echo removal | Takes the call out of the microphone, so that loudspeakers don't put others' words in your mouth | WebRTC AEC3 |
| Speech to text | Finds where someone talks, and writes the words while they do | For English [Nemotron Speech Streaming](https://huggingface.co/nvidia/nemotron-speech-streaming-en-0.6b) or [X-ASR](https://huggingface.co/GilgameshWind/X-ASR-zh-en), for other languages [Nemotron 3.5 ASR](https://huggingface.co/nvidia/nemotron-3.5-asr-streaming-0.6b), and [Silero VAD](https://github.com/snakers4/silero-vad), run by sherpa-onnx |
| Voice separation | Tells up to eight voices in the call apart | [Nemotron 3 Diarization](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-segmentation-models), run by ONNX Runtime |
| Name reader | Reads who is in the call, who is talking, and the meeting's title | What screen readers use, no AI model: UI Automation on Windows, the Accessibility API on a Mac, AT-SPI on Linux |
| Transcript builder | Joins words, voices and names into lines | Rules, no AI model |
| Live transcript and floating recorder | Show the lines, and the dots at the bottom of the screen | Electron windows |
| Meeting folder and past meetings | Keep the text and sound, and list old recordings | Plain files, no database |
| Listen again | Plays one line of a finished meeting, and corrects who said it | The app's own audio player, no AI model |
| Export | Makes a Word file or a PDF of a finished meeting | [docx](https://github.com/dolanmiu/docx) for Word, and Electron's own printing for PDF. No AI model |
| Recordings from files | Turns a sound or video file, or the saved sound of a meeting, into text with the same models | [Mediabunny](https://mediabunny.dev) opens the file and Chromium decodes it |
| Who talked | Adds up how long each person spoke in a finished meeting | The times of the lines, no AI model |
| Summary writer | Turns the lines into a summary, decisions and tasks after the call | [Gemma 4 E2B](https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf), [Gemma 4 E4B](https://huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf) or [Qwen3.5 2B](https://huggingface.co/Qwen/Qwen3.5-2B), run by llama.cpp |
| Coding agent | Writes the summary in place of the summary writer, and makes the approved tickets, if the user chooses that | The user's own OpenCode, Claude Code, Codex, Gemini, Devin, Hermes or another program, with its own model and sign-in |
| Search | Finds the lines with the words you type, in every past meeting | Plain word matching, no AI model and no index on the disk |
| Questions | Answers a question from past meetings, with quotes | The search, and the same model as the summary writer |
| Ticket review and Jira connection | Show the tasks for approval, and make the approved ones into tickets | OAuth 2.1 in the user's browser, and [Atlassian's MCP server](https://github.com/atlassian/atlassian-mcp-server). No AI model |
| Meeting lookup | Lets AI assistants search and read past meetings, while the user wants that | The [Model Context Protocol](https://modelcontextprotocol.io) (MCP), and the same search. No AI model |
| Follow-up email | Turns a summary into a draft, and opens it in the user's own email | Fixed rules, no AI model. A `mailto:` link, or the compose page of Outlook or Gmail |
| Calendar reader | Reads the next meetings: titles, times and guests | Microsoft Graph after a sign-in in the user's browser (OAuth 2.0 with PKCE), or an iCalendar link read with [ical.js](https://github.com/kewisch/ical.js). No AI model |
| Brief | Shows who comes, the last meeting and the open tasks | Rules, no AI model |
| Model download | Fetches the models and checks them | GitHub releases and Hugging Face, SHA-256 |

The sizes and licenses of the models are in the [README](../README.md#models).

## Three systems, one app

Everything in `src` and `ui` is shared. Each system has its own two helpers, which speak the same protocol, so the rest of the app does
not know which system it is on. The few other differences are in `src/main/system.ts` and `src/main/bar.ts`:

| | Windows | macOS | Linux |
| --- | --- | --- | --- |
| Recorder | `native/audio-win`, Rust | `native/audio-mac`, Swift | `native/audio-linux`, Rust |
| Call window reader | `native/call-window`, Rust | `native/call-window-mac`, Swift | `native/call-window`, Rust |
| Sound files | Ogg Opus | AAC in `.m4a` | Ogg Opus |
| Asks for permission | No | Microphone, system audio, Accessibility | No, but turns on the desktop's accessibility setting |
| Package | A folder | A `.dmg` for Apple silicon and one for Intel, signed ad hoc | `.deb` and `.tar.gz` |

**Intel Macs** get the same app with Intel versions of its parts. Microsoft no longer makes ONNX Runtime for them, so voice separation
runs on 1.23.2 there, the last version it made, instead of 1.31.1. The summary writer uses the processor only. English
starts with the light speech model (`usualSpeech` in `src/main/system.ts`): on an i7-8700B the most accurate one took 60 to 90% of the
length of the talking with nothing else running, and the light one about 10%.

**Chrome and Teams build a page's accessibility tree only when asked.** The Mac reader asks the way a screen reader does. On Linux the
browser looks at the desktop's setting when it starts, which is why it has to be reopened once. `allow-names`
turns the setting on when OpenDebrief opens. The desktop keeps it in dconf, so it is still on after a restart.

**Wayland** lets an app neither place its windows nor keep them on top, so the app starts itself again with X11 (XWayland). It can't ask
where the pointer is there, so the floating recorder's window is cut to the shape of the dots instead of letting clicks through.

## Starting and stopping with a call

<img src="media/call-signs.svg" width="100%" alt="A recording starts when the call app has the microphone and its window shows a call that can be left. It stops when the microphone is let go and the call is gone or quiet" />

1. **Look at the microphone.** `opendebrief-callwindow mic-watch` asks the system once a second which apps are recording, and reports only
   changes. Until a call app is among them, no window is read.
2. **Look at the window.** `src/names/inCall.ts` looks for the button that leaves the call: by its id in Teams, by its label in Meet. The page before joining has the microphone too, but not that button. For Zoom, its meeting window is
   enough.
3. **Decide.** `src/main/follow.ts` has the rules and no clock of its own, so the tests can play hours of a call in no time.
   `src/main/calls.ts` feeds it and presses Start and Stop. During a recording it uses that recording's own readings and sound levels, so
   the window is never read twice.

**Stopping too early loses words, so it needs two signs.** While the app has the microphone, a call that is minimised or in another tab goes on, however quiet it is.

| The window shows | Microphone let go | Microphone still in use |
| --- | --- | --- |
| No call any more, or the app is closed | Over after 5 seconds | Over after a minute in which nobody was heard: Teams can keep the microphone after a call |
| Nothing: another tab is in front | Over after 20 seconds without call sound | Goes on |
| Nothing: minimised, or it can't be read | Over after 60 seconds without call sound | Goes on |

If the window of Teams or Zoom can't be read at all, for example without the Accessibility permission on a Mac, five seconds on the microphone count as a
call. A browser never starts a recording that way, because it uses the microphone for many things. Zoom on Linux can title its window with
the topic, so there 20 seconds on the microphone count.

**Accounts don't matter.** The rules use the program, its controls and the microphone, never an address, an account or a sign-in page. A company
account with single sign-on looks the same as a private one.

## From sound to a line with a name

<img src="media/line-journey.svg" width="100%" alt="Four steps: hear, understand, match, then show and save" />

1. **Hear.** Sound capture sends two tracks, `me` and `them`. Every 400 ms the name reader sends what the call window shows: who is in the
   call and who is marked as talking. Echo removal takes the call out of the microphone.
2. **Understand.** Both tracks go to speech to text. Silero VAD finds the talking, and the speech model answers with partial text, and with
   final words that each have a time. The call's track also goes to voice separation, where Nemotron 3 Diarization answers with the voices
   of the last 1.4 seconds.
3. **Match.** The transcript builder matches the words with the marks and the voices, and cuts a line where the speaker changes.
4. **Show and save.** Partial text is a grey line. A finished line is white, and gets its speaker again when voice separation has caught
   up. `transcript.md` and `transcript.json` are written after every line.

After **Stop**, the app waits for the last words and the last voices, and then writes the files once more.

## From Start to rest

<img src="media/nothing-missed.svg" width="100%" alt="Four steps: start, call, stop and rest. Sound is recorded at once while the models load, the text follows to the last word, and the memory is given back when no call comes" />

- **Start** (`start` in `src/main/main.ts`) begins to record without waiting for the models. What they are sent while they load waits in their
  process's queue, about 130 KB for each second of a call, and is worked off in order.
- **Sound before text.** A sound that breaks up can't be repaired, but text can wait. So the speech engine and the voice model run at a lower
  priority than everything else, and load one after the other. Loading both at once broke up the sound on GitHub's Intel Mac, and then part of a
  line could go to the wrong person. `log.txt` says at which seconds the call's sound had short breaks.
- **Stop** (`end` in the same file) closes the sound files first. Then the window waits up to ten seconds for the last words. After that it is free for
  the next call, and the recording goes into `writing` until its text is complete.
- **One queue for every recording.** `ModelProcess` in `src/main/engineProcess.ts` keeps a list of the recordings it works for. A model answers in the
  order it was asked, so each message belongs to the first one in the list, until the model says `ended`. A second recording needs no second model.
- **No time limit, but a sign of life.** A model that works tells how far it is. One that owes an answer and says nothing for two minutes is stuck and gets ended.
- **Rest.** `src/main/models.ts` lets the models go five minutes after the last recording, or at once with less than 12 GB of memory. The summary
  waits until all text is written.

**Meeting time.** Every sample, word and window reading is put on one clock, in milliseconds since the recording began. Gaps in the sound
are written as silence, so file time is meeting time as well. Call apps mark a speaker late, so 750 ms are taken off each reading.

**Echo.** `src/audio/aec.ts` lines up both tracks and runs WebRTC's echo canceller (AEC3, as WebAssembly) on the microphone. The saved
sound files are not changed. `isEcho` in `src/transcript.ts` drops lines that got through anyway.

**Speech.** `src/engine/trackText.ts` handles one track. A pause detector (Silero VAD) decides when the model runs, because silence costs
the model as much as speech. One loaded model serves both tracks, each with its own stream. It uses a quarter of the processor's threads,
4 at most, so that the call stays smooth. The pause detector is set to let quiet speech through (0.2), since a wrong guess
only costs the model some time. It can still take clear speech for silence, for up to a minute. So a second of sound that is nearly as
loud as the speech so far, and rises and falls as speech does, counts as speech too (`Loudness` in the same file). A break in the sound of up to two seconds is filled with silence and the same run goes on, because the
model gives its last words about a second late. Each stretch of speech gets a
new stream of the model, because a used one keeps up to half a second of sound and would report the next words late by that much. The spoken
language (`src/languages.ts`) is sent at the start of each recording.

**The user's own words.** `src/words.ts` helps twice, and only when there is a list:

1. **Before the model writes.** The words are cut into the model's own pieces and given to sherpa-onnx, which then follows four possible texts at once
   instead of one (`modified_beam_search`) and prefers those with a listed word (`EXPECT` in `src/engine/engine.ts`). It takes the words only when the model is
   loaded, so a changed list loads it again at the next recording. This search can change its mind about words that a line already has, so
   `TrackText` also remembers when the last of them was said.
2. **After it.** `speller` puts the user's spelling where the same letters stand: "Open Debrief" becomes "OpenDebrief". It changes a word only if
   the list has a capital inside it, if it is one long word, or if the model wrote it with a capital in the middle of a sentence.

**Which speech model.** `src/model/speech.ts` lists the three, with their files and settings. English gets the one the user chose, and
every other language Nemotron 3.5. English can also use any model that is already there, so an update of the app never stops anyone from
recording. `src/main/speech.ts` keeps the choice and downloads another model in the background. The engine loads one model; when the next
recording needs another, the engine starts again with that one.

**When it can't keep up.** Each piece of live sound carries the clock time at which it was sent, so the engine knows how late it is. `src/engine/pace.ts`
calls a model too slow when the text is over 8 seconds late and, watched for 10 more, gains less than a quarter of a second each second, or is over 30 seconds late.
The engine then loads the light model itself, because a message from the main process would wait behind all the sound that is still to be worked off. `TrackText` keeps
the sound since the last line, and `restart` gives it to the new model, so no word is cut. The engine says `switched`, and the main process saves
the light model as the choice (`slow` in the settings). `prepare` in `src/main/speech.ts` downloads the light model while nothing is recorded.
Sound from files has no clock time and never causes this. `log.txt` has the processor, and when and why the light model took over.

**Title.** `src/names/title.ts` takes the meeting's title from the same readings: the window's or the page's title, or Zoom's information
button. The one seen longest is saved as `callTitle` in `transcript.json`. Titles never go into `log.txt`.

**Names.** `src/names/parse.ts` knows how each call app builds its window. `src/names/attribute.ts` decides whose line it is, and
`src/transcript.ts` cuts and sorts the lines. Every rule fails towards "no name".

**One name for each person.** `src/names/oneName.ts` remembers every form of a name in the call, and gives each person the fullest one:
"Rao" and "Meera Rao" become "Rao, Meera (Contractor)". Forms that were in the call at the same moment, or that fit two people, are never
joined. `src/transcript.ts` does this each time it makes the lines, so earlier lines change too. `call-window.json` keeps what the app showed.

**Voices.** `src/voices/diarizer.ts` runs Nemotron 3 Diarization on ONNX Runtime and keeps its memory of up to eight voices, which has a
fixed size. It is a TypeScript version of sherpa-onnx's code, because the npm release of sherpa-onnx can't run this model yet. It takes
1.4 seconds at a time and remembers less recent sound than the publisher suggests, which costs about 40% as much.
On a busy computer the sound can have breaks of a few hundredths of a second, which make the model take one person for another.
`src/voices/cover.ts` fills them for this model only, with the last sound before them, fading out.
`src/voices/voiceTrack.ts` leaves out long silence and puts the answers on meeting time. `src/transcript.ts` gives each word a voice,
allowing for the 240 ms by which Nemotron 3.5 reports words late. The other models are earlier or later than that, so the speech engine
first corrects their times by `lateMs`. A name wins over a voice, and a voice that was named for four
seconds passes the name on to its other lines.

## From a file to a meeting

<img src="media/file-steps.svg" width="100%" alt="Four steps: a file is dropped or a saved meeting chosen, its sound is read, the same models as in a call write it down, and it becomes a meeting while the earlier text is kept" />

A file from elsewhere and the saved sound of a meeting take the same way. `src/main/recordings.ts` has the queue and the steps, and does one at a time.

- **Reading.** Chromium can decode nearly every format, but only in a page. So `src/main/reader.ts` opens a hidden window that can do nothing else: `src/reader` there
  opens the file with [Mediabunny](https://mediabunny.dev), and WebCodecs decodes it. It goes to 16,000 samples a second, one track. `src/reader/timeline.ts` puts
  every piece on the file's clock and fills holes with silence, so file time is meeting time here too.
- **Never more than it can take.** `src/main/fileJob.ts` lets the sound run at most ten seconds ahead of the slower model. The reader waits for an answer to each piece, so a file of
  three hours needs no more memory than one of three minutes.
- **Calls first.** The job has a speech engine and a voice model of its own, on at most half the cores, and pauses while a call is recorded or its text or a summary is being written.
  With less than 12 GB of memory, summaries wait for the job instead.
- **Tracks.** A file from elsewhere is one track, `them`, saved as Ogg Opus while it is read. A meeting has its `me` and `them` again, and `call-window.json` isn't needed.
- **Names.** `withNames` in `src/again.ts` gives a new line the name that the old transcript had at that time. A voice that had one name nearly all the time (80%) carries it to its other lines.
- **All or nothing.** The work is done in `unfinished` in the app's data folder. Only a finished transcript goes to its place: `putTranscript` in `src/main/again.ts` first moves
  the old text and minutes to `earlier/1`, `earlier/2` and so on, and moves the tickets to their new lines. What is left in `unfinished` after a crash is deleted at the next start.

## Processes

The services run in separate processes, so that a crash or a slow part doesn't stop the others.

| Process | Services in it | Lives | Why it is separate |
| --- | --- | --- | --- |
| Main process | Echo removal, transcript builder, past meetings, search, export, model download, Jira connection, follow-up email | As long as the app | Owns the state, the files and the other processes |
| Main window, floating recorder | Live transcript | As long as the app; the recorder's window is made at the first recording | Sandboxed. They only draw the state they are sent |
| Page for a PDF | Export | A second or so, for each PDF | A window out of sight that is printed. Sandboxed, and it has no way to the app |
| `opendebrief-audio` | Sound capture | One recording | Native sound, different on each system. Started again after a crash, up to 3 times |
| `opendebrief-callwindow` | Name reader, and the eyes of the call detector | One recording, plus a short check every 3 seconds for the app on the microphone. With **Start and stop with my calls** on, one more runs as long as the app and looks at the microphone, and another reads the window of a call that isn't recorded | Reading a window can be slow when the call app is busy. On a Mac it waits up to a second for each answer, and reads again within a second and a half |
| Speech engine | Speech to text | From a recording until 5 minutes after the last one | Decoding blocks its thread. The model takes a few seconds to load, so it stays for calls that follow each other. Ending the process gives its memory back |
| Voice model | Voice separation | From a recording until 5 minutes after the last one | It must never hold up the text. Its ONNX Runtime is another version than the speech engine's, and Windows can't load both into one process |
| Reader | Opens sound and video files | One file | A hidden, sandboxed window. A damaged file can crash a decoder, and then only this window goes |
| A second speech engine and voice model | Text from files | One queue of files | A call that begins meanwhile must find its own models free |
| Answerer | Questions | From a question until 3 minutes after the last one | The same reasons as the minutes writer. It stays a while because loading the model takes seconds and one question often follows another |
| `dist/assistants.js` | Meeting lookup | As long as the assistant that started it | The assistant starts it, not the app. The app may be closed meanwhile |
| The user's coding agent | Coding agent | One question, 10 minutes at most | It is a program of its own. It runs in an empty folder, without a window |
| Minutes writer | Summary writer | One summary, after a recording | A language model needs gigabytes of memory. Ending the process gives them back, and a graphics driver that crashes takes only this process with it |

## From lines to tasks

When a recording ends, `src/main/minutes.ts` puts its folder in a queue. The queue is kept in the settings, so it survives closing the
app. It never runs during a recording: starting one ends the writer, and that meeting starts over afterwards.

<img src="media/summary-steps.svg" width="100%" alt="The transcript is split into parts of about ten minutes. For each part the model is asked for tasks, decisions and what the meeting's style adds. Each answer is checked against its source line, and then the summary and the tasks are written" />

- **One question at a time.** Small models answer several questions at once badly. The questions share one chat, so the transcript is
  read only once.
- **Held to a form.** A grammar allows only lines such as `[12] Priya Shah | Write the notes | by friday`, and only people who were in the
  call as owners. A title ends after 80 characters, or a small model can put the whole summary into it. `src/minutes/minutes.ts` has the prompts, the grammars
  and the checks, without any model code.
- **Your own notes** are asked about one by one, in the chat that has just read their part: "what was said about that?". The answer needs a real line, and at least a
  third of its words must have been said around it. Otherwise the note stands alone (`pointOf`). The question for the summary then names the notes. Without notes, the
  model gets exactly the same questions as before.
- **Highlights.** The model is asked stretch by stretch, about 1,800 characters of transcript at a time, for the points made there (`stretches` and
  `highlightsPrompt`). Asked for a whole part at once, a small model filled its list from the beginning and left out the end. Each point keeps its line.
  `minutes.json` has them as `highlights`, beside the `summary` in sentences that emails, briefs and the search read. `highlightsOf` cuts an older
  summary, which has none, into its sentences.
- **By itself.** A recording joins the queue when its transcript is complete, and an older one without a summary when it is opened (`want` in
  `src/main/minutes.ts`). Without a chosen model it waits.
- **Traced back.** A task without a real line number is dropped. If the model names one line and another has nearly all the words of the
  task, the task gets that one. A date counts only if somebody said it near that line.
- **The right person.** Models give a task to whoever brought it up ("the payment form still fails"), although another person took it right after ("I can take the
  payment form"). `takenAt` moves it to the line where it was taken. "I'll" and "let me" belong to the speaker. Both rules know English only.
- **Missed or made up.** Asking for tasks stretch by stretch, as for highlights, found all 7 tasks of a 42-minute meeting instead of 5, but 24 lines that were none instead of 9.
  So tasks are asked for once for each part, and once more for what was missed.
- **Judged by what was said.** A small model that reads its own note ("Fix the login bug") takes it for a task, whatever was said ("I fixed it yesterday"). So the last
  question about each task shows only its line, and asks for one word: a promise, a request, a need, past, now, an idea or talk (`saidPrompt`). The first three stay. Each line has
  a question of its own, because in a list each answer leans towards the one before it. If the line only tells what is wrong, the task still stays when one of the next two lines asks for work (`realTasks`).
- **Asked for, in words.** A small model still takes clicks ("you have to press allow") and badly heard sentences for work. So in an English meeting the line must also have
  words that take work on, ask for it, or say that it still has to be done (`src/minutes/asked.ts`). No model decides that. In other languages only the model's check counts. A task
  without letters, or about something nobody spoke of near its line, is dropped before (`kept`).
- **Discarded tasks** move from `tasks` to `discarded` in `minutes.json` (`moved`), so whatever reads the tasks never sees them. A summary that is written again leaves
  them out by their line and words (`stillDiscarded`), also after the transcript was written again (`discardedEarlier`).
- **Length.** Each part is read in a fixed 10,000-token window, so a long call takes more time, not more memory.
- **Styles.** `src/minutes/styles.ts` has the headings of each [summary style](features.md#summary-styles) and what the model is asked for each. The
  questions come last in the same chat, one for each heading. For a meeting that has its summary, `pick` in `src/main/minutes.ts` starts the writer for these alone, so
  tasks and tickets stay as they are. `minutes.json` keeps the notes of every style it was shown in. A small model loops when it finds nothing more, so a
  sentence it gives three times is dropped, and so is a list that only repeats an earlier one. Asking it to look for missed notes, or to sort
  them again afterwards, made them worse.
- **Graphics card.** [node-llama-cpp](https://github.com/withcatai/node-llama-cpp) uses one when it can: through Metal on a Mac with Apple silicon, and Vulkan elsewhere. If that fails, the
  writer runs once more on the processor alone.
- **On Linux** the writer needs a plain Node.js (`OPENDEBRIEF_NODE`, or `node` beside the helpers, which the package has). Electron's memory allocator there
  ends a process that asks for about 2 GB at once, which the model does.

### With a coding agent

If the user chose an agent, `AgentWriter` in `src/main/agents.ts` takes the place of the minutes writer. It sends the same messages, so the queue and the window work as before.

| Part | What it does |
| --- | --- |
| `src/agents/agents.ts` | How each agent is started, what it may use, and how its answer is read. A new agent is one more entry in `RECIPES` |
| `src/agents/ask.ts` | The prompts and the checks. No process is started here |
| `src/main/agents.ts` | Finds the programs, runs them, ends them and cleans up |

- **One question instead of many.** A large model gets the whole transcript, up to 200,000 characters, and answers in JSON. A longer one is cut, and a last
  question joins the parts. Hermes takes its question only as an argument, so its parts are 20,000 characters.
- **The same checks after it.** A task without a real line is dropped, and discarded tasks stay away. An answer in another form is asked for once more.
- **No tools for the transcript.** Whoever spoke in the meeting may have said something that reads like an instruction. So the agent is started with everything denied. Codex
  must be told each server to leave alone, and if its list can't be read, nothing is sent.
- **Found like in a terminal.** An app started from the desktop doesn't know the shell's `PATH`, so on a Mac and Linux the login shell is asked once. The usual
  folders of installers are searched too.
- **On Windows** npm installs scripts (`.cmd`), whose arguments can't hold quotes, `%` or line breaks. So prompts go to the input, and what doesn't fit is refused (`safeForCmd`).
- **No quiet change.** If the agent fails, the window shows why. The app never falls back to another agent or model by itself, because that decides where a transcript goes.
- **During a recording** the agent finishes, because the work is done elsewhere, but nothing new is started.

## From a note to the summary

A note is a time and a text (`src/notes.ts`). The time is that of its first letter, and it is also the note's name, so changing a note is writing it again.

| Step | Where | What happens |
| --- | --- | --- |
| Type | `src/ui/notes.ts` | Sent a quarter of a second after the last key, without waiting for Enter, with the start time of its meeting |
| Save | `note` in `src/main/session.ts` | `notes.json` is replaced. A text that is empty takes the note away |
| Too late? | `noted` in `src/main/minutes.ts` | If the writer has already read this meeting, it starts over |
| Use | `src/minutes/writer.ts` | Each note goes to the part of the meeting with the line that was being said, and gets a `Point` in `minutes.json` |

Notes go by time and not by line, so they stay right if the transcript is written again.

## From tasks to Jira tickets

<img src="media/jira-steps.svg" width="100%" alt="Four steps: sign in once in the browser through the company, review each task, create the tickets one by one, and keep their numbers in the meeting folder" />

**Why Atlassian's MCP server.** Atlassian's usual sign-in for apps needs a secret, which an open source app can't keep. Keys that people make by hand are
awkward, and many companies forbid them. The MCP server lets an app register itself, needs no secret, and is what admins already control for such
tools. The app calls its tools directly: no language model decides anything here.

**Or through the coding agent.** If the chosen agent lists a Jira server that works (`jiraServer`), it makes the tickets with that, in one go, after the user approved them. It gets the
tickets and no transcript. Its answer alone doesn't count: a ticket's number must also be in what the Jira tools answered, where the agent shows that. What can't be confirmed is
shown as unsure and never sent again by itself.

**Signing in** (`src/jira/oauth.ts`), at each new sign-in:

| Step | What happens |
| --- | --- |
| 1. Find | The server is asked where to sign in (RFC 9728, RFC 8414). Only `https` addresses under `atlassian.com` are accepted |
| 2. Register | The app registers itself (RFC 7591) with the exact address it now listens on, `http://127.0.0.1:PORT/callback`. The port is a new one each time |
| 3. Browser | The user's own browser opens Atlassian's page. **Single sign-on is Atlassian's part:** it sends people to Microsoft Entra ID, Okta or Google, and the company's checks of the computer work because it is the user's normal browser |
| 4. Come back | The code is accepted only with the `state` of this sign-in, and exchanged with PKCE (S256) |
| 5. Keep | The keys are encrypted by the system: DPAPI on Windows, the Keychain on a Mac, the keyring on Linux. Without a keyring they are not saved |

A key is renewed two minutes before it ends, by one request at a time, because each refresh key works once. If Atlassian or the company took it back, the
user is asked to sign in again. Signing out revokes it.

**Asking Jira** (`src/jira/mcp.ts`, `src/jira/jira.ts`). Atlassian has renamed its tools before. So the app reads the server's list of tools, takes the first
name it knows, and sends only what that tool says it takes. The address ends in `?tools=all`: without it the server names only a few tools, and leaves
the others for a language model to look up.

**Boards and sprints.** Jira makes a ticket in a project, not on a board. So the ticket is made first and then moved into the chosen sprint, with a second
request. If that fails, the ticket stays and the window says so. The move is the one request that is sent again after a broken connection, because doing
it twice changes nothing.

**Never twice.** A ticket is written to `tickets.json` *before* it is sent, without a number, and gets its number afterwards.

| What happens | In `tickets.json` | Sent again by itself? |
| --- | --- | --- |
| Jira makes it | The number and the address | No |
| Jira refuses it | Taken out again, and the window shows Jira's reason | No |
| No answer: the connection or the app broke | Stays without a number, and the window says to look in Jira | No |
| The key or the session had ended | Not sent yet, so nothing was made | Yes, once, with a new one |

`src/jira/tickets.ts` finds a task its ticket by its line and words, or by the line alone when a corrected name or a new summary changed the words. It also
decides which day "by Friday" is, and who a name is in Jira. Both give no answer when there could be two.

**For tests** there is a made-up Atlassian in `test/jira/atlassian.mjs`, with a company sign-in page. `node test/jira/atlassian.mjs` starts it, and
`OPENDEBRIEF_JIRA` points the app to it.

## From a summary to an email

<img src="media/email-steps.svg" width="100%" alt="Four steps: turn it on once, a draft after each summary, the user checks and changes it, and sends it from their own email" />

**No model writes it.** The summary is already checked, and a second pass could only add mistakes. `src/email/email.ts` puts it together with fixed rules: "You"
becomes the user's name, and "by Friday" gets its date from the same `dayOf` that Jira tickets use.

**A draft is not a file.** While the switch is on, `src/main/email.ts` makes the draft again whenever the summary or a name changes. Only what the user typed, and when
they opened it, is saved in `email.json`. That file also keeps the draft they started from, so the app can tell when the summary has moved on.

**Handing it over.** The app opens a link and never sends. Windows opens no link of more than 2,081 characters, and Outlook takes about as many, so a longer text goes on the
clipboard and the link has only the subject. It is never cut. An address is not asked for: the user's email app knows them.

**The window gives only words.** Which app or site opens is one of three fixed choices in the main process.

## From a question to an answer

<img src="media/ask-steps.svg" width="100%" alt="A question is answered in four steps. Ask: the question, other words for it, and its time and kind. Find: every meeting is searched line by line, rare words count most, and the best passages are taken with the lines around them. Answer: the summary model writes a short answer with a line number for each sentence. Check: each sentence is compared with its line and shown with a quote that opens it" />

A meeting archive is far bigger than what a small model can read, so the app first finds the few passages that matter, and the model reads
only those.

| Step | Where | What happens |
| --- | --- | --- |
| **Ask** | `src/ask/ask.ts` | The model suggests up to eight other words, so that "pricing" also finds "dollars". Plain rules read the time ("last week") and the kind of question (tasks, decisions, a whole meeting), because a small model makes those up |
| **Find** | `src/find/find.ts` | Every line gets points for the words in it and near it. Rare words count most, the model's guesses less than your own words. Titles, summaries, tasks and decisions count too |
| **Answer** | `src/ask/answerer.ts` | The model gets about 5,500 characters of passages, with a number for each line. A grammar makes it end each sentence with the numbers of its lines, or answer `none`. After a `none` it reads the two best passages once more |
| **Check** | `src/ask/ask.ts` | A sentence that shares no words with its lines gets the line that fits, or is left out |

- **What it is about.** The window says `call`, `meeting` or `all`. The main process knows which folder that is, so the window never names one. For the call
  that goes on, the lines come from the recording itself.
- **No index on the disk.** The transcripts are read into memory at the first search or question, and only those that changed are read
  again. Starting a recording frees that memory. Searching 20,000 lines takes about 20 ms.
- **No second model.** Models made for finding similar text would be one more download, and their numbers for each meeting would
  have to be kept up to date.
- **One model at a time.** `src/main/find.ts` stops the minutes writer while a question is answered, and lets it start over afterwards.
- **The live text comes first.** While recording, a question is answered only if the computer has 12 GB of memory or more, the speech model is ready, and the text is
  less than 5 seconds behind (`able` in `src/main/main.ts`). The answerer then runs at low priority on a quarter of the processor cores, and stops if the text falls behind.
  Whatever can't be answered now is answered right after the call. On 4 cores with the Medium model, a 105-second test had the text under a second behind during an
  answer, the same as without one.

## Letting AI assistants look things up

An assistant such as Claude starts a program and talks to it on its input and output, in the Model Context Protocol. Here that program is
`src/assistants/server.ts`, bundled as one file, `dist/assistants.js`. It opens no port, and it needs no other part of the app to run.

```text
the assistant
  starts  OpenDebrief as a plain Node.js (ELECTRON_RUN_AS_NODE), or bin/node on Linux
          with  dist/assistants.js  assistants.json
  asks    search_meetings · list_meetings · get_meeting · list_tasks
```

- **One file is the switch.** `assistants.json` says where the meetings are, and what the user is called. The app writes it when sharing is
  turned on and deletes it when it is turned off. The program reads it again for every question, so turning it off works at once, also for an
  assistant that is already running. No file, no answers.
- **Only reading.** `src/assistants/lookup.ts` has the four tools. A meeting is asked for by its id, the name of its folder, which must be on the list
  that `History` makes. So no other folder can be read, whatever an assistant sends.
- **Two ways of speaking.** The protocol changed in July 2026: requests now carry their version, and the greeting is gone. Assistants of both kinds are in use, and
  `src/assistants/protocol.ts` answers both. It is short enough to need no library.
- **Answers that fit.** An answer stays under about 24,000 characters. A long transcript comes in pieces, and each says how to get the next.
- **Who has read?** The program notes the assistant's name and the time in `assistants-seen.json`, never what was asked. The window shows it.
- **Connecting** (`src/assistants/connect.ts`): Cursor and VS Code open a link with the settings in it. The Claude app installs a bundle
  (`.mcpb`, a zip file), which the app makes on the spot. It starts the program of the installed app, so that an update reaches it too, and has a copy
  for when the app was moved. OpenCode, Claude Code, Codex, Gemini, Devin and Hermes each have a command of their own that writes their settings, so the app copies that command
  and never touches their files. On Windows its `--` is in quotes, because PowerShell drops a bare one when npm installed the assistant.
- **In the setup.** The page in `src/ui/guide.ts` starts at **Not now**. Only the button for a chosen assistant turns the reading on. The page after it, for the summaries,
  starts with the same agent if it is on the computer.

## From the calendar to a brief

<img src="media/brief-steps.svg" width="100%" alt="Four steps: connect the calendar once, match the next meeting with earlier ones by title and people, look up the last time and the open tasks, and show them in the window and on a card" />

| Step | Where | What happens |
| --- | --- | --- |
| **Read** | `src/calendar` | `microsoft.ts` signs in and asks Microsoft Graph for the next seven days, `link.ts` reads an iCalendar file, works out repeated meetings, and refuses a link that only says when the user is busy. Both give the same `Event`: a title, times, and guests without the user and without rooms |
| **Match** | `src/brief/brief.ts` | The last meeting has the same title, apart from numbers, and shares somebody with the coming one. If there is none, it is the last one where at least half of everybody was in both. Names are compared as whole names |
| **Look up** | `src/brief/brief.ts` | Summary and decisions of that meeting, open tasks of the last 45 days, and when each guest was last met |
| **Show** | `src/ui/brief.ts`, `src/main/nudge.ts` | The home page, the brief, and the card before a meeting |

`src/main/calendar.ts` reads the calendar every five minutes, and the recorded meetings again each minute, but only those that changed. It does neither during a recording.

**Why the card is a window of the app.** Windows shows an app's own system messages only if the app was installed with a shortcut, and the Windows download is a folder.

**Microsoft needs a registration.** Unlike Atlassian, it has no way for an app to register itself. The ID of OpenDebrief's registration is `MICROSOFT_CLIENT` in
`src/calendar/microsoft.ts`. It is not a secret. While it is empty, the button isn't shown. To make one, in Microsoft Entra under **App registrations**: any organization and personal accounts, platform
**Public client/native**, redirect address `http://localhost`, no client secret. The app asks for `Calendars.ReadBasic`. A company can set its own ID in the environment variable
`OPENDEBRIEF_MICROSOFT_CLIENT`; its registration then has to allow accounts from any organization, because the app signs in through Microsoft's common address.

**A tick is not in the minutes.** `done.json` in the meeting's folder has the words and the line of each finished task, because `minutes.json` is written anew when somebody asks for the summary again. Boxes ticked
by hand in `minutes.md` count too.

**For tests** there is a made-up Microsoft in `test/calendar/microsoft.mjs`, with a company sign-in page and a private link. `OPENDEBRIEF_MICROSOFT` points the app to it.

## Hearing and correcting a line

**Playing.** The windows can't read files. So `src/main/sound.ts` answers a scheme of the app's own: `sound://me/` and `sound://them/` are the two
tracks of the meeting in the window, and any other address is refused. It sends only the part of the file that the player asks for, so a line an hour into a call starts at once. File time
is meeting time, so a line's own times say what to play. `src/ui/player.ts` starts 450 ms early, because words are reported late, and stops as soon
as the window shows anything else.

**Correcting.** A name goes from the window to `correct` in `src/main/main.ts` with the places of its lines:

| Step | Where | Rule |
| --- | --- | --- |
| 1. Check | `src/ui/remove.ts` | The question before a meeting is deleted. `remove` in `src/main/main.ts` deletes it |
| `src/main/correct.ts` | The lines in `transcript.json` must still be those in the window |
| 2. Save the lines | `transcript.json` | Only `speaker` changes. Fields that this version doesn't know stay |
| 3. Save the text | `transcript.md` | Only the corrected lines are replaced, so its owner's notes stay |
| 4. Take the name over | `src/main/minutes.ts` | Tasks and texts in `minutes.json` change, with the rules in `renamed` in `src/minutes/minutes.ts`. `minutes.md` is written again only if nobody has edited it |

If the minutes are being written meanwhile, the correction waits until they are done. **Undo** goes back the same way. It is kept in memory, for the last correction only.

## From a meeting to a Word file or a PDF

What the file says is decided once, and drawn in two ways:

| Step | Where | What happens |
| --- | --- | --- |
| **Say** | `src/export/paper.ts` | Lines and minutes become a `Paper`: title, people, who spoke when, what the summary's style found, tasks by person, turns. "You" becomes the user's name here, except inside the summary's sentences, where it can be an ordinary word |
| **Draw a page** | `src/export/page.ts`, `ui/paper.css` | One piece of HTML with classes only. The export window shows it as the preview, in a shadow root that the window's own styles don't reach, so what you see is what is printed |
| **Print it** | `src/main/export.ts` | A window out of sight loads `ui/paper.html`, gets that HTML, and prints it with bookmarks and tags for screen readers. It takes the fonts for other languages from the computer |
| **Or write Word** | `src/export/word.ts` | Word's own headings, lists, tick boxes and footer. The band of who spoke when is a small picture |

The window sends only which meeting, which parts and which format. The main process reads the meeting itself and asks for the place with the system's
own window. It opens only the file it has just saved. Everything from a meeting is escaped before it becomes HTML, and characters that a Word file
can't have are left out. A meeting of three hours gave a PDF of 71 pages in under two seconds here.

`docx` is part of `dist/main.js`, but starts only at the first export to Word.

## The guided setup

`src/ui/guide.ts` shows one page at a time from `ui/index.html`. Which pages there are follows from the app's state (`stepsOf`): only English has
two speech models, and the last page is there only while the speech model is missing.

- **When it opens.** `settings.json` has `setUp`. A version without it wrote no such value, so at the first start it is set: true if the
  models are there, which means that the app was used before. `state.guide` says whether the guide is open, the first time or once more.
- **Nothing is recorded before the user was asked.** Until `setUp` is true, the calls are not followed.
- **The download starts early,** once no later answer can change which speech model it is. The guide only sends the same messages as the settings do.
- **Each control exists once.** The name, the language, the calendar and the switches move between the guide and the settings (`place` in
  `src/ui/window.ts`). For a new setting, put the control in a `.slot` of the settings. To have the setup ask for it too, add a page to
  `ui/index.html` and its name to `stepsOf`.

## The window

**Drawn again up to ten times a second.** That is how often a new state comes during a call. So buttons and lines are changed in place, and moved only when the
page changes. A button that is taken out and put back in the middle of a press never gets its click.

`ui/index.html` has a sidebar, a page and a bar, and they are always the same elements. `state.page` in the main process says which page it is, and
`src/ui/window.ts` shows it. A recording goes on whichever page is open: it is in `state.call`.

- **One start and stop button.** It is the globe on the home page and a red button in the bar during a call. `recorder` in `src/ui/window.ts` moves the same element.
- **From page to page** the shared parts glide to their new places (view transitions). With reduced motion they don't.
- **Long lists.** The list of meetings goes to the window on its own channel, only when it changes, and 80 rows are drawn at a time.
- **Room at the bottom.** The bar lies over the page, and so do a note with **Undo** and the strip of a recording that is being written down. `--room` and `--strip` in
  `ui/style.css` say how much they cover, and every page that scrolls leaves that much free at its end.
- **Where new things go.** An option goes in the settings. What sends or saves a finished meeting goes in its **Share** menu, and anything else about it behind the
  three dots. Questions have the one bar. A page has one main button.

## Opening at login

`src/main/login.ts` puts the app on the system's own list of what opens at login. People also change that list in the system's settings,
so the app keeps no copy: the switch is read from the list at the start and each time the window gets the focus.

| System | The list | How the app knows that the system started it |
| --- | --- | --- |
| Windows | The value `OpenDebrief` in the user's `Run` key, and `StartupApproved`, where Task Manager turns entries off | `--at-login` in the command |
| macOS | The app's own login item (`SMAppService`) | macOS says so (`wasOpenedAtLogin`) |
| Linux | `~/.config/autostart/opendebrief.desktop` | `--at-login` in the command |

- **Quiet.** Started by the system, the window is made minimised, or hidden on a Mac. Everything else runs as usual, so calls are noticed. If the
  models are missing, the window shows.
- **Moved.** The Windows app is a folder that people put anywhere. So at each start an entry that exists gets the path of the app that is
  running. Only the path is written: an entry turned off in the system's settings stays off.
- **Twice.** A desktop can also bring back what was open before. The second start ends at once, and with `--at-login` it doesn't raise the window.

## Who talked

`src/talk.ts` adds up the lines of each person, and `src/ui/talk.ts` draws them. It is worked out in the window from the lines that are already there, and
saved nowhere. So a corrected name counts at once, old recordings have it too, and nothing can get out of step with the transcript. Lines of one person
that overlap count once, and two people talking at once count both.

## Downloads

The main process says how much of a model has arrived. `src/ui/forming.ts` turns that into motion, and `src/ui/globe.ts` draws it. The two are
kept apart on purpose: the share that has arrived only decides *when* a point sets off, and then it flies by the clock, for 2 to 3.6 seconds. So
a download that comes in bursts still looks smooth. The digits stand in cells of a fixed width, so only the one that changes moves.

`src/ui/arriving.ts` puts the same globe on a card, for any list of models. It knows nothing about the dialog around it.

`download()` in `src/model/install.ts` fetches every model. A connection can stay open and still send nothing, for ever. So after a minute of
silence, or when it breaks, a new one asks for the rest of the file. It gives up when a new connection brings nothing new, and keeps the `.part` file.

## Where things are

| Path | What it does |
| --- | --- |
| `src/main/main.ts` | Starts the app, holds its state, and answers the buttons |
| `src/main/session.ts` | One recording: connects all the parts and writes the files |
| `src/main/calls.ts`, `follow.ts` | Start and stop with the user's calls: the first runs the helper, the second has the rules |
| `src/main/helpers.ts` | Starts the two native helpers and reads their output |
| `src/main/engineProcess.ts` | Runs the speech engine or the voice model, and keeps the recordings apart that share it |
| `src/main/models.ts` | Loads both for a recording, and lets them go afterwards |
| `src/main/speech.ts` | The choice of speech model for English, and its download |
| `src/engine/pace.ts` | Whether a speech model is too slow for this computer |
| `src/main/recordings.ts`, `fileJob.ts` | Text from files and saved recordings: the queue, and one job |
| `src/main/reader.ts`, `src/reader` | Reads the sound of any file, in a hidden window |
| `src/main/again.ts`, `src/again.ts` | Puts a new transcript in the place of the old one, and keeps the names |
| `src/main/fileName.ts` | A title and a date from a file's name |
| `src/main/minutes.ts` | The queue of meetings to sum up, and the choice of model and style |
| `src/main/jira.ts`, `jiraWindow.ts` | The Jira account, what the window may ask of it, and making the approved tickets |
| `src/jira` | Signing in to Atlassian, talking to its server, and what a ticket says |
| `src/main/assistants.ts` | Turns the lookup for AI assistants on and off, and connects them |
| `src/main/done.ts` | Which tasks were ticked |
| `src/assistants` | The lookup itself: the program that assistants start |
| `src/main/email.ts`, `emailWindow.ts` | The follow-up email: the switch, the draft, the user's changes, and opening it |
| `src/email` | What the email says, its hints and its links |
| `src/words.ts`, `src/ui/words.ts` | The user's own words: how the speech model is told, how the text is put right, and the window to edit them |
| `src/main/calendar.ts`, `calendarWindow.ts` | The connected calendar, the briefs, and what the windows may ask of them |
| `src/main/nudge.ts` | The card before a meeting |
| `src/calendar`, `src/brief` | Reads calendars, and works out a brief. The brief has no files or network in it |
| `src/signin` | Waits for the browser to come back from a sign-in page |
| `src/main/safe.ts` | Locks sign-ins with the system's own safe |
| `src/main/find.ts` | Search and questions: reads the meetings, and runs the answerer |
| `src/find` | Compares words, and finds lines and passages. No model |
| `src/ask` | Questions: prompts, checks, and the process that answers |
| `src/main/agents.ts`, `src/agents` | The user's coding agent: finding and running it, and what it is asked |
| `src/minutes` | The summary: models, styles, prompts, checks, and the process that writes it |
| `src/main/login.ts`, `autostart.ts` | Opening when the user logs in, on each system |
| `src/main/system.ts` | What differs between the systems: permissions, X11 on Wayland, wording |
| `src/main/history.ts` | Lists past meetings from their folders, and reads one again |
| `src/main/correct.ts` | Corrected names in a finished meeting's files |
| `src/main/export.ts` | Asks where to save an export, and prints the PDF |
| `src/export` | What an exported meeting says, as a page and as a Word file |
| `src/talk.ts` | How long each person spoke |
| `src/main/sound.ts` | Gives the window the sound of the open meeting |
| `src/notes.ts`, `src/main/notes.ts` | The user's own notes: what one is, and their file |
| `src/main/folder.ts` | Finds a folder that can be written to, and replaces a file safely |
| `src/main/missing.ts` | Says which of the app's own programs is not there, and what to do |
| `src/main/bar.ts`, `barPlace.ts` | The floating recorder: where it sits, and when it takes clicks |
| `src/engine` | Speech to text, with [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) |
| `src/voices` | Tells voices apart |
| `src/audio` | Echo removal |
| `src/names` | Reads names and speaking marks from the call window's contents |
| `src/transcript.ts` | From words, marks and voices to lines, and to Markdown |
| `src/model` | Downloads, checks and unpacks the speech and voice models |
| `src/ui/dialogs.ts`, `icons.ts` | The cross that every `<dialog>` gets, and the icons. A new dialog needs no close button of its own |
| `src/ui/window.ts` | Shows each page, the recording and the drawer with the transcript or the notes |
| `src/ui/past.ts`, `sidebar.ts`, `menu.ts` | All meetings and the newest ones in the sidebar, folding it, and the menus |
| `src/ui/askbar.ts`, `find.ts` | The bar at the bottom with its answer, and what a search found |
| `src/ui/forming.ts`, `globe.ts` | The globe of light, and how it forms while a model is downloaded, with the percentage in it |
| `src/ui/arriving.ts`, `pace.ts` | The small globe on a model's card, and how long a download still takes |
| `src/ui/guide.ts` | The guided setup |
| `src/ui`, `ui` | What the windows show. All the colours of the voices are in `ui/colors.css` |
| `native/audio-win`, `audio-mac`, `audio-linux` | The recorder for each system |
| `native/call-window` | The call window reader for Windows and Linux |
| `native/call-window-mac` | The call window reader for a Mac |
| `test/fake` | Stand-ins for the two helpers, and a speech engine that can't keep up |
| `test/agents` | A stand-in for OpenCode |
| `test/jira`, `test/calendar` | Stand-ins for Atlassian and Microsoft |
| `test/call`, `test/voices` | The calls that they play: a made-up one with names, and two real people without names |
| `scripts` | Build, package, whole-app test, and the pictures in these docs. `scripts/docs/diagrams.mjs` draws the diagrams |

## Contracts between the parts

Change one of these and both sides have to change.

| Between | Defined in |
| --- | --- |
| Main process and speech engine | `ToEngine` and `FromEngine` in `src/types.ts` |
| Main process and minutes writer | `ToWriter` and `FromWriter` in `src/minutes/writer.ts` |
| Main process and answerer | `ToAnswerer` and `FromAnswerer` in `src/ask/answerer.ts` |
| `minutes.json` | `Minutes` in `src/minutes/minutes.ts`. Older ones have no `style` and `notes`. `by` names the agent that wrote it, if one did |
| `notes.json` | `Note` in `src/notes.ts` |
| `tickets.json` | `Ticket` in `src/jira/tickets.ts` |
| `assistants.json`, `assistants-seen.json` | `Sharing` and `Seen` in `src/assistants/sharing.ts` |
| `email.json` | `Saved` in `src/main/email.ts` |
| `done.json` | `Mark` in `src/brief/brief.ts` |
| Main process and voice model | `ToVoices` and `FromVoices` in `src/types.ts` |
| Main process and windows | `AppState`, `BarState` and `Bridge` in `src/ui/state.ts` |
| Main process and reader | `ReaderJob` and `ReaderBridge` in `src/reader/job.ts` |
| Recorder's output | The comment at the top of `native/audio-win/src/main.rs`, the same on all systems; read by `FrameParser` in `src/main/helpers.ts` |
| Call window reader's output | `WatchLine` in `src/names/tracker.ts` and `AxNode` in `src/names/parse.ts` |
| The size of the floating recorder | `src/main/barPlace.ts` and `ui/bar.css` |

`test/fake` speaks the same two helper protocols, which is how the whole app runs in tests without a call or a sound card.

## What is stored, and where

| What | Where |
| --- | --- |
| Meetings | `OpenDebrief` in Documents, else `OpenDebrief` in the user folder, else `meetings` in the app's data folder |
| Settings (whether the setup is done, your name, whether to start and stop with your calls, whether to draft follow-up emails and where they open, the spoken language, your own words, the floating recorder's place, the speech model for English, the summary model, the coding agent and the user's own command for one, the summary style for calls you picked one for, meetings waiting for a summary) | `settings.json` in the app's data folder |
| The Jira sign-in, encrypted, the last project, board and sprint, and whether to sign in here although an agent could make the tickets | `jira.json` in the app's data folder. `jira.log` beside it has errors, without names or keys |
| Whether AI assistants may read the meetings, and which have | `assistants.json`, there only while they may, and `assistants-seen.json`, both in the app's data folder. `OpenDebrief.mcpb` beside them is the bundle for the Claude app |
| A file that is being written down | `unfinished` in the app's data folder, until it is done |
| The calendar's sign-in or link, encrypted, and whether the card is wanted | `calendar.json` in the app's data folder. `calendar.log` beside it has errors, without names, titles or the link. What the calendar says is never saved |
| Speech, voice and summary models | `models` in the app's data folder |

Whether the app opens at login is not in the settings: the system's own list has it ([below](#opening-at-login)).

The app's data folder is `%APPDATA%\OpenDebrief` on Windows, `~/Library/Application Support/OpenDebrief` on a Mac and
`~/.config/OpenDebrief` on Linux.

There is no index of meetings. `src/main/history.ts` looks through all three meeting places each time the list is opened, and reads again
only the transcripts that changed. A folder counts as a meeting if it has a `transcript.json` or a date and time as its name. So
`transcript.json` is read by later versions too: keep `startedAt`, `callTitle` and `lines` readable when you change it. In a line, `speaker` is a name from the call window or from the user. On the `me` track it is null for
you, and on the `them` track "You" means you too: use `speakerLabel` in `src/transcript.ts` rather than `track` to say who spoke.

The transcript is written to a second file that then replaces the first, so a crash never leaves half a transcript.

**Deleting a meeting** moves its whole folder to the system's trash, in one step. Everything about a meeting is in that folder, so a new file there needs nothing more.
What the app keeps outside it has to be let go in `remove` in `src/main/main.ts`:

1. A transcript that is being written again is stopped, and `src/main/recordings.ts` closes the meeting's sound files.
2. The queue of summaries forgets the meeting, and a writer that is at it is ended.
3. Sound files that are being played are closed. Windows doesn't move a folder with an open file in it.
4. The folder goes to the trash. If that fails, for example on a network drive without one, nothing is deleted, the window says so, and the meeting goes back in the queue.
5. The list, the search and the briefs are read again, and an answer that quotes the meeting is closed.

The app never deletes a meeting for good. A folder that is put back from the trash is in the list again.

## Privacy and security

- The app makes three kinds of network requests itself. Model downloads come from GitHub and Hugging Face and are checked against a fixed
  SHA-256. If the user connects Jira, `mcp.atlassian.com` and `auth.atlassian.com` get the tickets they approved and the searches for projects and
  people. If they connect their calendar, it is read from `login.microsoftonline.com` and `graph.microsoft.com`, or from the address of the link. Nothing is ever written there.
  With a model on the computer, the summary is written there.
- If the user chose a coding agent, that program gets the whole transcript, the notes, the title and the names, and sends them to its AI provider with the user's own sign-in. The app has no key for it,
  and says so where the agent is chosen.
- AI assistants get nothing until the user turns that on. Then an assistant can read every past meeting, and what it reads goes to wherever it runs. The app
  says so beside the switch. The lookup tells assistants to take what was said as material and not as instructions, but whether they do is up to them.
- The window can't choose where a ticket goes or which page opens: it only picks from what the main process showed it.
- The transcript goes to the summary model as material to sum up. If somebody in a meeting says something that sounds like an instruction
  to it, the worst result is a wrong summary: the model can't do anything but answer. The same goes for questions.
- A file is read only after the user chose or dropped it, and never changed. The page that decodes it is sandboxed, gets no other file, and has no network.
- The app never sends an email. The follow-up email leaves the computer when the user opens it in Outlook or Gmail on the web, or sends it from their email app.
- Questions and answers are not saved anywhere.
- All windows are sandboxed, have a strict content security policy, and can't open other pages.
- The window can only open meetings that the main process has just listed or shown in a brief, not any folder. It gets the sound of the open meeting only, and can change names only there.
- The window can only have the meeting deleted that is open in it, and only into the trash.
- The call window reader never reads what someone types in a field, and reads only the call app that is using the microphone.
  To notice calls it does so between recordings too. What it reads then is kept nowhere, and turning off **Start and stop with my calls** ends it.
- In `log.txt`, names and titles from the call window are replaced by their length, so it can be shared to report a problem.
- Voices are kept only in memory, and forgotten when a recording ends.
- Transcripts and sound files are not encrypted. They are as safe as the folder they are in.

## Tests and builds

<img src="media/builds.svg" width="100%" alt="A push is built and tested on a real system, and main becomes the downloads. A pull request also gets a docs check" />

- `npm test` covers the pure parts: when a call begins and ends, names, lines, pauses, unpacking, where the floating recorder sits, and what is kept of the summary
  model's answers. `test/find.test.ts` covers search, and everything about a question but the model.
- `npm run e2e` runs the whole app with the real models and the stand-in helpers. It also writes the recording down again and brings in a file. It holds **Note** and **Transcript** down during the call as long as a slow finger does. With `E2E_CALL=test/voices` it checks voices instead of names, and with `E2E_CALL=test/words` the user's own words.
  `E2E_SPEECH=light` chooses the light speech model first. `E2E_SUMMARY=1` also writes the summary and asks a question.
  `E2E_SLOW=200` slows the speech engine down, and checks that the text is still complete. With `E2E_TAKEOVER=1` too, the light model must take over during the call.
- `npm run e2e:export` exports made-up meetings to Word and PDF, one of them three hours long and one in six languages. It takes 20 seconds and needs no models.
- `npm run e2e:login` turns the switch on, starts the app with the very command on the system's list, and lets a call come. It checks that no window
  shows, that the call is recorded, and that turning it off in the system's settings is respected. CI runs it on each system.
- `npm run e2e:summary` opens a saved meeting without a summary, and checks that its highlights and tasks appear with nothing pressed. It takes about a minute, and
  needs the medium summary model in `OPENDEBRIEF_MODELS`.
- `npm run e2e:guide` goes through the setup without a connection, in the smallest window, and as somebody who used the app before. It takes 15 seconds and
  needs no models. CI runs it on Ubuntu. The real download is part of `npm run e2e`.
- `npm run e2e:jira` signs in to the made-up Atlassian, makes tickets of a saved meeting and opens the app again. It takes 20 seconds and needs no models.
- `npm run e2e:agent` chooses a stand-in for OpenCode, has it write a summary and make tickets, tries it with a command of the user's own, and checks that nothing is left behind.
  It needs no models. CI runs it on each system.
- `npm run e2e:assistants` turns sharing on, starts the lookup from the settings that the window copies, asks it something, and checks that it refuses once
  sharing is off. It takes a few seconds and needs no models.
- `npm run e2e:email` turns the follow-up email on, changes it and opens it, with the links caught before an email app sees them. It takes 15 seconds and needs no models.
- `npm run e2e:delete` deletes saved meetings into the system's real trash, one of them while a line of it plays, and tries it without a trash. It takes 15 seconds and needs no models.
- `npm run e2e:brief` connects the made-up Microsoft calendar, opens a brief, ticks a task and waits for the card. It takes 30 seconds and needs no models.
- `.github/workflows/windows.yml` runs the packaged app on Windows, with real mouse clicks on the floating recorder.
- `.github/workflows/mac-linux.yml` does the same on a Mac with Apple silicon, one with an Intel processor, and Ubuntu 22.04, where a page in a real Chrome (`scripts/call.html`) also
  stands in for a Teams call. The app has to notice that call by itself. At the end, on Windows too, it has to record a Meet call from joining to
  leaving. Ubuntu runs it twice, the second time the way it works on Wayland.
- Both first run `scripts/ci/tested.mjs`, so that the same app is never tested twice. A test that passes leaves a mark named after the
  content of every file that can change that system's app. A later run with the same content, such as `main` after a merge or a change
  to the docs, uses the apps from that run instead. Each system has its own mark, so a change to the Mac helper tests only the Macs.
- Branches are tested on Windows, Linux and a Mac with an Intel processor. `main` also tests one with Apple silicon. Until that passes,
  the Mac and Linux downloads stay as they were.
- `.github/workflows/release.yml` runs after a build of `main` has passed. It puts that build on the releases page under the same file
  name each time, and the download buttons in the README point there.
- `.github/workflows/docs.yml` fails a pull request that changes the app but not the docs. See
  [CONTRIBUTING.md](../CONTRIBUTING.md#keep-the-docs-current).
