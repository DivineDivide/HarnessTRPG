import { evaluate, parse } from 'engine/formula';
import { fire, sheetOf } from 'engine/rules';
import { describe, expect, it } from 'vitest';
import { asDoc, clockId } from './sheet';
import { readSystem } from './system';

/** Mira with a rule on her HP that a clock sets off, and Bram, whose Might she reads. */
function room() {
	const { tree } = readSystem({
		format: 2,
		dice: 'DiceBot',
		room: {
			kind: 'room',
			name: 'R',
			fields: [{ id: 'turn', label: 'Turn', kind: 'clock' }],
			holds: [
				{ kind: 'character', name: 'Bram', fields: { Might: 3 } },
				{
					kind: 'character',
					name: 'Mira',
					fields: [{ id: 'hp', label: 'HP', kind: 'resource', value: { cur: 7, max: 12 } }]
				}
			]
		}
	});
	const mira = tree.children(tree.rootId)[1];
	const room = tree.get(tree.rootId);
	const clock = clockId(room, room.fields[0]);
	tree.edit(mira).fields[0].rules = [{ id: 'r', when: { tick: clock }, then: ['HP -= 1d6'] }];
	return { doc: asDoc(tree.all()), mira, clock };
}

describe('the table as the engine reads it', () => {
	it('works out a formula that names another character', () => {
		const { doc, mira } = room();
		const sheet = sheetOf(
			doc,
			doc.characters.find((c) => c.id === mira.id)!
		);
		expect(evaluate(parse('10 + Bram!Might'), sheet)).toBe(13);
	});

	it('runs a rule when its clock ticks', () => {
		const { doc, mira, clock } = room();
		const { ops } = fire(doc, { tick: { clock, at: 1 } }, () => 4);
		expect(ops).toContainEqual({
			k: 'set',
			p: ['characters', mira.id, 'values', 'hp'],
			v: { cur: 3, max: 12 }
		});
	});
});
