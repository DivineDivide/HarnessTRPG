---
name: ui-design
description: |-
  Use when designing, building or reviewing anything people see on the site: a screen, a panel, a control, a hint, an icon, words, a look, or how it works on a phone or by keyboard. Trigger on "add a button", "design this", "too much text", "where does this go", "make it work on a phone", "add a look". Covers what is on screen and what opens on demand, the site's own controls and variables, words, phones and lists.
---

# Designing the site

People look at this in the middle of a game. A screen shows what the moment needs, and the rest
opens when asked for.

## On screen, and on demand

- **On screen:** a label, a value, an action. **On demand:** everything that explains them.
- A hint is `data-tip="{t('…')}"`, which `Tip.svelte` shows on hover and on keyboard focus. It never
  shows by touch, so nothing anybody needs may live only there. An icon button also has an
  `aria-label` with the same words.
- A state is a small icon beside what it belongs to, not a banner. A banner is for a thing that did
  not load or was not saved.
- What opens floats over the page: opening it moves nothing.
- Trouble shows where it happens. `game.tell(…)` is the passing notice at the bottom, for what has no
  place of its own.
- What can't be taken back asks once more, in the page, on the same spot. Never `confirm()` or
  `alert()`. In a room most things _can_ be taken back, so they don't ask.

## Controls

No browser-made control shows anywhere: no `<select>`, native checkbox, visible file input, number
arrows or `title=`. A story checks it with `person.native()`.

| For                  | Use                                                                   |
| -------------------- | --------------------------------------------------------------------- |
| one of a list        | `Select.svelte`                                                       |
| an action            | `.btn`; the one main action of a place is `.btn.main`                 |
| an icon action       | `.quiet` with an `Icon` from `icons.ts`                               |
| on or off            | a button with `aria-pressed`                                          |
| a typed value        | a plain `input`: `app.css` gives it its ruled line                    |
| a name and its value | `.line`                                                               |
| a person             | `.face`, in their own colour                                          |
| dragging             | `follow` in `pointer.ts`, with `hold` where a swipe must still scroll |

Before adding a part, `npm run q Select` shows what one takes and who uses it.

## Colour, type and looks

- Only variables, never a colour of your own: `--ink` on `--paper`, `--muted` for what matters less,
  `--hair` for lines, `--red` for what acts. The top of `app.css` lists them.
- The site has several looks, each a full set of those variables under `[data-look='…']`. A part that
  uses only variables works in all of them; look at yours in System, one dark look and Case file.
- A new look goes into `app.css` and `LOOKS`. `looks.test.ts` measures its contrast.
- Corners, borders and shadows are variables too (`--corner`, `--btn-edge`, `--window-shadow`).

## Phones, fingers and keys

- Up to 700 px wide, the panes lie over the playground and one is open at a time (`desk.narrow`).
- `--hit` is the smallest size of anything one presses, and grows for a finger. Use it.
- A hover style goes inside `@media (hover: hover)`: a finger leaves its hover behind.
- Whatever moves respects `prefers-reduced-motion`.
- Everything works by keyboard, and focus stays visible. A shortcut is added with `shortcut({ … })`,
  which also lists it under `?`; write its keys with `written()`, since a Mac says ⌘ and others Ctrl.

## Words

- A label is a few words, in the players' language: "Take back", not "Undo operation".
- Every phrase goes through `t('…')`, with slots for names: `t('Fold {thing}', { thing })`. Never join
  pieces of a sentence.
- Never on screen: how it works inside, ids, what used to be different.
- A line of help appears only where an action can't be understood without it, and is one sentence.

## Lists and long names

- A list shows all it has, or says that there is more. Never a silent first fifty.
- Try a name of forty letters, an empty list and thirty rows before calling it done.

## Before it is done

Look at it at 1360 and at 390 pixels wide, as the GM and as a player: `npm run play` opens both
people side by side. Then give it a story in `apps/web/e2e/checks` (the `testing` skill).
