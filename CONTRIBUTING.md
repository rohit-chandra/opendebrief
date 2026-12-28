# Contributing

## Set up

You need Node.js 22.

```sh
npm ci
npm test              # unit tests
npm run check         # types
npm run e2e           # the real app on a made-up call, on any system
E2E_CALL=test/voices npm run e2e   # the same on two real people, told apart by voice
E2E_CALL=test/words npm run e2e    # a call full of names and jargon, with the user's own word list
npm run e2e:guide     # the guided setup, without a connection: no models needed
npm run e2e:jira      # Jira tickets, with a made-up Atlassian: no models needed
npm run e2e:assistants  # an AI assistant looks something up: no models needed
npm run e2e:export    # Word and PDF files from made-up meetings: no models needed
OPENDEBRIEF_MODELS=FOLDER npm run e2e:login   # opening with the computer: the switch, and a start without a window
npm run e2e:summary   # highlights and tasks of a saved meeting, by themselves: needs OPENDEBRIEF_MODELS with the medium summary model
npm run e2e:email     # the follow-up email: no models needed
npm run e2e:delete    # deleting a meeting, into this computer's real trash: no models needed
npm run e2e:brief     # the brief before a meeting, with a made-up Microsoft: no models needed
npm run package:win   # the Windows app, made on Linux: needs Rust, CMake, unzip and mingw-w64
npm run package:linux # the Linux app: needs Rust, CMake, unzip, libpulse-dev, and dpkg-deb for the .deb
npm run package:mac   # the Mac app for Apple silicon, on a Mac: needs Xcode's command line tools
npm run package:mac-intel   # the same for Macs with an Intel processor
```

`E2E_SLOW=200 npm run e2e` plays a computer that is too slow, to check that no text is lost.
With `E2E_TAKEOVER=1` too, the light speech model must take over during the call (needs both models in `OPENDEBRIEF_MODELS`).

`npm run e2e` downloads the models (532 MB) each time. Set `OPENDEBRIEF_MODELS` to a folder that already has them to skip that:
the app keeps its own in `models` in [its data folder](docs/architecture.md#what-is-stored-and-where).

The repository uses git's SHA-256 object format, so clone it with git 2.42 or later, and in CI use `git clone` instead of
`actions/checkout`.

## Write the pull request

A reviewer should understand a pull request in one scroll, before reading any code. These skills say how, and every pull request
follows them. AI agents read them first; people can too:

- [`pr`](.claude/skills/pr/SKILL.md), by Matt Pocock, gives the sections: **Summary**, **Evidence** and **Merge Danger**.
- [`visual-pr`](.claude/skills/visual-pr/SKILL.md), by Cristian Crețu, says what goes in them: a summary of 120 words at most, before and
  after pictures with captions, edge cases, and scripts that make the pictures.
- GitHub's Awesome Copilot also has a plugin called `visual-pr`. Its four skills are about the pictures themselves:
  [`pr-screenshots`](.claude/skills/pr-screenshots/SKILL.md) for placing them, and, when you need them,
  [`ui-screenshots`](.claude/skills/ui-screenshots/SKILL.md) for taking them,
  [`image-annotations`](.claude/skills/image-annotations/SKILL.md) for pointing at what changed, and
  [`screen-recording`](.claude/skills/screen-recording/SKILL.md) for GIFs.

[The template](.github/pull_request_template.md) puts them together. Where the skills disagree with each other or with this
repository, these rules win:

1. **Sections:** use the template's. The figures and the table of edge cases that `visual-pr` describes go under Evidence.
2. **No Mermaid**, also in descriptions. Use a small tree, a `diff` block, a table or a picture.
3. **The main before and after stay visible**, not folded away. When the change is hard to spot, point at it with
   `image-annotations`, but never draw on the pictures in `docs/media`. Take screenshots at double size, so that they stay sharp.
4. **Pictures from `docs/media`:** most changes to the app already have one there. Link the old one and the new one by commit, so
   that both stay as they were: `https://raw.githubusercontent.com/rohit-chandra/opendebrief/<full commit>/docs/media/<file>`,
   with the newest commit of `main` for before, and the pushed commit of your branch for after.
5. **Pictures only the pull request needs:** paste them into the description on github.com, or use `gh` 2.99 or later with
   `--attach`. Neither works in Claude's cloud sessions. There, show pictures from `docs/media`, and describe the rest in a table or
   a `diff` block. Don't commit pictures only for a description.
6. **One-way doors here:** anything that publishes a build, changes how recordings are saved or read, or deletes a user's files.
7. When the pull request changes, update its description too, then read it back from GitHub and check
   that each picture is still there: cloud sessions can turn a picture into plain text.

The skills are unchanged copies. To update one, copy it again and change its commit in `THIRD_PARTY_NOTICES.md`.

## Keep the tests fast

A branch is tested on Windows, Linux and a Mac with an Intel processor, in about 10 minutes. A Mac with Apple silicon is tested on
`main`, before the Mac and Linux downloads are published, because GitHub often has none free. CI skips a system whose app has
already passed with the same files ([how](docs/architecture.md#tests-and-builds)), so:

1. Collect fixes and push them together. A new push cancels the running test and starts it again.
2. Bring in `main` once, right before merging, not each time it moves. Then `main` has the same files as your branch, and the apps
   you tested are published without another test.
3. If a change is only for Apple silicon, test it there before merging: Actions, "Mac and Linux apps", "Run workflow", your branch,
   `mac-arm64`. Starting a workflow by hand always tests, even what has passed.
4. After merging, look at the run on `main`. If it found no free Mac, nothing new was published: re-run only the failed jobs.

## Keep the docs current

Each pull request that changes the app updates the docs in the same pull request:

1. **`docs/features.md`**: add or change the feature's section. Say what it does, how to use it and what it can't do yet, and
   show it with a GIF.
2. **`README.md`**: if it is a new feature, put it first under "Recently shipped" and delete the last one, so there are always
   five. Its full section stays in `docs/features.md`. If another pull request merged first, keep both and drop the oldest.
3. **`docs/architecture.md`**: update it when a process, a file, a message, a download or a saved file changes. Most new features
   do at least one of these. Change its "Last updated" date too.
4. **Models**: if the app uses a new or different model, change the "Models" table in `README.md`: what it does, its name with a
   link, the size of its download, and its license.
5. **Dates**: under the feature's heading in `README.md` and `docs/features.md`, write the day it ships, in New York time:
   `**Shipped December 24, 2026**`. If the pull request merges on a later day, correct the date before merging. When a
   shipped feature changes, keep its date and add the new one: `**Shipped December 24, 2026 · Updated January 8, 2027**`.
6. Run `npm run docs:check`. It finds broken links, missing pictures, missing or wrong dates, and a wrong number of recent features.

CI runs the same check on each pull request, and fails if `src/`, `ui/` or `native/` changed and the docs did not. For a change
nobody would read about, such as a refactoring, write `Docs not needed: why` in the pull request's description.

### Draw the diagrams

The diagrams and the download buttons are drawn by `scripts/docs/diagrams.mjs`, so that they all share one style. Don't use Mermaid.
Change the drawing at the end of that file, run `npm run docs:diagrams`, and look at the SVG files in a browser.

### Make the GIFs

The GIFs and screenshots in `docs/media` are of the real app with the real models, on the same calls as `npm run e2e`. Don't draw
or edit them. The script needs `ffmpeg`:

```sh
npm run docs:media -- live floating     # only these pictures
npm run docs:media                      # all of them
```

On a machine with no screen, put `xvfb-run -a -s "-screen 0 3200x2000x24"` in front. Make only the pictures your change affects,
because each one adds to the repository's size. Keep a GIF under 3 MB.

`linux.gif` shows the packaged Linux app on a virtual desktop. `scripts/docs/linux.mjs` makes it, and says how.

For a new feature, add its name to `NAMES` in `scripts/docs/media.mjs` and film it there: `film()` records a window and `gif()`
cuts a piece out. Then the next person can make it again.
