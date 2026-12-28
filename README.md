<p align="center">
  <img src="docs/media/hero.png" alt="OpenDebrief: live meeting transcripts with speaker names. No bot in the call, and nothing leaves your computer" />
</p>

<p align="center">
  <a href="https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-win-x64.zip"><img src="docs/media/download-windows.svg" width="200" alt="Download for Windows" /></a>
  <a href="https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-mac-arm64.dmg"><img src="docs/media/download-macos.svg" width="200" alt="Download for Macs with Apple silicon" /></a>
  <a href="https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-mac-x64.dmg"><img src="docs/media/download-macos-intel.svg" width="200" alt="Download for Macs with an Intel processor" /></a>
  <a href="https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-linux-x64.deb"><img src="docs/media/download-linux.svg" width="200" alt="Download for Linux" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-38e8d4?style=flat-square&labelColor=0d1020" alt="MIT license" />
  <img src="https://img.shields.io/badge/runs%20on-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-36b5ff?style=flat-square&labelColor=0d1020" alt="Runs on Windows, macOS and Linux" />
  <img src="https://img.shields.io/badge/calls-Teams%20%C2%B7%20Zoom%20%C2%B7%20Meet-8b8cff?style=flat-square&labelColor=0d1020" alt="Teams, Zoom and Google Meet" />
  <img src="https://img.shields.io/badge/status-test%20app-b05cff?style=flat-square&labelColor=0d1020" alt="Status: test app" />
</p>

<p align="center">
  <a href="#recently-shipped">Recently shipped</a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#models">Models</a> ·
  <a href="docs/features.md">All features</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

OpenDebrief is an open source meeting assistant for Microsoft Teams, Zoom and Google Meet. It listens on your own computer, writes
down what is said while people talk, and puts names on the lines. When the meeting ends, it writes the key highlights and the tasks for each
person, laid out for the kind of meeting it was, with a model on your computer or with your own coding agent. It turns the tasks you approve into Jira tickets, and can draft the follow-up email. Later you can
search all your meetings, or ask them a question, also from OpenCode, Claude and other AI assistants. Before the next one you see what is still open. No bot joins the call.

> [!NOTE]
> This is an early test app for Windows, macOS and Linux. It checks two things on real calls: is the live transcript readable, and are the
> speaker names right?

## Recently shipped

The five newest features, newest first. [All features](docs/features.md) are explained in full.

<table><tr><td width="42%" valign="top">

### 1. Your coding agent writes it

**Shipped December 28, 2026**

OpenCode, Claude Code, Codex, Gemini, Devin, Hermes or another agent can write the summary and tasks with the model you use there. It also creates the Jira
tickets you approve, with its own Jira connection. [More](docs/features.md#let-your-coding-agent-write-the-summary)

</td><td>

<img src="docs/media/agent.gif" width="460" alt="OpenCode is chosen in Settings, writes the highlights and tasks of a meeting, and creates the approved Jira tickets" />

</td></tr></table>

<table><tr><td width="42%" valign="top">

### 2. Live text on slower computers

**Shipped December 28, 2026**

When your computer can't keep up with the most accurate speech model, the light one takes over in the middle of the call. The text catches
up, no words are lost, and your next calls start with it. [More](docs/features.md#live-text-on-slower-computers)

</td><td>

<img src="docs/media/takeover.gif" width="460" alt="The live text falls 21 seconds behind. Then the light speech model takes over, and the missing lines appear while the call goes on" />

</td></tr></table>

<table><tr><td width="42%" valign="top">

### 3. Key highlights, by themselves

**Shipped December 27, 2026**

Every recording gets its key highlights as bullet points, from the first subject to the last, with its tasks beside them. There is nothing to press, also
for older recordings: open one, and they are written. [More](docs/features.md#summary-and-tasks)

</td><td>

<img src="docs/media/summary.gif" width="460" alt="A finished meeting shows its key highlights as bullet points, with the tasks of each person beside them. Pressing a quote opens the transcript at that line" />

</td></tr></table>

<table><tr><td width="42%" valign="top">

### 4. Delete a meeting

**Shipped December 27, 2026**

Choose **Delete this meeting** behind the three dots, and its sound, transcript, summary, tasks and notes go together. They go to your
computer's trash, so you can still get them back. [More](docs/features.md#delete-a-meeting)

</td><td>

<img src="docs/media/delete.gif" width="460" alt="A meeting is opened and deleted behind the three dots, after a question, and the list no longer has it" />

</td></tr></table>

<table><tr><td width="42%" valign="top">

### 5. A sidebar, and one bar to ask in

**Shipped December 27, 2026 · Updated December 28, 2026**

A new look for the whole app. Your meetings are in a sidebar that folds away, each page shows one thing, and the bar at the bottom answers
questions about whatever you are looking at, also in the middle of a call. [More](docs/features.md#a-sidebar-and-one-bar-to-ask-in)

</td><td>

<img src="docs/media/layout.gif" width="460" alt="From the home page to all meetings, into one of them with its tasks and its Share menu, then its transcript opens on the right and the sidebar folds" />

</td></tr></table>

## Try it

1. Download it for [Windows](https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-win-x64.zip), a Mac with [Apple silicon](https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-mac-arm64.dmg) or
   [Intel](https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-mac-x64.dmg), or [Linux](https://github.com/rohit-chandra/opendebrief/releases/latest/download/OpenDebrief-linux-x64.deb). It is the newest build that passed its tests. The
   [releases page](https://github.com/rohit-chandra/opendebrief/releases/latest) shows its date.
2. Install and open it. It isn't signed yet, so Windows and macOS may warn you. The steps for [Windows](docs/features.md#install-on-windows),
   [macOS](docs/features.md#install-on-macos) and [Linux](docs/features.md#install-on-linux) say what to press.
3. Answer seven short questions: the language of your calls, the speech model, your name as Teams or Zoom shows it, which AI assistant
   may read your meetings, if any, who writes your summaries, your calendar, and what should happen by itself. The speech and voice models download meanwhile (532 MB, once, or 202 MB with the light speech model). With the most accurate one, the light one (134 MB) follows in the background, ready to take over.
4. Keep OpenDebrief open, minimised if you like, and join your call: it starts by itself. You can also press the globe.
   **Settings** has all your answers, and **Names and jargon** for words that are often misspelled. Headphones give the best result.
5. Keep the call window open, not minimised: that is where the names are read. For Google Meet, keep its tab in front.
   Each person has one name, written as the call app writes it. Without names, people are told apart by voice.
6. Something matters to you? Type a few words during the call, and the summary follows them up. Missed something? Ask in the bar at the bottom.
7. Leave the call, or press **Stop**. If you chose a summary model or your coding agent, the summary and tasks follow. **All meetings** keeps the summary
   and the transcript. Click a line to hear it, and press a wrong name to correct it.
8. Want the tasks in Jira? Press **Create Jira tickets** beside them and [sign in with your work account](docs/features.md#connect-jira-with-single-sign-on).
9. Want to share it? Press **Share** for [a follow-up email](docs/features.md#follow-up-email), or [a Word file or PDF](docs/features.md#export-to-word-and-pdf).
10. Weeks later, search in the sidebar, or ask in the bar at the bottom of any page. To ask from OpenCode, Claude, Codex or another
    assistant, [choose it in **Settings**](docs/features.md#ask-your-ai-assistant-about-your-meetings).
11. Connect your calendar in **Settings** to get [a brief before each meeting](docs/features.md#a-brief-before-each-meeting).
12. Have a recording from elsewhere? Drop the file on the window.

> [!IMPORTANT]
> Other people on the call are not told that you are recording, and OpenDebrief starts by itself unless you turn off **Start and stop with
> my calls**. Check your company's rules and the law where you are.

## How it works

<img src="docs/media/how-it-works.svg" width="100%" alt="Your microphone and the call sound become text and voices, the call window gives the names, and together they become lines with names, shown live and saved in a folder. After the call they become a summary with tasks, and answers to your questions" />

Everything in this picture runs on your computer, unless you let [your coding agent](docs/features.md#let-your-coding-agent-write-the-summary) write the summary: then the transcript
goes to the company behind its AI model. Only if you connect Jira, the tickets you approve go to your company's Jira
([what is sent](docs/features.md#if-something-goes-wrong)), and a [follow-up email](docs/features.md#follow-up-email) goes only where you send it. A connected calendar is only read. If you let an AI assistant read your meetings,
what it reads goes to [the company behind it](docs/features.md#ask-your-ai-assistant-about-your-meetings). [The architecture page](docs/architecture.md) explains each part.

## Models

Every model in this table runs on your own computer. No graphics card or account is needed; the summary uses a graphics card if there is one.

| Job | Model | Download | License |
| --- | --- | --- | --- |
| Speech to text in English, live, **most accurate** (for most people) | [NVIDIA Nemotron Speech Streaming EN 0.6B](https://huggingface.co/nvidia/nemotron-speech-streaming-en-0.6b), in a [compact 8-bit version](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models) | 464 MB, once | [NVIDIA Open Model License](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/) |
| Speech to text in English, live, **light** | [X-ASR](https://huggingface.co/GilgameshWind/X-ASR-zh-en), in a [compact 8-bit version](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models) | 134 MB, once | Apache 2.0 |
| Speech to text in other languages, live | [NVIDIA Nemotron 3.5 ASR Streaming 0.6B](https://huggingface.co/nvidia/nemotron-3.5-asr-streaming-0.6b), in a [compact 8-bit version](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models) | 475 MB, once | [OpenMDW 1.1](https://github.com/OpenMDW/openmdw) |
| Hearing when someone talks and pauses | [Silero VAD](https://github.com/snakers4/silero-vad) | 0.6 MB, in the same download | MIT |
| Telling voices apart, live | [NVIDIA Nemotron 3 Diarization](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-segmentation-models), compact 8-bit version | 68 MB, once | [OpenMDW 1.1](https://github.com/OpenMDW/openmdw) |
| Summary and tasks, **low** | [Qwen3.5 2B](https://huggingface.co/Qwen/Qwen3.5-2B), in a [compact version](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF) | 1.3 GB, once | Apache 2.0 |
| Summary and tasks, **medium** (for most people) | [Gemma 4 E2B](https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf) | 3.3 GB, once | Apache 2.0 |
| Summary and tasks, **high** | [Gemma 4 E4B](https://huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf) | 5.2 GB, once | Apache 2.0 |

One speech model is enough to record in English, and the light one follows by itself: [how the two compare](docs/features.md#two-speech-models-for-english). You also need only
one of the three summary models, or none if [your coding agent](docs/features.md#let-your-coding-agent-write-the-summary) writes the summary, and the app marks the one that fits your computer. It writes after the call, never during
it, and also answers your questions about past meetings. [How they compare](docs/features.md#summary-and-tasks).

The live speech models run with [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), telling voices apart with
[ONNX Runtime](https://github.com/microsoft/onnxruntime), and the summary models with [llama.cpp](https://github.com/ggml-org/llama.cpp).
Names use no model: they are read from the call window.

## Develop

`npm ci`, then `npm test`, `npm run check` and `npm run e2e` (a made-up call, on any system). [CONTRIBUTING.md](CONTRIBUTING.md) has the
rest, including how to update these pages and GIFs with each pull request.

## Credits

Parts come from [Yogurt](https://github.com/frigadehq/yogurt) and OpenHub Voice, both MIT. See
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). OpenDebrief is under the [MIT License](LICENSE).

<sub>The pictures show the real app and models on a made-up call with computer voices, and for the voices on two real people
reading ([LibriSpeech](https://www.openslr.org/12), CC BY 4.0). The text is what the model wrote,
mistakes included. In the first GIF the desktop is a virtual one. In the floating recorder's GIF, the screen behind it is drawn.</sub>
