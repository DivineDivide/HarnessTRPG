// Fields copied with their values and settings, onto another sheet or into another room. What
// they read of each other follows the copy; what they read beside that is looked up by name
// where they land, among what this person sees.
import type { Clip } from 'engine/clip';
import type { Character, Field, Value } from 'engine/doc';
import { lift, place } from 'engine/group';
import { bounds } from 'engine/layout';
import type { FieldData } from '../../worker/fields';
import type { ViewThing } from '../../worker/protocol';
import { asDoc } from '../../worker/sheet';
import { newId, type Thing } from '../../worker/tree';

/** A field as the engine has it, but holding its value, as ours do. */
type Whole = Field & { value: Value };

const NOWHERE = { x: 0, y: 0, w: 48, h: 48 };

/** The sheet as the engine copies it: each field whole, with the value inside it. */
function whole(sheet: ViewThing): Character {
	const fields = sheet.fields.map(
		({ options: _, off: __, why: ___, nodes: ____, loose: _____, ...f }) => ({
			...f,
			// A formula's answer is worked out anew where it lands.
			value: f.kind === 'formula' ? '' : f.value,
			tab: f.tab ?? '',
			box: f.box ?? NOWHERE
		})
	);
	return { id: sheet.id, name: sheet.name, tabs: sheet.tabs ?? [], fields, values: {} } as never;
}

/** What formulas can name beside the sheet's own fields. Its own clocks are its fields already. */
function around(sheet: ViewThing, seen: Iterable<ViewThing>) {
	const { characters, clocks } = asDoc([...seen] as unknown as Thing[]);
	return { characters, clocks: clocks.filter((k) => !k.id.startsWith(`${sheet.id}!`)) };
}

export function copyFields(sheet: ViewThing, ids: string[], seen: Iterable<ViewThing>): Clip {
	const { characters, clocks } = around(sheet, seen);
	const c = whole(sheet);
	const { x, y } = bounds(c.fields.filter((f) => ids.includes(f.id)).map((f) => f.box));
	return { ...lift(c, clocks, ids, false, characters), at: { x, y } };
}

/** The copied fields as they are on this sheet: where they were, or beside what is there now. */
export function pasteFields(
	clip: Clip,
	sheet: ViewThing,
	tab: string,
	seen: Iterable<ViewThing>
): FieldData[] {
	const { characters, clocks } = around(sheet, seen);
	const c = whole(sheet);
	const values = Object.fromEntries((clip.fields as Whole[]).map((f) => [f.id, f.value]));
	const ids = place({ ...clip, values }, c, clocks, tab, clip.at, characters, newId);
	const made = c.fields.filter((f) => ids.includes(f.id));
	return made.map((f) => ({ ...f, value: c.values[f.id] })) as unknown as FieldData[];
}
