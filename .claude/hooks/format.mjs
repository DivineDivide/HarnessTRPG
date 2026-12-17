// PostToolUse on Edit|Write: CI runs `prettier --check`, so each file Claude writes is formatted
// as it lands, in Node because a clone may lack jq but always has Node.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const file = JSON.parse(readFileSync(0, 'utf8')).tool_input?.file_path ?? '';
const rel = relative(root, file);
const prettier = join(root, 'node_modules', '.bin', 'prettier');

if (file && rel && !rel.startsWith('..') && !isAbsolute(rel) && existsSync(prettier)) {
	try {
		execFileSync(prettier, ['--write', '--ignore-unknown', file], { cwd: root, stdio: 'ignore' });
	} catch {
		// A file that does not parse yet is left for the edit that finishes it.
	}
}
