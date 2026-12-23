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

## Parts

- **`apps/web/worker`** is the room. Everything in it is one kind of object, a `Thing`, in one
  tree: `tree.ts` holds the tree and every rule on who sees, opens, changes, takes and uses a
  thing. `table.ts` answers what people send and words each log line for each reader, and
  neither needs Cloudflare to be tested. `room.ts` is the Durable Object around them: its
  snapshot and log in SQLite, and its open sockets. `protocol.ts` is what the page and the
  room say to each other.
- **`apps/web/src`** is the page: `Tree` on the left, a playground of `Window`s in the middle,
  `Detail` and `Log` on the right. `game.svelte.ts` is what they share. `desk.svelte.ts` is
  one person's own windows, kept in their browser and never sent.
- **A kind changes only a thing's window** (`Body.svelte`), the fields it starts with and
  whether it starts closed. The tree and the detail are the same for all. A window reads some
  fields by name: `Columns`, `Rows` and `Picture` on a scene, `Picture` and `Text` on a note,
  `Dice` on a Move.
- **`dice.ts`** hands dice text to BCDice, which judges it on the room's own random numbers.
- **`systems/*.json`** are the tables the site offers to start from, in the form a saved table
  has (`worker/system.ts`). Nothing in the site knows a game's rules: people apply them.

## Rules

- **It runs with nothing.** A fresh clone runs every command with no account, key or `.env`.
  Never add a required secret: a public value goes in `wrangler.jsonc`'s `vars`; raise
  anything else in an issue first.
- **Comments say why,** at under one line per four of code.
- **What a person may not see never leaves the room.** A new message or log line goes through
  `Table.view` or `Table.tell`, and its test looks at what the other players were sent.
- **Rooms open only under `vite dev` until sign-in exists.** The page names its own test
  account (`/r/<id>?as=bob` opens a tab as Bob), so a built Worker answers
  every `/api/` call with a refusal.
- **Tests sit beside the code** (`name.ts`, `name.test.ts`); a fix starts as a failing test.

## How work lands

- A session works in its own worktree, and runs `npm ci` there:
  `git worktree add .claude/worktrees/<slug> -b <area>/<slug>`.
- A commit's subject is `<area>: <what is now true>`, one purpose each; the areas are `web`,
  `docs` and `repo`.
- Everything lands by pull request with CI green. An agent never merges or deploys.
