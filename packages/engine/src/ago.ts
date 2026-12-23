// A time as the room lists say it, "3 days ago", in the browser's language by `Intl`, so
// no phrase needs translating.
const units: [Intl.RelativeTimeFormatUnit, number][] = [
	['minute', 60],
	['hour', 24],
	['day', 7],
	['week', 52 / 12],
	['month', 12],
	['year', 0]
];

/** `at` from `now`, in the largest unit it has a whole one of; under a minute is "now". */
export function ago(at: number, now: number, tag: string): string {
	const say = new Intl.RelativeTimeFormat(tag, { numeric: 'auto' });
	let n = (at - now) / 60_000;
	if (Math.abs(n) < 1) return say.format(0, 'second');
	let i = 0;
	while (i < units.length - 1 && Math.abs(n) >= units[i][1]) n /= units[i++][1];
	return say.format(Math.trunc(n), units[i][0]);
}
