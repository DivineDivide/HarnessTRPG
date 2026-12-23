import { expect, it } from 'vitest';
import { coverOf } from './cover';
import type { SystemFile } from './system';

it('shows the lobby only a picture that came with the site', () => {
	const cover = (Picture: string) =>
		coverOf({
			format: 2,
			dice: 'plain',
			room: { kind: 'room', name: 'R', holds: [{ kind: 'scene', name: 'S', fields: { Picture } }] }
		} as unknown as SystemFile);
	expect(cover('/systems/mill.svg')).toBe('/systems/mill.svg');
	for (const not of ['https://a.example/x.png', '//a.example/x.png', '/api/pictures/x.png'])
		expect(cover(not)).toBeNull();
});
