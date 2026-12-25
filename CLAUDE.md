# Working on OpenDebrief

- Every pull request that changes the app also updates `README.md`, `docs/features.md` and `docs/architecture.md`, with GIFs of
  the real app. How: "Keep the docs current" in `CONTRIBUTING.md`. CI fails without it.
- Before you write or edit any pull request description, read `SKILL.md` in `.claude/skills/pr`, `.claude/skills/visual-pr` and
  `.claude/skills/pr-screenshots`, and follow them, with the rules in "Write the pull request" in `CONTRIBUTING.md`.
- Document a feature as shipped only in the pull request that ships it, with the date it ships (New York time).
- The repository uses git's SHA-256 object format. Clone it; `git init` needs `--object-format=sha256`.
- Before you push: `npm run check`, `npm test`, `npm run docs:check`.
