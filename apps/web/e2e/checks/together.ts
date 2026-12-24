import { BASE, make, ok, soon, test, wait, type Person } from '../lib';

test('seeing what the others do', async ({ person }) => {
	const id = await make('carol', { system: 'mill-creek' });
	const g = await person('carol'),
		p = await person('bob');
	for (const [x, n] of [
		[g, 'carol'],
		[p, 'bob']
	] as [Person, string][]) {
		await x.go(`${BASE}/r/${id}?as=${n}`);
		await x.until(`!!document.querySelector('.window')`);
	}
	const dots = (x) =>
		x.js(
			`[...document.querySelectorAll('.tree .row')].flatMap(r=>[...r.querySelectorAll('.dot')].map(d=>r.querySelector('.thing').textContent.trim()+': '+d.getAttribute('aria-label')))`
		);
	await p.until(`document.querySelector('.tree .dot')`);
	await soon(
		'Bob sees that Carol has the mill open',
		async () => (await dots(p)).join() === 'The old mill: Carol has it open',
		() => dots(p)
	);
	await g.settled();
	await p.quiet();
	const heard = p.frames.length;
	await g.click('.tree .thing|Torn page', 2);
	await wait(400);
	ok(
		'a hidden window shows no dot, and sends Bob nothing',
		!p.frames.slice(heard).some((f) => !f.startsWith('{"t":"rtc"')),
		p.frames.length - heard
	);
	await g.click('.window[aria-label="Torn page"] [data-close]');
	await g.click('.tree .thing|Bob', 2);
	await p.until(`[...document.querySelectorAll('.tree .dot')].length===2`, 'dot on Bob');
	await p.click('.tree .thing|Bob', 2);

	// The field someone is in, and words not saved yet.
	await g.click('.window[aria-label=Bob] .field .value, .window[aria-label=Bob] .field input');
	await p.until(`!!document.querySelector('.window[aria-label=Bob] .field.other')`, 'outlined');
	const line = await p.js(
		`(e=>e.querySelector('label').textContent.trim()+' '+getComputedStyle(e).outlineStyle)(document.querySelector('.window[aria-label=Bob] .field.other'))`
	);
	ok('the field she is in is outlined', line === 'HP solid', line);
	await g.write('-4');
	await p.until(
		`document.querySelector('.typing')?.textContent.replace(/\\s+/g,' ').trim()==='Carol -4'`,
		'typing'
	);
	ok('what she types shows before it is saved', true);
	await soon('and is not saved', () =>
		p.js(
			`document.querySelector('.window[aria-label=Bob] .field.other').textContent.includes('11')`
		)
	);
	await p.shot('t-typing');
	const log = (await p.log()).length;
	await g.key('Enter');
	await p.until(`!document.querySelector('.field.other')`, 'left');
	await wait(150);
	await soon(
		'saved once, and the outline goes',
		async () => (await p.log()).length === log + 1 && (await p.log())[0].endsWith('HP 11 → 7'),
		() => p.log()
	);

	// Pointers.
	if (!process.env.POINTERS)
		test.info().annotations.push({
			type: 'skipped',
			description: '3 checks of others’ pointers: POINTERS=1, with the Realtime key in .dev.vars'
		});
	else {
		const told = (x: Person) => x.frames.some((m) => m.includes('"channels"'));
		for (let i = 0; i < 180 && !(told(g) && told(p)); i++) await wait(50);
		await wait(500);
		const spot = await g.at('.map .thing|Cultist');
		const t0 = Date.now();
		let n = 0;
		while (!(await p.js(`!!document.querySelector('.layer svg')`)) && Date.now() - t0 < 5000) {
			await g.hover([spot[0] + (n++ % 2), spot[1]]);
			await wait(60);
		}
		const seen = await p.js(
				`(r=>r&&[r.left,r.top])(document.querySelector('.layer svg')?.getBoundingClientRect())`
			),
			want = await p.at('.map .thing|Cultist');
		await wait(200);
		ok(
			'her pointer stands on the same token for Bob',
			!!seen && Math.hypot(seen[0] - want[0], seen[1] - want[1]) < 8,
			[seen, want]
		);
		await p.shot('t-pointer');
		// Her pointer rests there while he shuts the window and opens it again.
		await p.click('.window[aria-label="The old mill"] [data-close]');
		await p.until(`!document.querySelector('.window[aria-label="The old mill"]')`, 'shut');
		await p.click('.tree .thing|The old mill', 2);
		await p.until(
			`!!document.querySelector('.window[aria-label="The old mill"] .map')`,
			'open again'
		);
		ok(
			'a window opens where her pointer already is',
			!p.errors.length,
			p.errors.map((e) => e.slice(0, 120))
		);
		await g.click('.tree .thing|Torn page', 2);
		await wait(300);
		const q = await g.at('.window[aria-label="Torn page"] .body');
		await g.hover(q);
		await wait(500);
		await soon(
			'over a hidden window it is gone',
			async () => !(await p.js(`!!document.querySelector('.layer svg')`))
		);
	}
	await p.go(BASE);
	await g.until(`!document.querySelector('.tree .dot')`, 'left');
	ok('a person who leaves takes their dots along', true);
});
