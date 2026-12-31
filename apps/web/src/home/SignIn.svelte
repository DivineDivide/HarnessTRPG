<script lang="ts">
	// The only part of the site that runs Google's script.
	import type { Site } from '../../worker/site';
	import { api, script, why } from '../accounts';
	import { t, told } from '../text';
	import type { Words } from '../../worker/say';

	let { site, joining = false }: { site: Site; joining?: boolean } = $props();

	interface Google {
		accounts: {
			id: {
				initialize(o: { client_id: string; callback(r: { credential: string }): void }): void;
				renderButton(at: HTMLElement, look: Record<string, string | number>): void;
			};
		};
	}
	const theirs = globalThis as unknown as { google: Google };

	/** Its button would take the browser's language, beside a page in another. */
	const locale = document.documentElement.lang;
	let error = $state<Words>('');

	async function signIn(credential: string) {
		error = '';
		try {
			await api('/api/sign-in', 'POST', { credential });
			// A fresh page, with nothing of Google's left running in it.
			location.reload();
		} catch (e) {
			error = why(e);
		}
	}

	/** Google draws its own button, and lets nobody draw another. */
	async function google(at: HTMLElement) {
		try {
			await script(`https://accounts.google.com/gsi/client?hl=${locale}`);
			const { id } = theirs.google.accounts;
			id.initialize({
				client_id: site.google,
				callback: ({ credential }) => void signIn(credential)
			});
			const width = Math.min(320, at.clientWidth);
			id.renderButton(at, { theme: 'outline', size: 'large', width, locale });
		} catch (e) {
			error = why(e);
		}
	}
</script>

<h2>{joining ? t('Sign in to join this room') : t('Sign in')}</h2>
<p>
	{t(
		'Your rooms are then here on every computer. Other people see the name you choose, never your address.'
	)}
</p>
<div class="google" {@attach (at) => void google(at)}></div>
{#if error}<p class="error" role="alert">{told(error)}</p>{/if}

<style>
	h2 {
		padding-bottom: 6px;
		border-bottom: 2px solid var(--rule);
		font-size: 24px;
	}
	p {
		margin: 10px 0;
		font-size: 17px;
	}
	/* Its frame is a light page, which a dark one around it would fill in white. */
	.google {
		min-height: 44px;
		color-scheme: light;
	}
</style>
