// The 3.5 table in English. Rules come from the System Reference Document; the rest is our own.
const WHO = {
	Brd: 'Brd',
	Clr: 'Clr',
	Drd: 'Drd',
	Pal: 'Pal',
	Rgr: 'Rgr',
	'Sor/Wiz': 'Sor/Wiz',
	Wiz: 'Wiz'
};

export default {
	file: 'srd35',
	name: '3.5 Fantasy',
	abilities: { Str: 'Str', Dex: 'Dex', Con: 'Con', Int: 'Int', Wis: 'Wis', Cha: 'Cha' },
	saves: { fort: 'Fortitude', ref: 'Reflex', will: 'Will' },
	small: 'Small',
	medium: 'Medium',
	good: 'Good',
	poor: 'Poor',
	yes: 'Yes',
	lb: ' lb.',
	kinds: { simple: 'Simple', martial: 'Martial', exotic: 'Exotic' },
	/** What every crossbow has in its name. */
	crossbow: 'crossbow',
	use: { light: 'Light', one: 'One-handed', two: 'Two-handed', ranged: 'Ranged' },
	armour: { light: 'Light', medium: 'Medium', heavy: 'Heavy', shield: 'Shield' },
	feats: {
		General: 'General',
		'Item Creation': 'Item creation',
		Metamagic: 'Metamagic',
		Special: 'Special'
	},
	shares: { none: 'None', half: 'Half', full: 'Full', more: 'One and a half' },
	harm: (s) => s,
	special: (s) => (s === 'special' ? 'As the armour' : s),
	price: (s) => (s === 'special' ? 'As the armour' : s),
	spellFor: (s) =>
		s
			.split(', ')
			.map((x) => (WHO[x.slice(0, -2)] ? x : `${x.slice(0, -2)} domain ${x.at(-1)}`))
			.join(', '),
	slot: (n) => `Level ${n} spells`,
	attackWith: (name) => `${name}: attack`,
	damageWith: (name) => `${name}: damage`,
	races: {
		human: ['Human', 'One more feat at level 1. Favoured class: any.'],
		dwarf: [
			'Dwarf',
			'Darkvision 60 ft. Armour never slows them. +2 on saves against poison and spells, +1 to hit orcs and goblinoids, +4 AC against giants, +2 to notice odd stonework. Favoured class: fighter.'
		],
		elf: [
			'Elf',
			'Low-light vision. Immune to magic sleep, +2 on saves against enchantment. Trained with longsword, rapier and bows. Favoured class: wizard.'
		],
		gnome: [
			'Gnome',
			'Low-light vision. +2 on saves against illusions, whose DC is 1 higher when cast by a gnome. +1 to hit kobolds and goblinoids, +4 AC against giants. Favoured class: bard.'
		],
		halfelf: [
			'Half-elf',
			'Low-light vision. Immune to magic sleep, +2 on saves against enchantment. Favoured class: any.'
		],
		halforc: ['Half-orc', 'Darkvision 60 ft. Favoured class: barbarian.'],
		halfling: [
			'Halfling',
			'+2 more on saves against fear, +1 to hit with thrown weapons and slings. Favoured class: rogue.'
		]
	},
	classes: {
		barbarian: 'Barbarian',
		bard: 'Bard',
		cleric: 'Cleric',
		druid: 'Druid',
		fighter: 'Fighter',
		monk: 'Monk',
		paladin: 'Paladin',
		ranger: 'Ranger',
		rogue: 'Rogue',
		sorcerer: 'Sorcerer',
		wizard: 'Wizard'
	},
	/** How a class is written among a spell's levels. */
	short: {
		bard: 'Brd',
		cleric: 'Clr',
		druid: 'Drd',
		paladin: 'Pal',
		ranger: 'Rgr',
		sorcerer: 'Sor/Wiz',
		wizard: 'Wiz'
	},
	skills: {
		appraise: 'Appraise',
		balance: 'Balance',
		bluff: 'Bluff',
		climb: 'Climb',
		concentration: 'Concentration',
		craft: 'Craft',
		decipher: 'Decipher Script',
		diplomacy: 'Diplomacy',
		disable: 'Disable Device',
		disguise: 'Disguise',
		escape: 'Escape Artist',
		forgery: 'Forgery',
		gather: 'Gather Information',
		handle: 'Handle Animal',
		heal: 'Heal',
		hide: 'Hide',
		intimidate: 'Intimidate',
		jump: 'Jump',
		arcana: 'Knowledge (arcana)',
		architecture: 'Knowledge (architecture)',
		dungeon: 'Knowledge (dungeoneering)',
		geography: 'Knowledge (geography)',
		history: 'Knowledge (history)',
		local: 'Knowledge (local)',
		nature: 'Knowledge (nature)',
		nobility: 'Knowledge (nobility)',
		religion: 'Knowledge (religion)',
		planes: 'Knowledge (the planes)',
		listen: 'Listen',
		silently: 'Move Silently',
		lock: 'Open Lock',
		perform: 'Perform',
		profession: 'Profession',
		ride: 'Ride',
		search: 'Search',
		sense: 'Sense Motive',
		sleight: 'Sleight of Hand',
		language: 'Speak Language',
		spellcraft: 'Spellcraft',
		spot: 'Spot',
		survival: 'Survival',
		swim: 'Swim',
		tumble: 'Tumble',
		device: 'Use Magic Device',
		rope: 'Use Rope'
	},
	tabs: {
		main: 'Hero',
		skills: 'Skills',
		feats: 'Feats and features',
		spells: 'Spells',
		gear: 'Gear and story'
	},
	labels: {
		race: 'Race',
		alignment: 'Alignment',
		level: 'Level',
		xp: 'Experience',
		hp: 'HP',
		ac: 'AC',
		touch: 'Touch AC',
		flat: 'Flat-footed',
		speed: 'Speed (ft.)',
		attack: 'Base attack',
		grapple: 'Grapple',
		initiative: 'Initiative',
		condition: 'Condition',
		result: 'Last roll',
		now: 'Next roll only (+ or −)',
		abilities: 'Abilities',
		quick: 'Initiative, other',
		speed_more: 'Speed, other',
		natural: 'Natural armour',
		deflect: 'Deflection',
		dodge: 'Dodge and other AC',
		extra: 'Extra damage, once',
		saves: 'Saving throws',
		penalty: 'Armour penalty',
		failure: 'Spell failure %',
		classes: 'Classes',
		weapons: 'Weapons',
		armour: 'Armour',
		feats: 'Feats',
		features: 'Class features',
		points_left: 'Skill points left',
		more_class: 'Other class skills',
		class_skills: 'Your class skills',
		skills: 'Skills',
		caster: 'Casts as',
		casts_more: 'Caster levels, other',
		casts: 'Caster level',
		casting: 'Ability bonus',
		knows: 'Spells known, by level',
		spells: 'Spells',
		pp: 'Platinum',
		gp: 'Gold',
		sp: 'Silver',
		cp: 'Copper',
		loads: 'Light / medium / heavy load',
		languages: 'Languages',
		deity: 'Deity',
		looks: 'Looks',
		story: 'Story',
		gear: 'Gear'
	},
	columns: {
		name: 'Name',
		size: 'Size',
		feet: 'Speed',
		skills: 'Skills',
		allSaves: 'All saves',
		extraPoints: 'More skill points',
		about: 'About',
		die: 'Hit die',
		pointsEach: 'Skill points',
		attackEach: 'Attack per level',
		castsBy: 'Casts by',
		inSpells: 'In spell levels',
		classSkills: 'Class skills',
		gains: 'Gains',
		known: 'Known',
		ability: 'Ability',
		armourCounts: 'Armour penalty',
		trained: 'Trained only',
		helpedBy: 'Helped by',
		kind: 'Kind',
		needs: 'Needs',
		benefit: 'Benefit',
		held: 'Held',
		damageSmall: 'Damage (Small)',
		damage: 'Damage',
		critical: 'Critical',
		range: 'Range',
		strEach: 'Str share',
		type: 'Type',
		weight: 'Weight',
		cost: 'Cost',
		ac: 'AC bonus',
		mostDex: 'Most Dex',
		check: 'Penalty',
		failure: 'Spell failure',
		light: 'Light load',
		mediumLoad: 'Medium load',
		heavy: 'Heavy load',
		spellFor: 'Level for',
		school: 'School',
		parts: 'Components',
		time: 'Casting time',
		lasts: 'Duration',
		save: 'Save',
		resist: 'Spell resistance',
		effect: 'Effect',
		score: 'Score',
		race: 'Race',
		other: 'Other',
		total: 'Total',
		modifier: 'Mod',
		roll: 'Roll',
		base: 'Base',
		class: 'Class',
		level: 'Level',
		hpRolled: 'HP rolled',
		skillPoints: 'Points',
		attack: 'Attack',
		up: 'Level up',
		weapon: 'Weapon',
		with: 'With',
		strTo: 'Str to damage',
		magic: 'Magic',
		toHit: 'To hit',
		toDamage: 'To damage',
		attackNow: 'Roll attack',
		damageNow: 'Roll damage',
		criticalNow: 'Roll critical',
		armour: 'Armour',
		worn: 'Worn',
		dexNow: 'Dex now',
		checkNow: 'Penalty now',
		failNow: 'Failure now',
		slow: 'Slows',
		skill: 'Skill',
		which: 'Which',
		classSkill: 'Class',
		most: 'Most',
		ranks: 'Ranks',
		ready: 'Ready',
		cast: 'Cast',
		ownLevel: 'Own level'
	},
	moves: {
		initiative: 'Roll initiative',
		fill: 'Work out HP and spells',
		rest: 'Rest: a new day'
	},
	says: {
		twenty: ' · Natural 20: hits, roll again to confirm',
		one: ' · Natural 1: misses',
		threat: ' · Threat: roll again to confirm',
		damage: ' damage, ',
		critical: ' critical damage, '
	},
	book: {
		name: 'Rulebook',
		races: 'Races',
		classes: 'Classes',
		features: 'Class features',
		day: 'Spells a day',
		skills: 'Skills',
		feats: 'Feats',
		weapons: 'Weapons',
		armour: 'Armour',
		spells: 'Spells',
		loads: 'Carrying',
		conditions: 'Conditions'
	},
	conditions: [
		[
			'Blinded',
			'−2 AC, no Dex to AC, half speed, −4 on Search and most Str and Dex skills. Foes have total concealment (50% miss).'
		],
		[
			'Confused',
			'Each round d%: 01–10 attacks the caster, 11–20 acts normally, 21–50 babbles, 51–70 flees, 71–100 attacks the nearest creature.'
		],
		['Cowering', 'Frozen in fear: no actions, −2 AC, no Dex to AC.'],
		['Dazed', 'No actions, but no penalty to AC.'],
		['Dazzled', '−1 on attacks, Search and Spot.'],
		['Deafened', '−4 initiative, 20% spell failure with verbal spells, no Listen.'],
		['Disabled', 'At 0 HP: one move or standard action a round. A strenuous one costs 1 HP.'],
		[
			'Dying',
			'At −1 to −9 HP: unconscious, loses 1 HP a round, 10% a round to become stable. Dead at −10.'
		],
		[
			'Entangled',
			'Half speed, no run or charge, −2 on attacks, −4 Dex. Casting needs Concentration DC 15 + spell level.'
		],
		['Exhausted', 'Half speed, −6 Str and Dex. An hour of rest makes it fatigued.'],
		['Fascinated', 'Stands still and watches, −4 on Listen and Spot. Any clear threat breaks it.'],
		['Fatigued', 'No run or charge, −2 Str and Dex. Eight hours of rest end it.'],
		['Flat-footed', 'Has not acted yet: no Dex to AC, no attacks of opportunity.'],
		['Frightened', 'Flees if it can. −2 on attacks, saves, skills and ability checks.'],
		['Grappling', 'No Dex to AC against others, threatens no squares.'],
		['Helpless', 'Dex counts as 0, melee attacks get +4. Can be killed with a coup de grace.'],
		['Invisible', '+2 on attacks, and foes lose Dex to AC against it.'],
		['Nauseated', 'Only one move action a round.'],
		['Panicked', 'Drops what it holds and flees. −2 on saves, skills and ability checks.'],
		['Paralyzed', 'Cannot move, helpless. Str and Dex count as 0.'],
		['Prone', '−4 on melee attacks, no bows. +4 AC against ranged, −4 AC against melee.'],
		['Shaken', '−2 on attacks, saves, skills and ability checks.'],
		['Sickened', '−2 on attacks, damage, saves, skills and ability checks.'],
		['Staggered', 'Nonlethal damage equals HP: one move or standard action a round.'],
		['Stunned', 'Drops what it holds, no actions, −2 AC, no Dex to AC.']
	],
	blank: 'Hero',
	holt: {
		name: 'Bram Holt',
		alignment: 'Neutral good',
		languages: 'Common',
		looks: 'Broad, with a burnt left hand that he keeps gloved.',
		story: 'Rang the village bell as a boy. He was the one who heard it ring from under the hill.',
		bag: 'Bram’s pack',
		gear: [
			'Backpack',
			'Bedroll',
			'Rope, 50 ft.',
			'Torches (5)',
			'Arrows (20)',
			'Potion of cure light wounds'
		]
	},
	quill: {
		name: 'Ilen Quill',
		alignment: 'Neutral',
		languages: 'Common, Elven, Draconic, Goblin, Orc',
		looks: 'Ink on every finger, and a coat with too many pockets.',
		story:
			'Copies old gravestones for a living. The name on the crypt door is spelled as his own is.',
		bag: 'Ilen’s satchel',
		gear: ['Spellbook', 'Spell components', 'Lantern', 'Chalk', 'Arrows (20)']
	},
	goblin: {
		names: ['Goblin with a spoon', 'Goblin with a bucket'],
		club: 'Morningstar',
		throws: 'Javelin',
		about: 'Small, darkvision 60 ft. Hide +5, Move Silently +5. Challenge 1/3.'
	},
	skeleton: {
		names: ['Skeleton in a bell rope', 'Skeleton at the altar'],
		sword: 'Scimitar',
		claw: 'Claw',
		about:
			'Undead, darkvision 60 ft. Only blunt weapons do full damage: 5 less from others. Immune to cold. A scimitar threatens on 18–20. Challenge 1/3.'
	},
	turn: 'Round',
	how: {
		name: 'How to play',
		text: `**A new hero.** The GM adds one from the template *Hero*, and sets its owner.
1. Pick a **race** and type the six scores under *Score*. The race’s changes are added for you.
2. Under *Classes*, add a row, pick a class and press **Level up**. The first level gives the full hit die and four times the skill points; later ones roll. Press it once for each level.
3. On *Skills*, share the points out. A skill that isn’t your class’s costs two points a rank. *Which* is for the kind of Craft, Perform or Profession.
4. On *Feats and features*, press + to pick feats. Type what they add where it counts, such as 1 in *To hit* for Weapon Focus.
5. Add **weapons** and **armour** by name, and tick what is worn.

**A roll.** Press the button beside a skill, a save, an ability or a weapon. *Next roll only* adds to one roll and is gone after it: use −5 for a second attack, or 2 for flanking.
**Damage.** *Extra damage* counts for one roll too: 1d6 for a sneak attack, or 2 for Power Attack.
**Spells.** Pick the class under *Casts as*, then press **Rest: a new day**. Add spells with +, say how many are *Ready*, and press **Cast**. Each cast uses one of that level’s spells for the day. A cleric’s domain spell is counted in; for a spell that only the domain gives, type its level under *Own level*.
**Ability score changed?** Press **Work out HP and spells**.

**Rulebook.** Races, classes, feats, weapons, armour, spells and conditions, for everyone to read. The GM can add rows for things of your own.

The open rules say neither how to roll ability scores nor how much experience a level takes: agree on both at your table.`
	},
	licence: {
		name: 'About this table: licence',
		text: `The rules in this table, which are everything in **Rulebook**, the numbers and formulas of the sheets and the two kinds of monster, are Open Game Content from the System Reference Document, some of it shortened. They are used under the Open Game License, which follows in full. The heroes’ and monsters’ names, the crypt and its story, and the map are not Open Game Content.

This table is not published, endorsed or approved by the owners of those rules.`
	},
	crypt: 'The crypt under the hill',
	master: {
		name: 'GM’s papers',
		notes: [
			[
				'What is going on',
				'The bell of the drowned village hangs under the hill, and whoever rings it calls the dead back to work. Two goblins found it, rang it for fun, and are now hiding from what came. They would rather talk than fight.\n\nThe skeletons only guard the rope. Cut it, and they fall.'
			],
			[
				'Rooms and difficulty',
				'| What | Check |\n| --- | --- |\n| Hear the goblins whisper through the door | Listen 15 |\n| Force the swollen door | Strength 18 |\n| See the tripwire in the passage | Search 20 |\n| Take the tripwire apart | Disable Device 20 |\n| Read the name on the altar | Decipher Script 20 |\n\nThe tripwire drops stones: +10 to hit, 2d6 damage.'
			],
			[
				'What they find',
				'- With the goblins: 14 silver, a good spoon, a bucket.\n- Behind the altar: 120 gold, a scroll of *bless weapon*, a silver bell clapper worth 50 gold.'
			],
			[
				'Running a fight',
				'The hidden monsters stand on the map, seen by you alone. Select one and let everyone see it when they meet it.\n\nPress *Round* for each new round. At 0 HP someone can hardly act, below 0 they are dying, and at −10 they are dead.'
			]
		]
	}
};
