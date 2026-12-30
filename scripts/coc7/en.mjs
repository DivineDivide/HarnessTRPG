// The Call of Cthulhu table in English. Every text here is our own: no words of a rulebook.
const STR = 'STR',
	CON = 'CON',
	SIZ = 'SIZ',
	DEX = 'DEX',
	APP = 'APP',
	INT = 'INT',
	POW = 'POW',
	EDU = 'EDU';
const BRAWL = 'Fighting (Brawl)',
	HANDGUN = 'Firearms (Handgun)',
	RIFLE = 'Firearms (Rifle/Shotgun)',
	THROW = 'Throw';

export default {
	file: 'coc7',
	name: 'Call of Cthulhu',
	chars: { STR, CON, SIZ, DEX, APP, INT, POW, EDU },
	/** What each skill begins at. */
	skills: {
		accounting: ['Accounting', 5],
		anthropology: ['Anthropology', 1],
		appraise: ['Appraise', 5],
		archaeology: ['Archaeology', 1],
		art: ['Art/Craft (any)', 5],
		charm: ['Charm', 15],
		climb: ['Climb', 20],
		credit: ['Credit Rating', 0],
		mythos: ['Cthulhu Mythos', 0],
		disguise: ['Disguise', 5],
		dodge: ['Dodge', 'DEX/2'],
		drive: ['Drive Auto', 20],
		electric: ['Electrical Repair', 10],
		talk: ['Fast Talk', 5],
		brawl: [BRAWL, 25],
		handgun: [HANDGUN, 20],
		rifle: [RIFLE, 25],
		aid: ['First Aid', 30],
		history: ['History', 5],
		intimidate: ['Intimidate', 15],
		jump: ['Jump', 20],
		other: ['Language (Other)', 1],
		own: ['Language (Own)', 'EDU'],
		law: ['Law', 5],
		library: ['Library Use', 20],
		listen: ['Listen', 20],
		lock: ['Locksmith', 1],
		mechanic: ['Mechanical Repair', 10],
		medicine: ['Medicine', 1],
		nature: ['Natural World', 10],
		navigate: ['Navigate', 10],
		occult: ['Occult', 5],
		heavy: ['Operate Heavy Machinery', 1],
		persuade: ['Persuade', 10],
		pilot: ['Pilot (any)', 1],
		analysis: ['Psychoanalysis', 1],
		psychology: ['Psychology', 10],
		ride: ['Ride', 5],
		science: ['Science (any)', 1],
		hand: ['Sleight of Hand', 10],
		spot: ['Spot Hidden', 25],
		stealth: ['Stealth', 20],
		survival: ['Survival (any)', 10],
		swim: ['Swim', 20],
		throw: [THROW, 20],
		track: ['Track', 10]
	},
	levels: {
		critical: 'Critical',
		fumble: 'Fumble',
		failure: 'Failure',
		regular: 'Regular success',
		hard: 'Hard success',
		extreme: 'Extreme success'
	},
	says: {
		pushed: ', pushed',
		spent: [' (', ' Luck spent)'],
		lucky: 'Lucky',
		unlucky: 'Unlucky',
		damage: ' damage',
		kept: 'Held',
		shaken: 'Shaken',
		loses: ', loses ',
		temporary: ' · 5 or more: roll INT, and success is temporary insanity',
		indefinite: ' · A fifth in one day: indefinite insanity'
	},
	points: [
		'EDU × 4',
		'EDU × 2 + STR × 2',
		'EDU × 2 + DEX × 2',
		'EDU × 2 + APP × 2',
		'EDU × 2 + POW × 2'
	],
	adds: { full: 'Full', half: 'Half' },
	labels: {
		main: 'Investigator',
		story: 'Story and gear',
		occupation: 'Occupation',
		age: 'Age',
		luck: 'Luck',
		hp: 'HP',
		san: 'SAN',
		mp: 'MP',
		db: 'Damage bonus',
		build: 'Build',
		move: 'Move',
		condition: 'Condition',
		bonus: 'Bonus dice (−1: penalty)',
		result: 'Last roll',
		lose_ok: 'Loss if held',
		lose_no: 'Loss if shaken',
		lost: 'SAN lost today',
		chars: 'Characteristics',
		weapons: 'Weapons',
		skills: 'Skills',
		occ_by: 'Occupation points',
		occ_left: 'Occupation points left',
		int_left: 'Interest points left',
		sum: 'Sum of all eight',
		looks: 'Looks',
		beliefs: 'Beliefs',
		people: 'People who matter',
		places: 'Places that matter',
		treasure: 'Treasured thing',
		traits: 'Traits',
		scars: 'Wounds, phobias and manias',
		strange: 'Strange encounters, books and spells',
		cash: 'Cash in hand',
		cash_start: 'Cash to start with (1920s $)',
		assets: 'Assets (1920s $)',
		spend: 'Spending a day (1920s $)',
		gear: 'Gear',
		armour: 'Armour',
		dodge: 'Dodge',
		fight: 'Attack',
		text: 'Text'
	},
	columns: {
		name: 'Name',
		value: 'Value',
		half: 'Half',
		fifth: 'Fifth',
		roll: 'Roll',
		skill: 'Skill',
		base: 'Base',
		occ: 'Occ.',
		int: 'Interest',
		grow: 'Growth',
		total: 'Total',
		tick: 'Used',
		damage: 'Damage',
		db: 'DB',
		ammo: 'Ammo',
		about: 'Range, shots',
		attack: 'Attack',
		harm: 'Harm'
	},
	moves: {
		san: 'SAN roll',
		luck: 'Luck roll',
		push: 'Push it',
		spend: 'Spend Luck',
		dice: 'Roll characteristics',
		fill: 'Work out HP, MP, SAN, Luck',
		grow: 'Growth rolls',
		attack: 'Attack',
		dodge: 'Dodge',
		damage: 'Damage'
	},
	weapons: {
		fist: ['Unarmed', BRAWL, '1d3', 'Full', 0, 'Touch'],
		wrench: ['Heavy wrench', BRAWL, '1d8', 'Full', 0, 'Touch'],
		revolver: ['Pocket revolver', HANDGUN, '1d8', '', 6, '10 yards, 1–3 a round'],
		shotgun: ['Shotgun, close by', RIFLE, '4d6', '', 2, '10 yards; 2d6 at 20, 1d6 at 50']
	},
	blank: 'Investigator',
	foe: 'Keeper’s character',
	edith: {
		name: 'Edith Crane',
		job: 'Journalist',
		art: 'Art/Craft (Photography)',
		mother: 'Language (English)',
		looks: 'Ink on her cuffs, a camera on her shoulder.',
		beliefs: 'Print it, whoever it hurts.',
		people: 'Her editor, who has never once believed her.',
		places: 'The newspaper’s darkroom.',
		treasure: 'Her late father’s camera.',
		traits: 'Asks one question too many.',
		gear: ['Camera and flash powder', 'Notebook']
	},
	tom: {
		name: 'Tom Hale',
		job: 'Mechanic',
		art: 'Art/Craft (Carpentry)',
		mother: 'Language (English)',
		looks: 'Broad, slow to speak, oil in every crease of his hands.',
		beliefs: 'Whatever was made can be mended.',
		people: 'Peter Finch, his old apprentice, who is missing.',
		places: 'The garage by the ford.',
		treasure: 'The first wrench he ever bought.',
		traits: 'Never leaves a friend behind.',
		gear: ['Tool bag', 'Electric torch', 'Rope']
	},
	silas: 'Silas Webb',
	turn: 'Round',
	how: {
		name: 'How to play',
		text: `**A new investigator.** The Keeper adds one from the template *Investigator*, and sets its owner.
1. Press **Roll characteristics**, or type them: by points, they add up to 460.
2. Press **Work out HP, MP, SAN, Luck**. Press it again whenever a characteristic changes.
3. Pick how the occupation's points are counted, then share both kinds of points among the skills. What is left shows above them.

**A check.** Press **Roll** beside a skill. For a bonus die type 1 in *Bonus dice*, for a penalty die −1: it counts for one roll.
**It failed?** Press **Push it** once you have said what you do differently, or **Spend Luck** to pass by as many points as you missed by. Never both, and neither after a fumble.
**Sanity.** The Keeper says what it may cost, such as 0 and 1d6. Type both, then press **SAN roll**.
**After the case.** Press **Growth rolls**: each skill that is ticked may grow. A passed check ticks its own skill. For a weapon, tick the skill by hand.

A check can be typed in the chat too: CC<=50, with a bonus die CC1<=50, with a penalty die CC-1<=50.`
	},
	notice: {
		name: 'About this table',
		text: `This table uses trademarks and/or copyrights owned by Chaosium Inc/Moon Design Publications LLC, which are used under Chaosium Inc’s Fan Material Policy. We are expressly prohibited from charging you to use or access this content. This table is not published, endorsed, or specifically approved by Chaosium Inc. For more information about Chaosium Inc’s products, please visit www.chaosium.com.

It holds no rules text: you need the rulebook to play.`
	},
	mill: 'The old mill',
	cellar: 'Under the wheel',
	board: 'Clue board',
	clues: {
		letter: [
			'Ada’s letter',
			'“My son Peter went to look at the old mill on Sunday. Since then I hear the wheel turn at night. The river has been dry since June. Please come. — Ada Finch”'
		],
		photo: ['Photograph of the mill', 'Taken last spring. The wheel has no axle.'],
		page: [
			'Torn page',
			'A child’s hand: “It turns when no one is near. If you count, it counts back.”'
		],
		boots: ['Wet boots', 'Peter’s, by the door. The water in them is salt.'],
		ledger: [
			'Miller’s ledger',
			'Ten years of flour sold, though the mill was shut. Each buyer’s name is the same: “W.”'
		]
	},
	keeper: {
		name: 'Keeper’s papers',
		truth: [
			'What is going on',
			'The thing under the wheel learns by counting. Whoever counts its turns aloud is answered, and walks down to it on the seventh night. Silas Webb, once the miller, brings it people so that it won’t learn his name.\n\nPeter is in the cellar, alive, at five.'
		],
		clues: [
			'Handing out clues',
			'The clues that nobody has found lie on the **Clue board**, seen by you alone. Select one and let everyone see it, or only the one who found it. Everyone may move a clue once it is seen.'
		],
		san: [
			'What it costs to see',
			'| What | Held | Shaken |\n| --- | --- | --- |\n| The wheel turning with no axle | 0 | 1d3 |\n| Silas’s cupboard of shoes | 1 | 1d4+1 |\n| The thing under the wheel | 1d6 | 2d10 |'
		],
		harm: [
			'Harm and healing',
			'- **Half of all HP in one blow** is a major wound: a CON roll, or out cold. Write it in *Condition*.\n- **At 0 HP** someone with a major wound is dying: a CON roll each round until First Aid.\n- **An extreme success** with a weapon does its most damage; a blade or a bullet adds its dice again.\n- **Fighting back or dodging** is a check against the attacker’s: the better level wins.'
		]
	}
};
