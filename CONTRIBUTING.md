# Contributing

Thanks for helping. In short: open an issue before anything bigger than a fix, keep each
pull request to one purpose, and run the checks before you push.

## Set up

Node 24 (`.nvmrc`), then:

```bash
npm ci
npm run dev      # the site and its Worker, http://localhost:7480
npm run play     # a room to try by hand: its GM and a player, side by side
npm test         # every package's tests
npm run check    # types, in every package
npm run lint     # formatting; npm run format fixes it
npm run e2e      # the site in a browser, which needs Chrome
npm run verify   # all of the above
```

Nothing needs an account, a key or a `.env`. If a change would make one necessary, raise it
in an issue first.

## How a change lands

1. **An issue first**, for anything bigger than a fix, so we agree on what to build before
   you build it.
2. **A pull request** from a branch, with CI green. The maintainer reviews every one.

## Branches and commits

- A branch is `<area>/<slug>`: `web/dark-mode`, `repo/ci-cache`.
- A commit's subject says what is now true: `web: the page follows the system's dark mode`.
- The areas are `web`, `engine`, `docs` and `repo`.

## Written with AI

Welcome. You answer for it as for anything you write: it passes the same checks, you have
read it, and you can explain it in review. [AGENTS.md](AGENTS.md) is the guide your agent
should read.

## Licence

What you contribute is published under the project's licence, AGPL-3.0-or-later. There is
no separate agreement to sign.
