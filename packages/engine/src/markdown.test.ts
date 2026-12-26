import { describe, expect, it } from 'vitest';
import {
	markdown,
	markdownLists,
	markdownName,
	MOST_PICKS,
	plainName,
	setPick,
	type Tables
} from './markdown';

const none: Tables = () => undefined;
const placesIn = (text: string, tables = none) => [...markdownLists(text, tables).offered.keys()];

describe('markdown', () => {
	it('renders emphasis, lists and headings', () => {
		const html = markdown('# 背景\n\n**慈悲** and *mercy*\n\n- one\n- two');
		expect(html).toContain('<h1>背景</h1>');
		expect(html).toContain('<strong>慈悲</strong>');
		expect(html).toContain('<em>mercy</em>');
		expect(html).toContain('<li>one</li>');
	});

	it('keeps a single newline as a line break', () => {
		expect(markdown('first\nsecond')).toContain('first<br>\nsecond');
	});

	it('ends a list item at a line typed at the start', () => {
		expect(markdown('1. one\n--')).toBe('<ol>\n<li>one</li>\n</ol>\n<p>--</p>\n');
		expect(markdown('- one\n  more')).toContain('<li>one<br>\nmore</li>');
	});

	it('starts a list at the number typed after a line of text', () => {
		expect(markdown('--\n6. six\n7. seven')).toBe(
			'<p>--</p>\n<ol start="6">\n<li>six</li>\n<li>seven</li>\n</ol>\n'
		);
	});

	it('shows a pick as what it holds where nobody can choose', () => {
		expect(markdown('使武器附帶{GM!元素=火}屬性')).toBe('<p>使武器附帶火屬性</p>\n');
		expect(markdown('{note} and {a=b}')).toBe('<p>{note} and {a=b}</p>\n');
	});

	it('shows what there is to pick, without the braces, where nothing is picked yet', () => {
		const tables: Tables = (ref) => (ref === 'Arms' || ref === 'GM! Kit' ? ['Bow'] : undefined);
		expect(markdown('{near| <b> |}, {Arms} or {GM! Kit}', tables)).toBe(
			'<p>near / &lt;b&gt;, Arms or Kit</p>\n'
		);
		// It may be a table that this reader isn't shown.
		expect(markdown('{Keeper!Weapons}')).toBe('<p>Weapons</p>\n');
		const prose = '{Stop! Go} {Oh!} {|}';
		expect(markdown(prose)).toBe(`<p>${prose}</p>\n`);
	});

	it("offers a table's rows by name, blank showing the table", () => {
		const tables: Tables = (ref) =>
			({ 'GM!Elements': ['Fire', 'Ice'], Arms: ['Bow'] })[ref as 'Arms'];
		const { html, offered } = markdownLists('Deals {GM!Elements} by {Arms=Axe}', tables);
		expect(html).toBe(
			'<p>Deals <span class="pick" data-at="6"></span> by <span class="pick" data-at="23"></span></p>\n'
		);
		expect([...offered.values()]).toEqual([
			{ blank: 'Elements', value: '', choices: ['Fire', 'Ice'] },
			{ blank: 'Arms', value: 'Axe', choices: ['Bow'] }
		]);
		expect(markdown('{GM!Elements=Ice} {Arms=Axe}', tables)).toBe('<p>Ice Axe</p>\n');
	});

	it('leaves braces that name no table as they were typed, for whoever can put them right', () => {
		const rest = '{Arms} {**bold**} {a=b}';
		const drawn = '{Arms} {<strong>bold</strong>} {a=b}</p>\n';
		expect(markdownLists(`{Nobody!Elements} ${rest}`, none).html).toBe(
			`<p>{Nobody!Elements} ${drawn}`
		);
		expect(markdown(rest)).toBe(`<p>${drawn}`);
	});

	it('offers typed choices', () => {
		const { offered } = markdownLists('{near| far=far}', none);
		expect(offered.get(0)).toEqual({ blank: '…', value: 'far', choices: ['near', 'far'] });
	});

	it('finds each pick in the source, past code and markers', () => {
		const text = '`{a|b}` and {a|b}\n\n> {a|b}\n- x\n- {a|b=a} {a|b}';
		expect(placesIn(text)).toEqual([12, 21, 33, 41]);
		expect(setPick(text, 41, 'b').slice(41)).toBe('{a|b=b}');
	});

	it('tells apart the same pick in two cells of a table row', () => {
		const text = '| A | B |\n| - | - |\n| {Arms} | {Arms} |';
		const at = placesIn(text, () => ['Bow', 'Axe']);
		const first = text.indexOf('{Arms}');
		expect(at).toEqual([first, text.indexOf('{Arms}', first + 1)]);
		expect(setPick(text, at[1], 'Axe')).toBe('| A | B |\n| - | - |\n| {Arms} | {Arms=Axe} |');
	});

	it('finds a pick past lines that end in \\r\\n', () => {
		const text = 'Weapons:\r\nDeals {a|b}';
		expect(setPick(text, placesIn(text)[0], 'b')).toBe('Weapons:\nDeals {a|b=b}');
	});

	it('draws so many lists and leaves the rest as typed', () => {
		const { html, offered } = markdownLists('{a|b}\n'.repeat(3000), none);
		expect(offered.size).toBe(MOST_PICKS);
		expect(html.match(/\{a\|b\}/g)).toHaveLength(3000 - MOST_PICKS);
	});

	it('writes a choice into the text, and clears it', () => {
		expect(setPick('x {a|b} y', 2, 'b')).toBe('x {a|b=b} y');
		expect(setPick('x {a|b=b} y', 2, '')).toBe('x {a|b} y');
		expect(setPick('x {a|b} y', 0, 'b')).toBe('x {a|b} y');
		expect(setPick('x {a|b} y', 2, 'c}')).toBe('x {a|b} y');
	});

	it('escapes raw HTML', () => {
		const html = markdown('<script>alert(1)</script><img src=x onerror=alert(1)>');
		expect(html).not.toContain('<script');
		expect(html).not.toContain('<img');
	});

	it('refuses javascript: links', () => {
		expect(markdown('[x](javascript:alert(1))')).not.toContain('href');
	});

	it('makes a one-line title a heading when it starts with #', () => {
		expect(markdown('# 調整者')).toBe('<h1>調整者</h1>\n');
	});

	it('opens links in a new tab', () => {
		expect(markdown('[rules](https://example.com)')).toContain(
			'<a href="https://example.com" target="_blank" rel="noopener noreferrer">rules</a>'
		);
	});

	it('shows a picture from this site or an https one, and else only its words', () => {
		expect(markdown('![A mill](/maps/mill.svg "x")')).toBe(
			'<p><img src="/maps/mill.svg" alt="A mill" referrerpolicy="no-referrer"></p>\n'
		);
		expect(markdown('![a](https://example.com/a.png)')).toContain(
			'src="https://example.com/a.png"'
		);
		for (const bad of ['http://192.168.0.1/x', '//example.com/a.png', 'data:image/png;base64,x'])
			expect(markdown(`![a "b" <i>](${bad})`)).toBe('<p>a &quot;b&quot; &lt;i&gt;</p>\n');
	});

	it('lets nobody close a tag or an attribute early', () => {
		const typed = [
			'![x" onerror="alert(1)](/a.png)',
			'![x](/a.png"onerror="alert(1))',
			'[x](https://e.com/"onclick="alert(1) "t\\" onclick=\\"alert(1)")',
			'{a" autofocus onfocus|</option></select><script>|<b onclick>="><script>alert(1)</script>}',
			'```x" onclick="alert(1)\ny\n```'
		];
		for (const text of typed)
			for (const html of [markdown(text), markdownLists(text, none).html]) {
				const tags = html.replace(/"[^"]*"/g, '""').match(/<[^>]*>/g)!;
				expect(tags.join(' ')).not.toMatch(/\son\w+|<script|<b/);
			}
	});
});

describe("a field's name", () => {
	it('is emphasis and code, and nothing that is pressed or loaded', () => {
		expect(markdownName('**HP** *now*')).toBe('<strong>HP</strong> <em>now</em>');
		expect(markdownName('1. Aim')).toBe('1. Aim');
		expect(markdownName('[x](https://e.com) https://e.com')).not.toContain('<a');
		expect(markdownName('![x](https://e.com/a.png)')).not.toContain('<img');
		expect(markdownName('<b onclick=alert(1)>HP')).toBe('&lt;b onclick=alert(1)&gt;HP');
	});

	it('reads without its marks', () => {
		expect(plainName('**HP** *now*')).toBe('HP now');
		expect(plainName('Sword & `Shield`')).toBe('Sword & Shield');
	});
});
