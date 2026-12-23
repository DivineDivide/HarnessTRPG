/** Which option typed letters mean, looking on from `at` and round again. One letter typed again moves on. */
export function byLetters(labels: string[], typed: string, at: number): number {
	const text = typed.toLowerCase();
	const again = [...text].every((c) => c === text[0]);
	const want = again ? text[0] : text;
	for (let i = again ? 1 : 0; i <= labels.length; i++) {
		const j = (at + i) % labels.length;
		if (labels[j].toLowerCase().startsWith(want)) return j;
	}
	return at;
}
