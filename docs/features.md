# Features

Everything OpenDebrief does today. For how it is built, see [architecture.md](architecture.md).

| Feature | In short |
| --- | --- |
| [Past meetings](#past-meetings) | Every recording with its title, date and time, and its transcript |
| [Floating recorder](#floating-recorder) | Dots at the bottom of the screen while you record |
| [Live view](#live-view) | A window that moves with the voices, with the text below |
| [Speaker names](#speaker-names) | Names read from the call window, never guessed |
| [Live transcript](#live-transcript) | Text a second or two after someone speaks |
| [Two sound tracks and echo removal](#two-sound-tracks-and-echo-removal) | You and the call are kept apart, with or without headphones |
| [Speech model on your computer](#speech-model-on-your-computer) | One download, then no network |
| [A folder for each meeting](#a-folder-for-each-meeting) | Transcript, sound and log, saved as you go |
| [Keeps going when something breaks](#keeps-going-when-something-breaks) | Crashes, unplugged microphones and slow computers |

The pictures show the real app and speech model on a made-up Teams call with computer voices. The text is what the model wrote,
mistakes included.

## Past meetings

**Shipped December 24, 2026 · Updated December 24, 2026**

<img src="media/history.gif" width="760" alt="A list of past meetings, grouped by day. One is opened and shows its transcript with a time on each line" />

**Past meetings**, in the main window, lists everything you have recorded, newest first and grouped by day.

- **Each row** shows the meeting's title, when the recording started, how long it is up to the last word, and who was heard. Without a
  title it shows how the talk began.
- **Open one** to read its transcript. The time beside each name counts from the start of the recording. **Open folder** takes you to its
  files, with the sound.
- **Older recordings are there too.** The list is read from the meetings' folders, so it also has those from before this feature. Delete
  or move a folder, and the meeting leaves the list. Rename it, and it stays.
- **Recordings that broke off** are listed as well, so that you can find their sound.

**The title is the scheduled one**, read from the call window while you record, so no calendar sign-in is needed. It also heads the
transcript and is saved in it.

| Call app | When there is a title |
| --- | --- |
| Microsoft Teams | Scheduled meetings. A call with one person is titled with their name, so it goes by its date and time |
| Google Meet | Calls from a calendar event, or that were given a name. Otherwise the tab shows only a code like `abc-defg-hij` |
| Zoom | Only when Zoom shows the title in its window. Often it shows just "Zoom Meeting" |

Recordings made before titles were added don't get one. The folder on your computer keeps its date and time as its name.

The list isn't available while a meeting is being recorded.

**Limits today:** titles have been tested on made-up call windows, not yet on real calls. There is no search, and the sound can't be played in the app. Meetings that you move out of OpenDebrief's folders
aren't found.

*The first meeting in this GIF was recorded in the app. The earlier ones are made up.*

## Floating recorder

**Shipped December 24, 2026**

<img src="media/floating.gif" width="760" alt="Dots at the bottom of the screen move with the voices, and open into a small bar with a Stop button" />

While a meeting is recorded, seven dots sit at the bottom middle of the screen, above every app. They grow into bars with the voice and
take its colours: teal to blue for you, blue to violet for the call.

- **Open it:** rest the pointer on the dots for a third of a second. You get **Stop**, the time, a button that brings up the main
  window, and a close button.
- **It stays out of the way:** it never takes the keyboard, and quick clicks go through it to the app below.
- **Close it:** closing only hides it, and the recording goes on. **Show floating recorder** in the main window brings it back.
- **Move it:** open it and drag it anywhere. Its place is remembered. Dropped near the bottom middle, it goes back there.
- **It says how it ended:** "Finishing the transcript", then "Transcript saved". If the recording stops by itself, it says so and stays
  until you close it.

If you share your whole screen, others see it too.

*The recorder in this GIF is real. The screen behind it is drawn.*

## Live view

**Shipped December 24, 2026**

<img src="media/live.gif" width="760" alt="A small coloured wave swells as people talk, and the transcript appears below" />

The main window changes with the meeting:

1. **Before:** a large **Start listening** button, and a field for your name.
2. **During:** the time, the call app, how many people are in the call and who is talking. Beside the time, a small
   wave swells in teal with your voice and in violet with the call's sound, so you can see at once that both are heard.
3. **After:** the whole transcript, where it is saved, **Open folder** and [**Past meetings**](#past-meetings).

<img src="media/home.png" width="500" alt="The window before a meeting: Ready for your next call, and a Start listening button" />

If your system is set to reduce motion, the wave stops flowing and only grows and shrinks with the voices.

## Speaker names

**Shipped December 24, 2026**

<img src="media/names.gif" width="760" alt="Finished lines get the names Priya Shah and Tom Berg" />

Your lines say "You", because your microphone is a track of its own. For everyone else, OpenDebrief reads the call window through
Windows' accessibility features, the same ones a screen reader uses, and sees whom the call app marks as talking.

- **Never a guess:** a line gets a name only when one person was marked for most of it, or when the call has just one other person.
  Otherwise it says "Other side".
- **Two people without a pause:** the line is cut where the speaker changes.
- **While a line is being spoken** it says "Other side". The name comes when the line ends.
- **Only your call is read:** the app looks only at the call app that is using the microphone.

For names to work:

- Type your name as Teams or Zoom shows it.
- Keep the call window open, not minimised. For Google Meet, keep its tab in front.

| Call app | Where |
| --- | --- |
| Microsoft Teams | The desktop app, or Chrome, Edge, Brave or Firefox |
| Zoom | The desktop app |
| Google Meet | Chrome, Edge, Brave or Firefox |

**Limits today:** this has been tested automatically only on a made-up Teams window, not yet confirmed on real calls. Voices are not
told apart by how they sound, so when the window shows no names, everyone else is "Other side". If names are missing, `log.txt` in the
meeting's folder shows why.

## Live transcript

**Shipped December 24, 2026**

<img src="media/names.png" width="760" alt="A transcript with a name and a time on each line" />

Text appears a second or two after someone speaks. Grey text is still being heard and can change; white text is final. Each line shows
who spoke and when. The language is detected by the model.

A line ends after a pause of about a second. Someone who never pauses still gets a new line at the end of a sentence after 12 seconds,
or after 25 seconds at the latest.

If the computer can't keep up, the window says how many seconds behind it is. Nothing is lost: the rest is written after you press
**Stop**.

## Two sound tracks and echo removal

**Shipped December 24, 2026**

```mermaid
flowchart LR
  mic([Microphone]) --> aec[Echo removal] --> you[Lines that say You]
  speakers([Computer's sound]) --> others[Lines from the call]
  speakers -. what to take out .-> aec
```

The microphone and the computer's sound are recorded apart, so your words never mix with the call's.

Without headphones, your microphone also hears the call from your speakers. OpenDebrief takes that sound out before it writes your words.
If some still gets through, a line of yours that repeats what the call just said is dropped. Headphones still give the best result.

The computer's sound means all of it: music or a video that you play during the call ends up in the transcript too.

## Speech model on your computer

**Shipped December 24, 2026**

<img src="media/setup.gif" width="760" alt="The speech model is downloaded once, and then the app is ready" />

The first time, press **Download speech model**. It is 475 MB, and it needs about two minutes to unpack. This is the only time that
OpenDebrief uses the network, and it goes only to GitHub, where the model's publisher keeps it.

- If the download breaks off, press the button again and it carries on from there.
- The file is checked before it is used. One that isn't exactly the expected file is deleted.
- Your company's proxy settings apply. If the download is blocked, the app names the addresses that IT needs to allow.

The model is NVIDIA's Nemotron 3.5 streaming model with 0.6 billion parameters, in a compact version that runs on the processor. No
graphics card is needed.

*This GIF is sped up.*

## A folder for each meeting

**Shipped December 24, 2026**

<img src="media/saved.gif" width="760" alt="After Stop, the window says Transcript saved and shows the folder" />

Each meeting gets a folder in `Documents\OpenDebrief`, named after the date and time. **Open folder** takes you there.

| File | What is in it |
| --- | --- |
| `transcript.md` | The transcript, to read or paste |
| `transcript.json` | The same, with exact times, for other programs |
| `me.ogg`, `them.ogg` | Your microphone, and the computer's sound |
| `call-window.json` | Who was in the call and who was talking, moment by moment |
| `log.txt` | What happened, and the shape of the call window with names blanked out |

<img src="media/fallback.png" width="760" alt="A message says that the meeting is saved in another folder" />

Windows' Controlled folder access and some security software stop new apps from saving in Documents. Then the meeting goes to
`OpenDebrief` in your user folder, or to the app's own data folder if that is blocked too, and the window says where.

*These GIFs were made on Linux, so their paths look different from yours.*

## Keeps going when something breaks

**Shipped December 24, 2026**

```mermaid
flowchart LR
  a[Recorder crashes] --> b[Starts again and joins the parts]
  c[Speech engine crashes] --> d[Sound is still recorded]
  e[Microphone unplugged] --> f[Another one is used]
  g[Window closed while recording] --> h[Meeting is saved first]
```

- The transcript is written again after every line and the sound about every second, so a crash costs very little.
- The recorder starts again by itself, up to three times, and the parts become one file.
- If something is missing, such as a microphone or the computer's sound, the window says so and the rest goes on.
