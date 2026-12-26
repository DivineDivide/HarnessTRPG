#!/usr/bin/env node
// Every check there is, a line for each. What fails says so at the end of its line's output.
//
//   npm run verify
//
// The browser comes last and only when the rest passes: it takes longest and says least.

import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setPriority } from 'node:os';

// Other sessions share this computer.
setPriority(10);

// What git doesn't know of is nobody's to format, such as a person's own agent skills.
const known = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' })
	.split('\n')
	.filter((f) => f && existsSync(f));

const PRETTIER = ['node_modules/prettier/bin/prettier.cjs', '--check', '--ignore-unknown'];
const LAYERS = {
	format: ['npm run format'],
	types: ['npm run check'],
	build: ['npm run build'],
	unit: ['npm test', /Tests .*?(\d+) passed/g, 'tests'],
	browser: ['npm run e2e', /(\d+) checks passed/g, 'checks']
};
const LINES = 40;
// What npm, wrangler and a stack say around the one line that matters.
const NOISE = /^\s*(at .+|npm error.*|> .*|▲.*|.*\b\d+ passed \(\d+\)|✓ .*|skipped: .*)?$/;

async function run(name) {
	const [again, counted, what] = LAYERS[name];
	const began = Date.now();
	const env = { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', WRANGLER_HIDE_BANNER: 'true' };
	// On Windows npm is a script that only a shell starts, and a shell's line there is too short
	// to name every file.
	const child =
		name === 'format'
			? spawn(process.execPath, [...PRETTIER, ...known], { env })
			: spawn(again, { env, shell: true });
	let out = '';
	for (const pipe of [child.stdout, child.stderr]) pipe.on('data', (data) => (out += data));
	const code = await new Promise((done) => child.on('close', done));
	const took = `${((Date.now() - began) / 1000).toFixed(1)} s`;
	const count = counted && [...out.matchAll(counted)].reduce((sum, [, n]) => sum + +n, 0);
	const label = `${code ? '✗' : '✓'} ${name.padEnd(8)}`;
	console.log(
		[label, took.padStart(6), count && !code ? ` ${count} ${what}` : ''].join(' ').trimEnd()
	);
	const lines = out.replace(/\x1b\[[\d;]*m/g, '').split(/\r?\n/);
	if (!code)
		for (const line of lines) if (line.includes('not run: ')) console.log(`    ${line.trim()}`);
	if (code) {
		const said = lines.filter((line) => !NOISE.test(line)).slice(-LINES);
		console.log(`${said.map((line) => `    ${line}`).join('\n')}\n    again: ${again}`);
	}
	return !code;
}

const passed = await Promise.all(['format', 'types', 'build', 'unit'].map(run));
if (!passed.every(Boolean)) {
	console.log('– browser   not run: the rest first');
	process.exit(1);
}
process.exit((await run('browser')) ? 0 : 1);
