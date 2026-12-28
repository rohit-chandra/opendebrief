# Features

Everything OpenDebrief does today. For how it is built, see [architecture.md](architecture.md).

| Feature | In short |
| --- | --- |
| [Let your coding agent write the summary](#let-your-coding-agent-write-the-summary) | OpenCode, Claude Code, Codex and others write the summary and tasks, and create the Jira tickets you approve |
| [Live text on slower computers](#live-text-on-slower-computers) | The light speech model takes over when the text falls behind in a call |
| [A sidebar, and one bar to ask in](#a-sidebar-and-one-bar-to-ask-in) | Your meetings on the left, one thing at a time on the page, and a question from anywhere |
| [Delete a meeting](#delete-a-meeting) | One question, and it is in the trash, where you can still get it back |
| [Downloads you can watch](#downloads-you-can-watch) | A globe of light forms as a model arrives, with the percentage in it |
| [Discard a task](#discard-a-task) | Take a task off the list, and put it back |
| [Ask your AI assistant about your meetings](#ask-your-ai-assistant-about-your-meetings) | OpenCode, Claude, Codex and others look things up in your past meetings, if you turn it on |
| [Export to Word and PDF](#export-to-word-and-pdf) | A clean copy of the summary, the tasks and the transcript, for anyone |
| [Guided setup](#guided-setup) | One question at a time the first time, and then a home page with one button |
| [Bring in a recording](#bring-in-a-recording) | Drop in a sound or video file, and get the transcript, the summary and the tasks |
| [Write a transcript again](#write-a-transcript-again) | Turn a saved recording into text once more, with the names you corrected |
| [Summary styles](#summary-styles) | A layout of its own for a standup, a client call, an interview and a one-to-one |
| [Follow-up email](#follow-up-email) | A draft with the summary and everyone's tasks after each call, for you to check and send |
| [Your own words](#your-own-words) | Names, products and jargon spelled the way you write them |
| [A brief before each meeting](#a-brief-before-each-meeting) | Who you meet, what you discussed last time, and which tasks are still open |
| [Opens when your computer starts](#opens-when-your-computer-starts) | Ready for the first call of the day, without a window in your way |
| [Your own notes during the call](#your-own-notes-during-the-call) | Jot a few words, and the summary tells you what was said about them |
| [Who talked](#who-talked) | How much each person spoke, and when |
| [Starts and stops with your calls](#starts-and-stops-with-your-calls) | Records a Teams, Zoom or Meet call from joining to leaving, without a click |
| [Nothing missed](#nothing-missed) | Recorded from the first second, and written down to the last word |
| [Jira tickets from tasks](#jira-tickets-from-tasks) | Review the tasks of a meeting, and create the ones you approve in Jira |
| [Search and ask your meetings](#search-and-ask-your-meetings) | Find any line, or ask about all meetings, one of them, or the call you are in |
| [Hear a line again, and correct a name](#hear-a-line-again-and-correct-a-name) | Click a line to play it, press a name to put it right |
| [Two speech models for English](#two-speech-models-for-english) | The most accurate one, or a light one for older computers |
| [Summary and tasks](#summary-and-tasks) | Key highlights as bullet points, what was decided, and who has to do what, by themselves when the meeting ends |
| [Windows, macOS and Linux](#windows-macos-and-linux) | The same app on all three |
| [All meetings](#all-meetings) | Every recording by week and month, narrowed down by word, person or time |
| [Floating recorder](#floating-recorder) | Dots at the bottom of the screen while you record |
| [Live view](#live-view) | A globe that moves with the voices, and what is being said in large letters |
| [Voices told apart](#voices-told-apart) | Speaker 1, Speaker 2 and so on, live, when there is no name |
| [Speaker names](#speaker-names) | Names read from the call window, never guessed |
| [Live transcript](#live-transcript) | Text a second or two after someone speaks |
| [Two sound tracks and echo removal](#two-sound-tracks-and-echo-removal) | You and the call are kept apart, with or without headphones |
| [Speech model on your computer](#speech-model-on-your-computer) | One download, then no network |
| [A folder for each meeting](#a-folder-for-each-meeting) | Transcript, sound and log, saved as you go |
| [Keeps going when something breaks](#keeps-going-when-something-breaks) | Crashes, unplugged microphones and slow computers |

The pictures show the real app and models on a made-up Teams call with computer voices, unless a caption says otherwise. The text is what the model wrote,
mistakes included.

## Let your coding agent write the summary

**Shipped December 28, 2026**

<img src="media/agent.gif" width="760" alt="In Settings, OpenCode is chosen to write the summary and tasks. A meeting gets its highlights and tasks from it, and the approved tasks become Jira tickets through its own Jira connection" />

The coding agent you already use can read the transcript and write the summary and the tasks, in place of the model on this computer. It can use a much
bigger model. If it is connected to Jira, it also creates the tickets you approve, so you don't sign in to Jira here.

### Choose it

The [setup](#guided-setup) offers the agents it finds on your computer. Later, open **Settings** and press the button beside **Summaries and tasks**.

| Agent | What you need |
| --- | --- |
| **OpenCode**, **Claude Code**, **Codex**, **Gemini**, **Devin**, **Hermes** | Its program for the terminal, signed in. OpenDebrief finds it by itself, and it uses the model and the sign-in you have there, such as GitHub Copilot in OpenCode |
| **Another agent** | The command that starts it. It gets the question as its input, or as a file where you write `{file}`, and prints its answer |

### What it may do

- **It only reads what it is given.** For the summary it is started without its tools where the agent allows that, so nothing said in a meeting can make it change files
  or look around. Codex keeps a few built-in ones, but no commands and no web. A command of your own runs with whatever you give it.
- **Only real tasks.** It is told to list only what somebody took on, was asked to do, or was agreed. A task without a line in the transcript is dropped, and an empty list is fine.
- **Jira only when you press Create.** You still check every ticket first. Then the agent gets those tickets, not the transcript.
- **It leaves little behind.** It runs in an empty folder that is deleted afterwards. In OpenCode and Hermes the conversation is deleted too, and Claude Code and Codex are told not to keep it.

**What leaves your computer:** the whole transcript, your own notes, the title and the names go to the company behind the agent's AI model. Use an agent that your company
allows. If the agent can't do it, the app says so and doesn't switch to another one by itself.

**Good to know**

- A call that begins doesn't stop the agent, but no other summary starts during it.
- [Questions about your meetings](#questions-you-can-ask) still need a model on this computer.
- The end of `minutes.md` says which agent wrote it.

**Limits today:**

- OpenCode, Claude Code, Codex, Gemini and Hermes were tested as real programs on Linux, with stand-ins for their AI model and for Jira. How good a real model's
  summaries are, and the sign-in with GitHub Copilot, were not tested.
- On Windows and macOS only a stand-in for OpenCode was tested.
- Devin was tested up to its sign-in.
- Claude Code, Hermes and Devin see all the tools of your Jira connection when they make a ticket. Claude Code is refused those that aren't needed.
- For Jira, Hermes needs the Python package `mcp`.
- An agent that only has a desktop app can't be used.

*The GIF is the real app with a stand-in for OpenCode, which gives prepared answers.*

## Live text on slower computers

**Shipped December 28, 2026**

<img src="media/takeover.gif" width="760" alt="The live text falls 21 seconds behind. Then the light speech model takes over, and the missing lines appear while the call goes on" />

The most accurate speech model for English can be too much for a computer that also runs the call. When the live text falls behind and doesn't
catch up, the [light model](#two-speech-models-for-english) takes over, in the middle of the call. You press nothing.

- **When:** the text is more than 8 seconds late, and 10 seconds later it still isn't catching up. A short busy moment changes nothing.
- **No words are lost.** The light model starts again at the beginning of the line that is being said.
- **It stays.** Your next calls start with the light model, and the window says so. To go back, choose **Most accurate** in **Settings**.
- **The light model is ready before you need it.** It is downloaded once, in the background (134 MB), while no call is going on. A recording pauses
  the download.

| 90 seconds of talk on both sides, on one busy processor core without newer AI instructions | Before | Now |
| --- | --- | --- |
| Late after 50 seconds | 37 seconds | Being caught up |
| Late from the 70th second on | More and more, about a minute at the end | Not at all |
| Complete after the call | More than a minute later | 1 second later |

**Limits today:** only for English, because the other languages have no light model. The light model makes more mistakes with some accents.
Tested on computers slowed down on purpose, not yet on a real slow one.

*This GIF is the real app, slowed down on purpose until the light model takes over, and played faster.*

## A sidebar, and one bar to ask in

**Shipped December 27, 2026 · Updated December 28, 2026**

<img src="media/layout.gif" width="760" alt="From the home page to all meetings, into one of them with its tasks and its Share menu, then its transcript opens on the right and the sidebar folds to a strip of icons" />

Every page has the same three parts.

| Part | What is there |
| --- | --- |
| **The sidebar** | Search, **Home**, **All meetings**, your newest meetings, **Record** and **Settings**. The button at its top folds it to a strip of icons. During a call it is folded by itself |
| **The page** | One thing at a time: the globe you press to listen, a call, a finished meeting, all meetings, or the settings |
| **The ask bar** | At the bottom of every page. It asks about what you are looking at: [how](#questions-you-can-ask) |

**A finished meeting** shows its summary first, then the tasks, and beside them who talked. Three buttons at the top have the rest:

- **Transcript** opens beside the summary, so you can read both.
- **Share** has the [follow-up email](#follow-up-email), [a Word or PDF file](#export-to-word-and-pdf), [Jira](#jira-tickets-from-tasks), and a copy of the summary to paste anywhere.
- **The three dots** open the meeting's folder, have [the transcript](#write-a-transcript-again) or the summary written again, or [delete the meeting](#delete-a-meeting).

**You can look around during a call.** Open an older meeting or the settings, and the recording goes on. The red button in the sidebar shows the time and
brings you back.

| Keys | On a Mac | What they do |
| --- | --- | --- |
| Ctrl+K | Command+K | Ask |
| Ctrl+F | Command+F | Search |
| Ctrl+B | Command+B | Fold or open the sidebar |
| Alt+Left | Command+[ | Go back |

A window that opens over the app, such as the choice of model, closes with its cross, with **Esc**, or with a click beside it.

*The GIF shows the real app with made-up meetings.*

## Delete a meeting

**Shipped December 27, 2026**

<img src="media/delete.gif" width="760" alt="A meeting is opened, Delete this meeting is chosen behind the three dots, a question says that it goes to the trash, and then the list no longer has it" />

Open the meeting, press the three dots at the top, then **Delete this meeting**. OpenDebrief asks once, and says which meeting it is.

- **Everything goes together:** the sound, the transcript, the summary, the tasks, your notes and anything else in the meeting's folder. It leaves the list, the search, the answers and
  the briefs too. Jira tickets that you made from it stay in Jira.
- **You can get it back.** It goes to the Recycle Bin on Windows, or the trash on a Mac or Linux. Put it back from there, and it is in **All meetings** again. To be rid of it for good, empty the trash.
- **Nothing is deleted by a slip.** The question isn't answered by Enter alone. The cross, **Esc** or a click beside it keep the meeting.

| If | Then |
| --- | --- |
| The disk has no trash, as some network drives, or another app has one of the files open | Nothing is deleted, and OpenDebrief says so |
| The last words are still being written down | You can delete it as soon as that is done |
| Its summary is still being written | That stops, and the next meeting's summary begins |
| Its [transcript is being written again](#write-a-transcript-again) | That stops, and then the meeting is deleted |

**Limits today:** you delete one meeting at a time.

*The meetings in the GIF are made up. It was made on Linux, so it says "trash".*

## Downloads you can watch

**Shipped December 27, 2026**

<img src="media/download.gif" width="760" alt="The medium summary model is downloaded: points of light fly in and form a globe, others write the percentage in front of it, and at the end the number joins the globe" />

While a model is downloaded, its card shows a small globe of light that forms as the model arrives. Some of its points write the
percentage. When everything is here, the number joins the globe, the globe glows once, and the model is ready to use.

- **For every model:** the summary models, the speech models, and the first download, where the large globe above the [setup](#guided-setup) does the same.
- **How much is left:** the card of a model says how much has arrived, and after a few seconds about how long it still takes.
- **Smooth on any connection:** the points fly at their own speed, so a slow or uneven download doesn't make them stutter.
- **With less motion:** if your system is set to reduce motion, the globe shows how far the download is without moving.

You can close the choice of models meanwhile. The download goes on, and **Settings** says how far it is.

*The middle of this GIF is sped up.*

## Discard a task

**Shipped December 27, 2026 · Updated December 28, 2026**

<img src="media/discard.gif" width="760" alt="The task Go to a match is discarded with its cross. It moves to the discarded tasks, is put back, and is discarded again" />

Not everything that sounds like a task is one. Press the cross beside a task to take it off the list.

- **Undo** is right there, at the bottom of the window. Later, open **discarded tasks** under the list and press **Put back**. That also works in weeks.
- **Gone everywhere:** a discarded task is no longer offered for Jira, found in the search or used in answers, and it leaves `minutes.md`. If you have edited
  that file yourself, OpenDebrief doesn't touch it, and says so.
- **It stays away** if the summary or [the transcript](#write-a-transcript-again) is written again.
- **A ticket stays in Jira:** discarding a task that already has one changes nothing there.
- **No tasks to assign:** when nobody took anything on or was asked to, the summary says that.

**Only what was discussed.** In an English meeting, something gets on the list only if both are true:

| | Gets on the list | Doesn't |
| --- | --- | --- |
| **Somebody asked for it or took it on** | "Can you send the invoice?", "I'll do it after lunch", "Somebody has to order cards" | "My token is getting expired", "You can renew it" |
| **It is work for after the meeting** | "I will update the website" | "You have to press allow", "I will share my screen", "I fixed it yesterday" |

In seven short test conversations without any task, the Low model used to list 22 and the Medium model 6. Now both list none, and the real tasks they found in four others stay. In
other languages only the model judges, so more can slip through there. Long calls can still have a wrong one.

## Ask your AI assistant about your meetings

**Shipped December 27, 2026**

<img src="media/assistants.gif" width="760" alt="In Settings, the reading is turned on and the command for OpenCode is copied. A moment later the window says that OpenCode has read the meetings" />

Ask OpenCode, Claude Code, Codex or another assistant on your computer *What did I promise Priya?* or *Write to Tom about the new price*. It
looks the answer up in your past meetings and says which one it comes from.

### Turn it on

It is off until you choose an assistant. The [setup](#guided-setup) asks for one. To add another, or to do it later, open **Settings**, press **Choose an
assistant**, and switch on **Let assistants read my meetings**. Then connect the assistants you use:

| Assistant | What to press |
| --- | --- |
| **OpenCode**, **Claude Code**, **Codex**, and **Gemini**, **Devin** and **Hermes** if they are on your computer | **Copy command**, then paste it in a terminal. If the assistant is open, start it again |
| **Claude**, the app for Windows and macOS | **Add**. Claude opens and asks if you want to install it |
| **Cursor**, **VS Code** | **Add**. The program opens and asks if you want to install it |
| Any other that speaks MCP | **Copy settings**, then paste them in its MCP settings |

The Codex app and its editor extension use the same settings as Codex in the terminal, so one command is enough for all three.

Once an assistant has read something, the window shows a green dot and when that was.

### What an assistant can do

| It can | It can't |
| --- | --- |
| Search everything that was said, and the summaries | Change or delete anything |
| List your meetings by day or person | Hear the sound files |
| Read a summary, in its [style](#summary-styles) and with [your own notes](#your-own-notes-during-the-call), or a transcript | Read any other file through OpenDebrief |
| List tasks, yours or someone else's, with the ones you ticked | Tick a task |

OpenDebrief doesn't have to be open for this.

**What leaves your computer:** OpenDebrief itself sends nothing. But what an assistant reads goes where the assistant runs, such as Anthropic's
servers for Claude, OpenAI's for Codex, or those of the model you chose in OpenCode. Check that your meetings may be shared that way, especially at work.

**To stop it,** turn the same switch off. Assistants that are connected stay in their own lists, but get nothing any more, from the next
question on.

**Limits today:**

- Tested in the real OpenCode and Codex programs, with a stand-in for their AI model, and with the official MCP libraries. Not yet inside the Claude app,
  Cursor or VS Code themselves.
- The commands need the version for the terminal, not only the desktop app.
- It finds words, not meanings. Assistants usually try other words when the first ones find nothing.
- Tasks are listed only for meetings that have a [summary](#summary-and-tasks).
- If you move OpenDebrief to another folder, connect your assistants again. On a Mac, put it in Applications first.
- On a Mac, the system may ask whether the assistant may read your Documents, because that is where the meetings are.

*The GIF is the real app on Linux, where there is no Claude app to list. The meetings are made up, and a stand-in for OpenCode does the reading.*

## Export to Word and PDF

**Shipped December 26, 2026**

<img src="media/export.gif" width="760" alt="Word or PDF file is chosen in the Share menu of a meeting. The page itself is shown, with one bar below it. Both is chosen, the page is scrolled down to the transcript, and a PDF is saved" />

Share a meeting with people who don't have OpenDebrief. In a finished meeting, also an old one, press **Share**, then **Word or PDF file**.

1. **Choose what goes in:** the **Summary** with its tasks, the full **Transcript**, or **Both**. You see the page as it will be, and can scroll through it.
2. **Press Word or PDF,** and say where to save it. Then **Open** it, or **Show in folder**, ready to attach.

<img src="media/export-page.png" width="560" alt="The first page of the PDF: the date and title on a soft panel from teal to violet, a coloured band that shows who spoke when with the share of each person, the summary, the tasks of each person with circles to tick, the decisions and the transcript" />

| | Word | PDF |
| --- | --- | --- |
| **Good for** | Changing the text, or pasting it into another document | Reading, printing and sending |
| **Tasks** | Boxes you can tick in Word | Circles to tick on paper |
| **To find your way** | Word's own headings, for its navigation pane | Bookmarks for each part, and text you can search and copy |
| **Letters** | Calibri | The app's own, inside the file |

- **The coloured band** under the title shows who spoke when, from the start of the recording to its end. Below it stands how much of the talking each person did.
- **Your name, not "You".** The file uses your name from **Your name in calls**. If that is empty, the export window asks for it. In the summary's own
  sentences "You" stays, with a line below that says who it is.
- **The file has a clear name,** such as `Website relaunch 2026-12-25.pdf`. The page is A4 or Letter, whichever your country uses.
- **The [style](#summary-styles) of the summary comes along:** a client call has its concerns and open questions, and a standup goes person by person.
- **Every language of the transcript works,** also those written from right to left.
- **Your own notes stay private.** What you [jotted down during the call](#your-own-notes-during-the-call), and the answers to it, are not in the file.
- **Nothing is sent anywhere.** The file is made on your computer.

**Limits today:** the Word file was checked in LibreOffice, not yet in Microsoft Word. The quotes under the tasks are left out: export
the transcript too if people should see them. You can export one meeting at a time, once its text is complete.

*The meeting in these pictures is made up. The system's window for choosing the place is left out.*

## Guided setup

**Shipped December 26, 2026 · Updated December 28, 2026**

<img src="media/setup.gif" width="460" alt="Seven questions slide by one at a time, while the speech model downloads, and then the home page opens by itself" />

The first time you open OpenDebrief, it asks one thing at a time. Each page has one question, and **Back** changes an earlier answer.

1. **What do you speak in your calls?** It starts with your computer's language.
2. **How should it listen?** One of the [two speech models](#two-speech-models-for-english), with the one that fits your computer already chosen. Only English
   has this page. From here on the model downloads while you answer the rest.
3. **What is your name in calls?** You can skip it.
4. **Ask your AI about your meetings?** [OpenCode, Claude Code, Codex or another assistant](#ask-your-ai-assistant-about-your-meetings), or **Not now**, which is
   chosen beforehand.
5. **Want a summary after each call?** Your [coding agent](#let-your-coding-agent-write-the-summary), one of three [models on this computer](#summary-and-tasks), or
   **Not now**. If you chose an agent on the page before, and it is on this computer, it is chosen here too.
6. **Know who you meet, before you meet?** Connects your calendar for [a brief before each meeting](#a-brief-before-each-meeting). You can skip it.
7. **Let it run by itself?** Whether it [starts and stops with your calls](#starts-and-stops-with-your-calls),
   [opens when your computer starts](#opens-when-your-computer-starts), and, if you chose summaries, drafts [a follow-up email](#follow-up-email).

While the speech model downloads, the globe above the questions [forms with it](#downloads-you-can-watch) and shows how far it is. If it is still on its way after the
last question, the window waits for it. Then the home page opens by itself.

**The home page is short:** the globe, which you press to listen, and your next meeting once your calendar is connected. Everything the setup asked is in **Settings**, where
**Go through the setup again** also opens the guide once more.

| What happens | What OpenDebrief does |
| --- | --- |
| You used OpenDebrief before this | Opens with the home page. Your answers are in **Settings** |
| The download breaks off | Says why, keeps your answers, and offers **Try again** |
| You close the window halfway | Starts the setup again next time. Your name, language and switches are kept |
| A call begins during your first setup | Doesn't record it: nothing is recorded before you were asked |
| A call begins while you go through the setup again | Records it, as always |

**Limits today:** the summary model goes on downloading on the home page. If you close the app before it is there, choose it again in **Settings**.

*This GIF is the real app with a real download. The wait for the rest of the download is sped up.*

## Bring in a recording

**Shipped December 26, 2026**

<img src="media/bring.gif" width="760" alt="A sound file is dropped on the window. A picture of its sound appears with a title and a date, and a little later it is a meeting with a transcript and speakers" />

Drop a sound or video file anywhere on the window, or press **Add a recording** in [All meetings](#all-meetings). It becomes a meeting like any other: with a
transcript, a [summary and tasks](#summary-and-tasks), and lines that you can [hear, search and correct](#hear-a-line-again-and-correct-a-name).

1. **Check the title, the day and the language.** The title and the day are filled in from the file.
2. **Press Write it down.** A strip above the ask bar shows how far it is and how long it will take. You can go on using the app, or start with
   the next file: they are done one after the other.
3. **Press Open** when it is ready, and name the people: press **Speaker 1** beside a line, and type who it is.

| | |
| --- | --- |
| **Files** | MP3, M4A, AAC, WAV, FLAC, OGG, Opus and WebM, and the sound of MP4, MOV and MKV videos |
| **Time** | About 7 minutes for a call of half an hour with the most accurate model, on a computer with four cores. The light model is only a little faster, because telling the voices apart takes the same time |
| **Your file** | Is only read, never changed. The meeting's folder gets a small copy of the sound, about 15 MB an hour |
| **A call begins meanwhile** | The call goes first. The file waits, and goes on after it |
| **You close the window** | The app finishes the file out of sight, and then ends |
| **Stop** in the strip | Nothing is kept |

Everything happens on your computer, as with your own calls.

**Limits today:**

- A file has all voices on one track, so OpenDebrief can't know which of them is you. They are Speaker 1, Speaker 2 and so on, up to eight, until you name them.
- The sound of some files can't be read, such as copy-protected ones and old formats like WMA. The window then says so.
- When the app or the computer stops in the middle, bring in the file again.

*The GIF is the real app with a recording of two real people reading aloud. The wait is played faster.*

## Write a transcript again

**Shipped December 26, 2026**

<img src="media/again.gif" width="760" alt="Redo the transcript is chosen behind the three dots of a meeting. The lines are written again, and the name that was corrected before is still there" />

Open a meeting, press the three dots, then **Redo the transcript**. OpenDebrief listens to the saved sound again and writes new text, for example after you
chose [another speech model](#two-speech-models-for-english), added [your own words](#your-own-words), or when the language was wrong.

- **Names stay,** also the ones you corrected. A line gets the name that was there at the same moment before.
- **The summary and tasks are written again** from the new text.
- **Your [follow-up email](#follow-up-email)** follows the new summary, unless you have changed it. Then the app tells you.
- **Jira tickets** stay beside their tasks, and [your own notes](#your-own-notes-during-the-call) are followed up again.
- **The text before is kept,** in the folder `earlier` inside the meeting's folder. To have it back, press **Undo** in the strip, or later
  **Redo the transcript** and **Bring back the earlier text**.

**A recording that broke off,** for example because the computer shut down, has its sound but no text. Press the three dots, then **Write the transcript**, and it becomes a full meeting.

**Limits today:** if you changed `transcript.md` by hand, your changes are in the earlier copy, not in the new one. A meeting whose sound files were deleted can't be written again.

*The GIF is the real app with the same recording. The wait is played faster.*

## Summary styles

**Shipped December 26, 2026**

<img src="media/styles.gif" width="760" alt="The style of a meeting changes to Client call. Three cards appear while they are written, and then say what the client wants, what worries them and what is still open. Pressing a name opens the transcript at that line" />

A standup isn't a client call. Press the kind of meeting under its title, say what kind of meeting it was, and the summary gets the layout for it:

| Style | What it adds |
| --- | --- |
| **Any meeting** | Nothing: the summary, the tasks and what was decided |
| **Standup** | For each person: done, next, and what they are stuck on |
| **Client call** | What they want, concerns, open questions |
| **Interview** | Experience, how they work, what they look for, what they asked |
| **One-to-one** | Going well, hard right now, feedback, goals |

<img src="media/standup.png" width="500" alt="A standup, person by person: what each one has done, does next, and is stuck on" />

- **Often you don't have to choose:** a call named "Daily standup", "1:1 Sam / Priya", "Interview: Lena" or "Client call" starts in that style.
- **It remembers:** pick a style once, and the next call with the same name gets it too.
- **Your tasks stay:** another style writes only what it adds, so tasks and their Jira tickets don't change. Going back to a style you had is
  instant.
- **Every note shows its source:** press the name and time under it to see that line in the transcript.
- **Older meetings too:** open one from [All meetings](#all-meetings) and pick a style.
- `minutes.md` in the meeting's folder gets the same layout, unless you have changed that file yourself.

The notes are written by the [summary model](#summary-and-tasks) on your computer, or by your coding agent, together with the summary: in our test, a call of 36 minutes took
15% longer. Changing the style later means reading the meeting again. That took half a minute for a short call and 8 minutes for the one of 36
minutes, on a computer with four processor cores and no graphics card.
An interview gets notes on what was said, never a verdict about the person.

**What it can't do yet:** you can't make a style of your own. In a client call or an interview the model works out from the talk who the client or
the candidate is, and can be wrong. The low model puts more notes in the wrong place than the medium one.

## Follow-up email

**Shipped December 26, 2026**

<img src="media/email.gif" width="760" alt="Follow-up email is chosen in the Share menu of a meeting. The email opens, a few words are added, and it opens in Outlook" />

An email to everyone, written from the [summary](#summary-and-tasks): what the call was about, what was decided, and who does what. You check it and
send it yourself.

- **For one meeting:** press **Share**, then **Follow-up email**.
- **After every call:** turn on **Draft a follow-up email after each call** in the [setup](#guided-setup) or in **Settings**. It is off until you do. From then
  on the email waits on top of each summary, also of older meetings.

<img src="media/email-steps.svg" width="100%" alt="Four steps: turn it on once, a draft after each summary, you check and change it, and you send it from your own email" />

### Check it

<img src="media/email.png" width="560" alt="The email on a white sheet, with the subject on top, the summary and the tasks under each name. Below are the choice of email app, Outlook or Gmail, and the buttons" />

Click the subject or the text and type. Your changes are saved with the meeting.

| In the summary | In the email |
| --- | --- |
| "You agreed to fix the payment form" | "Sam Lee agreed to fix the payment form", with your name from **Settings** or the call |
| Due "by Friday" | "by Friday, December 25", because it is read on another day. Only when the date is certain |
| [Your own notes](#your-own-notes-during-the-call) | Left out, because they are yours |
| The notes of a [summary style](#summary-styles) | Left out, because concerns or feedback aren't for everyone. Copy what you want to share |
| The key highlights | A few sentences instead, because an email should be short |
| A task that nobody took | Under "No owner yet" |
| A [corrected name](#hear-a-line-again-and-correct-a-name) | Corrected too, unless you have changed the email. Then the app tells you, and **Start over** makes a new draft |

If somebody is still called "Speaker 2", or the text says "you", a hint on top tells you.

### Send it

Choose your **Email app**, **Outlook on the web** or **Gmail**, and press **Open**. The email opens there as a new message. Add the people, and press
Send. Your own email signs you in as always, also with your company's single sign-on.

**OpenDebrief never sends an email** and doesn't connect to your account. It also doesn't know anyone's address, which your email app does.

**Limits today:**

- An email of more than about 1,300 characters is too long to hand over to Outlook, or to any app on Windows. Then its text is copied, and you paste it into the message
  that opened.
- The words around the summary, such as "Who does what", are in English. The summary keeps the language of the meeting.
- The text is plain, without bold or colors.
- If you aren't signed in to Outlook on the web yet, sign in first. Otherwise Outlook can put plus signs between the words.
- **Email app** is the one your computer opens for email links. If nothing opens, choose one in the computer's settings, or press **Copy text**.
- Tested without a real email account.

*The GIF is the real app on a made-up meeting. Outlook itself is not shown.*

## Your own words

**Shipped December 26, 2026**

<img src="media/words.gif" width="760" alt="Names and jargon are typed and pasted into Your words. In the next call the transcript spells Siobhan, Raffi, OpenDebrief and PagerDuty that way" />

A speech model can't know how your colleagues, products and abbreviations are spelled. Press **Add words** beside **Names and jargon** in **Settings** and tell it.

- **Type or paste.** Press Enter after each word, or paste a whole list, with commas or one on each line. A word can be several, such as
  "Zimmer Biomet". Up to 500 fit.
- **One press for people you met.** Names from your past meetings are offered below the field.
- **Press the cross** on a word to take it out, and **Undo** if that was a mistake.
- **It counts from your next recording on,** with each speech model. Only English has been tested so far. The summary, the tasks and the search use the corrected text too.

<img src="media/words.png" width="560" alt="The window Your words with seven words in a cloud, and the field to add more" />

**What it brings.** Tested on the beginnings of eight recorded company calls, where people introduce themselves. The list had the names and
abbreviations of the call, and 50 words nobody says in it.

| Speech model | Listed words spelled right, without the list | With it | Mistakes in all words |
| --- | --- | --- | --- |
| Most accurate | 41 of 79 | **58 of 79** | 11.5%, now 11.0% |
| Light | 42 of 79 | **49 of 79** | 12.8%, now 12.7% |
| Other languages (tested in English) | 37 of 79 | **54 of 79** | 13.3%, now 12.9% |

**Ordinary words are left alone.** With "Will" and "IT" in the list, "it will" stays as it is.

**Limits today:**

- It helps, but not always. A name that sounds very different from how it is written, such as Aoife, is often still missed.
- Now and then a word of the list is written where something similar was said. It happened once to four times in those 13 minutes, depending on the model. So leave out
  words you don't need.
- Old transcripts change only when you [have them written again](#write-a-transcript-again).
- Letters that the speech model doesn't know, such as "&" in some models, are only put right where the rest was heard correctly.

*The GIF is the real app on a made-up call with a computer voice. The middle of the call is played faster.*

## A brief before each meeting

**Shipped December 26, 2026 · Updated December 28, 2026**

<img src="media/brief.gif" width="760" alt="The next meeting on the home page opens into its brief: three guests, the last meeting with its decisions, and the open tasks, of which one is ticked. Then the brief of the next day's meeting" />

Once your calendar is connected, your next meeting stands on the home page, with a ring that closes over the last hour. Press it to see the brief:

| Part | What it shows |
| --- | --- |
| **Who comes** | The guests, whether they said maybe or no, and when you last met each of them. Press a person to open that meeting |
| **Last time** | The summary and decisions of the last meeting of the same name, or else with the same people |
| **Still open** | Tasks from those meetings, yours first, and what your guests promised elsewhere. Tick one and it stays done |
| **Coming up** | Your next meetings, up to a week ahead. Press one for its brief |

<img src="media/brief-card.png" width="400" alt="A small card: 4 minutes until Support numbers, 1 open task, and the button See the brief" />

**Five minutes before a meeting,** this card comes up at the bottom of the screen, if you aren't looking at OpenDebrief already. It leaves by itself
and never takes the keyboard. During a recording it stays away. To turn it off, open **Calendar settings** in the brief.

<img src="media/brief-steps.svg" width="100%" alt="Four steps: connect your calendar once, match the next meeting with earlier ones by title and people, look up the last time and the open tasks, and show them in the window and on a card" />

### Connect your calendar

Press **Connect your calendar** in the [setup](#guided-setup) or in **Settings**, and choose one of two ways:

| | Sign in with Microsoft | Private calendar link |
| --- | --- | --- |
| **For** | Microsoft 365 and Outlook, at work or at home | Google Calendar, and Outlook calendars you can publish |
| **How** | Your browser opens Microsoft's page, which sends you to **your company's single sign-on** | Copy the link from your calendar's settings and paste it. The app says where to find it |
| **Good to know** | By default, Microsoft lets only a company's IT allow an app that reads calendars. They do it once for everybody | Some companies turn these links off. Outlook's links can come without the guests, and then only the title finds the last meeting |

**Sign in with Microsoft appears once OpenDebrief is registered with Microsoft.** Until then the app shows only the link. A company can also
[use a registration of its own](architecture.md#from-the-calendar-to-a-brief).

**What leaves your computer:** nothing about your meetings. The calendar is only read, and with Microsoft the app may see titles, times and guests, but not
the text of an invitation. The brief is put together on your computer, without an AI model.

### Outlook offers only "Can view when I'm busy"

Under **Publish a calendar**, Outlook offers what your company allows. What each choice gives you here:

| Outlook's choice | What the brief can show |
| --- | --- |
| **Can view all details** | Everything, as long as Outlook puts the guests in the link |
| **Can view titles and locations** | The last meeting of the same name, and its open tasks. Not who comes |
| **Can view when I'm busy** | Nothing: the link has times only. OpenDebrief says so and doesn't connect it |

If only the last one is there, ask your IT to allow all details for published calendars. In Exchange Online that is the
[sharing policy](https://learn.microsoft.com/en-us/exchange/sharing/sharing-policies/modify-a-sharing-policy) for *Anonymous*. Or leave the calendar out:
recording, summaries and tasks don't need it.

### Good to know

- **Tasks count as open** until you tick them, here or in `minutes.md` (`- [x]`). After 45 days they are left out.
- **"Sprint 9 planning" follows "Sprint 8 planning":** numbers in a title don't matter. A common title such as "Weekly sync" has to share people too.
- **People are matched by their full name,** in either order. "Priya" alone is never guessed to be Priya Shah.
- **The brief knows only what you recorded.** Without a summary, it shows how the meeting began, and no tasks.

**Limits today:** OpenDebrief has to be open. With several calendars, it reads your main one, or the one of the link. A change in your calendar takes up to five minutes
to show, and a link can be hours behind, because Google and Microsoft renew it when they like. It was tested with a stand-in for Microsoft, not yet with a real
company's account.

*The GIF shows the real app with a made-up calendar and made-up earlier meetings.*

## Opens when your computer starts

**Shipped December 26, 2026**

<img src="media/login.gif" width="760" alt="The switch Open when my computer starts is turned on: a small sun rises beside it, and the frame around the switches lights up" />

OpenDebrief can notice a call only while it is open. Turn on **Open when my computer starts** in the [setup](#guided-setup) or in **Settings**, and it opens by itself
each time you log in. It is off until you turn it on.

**It stays out of the way.** No window comes up: on Windows and Linux it waits minimised in the taskbar, on a Mac in the Dock. When a call
begins, the [floating recorder](#floating-recorder) shows it, as always. Click OpenDebrief in the taskbar or the Dock to see its window.

| What happens | What OpenDebrief does |
| --- | --- |
| Both switches are on | Records every call from joining to leaving, with nothing to press or remember |
| The speech and voice models aren't downloaded yet | Shows its window, because it can't record without them |
| You turn it off in Task Manager, System Settings or your Linux desktop's settings | Stays off, and the switch shows it |
| You put a new download in another folder and open it once | Opens that one from then on |
| You open it while it is already running | Shows its window |

**Limits today:**

- Closing the window still ends OpenDebrief until you open it or log in again. Minimise it instead.
- On a Mac, move OpenDebrief to **Applications** first. macOS may ask you to allow it under **System Settings, General, Login Items & Extensions**.
- A company can forbid it. Then the switch stays off and the window says so.
- Tested by starting the app the way each system does. Not yet confirmed by restarting a real computer.

## Your own notes during the call

**Shipped December 26, 2026 · Updated December 28, 2026**

<img src="media/notes.gif" width="760" alt="During a call, payment form and backup, urgent? are typed as notes. In the summary, each note stands above what was said about it" />

Press **Note** during a call, or just start to type. Jot down a few words when something matters to you, such as *payment form*, and go on
listening. After the call, the summary follows each of them up.

| To | Do this |
| --- | --- |
| **Write a note** | Just start to type in the window, then press Enter |
| **Get to the field from another app** | Point at the [floating recorder](#floating-recorder) and press its window button |
| **Change a note** | Press it, and it goes back into the field |
| **Delete a note** | Press the × beside it |

**What your notes do to the summary**

- **Each note gets an answer of its own:** one or two sentences on what was said about it, with the quote it comes from. No note is left out, however small the
  subject was in the meeting.
- **The summary's text gives those subjects more room.** A small model can still pass one over there, but never in its own answer below.
- **Decisions beside your notes stay.** In a long meeting with many decisions, only the most important ones are listed. Those close to what you noted are
  always among them.
- **Tasks** are found in the same way with or without notes.

If nothing was said about a note, it stands there as you wrote it, with the line that was being said at the time.

**Good to know**

- Each note keeps the time at which you began to type it.
- Notes are saved while you type. If the call ends in the middle of one, it is kept as far as you got.
- Your words are never changed, also when you [correct a name](#hear-a-line-again-and-correct-a-name) later.
- They are found by the [search in your meetings](#search-and-ask-your-meetings), and questions use them too.
- They stay on your computer, in `notes.json` in the meeting's folder, and in `minutes.md` with the summary. Nobody in the call sees them, unless you share your screen.
- Without a summary model you see your notes all the same, each with the line that was being said.

**Limits today:** notes can be written and changed until the transcript is complete, not afterwards. A note is not a task: "call Ana" stays a note, unless somebody
said it in the call too. The model is small and can be wrong, so check the quote. Tested on made-up meetings, not yet on real calls.

*The wait for the summary, less than a minute here, is left out of the GIF.*

## Who talked

**Shipped December 26, 2026**

<img src="media/talk.gif" width="760" alt="Who talked shows how the talking was shared, and when each person spoke. Speaker 2 gets a name, and a press on a lane opens the transcript there" />

Did one person do all the talking? Every finished meeting has **Who talked** beside its tasks.

| You see | It means |
| --- | --- |
| **The ribbon on top** | How the talking was shared. The longer a colour, the more that person spoke |
| **The time and percentage** | How long each person spoke, and their part of all the talking. Who spoke the most comes first |
| **The lane under a name** | When they spoke, from the start of the meeting to the end |

- **Point at a lane** to see the time and the words. **Press it** to read on from there in the transcript.
- **Press a name to correct it,** for example when it says "Speaker 2". The times follow at once, and if you give two voices the same name, they become one person.
- **It works for older recordings too,** from [All meetings](#all-meetings), and needs no summary model.

**Limits today:** the times come from the lines of the transcript, so short pauses inside a line count as talking. When two people talk at once, it
counts for both. It is shown after the call, not during it, and it isn't in the saved files. If a line went to the wrong person, so did its time.

*The meeting in this GIF is made up.*

## Starts and stops with your calls

**Shipped December 25, 2026 · Updated December 26, 2026**

<img src="media/calls.gif" width="760" alt="Nobody presses anything: a call begins, the app starts to write it down, and when the call ends it stops and saves" />

Join a call in Teams, Zoom or Google Meet, and OpenDebrief starts to listen. Leave it, and it stops, saves the transcript and writes the
[summary](#summary-and-tasks). OpenDebrief has to be open; minimised is fine.

<img src="media/call-signs.svg" width="100%" alt="A recording starts when the call app has the microphone and its window shows a call that can be left. It stops when the microphone is let go and the call is gone or quiet" />

**You always see it.** When it starts by itself, the [floating recorder](#floating-recorder) opens for a few seconds with the word
"Recording" and a **Stop** button.

| What happens | What OpenDebrief does |
| --- | --- |
| You are on the page before joining | Waits until you have joined |
| You mute yourself, minimise the call or look at another tab | Goes on recording |
| The connection drops for a moment | Goes on recording |
| You press **Stop** during the call | Leaves that call alone, and starts again with the next one |
| Your next call follows right after | Makes a new recording for it |
| You started it yourself | Stops when the call ends. Without a call, it goes on until you press **Stop** |
| A browser uses the microphone for something else | Nothing |

**Company accounts** work like any other, also when you sign in through your company (single sign-on, such as a Microsoft work account).
OpenDebrief doesn't join the call or connect to your account, so there is nothing to sign in to and nothing for IT to approve there. It only sees that
the call is open on your screen.

**To turn it off,** switch off **Start and stop with my calls** in **Settings**. Then only the buttons start and stop a recording.

**Limits today:**

- Tested on made-up calls, not yet confirmed on real ones or with a real company account.
- It works while OpenDebrief is open. Closing its window ends it. It can [open with your computer](#opens-when-your-computer-starts).
- If you join with the microphone blocked, it may start only once you unmute.
- Two calls that follow each other within about five seconds can end up in one recording.
- After you leave a call by switching to another tab, it can take 20 seconds until it stops, and up to a minute with Teams if Teams
  keeps the microphone.
- On a Mac, calls in a browser are noticed only after you have allowed **Accessibility**. The first recording asks for it.

*The GIF is the real app on a made-up Teams call.*

## Nothing missed

**Shipped December 25, 2026 · Updated December 26, 2026**

<img src="media/catchup.gif" width="760" alt="After Stop, the window says how much is still to be written, and the missing lines appear one by one" />

The sound is recorded from the moment you press the globe, and every bit of it is written down, also on a slow computer.

<img src="media/nothing-missed.svg" width="100%" alt="Four steps. Start: sound is recorded at once while the models load. Call: the text follows as fast as it can. Stop: the sound is saved and the text goes on to the last word, while the next call can start. Rest: the summary is written, and after five minutes the memory is given back" />

| | Before | Now |
| --- | --- | --- |
| **You press Start** | Recording began once the models were loaded, a few seconds later | It begins at once. The first words appear when the models are ready |
| **The computer is slow** | Text that wasn't written two minutes after **Stop** was left out | The app goes on until all of it is there |
| **The next call begins** | You had to wait for the text of the last one | After ten seconds at most, you can start. Its text comes after the last call's |
| **You close the window** | The app waited two minutes at most | The window goes away, and the app ends when the text is complete |
| **No call for 5 minutes** | The models kept about 1.1 GB of memory until you closed the app | They give it back, and load again when you start the next recording |

- **While text is still being written,** the window says how much is left. The summary begins when it is complete.
- **Words are timed right in every call.** From the second stretch of talk on, they could be timed up to half a second late, which gave a
  word to the wrong person now and then.
- **If a model can't be loaded or stops,** the sound is still recorded, and the window tells you.
- **With less than 12 GB of memory,** the models are let go right after each call, to leave room for the summary.

**Limits today:** if the computer shuts down while text is still being written, the rest stays unwritten. The sound is saved, so you can have the
[transcript written again](#write-a-transcript-again).

*This GIF is the real app, slowed down on purpose so that it can't keep up, and played faster.*

## Jira tickets from tasks

**Shipped December 25, 2026 · Updated December 28, 2026**

<img src="media/tickets.gif" width="760" alt="From the tasks of a meeting, Jira is connected, a project is chosen, and three reviewed tasks become tickets with their numbers beside the tasks" />

Press **Create Jira tickets** beside the tasks of a meeting, also of an old one. You check every ticket before it goes anywhere.

<img src="media/jira-steps.svg" width="100%" alt="Four steps: sign in once in your browser through your company, review each task, create the tickets one by one, and keep the ticket numbers beside the tasks" />

### Connect Jira, with single sign-on

If a [coding agent](#let-your-coding-agent-write-the-summary) writes your summaries and is connected to Jira, there is nothing to connect: it makes the tickets you approve. Type the
project yourself then. The board and the sprint are for Jira to decide. **Sign in here instead** is always there. Without such an agent:

1. Press **Sign in to Jira**. Your own browser opens Atlassian's sign-in page.
2. Type your work address. If your company uses single sign-on, such as **a Microsoft work account**, Okta or Google, Atlassian sends you there, and
   your company's own checks apply, such as a code on your phone.
3. Choose your company's site and press **Accept**. OpenDebrief comes back to the front, signed in.

You do this once. OpenDebrief never sees your password, and can do in Jira only what you are allowed to do yourself.

### Review and create

<img src="media/tickets.png" width="560" alt="The review: the project, kind of ticket, board and sprint on top, then for each task a tick, its title, the person, the day and the words it came from" />

| You can | How |
| --- | --- |
| **Leave a task out** | Take away its tick |
| **Change the title** | Click it and type |
| **Choose the person** | Filled in when Jira has exactly one person with that full name. Otherwise it stays empty: search, or leave it for later |
| **Set the day** | Filled in when the words are clear, such as "by Friday". With "next Friday" or "soon" you choose |
| **Keep the quote out of Jira** | Take away the tick at **Put the words that were said into each ticket** |

Each ticket gets its number beside the task. Click the number to open it in Jira. Your choices of project, kind of ticket, board and sprint are remembered for the next meeting.

### Choose the board and the sprint

In Jira a ticket belongs to a project, and a board shows the tickets of one or more projects. So you choose the project first, then one of its boards.
Both the board and the sprint are up to you: without them, tickets go to the project as usual.

| You choose | Where the tickets go |
| --- | --- |
| **No board**, or **Backlog, no sprint** | Into the project. On a board with sprints they wait in the backlog |
| **The running sprint** | Into the sprint at once, so your team sees them on the board today. Next time, the sprint that runs then is chosen |
| **A later sprint** | Into that sprint, until it starts |
| **A board without sprints** | Into the project. The board shows every ticket that matches its filter |

A project with a single board has it chosen already. If Jira doesn't let a ticket into the sprint, the ticket is still made, and you see which one to move.

### If something goes wrong

| What you see | What to do |
| --- | --- |
| **"Your company's Atlassian settings don't let…"** | Your Atlassian admin has to allow it, under **Atlassian MCP server**: apps on this computer (`127.0.0.1`), and the permission `write_jira` |
| **"… is required"** | This kind of ticket needs a field that OpenDebrief can't fill in. Choose another kind, or make that one in Jira |
| **"The ticket may be there all the same"** | The connection broke at a bad moment. Look in Jira first. OpenDebrief never sends it again by itself |
| **You have to sign in every time** | Linux without a keyring has no safe place for the sign-in, so it is not saved |

**What leaves your computer:** the tickets you approve, each with its title, person, day, the quote unless you turn it off, and the meeting's title and date.
To fill in the people, their names are looked up in your company's Jira. The recording and the rest of the transcript are not sent. If your coding agent makes the tickets,
the same things also go to the company behind its AI model.

**Limits today:** Jira Cloud only, not Jira on a company's own servers. It doesn't look for tickets that others made for the same work. It was tested with a
stand-in for Atlassian, and the sign-in was compared with the real one up to its login page. No ticket has been made in a real company's Jira yet.

*The GIF shows the real app with a stand-in for Atlassian. The part in the browser is left out.*

## Search and ask your meetings

**Shipped December 25, 2026 · Updated December 26, 2026**

<img src="media/ask.gif" width="760" alt="A question typed at the bottom of the home page gets a short answer with quotes above it. Pressing a quote opens the transcript at that line" />

Two fields are always there: search at the top of the sidebar, and the ask bar at the bottom of the page.

| | Search | Ask |
| --- | --- | --- |
| **How** | Type a word or a few | Type a question, then press Enter |
| **You get** | The meetings with those words, and the lines they are in | One to three sentences, each with the quotes it comes from, above the bar |
| **Takes** | No time: it follows your typing | 10 to 15 seconds in our tests, on 4 processor cores without a graphics card |
| **Needs** | Nothing | A [summary model](#summary-and-tasks), the same one that writes your summaries |

**Press any line or quote** to open that meeting at that place. The button at the top left brings you back to where you were.

### Search

<img src="media/search.gif" width="760" alt="While a word is typed in the sidebar, the meetings with it appear below, and one of them is opened at its line" />

- It looks in what was said, and in titles, names, summaries, tasks and decisions.
- Capitals and accents don't matter, and the start of a word is enough: `pric` finds *price* and *pricing*.
- With several words, a meeting needs all of them. If none has them all, you see the closest ones, and the app says so.
- Press Enter to see everything that was found in [All meetings](#all-meetings), with the words marked, and narrow it down by person and time.
- Ctrl+F, or Command+F on a Mac, goes to the field.

### Questions you can ask

The bar asks about what is on the page, and says so:

| You are looking at | It asks about |
| --- | --- |
| A call that is being recorded | That call, as far as it is written down: *What did I miss?* |
| A finished meeting | That meeting. If it has no answer, **Look in all meetings** asks the others |
| Anything else | All your meetings |

| To find out | For example |
| --- | --- |
| A fact | *How long must we keep the logs?* |
| A decision | *What did we decide about pricing?* |
| Your tasks | *What do I have to do this week?* |
| Someone else's | *What did Ken promise?* |
| A whole meeting | *What was the last meeting about?* |

You don't need the exact words: a question about *pricing* also finds *forty five dollars per seat*. If a later meeting changed
something, the later one should count, and with **Medium** it did in our tests.

**Good to know**

- Nothing leaves your computer. The model reads only the passages that fit your question, not every meeting.
- It is a small model and can be wrong, so check the quote. With **Medium**, 20 of 21 test questions about 44 meetings were answered right.
  **Low** sometimes gives an old price or date when a later meeting changed it. A sentence that matches nothing in your meetings is left out.
- If your meetings don't have the answer, it says so. It can also miss one that is there: try other words, or search.
- Each question stands alone. It doesn't remember the one before.
- *Yesterday*, *last week* and *last meeting* are understood in English only.
- During a call, the live text comes first. The answer is written beside it on computers with at least 12 GB of memory, with less of the processor, so it
  takes longer: 16 seconds in our test. If the live text falls behind, or the computer has less memory, the answer comes right after the call.
- A summary that is being written waits, and starts again after your question.
- Meetings without a transcript can't be found.

*These meetings are made up; the answer is what the model wrote. While it reads, the film runs four times as fast: the wait was 6 seconds.*

## Hear a line again, and correct a name

**Shipped December 25, 2026**

<img src="media/correct.gif" width="760" alt="A line is clicked and played. Then the name Speaker 1 is pressed, Priya Shah is typed, and both lines of Speaker 1 change" />

Not sure what was said, or who said it? In a finished meeting, press **Transcript**.

| To | Do this |
| --- | --- |
| **Hear a line** | Click its text, or ▶ beside it. It stops at the end of the line. Click again to stop earlier |
| **Correct a name** | Press the name above the text, then pick someone from the call or type a name |
| **Correct one line** among several from the same person | Point at the line and press the pencil |
| **Take it back** | Press **Undo** at the bottom, until you leave the meeting or correct another name |

**Here, or everywhere.** You choose each time. **Change all 12 of Speaker 2** gives a voice its real name throughout the meeting. **Change this
line** is for a line that went to the wrong person.

**What changes with the name:**

- **The transcript**, in the app and in `transcript.md` and `transcript.json`. Notes that you added to `transcript.md` stay.
- **The tasks:** those from the corrected lines move to the right person. If you changed the name everywhere, all of that person's tasks move, and
  the summary's text gets the new name too.
- **A summary that is still being written** gets the new name when it is ready.
- **`minutes.md`**, unless you have changed that file yourself, for example by ticking off tasks. Then it keeps the old name, and the app says so.

To have the whole summary made again from the corrected transcript, press the three dots at the top, then **Write the summary again**.

It works for older recordings too, from [All meetings](#all-meetings). The sound is played from the meeting's folder on your computer, and what you
play never ends up in a recording: it stops when a recording starts.

**Limits today:** a line can't be split, so if two people share one, it gets one name. Each line plays only its own side of the call: your
microphone or the others. A corrected voice is not recognised in the next meeting. If you delete or move the sound files, lines can no longer be played.

*The two people in this GIF are real, reading for [LibriSpeech](https://www.openslr.org/12) (CC BY 4.0). The name is made up.*

## Two speech models for English

**Shipped December 25, 2026 · Updated December 27, 2026**

<img src="media/speech.gif" width="760" alt="The speech model for English is changed from Most accurate to Light" />

The [setup](#guided-setup) asks once, and **Settings** has it later under **Speech model for English**. There you choose which model writes down English calls. Both run on your own computer, without a
graphics card.

| | Model | Download | Processor, for one side of the call | Memory | Mistakes: US call, Indian call |
| --- | --- | --- | --- | --- | --- |
| **Most accurate**, for most people | NVIDIA Nemotron Speech Streaming | 464 MB | Half a core | 1.0 GB | 12.6%, 12.8% |
| **Light** | X-ASR | 134 MB | A fourteenth of a core | 0.4 GB | 11.5%, 15.4% |
| *Until now* | NVIDIA Nemotron 3.5 | 475 MB | Half a core | 1.0 GB | 15.8%, 16.0% |

Mistakes are words that were wrong, missed or added, in two recorded company calls of just over an hour: one from the US with 18 speakers,
one from India. The light one did best on the US call, and the most accurate one was clearly better with Indian accents.

- **It starts with the most accurate one,** except on a Mac with an Intel processor, where that one can't keep up. Take the light one if your computer is slow or gets hot, or if the text often comes late. If it can't keep up in a
  call, [the light one takes over by itself](#live-text-on-slower-computers).
- **Another one is fetched in the background.** You can keep recording with the one you have until the new one is ready.
- **If you used OpenDebrief before,** your model keeps working. **Get the better one** in **Settings** downloads the new one when you want it.
- **For other languages,** and with **Detect it**, the app uses Nemotron 3.5, which knows them all. It is downloaded when you first choose
  another language.

**Clear speech is no longer skipped.** The part of the app that listens for pauses could take clear talk for silence, whichever model was
in use. In one of these calls it lost about 45 seconds in a row that way. Now the app also goes by how loud the talk is, so such a
stretch is written down.

**Limits today:** compared on two recorded calls, played faster than real time. Not yet confirmed on real calls or on an ordinary laptop.

*This GIF is the real app, with both models already downloaded.*

## Summary and tasks

**Shipped December 24, 2026 · Updated December 28, 2026**

<img src="media/summary.gif" width="760" alt="A finished meeting shows its key highlights as bullet points, with the tasks of each person beside them. Pressing a quote opens the transcript beside it at that line" />

When the meeting ends, OpenDebrief writes its key highlights as bullet points, what was decided, and who has to do what. You press nothing.
Tasks stand under the person who has to do them, with yours first.

- **Your own notes first:** what you [jotted down during the call](#your-own-notes-during-the-call) gets more room, and an answer of its own.
- **Highlights from start to end:** the points follow the meeting, and the small time after a point opens that line in the transcript.
- **Every task shows its source:** press the quote under a task to see that line in the transcript.
- **Never a guessed owner:** if the call doesn't make clear who does it, the task stands under "No owner yet".
- **Dates** are kept as they were said, such as "by Friday".
- **Long meetings** are read in parts of about ten minutes, so a call of an hour or more works too.
- **Older recordings too:** open one from [All meetings](#all-meetings), and its summary is written by itself. A summary from before the
  highlights shows its sentences as bullet points; **Write the summary again**, behind the three dots, makes real highlights of it.
- **Somebody has to write it:** until you have chosen one of the three models below or [your coding agent](#let-your-coding-agent-write-the-summary), nothing can be written, and the app asks.
- **It never slows a call down:** the summary waits while you record, and carries on after you closed the app and opened it again.

With a model on your own computer, nothing from the meeting leaves it. With [your coding agent](#let-your-coding-agent-write-the-summary), the transcript goes to the company behind its
AI model. You choose the first time, and can change it later:

<img src="media/models.png" width="500" alt="Who writes the summary and tasks: a coding agent such as OpenCode or Claude Code, or a model on this computer" />

| | Model | Download | Computer's memory | In our test calls |
| --- | --- | --- | --- | --- |
| **Low** | Qwen3.5 2B | 1.3 GB | 8 GB | Found 6 of 10 tasks in a short call and 3 of 7 in the long one, which took 9 minutes |
| **Medium**, for most people | Gemma 4 E2B | 3.3 GB | 8 GB | Found 9 of 10 tasks in a short call, and 4 of 7 in a call of 42 minutes, which took 4 minutes |
| **High** | Gemma 4 E4B | 5.2 GB | 16 GB | Found 8 of 10 and 6 of 7, but listed more that weren't tasks. The long call took 11 minutes |

The times are from a computer with four processor cores and no graphics card. A graphics card is used if there is one, but not on a Mac with an Intel processor.

A small model makes mistakes: it can miss a task or list a remark as one. [Discard](#discard-a-task) what isn't one, and check the tasks before you send them to anyone, also when you
[make Jira tickets of them](#jira-tickets-from-tasks).

## Windows, macOS and Linux

**Shipped December 24, 2026 · Updated December 25, 2026**

<img src="media/linux.gif" width="760" alt="OpenDebrief on a Linux desktop writes down a call, with the floating recorder at the bottom of the screen" />

Everything on this page works on all three systems, except where it says otherwise.

| | Needs |
| --- | --- |
| Windows | 64-bit Intel or AMD |
| macOS | Apple silicon (M1 or newer) or an Intel processor, macOS 14.4 or newer |
| Linux | 64-bit Intel or AMD, PulseAudio or PipeWire, and Ubuntu 22.04, Debian 12 or newer |

### Install on Windows

1. Download [OpenDebrief-win-x64.zip](https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-win-x64.zip).
2. Right-click it, choose **Extract All**, and wait until it finishes. Then run `OpenDebrief.exe` from the new folder. It isn't signed yet, so Windows may
   warn you.

### Install on macOS

1. In the Apple menu, open **About This Mac**. If it says **Chip**, download
   [OpenDebrief-mac-arm64.dmg](https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-mac-arm64.dmg).
   If it says **Processor** with Intel, download
   [OpenDebrief-mac-x64.dmg](https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-mac-x64.dmg).
2. Open it and drag OpenDebrief to Applications.
3. Open OpenDebrief. It isn't signed with an Apple developer certificate yet, so macOS stops it the first time. Go to System Settings,
   Privacy & Security, and press **Open Anyway**.
4. The first time you start a recording, macOS asks for three things: the **microphone** (you), **system audio recording**
   (everyone else) and **Accessibility** (the names in the call window).

After you replace the app with a newer build, macOS no longer trusts the old Accessibility entry. Remove OpenDebrief from that list and
add it again.

### Install on Linux

- **Ubuntu and Debian:** [OpenDebrief-linux-x64.deb](https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-linux-x64.deb). Install it with `sudo apt install ./OpenDebrief-linux-x64.deb`, then open
  OpenDebrief from your apps.
- **Others:** [OpenDebrief-linux-x64.tar.gz](https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-linux-x64.tar.gz). Unpack it and run `opendebrief`.

Browsers and call apps show their names only if the desktop's accessibility setting was on when they started. OpenDebrief turns it on
when it opens. So after you open OpenDebrief for the first time, close and reopen your browser or call app once. Ubuntu and other desktops
that keep their settings with dconf remember it after a restart. On any other desktop, open OpenDebrief before your browser.

**On a Mac with an Intel processor** OpenDebrief starts with the [light speech model](#two-speech-models-for-english) for English, because
the most accurate one falls behind there. Languages other than English only have the bigger model, so their text can come late too.
Nothing is lost: the rest is written after you press Stop. The summary takes longer as well.

**Limits today:** tested automatically on made-up calls on each system, not yet confirmed on real calls. On Linux desktops that use
Wayland, a quick click right on the floating recorder's dots does not reach the app below; clicks around them do. On a Mac,
a browser shows OpenDebrief its page only a few seconds after you start listening, so the first line can get a wrong name.

*The GIF is the packaged Linux app on a virtual desktop. Names are missing because no call window was open.*

## All meetings

**Shipped December 24, 2026 · Updated December 26, 2026**

<img src="media/history.gif" width="760" alt="A long list of meetings by week and month is scrolled, narrowed down to those with Ken Ito, then to those with the word passwords, and one opens at that line" />

**All meetings**, in the sidebar, lists everything you have recorded, newest first, by week and month. It is made for hundreds of them.

- **Narrow it down** by a word, by a person, by a week or month, or by all three. **Show all** takes that back.
- **Go back** with the button at the top left, which says where it leads. **Alt+Left**, or **Command+[** on a Mac, and the back button of a
  mouse do the same.
- **Each row** shows the meeting's title, a sentence about it, when it started, how long it is up to the last word, and who was heard.
  Without a title it shows how the talk began. The newest eight are in the sidebar too.
- **Open one** to read its [summary and tasks](#summary-and-tasks) and its transcript. The time beside each name counts from the start of the recording. [Click a line](#hear-a-line-again-and-correct-a-name)
  to hear it. **Open the folder**, behind the three dots, takes you to its files, and [**Share**](#export-to-word-and-pdf) makes a Word file or a PDF of it.
- **Search them, or ask a question** about all of them: [how](#search-and-ask-your-meetings).
- **Older recordings are there too.** The list is read from the meetings' folders, so it also has those from before this feature. [Delete](#delete-a-meeting)
  or move a folder, and the meeting leaves the list. Rename it, and it stays.
- **Recordings that broke off** are listed as well. [Write the transcript](#write-a-transcript-again) turns their sound into text.
- **Recordings from elsewhere** can join the list: [how](#bring-in-a-recording).

**The title is the scheduled one**, read from the call window while you record, so no calendar sign-in is needed. It also heads the
transcript and is saved in it.

| Call app | When there is a title |
| --- | --- |
| Microsoft Teams | Scheduled meetings. A call with one person is titled with their name, so it goes by its date and time |
| Google Meet | Calls from a calendar event, or that were given a name. Otherwise the tab shows only a code like `abc-defg-hij` |
| Zoom | Only when Zoom shows the title in its window. Often it shows just "Zoom Meeting" |

Recordings made before titles were added don't get one. The folder on your computer keeps its date and time as its name.

**Limits today:** titles have been tested on made-up call windows, not yet on real calls. Meetings that you move out of OpenDebrief's folders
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
- **Close it:** closing only hides it, and the recording goes on. **Show floating recorder**, on the page of the call, brings it back.
- **Move it:** open it and drag it anywhere. Its place is remembered. Dropped near the bottom middle, it goes back there.
- **It says when it [started by itself](#starts-and-stops-with-your-calls):** it opens for six seconds, with **Stop** at hand.
- **It says how it ended:** "Finishing the transcript", then "Transcript saved". If the recording stops by itself, it says so and stays
  until you close it.

If you share your whole screen, others see it too.

*The recorder in this GIF is real. The screen behind it is drawn.*

## Live view

**Shipped December 24, 2026 · Updated December 28, 2026**

<img src="media/live.gif" width="760" alt="The globe is pressed, the sidebar folds, and the globe ripples as people talk, with their words in large letters below. Then the transcript opens on the right" />

The window changes with the meeting:

1. **Before:** a globe of light, made of two thousand points that ripple slowly. Press it to start. It isn't listening yet. It turns faster while the app
   gets ready.
2. **During:** what is being said, in large letters under the name of the person who says it, and the line before it. On top are the call app, how many
   people are in the call and who is talking. The globe follows the real sound: teal when you talk, violet when the call does, and wilder when it is
   louder. So you can see at once that both are heard. **Transcript** opens the whole text beside it, and **Note** [your own notes](#your-own-notes-during-the-call). Press either again to close it.
   The bar below has **Stop** with the time, and takes [questions about the call](#questions-you-can-ask).
3. **After:** the [finished meeting](#a-sidebar-and-one-bar-to-ask-in), with its summary, tasks and transcript.

<img src="media/home.gif" width="500" alt="The home page: a turning globe of light with the words Press to listen, the sidebar on the left and the ask bar below" />

If your system is set to reduce motion, the globe doesn't turn or ripple. It only grows, shrinks and changes colour with the voices.

## Voices told apart

**Shipped December 24, 2026**

<img src="media/voices.gif" width="760" alt="Two people take turns, and their lines are labelled Speaker 1 and Speaker 2" />

When the call window gives no name, OpenDebrief goes by the sound of each voice. People on the other side become **Speaker 1**,
**Speaker 2** and so on, in the order they first speak, and keep their number for the whole call.

- **Live:** the label can come a second or two after the words. Until then the line says "Other side".
- **Mid-sentence:** a line is cut at the word where the voice changes, even without a pause.
- **With names:** a name from the call window always wins. Once someone has been named for about four seconds, their voice keeps that
  name, also while the window is minimised, and their earlier lines get it too.
- **Long calls:** the voice model's memory has a fixed size, so it needs no more after an hour than at the start.
- **Private:** it runs on your computer, and voices are forgotten when the recording ends. The same person can have another number
  in the next call.

It uses about 300 MB of memory and, on a 2.3 GHz server processor, about a fifth of one core.

**Limits today:**

- Up to eight people on the other side.
- Two people talking at once, or two very similar voices, can get the wrong label.
- When someone speaks for the first time, their first second can go to the person before them.
- People who share your microphone are all "You".

In a 62-minute test call put together from recordings of seven real people, 984 of 988 turns got the right voice. Nobody talked over
anyone there, so expect more mistakes in real calls. After the call you can [give a voice its name](#hear-a-line-again-and-correct-a-name).

*The two people in this GIF are real, reading for [LibriSpeech](https://www.openslr.org/12) (CC BY 4.0).*

## Speaker names

**Shipped December 24, 2026 · Updated December 28, 2026**

<img src="media/names.gif" width="760" alt="Finished lines get the names Priya Shah and Tom Berg" />

Your lines say "You", because your microphone is a track of its own. For everyone else, OpenDebrief reads the call window through
the system's accessibility features, the same ones a screen reader uses, and sees whom the call app marks as talking.

- **Never a guess:** a line gets a name only when one person was marked for most of it, or when the call has just one other person.
  Otherwise it goes by the [voice](#voices-told-apart).
- **One name for each person:** it is written the way the call app writes it, also "Rao, Meera (Contractor)". When the app shows a
  shorter form for a while, such as "Rao" or "Meera Rao", those lines get the full name as well. If a short form fits two people, it stays as it is.
- **Two people without a pause:** the line is cut where the speaker changes.
- **While a line is being spoken** the name can still be missing. It comes when the line ends at the latest.
- **Only your call is read:** the app looks only at the call app that is using the microphone.

For names to work:

- Type your name as Teams or Zoom shows it.
- Keep the call window open, not minimised. For Google Meet, keep its tab in front.

| Call app | Where |
| --- | --- |
| Microsoft Teams | The desktop app (Windows, macOS), or Chrome, Edge, Brave or Firefox |
| Zoom | The desktop app |
| Google Meet | Chrome, Edge, Brave or Firefox |

<img src="media/onename.gif" width="760" alt="A call with one person. Teams shows the name Rao, Meera (Contractor) in two ways, and every line and the talk time have that one name" />

*A made-up Teams call in which the name comes from the window's title at first, and then from the person's tile.*

**Limits today:** this has been tested automatically only on made-up call windows. Names are not read from other call apps, such as Discord
or Slack: there, people are told apart by voice. If
names are missing, `log.txt` in the meeting's folder shows why. After the call you can [correct any name](#hear-a-line-again-and-correct-a-name).

## Live transcript

**Shipped December 24, 2026 · Updated December 25, 2026**

<img src="media/names.png" width="760" alt="A transcript with a name and a time on each line" />

Text appears a second or two after someone speaks. Grey text is still being heard and can change; white text is final. Each line shows
who spoke and when.

**Spoken language:** choose what your calls are in, before you start. Your choice is remembered. On an English computer it starts as
English, on any other as **Detect it**. Choosing is safer: left to detect it, the model can take accented English for another language
and lose most of the words. For a call in several languages, use **Detect it**.

Quiet voices are written down too, clear speech is no longer taken for a pause, and a short break in the sound no longer costs the words around it. Very quiet or unclear words can
still be missed or misheard.

A line ends after a pause of about a second. Someone who never pauses still gets a new line at the end of a sentence after 12 seconds,
or after 25 seconds at the latest, always between two words.

If the computer can't keep up, the window says how many seconds behind it is, and in English [the light model takes over](#live-text-on-slower-computers). [Nothing is lost](#nothing-missed): the rest is written
after you press **Stop**, however long it takes.

## Two sound tracks and echo removal

**Shipped December 24, 2026**

<img src="media/echo.svg" width="100%" alt="The call sound is taken out of the microphone. What is left is you, and the call sound itself is everyone else" />

The microphone and the computer's sound are recorded apart, so your words never mix with the call's.

Without headphones, your microphone also hears the call from your speakers. OpenDebrief takes that sound out before it writes your words.
If some still gets through, a line of yours that repeats what the call just said is dropped. Headphones still give the best result.

The computer's sound means all of it: music or a video that you play during the call ends up in the transcript too.

## Speech model on your computer

**Shipped December 24, 2026 · Updated December 27, 2026**

<img src="media/setup.gif" width="460" alt="The speech model downloads while the setup asks its questions, and then the app is ready" />

The first time, the [setup](#guided-setup) downloads them while you answer its questions. You get two models, one for speech and one for voices: 532 MB together, and about two minutes to
unpack. With the [light speech model](#two-speech-models-for-english) it is 202 MB. If you choose the most accurate one, the light one (134 MB) follows later, in the background. They come from
GitHub. OpenDebrief uses the network only to download models: these, and a [summary model](#summary-and-tasks) from Hugging Face if you
choose one.

- If the connection breaks or goes silent for a minute, the app makes a new one and carries on from there. If that brings nothing either, it
  says so, and you can press the button again later without losing what you have.
- Each file is checked before it is used. One that isn't exactly the expected file is deleted.
- Your company's proxy settings apply. If the download is blocked, the app names the addresses that IT needs to allow.

- If only the voice model can't be downloaded, you can still record. The app offers it again at the next start.

The speech model is NVIDIA's Nemotron Speech Streaming for English, or [X-ASR](#two-speech-models-for-english) if you choose the light one,
and NVIDIA's Nemotron 3.5 for other languages. The voice model is NVIDIA's Nemotron 3 Diarization. All are compact versions that run on the processor. No graphics card is needed.

*In this GIF the end of the download is sped up.*

## A folder for each meeting

**Shipped December 24, 2026 · Updated December 26, 2026**

<img src="media/saved.gif" width="760" alt="After Stop, the finished meeting opens and says in which folder it is saved, while its summary is being written" />

Each meeting gets a folder in `OpenDebrief` in your Documents, named after the date and time. **Open the folder**, behind the three dots of a meeting, takes you there.

| File | What is in it |
| --- | --- |
| `transcript.md` | The transcript, to read or paste |
| `transcript.json` | The same, with exact times, for other programs |
| `minutes.md`, `minutes.json` | The summary, decisions and tasks, to read or for other programs |
| `email.json` | The [follow-up email](#follow-up-email), once you have changed or opened it |
| `notes.json` | [Your own notes](#your-own-notes-during-the-call), if you wrote any |
| `tickets.json` | The Jira tickets made from the tasks, if there are any |
| `done.json` | The tasks you have ticked in [a brief](#a-brief-before-each-meeting), if there are any |
| `me.ogg`, `them.ogg` | Your microphone, and the computer's sound (`.m4a` on a Mac) |
| `earlier` | The transcript and summary from before, if you had it written again |
| `call-window.json` | Who was in the call and who was talking, moment by moment |
| `log.txt` | What happened, and the shape of the call window with names blanked out |

<img src="media/fallback.png" width="760" alt="A message says that the meeting is saved in another folder" />

Windows' Controlled folder access, a Mac's privacy settings and some security software can stop new apps from saving in Documents. Then the meeting goes to
`OpenDebrief` in your user folder, or to the app's own data folder if that is blocked too, and the window says where.

*These GIFs were made on Linux, so their paths look different from yours.*

## Keeps going when something breaks

**Shipped December 24, 2026 · Updated December 25, 2026**

<img src="media/resilience.svg" width="100%" alt="If the recorder crashes it starts again, if the speech engine crashes the sound is still recorded, if the voice model crashes the text goes on, if the microphone is unplugged another one is used, a slow computer finishes the text later, and if the app is closed the meeting is saved first" />

- The transcript is written again after every line and the sound about every second, so a crash costs very little.
- When a busy computer breaks up the call's sound for a moment, the voices are still told apart: the tiny gaps are filled before OpenDebrief compares voices.
- When a call app on a Mac is too busy to answer at once, OpenDebrief waits a little and asks again, so that names keep coming.
- The recorder starts again by itself, up to three times, and the parts become one file.
- If something is missing, such as a microphone or the computer's sound, the window says so and the rest goes on.
- If the app was only partly unpacked and its recorder isn't there, it says which file is missing, where it should be, and what to do.
