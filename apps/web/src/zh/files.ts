// What a file couldn't bring along, and why one can't be opened.
export default {
	"This file isn't JSON.": '這個檔案不是 JSON。',
	'There is nothing in that file to add.': '那個檔案裡沒有可以加入的東西。',
	"This file can't be opened: {where} {why}.": '無法開啟這個檔案：{where}{why}。',
	'This file holds one thing: open a room and add it there.':
		'這個檔案只有一個東西：請先打開房間，再把它加進去。',

	// Where in the file, followed by the names on the way.
	'{top}{inside}': '{top}{inside} ',
	'the room': '房間',
	'the template': '範本',
	'a template': '某個範本',
	'the things': '東西清單',
	'the thing': '這個東西',
	'the file': '檔案',
	clocks: '時鐘',
	dice: '骰子',
	'it holds': '內容',

	'has a place that is none': '有不存在的位置',
	'has bad tabs': '的分頁格式不對',
	"isn't a number or text": '不是數字也不是文字',
	'has no such kind: {kind}': '沒有這種類型：{kind}',
	'has an id that is no word': '的 id 不是一個字',
	'holds no {kind}': '的內容不是 {kind}',
	"isn't a thing": '不是東西',
	"isn't a list": '不是清單',
	'is past {n} things': '超過 {n} 個東西',
	'has the wrong kind: {kind}': '的類型不對：{kind}',
	'shares its id': '的 id 和別的東西重複',
	'has a cell of no numbers': '有不是數字的座標',
	'has more than {n} fields': '超過 {n} 個欄位',
	'has two fields named {field}': '有兩個名為 {field} 的欄位',
	'has two fields of one id: {id}': '有兩個欄位的 id 相同：{id}',
	'is nested too deep': '的層數太多',
	"isn't a HarnessTRPG table": '不是 HarnessTRPG 的檔案',
	'names no rules: {name}': '沒有這種規則：{name}',
	'have an id that is none': '有不存在的 id',
	'has more than {n} rules in one place': '同一處超過 {n} 條規則',
	'has a rule that is too long': '有太長的規則',
	'has malformed columns': '的欄格式不對',
	'has malformed rows': '的列格式不對',
	'has malformed cells': '的儲存格格式不對',

	'not a JSON file': '不是 JSON 檔案',
	'not a sheet document': '不是角色卡檔案',
	'made by a newer version ({n})': '由較新的版本（{n}）製作',
	'missing templates or characters': '缺少範本或角色',
	'a template is malformed': '有範本格式不對',
	'template "{name}"': '範本「{name}」',
	'a character is malformed': '有角色格式不對',
	'the log is malformed': '紀錄格式不對',
	'missing clocks': '缺少時鐘',
	'a clock is malformed': '有時鐘格式不對',
	'{place} has no tabs or fields': '{place} 沒有分頁或欄位',
	'a tab on {place} is malformed': '{place} 有分頁格式不對',
	'a field on {place} is malformed': '{place} 有欄位格式不對',
	'"{field}" on {place} has a bad position': '{place} 的「{field}」位置不對',
	'"{field}" on {place} sits on a tab that is not there': '{place} 的「{field}」在不存在的分頁上',
	'"{field}" on {place} has a formula that is not text': '{place} 的「{field}」公式不是文字',
	'"{field}" on {place} has a condition that is not text': '{place} 的「{field}」條件不是文字',
	'"{field}" on {place} has malformed columns': '{place} 的「{field}」欄格式不對',
	'"{field}" on {place} has malformed rules': '{place} 的「{field}」規則格式不對',
	'"{field}" on {place} names its source table wrongly': '{place} 的「{field}」來源表格寫法不對',
	'"{field}" on {place} has choices that are not all text': '{place} 的「{field}」有不是文字的選項',
	'"{field}" on {place} has a malformed tree': '{place} 的「{field}」樹狀格式不對',
	'"{field}" on {place} names the map it follows wrongly':
		'{place} 的「{field}」跟隨的地圖寫法不對',
	'"{field}" on {place} names its board\'s two fields wrongly':
		'{place} 的「{field}」棋盤的兩個欄位寫法不對',
	'"{field}" on {place} names its board\'s size field wrongly':
		'{place} 的「{field}」棋盤的大小欄位寫法不對',
	'"{field}" on {place} has a malformed square': '{place} 的「{field}」有方格格式不對',
	'"{field}" on {place} names its board\'s icon wrongly': '{place} 的「{field}」棋盤的圖示寫法不對',
	'"{field}" on {place} has a malformed picture': '{place} 的「{field}」圖片格式不對',
	'"{field}" on {place} says wrongly whether it has pages':
		'{place} 的「{field}」是否翻頁的寫法不對',
	'"{field}" on {place} says wrongly whether it shows as cards':
		'{place} 的「{field}」是否顯示為卡片的寫法不對',
	'"{field}" on {place} says wrongly whether its label shows':
		'{place} 的「{field}」是否顯示名稱的寫法不對',
	'"{field}" on {place} says wrongly whether it shows as a bar':
		'{place} 的「{field}」是否顯示為長條的寫法不對',
	'"{field}" on {place} names wrongly what it is bound with':
		'{place} 的「{field}」綁定對象的寫法不對',
	'"{name}" has no status list': '「{name}」沒有狀態清單',
	'a status on "{name}" is malformed': '「{name}」有狀態格式不對',
	'a status on "{name}" has a bad duration': '「{name}」有狀態的持續時間不對',
	'a status on "{name}" runs on a clock not in the file': '「{name}」有狀態用到檔案裡沒有的時鐘',
	'a field in "{name}" is malformed': '「{name}」有欄位格式不對',
	'"{field}" in "{name}" has a bad position': '「{name}」的「{field}」位置不對',
	'"{name}" uses a template that is not in the file': '「{name}」用到檔案裡沒有的範本',

	'{field} on {thing} names {what}, which stays behind.':
		'{thing} 的 {field} 用到 {what}，但它不會帶進來。',
	'{thing}: a picture’s address starts with neither https:// nor /, so it won’t show.':
		'{thing}：圖片網址不是以 https:// 或 / 開頭，所以不會顯示。',
	'The room': '房間',
	'{field} on {thing}: all past its first {n} letters.':
		'{thing} 的 {field}：第 {n} 個字以後的內容。',
	'{field} on {thing}: all past the first {most}.': '{thing} 的 {field}：超過前 {most} 的部分。',
	'{n} columns': '{n} 欄',
	'{field} on {thing} no longer follows the map: its row stays as it is.':
		'{thing} 的 {field} 不再跟隨地圖：它的列維持現狀。',
	'{field} on {thing}: a Move always shows, so its condition is on its dice.':
		'{thing} 的 {field}：動作一律顯示，所以條件改放在擲骰上。',
	'{field} on {thing}: each entry is a note now, and the list’s own name stays behind.':
		'{thing} 的 {field}：每個條目都變成筆記，清單本身的名稱不會帶進來。',
	'{field} on {thing}: a list with no entries.': '{thing} 的 {field}：沒有條目的清單。',
	'{thing}: the tabs past the first {n}. What was on them is under its sheet.':
		'{thing}：第 {n} 個以後的分頁。上面的東西放在卡片下方。',
	'{field} on {thing} is called {now} here.': '{thing} 的 {field} 在這裡叫 {now}。',
	'{thing} holds at most {n} fields, so not: {fields}.':
		'{thing} 最多 {n} 個欄位，所以沒有帶進：{fields}。',
	'{field} on {thing}: where the group stood on it.': '{thing} 的 {field}：隊伍原本站的位置。',
	'{thing} stood past the {n} squares that a map has at most.':
		'{thing} 的位置超過地圖最多的 {n} 格。',
	'{thing} stands in one scene only, so not on {field} too.':
		'{thing} 只能在一個場景裡，所以不會同時在 {field} 上。',
	'{field} on the template {thing}: it has no place on one here.':
		'範本 {thing} 的 {field}：這裡的範本放不了它。',
	'{field} on {thing}: the condition by which it showed.': '{thing} 的 {field}：它的顯示條件。',
	'The templates past the first {n}.': '第 {n} 個以後的範本。',
	'{field} on {thing} names something that isn’t here.': '{thing} 的 {field} 用到這裡沒有的東西。',
	'Also in the file': '檔案裡還有',
	'1 picture, which is missing from the file.': '1 張圖片，檔案裡沒有它。',
	'{n} pictures, which are missing from the file.': '{n} 張圖片，檔案裡沒有它們。',
	'1 file of a kind that this site can’t keep.': '1 個這個網站無法保存的檔案。',
	'{n} files of a kind that this site can’t keep.': '{n} 個這個網站無法保存的檔案。',
	'Saved without 1 picture, which this site no longer has.':
		'已儲存，但少了 1 張圖片，這個網站已經沒有它了。',
	'Saved without {n} pictures, which this site no longer has.':
		'已儲存，但少了 {n} 張圖片，這個網站已經沒有它們了。',
	'The file was not saved. Try again.': '檔案沒有儲存，請再試一次。',
	'The log.': '紀錄。',
	'The ready-made statuses.': '現成的狀態。',
	'The rules on clocks.': '時鐘上的規則。',
	'The rules on statuses.': '狀態上的規則。'
};
