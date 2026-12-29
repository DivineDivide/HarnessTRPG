import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ICONS } from './icons';

test('every icon offered has its file, and every file is offered', () => {
	const files = readdirSync(new URL('../../../public/icons', import.meta.url));
	expect(ICONS.map((x) => `${x.id}.svg`).sort()).toEqual(files.sort());
});
