// The site in Traditional Chinese as read in Taiwan. Its words, the same everywhere:
//
//   room 房間      thing 東西       scene 場景      character 角色    Move 動作
//   backpack 背包  item 物品        note 筆記       template 範本     system 系統
//   sheet 卡       tab 分頁         field 欄位      row 列            column 欄
//   number 數字    points 資源      boxes 勾選格    text 文字         choice 選項
//   tags 標籤      picture 圖片     formula 公式    table 表格        clock 時鐘
//   button 按鈕    rule 規則        Next 推進       Back 倒退         log 紀錄
//   player 玩家    owner 擁有者     map 地圖        group 隊伍        token 棋子
//   roll 擲骰      secret roll 暗骰 list 清單       draft 草稿        file 檔案
//   tree 樹狀圖    HP 生命          size 大小       status 狀態        dice 骰子
//   result 結果
//
// GM, the names of Excel's functions and its error codes, and dice such as 2d6 stay as they are.
// The reader is 你. Punctuation is full width. A slot next to a name keeps a space around it.
import chat from './chat';
import fields from './fields';
import files from './files';
import formulas from './formulas';
import lobby from './lobby';
import log from './log';
import room from './room';

/** By the English phrase, as the code says it. */
export default { ...lobby, ...room, ...chat, ...fields, ...log, ...formulas, ...files } as Record<
	string,
	string
>;
