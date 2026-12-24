# AGENTS.md

## Checks

`npm run verify` runs them all, a line for each: format, types, build and unit tests at once,
then the browser. Run it before a pull request; a line that fails names the command that runs
it alone. CI runs the same ones. `npm run dev` serves the site and its Worker on
http://localhost:7480.

The browser checks are the stories in `apps/web/e2e/checks`, on Playwright and the Chrome that
is installed. `npm run e2e maps` runs one, and `SHOTS=1` keeps its pictures in
`apps/web/test-results`. Every run starts a site of its own with an empty database, so many can
run at once, and none uses a Cloudflare account. In a check:

- `ok` looks once, and is for what must never be: a refusal, something a player may not see.
- `soon` waits for what is on its way. Never wait a fixed time for it: a busy computer is slower.
- `settled` and `quiet` come before counting what a page hears.

## Finding code

`npm run q shownTo` says where a name is, shows its code and lists who uses it: a function, a
type, a message, a field or a component, in TypeScript and in Svelte. Ask it before reading a
whole file. `npm run q` alone is the map: every file and what it is for. Both read the files as
they are, so nothing needs building first.

## Parts

Everything in a room is one kind of object, a `Thing`, in one tree. Nothing in the site knows a
game's rules: people apply them.

- **`packages/engine`** is what a sheet can do, with no page and no Worker in it: formulas,
  rules, dice text, layout, tables, Excel reading, and `sync.ts`, which finds and applies the
  difference between two states. It came from an older project, so its `Character` is our thing;
  `worker/sheet.ts` is the one place that translates.
- **`apps/web/worker`** is the room.
  - `tree.ts` holds the tree and every rule on who sees, opens, changes, takes and uses a
    thing. A thing is read only: `tree.edit(t)` gives the copy to change, and what is changed
    any other way is not saved, sent or undone.
  - `table.ts` answers what people send, and `view.ts` is what one person is sent. Neither
    needs Cloudflare to be tested.
  - `room.ts` is the Durable Object around them: a row per thing, a row per change that also
    holds what takes it back, and the sockets. Each person gets only what changed for them.
  - `here.ts` is who has what open, kept with each socket. Pointers go from page to page over
    Cloudflare Realtime (`pointers.ts`), and only where everybody here may look.
  - `routes/` is the addresses under `/api/`; `identity.ts` says who is asking.
  - `database.ts` makes the D1 tables: a change to one is a new step at the end of `STEPS`.
    `lobby.ts` is the lobby's copy of the rooms, written when someone comes or goes, never for
    what is played. `caps.ts` is what one stranger can cost the site.
  - Where a thing stands on its holder's sheet is the thing's own `spot` (`spots.ts`), so that a
    hidden one leaves no gap to notice.
- **`apps/web/src`** is the page: `Tree` on the left, a playground of `Window`s in the middle,
  `Detail` and `Log` on the right. `game.svelte.ts` is what they share, `connection.svelte.ts`
  the socket, `desk.svelte.ts` one person's own windows, kept in their browser and never sent.
- **`systems/*.json`** are the tables the site offers to start from, in the form a saved table
  has (`worker/system.ts`).

## Where new work goes

A feature is files of its own, so that two of them don't meet in one file:

| What                                    | Where                                                            |
| --------------------------------------- | ---------------------------------------------------------------- |
| something people can do                 | a handler in `worker/topics/<topic>.ts`; its name is the message |
| something seen live and never kept      | `worker/live/<topic>.ts`: who hears it; `game.hear` on the page  |
| what a kind of field does when typed in | `worker/kinds/<kind>.ts`                                         |
| how a kind of field looks               | `src/kinds/<kind>/Value.svelte`, and `Settings.svelte`           |
| a setting any field can have            | `src/settings/<Part>.svelte`, with its `order`                   |
| what a thing's window shows             | `src/bodies/<kind>.svelte`                                       |
| how a sheet is arranged                 | `src/sheet/`                                                     |
| a way to show a scene                   | `src/scene/`                                                     |
| a part of the detail                    | `src/sections/<Part>.svelte`, with its `order`                   |
| a part of the lobby                     | `src/home/<Part>.svelte`                                         |
| an address under `/api/`                | `worker/routes/<topic>.ts`                                       |
| how it all works for people             | a story in `e2e/checks/<topic>.ts`                               |

## Rules

- **It runs with nothing.** A fresh clone runs every command with no account, key or `.env`.
  Never add a required secret: a public value goes in `wrangler.jsonc`'s `vars`; raise
  anything else in an issue first.
- **A quiet room sleeps.** Cloudflare bills a room for as long as it can't. So nothing in
  `room.ts` or what it calls may leave a timer, an interval or an open fetch behind, a socket
  is taken with `ctx.acceptWebSocket` and never `accept()`, and whatever must outlive ten quiet
  seconds is in storage, not in a property. `sleep.test.ts` fails when a room can't sleep.
- **What a person may not see never leaves the room.** A change goes out through `view.ts` and
  a log line through `Table.tell`, and its test looks at what the other players were sent.
  Nor may its absence show: no counts, no numbers in order, no empty message. Whatever tells of a
  field (log, live, dice) asks `shownTo` in `worker/formulas.ts`.
- **The page never says who it is.** Its session cookie does. `/r/<id>?as=bob` opens a tab as the
  test account Bob under `vite dev` only, by `import.meta.hot`, which no build has. Never allow
  something in the Worker by `import.meta.env.DEV`, which a build can have.
- **A room has one alarm.** Set it through `wake(at)` in `room.ts`, never `setAlarm`.
- **Text is a phrase.** The page shows words through `t('…')`, and the room sends
  `say('adds {what} to {where}', {…})`, never finished English: the log is kept, and each page
  shows it in its reader's language.
- **No browser-made controls.** Every input, list and tip wears the site's own style: use
  `Select.svelte`, `Tip.svelte`, `.btn` and the variables at the top of `app.css`.
- **Changes wait, questions don't.** `game.send` keeps a change until the room is back;
  `game.ask` is for what means something only now, such as a roll.
- **Comments say why,** at under one line per four of code.
- **Tests sit beside the code** (`name.ts`, `name.test.ts`); a fix starts as a failing test.
  `room.test.ts` drives the real room in Cloudflare's own runtime.

## How work lands

- A session works in its own worktree, and runs `npm ci` there:
  `git worktree add .claude/worktrees/<slug> -b <area>/<slug>`.
- A commit's subject is `<area>: <what is now true>`, one purpose each; the areas are
  `web`, `engine`, `docs` and `repo`.
- Everything lands by pull request with CI green. An agent never merges or deploys.
