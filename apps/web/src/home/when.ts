/** Today by its time, any other day by its date. */
export function when(at: number): string {
	const d = new Date(at);
	return d.toDateString() === new Date().toDateString()
		? `today, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
		: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
