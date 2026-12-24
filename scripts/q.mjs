#!/usr/bin/env node
// Where a name lives, its code, and who uses it. Reads the files as they are now, so there is
// no index to go stale.
//
//   npm run q shownTo           a function, type, message, field or component
//   npm run q Tokens.drag       the one inside Tokens
//   npm run q                   the map: every file, and what it is for or exports

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';

process.chdir(join(import.meta.dirname, '..'));
let ts;
try {
	ts = createRequire(join(process.cwd(), 'apps/web/package.json'))('typescript');
} catch {
	console.error('typescript is not installed: run npm ci first');
	process.exit(1);
}

// Untracked files count too: work not committed yet is what one asks about most.
const FILES = execFileSync(
	'git',
	['ls-files', '-co', '--exclude-standard', '--', '*.ts', '*.svelte', '*.mjs'],
	{ encoding: 'utf8' }
)
	.split('\n')
	.filter((f) => f && !f.endsWith('.d.ts'))
	.sort((a, b) => dirname(a).localeCompare(dirname(b)) || a.localeCompare(b));
const LINES = 60;
/** More places than this, and each is one line. */
const MANY = 4;

const flat = (s, max = 160) => {
	const t = s.replace(/\s+/g, ' ').trim();
	return t.length > max ? `${t.slice(0, max)} …` : t;
};
const cut = (code) => {
	const l = code.split('\n');
	return l.length > LINES ? [...l.slice(0, LINES), `… ${l.length - LINES} more lines`] : l;
};

function parse(file, text = readFileSync(file, 'utf8')) {
	// All but the scripts is blanked out, so that lines keep their numbers.
	const code = file.endsWith('.svelte')
		? text.replace(/(^|<\/script>)([\s\S]*?)(<script\b[^>]*>|$)/g, (m) => m.replace(/[^\n]/g, ' '))
		: text;
	const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	return { text, code, sf, line: (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1 };
}

const isFunction = (n) => n && (ts.isArrowFunction(n) || ts.isFunctionExpression(n));

/** What a node gives a name to, if that is worth finding: not every local variable is. */
function named(n, inside) {
	if (!n.name || !(ts.isIdentifier(n.name) || ts.isStringLiteral(n.name))) return '';
	const found =
		ts.isFunctionDeclaration(n) ||
		ts.isClassDeclaration(n) ||
		ts.isInterfaceDeclaration(n) ||
		ts.isTypeAliasDeclaration(n) ||
		ts.isEnumDeclaration(n) ||
		ts.isAccessor(n) ||
		ts.isMethodDeclaration(n) ||
		ts.isPropertyDeclaration(n) ||
		// Not a component's own props, which would answer for every component there is.
		((ts.isPropertySignature(n) || ts.isMethodSignature(n)) && inside) ||
		(ts.isPropertyAssignment(n) && isFunction(n.initializer)) ||
		(ts.isVariableDeclaration(n) && (!inside || isFunction(n.initializer)));
	return found ? n.name.text : '';
}

/** Calls `each` for everything in a file that has a name, with the names it is inside of. */
function walk({ sf }, each) {
	const visit = (n, inside) => {
		const name = named(n, inside);
		const full = [inside, name].filter(Boolean).join('.');
		if (name) each(n, name, full);
		ts.forEachChild(n, (child) => visit(child, full));
	};
	visit(sf, '');
}

const whole = (n) => (ts.isVariableDeclaration(n) ? n.parent.parent : n);

/** The head of a function or a class, without its body. */
function head(n, sf) {
	const of = ts.isPropertyAssignment(n) || ts.isVariableDeclaration(n) ? n.initializer : n;
	const body = of?.body ?? (isFunction(of) ? of.body : undefined);
	const end = body ? body.getStart(sf) : ts.isClassDeclaration(n) ? n.members.pos - 1 : n.end;
	return flat(sf.text.slice(whole(n).getStart(sf), end)).replace(/\s*(=>|\{)$/, '');
}

const outline = (nodes, { sf, line }) =>
	nodes.map((n) => `${String(line(n.getStart(sf))).padStart(5)}  ${head(n, sf)}`);

/** A long class is its members: their code is one more question away. */
function shown(n, file) {
	const { code, sf } = file;
	const text = code.slice(whole(n).getFullStart(), whole(n).end).replace(/^\s*\n/, '');
	if (!ts.isClassDeclaration(n) || text.split('\n').length <= LINES) return cut(text);
	return [
		`${head(n, sf)} {`,
		...outline(
			n.members.filter((m) => m.name),
			file
		),
		'}'
	];
}

/** A component is what it takes and what its script holds. */
function component(file) {
	const { sf, text } = file;
	const props = sf.statements.find((s) => /\$props\(\)/.test(s.getText(sf)));
	const said = /^\s*<!--([\s\S]*?)-->/.exec(text)?.[1];
	const parts = [];
	walk(file, (n, _, full) => {
		if (!full.includes('.') && n !== props && !ts.isPropertySignature(n)) parts.push(n);
	});
	return [
		...(said ? [flat(said)] : []),
		...cut(props ? file.code.slice(props.getFullStart(), props.end).trim() : 'takes no props'),
		...outline(
			parts.filter((n) => ts.isFunctionDeclaration(n) || isFunction(n.initializer)),
			file
		)
	];
}

function look(asked) {
	const name = asked.split('.').at(-1);
	const word = new RegExp(`(?<![\\w$])${name.replace(/[^\w]/g, '\\$&')}(?![\\w$])`);
	const places = [];
	const uses = [];
	for (const f of FILES) {
		const text = readFileSync(f, 'utf8');
		const its = f.endsWith('.svelte') && basename(f, '.svelte') === asked;
		if (!its && !word.test(text)) continue;
		const file = parse(f, text);
		if (its) places.push({ at: `${f}:1`, one: 'component', code: () => component(file) });
		const spans = [];
		const own = new Set();
		walk(file, (n, called, full) => {
			const [from, to] = [file.line(whole(n).getStart(file.sf)), file.line(n.end)];
			if (!ts.isPropertySignature(n)) spans.push([from, to, full]);
			if (called !== name) return;
			own.add(file.line(n.name.getStart(file.sf)));
			if (full !== asked && !full.endsWith(`.${asked}`)) return;
			places.push({
				at: `${f}:${from}`,
				one: `${full === name ? '' : `${full}: `}${head(n, file.sf)}`,
				code: () => shown(n, file)
			});
		});
		const here = new Map();
		text.split('\n').forEach((l, i) => {
			if (!word.test(l) || own.has(i + 1) || /^\s*(import\b|\/\/|\/?\*)/.test(l)) return;
			const by = spans.filter(([a, b]) => a <= i + 1 && i + 1 <= b).at(-1)?.[2] ?? '';
			here.set(by, [...(here.get(by) ?? []), i + 1]);
		});
		if (here.size) uses.push([f, here]);
	}

	if (places.length > MANY) {
		console.log(`${places.length} places. One of them: npm run q <Outer>.${name}\n`);
		for (const p of places) console.log(`${p.at}  ${p.one}`);
	} else for (const p of places) console.log(`${p.at}\n${p.code().join('\n')}\n`);
	if (!places.length) {
		console.log(`nothing is called ${asked}`);
		const like = new Set();
		for (const f of FILES)
			walk(parse(f), (_, n) => n.toLowerCase().includes(name.toLowerCase()) && like.add(n));
		if (like.size) console.log(`like it: ${[...like].slice(0, 30).join(', ')}`);
	}
	const tests = uses.filter(([f]) => f.includes('.test.'));
	const code = uses.filter(([f]) => !f.includes('.test.'));
	if (code.length) console.log('used in');
	for (const [f, here] of code.slice(0, 30)) {
		const all = [...here].map(([by, at]) => `${by || 'page'}:${at.slice(0, 4).join(',')}`);
		console.log(`  ${f}  ${all.slice(0, 6).join('  ')}${all.length > 6 ? '  …' : ''}`);
	}
	if (code.length > 30) console.log(`  … ${code.length - 30} more files`);
	if (tests.length) console.log(`tests  ${tests.map(([f]) => f).join('  ')}`);
}

/** What a file is for, in its first comment's first sentence, or else what it gives. */
function gist(f) {
	const { sf, code } = parse(f);
	const said = ts.getLeadingCommentRanges(sf.text, ts.getShebang(sf.text)?.length ?? 0);
	if (said) {
		const all = code.slice(said[0].pos, said.at(-1).end).replace(/^\s*(\/\/|\/\*\*?|\*\/?)/gm, ' ');
		return flat(all.replace('*/', '').split(/\.\s/)[0], 120);
	}
	const given = sf.statements.flatMap((s) => {
		const props = /\$props\(\)/.test(s.getText(sf)) && s.declarationList.declarations[0].name;
		if (props) return props.elements?.map((e) => (e.propertyName ?? e.name).getText(sf)) ?? [];
		if (!s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) return [];
		return s.declarationList?.declarations.map((d) => d.name.getText(sf)) ?? s.name?.text ?? [];
	});
	if (f.includes('/e2e/checks/'))
		given.push(...[...code.matchAll(/^test\('(.+?)'/gm)].map((m) => m[1]));
	return flat(given.join(', '), 120);
}

function map() {
	let dir;
	for (const f of FILES.filter((f) => !f.includes('.test.'))) {
		if (dirname(f) !== dir) console.log(`\n${(dir = dirname(f))}/`);
		console.log(`  ${basename(f)}  ${gist(f)}`.trimEnd());
	}
}

const asked = process.argv.slice(2);
if (asked.length) asked.forEach(look);
else map();
