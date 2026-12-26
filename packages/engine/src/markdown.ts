import markdownit from 'markdown-it';
import { showable } from './address';

// Text from an imported file is rendered too, so raw HTML stays escaped (`html: false`)
// and markdown-it refuses javascript: links. `breaks`: a newline typed in a sheet is a
// line break, as it was before text was rendered.
const md = markdownit({ html: false, breaks: true, linkify: true });

// A link opens beside the sheet rather than replacing it.
md.renderer.rules.link_open = (tokens, i, options, _env, self) => {
	tokens[i].attrSet('target', '_blank');
	tokens[i].attrSet('rel', 'noopener noreferrer');
	// The site draws its own hints, never the browser's.
	const title = tokens[i].attrIndex('title');
	if (title >= 0) tokens[i].attrs![title][0] = 'data-tip';
	return self.renderToken(tokens, i, options);
};

md.renderer.rules.image = (tokens, i, options, env, self) => {
	const esc = md.utils.escapeHtml;
	const src = String(tokens[i].attrGet('src'));
	const alt = esc(self.renderInlineAsText(tokens[i].children ?? [], options, env));
	return showable(src) ? `<img src="${esc(src)}" alt="${alt}" referrerpolicy="no-referrer">` : alt;
};

// With `breaks` nobody wraps a line by hand, so text shows the lines as typed: a line at
// the start ends the list item above rather than continuing it, and a numbered line after
// text starts a list at its own number, where CommonMark wants a 1.
md.block.ruler.before(
	'paragraph',
	'line_start',
	(state, line, _end, silent) => {
		if (!silent || state.parentType !== 'paragraph') return false;
		if (state.sCount[line] < state.blkIndent) return true;
		const text = state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
		return /^\d{1,9}[.)][ \t]+\S/.test(text);
	},
	{ alt: ['paragraph'] }
);

// A pick: `{Character!Table}` offers that table's rows by name, `{Table}` one on the same
// sheet, `{a|b|c}` its own choices, and the choice is kept in the text, as `{a|b|c=b}`. Braces
// without `!` or `|` are text unless they name such a table.
const PICK = /^\{([^{}=\n]+)(?:=([^{}\n]*))?\}/;

/** A table's rows by name, or none when that names no table. */
export type Tables = (ref: string) => readonly string[] | undefined;
/** Where someone can choose: what each of the text's `.pick`s offers, by its `data-at`. */
export type Offered = { blank: string; value: string; choices: readonly string[] };
type Env = { tables?: Tables; offered?: Map<number, Offered> };
type Pick = { ref: string; value: string; pos: number; at: number };

/** Lists drawn in one text: any after them stay as typed, or one text could stall the page. */
export const MOST_PICKS = 200;

const choicesOf = (ref: string, tables?: Tables): readonly string[] | undefined =>
	ref.includes('|')
		? ref
				.split('|')
				.map((s) => s.trim())
				.filter(Boolean)
		: tables?.(ref);

md.inline.ruler.after('text', 'pick', (state, silent) => {
	if (state.src.charCodeAt(state.pos) !== 0x7b) return false;
	const m = PICK.exec(state.src.slice(state.pos));
	if (!m) return false;
	const ref = m[1].trim();
	if (!/[!|]/.test(ref) && !(state.env as Env).tables?.(ref)) return false;
	if (!silent) {
		const t = state.push('pick', '', 0);
		t.content = m[0];
		t.meta = { ref, value: (m[2] ?? '').trim(), pos: state.pos, at: -1 } as Pick;
	}
	state.pos += m[0].length;
	return true;
});

// Where each pick starts in the source, for `setPick`. A block's inline text has lost only
// its markers (`> `, `- `, indents), never a brace, so the nth copy of a pick there is the
// nth copy from the block's first line. A table's cells share their row's line and have
// none of their own, so the cells before count too.
md.core.ruler.after('inline', 'pick_at', (state) => {
	let line = 0;
	let earlier = '';
	let found = 0;
	for (const block of state.tokens) {
		if (block.map) [line, earlier] = [block.map[0], ''];
		for (const t of block.children ?? []) {
			if (t.type !== 'pick' || ++found > MOST_PICKS) continue;
			const pick = t.meta as Pick;
			let at = -1;
			for (let i = 0; i < line; i++) at = state.src.indexOf('\n', at + 1);
			const nth = (earlier + block.content.slice(0, pick.pos)).split(t.content).length - 1;
			for (let i = 0; i <= nth && (i === 0 || at >= 0); i++)
				at = state.src.indexOf(t.content, at + 1);
			pick.at = at;
		}
		// A pick never holds a line break, so none is counted across two cells.
		if (block.type === 'inline') earlier += `${block.content}\n`;
	}
});

/**
 * A list as whoever can't choose in it reads it while nothing is picked: its table's name, or the
 * choices typed. A sentence in braces, as {Stop! Go}, is none unless there is such a table.
 */
function unpicked(ref: string, tables?: Tables): string {
	if (ref.includes('|')) return choicesOf(ref)!.join(' / ');
	const name = ref.slice(ref.indexOf('!') + 1);
	return /^\s/.test(name) && !tables?.(ref) ? '' : name.trim();
}

md.renderer.rules.pick = (tokens, i, _options, env) => {
	const { ref, value, at } = tokens[i].meta as Pick;
	const { tables, offered } = env as Env;
	const choices = offered && at >= 0 ? choicesOf(ref, tables) : undefined;
	if (!choices) {
		const blank = offered ? '' : unpicked(ref, tables);
		return md.utils.escapeHtml(value || blank || tokens[i].content);
	}
	// Blank shows what to choose: the table's name, or for typed choices only that there are some.
	const blank = ref.includes('|') ? '…' : ref.slice(ref.indexOf('!') + 1).trim();
	offered!.set(at, { blank, value, choices });
	return `<span class="pick" data-at="${at}"></span>`;
};

/** Asks for each table once, however often a text names it. */
function once(tables: Tables): Tables {
	const known = new Map<string, ReturnType<Tables>>();
	return (ref) => {
		if (!known.has(ref)) known.set(ref, tables(ref));
		return known.get(ref);
	};
}

/** `text` as HTML, each of its lists as what is picked in it. */
export const markdown = (text: string, tables?: Tables) =>
	md.render(text, { tables: tables && once(tables) });

/** The same with a place for each list, to be filled with what is `offered` there. */
export function markdownLists(text: string, tables: Tables) {
	const offered = new Map<number, Offered>();
	return { html: md.render(text, { tables: once(tables), offered }), offered };
}

// A name is itself pressed, so it holds no link, and no picture, list or heading either.
const inName = markdownit('zero').enable(['emphasis', 'strikethrough', 'backticks', 'escape']);

/** A field's name as HTML. */
export const markdownName = (name: string) => inName.renderInline(name);

/** A field's name as it reads, its marks left out. */
export const plainName = (name: string) =>
	inName
		.parseInline(name, {})
		.flatMap((block) => block.children ?? [])
		.map((t) => t.content)
		.join('');

/**
 * `text` with the pick starting at `at` holding `value`, or unchanged if none starts there.
 * `at` counts in the text as markdown-it reads it, every line ending in `\n`, so it is written so.
 */
export function setPick(text: string, at: number, value: string): string {
	const src = text.replace(/\r\n?/g, '\n');
	const m = PICK.exec(src.slice(at));
	if (!m || /[{}\n]/.test(value)) return text;
	return `${src.slice(0, at)}{${m[1]}${value ? `=${value}` : ''}}${src.slice(at + m[0].length)}`;
}
