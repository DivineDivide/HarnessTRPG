---
name: testing
description: |-
  Use when choosing, writing, running or fixing a check here: a unit test, a test of the real room, a browser story in e2e/checks, a test for a fixed bug, or a check that fails only sometimes or only on GitHub. Trigger on "add a test", "how do I verify this", "why did verify fail", "flaky", "write a browser check". Covers which layer a check belongs to, where the browser stories run (in the cloud, not on somebody's own computer), the helpers each has, and the traps of each.
---

# Testing: three layers

`npm run verify` runs all three. Each fact is checked once, at the first layer that can see it.

|          | 1. Format, types, build | 2. Unit tests                          | 3. Browser stories                        |
| -------- | ----------------------- | -------------------------------------- | ----------------------------------------- |
| Answers  | Does it fit together?   | Does this code do the right thing?     | Does it work for the people at the table? |
| Lives in | the toolchain           | `name.test.ts` beside `name.ts`        | `apps/web/e2e/checks/<topic>.ts`          |
| Never    | behaviour               | a page                                 | every variant of a rule                   |
| Run one  | `npm run check`         | `npx vitest run fields` in the package | `npm run e2e maps`                        |

A fixed bug starts as a check that fails, at the layer that could have seen it. Each part was right
and together they were wrong? That is layer 3, or the real room in layer 2.

## Where the stories run

The stories start a site and four Chromes, which makes the computer slow for whoever is using it.
So an agent on somebody's own computer runs layers 1 and 2 there and gives layer 3 to a cloud
session. That covers `npm run e2e`, `npx playwright test`, and `npm run verify`, which ends with them.

1. Here: `npm run lint`, `npm run check`, `npm run build` and `npm test` pass. Write the story too.
2. Commit, and push the branch: the cloud has only what is on GitHub.
3. Start one cloud session for the branch, not one per story. Its brief says:
   - which branch to switch to, since it may start on the default one, then `npm ci`;
   - what to run: `npm run verify`, or `npm run e2e maps` for one topic;
   - what each new story proves, and to read this skill when one fails;
   - to mend a story that looks too early, but only report a fault in the site;
   - to push what it changed, and report its branch, each check that failed and what was `not run`.
4. Merge the branch it names, and read its diff first.

- **A pull request is open?** GitHub runs every story on each push. Read that result and start no
  session, unless something failed there and needs repeated runs.
- **Already in the cloud?** Run them all where you are.
- **No cloud session to be had?** Run only the story you changed, `npm run e2e maps -- --workers=1`,
  and leave the rest to GitHub.
- **`POINTERS=1`** needs a key that only its owner's computer has: ask them before running it.

## Unit tests

- **A rule of the table** needs no Cloudflare: `Table.create(…)`, `join`, `handle(person, message)`,
  then look at `table.view(person)`. `worker/topics/kinds.test.ts` starts with the pattern to copy.
- **What only the real room does** (sockets, sleep, alarms, storage) goes through
  `worker/testing/pages.ts`, which runs it in Cloudflare's own runtime: `start()`, `room()`,
  `Page.open(room, 'bob')`, `page.send`, `page.until`, `sleep`, `ring`.
- **What somebody may not see** is checked in what they were _sent_ (`page.got`, or the view and the
  log line for that person), never on the screen alone. Look for the words themselves, and for what
  gives them away: a count, a gap, an empty message.

## Browser stories

A story is people doing something together: `person('bob', { w: 390, mobile: true })`, then `click`,
`type`, `drag`, `touch`, `key`. `make('carol', { system: 'mill-creek' })` makes the room, and
`?as=bob` opens it as Bob. Test accounts are carol (often the GM), alice, bob, dave and erin.
`e2e/lib.ts` holds every word there is.

| Word                        | For                                                                  |
| --------------------------- | -------------------------------------------------------------------- |
| `ok(what, pass, got)`       | what must never be, such as a refusal or a leak. It looks once.      |
| `soon(what, async () => …)` | what is on its way. It looks until it is so, or 10 seconds are over. |
| `person.settled()`          | after sending: the room has answered, and the others have heard.     |
| `person.quiet()`            | before counting messages: nothing has come for a while.              |

- Never use `soon` for what must not be: it would wait until the leak had gone by.
- Never wait a fixed time for something to arrive. A busy computer is slower, not wrong.
- `person.frames` is every message that page was sent. `person.at(…)` waits until a thing stands still.
- Stories share one site and database within a run. Find your own room, book or row by its name.
- `built.ts` is the only one on the built site, which has no test accounts: it writes people into
  the database.

## When a check fails

A story is run again where the stories run, above.

1. Run it alone: the failing line names the command. `SHOTS=1` keeps the pictures of every step in
   `apps/web/test-results`; a failure always keeps one of each page.
2. It passes alone? Run it twice at the same time. Most such failures are the
   check looking too early: `soon`, `settled` and `quiet` are the cure, not a longer wait.
3. It fails only on GitHub? That is Linux. Chrome there ignores a tap for half a second after a
   finger lifts while moving, and shortcuts read `Ctrl+Z`, not `⌘Z`.

`npm run e2e maps -- --repeat-each=3` puts three copies on one site, so `built` can't take it.
Three separate runs are three real rounds.

The stories need Chrome (`npx playwright install chromium` and `E2E_BROWSER=chromium` where there is
none) and the internet: three of them load Google's and Cloudflare's public sign-in scripts. Where
the room itself can't reach Cloudflare, as in a cloud session, what a visitor without an account
does is listed as `not run`, and the run is still green. GitHub always runs it.
`POINTERS=1` adds the checks of other people's pointers, which need a Realtime key in
`apps/web/.dev.vars`.
