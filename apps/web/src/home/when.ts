import { language } from '../language.svelte';
import { t } from '../text';

/** Today by its time, any other day by its date. */
export function when(at: number): string {
	const d = new Date(at);
	return d.toDateString() === new Date().toDateString()
		? t('today, {time}', {
				time: d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
			})
		: d.toLocaleDateString(language.dates, { day: 'numeric', month: 'short' });
}
