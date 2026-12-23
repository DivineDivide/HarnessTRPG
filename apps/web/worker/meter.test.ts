import { CAP } from 'engine/cursor';
import { expect, it } from 'vitest';
import { bindings, start } from './testing/pages';

start();

it('books what fits in the month, and nothing of what does not', async () => {
	const { METER } = await bindings();
	const meter = METER.get(METER.idFromName('test'));
	expect(await meter.book(CAP - 10)).toBe(true);
	expect(await meter.book(11)).toBe(false);
	// The refusal took nothing, so the rest is still there.
	expect(await meter.book(10)).toBe(true);
	expect(await meter.book(1)).toBe(false);
});
