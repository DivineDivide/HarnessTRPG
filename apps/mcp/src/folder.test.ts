import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from '../testing/claude';

let top = '';
beforeAll(() => {
	top = mkdtempSync(join(tmpdir(), 'campaigns-'));
	build();
});
afterAll(() => rmSync(top, { recursive: true }));

const run = (...args: string[]) => {
	const { status, stdout, stderr } = spawnSync(process.execPath, [build(), ...args], {
		cwd: top,
		encoding: 'utf8',
		timeout: 10_000
	});
	return { status, stdout, stderr };
};
const inside = (dir: string) =>
	(readdirSync(join(top, dir), { recursive: true }) as string[])
		.map((x) => x.split(sep).join('/'))
		.sort();
const read = (file: string) => readFileSync(join(top, file), 'utf8');

describe('the command that makes a campaign folder', () => {
	it('writes the folder, set up for each agent, and says what to do next', () => {
		const { status, stdout, stderr } = run('new', 'my campaign');
		expect([status, stderr]).toEqual([0, '']);
		expect(stdout).toContain(join('my campaign'));
		expect(stdout).toMatch(/Open that folder in Claude Code, Codex or Antigravity/);
		expect(inside('my campaign')).toEqual([
			...['.agents', '.agents/mcp_config.json', '.codex', '.codex/config.toml', '.mcp.json'],
			...['AGENTS.md', 'CLAUDE.md', 'data', 'harness-trpg.json', 'scripts']
		]);
		const server = { command: 'npx', args: ['-y', 'harness-trpg-mcp@latest'] };
		for (const file of ['.mcp.json', '.agents/mcp_config.json'])
			expect(JSON.parse(read(`my campaign/${file}`))).toEqual({
				mcpServers: { 'harness-trpg': server }
			});
		expect(read('my campaign/.codex/config.toml')).toBe(
			'[mcp_servers.harness-trpg]\ncommand = "npx"\nargs = ["-y","harness-trpg-mcp@latest"]\n'
		);
		expect(read('my campaign/CLAUDE.md')).toBe('@AGENTS.md\n');
		expect(JSON.parse(read('my campaign/harness-trpg.json'))).toEqual({ campaign: 'my campaign' });
		const guide = read('my campaign/AGENTS.md');
		for (const part of ['data/', 'scripts/', 'campaign.db', 'harness-trpg.json', '`load`'])
			expect(guide).toContain(part);
		expect(guide).toMatch(/link is a key to the room. Never write it to a file/);
	});

	it('takes an empty folder that is there, and touches none that holds anything', () => {
		mkdirSync(join(top, 'empty'));
		expect(run('new', 'empty').status).toBe(0);
		mkdirSync(join(top, 'full'));
		writeFileSync(join(top, 'full/.hidden'), 'mine');
		expect(run('new', 'full')).toMatchObject({
			status: 1,
			stderr: expect.stringMatching(/full has files in it already/)
		});
		expect(inside('full')).toEqual(['.hidden']);
		expect(run('new', join('full', '.hidden')).stderr).toMatch(/is a file/);
	});

	it.each([[[]], [['a', 'b']], [['--help']]])('says how it is used after new %j', (args) =>
		expect(run('new', ...args)).toMatchObject({
			status: 1,
			stderr: expect.stringMatching(/^harness-trpg-mcp new <folder>/)
		})
	);

	it('says so for any other word too, and does not wait as a server would', () =>
		expect(run('make', 'x')).toMatchObject({ status: 1, stdout: '' }));
});
