import { describe, expect, it } from 'vitest';
import { GM, Tree, type Kind, type Thing } from './tree';

const gm = { id: 'gina', gm: true };
const alice = { id: 'alice', gm: false };
const bob = { id: 'bob', gm: false };

/** A room with a scene; Alice and Bob, played by alice and bob; Alice's Backpack holds a Rope. */
function table() {
	const root: Thing = { id: 'room', kind: 'room', name: 'Mill Creek', n: 0, fields: [] };
	const tree = new Tree('room', [root]);
	const add = (kind: Kind, name: string, parent: Thing) => tree.add(kind, name, parent);
	const mill = add('scene', 'Mill', root);
	const a = add('character', 'Alice', mill);
	a.owner = 'alice';
	const b = add('character', 'Bob', mill);
	b.owner = 'bob';
	const pack = add('backpack', 'Backpack', a);
	const rope = add('item', 'Rope', pack);
	return { tree, root, mill, a, b, pack, rope, add };
}

describe('Tree', () => {
	it('moves a thing into any other, except into its own insides', () => {
		const { tree, root, a, b, pack, rope } = table();
		tree.move(rope, b);
		expect(tree.children(b.id)).toEqual([rope]);
		expect(() => tree.move(a, pack)).toThrow("Alice can't go inside itself.");
		expect(() => tree.move(a, a)).toThrow("can't go inside itself");
		expect(() => tree.move(root, a)).toThrow("The room can't be moved.");
		expect(a.parent).not.toBe(pack.id);
	});

	it('gives a thing its cell on a scene and takes it away elsewhere', () => {
		const { tree, mill, a, b, rope } = table();
		expect([a.x, a.y]).toEqual([0, 0]);
		expect([b.x, b.y]).toEqual([1, 0]);
		tree.move(rope, mill);
		expect([rope.x, rope.y]).toEqual([2, 0]);
		tree.move(rope, mill, { x: 99, y: -3 });
		expect([rope.x, rope.y]).toEqual([11, 0]);
		tree.move(rope, mill);
		expect([rope.x, rope.y]).toEqual([11, 0]);
		tree.move(rope, a);
		expect(rope).not.toHaveProperty('x');
	});

	it('gives away no hidden thing by the square it puts another on', () => {
		const { tree, mill, a, b, rope, add } = table();
		tree.edit(a).seen = [];
		tree.move(rope, mill);
		expect([rope.x, rope.y], 'as if Alice weren’t there').toEqual([0, 0]);
		tree.edit(b).seen = ['bob'];
		const lamp = add('item', 'Lamp', mill);
		expect([lamp.x, lamp.y], 'nor by one that some see').toEqual([1, 0]);
		// What only the GM sees tells nobody anything, so it finds a square of its own.
		const ghost = add('character', 'Ghost', a);
		ghost.seen = [];
		tree.move(ghost, mill);
		expect([ghost.x, ghost.y]).toEqual([2, 0]);
	});

	it('stands a big thing whole on its map, on squares nobody has', () => {
		const { tree, mill, a, b, add } = table();
		a.fields.push({ id: 's', label: 'Size', kind: 'number', value: 2 });
		tree.move(a, mill, { x: 11, y: 7 });
		expect([a.x, a.y]).toEqual([10, 6]);
		tree.move(a, mill, { x: 1, y: 0 });
		const c = add('item', 'Crate', mill);
		expect([c.x, c.y]).toEqual([0, 0]);
		tree.move(b, mill, { x: 3, y: 0 });
		const twin = tree.copy(a);
		expect([twin.x, twin.y]).toEqual([4, 0]);
	});

	it('keeps a thing off the map, its copy too, until it is put there', () => {
		const { tree, mill, b } = table();
		tree.offMap(b);
		const twin = tree.copy(b);
		expect(twin.parent).toBe(mill.id);
		expect([b.x, twin.x]).toEqual([undefined, undefined]);
		tree.move(b, mill);
		expect([b.x, b.y]).toEqual([1, 0]);
	});

	it('pastes a copy into another thing, whose it then is', () => {
		const { tree, root, mill, a, b, pack, rope } = table();
		pack.owner = 'alice';
		tree.offMap(b);
		const [inBob, onMap, inRoom, player] = [
			tree.copy(pack, b),
			tree.copy(rope, mill),
			tree.copy(a, root),
			tree.copy(b, mill)
		];
		expect([inBob.parent, inBob.owner, tree.ownerOf(inBob)]).toEqual([b.id, undefined, 'bob']);
		expect(tree.children(inBob.id).map((t) => t.name)).toEqual(['Rope']);
		expect([onMap.parent, onMap.x, onMap.y]).toEqual([mill.id, 1, 0]);
		expect([inRoom.parent, inRoom.x, inRoom.owner]).toEqual([root.id, undefined, 'alice']);
		expect(player.x).toBeUndefined();
		// Into itself is a copy inside the original, and no circle.
		expect(tree.children(tree.copy(pack, pack).id).map((t) => t.name)).toEqual(['Rope']);
	});

	it('orders what a thing holds, however often', () => {
		const { tree, pack, rope, add } = table();
		const [map, key, lamp] = ['Map', 'Key', 'Lamp'].map((x) => add('item', x, pack));
		const order = () =>
			tree
				.children(pack.id)
				.map((t) => t.name)
				.join();
		tree.order(lamp, rope);
		expect(order()).toBe('Lamp,Rope,Map,Key');
		tree.order(rope, key);
		expect(order()).toBe('Lamp,Map,Rope,Key');
		tree.order(lamp);
		expect(order()).toBe('Map,Rope,Key,Lamp');
		for (let i = 0; i < 200; i++) tree.order(i % 2 ? map : rope, key);
		expect(order()).toBe('Rope,Map,Key,Lamp');
	});

	it('knows where the group is, for each person as far as they may go', () => {
		const { tree, root, mill, add } = table();
		const cellar = add('scene', 'Cellar', mill);
		cellar.open = ['alice'];
		expect(tree.group(gm)).toBeUndefined();
		tree.visit(mill);
		tree.visit(cellar);
		expect([gm, alice, bob].map((v) => tree.group(v)?.name)).toEqual(['Cellar', 'Cellar', 'Mill']);
		expect(tree.group(gm)?.id).not.toBe(tree.copy(cellar).id);
		tree.remove(cellar);
		expect(tree.group(alice)?.name).toBe('Mill');
		expect([tree.leads(gm, mill), tree.leads(bob, mill), tree.leads(gm, root)]).toEqual([
			true,
			false,
			false
		]);
	});

	it('copies a thing with its insides, and neither changes the other', () => {
		const { tree, mill, a, pack } = table();
		const twin = tree.copy(a);
		const [pack2] = tree.children(twin.id);
		expect(pack2.name).toBe('Backpack');
		expect(pack2.id).not.toBe(pack.id);
		expect(tree.children(pack2.id).map((t) => t.name)).toEqual(['Rope']);
		expect([twin.x, twin.y]).toEqual([2, 0]);
		twin.fields[0].value = { cur: 1, max: 10 };
		expect(a.fields[0].value).toEqual({ cur: 10, max: 10 });
		tree.remove(twin);
		expect(tree.all()).toHaveLength(6);
		expect(tree.children(mill.id)).toHaveLength(2);
	});

	it('shows a closed backpack by name only, to everyone but its owner and the GM', () => {
		const { tree, pack, rope } = table();
		expect(tree.sees(bob, pack)).toBe(true);
		expect(tree.opens(bob, pack)).toBe(false);
		expect(tree.sees(bob, rope)).toBe(false);
		expect(tree.sees(alice, rope)).toBe(true);
		expect(tree.sees(gm, rope)).toBe(true);
		pack.open = ['bob'];
		expect(tree.sees(bob, rope)).toBe(true);
		expect(tree.sees({ id: 'carol', gm: false }, rope)).toBe(false);
	});

	it('hides what is inside a hidden thing, but never a player’s own character', () => {
		const { tree, mill, a, b, add } = table();
		const page = add('note', 'Torn page', mill);
		mill.seen = [];
		expect(tree.sees(alice, mill)).toBe(false);
		expect(tree.sees(alice, page)).toBe(false);
		expect(tree.sees(alice, a)).toBe(true);
		expect(tree.sees(alice, b)).toBe(false);
	});

	it('keeps a hidden thing hidden from the person holding it', () => {
		const { tree, pack, add } = table();
		const curse = add('note', 'Curse', pack);
		curse.seen = [];
		expect(tree.sees(alice, curse)).toBe(false);
		expect(tree.edits(alice, curse)).toBe(false);
	});

	it('hands a thing to its new holder’s owner, and leaves a character its own', () => {
		const { tree, mill, a, b, rope } = table();
		rope.owner = 'alice';
		tree.move(rope, b);
		expect(tree.ownerOf(rope)).toBe('bob');
		tree.move(a, b);
		expect(tree.ownerOf(a)).toBe('alice');
		tree.move(rope, mill);
		expect(tree.ownerOf(rope)).toBeUndefined();
	});

	it('lets anyone take a loose thing nobody owns, and nothing else', () => {
		const { tree, mill, rope, add } = table();
		expect(tree.takes(bob, rope)).toBe(false);
		tree.move(rope, mill);
		expect(tree.takes(bob, rope)).toBe(true);
		expect(tree.edits(bob, rope)).toBe(false);
		rope.owner = GM;
		expect(tree.takes(bob, rope)).toBe(false);
		const cultist = add('character', 'Cultist', mill);
		const knife = add('item', 'Knife', cultist);
		expect(tree.takes(bob, cultist)).toBe(false);
		expect(tree.takes(bob, knife)).toBe(false);
	});

	it('lets a Move be pressed by its owner, or by everyone when it lies in the room', () => {
		const { tree, root, a, b, add } = table();
		const shoot = add('move', 'Shoot', a);
		expect(tree.uses(alice, shoot)).toBe(true);
		expect(tree.uses(bob, shoot)).toBe(false);
		tree.move(shoot, b);
		expect(tree.uses(alice, shoot)).toBe(false);
		expect(tree.uses(bob, shoot)).toBe(true);
		expect(tree.uses(bob, add('move', 'Luck', root))).toBe(true);
	});

	it('keeps what was read before a change as it was, and takes a change back', () => {
		const { tree, mill, a, rope } = table();
		tree.settle();
		const before = tree.all();
		const was = tree.get(a.id);
		tree.edit(was).name = 'Alicia';
		tree.move(rope, mill);
		tree.remove(tree.get(tree.children(a.id)[0].id));
		expect(was.name).toBe('Alice');
		expect(tree.get(a.id).name).toBe('Alicia');
		expect(tree.touched()).toHaveLength(3);
		tree.rollback();
		expect(tree.all()).toEqual(before);
		expect(tree.step()).toEqual({ done: [], undo: [] });
	});

	it('points a copy’s formulas at the copy, and leaves what people typed', () => {
		const { tree, a, pack } = table();
		const [hp] = a.fields;
		const text = `${pack.id}! is mine`;
		tree.edit(pack).fields = [
			{ id: 'half', label: 'Half', kind: 'formula', formula: `@{${a.id}!${hp.id}}/2`, value: '' },
			{ id: 'note', label: 'Note', kind: 'text', value: text }
		];
		const twin = tree.copy(a);
		const [half, note] = tree.children(twin.id)[0].fields;
		expect(half.formula).toBe(`@{${twin.id}!${hp.id}}/2`);
		expect(note.value).toBe(text);
		// Copied alone, it still reads the Alice it came from.
		expect(tree.copy(pack).fields[0].formula).toBe(`@{${a.id}!${hp.id}}/2`);
	});
});
