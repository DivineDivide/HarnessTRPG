import { BASE, make, ok, test } from '../lib';

test('a saved system’s cover', async () => {
	const scene = (name: string, Picture: string, seen?: string) => ({
		kind: 'scene',
		name,
		fields: { Picture },
		...(seen && { seen })
	});
	const cover = async (name, holds) => {
		const room = { kind: 'room', name, holds };
		const id = await make('erin', { file: JSON.stringify({ format: 1, dice: 'DiceBot', room }) });
		const ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/rooms/${id}/ws?as=erin`);
		await new Promise<unknown>((r) => (ws.onopen = r));
		ws.send('{"t":"save","mid":"1"}');
		await new Promise<void>((r) => (ws.onmessage = (e) => /"saved"/.test(e.data) && r()));
		ws.close();
		const s = (await (await fetch(BASE + '/api/systems')).json()).find((s) => s.name === name);
		return s ? s.cover : 'not listed';
	};
	for (const [what, holds, want] of [
		['outside', [scene('A', 'https://example.com/a.png')], null],
		['protocol', [scene('A', '//example.com/a.png')], null],
		[
			'hidden',
			[scene('A', '/maps/mill.svg', 'gm'), scene('B', '/maps/chess.svg')],
			'/maps/chess.svg'
		],
		['none', [], null]
	]) {
		const got = await cover('Cover ' + what, holds);
		ok(`cover, ${what}`, got === want, got);
	}
});
