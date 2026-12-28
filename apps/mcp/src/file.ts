// A list in a file on this person's computer. Only a campaign folder is read: what a player wrote
// in the room might talk an agent into sending a private file.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { Refused } from './bridge';

/** The file that marks a campaign folder. */
export const MARK = 'harness-trpg.json';
const MOST_BYTES = 5_000_000;

/** One entry of the list; `at` is how a person finds it in the file. */
export interface Entry {
	at: string;
	/** By column. What an entry leaves out isn't here. */
	cells: Map<string, unknown>;
}
export interface List {
	columns: string[];
	entries: Entry[];
}

export const isBlank = (v: unknown) => v === null || (typeof v === 'string' && !v.trim());

function inCampaign(file: string): boolean {
	for (let dir = dirname(file); ; dir = dirname(dir)) {
		if (existsSync(join(dir, MARK))) return true;
		if (dir === dirname(dir)) return false;
	}
}

/** Reads a .csv or .json file, named from the folder the agent works in or by its whole path. */
export function readList(name: string): List {
	const at = resolve(process.env.CLAUDE_PROJECT_DIR ?? process.cwd(), name);
	let file: string;
	try {
		// Where a link leads is what counts.
		file = realpathSync(at);
	} catch {
		throw new Refused(`There is no file ${at}. Give its whole path.`);
	}
	if (!inCampaign(file))
		throw new Refused(
			`${name} is not in a campaign folder, and only those are read. One holds a file ${MARK}; npx harness-trpg-mcp new <folder> makes one. The person can copy the file there.`
		);
	const kind = extname(file).toLowerCase();
	if (kind !== '.csv' && kind !== '.json')
		throw new Refused(`${name} is neither a .csv nor a .json file.`);
	const about = statSync(file);
	if (!about.isFile()) throw new Refused(`${name} is no file.`);
	if (about.size > MOST_BYTES) throw new Refused(`${name} is too big: split it.`);
	let text: string;
	try {
		text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file));
	} catch {
		throw new Refused(
			`${name} can't be read as UTF-8 text. In Excel, save it as “CSV UTF-8 (Comma delimited)”.`
		);
	}
	const list = kind === '.csv' ? fromCsv(text) : fromJson(text);
	if (!list.entries.length) throw new Refused(`${name} holds no rows.`);
	return list;
}

/** The records of a CSV text, each with the line it begins on. */
function records(text: string): { line: number; cells: string[] }[] {
	const out: { line: number; cells: string[] }[] = [];
	let [line, began, cell, quoted] = [1, 1, '', 0];
	let cells: string[] = [];
	const endCell = () => {
		cells.push(cell);
		cell = '';
	};
	const endRecord = () => {
		endCell();
		if (!cells.every(isBlank)) out.push({ line: began, cells });
		cells = [];
		began = line;
	};
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (c === '\n') line++;
		if (quoted) {
			if (c !== '"') cell += c;
			else if (text[i + 1] === '"') cell += text[++i];
			else quoted = 0;
		} else if (c === '"' && !cell.trim()) [cell, quoted] = ['', line];
		else if (c === ',') endCell();
		else if (c === '\n') endRecord();
		else if (c !== '\r' || text[i + 1] !== '\n') cell += c;
	}
	if (quoted) throw new Refused(`Line ${quoted}: a quote " is opened and never closed.`);
	endRecord();
	return out;
}

export function fromCsv(text: string): List {
	const [head, ...rest] = records(text);
	if (!head) return { columns: [], entries: [] };
	const names = head.cells.map((x) => x.trim());
	// A spreadsheet writes the empty columns beside a list, too.
	while (
		names.length &&
		!names.at(-1) &&
		rest.every((r) => isBlank(r.cells[names.length - 1] ?? ''))
	)
		names.pop();
	const entries = rest.map(({ line, cells }) => {
		while (cells.length > names.length && isBlank(cells.at(-1))) cells.pop();
		if (cells.length !== names.length)
			throw new Refused(
				`Line ${line} has ${cells.length} cells, and the first line names ${names.length} columns. Text that holds a comma goes in "quotes".`
			);
		return { at: `line ${line}`, cells: new Map(names.map((x, i) => [x, cells[i]])) };
	});
	return { columns: columnsIn(names), entries };
}

export function fromJson(text: string): List {
	let all: unknown;
	try {
		all = JSON.parse(text);
	} catch (e) {
		throw new Refused(`It is no valid JSON: ${(e as Error).message}`);
	}
	const isEntry = (x: unknown) => typeof x === 'object' && !!x && !Array.isArray(x);
	if (!Array.isArray(all) || !all.every(isEntry))
		throw new Refused(
			'A JSON file holds a list of objects, such as [{"Name": "Goblin", "HP": 7}].'
		);
	const entries = all.map((x, i) => ({
		at: `entry ${i + 1}`,
		cells: new Map(Object.entries(x as object).map(([k, v]): [string, unknown] => [k.trim(), v]))
	}));
	return { columns: columnsIn([...new Set(entries.flatMap((x) => [...x.cells.keys()]))]), entries };
}

function columnsIn(names: string[]): string[] {
	const seen = new Set<string>();
	for (const [i, name] of names.entries()) {
		if (!name) throw new Refused(`Column ${i + 1} of the file has no name.`);
		if (seen.has(name.toLowerCase())) throw new Refused(`The file has two columns called ${name}.`);
		seen.add(name.toLowerCase());
	}
	return names;
}
