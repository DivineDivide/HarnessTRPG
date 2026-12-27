import { expect, it } from 'vitest';
import type { RoomView, ViewField, ViewThing } from '../../web/worker/protocol';
import { fieldText } from './show';

it('says which row a tree has picked by its name, never by its id', () => {
	const nodes = [{ id: 'k3v9x2m4aa', name: 'Icewall', parent: null }];
	const path = { id: 'path', label: 'Path', kind: 'tree', value: 'k3v9x2m4aa', nodes };
	const ada = { id: 'ada', name: 'Ada', fields: [path] } as unknown as ViewThing;
	const room = { things: [ada] } as unknown as RoomView;
	expect(fieldText(room, ada, path as unknown as ViewField)).toBe('- Path (tree): Icewall');
});
