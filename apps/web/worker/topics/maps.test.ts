import { describe, expect, it } from 'vitest';
import { fieldOf } from '../fields';
import type { ClientMessage, ViewRule } from '../protocol';
import { read } from '../say';
import { readSystem, writeSystem } from '../system';
import { readEntry, Table, type Kept } from '../table';

const PEOPLE = ['gina', 'alice', 'bob'];
const fields = (HP: number) => ({ HP, Notes: 'none' });

/**
 * Gina's room. In the mill stand Alice's Mira at 2, 4, two Goblins and an Ogre whose sheet is
 * closed, and a Cultist who is hidden; the cellar is inside it, and the vault is hidden.
 */
function game() {
	const goblin = { kind: 'character', name: 'Goblin', owner: 'GM', fields: fields(6) };
	const room = {
		kind: 'room',
		name: 'R',
		fields: { Board: 'none' },
		holds: [
			{ kind: 'move', name: 'Shoot', fields: { Dice: '' } },
			{
				kind: 'scene',
				name: 'The mill',
				lead: 'all',
				holds: [
					{ kind: 'character', name: 'Mira', at: [1, 3], fields: fields(9) },
					{ ...goblin, at: [4, 2] },
					{ ...goblin, at: [6, 2] },
					{ kind: 'character', name: 'Ogre', at: [4, 5], open: 'owner', fields: fields(20) },
					{ kind: 'character', name: 'Cultist', at: [8, 7], seen: 'gm', fields: fields(48151623) },
					{ kind: 'scene', name: 'The cellar' }
				]
			},
			{ kind: 'scene', name: 'The vault', seen: 'gm' }
		]
	};
	const table = Table.create({ format: 2, dice: 'DiceBot', room }, { id: 'gina', name: 'Gina' });
	table.roller = () => 2;
	for (const p of ['Alice', 'Bob']) table.join(p.toLowerCase(), p);
	table.settle();

	let made = 0;
	const steps: Record<string, Kept[]> = {};
	let heard: Record<string, string> = {};
	/** Sends it, and gives those whose page is another after it. */
	const send = (as: string, m: object) => {
		const before = Object.fromEntries(PEOPLE.map((p) => [p, JSON.stringify(table.view(p))]));
		try {
			const { log, pressed, unseen } = table.handle(as, m as ClientMessage);
			heard = Object.fromEntries(
				PEOPLE.map((p) => [p, (log && read(readEntry(log, p) ?? '')) || ''])
			);
			const { step } = table.changes();
			if (step.done.length && !unseen)
				(steps[as] ??= []).push(
					JSON.parse(JSON.stringify({ ...step, ...(pressed && { pressed }) }))
				);
			table.settle();
		} catch (e) {
			table.rollback();
			throw e;
		}
		return PEOPLE.filter((p) => JSON.stringify(table.view(p)) !== before[p]);
	};
	const undo = (as: string) => {
		const did = table.takeBack(as, steps[as].pop()!, false);
		table.settle();
		return did;
	};
	const all = (name: string, as = 'gina') => table.view(as).things.filter((t) => t.name === name);
	const thing = (name: string, as = 'gina') => all(name, as)[0];
	const at = (id: string, label: string) => ({
		id,
		field: fieldOf(
			table.view('gina').things.find((t) => t.id === id)!,
			label
		)!.id
	});
	const value = (name: string, label: string, as = 'gina') =>
		fieldOf(thing(name, as), label)?.value;
	const formula = (as: string, id: string, text: string) => {
		send(as, { t: 'addField', id, label: `F${++made}`, text });
		const f = table
			.view('gina')
			.things.find((t) => t.id === id)!
			.fields.at(-1)!;
		return (who = 'gina') =>
			table
				.view(who)
				.things.find((t) => t.id === id)
				?.fields.find((x) => x.id === f.id) as unknown as { value: string; why?: string };
	};
	/** A rule on a thing's field: what it hears, its condition, then its lines. */
	const rule = (
		as: string,
		id: string,
		label: string,
		press: string,
		cond: string,
		...then: string[]
	) => {
		const on = at(id, label);
		send(as, { t: 'addRule', ...on, when: { press } });
		const f = table
			.view('gina')
			.things.find((t) => t.id === id)!
			.fields.find((x) => x.id === on.field)!;
		const here = { t: 'ruleText', ...on, rule: (f.rules as ViewRule[]).at(-1)!.id };
		if (cond) send(as, { ...here, text: cond });
		then.forEach((text, line) => send(as, { ...here, line, text }));
	};
	send('gina', { t: 'owner', id: thing('Mira').id, owner: 'alice' });
	const ids = {
		mill: thing('The mill').id,
		cellar: thing('The cellar').id,
		vault: thing('The vault').id,
		mira: thing('Mira').id,
		ogre: thing('Ogre').id,
		cultist: thing('Cultist').id,
		goblins: all('Goblin').map((t) => t.id),
		shoot: `${thing('Shoot').id}!`
	};
	const mark = (as: string, id: string, on = true) => send(as, { t: 'mark', id, on });
	/** What this person sees marked. */
	const marked = (as: string) =>
		table
			.view(as)
			.things.filter((t) => t.marked)
			.map((t) => t.id);
	return {
		...{ table, send, undo, thing, value, formula, rule, mark, marked, at },
		...ids,
		said: () => heard
	};
}

describe('a token’s square', () => {
	it('is read as Across and Down, from 1, and follows a drag', () => {
		const { formula, mira, ogre, mill, send } = game();
		const far = formula('alice', mira, '=MAX(ABS(Across-Ogre!Across), ABS(Down-Ogre!Down))');
		expect(far('alice').value).toBe('3');
		send('gina', { t: 'move', id: ogre, to: mill, x: 9, y: 3 });
		expect(far('alice').value).toBe('8');
	});

	it('is an error off a map that says why, and a condition there doesn’t hold', () => {
		const { formula, mira, mill, send, rule, shoot, thing } = game();
		const x = formula('alice', mira, '=Across');
		expect(x().value).toBe('2');
		rule('alice', mira, 'HP', shoot, 'Across > 0', 'HP -= 1');
		expect(thing('Shoot', 'alice').does?.dead).toBeUndefined();
		send('alice', { t: 'offMap', id: mira, to: mill });
		expect(x()).toMatchObject({ value: '#N/A', why: expect.stringContaining('on no map') });
	});

	it('gives way to a field of that name', () => {
		const { formula, mira, send } = game();
		send('alice', { t: 'addField', id: mira, label: 'Across', text: '77' });
		expect(formula('alice', mira, '=Across')().value).toBe('77');
		expect(formula('alice', mira, '=Down')().value).toBe('4');
	});

	it('is moved by a rule, as far as the map goes, in one step with one line', () => {
		const { rule, mira, shoot, send, thing, said, undo } = game();
		rule('alice', mira, 'HP', shoot, '', 'Across += 7');
		const press = { t: 'press', id: shoot.slice(0, -1) };
		send('bob', press);
		expect(thing('Mira')).toMatchObject({ x: 8, y: 3 });
		expect(said().bob).toBe('Shoot · Mira: Across 2 → 9');
		send('bob', press);
		expect(thing('Mira').x).toBe(11);
		expect(said().bob).toBe('Shoot · Mira: Across 9 → 12');
		expect(undo('bob')).toBe(true);
		expect(thing('Mira').x).toBe(8);
	});

	it('can’t be changed off a map, and the rule says so', () => {
		const { rule, mira, mill, shoot, send, said, thing } = game();
		rule('alice', mira, 'HP', shoot, '', 'Across += 1');
		send('alice', { t: 'offMap', id: mira, to: mill });
		send('alice', { t: 'press', id: shoot.slice(0, -1) });
		expect(said().alice).toContain('the rule on HP failed. It found nothing that fits, or asks');
		expect(thing('Mira').x).toBeUndefined();
	});

	it('of a hidden thing, and of one’s own in a hidden scene, is what isn’t there', () => {
		const { formula, mira, cultist, vault, send, rule, shoot, thing } = game();
		expect(formula('alice', mira, `=@{${cultist}!_across}`)('alice').value).toBe('#REF!');
		expect(formula('alice', mira, '=@{nothere!_across}')('alice').value).toBe('#REF!');
		const own = formula('alice', mira, '=Across');
		rule('gina', mira, 'HP', shoot, 'Across > 100', 'HP -= 1');
		const dead = () => thing('Shoot', 'alice').does?.dead;
		send('gina', { t: 'move', id: mira, to: vault, x: 3, y: 3 });
		const hidden = [own('alice').value, dead()];
		send('gina', { t: 'offMap', id: mira, to: vault });
		expect([own('alice').value, dead()]).toEqual(hidden);
		expect(hidden[0]).toBe('#N/A');
	});

	it('is taken from a Size that a formula works out', () => {
		const { send, ogre, mill, table, thing } = game();
		send('gina', { t: 'addField', id: ogre, label: 'Size', text: '=1+2' });
		expect(thing('Ogre', 'bob').size).toBe(3);
		send('gina', { t: 'move', id: ogre, to: mill, x: 11, y: 7 });
		expect(table.tree.get(ogre)).toMatchObject({ x: 9, y: 5 });
	});
});

describe('a mark', () => {
	it('is one for each map, for all who see the token there', () => {
		const { mark, marked, goblins, said, undo } = game();
		expect(mark('bob', goblins[0])).toEqual(PEOPLE);
		expect(said()).toEqual({ gina: 'marks Goblin', alice: 'marks Goblin', bob: 'marks Goblin' });
		mark('alice', goblins[1]);
		for (const p of PEOPLE) expect(marked(p)).toEqual([goblins[1]]);
		undo('alice');
		for (const p of PEOPLE) expect(marked(p)).toEqual([goblins[0]]);
		mark('bob', goblins[0], false);
		expect(said().alice).toBe('takes the mark off Goblin');
		for (const p of PEOPLE) expect(marked(p)).toEqual([]);
	});

	it('goes with its token, and no older one comes back', () => {
		const { mark, marked, goblins, send, mill, cellar } = game();
		for (const away of [
			{ t: 'offMap', id: goblins[1], to: mill },
			{ t: 'move', id: goblins[1], to: cellar },
			{ t: 'seen', id: goblins[1], who: [] },
			{ t: 'remove', id: goblins[1] }
		]) {
			send('gina', { t: 'move', id: goblins[1], to: mill, x: 6, y: 2 });
			send('gina', { t: 'seen', id: goblins[1], who: 'all' });
			mark('bob', goblins[0]);
			mark('bob', goblins[1]);
			expect(marked('bob')).toEqual([goblins[1]]);
			send('gina', away);
			expect(marked('bob')).toEqual([]);
		}
	});

	it('hits the one Goblin that is marked', () => {
		const { rule, goblins, shoot, mark, send, table } = game();
		for (const id of goblins) rule('gina', id, 'HP', shoot, 'Marked', 'HP -= 1d6');
		mark('bob', goblins[1]);
		send('bob', { t: 'press', id: shoot.slice(0, -1) });
		const hp = goblins.map((id) => fieldOf(table.tree.get(id), 'HP')!.value);
		expect(hp).toEqual([6, 4]);
	});

	it('is heard by a rule, which reads whose it is', () => {
		const { rule, table, mill, mark, goblins, ogre, said, value, undo } = game();
		const root = table.tree.rootId;
		rule('gina', root, 'Board', `${mill}!_mark`, '', 'Board = [The mill]!Mark');
		mark('bob', ogre);
		expect(value('R', 'Board', 'alice')).toBe('Ogre');
		expect(said().alice).toBe('marks Ogre · R: Board "none" → "Ogre"');
		mark('bob', goblins[0]);
		expect(value('R', 'Board')).toBe('Goblin');
		undo('bob');
		expect(value('R', 'Board')).toBe('Ogre');
	});

	it('is refused where it isn’t theirs to see, as for what never was', () => {
		const { mark, cultist, send, mira, vault } = game();
		const why = (as: string, id: string) => {
			try {
				mark(as, id);
			} catch (e) {
				return JSON.stringify((e as { words?: unknown }).words ?? String(e));
			}
			return 'done';
		};
		expect(why('bob', cultist)).toBe(why('bob', 'nothere'));
		send('gina', { t: 'move', id: mira, to: vault, x: 3, y: 3 });
		const hidden = why('alice', mira);
		send('gina', { t: 'offMap', id: mira, to: vault });
		expect(hidden).toBe(why('alice', mira));
		expect(hidden).toContain('on no map');
	});
});

describe('a hidden token', () => {
	it('is marked, unmarked and moved without a trace', () => {
		const { mark, marked, cultist, goblins, rule, shoot, table, mill, send, said, formula } =
			game();
		const root = table.tree.rootId;
		// All that reads or hears a mark, on things that Bob is shown.
		for (const id of goblins) rule('gina', id, 'HP', shoot, 'Marked', 'HP -= 1');
		rule('gina', root, 'Board', `${mill}!_mark`, '', 'Board = [The mill]!Mark');
		rule('gina', goblins[0], 'Notes', `${mill}!_mark`, '', 'Notes = Notes & "!"');
		rule('gina', cultist, 'HP', `${mill}!_mark`, '', 'HP -= 1');
		rule('gina', cultist, 'HP', shoot, 'Marked', 'HP -= 5');
		formula('gina', root, '="At " & [The mill]!Mark & Place');
		formula('gina', cultist, '=Across * 1000');
		mark('bob', goblins[1]);
		const quiet = (as: string, m: object) => {
			expect(send(as, m)).toEqual(['gina']);
			expect([said().alice, said().bob]).toEqual(['', '']);
		};
		quiet('gina', { t: 'mark', id: cultist, on: true });
		expect(marked('bob')).toEqual([goblins[1]]);
		// The GM sees what is marked for the players too, since it is hit as well.
		expect(marked('gina').sort()).toEqual([goblins[1], cultist].sort());
		quiet('gina', { t: 'move', id: cultist, to: mill, x: 2, y: 2 });
		expect(send('bob', { t: 'press', id: shoot.slice(0, -1) })).toContain('bob');
		expect(said().bob).toBe('Shoot · Goblin: HP 6 → 5');
		quiet('gina', { t: 'mark', id: cultist, on: false });
		expect(marked('bob')).toEqual([goblins[1]]);
		quiet('gina', { t: 'remove', id: cultist });
	});

	it('leaves a player’s mark theirs to take back', () => {
		const { mark, marked, cultist, goblins, undo } = game();
		mark('bob', goblins[0]);
		mark('gina', cultist);
		expect(undo('bob')).toBe(true);
		expect([marked('bob'), marked('gina')]).toEqual([[], [cultist]]);
	});
});

describe('a place', () => {
	it('is heard by a rule in one step and one line, and by one around it', () => {
		const { rule, mira, mill, cellar, send, said, value, undo, thing } = game();
		rule('alice', mira, 'HP', `${cellar}!_go`, '', 'HP -= 2');
		rule('alice', mira, 'Notes', `${mill}!_in`, '', 'Notes = "in " & Place');
		send('gina', { t: 'go', id: mill });
		expect([value('Mira', 'HP'), value('Mira', 'Notes')]).toEqual([9, 'in The mill']);
		send('bob', { t: 'go', id: cellar });
		expect([value('Mira', 'HP'), value('Mira', 'Notes')]).toEqual([7, 'in The cellar']);
		expect(said().bob).toBe(
			'leads the group to The cellar · Mira: HP 9 → 7, Notes "in The mill" → "in The cellar"'
		);
		expect(undo('bob')).toBe(true);
		expect([value('Mira', 'HP'), thing('The mill').group]).toEqual([9, true]);
	});

	it('that a player doesn’t know is told by nothing', () => {
		const { rule, mira, mill, vault, send, said, value, formula, table, undo } = game();
		const where = formula('gina', table.tree.rootId, '=Place');
		const own = formula('alice', mira, '=Place');
		rule('alice', mira, 'HP', `${mill}!_go`, '', 'HP -= 1');
		send('bob', { t: 'go', id: mill });
		expect(value('Mira', 'HP')).toBe(8);
		expect(send('gina', { t: 'go', id: vault })).toEqual(['gina']);
		expect([where('bob').value, own('alice').value]).toEqual(['The mill', 'The mill']);
		// As far as Bob knows the group is here already, so nothing may happen.
		send('bob', { t: 'go', id: mill });
		expect(value('Mira', 'HP')).toBe(8);
		expect(said().alice).toBe('leads the group to The mill');
		// Bob's own first trip is still his to take back, as if there had been no other.
		expect(undo('bob')).toBe(true);
		expect([value('Mira', 'HP'), where('bob').value]).toEqual([9, '0']);
		const at = { t: 'addRule', id: mira, field: fieldOf(table.tree.get(mira), 'HP')!.id };
		const no = (press: string) => () => send('alice', { ...at, when: { press } });
		expect(no(`${vault}!_go`)).toThrow('gone');
		expect(no('nothere!_go')).toThrow('gone');
		expect(no(`${mira}!_go`)).toThrow('gone');
	});
});

it('keeps what rules hear and read in a copy and in a file', () => {
	const { rule, mill, table, send, goblins } = game();
	rule('gina', goblins[0], 'HP', `${mill}!_mark`, 'Marked', 'HP -= 1');
	const press = (of: Table, scene: string) => {
		const [t] = of.tree.children(scene).filter((x) => x.name === 'Goblin');
		return fieldOf(t, 'HP')!.rules![0].when;
	};
	send('gina', { t: 'copy', id: mill });
	const twin = table.tree.all().filter((t) => t.name === 'The mill')[1].id;
	expect(press(table, twin)).toEqual({ press: `${twin}!_mark` });
	const file = JSON.parse(JSON.stringify(writeSystem(table.tree, 'DiceBot' as never)));
	const { tree } = readSystem(file);
	const again = tree.all().find((t) => t.name === 'The mill')!.id;
	expect(
		fieldOf(
			tree.children(again).find((t) => t.name === 'Goblin')!,
			'HP'
		)!.rules![0].when
	).toEqual({
		press: `${again}!_mark`
	});
});
