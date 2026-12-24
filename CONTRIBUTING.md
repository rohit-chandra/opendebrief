# Contributing

## Set up

You need Node.js 22.

```sh
npm ci
npm test              # unit tests
npm run check         # types
npm run e2e           # the real app on a made-up call, on any system
E2E_CALL=test/voices npm run e2e   # the same on two real people, told apart by voice
npm run package:win   # the Windows app, made on Linux: needs Rust, CMake, unzip and mingw-w64
npm run package:linux # the Linux app: needs Rust, CMake, unzip, libpulse-dev, and dpkg-deb for the .deb
npm run package:mac   # the Mac app, on a Mac with Apple silicon: needs Xcode's command line tools
```

`npm run e2e` downloads the models (544 MB) each time. Set `OPENDEBRIEF_MODELS` to a folder that already has them to skip that:
the app keeps its own in `models` in [its data folder](docs/architecture.md#what-is-stored-and-where).

The repository uses git's SHA-256 object format, so clone it with git 2.42 or later, and in CI use `git clone` instead of
`actions/checkout`.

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
