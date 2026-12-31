#!/usr/bin/env node
// Makes the site's two 3.5 tables, which differ in their words alone.
//
//   node scripts/srd35/make.mjs     writes systems/srd35.json and systems/srd35-zh.json

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';
import { ABILITIES, CLASSES, HELPS, LOADS, RACES, SKILLS } from './data.mjs';
import en from './en.mjs';
import zh from './zh.mjs';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
/** A list with its columns named in the first line. */
function list(file) {
	const [head, ...lines] = read(file).trimEnd().split('\n');
	const names = head.split('\t');
	return lines.map((l) => Object.fromEntries(l.split('\t').map((v, i) => [names[i], v])));
}
const [WEAPONS, ARMOUR, SPELLS, FEATS, FEATURES] = [
	...['weapons', 'armour', 'spells', 'feats', 'features']
].map((name) => list(`./${name}.tsv`));
const PHRASES = new Map(list('./phrases.tsv').map((p) => [p.en, p.zh]));

const q = (s) => `"${s.replaceAll('"', '""')}"`;
const slug = (s) =>
	s
		.toLowerCase()
		.replace(/[’']/g, '')
		.replace(/[^a-z0-9]+/g, '-');
const at = (tab, x, y, w, h) => ({ tab, box: { x, y, w, h } });
const f = (id, label, kind, value, more = {}) => ({ id, label, kind, value, ...more });
const column = (id, name, kind = 'text', more = {}) => ({ id, name, kind, ...more });
const note = (name, text, more = {}) => ({ kind: 'note', name, ...more, fields: { Text: text } });
/** A blank cell is left out. */
const cells = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null));
const sum = (parts) => parts.filter(Boolean).join('+');
/** Its columns on a card: each by its id, at x, y, wide and high. One that isn't named stays off. */
const onCard = (columns, places) =>
	columns.map((c) => {
		const [x, y, w, h = c.kind === 'button' ? 48 : 56] = places[c.id] ?? [];
		return x === undefined ? c : { ...c, box: { x, y, w, h } };
	});
const signed = (x) => `IF(${x}<0,"−"&ABS(${x}),"+"&(${x}))`;
const LEVELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Dice written in a text, such as 2d6+1 or 3, with up to 99 dice. Of 1d6/1d4, the first. */
function written(x, dice = (n, sides) => `(${n})d(${sides})`) {
	// How many digits stand before the d. Without any it is one die.
	const lead = `IFERROR(LEN(LEFT(${x},2)+0),IFERROR(LEN(LEFT(${x},1)+0),0))`;
	const many = `IFERROR(LEFT(${x},2)+0,IFERROR(LEFT(${x},1)+0,1))`;
	const after = (letters) => `(MID(${x},${lead}+2,${letters})+0)`;
	const sides = `IFERROR(${after(3)},IFERROR(${after(2)},${after(1)}))`;
	const plus = `IFERROR(MID(${x},${lead}+2+LEN(${sides}),5)+0,0)`;
	return `IF(${x}="",0,IFERROR(${x}+0,${dice(many, sides)}+${plus}))`;
}

function table(w) {
	const { labels: l, columns: c, moves: m, says, use } = w;
	const chinese = w.file.endsWith('-zh');
	const named = (o) => (chinese ? o.zh : o.name);
	const phrase = (s) => (chinese && s ? (PHRASES.get(s) ?? s) : s);

	// -------------------------------------------------------------- the rulebook's tables
	const book = {};
	function rules(key, columns, rows, wide = 1200) {
		book[key] = {
			at: `rule_${key}!${key}`,
			columns,
			rows: new Map(rows.map((r) => [r.id, r])),
			thing: {
				id: `rule_${key}`,
				kind: 'note',
				name: w.book[key],
				owner: 'GM',
				open: 'all',
				tabs: [{ id: 'main', name: w.book[key] }],
				fields: [
					f(key, w.book[key], 'table', rows, {
						columns,
						pages: true,
						hideLabel: true,
						...at('main', 0, 0, wide, 800)
					})
				]
			}
		};
		return book[key];
	}
	const col = (key, id) => `@{${book[key].at}}[${id}]`;
	const look = (what, key, id, none = 0) =>
		`XLOOKUP(${what},${col(key, book[key].columns[0].id)},${col(key, id)},${none})`;

	const plus = (n) => (n < 0 ? `−${-n}` : `+${n}`);
	rules(
		'races',
		[
			column('r_name', c.name),
			column('r_size', c.size),
			column('r_feet', c.feet, 'number'),
			...ABILITIES.map((a) => column(`r_${a}`, w.abilities[a], 'number')),
			column('r_skills', c.skills),
			column('r_saves', c.allSaves, 'number'),
			column('r_extra', c.extraPoints, 'number'),
			column('r_about', c.about)
		],
		Object.entries(RACES).map(([id, r]) => ({
			id,
			cells: cells({
				r_name: w.races[id][0],
				r_size: r.small ? w.small : w.medium,
				r_feet: r.feet,
				...Object.fromEntries(ABILITIES.map((a, i) => [`r_${a}`, r.by?.[i] || ''])),
				r_skills: Object.entries(r.skills ?? {})
					.map(([k, n]) => `${w.skills[k]} ${plus(n)}`)
					.join(', '),
				r_saves: r.saves,
				r_extra: r.extra,
				r_about: w.races[id][1]
			})
		}))
	);
	rules(
		'classes',
		[
			column('k_name', c.name),
			column('k_die', c.die, 'number'),
			column('k_points', c.pointsEach, 'number'),
			column('k_attack', c.attackEach, 'number'),
			...['fort', 'ref', 'will'].map((s) => column(`k_${s}`, w.saves[s])),
			column('k_by', c.castsBy),
			column('k_short', c.inSpells),
			column('k_skills', c.classSkills)
		],
		Object.entries(CLASSES).map(([id, k]) => ({
			id,
			cells: cells({
				k_name: w.classes[id],
				k_die: k.die,
				k_points: k.points,
				k_attack: k.attack / 4,
				...Object.fromEntries(
					['fort', 'ref', 'will'].map((s, i) => [`k_${s}`, k.good[i] ? w.good : w.poor])
				),
				k_by: k.by && w.abilities[k.by],
				k_short: k.slots && w.short[id],
				k_skills: k.skills.map((s) => w.skills[s]).join(', ')
			})
		}))
	);
	rules(
		'features',
		[column('e_name', c.name), column('e_text', c.gains)],
		FEATURES.map((x) => {
			const id = x.class.toLowerCase();
			return {
				id: `${id}-${x.level}`,
				cells: { e_name: `${w.classes[id]} ${x.level}`, e_text: chinese ? x.zh : x.gains }
			};
		})
	);
	rules(
		'day',
		[
			column('d_name', c.name),
			...LEVELS.map((n) => column(`d_${n}`, String(n), 'number')),
			column('d_known', c.known)
		],
		Object.entries(CLASSES).flatMap(([id, k]) =>
			(k.slots ?? []).map((line, i) => ({
				id: `${id}-${i + 1}`,
				cells: {
					d_name: `${w.classes[id]} ${i + 1}`,
					...Object.fromEntries(
						line.split(' ').flatMap((n, j) => (n === '-' ? [] : [[`d_${j}`, Number(n)]]))
					),
					...(k.known && { d_known: k.known[i].replaceAll(' ', ' / ') })
				}
			}))
		)
	);
	rules(
		'skills',
		[
			column('k_name', c.name),
			column('k_by', c.ability),
			column('k_check', c.armourCounts, 'number'),
			column('k_trained', c.trained),
			column('k_helps', c.helpedBy)
		],
		Object.entries(SKILLS).map(([id, [by, check, trained]]) => ({
			id,
			cells: cells({
				k_name: w.skills[id],
				k_by: w.abilities[by],
				k_check: check || '',
				k_trained: trained ? w.yes : '',
				k_helps: HELPS.filter(([to]) => to === id)
					.map(([, from]) => w.skills[from])
					.join(', ')
			})
		}))
	);
	rules(
		'feats',
		[
			column('t_name', c.name),
			column('t_kind', c.kind),
			column('t_needs', c.needs),
			column('t_text', c.benefit)
		],
		FEATS.map((x) => ({
			id: slug(x.name),
			cells: cells({
				t_name: named(x),
				t_kind: w.feats[x.type],
				t_needs: chinese ? x.zhNeeds : x.needs,
				t_text: chinese ? x.zhBenefit : x.benefit
			})
		}))
	);
	/** How much of strength goes into its damage, unless its wielder says otherwise. */
	const strength = (x) => (x.use === 'two' ? 1.5 : /bow/i.test(x.name) || x.name === 'Net' ? 0 : 1);
	rules(
		'weapons',
		[
			column('g_name', c.name),
			column('g_kind', c.kind),
			column('g_use', c.held),
			column('g_small', c.damageSmall),
			column('g_medium', c.damage),
			column('g_critical', c.critical),
			column('g_range', c.range, 'number'),
			column('g_str', c.strEach, 'number'),
			column('g_type', c.type),
			column('g_lb', c.weight),
			column('g_cost', c.cost)
		],
		WEAPONS.map((x) => ({
			id: slug(x.name),
			cells: cells({
				g_name: named(x),
				g_kind: w.kinds[x.kind],
				g_use: use[x.use],
				g_small: x.small,
				g_medium: x.medium,
				g_critical: x.critical,
				g_range: x.range && Number(x.range),
				g_str: strength(x),
				g_type: w.harm(x.type),
				g_lb: w.special(x.lb),
				g_cost: w.price(x.cost)
			})
		}))
	);
	rules(
		'armour',
		[
			column('h_name', c.name),
			column('h_kind', c.kind),
			column('h_bonus', c.ac, 'number'),
			column('h_dex', c.mostDex, 'number'),
			column('h_check', c.check, 'number'),
			column('h_fail', c.failure, 'number'),
			column('h_lb', c.weight, 'number'),
			column('h_cost', c.cost)
		],
		ARMOUR.map((x) => {
			const n = (v) => (v === '' ? '' : Number(v));
			return {
				id: slug(x.name),
				cells: cells({
					h_name: named(x),
					h_kind: w.armour[x.kind],
					h_bonus: n(x.bonus),
					h_dex: n(x.dex),
					h_check: n(x.check),
					h_fail: n(x.failure),
					h_lb: n(x.lb),
					h_cost: w.price(x.cost)
				})
			};
		})
	);
	rules(
		'spells',
		[
			column('p_name', c.name),
			column('p_for', c.spellFor),
			column('p_school', c.school),
			column('p_parts', c.parts),
			column('p_time', c.time),
			column('p_range', c.range),
			column('p_lasts', c.lasts),
			column('p_save', c.save),
			column('p_resist', c.resist),
			column('p_text', c.effect)
		],
		SPELLS.map((x) => ({
			id: slug(x.name),
			cells: cells({
				p_name: named(x),
				p_for: w.spellFor(x.level),
				p_school: phrase(x.school),
				p_parts: x.parts,
				p_time: phrase(x.time),
				p_range: phrase(x.range),
				p_lasts: phrase(x.duration),
				p_save: phrase(x.save),
				p_resist: phrase(x.resist),
				p_text: chinese ? x.zhEffect : x.effect
			})
		}))
	);
	rules(
		'loads',
		[
			column('b_str', w.abilities.Str, 'number'),
			column('b_light', c.light, 'number'),
			column('b_medium', c.mediumLoad, 'number'),
			column('b_heavy', c.heavy, 'number')
		],
		LOADS.map((n, i) => ({
			id: `strength-${i + 1}`,
			cells: {
				b_str: i + 1,
				b_light: Math.floor(n / 3),
				b_medium: Math.floor((n * 2) / 3),
				b_heavy: n
			}
		}))
	);
	rules(
		'conditions',
		[column('o_name', c.name), column('o_text', c.effect)],
		w.conditions.map(([name, text], i) => ({
			id: `condition-${i + 1}`,
			cells: { o_name: name, o_text: text }
		}))
	);

	/** A row of the rulebook on a sheet, where it follows its own. */
	function taken(key, id, own, more = {}) {
		const row = book[key].rows.get(id);
		if (!row) throw new Error(`The rulebook has no ${key}: ${id}`);
		const from = Object.entries(own).map(([mine, its]) => [mine, row.cells[its]]);
		return {
			id,
			cells: cells({ ...Object.fromEntries(from), ...more }),
			link: { table: book[key].at, row: id }
		};
	}

	// ---------------------------------------------------------------------- the sheet
	const mod = (a) => `XLOOKUP(${q(w.abilities[a])},@abil[ab_name],@abil[ab_mod],0)`;
	const race = (id, none = 0) => look('@race', 'races', id, none);
	const SMALL = `(${race('r_size', '""')}=${q(w.small)})`;
	const ofClass = (id, none = 0) => look('@c_name', 'classes', id, none);
	const HP = `MAX(@level,SUM(@classes[c_hp])+${mod('Con')}*@level)`;
	const POINTS = `(MAX(1,${ofClass('k_points')}+${mod('Int')})+${race('r_extra')})`;
	const WORN = '@a_on>0';
	const MOST = `INT(${look(`XLOOKUP(${q(w.abilities.Str)},@abil[ab_name],@abil[ab_total],0)`, 'loads', 'b_heavy')}*IF(${SMALL},0.75,1))`;
	const LOAD = `IF(${MOST}=0,"",INT(${MOST}/3)&" / "&INT(${MOST}*2/3)&" / "&${MOST}&${q(w.lb)})`;

	// The die stands first in the last roll until the next line reads it: the chat shows a roll
	// only where its dice were written.
	const DIE = '(LEFT(@result,2)+0)';
	const d20 = (total, name, tail = '""') => [
		'@result = RIGHT("\u2007"&(1d20),2)',
		`@result = (${DIE}+${total}+@now)&" "&${name}&" · "&${DIE}&${signed(`(${total}+@now)`)}&${tail}`,
		'@now = 0'
	];

	const CASTS = look('@caster', 'classes', 'k_by', '""');
	const CASTING = `XLOOKUP(${CASTS},@abil[ab_name],@abil[ab_mod],0)`;
	const DAY = (n) => {
		const base = look('@caster&" "&@casts', 'day', `d_${n}`, '""');
		const more = n ? `IF(@casting>=${n},INT((@casting-${n})/4)+1,0)` : '0';
		return `IF(${base}&""="",0,${base}+${more})`;
	};

	/** `k` keeps the ids of one sheet's Moves apart from another's. */
	function hero(k, given) {
		const { name, abilities = {}, levels = [], ranks = {}, prepared = {}, slots = [] } = given;
		const on = (id) => ({ press: `${k}${id}!` });
		const button = (id, tab, x, y, width) => ({
			id: k + id,
			kind: 'move',
			name: m[id],
			spot: at(tab, x, y, width, 48),
			fields: { Dice: '' }
		});
		const formula = (id, by, place, more) =>
			f(id, l[id], 'formula', '', { formula: by, ...place, ...more });
		const number = (id, place, value = given[id] ?? 0) => f(id, l[id], 'number', value, place);
		const text = (id, place, value = given.words?.[id] ?? '') => f(id, l[id], 'text', value, place);
		const [hp = 0, hpMax = hp] = given.hp ?? [];

		return {
			id: k + 'sheet',
			kind: 'character',
			name,
			...given.more,
			tabs: Object.entries(w.tabs).map(([id, name]) => ({ id, name })),
			fields: [
				f('picture', 'Picture', 'image', '', { hideLabel: true, ...at('main', 0, 0, 160, 176) }),
				f('race', l.race, 'choice', given.race ? w.races[given.race][0] : '', {
					from: book.races.at,
					...at('main', 176, 0, 176, 64)
				}),
				text('alignment', at('main', 368, 0, 176, 64)),
				formula('level', 'SUM(@classes[c_level])', at('main', 560, 0, 112, 64)),
				number('xp', at('main', 688, 0, 176, 64)),
				f(
					'hp',
					l.hp,
					'resource',
					{ cur: hp, max: hpMax },
					{
						bar: true,
						...at('main', 176, 80, 240, 96),
						rules: [
							{ id: 'fill', when: on('fill'), then: [`@hp += ${HP}-@hp.max`, `@hp.max = ${HP}`] },
							{ id: 'rest', when: on('rest'), then: ['@hp = MIN(@hp.max,@hp+@level)'] }
						]
					}
				),
				formula(
					'ac',
					`10+SUM(@armour[a_total])+MIN(${mod('Dex')},@armour[a_most],99)+${SMALL}*1+@natural+@deflect+@dodge`,
					at('main', 432, 80, 96, 96)
				),
				formula(
					'touch',
					`10+MIN(${mod('Dex')},@armour[a_most],99)+${SMALL}*1+@deflect+@dodge`,
					at('main', 544, 80, 96, 96)
				),
				formula(
					'flat',
					`@ac-@dodge-MAX(0,MIN(${mod('Dex')},@armour[a_most],99))`,
					at('main', 656, 80, 96, 96)
				),
				formula(
					'speed',
					`IF(AND(COUNTIF(@armour[a_slow],1)>0,@race<>${q(w.races.dwarf[0])}),IF(${race('r_feet')}>=30,20,15),${race('r_feet')})+@speed_more`,
					at('main', 768, 80, 96, 96)
				),
				formula('attack', 'SUM(@classes[c_attack])', at('main', 0, 192, 128, 64)),
				formula('grapple', `@attack+${mod('Str')}-4*${SMALL}`, at('main', 144, 192, 128, 64)),
				formula('initiative', `${mod('Dex')}+@quick`, at('main', 288, 192, 128, 64)),
				f('condition', l.condition, 'tags', [], at('main', 432, 192, 432, 64)),
				f('result', l.result, 'text', '', {
					...at('main', 0, 272, 640, 64),
					rules: [
						{ id: 'first', when: on('initiative'), then: d20('@initiative', q(l.initiative)) }
					]
				}),
				number('now', at('main', 656, 272, 208, 64)),
				f(
					'abil',
					l.abilities,
					'table',
					ABILITIES.map((a) => ({
						id: a,
						cells: cells({ ab_name: w.abilities[a], ab_score: abilities[a] })
					})),
					{
						columns: [
							column('ab_name', c.ability),
							column('ab_score', c.score, 'number', {
								rules: [
									{ id: 'roll', when: { press: 'ab_roll' }, then: d20('@ab_mod', '@ab_name') }
								]
							}),
							column('ab_race', c.race, 'formula', {
								formula: `IFS(${ABILITIES.map((a) => `@ab_name=${q(w.abilities[a])},${race(`r_${a}`)}`).join(',')},TRUE,0)+0`
							}),
							column('ab_more', c.other, 'number'),
							column('ab_total', c.total, 'formula', {
								formula: 'IF(@ab_score=0,0,@ab_score+@ab_race+@ab_more)'
							}),
							column('ab_mod', c.modifier, 'formula', {
								formula: 'IF(@ab_score=0,0,INT((@ab_total-10)/2))'
							}),
							column('ab_roll', c.roll, 'button')
						],
						...at('main', 0, 352, 544, 336)
					}
				),
				number('quick', at('main', 560, 416, 144, 64)),
				number('speed_more', at('main', 720, 416, 144, 64)),
				number('natural', at('main', 560, 496, 144, 64)),
				number('deflect', at('main', 720, 496, 144, 64)),
				number('dodge', at('main', 560, 576, 144, 64)),
				text('extra', at('main', 720, 576, 144, 64)),
				f(
					'saves',
					l.saves,
					'table',
					['fort', 'ref', 'will'].map((s) => ({ id: s, cells: { v_name: w.saves[s] } })),
					{
						columns: [
							column('v_name', c.save),
							column('v_base', c.base, 'formula', {
								formula: `IFS(${['fort', 'ref', 'will'].map((s) => `@v_name=${q(w.saves[s])},SUM(@classes[c_${s}])`).join(',')},TRUE,0)`
							}),
							column('v_mod', c.modifier, 'formula', {
								formula: `IFS(@v_name=${q(w.saves.fort)},${mod('Con')},@v_name=${q(w.saves.ref)},${mod('Dex')},@v_name=${q(w.saves.will)},${mod('Wis')},TRUE,0)`
							}),
							column('v_more', c.other, 'number', {
								rules: [{ id: 'roll', when: { press: 'v_roll' }, then: d20('@v_total', '@v_name') }]
							}),
							column('v_total', c.total, 'formula', {
								formula: `@v_base+@v_mod+${race('r_saves')}+@v_more`
							}),
							column('v_roll', c.roll, 'button')
						],
						...at('main', 0, 704, 544, 224)
					}
				),
				formula('penalty', 'SUM(@armour[a_check])', at('main', 560, 832, 144, 64)),
				formula('failure', 'SUM(@armour[a_fail])', at('main', 720, 832, 144, 64)),
				f(
					'classes',
					l.classes,
					'table',
					levels.map(([id, n, hp, points]) =>
						taken('classes', id, { c_name: 'k_name' }, { c_level: n, c_hp: hp, c_points: points })
					),
					{
						columns: [
							column('c_name', c.class, 'choice', { from: book.classes.at }),
							column('c_level', c.level, 'number', {
								rules: [
									{
										id: 'gains',
										when: { press: 'c_up' },
										if: `${look('@c_name&" "&(@c_level+1)', 'features', 'e_text', '""')}<>""`,
										then: [
											`@features += {@e_name: @c_name&" "&(@c_level+1), @e_text: ${look('@c_name&" "&(@c_level+1)', 'features', 'e_text', '""')}}`
										]
									},
									{
										id: 'up',
										when: { press: 'c_up' },
										if: `${ofClass('k_die')}>0`,
										then: [
											`@c_points += ${POINTS}*IF(@level=0,4,1)`,
											`@c_hp += IF(@level=0,${ofClass('k_die')},1d(${ofClass('k_die')}))`,
											'@c_level += 1',
											`@hp += ${HP}-@hp.max`,
											`@hp.max = ${HP}`
										]
									}
								]
							}),
							column('c_hp', c.hpRolled, 'number'),
							column('c_points', c.skillPoints, 'number'),
							column('c_attack', c.attack, 'formula', {
								formula: `INT(@c_level*${ofClass('k_attack')})`
							}),
							...['fort', 'ref', 'will'].map((s) =>
								column(`c_${s}`, w.saves[s], 'formula', {
									formula: `IF(@c_level=0,0,IF(${ofClass(`k_${s}`, '""')}=${q(w.good)},2+INT(@c_level/2),INT(@c_level/3)))`
								})
							),
							column('c_up', c.up, 'button')
						],
						...at('main', 0, 944, 864, 176)
					}
				),
				f(
					'weapons',
					l.weapons,
					'table',
					(given.weapons ?? []).map(([id, more]) =>
						taken('weapons', id, { w_name: 'g_name' }, more)
					),
					{ cards: true, columns: weaponColumns(), ...at('main', 0, 1136, 864, 560) }
				),
				f(
					'armour',
					l.armour,
					'table',
					(given.armour ?? []).map((id) =>
						taken(
							'armour',
							id,
							{
								a_name: 'h_name',
								a_kind: 'h_kind',
								a_ac: 'h_bonus',
								a_dex: 'h_dex',
								a_pen: 'h_check'
							},
							{ a_on: [true], a_spell: book.armour.rows.get(id).cells.h_fail }
						)
					),
					{ cards: true, columns: armourColumns(), ...at('main', 0, 1712, 864, 352) }
				),
				...skillFields(ranks, given.more_class),
				f(
					'feats',
					l.feats,
					'table',
					(given.feats ?? []).map((id) =>
						taken('feats', id, { t_name: 't_name', t_text: 't_text' })
					),
					{
						from: book.feats.at,
						columns: [column('t_name', c.name), column('t_text', c.benefit)],
						...at('feats', 0, 0, 864, 400)
					}
				),
				f(
					'features',
					l.features,
					'table',
					levels.flatMap(([id, n]) =>
						Array.from({ length: n }, (_, i) => `${id}-${i + 1}`)
							.filter((x) => book.features.rows.has(x))
							.map((x) => taken('features', x, { e_name: 'e_name', e_text: 'e_text' }))
					),
					{
						from: book.features.at,
						columns: [column('e_name', c.name), column('e_text', c.gains)],
						...at('feats', 0, 416, 864, 480)
					}
				),
				...spellFields(on, given, prepared, slots),
				...['pp', 'gp', 'sp', 'cp'].map((id, i) => number(id, at('gear', i * 128, 0, 112, 64))),
				formula('loads', LOAD, at('gear', 528, 0, 336, 64)),
				...['languages', 'deity', 'looks', 'story'].map((id, i) =>
					text(id, at('gear', (i % 2) * 440, 320 + Math.floor(i / 2) * 112, 424, 96))
				)
			],
			holds: [
				button('initiative', 'main', 560, 352, 304),
				button('fill', 'main', 560, 704, 304),
				button('rest', 'main', 560, 768, 304),
				{
					kind: 'backpack',
					name: given.bag ?? l.gear,
					spot: at('gear', 0, 80, 864, 224),
					holds: (given.words?.gear ?? []).map((name) => ({ kind: 'item', name }))
				}
			]
		};
	}

	function weaponColumns() {
		const of = (id, none = '""') => look('@w_name', 'weapons', id, none);
		// A bow takes a penalty for low strength though it takes no bonus, and a crossbow neither.
		const CROSSBOW = `COUNTIF(@w_name,${q(`*${w.crossbow}*`)})>0`;
		const FLAT = `(INT(IF(AND(${mod('Str')}<0,NOT(${CROSSBOW})),1,@w_str_n)*${mod('Str')})+@w_magic+@w_harm)`;
		const CRIT = `(${of('g_critical')}&"")`;
		const THREAT = `IFERROR(LEFT(${CRIT},2)+0,20)`;
		const TIMES = `(IF(LEFT(${CRIT},1)="×",MID(${CRIT},2,1),RIGHT(${CRIT},1))+0)`;
		const harm = (id, press, dice, flat, word) => ({
			id,
			when: { press },
			if: '@w_dice<>""',
			then: [
				`@result = MAX(1,${dice}+${flat})+${written('@extra')}&${q(word)}&@w_name`,
				'@extra = ""'
			]
		});
		const columns = [
			column('w_name', c.weapon, 'choice', {
				from: book.weapons.at,
				rules: [
					{
						id: 'attack',
						when: { press: 'w_go' },
						then: d20(
							'@w_total',
							'@w_name',
							`IFS(${DIE}=20,${q(says.twenty)},${DIE}=1,${q(says.one)},${DIE}>=${THREAT},${q(says.threat)},TRUE,"")`
						)
					},
					harm('harm', 'w_hit', written('@w_dice'), FLAT, says.damage),
					harm(
						'critical',
						'w_crit',
						written('@w_dice', (n, sides) => `(${n}*${TIMES})d(${sides})`),
						`${FLAT}*${TIMES}`,
						says.critical
					)
				]
			}),
			column('w_by', c.with, 'choice', { choices: [w.abilities.Str, w.abilities.Dex] }),
			column('w_str', c.strTo, 'choice', { choices: Object.values(w.shares) }),
			column('w_magic', c.magic, 'number'),
			column('w_hit_more', c.toHit, 'number'),
			column('w_harm', c.toDamage, 'number'),
			column('w_total', c.attack, 'formula', {
				formula: `@attack+IFS(@w_by=${q(w.abilities.Dex)},${mod('Dex')},@w_by=${q(w.abilities.Str)},${mod('Str')},${of('g_use')}=${q(use.ranged)},${mod('Dex')},TRUE,${mod('Str')})+${SMALL}*1+@w_magic+@w_hit_more`
			}),
			column('w_dice', c.damage, 'formula', {
				formula: `IF(${SMALL},${of('g_small')},${of('g_medium')})&""`
			}),
			column('w_str_n', c.strEach, 'formula', {
				formula: `IFS(@w_str=${q(w.shares.none)},0,@w_str=${q(w.shares.half)},0.5,@w_str=${q(w.shares.full)},1,@w_str=${q(w.shares.more)},1.5,TRUE,${of('g_str', 1)})`
			}),
			column('w_critical', c.critical, 'formula', { formula: `${of('g_critical')}&""` }),
			column('w_go', c.attackNow, 'button'),
			column('w_hit', c.damageNow, 'button'),
			column('w_crit', c.criticalNow, 'button')
		];
		return onCard(columns, {
			...{
				w_name: [0, 0, 176],
				w_total: [184, 0, 64],
				w_dice: [256, 0, 80],
				w_critical: [344, 0, 96]
			},
			...{ w_go: [448, 8, 108], w_hit: [564, 8, 108], w_crit: [680, 8, 112] },
			...{ w_by: [0, 64, 112], w_str: [120, 64, 144], w_magic: [272, 64, 80] },
			...{ w_hit_more: [360, 64, 80], w_harm: [448, 64, 108] }
		});
	}

	function armourColumns() {
		const columns = [
			column('a_name', c.armour, 'choice', { from: book.armour.at }),
			column('a_on', c.worn, 'track'),
			column('a_kind', c.kind),
			column('a_ac', c.ac, 'number'),
			column('a_magic', c.magic, 'number'),
			column('a_dex', c.mostDex, 'number'),
			column('a_pen', c.check, 'number'),
			column('a_spell', c.failure, 'number'),
			column('a_total', c.total, 'formula', { formula: `IF(${WORN},@a_ac+@a_magic,0)` }),
			column('a_most', c.dexNow, 'formula', {
				formula: `IF(AND(${WORN},@a_dex&""<>""),@a_dex,99)`
			}),
			column('a_check', c.checkNow, 'formula', { formula: `IF(${WORN},@a_pen+0,0)` }),
			column('a_fail', c.failNow, 'formula', { formula: `IF(${WORN},@a_spell+0,0)` }),
			column('a_slow', c.slow, 'formula', {
				formula: `IF(AND(${WORN},OR(@a_kind=${q(w.armour.medium)},@a_kind=${q(w.armour.heavy)})),1,0)`
			})
		];
		return onCard(columns, {
			...{ a_name: [0, 0, 184], a_on: [192, 0, 56], a_kind: [256, 0, 88], a_ac: [352, 0, 72] },
			...{ a_magic: [432, 0, 64], a_dex: [504, 0, 88], a_pen: [600, 0, 72], a_spell: [680, 0, 112] }
		});
	}

	function skillFields(ranks, more = '') {
		const of = (id, none = 0) => look('@s_name', 'skills', id, none);
		const helped = HELPS.reduce(
			(all, [to, from]) => all.set(to, [...(all.get(to) ?? []), from]),
			new Map()
		);
		const five = (k) => `IF(XLOOKUP(${q(w.skills[k])},@skills[s_name],@skills[s_ranks],0)>=5,2,0)`;
		const HELP = `IFS(${[...helped].map(([to, from]) => `@s_name=${q(w.skills[to])},${from.map(five).join('+')}`).join(',')},TRUE,0)`;
		const RACE = `IFS(${[4, 2, 1].map((n) => `COUNTIF(${race('r_skills', '""')},"*"&@s_name&" +${n}*")>0,${n}`).join(',')},TRUE,0)`;
		const mine = Object.keys(CLASSES).map((id) => {
			const name = q(w.classes[id]);
			return `IF(COUNTIF(@classes[c_name],${name})>0,${look(name, 'classes', 'k_skills', '""')},"")`;
		});
		return [
			f('points_left', l.points_left, 'formula', '', {
				formula:
					'SUM(@classes[c_points])-2*SUM(@skills[s_ranks])+SUMIF(@skills[s_class],"✓",@skills[s_ranks])',
				...at('skills', 0, 0, 208, 64)
			}),
			f('more_class', l.more_class, 'text', more, at('skills', 224, 0, 640, 64)),
			f('class_skills', l.class_skills, 'formula', '', {
				formula: `TEXTJOIN(", ",TRUE,${mine.join(',')},@more_class)`,
				...at('skills', 0, 80, 864, 96)
			}),
			f(
				'skills',
				l.skills,
				'table',
				Object.keys(SKILLS).map((id) => ({
					id,
					cells: cells({ s_name: w.skills[id], s_ranks: ranks[id] })
				})),
				{
					columns: [
						column('s_name', c.skill),
						column('s_about', c.which),
						column('s_by', c.ability, 'formula', { formula: `${of('k_by', '""')}&""` }),
						column('s_class', c.classSkill, 'formula', {
							formula: 'IF(COUNTIF(@class_skills,"*"&@s_name&"*")>0,"✓","")'
						}),
						column('s_most', c.most, 'formula', {
							formula: '(@level+3)/IF(@s_class="✓",1,2)'
						}),
						column('s_ranks', c.ranks, 'number', {
							rules: [
								{
									id: 'roll',
									when: { press: 's_roll' },
									if: `OR(${of('k_trained', '""')}&""="",@s_ranks>=1)`,
									then: d20('@s_total', '@s_name')
								}
							]
						}),
						column('s_more', c.other, 'number'),
						column('s_total', c.total, 'formula', {
							formula: `INT(@s_ranks)+XLOOKUP(@s_by,@abil[ab_name],@abil[ab_mod],0)+(${of('k_check')}+0)*@penalty+${RACE}+${HELP}+@s_more`
						}),
						column('s_roll', c.roll, 'button')
					],
					...at('skills', 0, 192, 864, 1840)
				}
			)
		];
	}

	function spellFields(on, given, prepared, slots) {
		const SHORT = look('@caster', 'classes', 'k_short', '""');
		const own = { p_name: 'p_name', p_range: 'p_range', p_lasts: 'p_lasts', p_save: 'p_save' };
		return [
			f('caster', l.caster, 'choice', given.caster ? w.classes[given.caster] : '', {
				from: book.classes.at,
				...at('spells', 0, 0, 208, 64)
			}),
			f('casts_more', l.casts_more, 'number', 0, at('spells', 224, 0, 144, 64)),
			f('casts', l.casts, 'formula', '', {
				formula: 'SUMIF(@classes[c_name],@caster,@classes[c_level])+@casts_more',
				...at('spells', 384, 0, 112, 64)
			}),
			f('casting', l.casting, 'formula', '', {
				formula: CASTING,
				...at('spells', 512, 0, 112, 64)
			}),
			f('knows', l.knows, 'formula', '', {
				formula: `${look('@caster&" "&@casts', 'day', 'd_known', '""')}&""`,
				...at('spells', 640, 0, 224, 64)
			}),
			...LEVELS.map((n) =>
				f(
					`slot${n}`,
					w.slot(n),
					'resource',
					{ cur: slots[n] ?? 0, max: slots[n] ?? 0 },
					{
						bar: true,
						showIf: `@slot${n}.max > 0`,
						...at('spells', (n % 5) * 176, 80 + Math.floor(n / 5) * 112, 160, 96),
						rules: [
							{
								id: 'fill',
								when: on('fill'),
								then: [`@slot${n} += ${DAY(n)}-@slot${n}.max`, `@slot${n}.max = ${DAY(n)}`]
							},
							{
								id: 'rest',
								when: on('rest'),
								then: [`@slot${n}.max = ${DAY(n)}`, `@slot${n} = @slot${n}.max`]
							}
						]
					}
				)
			),
			f(
				'spells',
				l.spells,
				'table',
				Object.entries(prepared).map(([id, n]) =>
					taken('spells', id, { ...own, p_text: 'p_text', p_for: 'p_for' }, { p_ready: n || '' })
				),
				{
					from: book.spells.at,
					cards: true,
					columns: onCard(
						[
							column('p_name', c.name),
							column('p_level', c.level, 'formula', {
								formula: `IF(@p_own&""<>"",@p_own,IFS(${LEVELS.map((n) => `COUNTIF(@p_for,"*"&${SHORT}&" ${n}*")>0,${n}`).join(',')},TRUE,""))`
							}),
							column('p_ready', c.ready, 'number', {
								rules: LEVELS.map((n) => ({
									id: `cast${n}`,
									when: { press: 'p_cast' },
									if: `AND(@p_level&""="${n}",@slot${n}>0)`,
									then: [
										'@result = "DC "&@p_dc&" · "&@p_name',
										`@slot${n} -= 1`,
										'@p_ready = MAX(0,@p_ready-1)'
									]
								}))
							}),
							column('p_cast', c.cast, 'button'),
							column('p_text', c.effect),
							column('p_range', c.range),
							column('p_lasts', c.lasts),
							column('p_save', c.save),
							column('p_dc', 'DC', 'formula', {
								formula: 'IF(@p_level&""="","",10+@p_level+@casting)'
							}),
							column('p_for', c.spellFor),
							column('p_own', c.ownLevel, 'number')
						],
						{
							...{
								p_name: [0, 0, 176],
								p_level: [184, 0, 48],
								p_dc: [240, 0, 48],
								p_ready: [296, 0, 56]
							},
							...{ p_range: [360, 0, 184], p_save: [552, 0, 144], p_cast: [704, 8, 88] },
							...{ p_text: [0, 64, 520, 76], p_lasts: [528, 64, 176, 76], p_own: [712, 64, 80] }
						}
					),
					pages: true,
					...at('spells', 0, 304, 864, 1200)
				}
			)
		];
	}

	const foe = (name, given, more = {}) => ({
		kind: 'character',
		name,
		...more,
		fields: {
			HP: [given.hp, given.hp],
			[l.ac]: given.ac,
			[l.touch]: given.touch,
			[l.flat]: given.flat,
			[l.speed]: given.speed,
			[l.initiative]: given.initiative,
			[w.saves.fort]: given.fort,
			[w.saves.ref]: given.ref,
			[w.saves.will]: given.will,
			...(given.about && { Notes: given.about })
		},
		holds: [
			{ kind: 'move', name: m.initiative, fields: { Dice: `1d20+{${l.initiative}}` } },
			...given.attacks.flatMap(([name, hit, dice]) => [
				{ kind: 'move', name: w.attackWith(name), fields: { Dice: `1d20+${hit}` } },
				{ kind: 'move', name: w.damageWith(name), fields: { Dice: dice } }
			])
		]
	});

	const FIGHTER = hero('holt_', {
		name: w.holt.name,
		words: w.holt,
		race: 'human',
		xp: 0,
		gp: 40,
		hp: [29],
		quick: 4,
		abilities: { Str: 16, Dex: 13, Con: 14, Int: 10, Wis: 12, Cha: 8 },
		levels: [['fighter', 3, 23, 18]],
		ranks: { climb: 6, jump: 6, intimidate: 6 },
		weapons: [
			['longsword', { w_hit_more: 1 }],
			['shortbow', {}],
			['dagger', {}]
		],
		armour: ['breastplate', 'heavy-steel-shield'],
		feats: ['power-attack', 'cleave', 'weapon-focus', 'improved-initiative', 'dodge'],
		bag: w.holt.bag,
		more: { at: [1, 6] }
	});
	const WIZARD = hero('quill_', {
		name: w.quill.name,
		words: w.quill,
		race: 'elf',
		gp: 60,
		hp: [12],
		quick: 4,
		abilities: { Str: 8, Dex: 14, Con: 14, Int: 17, Wis: 12, Cha: 10 },
		levels: [['wizard', 3, 9, 30]],
		ranks: { concentration: 6, spellcraft: 6, arcana: 6, decipher: 6, planes: 6 },
		weapons: [
			['longbow', {}],
			['quarterstaff', {}]
		],
		feats: ['scribe-scroll', 'combat-casting', 'improved-initiative'],
		caster: 'wizard',
		slots: [4, 3, 2],
		prepared: {
			...{ 'detect-magic': 1, light: 1, 'mage-hand': 1, 'read-magic': 1 },
			...{ 'mage-armor': 1, 'magic-missile': 1, sleep: 1, identify: 0, shield: 0 },
			...{ 'scorching-ray': 1, web: 1, invisibility: 0 }
		},
		bag: w.quill.bag,
		more: { at: [3, 6] }
	});
	const goblin = {
		...{ hp: 5, ac: 15, touch: 12, flat: 14, speed: 30, initiative: 1, fort: 3, ref: 1, will: -1 },
		about: w.goblin.about,
		attacks: [
			[w.goblin.club, 2, '1d6'],
			[w.goblin.throws, 3, '1d4']
		]
	};
	const skeleton = {
		...{ hp: 6, ac: 15, touch: 11, flat: 14, speed: 30, initiative: 5, fort: 0, ref: 1, will: 2 },
		about: w.skeleton.about,
		attacks: [
			[w.skeleton.sword, 1, '1d6+1'],
			[w.skeleton.claw, 1, '1d4+1']
		]
	};
	const hidden = (x, y) => ({ at: [x, y], seen: 'gm', open: 'owner' });

	return {
		format: 2,
		dice: 'DiceBot',
		room: {
			id: 'room',
			kind: 'room',
			name: w.name,
			fields: [f('round', w.turn, 'clock', 1)],
			holds: [
				note(w.how.name, w.how.text),
				note(w.licence.name, `${w.licence.text}\n\n${read('./OGL.txt').trim()}`),
				{
					kind: 'scene',
					name: w.crypt,
					fields: { Columns: 12, Rows: 8, Picture: '/maps/crypt.svg' },
					holds: [
						FIGHTER,
						WIZARD,
						foe(w.goblin.names[0], goblin, hidden(5, 3)),
						foe(w.goblin.names[1], goblin, hidden(6, 5)),
						foe(w.skeleton.names[0], skeleton, hidden(10, 2)),
						foe(w.skeleton.names[1], skeleton, hidden(10, 5))
					]
				},
				{
					kind: 'backpack',
					name: w.book.name,
					owner: 'GM',
					open: 'all',
					holds: Object.values(book).map((b) => b.thing)
				},
				{
					kind: 'backpack',
					name: w.master.name,
					seen: 'gm',
					holds: w.master.notes.map(([name, text]) => note(name, text))
				}
			]
		},
		templates: [
			hero('new_', { name: w.blank }),
			foe(w.goblin.names[0], goblin, { open: 'owner' }),
			foe(w.skeleton.names[0], skeleton, { open: 'owner' })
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
