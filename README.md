# HarnessTRPG

A 2D table for tabletop RPGs in the browser, free and open source. Scenes, characters,
backpacks, notes and dice Moves are things you drag, open and put inside each other. A table
you have set up saves as a system that others can start from. A dropped connection comes back
by itself, and Undo takes back your own last changes.

**Status:** early. It plays on your own machine with test accounts; there is no sign-in yet, so
a deployed copy keeps its rooms closed. It grows from a prototype,
[DivineDivide/sheet](https://github.com/DivineDivide/sheet).

## Run it

Node 24 (`.nvmrc`), then:

```bash
npm ci
npm run dev
```

The site opens on http://localhost:7480. Nothing needs an account, a key or a `.env`. Make a
room, then open its link in a second tab with `?as=bob` to be a second player.

## Work on it

Read [CONTRIBUTING.md](CONTRIBUTING.md). A coding agent reads [AGENTS.md](AGENTS.md).

## Licence

[AGPL-3.0-or-later](LICENSE). Anyone who runs a changed copy as a service publishes their
changes. Dice are read by [BCDice](https://github.com/bcdice/bcdice-js), under BSD-3-Clause.
The type is Spectral and Archivo Narrow, under the SIL Open Font License.
