import type { DiceRules, View, ViewThing } from '../../worker/protocol';
import { DICE_RULES } from '../../worker/protocol';
import type { Left, Part } from '../../worker/older';
import { say } from '../../worker/say';
import type { SystemField, SystemThing } from '../../worker/system';
import type { Kind } from '../../worker/tree';
import type { Option } from '../Select.svelte';
import { roomOf, thingsIn, type Bag } from './bag';

/** What people put things in. A thing someone picked the file for is offered whatever it is. */
const HOLDING: ReadonlySet<Kind> = new Set<Kind>(['room', 'scene', 'character', 'backpack']);

/** Where this person may add things, as a tree. */
export function placesFor({ things }: Pick<View, 'things'>, asked: string): Option[] {
	const by = new Map(things.map((x) => [x.id, x]));
	const held = new Map<string, ViewThing[]>();
	for (const x of things) if (x.parent) held.set(x.parent, [...(held.get(x.parent) ?? []), x]);
	const out: Option[] = [];
	const walk = (x: ViewThing, depth: number) => {
		const offered = x.edit && (HOLDING.has(x.kind) || x.id === asked);
		if (offered) out.push({ value: x.id, label: x.name, icon: x.kind, depth });
		for (const h of held.get(x.id) ?? []) walk(h, offered ? depth + 1 : depth);
	};
	for (const x of things) if (!x.parent || !by.has(x.parent)) walk(x, 0);
	return out;
}

/** The place it goes to unless another is picked: a player's own character before all else. */
export function firstPlace(view: View, places: Option[], asked: string): string {
	const own = view.things.find((x) => x.kind === 'character' && x.owner === view.me.id);
	const wanted = [asked, view.me.gm ? view.room : own?.id];
	return wanted.find((id) => places.some((p) => p.value === id)) ?? places[0]?.value ?? '';
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Whether this person is sent what a formula names as `thing!field`. */
function has({ things }: View, id: string): boolean {
	const [thing, field] = id.split('!');
	const x = things.find((t) => t.id === thing);
	// What every thing has, such as its square, has an id that no field is given.
	return !!x && (!field || field.startsWith('_') || x.fields.some((f) => f.id === field));
}

/** What of a file this room, or this person, leaves out: said before it is added. */
export function leftHere({ file, old, loose = [] }: Bag, view: View): Left[] {
	const out = loose.filter(({ names }) => !names.every((id) => has(view, id))).map((x) => x.left);
	const room = view.things.find((x) => x.id === view.room);
	const given = roomOf(file)?.fields;
	const fields: { label: string; on: Part }[] = [
		...(Array.isArray(given) ? (given as SystemField[]) : []).map(({ label, kind }) => ({
			label,
			on: kind === 'table' || kind === 'clock' ? kind : ('rest' as const)
		})),
		...(('clocks' in file && file.clocks) || []).map(({ label }) => ({
			label,
			on: 'clock' as const
		}))
	];
	for (const { label: name, on } of fields) {
		if (room?.fields.some((f) => same(f.label, name)))
			out.push({
				on,
				says: say('{name}: this room has one of its own, which rules go by here.', { name })
			});
		else if (!room?.edit)
			out.push({ on, says: say('{name}: only the GM adds one to a room.', { name }) });
	}
	const templates = ('templates' in file && file.templates) || [];
	if (templates.length && !view.me.gm)
		out.push({ on: 'template', says: say('Its templates: only the GM keeps any.') });
	for (const { name } of view.me.gm ? templates : [])
		if (view.templates?.some((x) => x.thing.name === name))
			out.push({
				on: 'template',
				says: say('The template {name}: this room has one of that name.', { name })
			});
	const moves = (x: SystemThing): boolean => x.kind === 'move' || !!x.holds?.some(moves);
	const { dice } = file;
	if (!old && dice && dice !== view.dice && thingsIn(file).some(moves))
		out.push({
			on: 'move',
			says: say('{own}: this room goes on rolling by {here}.', {
				own: say(DICE_RULES[dice as DiceRules]),
				here: say(DICE_RULES[view.dice])
			})
		});
	return out;
}
