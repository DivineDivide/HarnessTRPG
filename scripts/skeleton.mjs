#!/usr/bin/env node
// A skeleton of each package (every folder with a package.json): file by file, every
// top-level declaration's signature and first doc line, a component's props, and the tests'
// titles. Read it to find where something lives before reading or grepping files.
//
//   node scripts/skeleton.mjs              every package, to <package>/.skeleton/api.md
//   node scripts/skeleton.mjs apps/web     one package
//   node scripts/skeleton.mjs --stale      which skeletons are older than their sources

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = (p) => join(ROOT, p, '.skeleton', 'api.md');

// Untracked files count too, so work not yet committed is in the skeleton.
const files = (spec) =>
	execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', spec], {
		cwd: ROOT,
		encoding: 'utf8'
	})
		.split('\n')
		.filter(Boolean);
const PACKAGES = files(':(glob)**/package.json')
	.filter((f) => f !== 'package.json')
	.map(dirname);
const sources = (p) =>
	files(p).filter((f) => /\.(ts|svelte|js|mjs)$/.test(f) && !f.endsWith('.d.ts'));

const mtime = (f) => {
	try {
		return statSync(f).mtimeMs;
	} catch {
		return 0;
	}
};
const stale = (p) => Math.max(...sources(p).map((f) => mtime(join(ROOT, f)))) > mtime(out(p));

const flat = (s, max = 240) => {
	const t = s.replace(/\s+/g, ' ').trim();
	return t.length > max ? `${t.slice(0, max)} …` : t;
};

function skeleton(p) {
	let ts;
	try {
		ts = createRequire(join(ROOT, p, 'package.json'))('typescript');
	} catch {
		throw new Error(`${p} has no typescript in node_modules: run npm ci there first`);
	}
	const printer = ts.createPrinter({ removeComments: true });
	const lines = [];
	let count = 0;

	for (const file of sources(p)) {
		const text = readFileSync(join(ROOT, file), 'utf8');
		const code = file.endsWith('.svelte')
			? [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n')
			: text;
		const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
		// Lines of // with no blank line between are one comment: its first line is the summary.
		const comment = (pos, top = false) => {
			const all = ts.getLeadingCommentRanges(code, pos) ?? [];
			let i = top ? 0 : all.length - 1;
			const joined = (a, b) =>
				a.kind === ts.SyntaxKind.SingleLineCommentTrivia &&
				b.kind === a.kind &&
				!code.slice(a.end, b.pos).includes('\n\n');
			while (!top && i > 0 && joined(all[i - 1], all[i])) i--;
			const c = all[i];
			if (!c) return '';
			const first = code
				.slice(c.pos, c.end)
				.replace(/^\/\*\*?|\*\/$/g, '')
				.split('\n')
				.map((l) =>
					l
						.replace(/^\s*(\/\/|\*)?\s?/, '')
						.replace(/^-{3,}|-{3,}$/g, '')
						.trim()
				)
				.find(Boolean);
			return first ? flat(first, 140) : '';
		};
		const sig = (node, end) => flat(code.slice(node.getStart(sf), end));
		const print = (node) => flat(printer.printNode(ts.EmitHint.Unspecified, node, sf));
		const items = [];
		const add = (s, node) => {
			const doc = comment(node.pos);
			items.push(`- \`${s}\`${doc ? ` — ${doc}` : ''}`);
		};

		if (/\.test\.ts$/.test(file)) {
			for (const m of code.matchAll(/\b(describe|it)\(\s*(['"`])(.*?)\2/g))
				items.push(m[1] === 'describe' ? `- ${m[3]}` : `  - ${m[3]}`);
		} else {
			for (const s of sf.statements) {
				if (ts.isFunctionDeclaration(s) && s.name) add(sig(s, s.body?.getStart(sf) ?? s.end), s);
				else if (ts.isClassDeclaration(s) && s.name) {
					add(sig(s, s.members.pos - 1), s);
					for (const m of s.members) {
						const priv = ts.getCombinedModifierFlags(m) & ts.ModifierFlags.Private;
						if (!priv && (ts.isMethodDeclaration(m) || ts.isConstructorDeclaration(m)))
							items.push(`  - \`${sig(m, m.body?.getStart(sf) ?? m.end)}\``);
					}
				} else if (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) add(print(s), s);
				else if (ts.isEnumDeclaration(s) || ts.isExportDeclaration(s)) add(print(s), s);
				else if (ts.isVariableStatement(s)) {
					const exp = s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
						? 'export '
						: '';
					const flags = s.declarationList.flags;
					const kw =
						flags & ts.NodeFlags.Const ? 'const' : flags & ts.NodeFlags.Let ? 'let' : 'var';
					for (const d of s.declarationList.declarations) {
						const init = d.initializer;
						const name = d.name.getText(sf);
						if (init && ts.isCallExpression(init) && init.expression.getText(sf) === '$props')
							add(`props: ${d.type ? print(d.type) : name}`, s);
						else if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)))
							add(`${exp}${kw} ${name} = ${sig(init, init.body.getStart(sf))}`, s);
						else if (exp || d.type)
							add(
								`${exp}${kw} ${name}${d.type ? `: ${print(d.type)}` : init ? ` = ${flat(init.getText(sf), 80)}` : ''}`,
								s
							);
					}
				}
			}
		}
		if (!items.length) continue;
		count += items.length;
		const head = comment(0, true);
		lines.push('', `## ${file.slice(p.length + 1)}`, ...(head ? [head] : []), '', ...items);
	}
	mkdirSync(dirname(out(p)), { recursive: true });
	writeFileSync(
		out(p),
		[
			`# ${p}: skeleton`,
			'',
			`Written by scripts/skeleton.mjs, never by hand. ${count} entries.`,
			...lines,
			''
		].join('\n')
	);
	return count;
}

const args = process.argv.slice(2);
if (args[0] === '--stale') {
	const old = PACKAGES.filter(stale);
	console.log(old.length ? `stale: ${old.join(', ')}` : 'every skeleton is current');
	process.exit(old.length ? 1 : 0);
}
for (const p of args.length ? args : PACKAGES)
	console.log(`${p}: ${skeleton(p)} entries -> ${out(p).slice(ROOT.length + 1)}`);
