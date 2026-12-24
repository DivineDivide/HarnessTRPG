// A room with rules and clocks to try: Mira is Alice's, Bo is Bob's, and the Cultist is hidden.
import { BASE, make, soon, wait, type Person } from './lib';

const J = JSON.stringify;
const TURN = 'cellar!turn';

const points = (cur: number, max: number, rules: object[] = []) => ({
	...{ id: 'hp', label: 'HP', kind: 'resource', value: { cur, max } },
	...(rules.length && { rules })
});
const move = (id: string, name: string, fields: object = []) => ({
	id,
	kind: 'move',
	name,
	fields
});
/** A rule as a file has it, each part of it the GM's. */
const rule = (id: string, when: object, does: string, cond = '') => ({
	...{ id, when, then: [`{GM}${does}`] },
	...(cond && { if: `{GM}${cond}` })
});

/** What only the GM knows: none of it may ever be sent to a player. */
export const SECRET = {
	name: 'Cultist',
	id: 'cult01',
	hp: '45678',
	ritual: 'Ritual',
	doom: 'Doom'
};

const file = {
	format: 2,
	dice: 'DiceBot',
	room: {
		...{ id: 'cellar', kind: 'room', name: 'Cellar' },
		fields: [{ id: 'turn', label: 'Turn', kind: 'clock', value: 1 }],
		holds: [
			{
				...{ id: 'mira01', kind: 'character', name: 'Mira', open: 'all' },
				fields: [
					points(7, 12, [rule('ache', { tick: TURN }, '@hp -= 1', 'SUM(@st[stacks])>0')]),
					{ id: 'air', label: 'Air', kind: 'clock', value: 1 },
					{
						...{ id: 'st', label: 'Statuses', kind: 'table' },
						columns: [
							{ id: 'name', name: 'Name', kind: 'text' },
							{ id: 'stacks', name: 'Stacks', kind: 'number' },
							{
								...{ id: 'left', name: 'Left', kind: 'number' },
								rules: [rule('fade', { tick: TURN }, '@left -= 1', '@left>0')]
							}
						],
						value: [{ id: 'poison', cells: { name: 'Poison', stacks: 1, left: 3 } }]
					},
					{
						...{ id: 'inv', label: 'Inventory', kind: 'table' },
						columns: [
							{ id: 'name', name: 'Name', kind: 'text' },
							{ id: 'qty', name: 'Qty', kind: 'number' }
						],
						value: [
							{ id: 'potion', cells: { name: 'Healing potion', qty: 2 } },
							{ id: 'rope', cells: { name: 'Rope', qty: 1 } }
						]
					}
				],
				holds: [move('drink', 'Drink potion')]
			},
			{
				...{ id: 'bo0001', kind: 'character', name: 'Bo', open: 'all' },
				fields: [
					points(9, 9, [rule('burn', { press: 'blast!' }, '@hp -= 1d4')]),
					{ id: 'luck', label: 'Luck', kind: 'number', value: 1 },
					{
						...{ id: 'bag', label: 'Bag', kind: 'table' },
						columns: [
							{ id: 'name', name: 'Name', kind: 'text' },
							{
								...{ id: 'qty', name: 'Qty', kind: 'number' },
								rules: [
									rule('bite', { press: 'bite' }, '@qty -= 1', '@qty>0'),
									rule('nib', { press: 'nibble!' }, '@qty -= 1', '@name="Apple"')
								]
							},
							{ id: 'bite', name: 'Bite', kind: 'button' }
						],
						value: [
							{ id: 'apple', cells: { name: 'Apple', qty: 5 } },
							{ id: 'crumb', cells: { name: 'Crumb', qty: 0 } }
						]
					}
				],
				holds: [
					move('nibble', 'Nibble'),
					move('shout', 'Shout'),
					move('swing', 'Swing', { Dice: '1d6' })
				]
			},
			{ ...move('blast', 'Blast'), seen: 'gm' },
			{
				...{ id: SECRET.id, kind: 'character', name: SECRET.name, seen: 'gm' },
				fields: [
					{
						...{ id: 'hp', label: 'HP', kind: 'number', value: Number(SECRET.hp) },
						rules: [
							rule('c1', { tick: TURN }, '@hp += 1'),
							rule('c2', { press: 'shout!' }, '@hp += 1'),
							rule('c3', { press: 'swing!' }, '@hp += 1')
						]
					},
					{ id: 'doom', label: SECRET.doom, kind: 'clock', value: 1 }
				],
				holds: [move('ritual', SECRET.ritual)]
			}
		]
	}
};

/** The room's own socket, to write to by hand, and to hold what the page would send. */
const WIRE = `{const W=WebSocket;window.held=null;window.WebSocket=class extends W{
	constructor(u,...a){super(u,...a);if(String(u).includes('/api/'))window.wire=this}
	send(m){window.held?window.held.push(m):super.send(m)}}}`;

export async function open(p: Person, id: string, as: string) {
	await p.page.addInitScript(WIRE);
	await p.go(`${BASE}/r/${id}?as=${as}`);
	await p.until(`!!document.querySelector('.room')`);
}

/** Selects a thing in the tree, and waits until the detail shows it. */
export async function show(p: Person, name: string) {
	await p.click(`.tree .thing|${name}`);
	await p.until(
		`(e=>(e?.value??e?.textContent)===${J(name)})(document.querySelector('.side input.name, .side h2.name'))`
	);
}

/** What the room told a page from `since` on, but for who has what open and the page's own answers. */
export const heard = (p: Person, since = 0) =>
	p.frames
		.slice(since)
		.map((f) => JSON.parse(f))
		.filter(
			(m) =>
				m.t !== 'ack' &&
				!(m.ops?.every((o: { p: string[] }) => o.p[0] === 'here') && !m.log?.length)
		);

/**
 * Which of these words the room ever sent a page, and where. The time of a line of the log, and the
 * id a page gave its own message, may hold any number.
 */
export function leaked(p: Person, words: string[], since = 0): string[] {
	const all = p.frames
		.slice(since)
		.join('\n')
		.replace(/"at":\d+|"mid":"[^"]*"/g, '');
	return words.flatMap((w) => {
		const at = all.indexOf(w);
		return at < 0 ? [] : [`${w} in ${all.slice(Math.max(0, at - 120), at + 120)}`];
	});
}

let hands = 0;
/** Sends a message by hand, and gives the reason it is refused with. */
export async function byHand(p: Person, m: object) {
	const mid = `hand-${hands++}-`;
	await p.js(`wire.send(${J(J({ ...m, mid }))})`);
	const answer = () => p.frames.find((f) => f.includes(mid));
	await soon(
		`${p.name} is answered`,
		async () => !!answer(),
		() => m
	);
	return JSON.parse(answer() ?? '{}').error as { p: string; v?: object } | undefined;
}

/** What each thing is called by in this room, and what the page shows of a field's or cell's value. */
export async function cellar(gm: Person, players: Record<string, Person>, given = J(file)) {
	const id = await make('carol', { file: given });
	await open(gm, id, 'carol');
	for (const [as, p] of Object.entries(players)) await open(p, id, as);
	const view = JSON.parse(gm.frames.find((f) => f.includes('"full"'))!).view;
	const ids: Record<string, string> = Object.fromEntries(
		view.things.map((t: { name: string; id: string }) => [t.name, t.id])
	);
	if (players.alice) await byHand(gm, { t: 'owner', id: ids.Mira, owner: 'alice' });
	if (players.bob) await byHand(gm, { t: 'owner', id: ids.Bo, owner: 'bob' });
	await wait(100);
	return { id, ids, room: view.room as string };
}

/** A field of the detail, and a cell of a table there by its row and column. */
export const field = (label: string) =>
	`[...document.querySelectorAll('.detail .field')].find(f=>f.querySelector('label')?.textContent.trim()===${J(label)})`;
export const cell = (table: string, row: number, column: string) =>
	`(f=>f&&[...f.querySelectorAll('[data-row]')][${row}]?.querySelectorAll('.cell')[
		[...f.querySelectorAll('th')].findIndex(h=>h.textContent.trim()===${J(column)})])(${field(table)})`;
export const said = (e: string) =>
	`(c=>c&&(c.querySelector('textarea, input')?.value??c.textContent).trim())(${e})`;
/** What the room's clock shows, above the tree. */
export const turn = `document.querySelector('.clocks .reading')?.textContent.trim()`;
