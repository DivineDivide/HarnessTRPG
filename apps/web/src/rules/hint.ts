// What a rule is called on the page: what sets it off, where it stands and what it does, all in
// names. Only what this person was sent is told, so nothing here knows of a hidden rule.
import type { When } from 'engine/doc';
import { refText, render } from 'engine/formula';
import { plainName } from 'engine/markdown';
import { hinted, ruled, ruledColumns } from 'engine/rules';
import { engineKind } from '../../worker/fields';
import { EVENTS } from '../../worker/given';
import { namesIn, rowNames } from '../../worker/names';
import type { Would } from '../../worker/play';
import type { ViewColumn, ViewField, ViewRule, ViewThing } from '../../worker/protocol';
import type { Game } from '../game.svelte';
import type { Option } from '../Select.svelte';
import { t } from '../text';

const columnsOf = (f: ViewField) => (f.columns ?? []) as readonly ViewColumn[];
const buttonsOf = (f: ViewField) => columnsOf(f).filter((c) => c.kind === 'button');

/** What stands before `on`'s label: its thing, unless that is the one being looked at. */
const placed = (own: boolean, thing: ViewThing, ...rest: string[]) =>
	[...(own ? [] : [thing.name]), ...rest.map(plainName)].join(': ');

/**
 * A line for each thing a press does: its own names for the thing `on` and what holds it, and
 * others by theirs. What this person may not read is told by what it changes.
 */
export function hints(game: Game, on: ViewThing, rules: readonly Would[] = [], table = '') {
	return rules.flatMap((r) => {
		const thing = game.things.get(r.on);
		const field = thing?.fields.find((f) => f.id === r.field);
		if (!thing || !field) return [];
		const own = thing.id === on.id || thing.id === on.parent;
		const column = columnsOf(field).find((c) => c.id === r.column);
		if (!r.then) {
			const what = placed(own, thing, field.label, ...(column ? [column.name] : []));
			return [t('{what} changes', { what })];
		}
		const known = [
			...rowNames(column ? columnsOf(field) : []),
			...namesIn([...game.things.values()], thing.id)
		];
		// A column is named with its table, unless the button stands in the same row.
		const where = column && field.id !== table ? [field.label] : [];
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
				const at = placed(x.id === thing.id || x.id === room, x, f.label);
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
			const at = (...rest: string[]) => placed(own, x, f.label, ...rest);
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
