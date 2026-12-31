// The 3.5 table in Traditional Chinese, the same shape as en.mjs.
const WHO = {
	Brd: '吟遊詩人',
	Clr: '牧師',
	Drd: '德魯伊',
	Pal: '聖武士',
	Rgr: '巡林客',
	'Sor/Wiz': '術士/法師',
	Wiz: '法師'
};
const DOMAINS = {
	...{ Air: '氣', Animal: '動物', Chaos: '混亂', Death: '死亡', Destruction: '破壞', Earth: '土' },
	...{ Evil: '邪惡', Fire: '火', Good: '善良', Healing: '醫療', Knowledge: '知識', Law: '守序' },
	...{ Luck: '幸運', Magic: '魔法', Plant: '植物', Protection: '保護', Strength: '力量' },
	...{ Sun: '太陽', Travel: '旅行', Trickery: '詭術', War: '戰爭', Water: '水' }
};
const HARM = { Bludgeoning: '鈍擊', Piercing: '穿刺', Slashing: '揮砍' };
const COINS = { gp: '金幣', sp: '銀幣', cp: '銅幣' };

export default {
	file: 'srd35-zh',
	name: '奇幻 3.5',
	abilities: { Str: '力量', Dex: '敏捷', Con: '體質', Int: '智力', Wis: '感知', Cha: '魅力' },
	saves: { fort: '強韌', ref: '反射', will: '意志' },
	small: '小型',
	medium: '中型',
	good: '優良',
	poor: '不良',
	yes: '是',
	lb: ' 磅',
	kinds: { simple: '簡易', martial: '軍用', exotic: '異種' },
	crossbow: '弩',
	use: { light: '輕型', one: '單手', two: '雙手', ranged: '遠程' },
	armour: { light: '輕型', medium: '中型', heavy: '重型', shield: '盾牌' },
	feats: { General: '一般', 'Item Creation': '造物', Metamagic: '超魔法', Special: '特殊' },
	shares: { none: '不加', half: '一半', full: '全部', more: '一倍半' },
	harm: (s) =>
		s
			.split(/ (and|or) /)
			.map((x) => ({ and: '與', or: '或' })[x] ?? HARM[x[0]?.toUpperCase() + x.slice(1)] ?? x)
			.join(''),
	special: (s) => (s === 'special' ? '依盔甲' : s),
	price: (s) =>
		s === 'special' ? '依盔甲' : s.replace(/ (gp|sp|cp)$/, (_, coin) => ` ${COINS[coin]}`),
	spellFor: (s) =>
		s
			.split(', ')
			.map((x) => {
				const who = x.slice(0, -2);
				return `${WHO[who] ?? `${DOMAINS[who]}領域`} ${x.at(-1)}`;
			})
			.join('、'),
	slot: (n) => `${n} 級法術`,
	attackWith: (name) => `${name}：攻擊`,
	damageWith: (name) => `${name}：傷害`,
	races: {
		human: ['人類', '1 級時多一項專長。適性職業：任選。'],
		dwarf: [
			'矮人',
			'黑暗視覺 60 呎。盔甲不減慢速度。對毒素與法術的豁免 +2，攻擊獸人與類地精 +1，對巨人 AC +4，察覺異常石工 +2。適性職業：戰士。'
		],
		elf: [
			'精靈',
			'昏暗視覺。免疫魔法睡眠，對惑控系的豁免 +2。擅長長劍、細劍與弓。適性職業：法師。'
		],
		gnome: [
			'侏儒',
			'昏暗視覺。對幻術系的豁免 +2，自己施放的幻術 DC +1。攻擊狗頭人與類地精 +1，對巨人 AC +4。適性職業：吟遊詩人。'
		],
		halfelf: ['半精靈', '昏暗視覺。免疫魔法睡眠，對惑控系的豁免 +2。適性職業：任選。'],
		halforc: ['半獸人', '黑暗視覺 60 呎。適性職業：野蠻人。'],
		halfling: ['半身人', '對恐懼的豁免再 +2，投擲武器與投石索攻擊 +1。適性職業：遊蕩者。']
	},
	classes: {
		barbarian: '野蠻人',
		bard: '吟遊詩人',
		cleric: '牧師',
		druid: '德魯伊',
		fighter: '戰士',
		monk: '武僧',
		paladin: '聖武士',
		ranger: '巡林客',
		rogue: '遊蕩者',
		sorcerer: '術士',
		wizard: '法師'
	},
	short: {
		bard: '吟遊詩人',
		cleric: '牧師',
		druid: '德魯伊',
		paladin: '聖武士',
		ranger: '巡林客',
		sorcerer: '術士/法師',
		wizard: '法師'
	},
	skills: {
		appraise: '估價',
		balance: '平衡',
		bluff: '唬騙',
		climb: '攀爬',
		concentration: '專注',
		craft: '手藝',
		decipher: '文件解讀',
		diplomacy: '交涉',
		disable: '解除裝置',
		disguise: '易容',
		escape: '脫逃術',
		forgery: '偽造文書',
		gather: '蒐集資訊',
		handle: '馴養動物',
		heal: '醫療',
		hide: '躲藏',
		intimidate: '威嚇',
		jump: '跳躍',
		arcana: '神祕知識',
		architecture: '建築與工程知識',
		dungeon: '地下城知識',
		geography: '地理知識',
		history: '歷史知識',
		local: '地方知識',
		nature: '自然知識',
		nobility: '貴族與皇室知識',
		religion: '宗教知識',
		planes: '位面知識',
		listen: '聆聽',
		silently: '潛行',
		lock: '開鎖',
		perform: '表演',
		profession: '專業',
		ride: '騎術',
		search: '搜索',
		sense: '察言觀色',
		sleight: '手上功夫',
		language: '語言',
		spellcraft: '辨識法術',
		spot: '偵察',
		survival: '生存',
		swim: '游泳',
		tumble: '翻滾',
		device: '使用魔法裝置',
		rope: '繩技'
	},
	tabs: { main: '英雄', skills: '技能', feats: '專長與特性', spells: '法術', gear: '裝備與故事' },
	labels: {
		race: '種族',
		alignment: '陣營',
		level: '等級',
		xp: '經驗值',
		hp: 'HP',
		ac: 'AC',
		touch: '接觸 AC',
		flat: '措手不及',
		speed: '速度（呎）',
		attack: '基本攻擊',
		grapple: '擒抱',
		initiative: '先攻',
		condition: '狀態',
		result: '上次擲骰',
		now: '只加在下一次擲骰',
		abilities: '屬性',
		quick: '先攻其他加值',
		speed_more: '速度其他加值',
		natural: '天生護甲',
		deflect: '偏斜',
		dodge: '閃避與其他 AC',
		extra: '額外傷害（一次）',
		saves: '豁免',
		penalty: '防具減值',
		failure: '法術失敗 %',
		classes: '職業',
		weapons: '武器',
		armour: '防具',
		feats: '專長',
		features: '職業特性',
		points_left: '剩餘技能點數',
		more_class: '其他本職技能',
		class_skills: '你的本職技能',
		skills: '技能',
		caster: '施法職業',
		casts_more: '其他施法者等級',
		casts: '施法者等級',
		casting: '屬性加值',
		knows: '各級已知法術數',
		spells: '法術',
		pp: '白金幣',
		gp: '金幣',
		sp: '銀幣',
		cp: '銅幣',
		loads: '輕 / 中 / 重負載',
		languages: '語言',
		deity: '神祇',
		looks: '外貌',
		story: '故事',
		gear: '裝備'
	},
	columns: {
		name: '名稱',
		size: '體型',
		feet: '速度',
		skills: '技能',
		allSaves: '所有豁免',
		extraPoints: '額外技能點',
		about: '說明',
		die: '生命骰',
		pointsEach: '技能點',
		attackEach: '每級攻擊',
		castsBy: '施法屬性',
		inSpells: '法術等級寫法',
		classSkills: '本職技能',
		gains: '獲得',
		known: '已知',
		ability: '屬性',
		armourCounts: '防具減值倍數',
		trained: '須受訓',
		helpedBy: '共效來源',
		kind: '類別',
		needs: '先決條件',
		benefit: '效益',
		held: '持用',
		damageSmall: '傷害（小型）',
		damage: '傷害',
		critical: '重擊',
		range: '射程',
		strEach: '力量倍數',
		type: '傷害類別',
		weight: '重量',
		cost: '價格',
		ac: 'AC 加值',
		mostDex: '敏捷上限',
		check: '減值',
		failure: '法術失敗',
		light: '輕負載',
		mediumLoad: '中負載',
		heavy: '重負載',
		spellFor: '適用等級',
		school: '學派',
		parts: '成分',
		time: '施法時間',
		lasts: '持續時間',
		save: '豁免',
		resist: '法術抗力',
		effect: '效果',
		score: '屬性值',
		race: '種族',
		other: '其他',
		total: '總計',
		modifier: '調整值',
		roll: '檢定',
		base: '基本',
		class: '職業',
		level: '等級',
		hpRolled: '擲出的 HP',
		skillPoints: '點數',
		attack: '攻擊',
		up: '升級',
		weapon: '武器',
		with: '使用',
		strTo: '力量加傷害',
		magic: '魔法',
		toHit: '命中加值',
		toDamage: '傷害加值',
		attackNow: '擲攻擊',
		damageNow: '擲傷害',
		criticalNow: '擲重擊',
		armour: '防具',
		worn: '穿著',
		dexNow: '目前敏捷',
		checkNow: '目前減值',
		failNow: '目前失敗',
		slow: '減速',
		skill: '技能',
		which: '哪一種',
		classSkill: '本職',
		most: '上限',
		ranks: '級數',
		ready: '準備',
		cast: '施放',
		ownLevel: '自訂等級'
	},
	moves: { initiative: '擲先攻', fill: '算出 HP 與法術', rest: '休息：新的一天' },
	says: {
		twenty: ' · 天然 20：命中，再擲一次確認重擊',
		one: ' · 天然 1：失手',
		threat: ' · 可能重擊：再擲一次確認',
		damage: ' 點傷害，',
		critical: ' 點重擊傷害，'
	},
	book: {
		name: '規則書',
		races: '種族',
		classes: '職業',
		features: '職業特性',
		day: '每日法術',
		skills: '技能',
		feats: '專長',
		weapons: '武器',
		armour: '防具',
		spells: '法術',
		loads: '負重',
		conditions: '狀態'
	},
	conditions: [
		[
			'目盲',
			'AC −2，失去敏捷加值，速度減半，搜索與多數力量、敏捷技能 −4。敵人視為全隱蔽（50% 失手）。'
		],
		[
			'困惑',
			'每輪擲 d%：01–10 攻擊施法者，11–20 正常行動，21–50 胡言亂語，51–70 逃跑，71–100 攻擊最近的生物。'
		],
		['畏縮', '嚇得不能動：無法行動，AC −2，失去敏捷加值。'],
		['暈眩', '無法行動，但 AC 不受影響。'],
		['目眩', '攻擊、搜索與偵察 −1。'],
		['耳聾', '先攻 −4，有語言成分的法術 20% 失敗，無法聆聽。'],
		['傷殘', 'HP 為 0：每輪一個移動或標準動作。費力的動作會失去 1 HP。'],
		['瀕死', 'HP −1 至 −9：昏迷，每輪失去 1 HP，每輪 10% 機會穩定。−10 即死亡。'],
		['糾纏', '速度減半，不能奔跑或衝鋒，攻擊 −2，敏捷 −4。施法須通過專注 DC 15 + 法術等級。'],
		['力竭', '速度減半，力量與敏捷 −6。休息 1 小時後變為疲乏。'],
		['迷魂', '站著注視不動，聆聽與偵察 −4。明顯的威脅會使它中斷。'],
		['疲乏', '不能奔跑或衝鋒，力量與敏捷 −2。休息 8 小時後解除。'],
		['措手不及', '尚未行動：失去敏捷加值，不能借機攻擊。'],
		['驚懼', '能逃就逃。攻擊、豁免、技能與屬性檢定 −2。'],
		['擒抱', '對其他敵人失去敏捷加值，不威脅任何方格。'],
		['無助', '敏捷視為 0，近戰攻擊它 +4。可被致命一擊直接殺死。'],
		['隱形', '攻擊 +2，敵人對它失去敏捷加值。'],
		['反胃', '每輪只能做一個移動動作。'],
		['恐慌', '丟下手中物品逃跑。豁免、技能與屬性檢定 −2。'],
		['麻痺', '無法移動，視為無助。力量與敏捷視為 0。'],
		['俯臥', '近戰攻擊 −4，不能用弓。對遠程 AC +4，對近戰 AC −4。'],
		['戰慄', '攻擊、豁免、技能與屬性檢定 −2。'],
		['噁心', '攻擊、傷害、豁免、技能與屬性檢定 −2。'],
		['恍惚', '非致死傷害等於 HP：每輪一個移動或標準動作。'],
		['震懾', '丟下手中物品，無法行動，AC −2，失去敏捷加值。']
	],
	blank: '英雄',
	holt: {
		name: '布蘭·霍特',
		alignment: '中立善良',
		languages: '通用語',
		looks: '身材寬厚，燒傷的左手總戴著手套。',
		story: '小時候負責敲村裡的鐘。聽見鐘聲從山丘底下傳來的人，就是他。',
		bag: '布蘭的背包',
		gear: ['背包', '睡袋', '繩索 50 呎', '火把（5）', '箭（20）', '治療輕傷藥水']
	},
	quill: {
		name: '伊倫·奎爾',
		alignment: '絕對中立',
		languages: '通用語、精靈語、龍語、地精語、獸人語',
		looks: '每根手指都沾著墨水，外套上的口袋多得過分。',
		story: '以拓印古老墓碑維生。墓室門上的名字，寫法和自己的一模一樣。',
		bag: '伊倫的側背包',
		gear: ['法術書', '施法材料包', '提燈', '粉筆', '箭（20）']
	},
	goblin: {
		names: ['拿湯匙的地精', '提水桶的地精'],
		club: '釘頭錘',
		throws: '標槍',
		about: '小型，黑暗視覺 60 呎。躲藏 +5，潛行 +5。挑戰等級 1/3。'
	},
	skeleton: {
		names: ['纏著鐘繩的骷髏', '祭壇旁的骷髏'],
		sword: '彎刀',
		claw: '爪擊',
		about:
			'不死生物，黑暗視覺 60 呎。只有鈍擊武器造成全額傷害，其他武器少 5 點。免疫寒冷。彎刀擲出 18–20 可能重擊。挑戰等級 1/3。'
	},
	turn: '輪',
	how: {
		name: '怎麼玩',
		text: `**新英雄。** GM 從範本「英雄」加入一位，並設定擁有者。
1. 選擇**種族**，在「屬性值」填入六項屬性。種族的調整會自動加上。
2. 在「職業」加一列，選擇職業，再按**升級**。第一級得到生命骰的最大值與四倍技能點，之後的等級用擲的。每升一級按一次。
3. 在「技能」分配點數。非本職技能每一級數花兩點。「哪一種」用來寫手藝、表演或專業的種類。
4. 在「專長與特性」按 + 選專長。專長的加值要填在用得到的地方，例如專攻武器在「命中加值」填 1。
5. 依名稱加入**武器**與**防具**，並勾選穿著中的防具。

**擲骰。** 按技能、豁免、屬性或武器旁的按鈕。「只加在下一次擲骰」用過一次就清空：第二次攻擊填 −5，夾擊填 2。
**傷害。** 「額外傷害」也只算一次：偷襲填 1d6，猛力攻擊填 2。
**法術。** 在「施法職業」選擇職業，再按**休息：新的一天**。用 + 加入法術，填寫「準備」的數量，然後按**施放**。每次施放會用掉一個該等級的法術。牧師的領域法術已算在內；只有領域才有的法術，請在「自訂等級」填入等級。
**屬性變了？** 按**算出 HP 與法術**。

**規則書。** 種族、職業、專長、武器、防具、法術與狀態，所有人都能讀。GM 可以加列，放進自己的內容。

開放規則沒有寫明如何擲屬性，也沒有寫明升級所需的經驗值：請和同桌的人商量決定。`
	},
	licence: {
		name: '關於這張桌子：授權',
		text: `這張桌子的規則，包括**規則書**的全部內容、角色卡的數值與公式，以及兩種怪物，都是取自 System Reference Document 的開放遊戲內容（Open Game Content），部分經過縮寫並譯成中文，依下方全文附上的 Open Game License 使用。英雄與怪物的名字、墓室與它的故事，以及地圖，不屬於開放遊戲內容。

這張桌子未經這些規則的擁有者出版、認可或核准。`
	},
	crypt: '山丘下的墓室',
	master: {
		name: 'GM 的筆記',
		notes: [
			[
				'事情的真相',
				'沉沒村莊的鐘就掛在山丘底下，敲響它的人會把死者叫回來工作。兩隻地精找到了鐘，敲著玩，現在正躲著被叫來的東西。牠們寧可談話也不想打架。\n\n骷髏只守著鐘繩。割斷繩子，它們就會倒下。'
			],
			[
				'房間與難度',
				'| 事項 | 檢定 |\n| --- | --- |\n| 隔著門聽見地精低語 | 聆聽 15 |\n| 撞開泡脹的門 | 力量 18 |\n| 發現通道裡的絆線 | 搜索 20 |\n| 拆除絆線 | 解除裝置 20 |\n| 讀出祭壇上的名字 | 文件解讀 20 |\n\n絆線會讓石塊落下：命中 +10，傷害 2d6。'
			],
			[
				'能找到什麼',
				'- 地精身上：14 銀幣、一支好湯匙、一個水桶。\n- 祭壇後方：120 金幣、一張「祝福武器」卷軸、一個值 50 金幣的銀製鐘舌。'
			],
			[
				'進行戰鬥',
				'隱藏的怪物已放在地圖上，只有你看得到。遇上時選取它，讓所有人看見。\n\n每到新的一輪就按「輪」。HP 為 0 的人幾乎不能行動，低於 0 是瀕死，−10 就是死亡。'
			]
		]
	}
};
