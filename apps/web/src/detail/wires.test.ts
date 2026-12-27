import { describe, expect, it } from 'vitest';
import type { ViewThing } from '../../worker/protocol';
import { wiresOf } from './wires';

const thing = (id: string, fields: object[] = []) =>
	({ id, name: id, kind: 'character', inside: true, fields }) as unknown as ViewThing;
const all = (...list: ViewThing[]) => new Map(list.map((x) => [x.id, x]));
const told = (wires: { thing: ViewThing; links: { by: string; of: string }[] }[]) =>
	wires.map((w) => `${w.thing.id}: ${w.links.map((l) => `${l.by} < ${l.of}`).join(', ')}`);

const board = thing('board', [
	{ id: 'hp', label: '**HP**', kind: 'resource' },
	{
		id: 'rolls',
		label: 'Rolls',
		kind: 'table',
		columns: [{ id: 'who', name: 'Who', kind: 'text' }],
		rules: [{ id: 'r', when: { press: 'spot!' }, then: ['@{rolls} += {@{who}: @{mira!name}}'] }]
	}
]);
const mira = thing('mira', [
	{ id: 'name', label: 'Name', kind: 'text' },
	{ id: 'shown', label: 'Health', kind: 'formula', formula: '@{board!hp}.cur&"/"&@{board!hp}.max' },
	{ id: 'own', label: 'Twice', kind: 'formula', formula: '@{shown}*2' },
	{ id: 'far', label: 'Lost', kind: 'formula', formula: '@{gone!x}' }
]);
const spot = thing('spot');
const room = all(board, mira, spot);

describe('what works with what', () => {
	it('names what a thing reads and hears of others, once each', () => {
		expect(told(wiresOf(room, mira).takes)).toEqual(['board: Health < HP']);
		expect(told(wiresOf(room, board).takes)).toEqual(['spot: Rolls < ', 'mira: Rolls < Name']);
	});

	it('and what others take from it', () => {
		expect(told(wiresOf(room, board).gives)).toEqual(['mira: Health < HP']);
		expect(told(wiresOf(room, spot).gives)).toEqual(['board: Rolls < ']);
	});

	it('says nothing of a thing by itself, or of one this person was not sent', () => {
		expect(wiresOf(all(mira), mira)).toEqual({ takes: [], gives: [] });
	});
});
