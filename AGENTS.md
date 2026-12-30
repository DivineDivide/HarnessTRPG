# AGENTS.md

## Checks

`npm run verify` runs them all, a line for each: format, types, build and unit tests at once,
then the site in real browsers. Run it before a pull request; a line that fails names the command
that runs it alone. CI runs the same ones. Writing a check, or one fails: read
`.claude/skills/testing/SKILL.md`.

**An agent on somebody's own computer leaves out `verify` and `e2e`**: the browsers make it too
slow to use. It runs `npm run lint`, `check`, `build` and `test`, and a cloud session runs the
browser part, as the `testing` skill says.

`npm run dev` serves the site and its Worker on http://localhost:7480. `npm run play` opens a room
to try by hand, its GM and a player side by side.

## Finding code

`npm run q shownTo` says where a name is, shows its code and lists who uses it: a function, type,
message, field or component. Ask it before reading a whole file. `npm run q` alone is the map: every
file and what it is for.

## Parts

Everything in a room is one kind of object, a `Thing`, in one tree. Nothing in the site knows a
game's rules: people apply them.

- **`packages/engine`** is what a sheet can do, with no page and no Worker in it: formulas,
  rules, dice text, layout, tables, Excel reading, and `sync.ts`, which finds and applies the
  difference between two states. It came from an older project, so its `Character` is our thing;
  `worker/sheet.ts` translates a room for it, and `worker/older.ts` makes a file of one of its
  documents or an Excel card.
- **`apps/web/worker`** is the room.
  - `tree.ts` holds the tree and every rule on who sees, opens, changes, takes and uses a
    thing. A thing is read only: `tree.edit(t)` gives the copy to change, and what is changed
    any other way is not saved, sent or undone.
  - `table.ts` answers what people send, and `view.ts` is what one person is sent. Neither
    needs Cloudflare to be tested.
  - `rows.ts` is what each person is sent of a table field's rows, and how a row follows the
    table it was taken from.
  - `play.ts` runs the rules a press or a turn sets off, and says who may know of it.
  - `drawn.ts` is a roll as the page draws it, and `talk.ts` what tells dice from words, for the
    page and the room both. A line is struck by its random id when it is taken back.
  - `given.ts` names what can be asked of a thing that has no field for it, such as its square
    or what is marked. A GM's formula reads a mark or a place only as far as every player who sees
    its thing knows of it, since it names the scene and not what is hidden there.
  - `room.ts` is the Durable Object around them: a row per thing, a row per change that also
    holds what takes it back, and the sockets. Each person gets only what changed for them.
  - `claude.ts` lets a person's own Claude in. It works on a draft: a list of the page's own
    messages, tried on a `twin` of the table by the same handlers, and landed as one step. It may
    hold only what `DRAFTED` lists, so a new message is refused there until someone adds it.
  - `here.ts` is who has what open, kept with each socket. Pointers go from page to page over
    Cloudflare Realtime (`pointers.ts`), and only where everybody here may look.
  - `routes/` is the addresses under `/api/`; `identity.ts` says who is asking.
  - `database.ts` makes the D1 tables: a change to one is a new step at the end of `STEPS`.
    `lobby.ts` is the lobby's copy of the rooms, written when someone comes or goes, never for
    what is played. `caps.ts` is what one stranger can cost the site.
  - Where a thing stands on its holder's sheet is the thing's own `spot` (`spots.ts`), so that a
    hidden one leaves no gap to notice.
- **`apps/web/src`** is the page: `Tree` on the left, a playground of `Window`s in the middle,
  `Detail` and the `Chat` on the right. `game.svelte.ts` is what they share, `connection.svelte.ts`
  the socket, `desk.svelte.ts` one person's own windows, kept in their browser and never sent.
  `files/` reads files into a room and writes them out: a room only ever receives our own form. What
  it saves is a `.trpg`, a zip of the room and of the files it names (`zip.ts`); another kind of
  file is another folder in `KEPT` (`worker/site.ts`).
- **`apps/mcp`** is the server that a person's Claude runs on their own computer to join a room: one
  file when it is packed, with nothing to install. `tools.ts` turns names into the room's messages,
  and `show.ts` a view into text. It knows no rule on who may do what: the room answers that.
  `load.ts` puts a list from a file into a table, `file.ts` reads it, and only from a campaign
  folder, which `folder.ts` makes.
- **`systems/*.json`** are the tables the site offers to start from, in the form a saved table
  has (`worker/system.ts`). `node scripts/coc7/make.mjs` makes both Call of Cthulhu ones from one
  structure and a list of words for each language, and `scripts/srd35` both 3.5 ones: change
  those, never the JSON.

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
| how a line of the chat is drawn         | `src/chat/`; the sign for a new phrase is in its `lines.ts`      |
| a part of the detail, which folds       | `src/sections/<Part>.svelte`, with its `order`, in a `Part`      |
| a part of the lobby                     | `src/home/<Part>.svelte`                                         |
| another language                        | `src/zh/` is the pattern; its name goes in `language.svelte.ts`  |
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
  shows it in its reader's language. An error passes on its `said`, never its `message`. A new
  phrase needs its Chinese in `apps/web/src/zh/`, by the words listed in its `index.ts`;
  `zh.test.ts` reads the code and names each phrase that has none.
- **A built-in field's name is English in the data only.** `BUILT_IN` in `worker/fields.ts` lists
  them. The page shows any field's name by `fieldName` or `fieldLabel`, never its bare `label`, and
  a phrase of the room's that holds one outside a `{field}` slot is listed in `src/named.ts`.
- **No browser-made controls.** Every input, list and tip wears the site's own style. Before
  changing what people see, read `.claude/skills/ui-design/SKILL.md`.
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
