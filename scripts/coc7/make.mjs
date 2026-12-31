#!/usr/bin/env node
// Makes the site's two Call of Cthulhu tables, which differ in their words alone.
//
//   node scripts/coc7/make.mjs     writes systems/coc7.json and systems/coc7-zh.json

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';
import en from './en.mjs';
import zh from './zh.mjs';

const q = (s) => `"${s.replaceAll('"', '""')}"`;
const at = (tab, x, y, w, h) => ({ tab, box: { x, y, w, h } });
const f = (id, label, kind, value, more = {}) => ({ id, label, kind, value, ...more });
const column = (id, name, kind = 'text', more = {}) => ({ id, name, kind, ...more });
const move = (id, name, dice, more = {}) => ({
	id,
	kind: 'move',
	name,
	...more,
	fields: { Dice: dice }
});
const note = (name, text, more = {}) => ({ kind: 'note', name, ...more, fields: { Text: text } });

// ---------------------------------------------------------------- what the last roll says
// "31/50 Spot Hidden · Hard success": pushing and Luck read it again, so both numbers have three
// places, filled with spaces as wide as a digit.
const WIDE = '\u2007\u2007';
const left = (x) => `RIGHT("${WIDE}"&(${x}),3)`;
const right = (x) => `LEFT((${x})&"${WIDE}",3)`;
const CAME = '(LEFT(@result,3)+0)';
const GOAL = '(MID(@result,5,3)+0)';
const FUMBLE = `${CAME}>=IF(${GOAL}<50,96,100)`;
const D100 = 'IFS(@bonus>0,b(@bonus),@bonus<0,p(0-@bonus),TRUE,1d100)';
const against = (dice, goal, name) => `@result = ${left(dice)}&"/"&${right(goal)}&" "&${name}`;

/** Dice written in a text, such as 1d6, 2d6+1 or 3, with up to 99 dice. */
function written(x, dice = (n, sides) => `(${n})d(${sides})`) {
	// How many digits stand before the d. Without any it is one die.
	const lead = `IFERROR(LEN(LEFT(${x},2)+0),IFERROR(LEN(LEFT(${x},1)+0),0))`;
	const many = `IFERROR(LEFT(${x},2)+0,IFERROR(LEFT(${x},1)+0,1))`;
	const after = (letters) => `(MID(${x},${lead}+2,${letters})+0)`;
	const sides = `IFERROR(${after(3)},IFERROR(${after(2)},${after(1)}))`;
	const plus = `IFERROR(MID(${x},${lead}+2+LEN(${sides}),5)+0,0)`;
	return `IF(${x}="",0,IFERROR(${x}+0,${dice(many, sides)}+${plus}))`;
}
const most = (x) => written(x, (n, sides) => `${n}*${sides}`);

function table(w) {
	const { chars: C, skills: S, levels: L, says, labels: l, columns: c, moves: m } = w;
	const char = (k) => `XLOOKUP(${q(C[k])},@chars[ch_name],@chars[ch_value],0)`;
	const LEVEL = `IFS(${[
		`${CAME}=1,${q(L.critical)}`,
		`${FUMBLE},${q(L.fumble)}`,
		`${CAME}>${GOAL},${q(L.failure)}`,
		`${CAME}<=${GOAL}/5,${q(L.extreme)}`,
		`${CAME}<=${GOAL}/2,${q(L.hard)}`,
		`TRUE,${q(L.regular)}`
	].join(',')})`;
	const TELL = `@result = @result&" · "&${LEVEL}`;
	/** Only a plain failure ends so: one that was pushed says that last. */
	const END = ` · ${L.failure}`;
	const FAILED = `RIGHT(@result,${END.length})=${q(END)}`;
	const BARE = `LEFT(@result,LEN(@result)-${END.length})`;
	const MISSED = `(${CAME}-${GOAL})`;
	const LOST = '(RIGHT(@result,3)+0)';
	const HELD = `AND(${CAME}<=${GOAL},NOT(${FUMBLE}))`;

	const bulk = `(${char('STR')}+${char('SIZ')})`;
	const extra = `CEILING((${bulk}-204)/80,1)`;
	const byBulk = (...of) =>
		`IFS(${[65, 85, 125, 165, 205].map((n, i) => `${bulk}<${n},${of[i]}`).join(',')},TRUE,${of[5]})`;
	const ADDS = byBulk('-2', '-1', '0', '1d4', '1d6', `(${extra}+1)d6`);
	const income = (...of) =>
		[0, 9, 49, 89, 98].map((n, i) => `${rating}<=${n},${of[i]}`).join(',') + `,TRUE,${of[5]}`;
	const rating = `XLOOKUP(${q(S.credit[0])},@skills[s_name],@skills[s_total],0)`;

	/** `k` keeps the ids of one sheet's Moves apart from another's. */
	function investigator(k, given) {
		const { name, chars = {}, luck = 0, age = 0, by = 0, occ = {}, int = {}, rename = {} } = given;
		const words = w[given.words] ?? { gear: [] };
		const on = (id) => ({ press: `${k}${id}!` });
		const button = (id, x, y, width) =>
			move(k + id, m[id], '', { spot: at('main', x, y, width, 48) });
		const text = (id, value = '', more) => f(id, l[id], 'text', value, more);
		const half = (v) => Math.floor(v / 2);
		const max = {
			hp: Math.floor(((chars.CON ?? 0) + (chars.SIZ ?? 0)) / 10),
			mp: Math.floor((chars.POW ?? 0) / 5)
		};
		const bar = (id, cur, most, place, more) =>
			f(id, l[id], 'resource', { cur, max: most }, { bar: true, ...place, ...more });
		const formula = (id, by, place) => f(id, l[id], 'formula', '', { formula: by, ...place });
		const check = (id, press, goal, called, more = []) => ({
			id,
			when: { press },
			then: [against(D100, goal, called), TELL, ...more, '@bonus = 0']
		});

		const rules = [
			{
				id: 'push',
				when: on('push'),
				if: FAILED,
				then: [
					`@result = ${left(D100)}&MID(@result,4,LEN(@result)-${3 + END.length})`,
					`${TELL}&${q(says.pushed)}`,
					'@bonus = 0'
				]
			},
			{
				id: 'spend',
				when: on('spend'),
				if: `AND(${FAILED},IFERROR(${MISSED},999)<=@luck)`,
				then: [
					`@result = ${BARE}&" · "&${q(`${L.regular}${says.spent[0]}`)}&${MISSED}&${q(says.spent[1])}`,
					`@luck -= ${MISSED}`
				]
			},
			{
				id: 'luck',
				when: on('luck'),
				then: [
					against('1d100', '@luck', q(l.luck)),
					`@result = @result&" · "&IF(${CAME}<=${GOAL},${q(says.lucky)},${q(says.unlucky)})`
				]
			},
			{
				id: 'san',
				when: on('san'),
				then: [
					against('1d100', '@san', q('SAN')),
					`@result = @result&" · "&IF(${HELD},${q(says.kept)},${q(says.shaken)})&${q(says.loses)}&${left(
						`IFS(${HELD},${written('@lose_ok')},${FUMBLE},${most('@lose_no')},TRUE,${written('@lose_no')})`
					)}`,
					`@lost += ${LOST}`,
					`@san = MAX(0,@san-${LOST})`,
					// What was lost stands last until here, where the lines before read it.
					`@result = LEFT(@result,LEN(@result)-3)&${LOST}&IF(${LOST}>=5,${q(says.temporary)},"")&IF(AND(${LOST}>0,@lost>=(@san+@lost)/5),${q(says.indefinite)},"")`
				]
			}
		];

		return {
			id: k + 'sheet',
			kind: 'character',
			name,
			...given.more,
			tabs: [
				{ id: 'main', name: l.main },
				{ id: 'story', name: l.story }
			],
			fields: [
				f('picture', 'Picture', 'image', given.picture ?? '', {
					hideLabel: true,
					...at('main', 0, 0, 160, 176)
				}),
				text('occupation', words.job ?? '', at('main', 176, 0, 336, 64)),
				f('age', l.age, 'number', age, at('main', 528, 0, 160, 64)),
				f('luck', l.luck, 'number', luck, {
					...at('main', 704, 0, 160, 64),
					rules: [
						// Only while the sheet is new: Luck that was spent to 0 stays spent.
						{
							id: 'fill',
							when: on('fill'),
							if: 'AND(@luck=0,@san.max=0)',
							then: ['@luck = 3d6*5']
						}
					]
				}),
				bar('hp', max.hp, max.hp, at('main', 176, 80, 224, 96), {
					rules: [
						{
							id: 'fill',
							when: on('fill'),
							then: [
								`@hp += INT((${char('CON')}+${char('SIZ')})/10)-@hp.max`,
								`@hp.max = INT((${char('CON')}+${char('SIZ')})/10)`
							]
						}
					]
				}),
				bar('san', chars.POW ?? 0, chars.POW ? 99 : 0, at('main', 416, 80, 224, 96), {
					rules: [
						{ id: 'first', when: on('fill'), if: '@san.max = 0', then: [`@san = ${char('POW')}`] },
						{
							id: 'fill',
							when: on('fill'),
							then: [`@san.max = 99-XLOOKUP(${q(S.mythos[0])},@skills[s_name],@skills[s_total],0)`]
						}
					]
				}),
				bar('mp', max.mp, max.mp, at('main', 656, 80, 208, 96), {
					rules: [
						{
							id: 'fill',
							when: on('fill'),
							then: [`@mp += INT(${char('POW')}/5)-@mp.max`, `@mp.max = INT(${char('POW')}/5)`]
						}
					]
				}),
				formula(
					'db',
					`IF(${bulk}=0,"",${byBulk('"−2"', '"−1"', '"0"', '"1d4"', '"1d6"', `(${extra}+1)&"d6"`)})`,
					at('main', 0, 192, 160, 64)
				),
				formula(
					'build',
					`IF(${bulk}=0,"",${byBulk(-2, -1, 0, 1, 2, `2+${extra}`)})`,
					at('main', 176, 192, 112, 64)
				),
				formula(
					'move',
					`IF(${bulk}=0,"",IFS(AND(${char('DEX')}<${char('SIZ')},${char('STR')}<${char('SIZ')}),7,AND(${char('DEX')}>${char('SIZ')},${char('STR')}>${char('SIZ')}),9,TRUE,8)-MIN(5,MAX(0,INT(@age/10)-3)))`,
					at('main', 304, 192, 112, 64)
				),
				f('condition', l.condition, 'tags', [], at('main', 432, 192, 432, 64)),
				text('result', '', { ...at('main', 0, 272, 640, 64), rules }),
				f('bonus', l.bonus, 'number', 0, at('main', 656, 272, 208, 64)),
				text('lose_ok', '0', at('main', 440, 480, 136, 64)),
				text('lose_no', '1d6', at('main', 584, 480, 136, 64)),
				f('lost', l.lost, 'number', 0, at('main', 728, 480, 136, 64)),
				f(
					'chars',
					l.chars,
					'table',
					Object.entries(C).map(([key, called]) => ({
						id: key,
						cells: { ch_name: called, ...(chars[key] && { ch_value: chars[key] }) }
					})),
					{
						columns: [
							column('ch_name', c.name),
							column('ch_value', c.value, 'number', {
								rules: [
									check('roll', 'ch_roll', '@ch_value', '@ch_name'),
									{
										id: 'dice',
										when: on('dice'),
										if: 'SUM(@chars[ch_value]) = 0',
										then: [
											`@ch_value = IF(OR(${['SIZ', 'INT', 'EDU'].map((x) => `@ch_name=${q(C[x])}`).join(',')}),(2d6+6)*5,3d6*5)`
										]
									}
								]
							}),
							column('ch_half', c.half, 'formula', { formula: 'INT(@ch_value/2)' }),
							column('ch_fifth', c.fifth, 'formula', { formula: 'INT(@ch_value/5)' }),
							column('ch_roll', c.roll, 'button')
						],
						...at('main', 0, 352, 424, 400)
					}
				),
				f(
					'weapons',
					l.weapons,
					'table',
					['fist', ...(given.weapons ?? [])].map((key) => {
						const [called, skill, damage, db, ammo, about] = w.weapons[key];
						return {
							id: key,
							cells: {
								...{ w_name: called, w_skill: skill, w_dmg: damage, w_about: about },
								...(db && { w_db: db }),
								...(ammo && { w_ammo: ammo })
							}
						};
					}),
					{
						columns: [
							column('w_name', c.name, 'text', {
								rules: [
									check('attack', 'w_go', '@w_total', '@w_name'),
									{
										id: 'harm',
										when: { press: 'w_hit' },
										then: [
											`@result = @w_name&": "&MAX(0,${written('@w_dmg')}+IFS(@w_db=${q(w.adds.full)},${ADDS},@w_db=${q(w.adds.half)},INT((${ADDS})/2),TRUE,0))&${q(says.damage)}`
										]
									}
								]
							}),
							column('w_skill', c.skill, 'choice', {
								choices: ['brawl', 'handgun', 'rifle', 'throw'].map((x) => S[x][0])
							}),
							column('w_total', c.total, 'formula', {
								formula: 'XLOOKUP(@w_skill,@skills[s_name],@skills[s_total],0)'
							}),
							column('w_dmg', c.damage),
							column('w_db', c.db, 'choice', { choices: Object.values(w.adds) }),
							column('w_ammo', c.ammo, 'number', {
								rules: [
									{ id: 'shot', when: { press: 'w_go' }, if: '@w_ammo > 0', then: ['@w_ammo -= 1'] }
								]
							}),
							column('w_about', c.about),
							column('w_go', c.attack, 'button'),
							column('w_hit', c.harm, 'button')
						],
						...at('main', 0, 768, 864, 240)
					}
				),
				f('occ_by', l.occ_by, 'choice', w.points[by], {
					choices: w.points,
					...at('main', 0, 1024, 272, 64)
				}),
				formula(
					'occ_left',
					`IF(@occ_by=${q(w.points[0])},${char('EDU')}*4,${char('EDU')}*2+2*IFS(${['STR', 'DEX', 'APP', 'POW'].map((x, i) => `@occ_by=${q(w.points[i + 1])},${char(x)}`).join(',')},TRUE,0))-SUM(@skills[s_occ])`,
					at('main', 288, 1024, 208, 64)
				),
				formula('int_left', `${char('INT')}*2-SUM(@skills[s_int])`, at('main', 512, 1024, 176, 64)),
				formula('sum', 'SUM(@chars[ch_value])', at('main', 728, 552, 136, 64)),
				f(
					'skills',
					l.skills,
					'table',
					Object.entries(S).map(([key, [called, base]]) => ({
						id: key,
						cells: {
							s_name: words[rename[key]] ?? called,
							s_base: String(base),
							...(occ[key] && { s_occ: occ[key] }),
							...(int[key] && { s_int: int[key] }),
							s_tick: [false]
						}
					})),
					{
						columns: [
							column('s_name', c.skill),
							column('s_base', c.base),
							column('s_occ', c.occ, 'number'),
							column('s_int', c.int, 'number'),
							column('s_grow', c.grow, 'number', {
								rules: [
									{
										id: 'grow',
										when: on('grow'),
										if: '@s_tick > 0',
										then: ['@s_grow += IF(1d100>MIN(@s_total,95),1d10,0)', '@s_tick = 0']
									}
								]
							}),
							column('s_total', c.total, 'formula', {
								formula: `IFS(@s_base="DEX/2",INT(${char('DEX')}/2),@s_base="EDU",${char('EDU')},TRUE,IFERROR(@s_base+0,0))+@s_occ+@s_int+@s_grow`
							}),
							column('s_half', c.half, 'formula', { formula: 'INT(@s_total/2)' }),
							column('s_fifth', c.fifth, 'formula', { formula: 'INT(@s_total/5)' }),
							column('s_tick', c.tick, 'track', {
								rules: [
									check('roll', 's_roll', '@s_total', '@s_name', [
										// A bonus die earns no tick, and these two never do.
										`@s_tick = IF(AND(${HELD},@bonus<=0,@s_name<>${q(S.credit[0])},@s_name<>${q(S.mythos[0])}),1,@s_tick)`
									])
								]
							}),
							column('s_roll', c.roll, 'button')
						],
						...at('main', 0, 1104, 864, 1920)
					}
				),
				...['looks', 'beliefs', 'people', 'places', 'treasure', 'traits', 'scars', 'strange'].map(
					(id, i) =>
						text(id, words[id] ?? '', at('story', (i % 2) * 440, Math.floor(i / 2) * 112, 424, 96))
				),
				f('cash', l.cash, 'number', given.cash ?? 0, at('story', 0, 448, 208, 64)),
				formula(
					'cash_start',
					`IFS(${income(0.5, rating, `${rating}*2`, `${rating}*5`, `${rating}*20`, 50000)})`,
					at('story', 224, 448, 208, 64)
				),
				formula(
					'assets',
					`IFS(${income(0, `${rating}*10`, `${rating}*50`, `${rating}*500`, `${rating}*2000`, 5000000)})`,
					at('story', 448, 448, 208, 64)
				),
				formula(
					'spend',
					`IFS(${income(0.5, 2, 10, 50, 250, 5000)})`,
					at('story', 672, 448, 192, 64)
				)
			],
			holds: [
				button('luck', 440, 352, 136),
				button('push', 584, 352, 136),
				button('spend', 728, 352, 136),
				button('san', 440, 416, 424),
				button('dice', 440, 560, 272),
				button('fill', 440, 632, 424),
				button('grow', 704, 1032, 160),
				{
					kind: 'backpack',
					name: l.gear,
					spot: at('story', 0, 528, 864, 208),
					holds: words.gear.map((called) => ({ kind: 'item', name: called }))
				}
			]
		};
	}

	const foe = (name, { hp, dex, fight, dodge, damage, armour }, more = {}) => ({
		kind: 'character',
		name,
		...more,
		fields: {
			HP: [hp, hp],
			[C.DEX]: dex,
			[l.fight]: fight,
			[l.dodge]: dodge,
			[l.armour]: armour
		},
		holds: [
			{ kind: 'move', name: m.attack, fields: { Dice: `CC<={${l.fight}}` } },
			{ kind: 'move', name: m.dodge, fields: { Dice: `CC<={${l.dodge}}` } },
			{ kind: 'move', name: m.damage, fields: { Dice: damage } }
		]
	});

	const EDITH = investigator('edith_', {
		name: w.edith.name,
		words: 'edith',
		age: 28,
		luck: 55,
		cash: 50,
		chars: { STR: 40, CON: 50, SIZ: 50, DEX: 60, APP: 60, INT: 70, POW: 60, EDU: 70 },
		occ: {
			credit: 25,
			art: 35,
			history: 35,
			library: 50,
			own: 10,
			psychology: 45,
			persuade: 45,
			talk: 35
		},
		int: { spot: 35, listen: 25, stealth: 20, drive: 20, aid: 20, handgun: 20 },
		rename: { art: 'art', own: 'mother' },
		weapons: ['revolver'],
		more: { at: [5, 6] }
	});
	const TOM = investigator('tom_', {
		name: w.tom.name,
		words: 'tom',
		age: 34,
		luck: 45,
		by: 1,
		cash: 30,
		chars: { STR: 70, CON: 65, SIZ: 65, DEX: 55, APP: 40, INT: 55, POW: 50, EDU: 60 },
		occ: {
			credit: 15,
			art: 25,
			climb: 30,
			drive: 40,
			electric: 40,
			mechanic: 55,
			heavy: 30,
			brawl: 25
		},
		int: { rifle: 25, dodge: 20, spot: 25, jump: 10, listen: 20, throw: 10 },
		rename: { art: 'art', own: 'mother' },
		weapons: ['wrench', 'shotgun'],
		more: { at: [6, 6] }
	});
	const card = (key, x, y, seen) => {
		const [name, text] = w.clues[key];
		return {
			kind: 'note',
			name,
			at: [x, y],
			...(seen && { seen }),
			fields: { Picture: `/maps/clues/${key}.svg`, Text: text, Size: 2 }
		};
	};

	return {
		format: 2,
		dice: 'Cthulhu7th',
		room: {
			id: 'room',
			kind: 'room',
			name: w.name,
			fields: [f('round', w.turn, 'clock', 1)],
			holds: [
				note(w.how.name, w.how.text),
				note(w.notice.name, w.notice.text),
				{
					kind: 'scene',
					name: w.mill,
					fields: { Columns: 12, Rows: 8, Picture: '/maps/mill.svg' },
					holds: [
						EDITH,
						TOM,
						foe(
							w.silas,
							{ hp: 12, dex: 45, fight: 50, dodge: 22, damage: '1d6+1d4', armour: 0 },
							{ at: [9, 2], seen: 'gm', open: 'owner' }
						)
					]
				},
				{
					kind: 'scene',
					name: w.board,
					fields: { Columns: 10, Rows: 6, Picture: '/maps/board.svg' },
					holds: [
						card('letter', 1, 1),
						card('photo', 4, 1),
						card('page', 7, 1, 'gm'),
						card('boots', 2, 4, 'gm'),
						card('ledger', 6, 4, 'gm')
					]
				},
				{
					kind: 'scene',
					name: w.cellar,
					seen: 'gm',
					fields: { Columns: 8, Rows: 6, Picture: '' }
				},
				{
					kind: 'backpack',
					name: w.keeper.name,
					seen: 'gm',
					holds: ['truth', 'clues', 'san', 'harm'].map((key) => note(...w.keeper[key]))
				}
			]
		},
		templates: [
			investigator('new_', { name: w.blank }),
			foe(
				w.foe,
				{ hp: 10, dex: 50, fight: 40, dodge: 25, damage: '1d3', armour: 0 },
				{ open: 'owner' }
			)
		]
	};
}

/** Each table by its file's name. */
export const tables = Object.fromEntries([en, zh].map((w) => [w.file, table(w)]));

if (process.argv[1] === fileURLToPath(import.meta.url))
	for (const [name, made] of Object.entries(tables)) {
		const file = fileURLToPath(new URL(`../../systems/${name}.json`, import.meta.url));
		const how = { ...(await resolveConfig(file)), filepath: file };
		writeFileSync(file, await format(JSON.stringify(made), how));
	}
