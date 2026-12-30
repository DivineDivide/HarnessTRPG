# HarnessTRPG

A 2D table for tabletop RPGs in the browser, free and open source. Scenes, characters,
backpacks, notes and dice Moves are things you drag, open and put inside each other. A table
you have set up saves as a system that others can start from. A dropped connection comes back
by itself, and Undo takes back your own last changes.

**Status:** early. On your own machine it plays with test accounts; a deployed copy signs people
in with Google. It grows from a prototype,
[DivineDivide/sheet](https://github.com/DivineDivide/sheet).

## Run it

Node 24 (`.nvmrc`), then:

```bash
npm ci
npm run dev
```

The site opens on http://localhost:7480. Nothing needs an account, a key or a `.env`. Make a
room, then open its link in a second tab with `?as=bob` to be a second player.

## Put it online

A deployed copy needs a Google client id of its own, as `GOOGLE_CLIENT_ID` in
[wrangler.jsonc](apps/web/wrangler.jsonc), and Google must list your address among the client's
JavaScript origins. The id is public, and there is no secret beside it. The database makes its own
tables. A copy runs without the settings below; `npx wrangler secret put <name>` sets one so that
the next deploy leaves it alone.

- `ADMIN_EMAILS`, comma separated, names who sees and deletes every room.
- `TURNSTILE_SITE_KEY` and the secret `TURNSTILE_SECRET` let a visitor try a room for a day
  without signing in.

## Work on it

Read [CONTRIBUTING.md](CONTRIBUTING.md). A coding agent reads [AGENTS.md](AGENTS.md).

## Licence

[AGPL-3.0-or-later](LICENSE). Anyone who runs a changed copy as a service publishes their
changes. Dice are read by [BCDice](https://github.com/bcdice/bcdice-js), under BSD-3-Clause.
The type is Spectral and Archivo Narrow, under the SIL Open Font License.

The rules in the 3.5 Fantasy tables (`systems/srd35*.json`, `scripts/srd35/`) are Open Game Content,
under the [Open Game License 1.0a](scripts/srd35/OGL.txt) and not the AGPL.
