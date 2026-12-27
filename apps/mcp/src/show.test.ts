import { describe, expect, it } from 'vitest';
import type { RoomView, ViewField, ViewThing } from '../../web/worker/protocol';
import { fieldText, thingText } from './show';

const nodes = [
	{ id: 'row0', name: 'Fireseed', parent: null },
	{ id: 'row1', name: 'Blastwave', parent: 'row0' },
	{ id: 'row2', name: 'Icewall', parent: 'row1' },
	{ id: 'row3', name: '', parent: 'row0' },
	{ id: 'row4', name: 'Storm\n  - call', parent: null }
];
const loose = [
	{ id: 'row5', name: 'Ember' },
	{ id: 'row6', name: 'Frost' }
];
const shop = {
	...{ id: 'shop', name: 'Shop', kind: 'note', inside: true },
	fields: [{ id: 'upgrades', label: 'Upgrades', kind: 'table', columns: [], value: [] }]
};
/** What an agent reads of Ada's Path: alone, and in the glance at her. */
function shown(set: object) {
	const path = { id: 'path', label: 'Path', kind: 'tree', value: '', ...set };
	const ada = { id: 'ada', name: 'Ada', kind: 'character', inside: true, fields: [path] };
	const room = { things: [shop, ada], people: [], me: {} } as unknown as RoomView;
	const [t, f] = [ada as unknown as ViewThing, path as unknown as ViewField];
	const [, glance] = thingText(room, t).split('\n');
	return { glance, whole: fieldText(room, t, f, true) };
}
const from = 'shop!upgrades';

describe('a tree', () => {
	it('is its rows by name, each below what it hangs from, with the picked one marked', () => {
		const { whole } = shown({ value: 'row2', nodes, loose, from });
		expect(whole.split('\n')).toEqual([
			'- Path (tree): Icewall; 5 rows; draws the rows of Shop!Upgrades',
			'  - Fireseed',
			'    - Blastwave',
			'      - Icewall (picked)',
			'    - (no name)',
			'  - Storm - call',
			'  not on the tree: Ember, Frost'
		]);
	});

	it('is one line in the glance at its thing', () => {
		expect(shown({ value: 'row2', nodes, loose, from }).glance).toBe(
			'- Path (tree): Icewall; 5 rows'
		);
		expect(shown({ nodes, from }).glance).toBe('- Path (tree): none picked; 5 rows');
		expect(shown({ value: 'row3', nodes, from }).glance).toBe('- Path (tree): (no name); 5 rows');
	});

	it('says of a picked row off the tree what its reader may know, and never an id', () => {
		const editor = shown({ value: 'row5', nodes, loose, from });
		expect(editor.glance).toBe('- Path (tree): Ember; 5 rows');
		expect(editor.whole).toMatch(/not on the tree: Ember \(picked\), Frost$/);
		const other = shown({ value: 'row5', nodes, from });
		expect(other.glance).toBe('- Path (tree): a row off the tree; 5 rows');
		expect(other.whole).not.toContain('not on the tree');
		expect(JSON.stringify([editor, other])).not.toMatch(/row\d/);
	});

	it('is as empty on a table its reader may not read as one that draws none', () => {
		const none = { glance: '- Path (tree): (empty)', whole: '- Path (tree): (empty)' };
		expect(shown({})).toEqual(none);
		expect(shown({ from: '#REF!' })).toEqual(none);
	});
});
