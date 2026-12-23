// Where things stand on an arranged sheet. The page and the room share this, so that a sheet
// nobody has arranged yet looks the same to whoever starts as it will once it is kept.
import { flow, type Box } from 'engine/layout';
import { engineKind, valueOf, type Field, type FieldData, type Fixed, type Tab } from './fields';

/** A place on a sheet: a held thing's on its holder's, as a field has in `tab`, `box` and `bind`. */
export interface Spot {
	tab: string;
	box: Box;
	bind?: string;
}

export const FIRST_TAB: Tab = { id: 'main', name: 'Main' };

interface Sheet {
	fields: readonly Field[];
	tabs?: Fixed<Tab[]>;
}

/** Whether it is arranged: until then it is one column. */
export const arranged = (t: { tabs?: Fixed<Tab[]> }): boolean => !!t.tabs?.length;

/** Its place, or none: a tab taken back leaves what stood on it with no place, and not gone. */
export function spotOn(
	sheet: Sheet,
	at: Partial<Fixed<Spot>> | undefined
): Fixed<Spot> | undefined {
	const { tab, box, bind } = at ?? {};
	if (!box || !tab || !sheet.tabs?.some((x) => x.id === tab)) return undefined;
	return { tab, box, ...(bind && { bind }) };
}

/** Fields that only shape a scene's map. */
const SHAPING = ['columns', 'rows'];

/** The places that a sheet's first arranging starts from, in the order of its fields. */
export function startSpots(sheet: Sheet): Record<string, Spot> {
	const shown = sheet.fields.filter((f) => {
		const label = f.label.toLowerCase();
		return !SHAPING.includes(label) && !(label === 'picture' && !valueOf(f));
	});
	const boxes = flow(shown.map((f) => ({ id: f.id, kind: engineKind(f.kind) })));
	return Object.fromEntries(shown.map((f) => [f.id, { tab: FIRST_TAB.id, box: boxes[f.id] }]));
}

/** The sheet as arranged, by its own places or by those it would start from. */
export function laidOut<T extends Sheet>(t: T): T {
	if (arranged(t)) return t;
	const at = startSpots(t);
	const fields = t.fields.map(({ tab: _, box: __, ...f }) => ({ ...f, ...at[f.id] }) as FieldData);
	return { ...t, tabs: [{ ...FIRST_TAB }], fields };
}
