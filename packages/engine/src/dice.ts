// The dice a rule rolls, written as sealdice and BCDice write them, and shown as sealdice
// shows them: 4d6kh3={6 4 3 | 1}=13. `formula.ts` reads the letters and works out the numbers.

import { say, type Said } from './said';

/** Rolls one die, from 1 to `sides`. */
export type Roll = (sides: number) => number;

/** d: NdM. df: Fate's. b, p: CoC's bonus and penalty dice. a: WoD's pool. c: Double Cross's. */
export type Die = 'd' | 'df' | 'b' | 'p' | 'a' | 'c';
export type Keep = 'kh' | 'kl' | 'dh' | 'dl';

/** A term's numbers: `n` dice, then what each letter after them sets. */
export type Parts<T> = {
	n: T;
	sides?: T;
	keep?: T;
	min?: T;
	max?: T;
	again?: T;
	at?: T;
	crit?: T;
};
export type Term = Parts<number> & { k: Die; how?: Keep };

/** One die: its sides, what came up, and whether it counts for nothing. A Fate die is -1, 0 or 1. */
export type Face = [sides: number | 'F', face: number, off?: 1];

/** One term as the log shows it: `dice` as written, `shows` its faces and total. */
export type Rolled = { dice: string; shows: string; total: number; faces: Face[] };

const MOST = 100;

/** How a term is written, its numbers worked out, so (Level)d6 is 3d6. */
export function label(t: Parts<number | string> & Pick<Term, 'k' | 'how'>): string {
	const opt = (s: string, v?: number | string) => (v === undefined ? '' : `${s}${v}`);
	if (t.k === 'df') return `${t.n}dF`;
	if (t.k === 'b' || t.k === 'p') return `${t.k}${t.n}`;
	if (t.k === 'a') return `${t.n}a${t.again}${opt('m', t.sides)}${opt('k', t.at)}`;
	if (t.k === 'c') return `${t.n}c${t.crit}${opt('m', t.sides)}`;
	return `${t.n}d${t.sides}${t.how ? `${t.how}${t.keep ?? 1}` : ''}${opt('min', t.min)}${opt('max', t.max)}`;
}

/** Rolls a term, giving its total and its line in the log, or why it cannot be rolled. */
export function cast(t: Term, roll: Roll): { total: number; rolled: Rolled } | Said {
	const dice = label(t);
	if (Object.values(t).some((v) => typeof v === 'number' && !Number.isInteger(v))) {
		return say('{dice} needs whole numbers', { dice });
	}
	const done = (total: number, working: string, faces: Face[]) => {
		const shows = working === String(total) ? working : `${working}=${total}`;
		return { total, rolled: { dice, shows, total, faces } };
	};
	const sides = t.k === 'df' ? 3 : (t.sides ?? 10);
	if (t.n < 1 || t.n > MOST || sides < 1 || sides > 1000) {
		return t.k === 'b' || t.k === 'p'
			? say('{dice} takes 1 to {n} dice', { dice, n: MOST })
			: say('{dice} is too many dice or faces', { dice });
	}
	const many = (n: number) => Array.from({ length: n }, () => roll(sides));

	if (t.k === 'df') {
		const got = many(t.n).map((f) => f - 2);
		return done(
			sum(got),
			got.join('+'),
			got.map((f) => ['F', f])
		);
	}

	if (t.k === 'b' || t.k === 'p') {
		// One units die shared by every tens die; 00 with 0 is 100, the worst there is.
		const units = roll(10) % 10;
		const got = Array.from({ length: t.n + 1 }, () => (roll(10) % 10) * 10 + units || 100);
		return picked(got, 100, t.k === 'b' ? 'kl' : 'kh', 1, done);
	}
	if (t.k === 'a') {
		const again = t.again!;
		const at = t.at ?? 8;
		if (again === 1 || again < 0)
			return say('{dice}: after a goes 0, for no more dice, or 2 and above', { dice });
		if (at < 1) return say('{dice}: after k goes 1 or above', { dice });
		const rounds: string[] = [];
		const faces: Face[] = [];
		let hits = 0;
		for (let pool = t.n; pool;) {
			const got = many(pool);
			hits += got.filter((f) => f >= at).length;
			faces.push(...got.map((f): Face => (f >= at ? [sides, f] : [sides, f, 1])));
			pool = again ? got.filter((f) => f >= again).length : 0;
			const face = (f: number) =>
				again && f >= again ? `<${f}${f >= at ? '*' : ''}>` : `${f}${f >= at ? '*' : ''}`;
			rounds.push(`{${got.map(face).join(' ')}}`);
		}
		return done(hits, rounds.join(','), faces);
	}
	if (t.k === 'c') {
		const crit = t.crit!;
		if (crit < 2) return say('{dice}: after c goes 2 or above', { dice });
		const rounds: string[] = [];
		const faces: Face[] = [];
		let last = 0;
		for (let pool = t.n; pool;) {
			const got = many(pool);
			pool = got.filter((f) => f >= crit).length;
			faces.push(...got.map((f): Face => [sides, f]));
			if (!pool) last = Math.max(...got);
			rounds.push(`{${got.map((f) => (f >= crit ? `<${f}>` : f)).join(' ')}}`);
		}
		return done(10 * (rounds.length - 1) + last, rounds.join(','), faces);
	}
	const got = many(t.n).map((f) => Math.max(t.min ?? -Infinity, Math.min(t.max ?? Infinity, f)));
	if (!t.how)
		return done(
			sum(got),
			got.join('+'),
			got.map((f) => [sides, f])
		);
	const kept = t.how[0] === 'k' ? (t.keep ?? 1) : t.n - (t.keep ?? 1);
	return picked(got, sides, t.how, kept, done);
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Keeps `kept` dice, highest first for kh and dl, shown as sealdice does: {kept | dropped}. */
function picked<T>(
	got: number[],
	sides: number,
	how: Keep,
	kept: number,
	done: (total: number, working: string, faces: Face[]) => T
) {
	const high = how === 'kh' || how === 'dl';
	const sorted = [...got].sort((a, b) => (high ? b - a : a - b));
	const n = Math.max(0, Math.min(sorted.length, kept));
	const [keep, drop] = [sorted.slice(0, n), sorted.slice(n)];
	const working = drop.length ? `{${keep.join(' ')} | ${drop.join(' ')}}` : keep.join('+');
	return done(sum(keep), working, [
		...keep.map((f): Face => [sides, f]),
		...drop.map((f): Face => [sides, f, 1])
	]);
}

/** The dice of one event, as its log line ends: a term rolled again straight after reads 1d6=4, 2. */
export function tally(rolled: Pick<Rolled, 'dice' | 'shows'>[]): string {
	const out: string[] = [];
	rolled.forEach((r, i) => {
		if (i && rolled[i - 1].dice === r.dice) out[out.length - 1] += `, ${r.shows}`;
		else out.push(`${r.dice}=${r.shows}`);
	});
	return out.join('; ');
}
