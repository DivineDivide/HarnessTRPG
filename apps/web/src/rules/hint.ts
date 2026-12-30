// What a rule is called on the page: what sets it off, where it stands and what it does, all in
// names. Only what this person was sent is told, so nothing here knows of a hidden rule.
import type { When } from 'engine/doc';
import { label, type Parts } from 'engine/dice';
import { diceIn, parse, parseLine, refText, render, type Node } from 'engine/formula';
import { plainName } from 'engine/markdown';
import { hinted, ruled, ruledColumns } from 'engine/rules';
import { engineKind } from '../../worker/fields';
import { EVENTS } from '../../worker/given';
import { namesIn, rowNames } from '../../worker/names';
import type { Would } from '../../worker/play';
import type { ViewColumn, ViewField, ViewRule, ViewThing } from '../../worker/protocol';
import type { Game } from '../game.svelte';
import type { Option } from '../Select.svelte';
import { fieldLabel, t } from '../text';

const columnsOf = (f: ViewField) => (f.columns ?? []) as readonly ViewColumn[];
const buttonsOf = (f: ViewField) => columnsOf(f).filter((c) => c.kind === 'button');

/** What stands before `on`'s label: its thing, unless that is the one being looked at. */
const placed = (own: boolean, thing: ViewThing, ...rest: string[]) =>
	[...(own ? [] : [thing.name]), ...rest.map(plainName)].join(': ');

/** Where a rule stands, and its names as they are read. Nothing of what this page was never sent. */
function standing(game: Game, on: ViewThing, r: Would) {
	const thing = game.things.get(r.on);
	const field = thing?.fields.find((f) => f.id === r.field);
	if (!thing || !field) return undefined;
	const own = thing.id === on.id || thing.id === on.parent;
	const column = columnsOf(field).find((c) => c.id === r.column);
	const known = [
		...rowNames(column ? columnsOf(field) : []),
		...namesIn([...game.things.values()], thing.id).map((n) =>
			n.given ? n : { ...n, label: fieldLabel(n) }
		)
	];
	const what = placed(own, thing, fieldLabel(field), ...(column ? [column.name] : []));
	return { thing, field, own, column, known, what };
}

type Known = Parameters<typeof render>[1];

/** The dice of one rule as people write them, with those of one kind counted together: 4dF. */
function diceOf(r: Would, known: Known): string[] {
	const part = (n: Node) => {
		if (n.t === 'lit') return String(n.v);
		return n.t === 'ref' && !n.prop && !n.col ? `(${render(refText(n.id), known)})` : '(…)';
	};
	const read = (text: string, nodes: (text: string) => Node[]) => {
		try {
			return nodes(text).flatMap(diceIn);
		} catch {
			return [];
		}
	};
	const count = new Map<string, number>();
	const all = [
		...(r.if ? read(r.if, (text) => [parse(text)]) : []),
		...(r.then ?? []).flatMap((text) =>
			read(text, (line) => {
				const { expr, cells } = parseLine(line);
				return expr ? [expr] : cells.map((c) => c.expr);
			})
		)
	];
	for (const { k, how, of } of all) {
		const written = (n: string) => {
			const parts = Object.entries(of).map(([key, at]) => [key, part(at)]);
			return label({ ...(Object.fromEntries(parts) as Parts<string>), n, k, how });
		};
		const alone = !how && (k === 'd' || k === 'df') && of.n.t === 'lit';
		const as = written(alone ? '#' : part(of.n));
		count.set(as, (count.get(as) ?? 0) + (alone ? Number(part(of.n)) : 0));
	}
	return [...count].map(([as, n]) => as.replace('#', String(n)));
}

/** Whether these rules roll dice, as far as this person may read them. */
export const rolling = (rules: readonly Would[] = []) => rules.some((r) => diceOf(r, []).length);

/** What a press comes to, and not how: its dice, then what it changes, then what it calls. */
export function brief(
	game: Game,
	on: ViewThing,
	rules: readonly Would[] = [],
	{ dice = '', result = '', table = '' } = {}
): string[] {
	const rolled = new Set(dice ? [dice] : []);
	const changed = new Set<string>();
	for (const r of rules) {
		const at = standing(game, on, r);
		if (!at) continue;
		const its = diceOf(r, at.known);
		for (const one of its) rolled.add(one);
		// A text that dice are written into is where they are read, not something they change.
		if (its.length && at.field.kind === 'text') continue;
		// A column is named with its table, unless the button stands in the same row.
		const inRow = at.column && at.field.id === table;
		changed.add(inRow ? placed(at.own, at.thing, at.column!.name) : at.what);
	}
	return [
		...(rolled.size ? [t('Rolls {dice}', { dice: [...rolled].join(', ') })] : []),
		...[...changed].map((what) => t('{what} changes', { what })),
		...(result ? [t('Result: {result}', { result: result.replace(/[{}]/g, '') })] : [])
	];
}

/**
 * A line for each thing a press does, in full: its own names for the thing `on` and what holds
 * it, and others by theirs. What this person may not read is told by what it changes.
 */
export function hints(game: Game, on: ViewThing, rules: readonly Would[] = [], table = '') {
	return rules.flatMap((r) => {
		const at = standing(game, on, r);
		if (!at) return [];
		const { thing, field, own, column, known, what } = at;
		if (!r.then) return [t('{what} changes', { what })];
		// A column is named with its table, unless the button stands in the same row.
		const where = column && field.id !== table ? [fieldLabel(field)] : [];
		return hinted([{ ...r, on: placed(own, thing, ...where), then: r.then, known }], (does, cond) =>
			t('{does} (if {cond})', { does, cond })
		);
	});
}

/** What sets a rule off, as a list of them has it. */
export const causeOf = (when: When) =>
	'press' in when ? `press ${when.press}` : `tick ${when.tick}`;
export function whenOf(cause: string): When {
	const [kind, id] = cause.split(' ');
	return kind === 'press' ? { press: id } : { tick: id };
}

/** Everything that this person may have a rule on `thing` hear, its own first. */
export function causes(game: Game, thing: ViewThing): Option[] {
	const all = [...game.things.values()];
	const room = game.conn.view!.room;
	const mine = (x: ViewThing) => x.id === thing.id || x.parent === thing.id;
	return [...all.filter(mine), ...all.filter((x) => !mine(x))].flatMap((x): Option[] => {
		const holder = x.parent && x.parent !== room && !mine(x) && game.things.get(x.parent)?.name;
		const move: Option = {
			value: `press ${x.id}!`,
			label: holder ? `${x.name} (${holder})` : x.name,
			icon: 'move'
		};
		const event = (id: string, label: string): Option => ({
			value: `press ${x.id}!${id}`,
			label,
			icon: 'scene'
		});
		const place = { place: holder ? `${x.name} (${holder})` : x.name };
		const holds = all.some((y) => y.parent === x.id && y.kind === 'scene');
		return [
			...(x.kind === 'move' ? [move] : []),
			...(x.kind === 'scene' && x.inside
				? [
						event(EVENTS.mark, t('A token is marked in {place}', place)),
						event(EVENTS.go, t('The group arrives in {place}', place)),
						...(holds
							? [event(EVENTS.within, t('The group arrives anywhere in {place}', place))]
							: [])
					]
				: []),
			...x.fields.flatMap((f): Option[] => {
				const at = placed(x.id === thing.id || x.id === room, x, fieldLabel(f));
				if (f.kind === 'clock')
					return [{ value: `tick ${x.id}!${f.id}`, label: at, icon: 'clock' }];
				// A tree is pressed by picking a row, which is told to whoever may read its rows.
				if (f.nodes)
					return [
						{
							value: `press ${x.id === thing.id ? '' : `${x.id}!`}${f.id}`,
							label: at,
							icon: 'button'
						}
					];
				// Only whoever may change a table is sent its buttons.
				return buttonsOf(f).map((c) => ({
					value: `press ${x.id === thing.id ? '' : `${x.id}!`}${c.id}`,
					label: t('{button} in {table}', { button: c.name, table: at }),
					icon: 'button'
				}));
			})
		];
	});
}

export interface Driven {
	thing: ViewThing;
	label: string;
	/** Tells apart two of one name. */
	key: string;
}

/** The fields and columns whose rules hear a clock or a button, of those this person may change. */
export function drivenBy(game: Game, thing: ViewThing, field: ViewField, column = ''): Driven[] {
	const long = `${thing.id}!${column || field.id}`;
	const hears = (x: ViewThing, { rules }: { rules?: readonly unknown[] }) =>
		((rules ?? []) as readonly ViewRule[]).some(({ when }) => {
			if ('tick' in when) return !column && when.tick === long;
			return !!column && (when.press === long || (x.id === thing.id && when.press === column));
		});
	return [...game.things.values()].flatMap((x) =>
		x.fields.flatMap((f) => {
			const own = !!column && x.id === thing.id;
			const at = (...rest: string[]) => placed(own, x, fieldLabel(f), ...rest);
			return [
				...(ruled.includes(engineKind(f.kind)) && hears(x, f)
					? [{ thing: x, label: at(), key: `${x.id}!${f.id}` }]
					: []),
				...columnsOf(f)
					.filter((c) => ruledColumns.includes(c.kind) && hears(x, c))
					.map((c) => ({ thing: x, label: at(c.name), key: `${x.id}!${f.id}!${c.id}` }))
			];
		})
	);
}

/** How a line that changes `field` may start, to show in an empty box. */
export function example(field: ViewField, known: Parameters<typeof render>[1]): string {
	const name = render(refText(field.id), known);
	const does: Partial<Record<ViewField['kind'], string>> = {
		table: '+= "Poison"',
		tags: '+= "Poisoned"',
		text: '= "Asleep"',
		choice: '= "Asleep"'
	};
	return `${name} ${does[field.kind] ?? '+= 1d6'}`;
}
