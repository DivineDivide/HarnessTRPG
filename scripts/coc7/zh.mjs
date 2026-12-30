// The Call of Cthulhu table in Traditional Chinese, as read in Taiwan and Hong Kong. Every text
// here is our own: no words of a rulebook.
const STR = '力量 STR',
	CON = '體質 CON',
	SIZ = '體型 SIZ',
	DEX = '敏捷 DEX',
	APP = '外貌 APP',
	INT = '智力 INT',
	POW = '意志 POW',
	EDU = '教育 EDU';
const BRAWL = '格鬥（鬥毆）',
	HANDGUN = '射擊（手槍）',
	RIFLE = '射擊（步槍／霰彈槍）',
	THROW = '投擲';

export default {
	file: 'coc7-zh',
	name: '克蘇魯的呼喚',
	chars: { STR, CON, SIZ, DEX, APP, INT, POW, EDU },
	skills: {
		accounting: ['會計', 5],
		anthropology: ['人類學', 1],
		appraise: ['估價', 5],
		archaeology: ['考古學', 1],
		art: ['藝術／工藝（任一）', 5],
		charm: ['取悅', 15],
		climb: ['攀爬', 20],
		credit: ['信用評級', 0],
		mythos: ['克蘇魯神話', 0],
		disguise: ['喬裝', 5],
		dodge: ['閃避', 'DEX/2'],
		drive: ['汽車駕駛', 20],
		electric: ['電機維修', 10],
		talk: ['話術', 5],
		brawl: [BRAWL, 25],
		handgun: [HANDGUN, 20],
		rifle: [RIFLE, 25],
		aid: ['急救', 30],
		history: ['歷史', 5],
		intimidate: ['恐嚇', 15],
		jump: ['跳躍', 20],
		other: ['語言（其他）', 1],
		own: ['語言（母語）', 'EDU'],
		law: ['法律', 5],
		library: ['圖書館使用', 20],
		listen: ['聆聽', 20],
		lock: ['鎖匠', 1],
		mechanic: ['機械維修', 10],
		medicine: ['醫學', 1],
		nature: ['博物學', 10],
		navigate: ['領航', 10],
		occult: ['神祕學', 5],
		heavy: ['操作重機械', 1],
		persuade: ['說服', 10],
		pilot: ['駕駛（任一）', 1],
		analysis: ['精神分析', 1],
		psychology: ['心理學', 10],
		ride: ['騎術', 5],
		science: ['科學（任一）', 1],
		hand: ['妙手', 10],
		spot: ['偵查', 25],
		stealth: ['潛行', 20],
		survival: ['求生（任一）', 10],
		swim: ['游泳', 20],
		throw: [THROW, 20],
		track: ['追蹤', 10]
	},
	levels: {
		critical: '大成功',
		fumble: '大失敗',
		failure: '失敗',
		regular: '一般成功',
		hard: '困難成功',
		extreme: '極限成功'
	},
	says: {
		pushed: '（孤注一擲）',
		spent: ['（', ' 點幸運）'],
		lucky: '走運',
		unlucky: '倒楣',
		damage: ' 點傷害',
		kept: '穩住',
		shaken: '動搖',
		loses: '，失去 ',
		temporary: ' · 失去 5 點以上：擲智力，成功即臨時瘋狂',
		indefinite: ' · 一天內失去五分之一：不定期瘋狂'
	},
	points: [
		'教育 × 4',
		'教育 × 2 ＋ 力量 × 2',
		'教育 × 2 ＋ 敏捷 × 2',
		'教育 × 2 ＋ 外貌 × 2',
		'教育 × 2 ＋ 意志 × 2'
	],
	adds: { full: '全部', half: '一半' },
	labels: {
		main: '調查員',
		story: '背景與物品',
		occupation: '職業',
		age: '年齡',
		luck: '幸運',
		hp: 'HP',
		san: 'SAN',
		mp: 'MP',
		db: '傷害加值',
		build: '體格',
		move: '移動',
		condition: '狀態',
		bonus: '獎勵骰（−1 為懲罰骰）',
		result: '上次擲骰',
		lose_ok: '穩住時失去 SAN',
		lose_no: '動搖時失去 SAN',
		lost: '今天失去的 SAN',
		chars: '屬性',
		weapons: '武器',
		skills: '技能',
		occ_by: '職業點數',
		occ_left: '剩餘職業點數',
		int_left: '剩餘興趣點數',
		sum: '屬性總和',
		looks: '外表',
		beliefs: '信念',
		people: '重要的人',
		places: '重要的地方',
		treasure: '珍視的東西',
		traits: '特質',
		scars: '傷疤、恐懼與狂躁',
		strange: '奇異遭遇、典籍與咒文',
		cash: '身上現金',
		cash_start: '起始現金（1920 年代）',
		assets: '資產（1920 年代）',
		spend: '每日花費（1920 年代）',
		gear: '物品',
		armour: '護甲',
		dodge: '閃避',
		fight: '攻擊',
		text: 'Text'
	},
	columns: {
		name: '名稱',
		value: '數值',
		half: '半值',
		fifth: '1/5',
		roll: '檢定',
		skill: '技能',
		base: '基礎',
		occ: '職業',
		int: '興趣',
		grow: '成長',
		total: '總值',
		tick: '用過',
		damage: '傷害骰',
		db: '加值',
		ammo: '彈藥',
		about: '射程與射速',
		attack: '攻擊',
		harm: '傷害'
	},
	moves: {
		san: 'SAN 檢定',
		luck: '幸運檢定',
		push: '孤注一擲',
		spend: '花費幸運',
		dice: '擲屬性',
		fill: '算出 HP、MP、SAN、幸運',
		grow: '成長檢定',
		attack: '攻擊',
		dodge: '閃避',
		damage: '傷害'
	},
	weapons: {
		fist: ['徒手', BRAWL, '1d3', '全部', 0, '貼身'],
		wrench: ['大扳手', BRAWL, '1d8', '全部', 0, '貼身'],
		revolver: ['袖珍左輪', HANDGUN, '1d8', '', 6, '10 碼，每輪 1–3 發'],
		shotgun: ['霰彈槍（近距離）', RIFLE, '4d6', '', 2, '10 碼；20 碼 2d6，50 碼 1d6']
	},
	blank: '調查員',
	foe: '守密人的角色',
	edith: {
		name: '伊迪絲·克蘭',
		job: '記者',
		art: '藝術／工藝（攝影）',
		mother: '語言（英語）',
		looks: '袖口沾著墨水，肩上掛著相機。',
		beliefs: '不管會傷到誰，都要登出來。',
		people: '從來沒相信過她的主編。',
		places: '報社的暗房。',
		treasure: '亡父留下的相機。',
		traits: '總是多問一個問題。',
		gear: ['相機與鎂光粉', '筆記本']
	},
	tom: {
		name: '湯姆·海爾',
		job: '技師',
		art: '藝術／工藝（木工）',
		mother: '語言（英語）',
		looks: '身材魁梧，話不多，手上每道紋路都有機油。',
		beliefs: '人做出來的東西，人就修得好。',
		people: '失蹤的舊學徒彼得·芬奇。',
		places: '淺灘旁的修車廠。',
		treasure: '他買的第一把扳手。',
		traits: '絕不丟下朋友。',
		gear: ['工具袋', '手電筒', '繩子']
	},
	silas: '賽拉斯·韋伯',
	turn: '輪',
	how: {
		name: '怎麼玩',
		text: `**新的調查員。** 守密人用範本「調查員」新增角色，再設定擁有者。
1. 按**擲屬性**，或自己填：用點數分配時，總和是 460。
2. 按**算出 HP、MP、SAN、幸運**。屬性改變後再按一次即可。
3. 選擇職業點數的算法，再把兩種點數分配到技能上。剩餘點數顯示在技能上方。

**檢定。** 按技能旁的**檢定**。需要獎勵骰時，在「獎勵骰」填 1；懲罰骰填 −1。只對一次擲骰有效。
**失敗了？** 說明你換了什麼做法，再按**孤注一擲**；或按**花費幸運**，差幾點就花幾點。兩者只能選一個，大失敗後都不能用。
**理智。** 守密人會說明代價，例如 0 和 1d6。兩格都填好，再按 **SAN 檢定**。
**結案之後。** 按**成長檢定**：每個打勾的技能都有機會成長。檢定成功會自動替該技能打勾；用武器時請自己勾選技能。

也可以在聊天室輸入檢定：CC<=50，獎勵骰是 CC1<=50，懲罰骰是 CC-1<=50。`
	},
	notice: {
		name: '關於這張桌子',
		text: `This table uses trademarks and/or copyrights owned by Chaosium Inc/Moon Design Publications LLC, which are used under Chaosium Inc’s Fan Material Policy. We are expressly prohibited from charging you to use or access this content. This table is not published, endorsed, or specifically approved by Chaosium Inc. For more information about Chaosium Inc’s products, please visit www.chaosium.com.

以上是 Chaosium 要求的聲明：這裡依其同人政策使用它的商標與著作，不得收費，也未經它出版、認可或核准。

這裡沒有規則內文：遊玩時請自備規則書。`
	},
	mill: '老磨坊',
	cellar: '水車底下',
	board: '線索板',
	clues: {
		letter: [
			'艾達的信',
			'「我兒子彼得星期天去看老磨坊。從那之後，我每晚都聽見水車在轉。河從六月就乾了。請你們來一趟。——艾達·芬奇」'
		],
		photo: ['磨坊的照片', '去年春天拍的。水車沒有軸。'],
		page: ['撕下的一頁', '孩子的筆跡：「沒人在旁邊時它才會轉。你數，它就跟著數回來。」'],
		boots: ['濕掉的靴子', '彼得的，擺在門邊。裡面的水是鹹的。'],
		ledger: ['磨坊主的帳本', '磨坊早已關閉，帳上卻賣了十年麵粉。每個買主都是同一個名字：「W」。']
	},
	keeper: {
		name: '守密人的文件',
		truth: [
			'真相',
			'水車底下的東西靠數數來學習。誰大聲數它轉了幾圈，它就會回應，並在第七晚讓那人自己走下去。從前的磨坊主賽拉斯·韋伯一直帶人給它，好讓它學不到自己的名字。\n\n彼得還活著，在地下室，數到五。'
		],
		clues: [
			'發放線索',
			'還沒被找到的線索都在**線索板**上，只有你看得到。選取其中一條，讓所有人看見，或只給找到的人看。線索公開之後，每個人都能移動它。'
		],
		san: [
			'目睹的代價',
			'| 目睹什麼 | 穩住 | 動搖 |\n| --- | --- | --- |\n| 沒有軸的水車在轉 | 0 | 1d3 |\n| 賽拉斯滿櫃的鞋子 | 1 | 1d4+1 |\n| 水車底下的東西 | 1d6 | 2d10 |'
		],
		harm: [
			'受傷與治療',
			'- **一次失去一半以上的 HP** 是重傷：擲體質，失敗就昏迷。寫進「狀態」。\n- **HP 歸零**且帶著重傷的人瀕死：每輪擲體質，直到有人急救。\n- 武器的**極限成功**造成最大傷害；刀刃或子彈再加擲一次傷害骰。\n- **反擊或閃避**要和攻擊者的檢定相比：等級較好的一方獲勝。'
		]
	}
};
