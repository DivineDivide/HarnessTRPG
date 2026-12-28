import { afterEach, describe, expect, test, vi } from 'vitest';
import { LOOKS, savedLook, wear } from './looks';

// Read from the disk, since Vitest makes every imported stylesheet empty.
type Fs = { readFileSync(file: URL, as: 'utf8'): string };
const fs = await vi.importActual<Fs>('node:fs');
const css = fs.readFileSync(new URL('../app.css', import.meta.url), 'utf8');
const page = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

/** What a rule sets, by property. */
function rule(selector: string, from = css): Record<string, string> {
	const body = from.split(`\n${selector} {`)[1]?.split('\n}')[0] ?? '';
	const bare = body.replace(/\/\*[\s\S]*?\*\//g, '');
	return Object.fromEntries(
		bare.split(';').flatMap((line) => {
			const [, name, value] = /^\s*([\w-]+):\s*([\s\S]+)$/.exec(line) ?? [];
			return name ? [[name, value.trim()]] : [];
		})
	);
}

const base = rule(':root,\n[data-look]');
const setOf = (id: string) => ({ ...base, ...rule(`[data-look='${id}']`) });

type Rgb = number[];

/** A variable's colour on one side of light and dark. What isn't a plain colour throws. */
function colour(set: Record<string, string>, name: string, side: 'light' | 'dark'): Rgb {
	const pair = /^light-dark\((.+), (.+)\)$/.exec(set[name]);
	const hex = pair ? pair[side === 'light' ? 1 : 2] : set[name];
	if (!/^#([\da-f]{3}){1,2}$/.test(hex)) throw new Error(`${name} is ${hex}, not a colour`);
	const long = hex.length === 4 ? hex.replace(/[^#]/g, '$&$&') : hex;
	return [1, 3, 5].map((i) => parseInt(long.slice(i, i + 2), 16));
}

/** WCAG 2's contrast ratio. */
function contrast(a: Rgb, b: Rgb): number {
	const [hi, lo] = [a, b]
		.map((rgb) => {
			const [r, g, b] = rgb.map((v) => {
				const c = v / 255;
				return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * r + 0.7152 * g + 0.0722 * b;
		})
		.sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

/** A text, what it sits on, and how solid it is where that is less than fully. */
const READ: [text: string, on: string, solid?: number][] = [
	...['--ink', '--muted'].flatMap((text) =>
		['--paper', '--soft', '--desk'].map((on): [string, string] => [text, on])
	),
	['--red', '--paper'],
	['--on-red', '--red'],
	['--ink', '--red-soft'],
	['--on-alert', '--alert'],
	['--on-bar', '--bar'],
	// A window's kind, beside its name.
	['--on-bar', '--bar', 0.7],
	['--bar-pressed', '--on-bar'],
	['--on-binding', '--binding']
];

const mixed = (a: Rgb, b: Rgb, part: number) => a.map((v, i) => v * part + b[i] * (1 - part));

/** How much of the ink is in the full part of a bar that lies behind its number, wherever one does. */
const BEHIND = ['../kinds/resource/Value.svelte', '../files/Drawn.svelte'].map((file) => {
	const part = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
	const mix = /background: color-mix\(in srgb, var\(--ink\) (\d+)%, var\(--paper\)\)/.exec(part);
	return Number(mix?.[1]) / 100;
});

test('a bar behind a number is the same on a sheet and in its picture', () => {
	expect(BEHIND[0]).toBeGreaterThan(0);
	expect(BEHIND[1]).toBe(BEHIND[0]);
});

test('contrast is measured as WCAG does', () => {
	expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21);
	expect(contrast([119, 119, 119], [255, 255, 255])).toBeCloseTo(4.48, 2);
});

describe.each(LOOKS.map((l) => l.id))('%s', (id) => {
	const set = setOf(id);

	// Both sides of every look: a dark one still shows its light side on a map.
	test.each(['light', 'dark'] as const)('its text can be read, %s side', (side) => {
		const faint = READ.flatMap(([text, on, solid = 1]) => {
			const ground = colour(set, on, side);
			const ink = colour(set, text, side).map((v, i) => v * solid + ground[i] * (1 - solid));
			const ratio = contrast(ink, ground);
			return ratio < 4.5 ? [`${text} on ${on} is ${ratio.toFixed(2)} to 1`] : [];
		});
		expect(faint).toEqual([]);
	});

	test.each(['light', 'dark'] as const)(
		'a number can be read on a bar behind it, %s side',
		(side) => {
			const [ink, paper] = [colour(set, '--ink', side), colour(set, '--paper', side)];
			for (const part of BEHIND)
				expect(contrast(ink, mixed(ink, paper, part))).toBeGreaterThanOrEqual(4.5);
		}
	);

	test('the empty page is as light or dark as the look', () => {
		const early = /<style>([\s\S]*)<\/style>/.exec(page)![1];
		const named = early
			.split('}')
			.find((r) => r.includes(`'${id}'`))
			?.match(/color-scheme: ([\w ]+)/)?.[1];
		expect(named ?? 'light dark').toBe(set['color-scheme']);
	});
});

test("white can be read on every person's colour", () => {
	const people = Object.keys(base).filter((name) => name.startsWith('--person-'));
	expect(people).toHaveLength(8);
	for (const name of people)
		expect(contrast([255, 255, 255], colour(base, name, 'light')), name).toBeGreaterThan(4.5);
});

test('app.css and the picker name the same looks', () => {
	const styled = new Set([...css.matchAll(/\[data-look='(\w+)'\]/g)].map((m) => m[1]));
	expect(['system', ...styled]).toEqual(LOOKS.map((l) => l.id));
});

describe('the choice', () => {
	afterEach(() => vi.unstubAllGlobals());

	/** A browser whose storage holds one saved look, or throws. */
	function browser(saved: string | null | Error) {
		const dataset: Record<string, string> = {};
		const kept = new Map(typeof saved === 'string' ? [['harness-look', saved]] : []);
		const use = <T>(value: T) => {
			if (saved instanceof Error) throw saved;
			return value;
		};
		vi.stubGlobal('document', { documentElement: { dataset } });
		vi.stubGlobal('localStorage', {
			getItem: (k: string) => use(kept.get(k) ?? null),
			setItem: (k: string, v: string) => use(kept.set(k, v))
		});
		return dataset;
	}

	/** Runs index.html's own script, as the browser does before it paints. */
	const open = () => new Function(/<script>([\s\S]*?)<\/script>/.exec(page)![1])();

	test('the page opens in the look picked last', () => {
		browser(null);
		wear('neon');
		const dataset = document.documentElement.dataset;
		delete dataset.look;
		open();
		expect(dataset.look).toBe('neon');
		expect(savedLook()).toBe('neon');
	});

	test('nothing saved, or a look there is not, is System', () => {
		expect(browser(null)).toEqual({});
		open();
		expect(document.documentElement.dataset.look).toBe('system');
		expect(savedLook()).toBe('system');
		browser('plaid');
		expect(open).not.toThrow();
		expect(savedLook()).toBe('system');
	});

	test('storage that throws leaves the page working', () => {
		const dataset = browser(new Error('denied'));
		expect(open).not.toThrow();
		expect(savedLook()).toBe('system');
		wear('dark');
		expect(dataset.look).toBe('dark');
	});
});
