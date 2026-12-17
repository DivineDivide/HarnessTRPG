# AGENTS.md

## Checks

CI runs `npm run lint` (prettier; `npm run format` fixes it), `npm run check`, `npm test`
and `npm run build`; run them before a pull request. `npm run dev` serves the site and its
Worker on http://localhost:7480.

## Finding code

Look a name up in its package's `.skeleton/api.md` before grepping: every file's
declarations with signatures and first doc line, component props and test titles. It is
gitignored; `node scripts/skeleton.mjs` writes it in under a second, and `--stale` says
which is out of date.

## Rules

- **It runs with nothing.** A fresh clone runs every command with no account, key or `.env`.
  Never add a required secret: a public value goes in `wrangler.jsonc`'s `vars`; raise
  anything else in an issue first.
- **Comments say why,** at under one line per four of code.
- **Tests sit beside the code** (`name.ts`, `name.test.ts`); a fix starts as a failing test.

## How work lands

- A session works in its own worktree, and runs `npm ci` there:
  `git worktree add .claude/worktrees/<slug> -b <area>/<slug>`.
- A commit's subject is `<area>: <what is now true>`, one purpose each; the areas are `web`,
  `docs` and `repo`.
- Everything lands by pull request with CI green. An agent never merges or deploys.
