// Finds what the site says by reading its code, so that a phrase without a translation fails a
// test and not a reader. A phrase put together from parts can't be found: write it out.
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'svelte/compiler';

const ROOT = join(import.meta.dirname, '../../../..');
const CODE = [
	'apps/web/src/**/*.{ts,svelte}',
	'apps/web/worker/**/*.ts',
	'packages/engine/src/*.ts'
];
const OTHER = /\.test\.ts$|\/testing\/|^apps\/web\/src\/zh\//;

interface Node {
	type: string;
	start: number;
	[key: string]: unknown;
}
const isNode = (x: unknown): x is Node => typeof (x as Node | null)?.type === 'string';

/** What takes a phrase first: a call by one of these names, or an error made with it. */
const SAYS = /^(t|say|E|bad)$/;
const ERRORS = /^(FormulaError|ImportError|Stop)$/;
/** Attributes that a person reads or is read. */
const READ = /^(aria-label|aria-description|placeholder|title|alt|data-tip|label|name)$/;
/** Runs later, and again when the language changes, or on purpose only once. */
const LATER = /Function|Method|^SnippetBlock$/;

export interface Found {
	/** Each phrase, and where it is said. */
	phrases: Map<string, string>;
	/** What a call says that is no phrase written out, by its code. */
	unknown: Map<string, string>;
	/** Text on a screen that no phrase stands for. */
	bare: string[];
	/** Read once while a file loads, so it would stay in the language it was read in. */
	once: string[];
}

export function scan(): Found {
	const found: Found = { phrases: new Map(), unknown: new Map(), bare: [], once: [] };
	const files = globSync(CODE, { cwd: ROOT }).map((file) => file.replaceAll('\\', '/'));
	for (const file of files.sort())
		if (!OTHER.test(file)) read(file, readFileSync(join(ROOT, file), 'utf8'), found);
	return found;
}

function read(file: string, source: string, found: Found): void {
	const page = file.endsWith('.svelte');
	const code = page
		? source
		: `<script lang="ts">\n${source.replaceAll('</script', '<\\/script')}\n</script>`;
	const root = parse(code, { modern: true });
	const place = (n: Node) =>
		`${file}:${code.slice(0, n.start).split('\n').length - (page ? 0 : 1)}`;
	const text = (n: Node) => code.slice(n.start, n.end as number).replace(/\s+/g, ' ');

	/** The words an expression can come to, as far as they are written there. */
	const words = (n: Node, other: (n: Node) => void): string[] => {
		if (n.type === 'Literal') return typeof n.value === 'string' ? [n.value] : [];
		if (n.type === 'TemplateLiteral' && !(n.expressions as Node[]).length)
			return [(n.quasis as { value: { cooked: string } }[])[0].value.cooked];
		if (n.type === 'ConditionalExpression')
			return [n.consequent, n.alternate].flatMap((x) => words(x as Node, other));
		if (n.type === 'LogicalExpression') {
			const left = n.operator === '&&' ? [] : words(n.left as Node, other);
			return [...left, ...words(n.right as Node, other)];
		}
		if (/^TS(As|Satisfies|NonNull)Expression$/.test(n.type))
			return words(n.expression as Node, other);
		other(n);
		return [];
	};
	const says = (n: Node) => {
		for (const p of words(n, (x) => found.unknown.set(text(x), place(x))))
			if (!found.phrases.has(p)) found.phrases.set(p, place(n));
	};
	/** Every text in a list of phrases, whatever its shape. */
	const listed = (n: Node): void => {
		if (n.type === 'Literal' && typeof n.value === 'string') says(n);
		else if (n.type === 'Property') listed(n.value as Node);
		else each(n, listed);
	};
	const bare = (words: string, n: Node) => {
		if (/\p{L}{2}/u.test(words) && !SAME.has(words.trim()))
			found.bare.push(`${place(n)} ${words.trim()}`);
	};
	/** Text that is drawn as it stands: beside a tag, or in an attribute that is read. */
	const drawn = (n: Node): void => {
		if (n.type === 'Text') bare(n.data as string, n);
		else if (n.type === 'ExpressionTag') drawn(n.expression as Node);
		else if (n.type === 'TemplateLiteral') {
			for (const q of n.quasis as { value: { cooked: string } }[]) bare(q.value.cooked, n);
			(n.expressions as Node[]).forEach(drawn);
		} else for (const p of words(n, (x) => x !== n && drawn(x))) bare(p, n);
	};

	const visit = (n: Node, later: boolean, markup: boolean): void => {
		const callee = n.callee as Node | undefined;
		const name = callee?.type === 'Identifier' ? String(callee.name) : '';
		const first = (n.arguments as Node[] | undefined)?.[0];
		if (first && n.type === 'CallExpression') {
			if (SAYS.test(name)) says(name === 'E' ? ((n.arguments as Node[])[1] ?? NOTHING) : first);
			// An error's `message` is finished English; its `said` is not.
			if (SAYS.test(name) && /\.message\b/.test(text(n))) found.bare.push(`${place(n)} ${text(n)}`);
			if (name === 'phrases') listed(first);
			if (/^(t|told)$/.test(name) && !later) found.once.push(`${place(n)} ${text(n)}`);
			if (/^\$(derived|effect)$/.test(name) || text(callee!) === '$derived.by') later = true;
		}
		if (first && n.type === 'NewExpression') {
			if (ERRORS.test(name)) says(first);
			// Said as it stands only when it is somebody's own words.
			if (/^(TableError|Told)$/.test(name) && first.type === 'Literal')
				bare(String(first.value), n);
		}
		if (n.type === 'Attribute' && READ.test(String(n.name)) && isRead(n, code)) {
			const value = n.value as true | Node | Node[];
			if (value !== true) [value].flat().forEach(drawn);
		}
		if (markup && (n.type === 'Text' || n.type === 'ExpressionTag')) drawn(n);
		if (LATER.test(n.type)) later = true;
		const inside = markup && !/Attribute$|Directive$/.test(n.type);
		each(n, (x) => visit(x, later, inside));
	};
	const { instance, module, fragment } = root as unknown as Record<string, Node | null>;
	for (const script of [instance, module]) if (script) visit(script.content as Node, false, false);
	if (page) visit(fragment!, true, true);
}

const NOTHING: Node = { type: 'Literal', start: 0, value: null };
/** A name is read where it is a component's to show, and no form's own. */
const isRead = (n: Node, code: string) => {
	if (n.name !== 'name' && n.name !== 'label') return true;
	const tag = code.lastIndexOf('<', n.start);
	return /^<(?!Icon\b)[A-Z]/.test(code.slice(tag, tag + 6));
};

function each(n: Node, visit: (x: Node) => void): void {
	for (const [key, x] of Object.entries(n))
		if (key !== 'metadata' && key !== 'parent') for (const y of [x].flat()) if (isNode(y)) visit(y);
}

/** The same in every language. */
const SAME = new Set([
	'HarnessTRPG',
	'Harness',
	'TRPG',
	'· HarnessTRPG',
	'https://discord.gg/…',
	'https://…'
]);
