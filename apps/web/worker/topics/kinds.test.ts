import { describe, expect, it } from 'vitest';
import { fieldOf } from '../fields';
import type { ClientMessage } from '../protocol';
import { read } from '../say';
import { readSystem, writeSystem } from '../system';
import { readEntry, Table } from '../table';
import type { Step } from '../tree';

/** Gina's room with Alice, who plays Ada, and Bob, who may look at her. */
function game(fields: object = {}) {
	const room = {
		kind: 'room',
		name: 'R',
		holds: [
			{ kind: 'character', name: 'Ada', fields },
			{ kind: 'note', name: 'Secret', seen: 'gm', fields: {} }
		]
	};
	const table = Table.create({ format: 1, dice: 'DiceBot', room }, { id: 'gina', name: 'Gina' });
	for (const p of ['Alice', 'Bob']) table.join(p.toLowerCase(), p);
	const find = (as: string, name = 'Ada') => table.view(as).things.find((t) => t.name === name)!;
	const id = (name = 'Ada') => find('gina', name).id;
	table.handle('gina', { t: 'owner', id: id(), owner: 'alice' });
	table.settle();
	let line: string | undefined;
	let step: Step;
	const send = (as: string, m: ClientMessage) => {
		try {
			const { log } = table.handle(as, m);
			line = log && read(readEntry(log, 'bob') ?? '');
			step = JSON.parse(JSON.stringify(table.changes().step));
			table.settle();
		} catch (e) {
			table.rollback();
			throw e;
		}
	};
	const at = (label: string) => ({ id: id(), field: fieldOf(find('gina'), label)!.id });
	return {
		table,
		id,
		at,
		send,
		add: (label: string, text = '', kind?: never | string) =>
			send('alice', { t: 'addField', id: id(), label, text, ...(kind && { kind }) } as never),
		/** What Bob is sent of a field. */
		sees: (label: string) => fieldOf(find('bob'), label),
		heard: () => line,
		undo: (as: string) => {
			const did = table.takeBack(as, step, false);
			table.settle();
			return did;
		}
	};
}

describe('a new field', () => {
	it('is of the kind picked, holding what was typed for it', () => {
		const { add, sees } = game();
		add('HP', '12', 'resource');
		add('Luck', '2/5', 'track');
		add('Age', '40', 'text');
		add('Mood', 'brave，tired、 calm, brave', 'tags');
		add('Aim', '', 'choice');
		add('Might', '7');
		const value = (label: string) => [sees(label)!.kind, sees(label)!.value];
		expect(value('HP')).toEqual(['resource', { cur: 12, max: 12 }]);
		expect(value('Luck')).toEqual(['track', [true, true, false, false, false]]);
		expect(value('Age')).toEqual(['text', '40']);
		expect(value('Mood')).toEqual(['tags', ['brave', 'tired', 'calm']]);
		expect(value('Aim')).toEqual(['choice', '']);
		expect(value('Might')).toEqual(['number', 7]);
		expect(() => add('X', 'lots', 'number')).toThrow('X is a number');
		expect(() => add('X', '', 'button')).toThrow('no such kind');
		expect(sees('X')).toBeUndefined();
	});
});

describe('a field’s settings', () => {
	it('change its kind and back, and its value comes back', () => {
		const { at, send, sees, heard, undo } = game({ Luck: 7 });
		const luck = at('Luck');
		const kind = (kind: string) => send('alice', { t: 'fieldKind', ...luck, kind } as never);
		kind('tags');
		expect(heard()).toBe('Ada: Luck changes from Number to Tags');
		// The 7 is on no screen now, so nobody is sent it.
		expect(sees('Luck')).toMatchObject({ kind: 'tags', value: [] });
		kind('number');
		expect(sees('Luck')!.value).toBe(7);
		kind('track');
		send('alice', { t: 'tick', ...luck, box: 1, on: true });
		undo('alice');
		expect(sees('Luck')!.value).toEqual([false, false, false, false]);
		kind('number');
		expect(sees('Luck')!.value).toBe(7);
		expect(() => kind('button')).toThrow('no such kind');
	});

	it('rename it, but not to a name its thing has already', () => {
		const { at, send, sees, heard, undo } = game({ Luck: 7, HP: [3, 4] });
		const rename = (text: string) => send('alice', { t: 'renameField', ...at('Luck'), text });
		expect(() => rename('hp')).toThrow('Ada has a hp already.');
		expect(() => rename('{x}')).toThrow("can't hold a {");
		rename('luck');
		expect(heard()).toBe('Ada: Luck is now luck');
		undo('alice');
		expect(sees('luck')!.label).toBe('Luck');
	});

	it('take its bar away, and a file keeps that', () => {
		const { table, at, send, sees } = game({ HP: [3, 4] });
		const bar = (on: boolean) => send('alice', { t: 'bar', ...at('HP'), on });
		bar(false);
		expect(sees('HP')).toHaveProperty('bar', false);
		const file = JSON.parse(JSON.stringify(writeSystem(table.tree, 'DiceBot')));
		const [ada] = readSystem(file).tree.all().slice(1);
		expect(ada.fields[0]).toHaveProperty('bar', false);
		bar(true);
		expect(sees('HP')).not.toHaveProperty('bar');
	});

	it('hold what a choice offers, and a value no longer there stays', () => {
		const { add, at, send, sees } = game();
		add('Aim', 'North', 'choice');
		send('alice', { t: 'choices', ...at('Aim'), text: ' North\n\nSouth\r\nNorth' });
		expect(sees('Aim')!.options).toEqual(['North', 'South']);
		send('alice', { t: 'choices', ...at('Aim'), text: 'South' });
		expect(sees('Aim')).toMatchObject({ options: ['South'], value: 'North' });
	});
});

describe('presses on a field', () => {
	it('tick one box each, so that two people at once both count', () => {
		const { add, at, send, sees, heard } = game();
		add('Luck', '0/3', 'track');
		const tick = (as: string, box: number, on = true) =>
			send(as, { t: 'tick', ...at('Luck'), box, on });
		tick('alice', 2);
		tick('gina', 0);
		expect(sees('Luck')!.value).toEqual([true, false, true]);
		expect(heard()).toBe('Ada: Luck 1 → 2');
		for (const wrong of [3, -1, 0.5, '0', 'length', null])
			expect(() => tick('alice', wrong as number)).toThrow('That is gone.');
		send('alice', { t: 'boxes', ...at('Luck'), text: '+1' });
		expect(sees('Luck')!.value).toEqual([true, false, true, false]);
		send('alice', { t: 'boxes', ...at('Luck'), text: '2' });
		expect(sees('Luck')!.value).toEqual([true, false]);
		send('alice', { t: 'boxes', ...at('Luck'), text: '-9' });
		expect(sees('Luck')!.value).toEqual([true]);
		send('alice', { t: 'boxes', ...at('Luck'), text: '1000000' });
		expect(sees('Luck')!.value).toHaveLength(100);
	});

	it('add and remove tags, and undo gives each back', () => {
		const { add, at, send, sees, undo } = game();
		add('Mood', 'brave', 'tags');
		send('alice', { t: 'tag', ...at('Mood'), text: 'tired， brave、calm' });
		expect(sees('Mood')!.value).toEqual(['brave', 'tired', 'calm']);
		send('alice', { t: 'untag', ...at('Mood'), tag: 'tired' });
		expect(sees('Mood')!.value).toEqual(['brave', 'calm']);
		undo('alice');
		expect(sees('Mood')!.value).toEqual(['brave', 'tired', 'calm']);
	});

	it('are refused from whoever may not change it, or once it is of another kind', () => {
		const { add, at, send, sees } = game();
		add('Mood', 'brave', 'tags');
		const each: object[] = [
			{ t: 'renameField', text: 'x' },
			{ t: 'fieldKind', kind: 'text' },
			{ t: 'choices', text: 'x' },
			{ t: 'bar', on: false },
			{ t: 'tick', box: 0, on: true },
			{ t: 'boxes', text: '+1' },
			{ t: 'tag', text: 'x' },
			{ t: 'untag', tag: 'brave' }
		];
		for (const m of each)
			expect(() => send('bob', { ...m, ...at('Mood') } as never)).toThrow("isn't yours to change");
		for (const m of each.slice(2, 6))
			expect(() => send('alice', { ...m, ...at('Mood') } as never)).toThrow(
				'another kind now: Tags'
			);
		for (const text of [7, null, {}])
			expect(() => send('alice', { t: 'tag', ...at('Mood'), text } as never)).toThrow('not text');
		expect(sees('Mood')!.value).toEqual(['brave']);
	});
});

describe('a picture', () => {
	it('on something hidden sends Bob neither its address nor a word', () => {
		const { table, id, send, heard } = game();
		const address = `/api/pictures/${'a'.repeat(64)}.webp`;
		send('gina', { t: 'addField', id: id('Secret'), label: 'Map', text: address, kind: 'image' });
		expect(heard()).toBe('');
		send('gina', { t: 'addField', id: id('Secret'), label: 'Picture', text: address });
		expect(JSON.stringify(table.view('bob'))).not.toMatch(/api\/pictures|Secret/);
		send('gina', { t: 'seen', id: id('Secret'), who: 'all' });
		expect(JSON.stringify(table.view('bob'))).toContain(address);
	});
});
